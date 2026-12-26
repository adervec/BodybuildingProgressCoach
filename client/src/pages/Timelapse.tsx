import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApp } from '../state/store';
import { api } from '../api';
import type { MediaAsset } from '../lib/types';
import { poseGroups, findPose, isLook, poseLabel } from '../lib/poses';
import { PageHead, EmptyState } from '../components/Layout';
import { Icon } from '../components/Icon';
import { loadImage, detectPose } from '../lib/poseDetect';
import {
  alignmentFromLandmarks, planDays, fitToLength, drawBlend, drawReel, at, totalMs, exportVideo, exportGif, extForMime, canRecordVideo,
  type ReelFrame, type Alignment, type DrawOpts, type Timing,
} from '../lib/timelapse';
import { readings, readingOn, cachedSharedBody } from '../lib/body';
import { formatDate, daysBetween, todayISO } from '../lib/format';
import { t, fmt, busy } from '../lib/i18n';

const W = 540;
const H = 720;
// i18n-keys: All time | Last year | 3 months | Last month | Custom
const RANGES = [['all', 'All time'], ['year', 'Last year'], ['3m', '3 months'], ['month', 'Last month'], ['custom', 'Custom']] as const;
type RangeId = (typeof RANGES)[number][0];
// i18n-keys: 15 s | 30 s | 60 s | 1 s a photo
const LENGTHS = [[15000, '15 s'], [30000, '30 s'], [60000, '60 s'], [0, '1 s a photo']] as const;

function rangeFrom(id: RangeId, custom: string): string | undefined {
  const d = new Date(`${todayISO()}T00:00:00`);
  if (id === 'year') d.setFullYear(d.getFullYear() - 1);
  else if (id === '3m') d.setMonth(d.getMonth() - 3);
  else if (id === 'month') d.setMonth(d.getMonth() - 1);
  else return id === 'custom' ? custom || undefined : undefined;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function Timelapse() {
  const { current, me, toast } = useApp();
  const [params] = useSearchParams();
  const groups = useMemo(() => poseGroups(current?.category), [current]);
  const firstPose = groups[0]?.poses[0]?.id ?? '';
  const [slots, setSlots] = useState<string[]>(() => [params.get('pose') || '', '', '']);
  const [range, setRange] = useState<RangeId>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [length, setLength] = useState<number>(30000);
  const [align, setAlign] = useState(true);
  const [fade, setFade] = useState(true);
  const [stats, setStats] = useState(true);

  const [frames, setFrames] = useState<ReelFrame[]>([]);
  const [timing, setTiming] = useState<Timing>({ holdMs: 600, fadeMs: 0 });
  const [skipped, setSkipped] = useState(0);
  const [building, setBuilding] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0); // ms into the reel
  const [exporting, setExporting] = useState<{ kind: string; p: number } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!slots[0] && firstPose) setSlots((s) => [firstPose, s[1], s[2]]);
  }, [firstPose, slots]);
  const poses = slots.filter(Boolean);

  const drawOpts = (): DrawOpts => {
    const cs = getComputedStyle(document.documentElement);
    const v = (n: string, d: string) => cs.getPropertyValue(n).trim() || d;
    return {
      align,
      bg: v('--t-bg', '#101014'),
      text: v('--t-text', '#ececf1'),
      accent: v('--t-accent', '#b48aff'),
      font: getComputedStyle(document.body).fontFamily || 'sans-serif',
      labels: poses.map((id) => poseLabel(id)),
    };
  };

  function drawAt(ms: number, list = frames, tm = timing) {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx || !list.length) return;
    const p = at(ms, list.length, tm);
    drawBlend(ctx, list[p.i], list[p.next], p.fade, W, H, drawOpts(), Math.min(1, ms / totalMs(list.length, tm)));
  }

  async function build() {
    if (!current || !poses.length) return;
    setPlaying(false);
    setFrames([]);
    const work = (async () => {
      setBuilding(t('Finding photos…'));
      const [media, series, comp] = await Promise.all([
        api.media.list(current.id, { kind: 'photo' }),
        api.analysis.series(current.id),
        api.bodycomp.list(current.id),
      ]);
      const lm = new Map(series.filter((a) => a.landmarks?.length).map((a) => [a.media_id, a.landmarks!]));
      const start = rangeFrom(range, from);
      const end = range === 'custom' ? to || undefined : undefined;
      const days = planDays(
        media.map((m) => ({ ...m, date: m.captured_at.slice(0, 10), pose: m.pose_type })),
        poses, start, end,
      );
      if (!days.length) {
        toast(t('No photos of these poses in that range yet.'));
        return;
      }
      const { keep, holdMs } = length ? fitToLength(days.length, length) : { keep: days.map((_, i) => i), holdMs: 1000 };
      const chosen = keep.map((i) => days[i]);
      const body = readings(comp, current.id === me?.id ? cachedSharedBody() : []);
      const first = chosen[0].date;
      const out: ReelFrame[] = [];
      let n = 0;
      for (const d of chosen) {
        setBuilding(t('Preparing photo {n} of {total}', { n: fmt.number(++n, 0), total: fmt.number(chosen.length, 0) }));
        const panels = await Promise.all(
          d.picks.map(async (m: (MediaAsset & { date: string }) | null) => {
            if (!m) return null;
            const img = await loadImage(m.url).catch(() => null);
            if (!img) return null;
            let alignment: Alignment | null = null;
            if (align && !isLook(m.pose_type)) {
              const marks = lm.get(m.id);
              if (marks) alignment = alignmentFromLandmarks(marks, img.naturalWidth, img.naturalHeight);
              else {
                // never analysed: find the body now, so it still lines up
                const found = await detectPose(img).catch(() => null);
                if (found) alignment = alignmentFromLandmarks(found.landmarks, img.naturalWidth, img.naturalHeight);
              }
            }
            return { img, alignment };
          }),
        );
        const r = stats ? readingOn(body, d.date) : null;
        const lines = [
          formatDate(d.date),
          t.n('Day {n}', 'Day {n}', daysBetween(first, d.date) + 1),
          r?.weightKg != null ? fmt.weight(r.weightKg) : '',
          r?.bodyFatPct != null ? t('{pct} fat', { pct: fmt.percent(r.bodyFatPct / 100, 1) }) : '',
        ].filter(Boolean);
        out.push({ date: d.date, panels, lines });
        await new Promise((res) => setTimeout(res, 0)); // keep the page responsive while it builds
      }
      const tm: Timing = { holdMs, fadeMs: fade ? Math.min(400, Math.round(holdMs * 0.45)) : 0 };
      setSkipped(days.length - chosen.length);
      setTiming(tm);
      setFrames(out);
      setPos(0);
      requestAnimationFrame(() => drawAt(0, out, tm));
    })();
    try {
      await busy(work, t('Building'));
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setBuilding(null);
    }
  }

  // playback: real time, with the same fades the export uses
  useEffect(() => {
    if (!playing || !frames.length) return;
    let raf = 0;
    const t0 = performance.now() - pos;
    const tick = () => {
      const ms = performance.now() - t0;
      const done = ms >= totalMs(frames.length, timing);
      const now = done ? 0 : ms;
      setPos(now);
      drawAt(now);
      if (done) setPlaying(false);
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, frames, timing]);

  useEffect(() => {
    if (frames.length) drawAt(pos);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [align]);

  async function exportAs(kind: 'video' | 'gif') {
    if (!frames.length) return;
    setPlaying(false);
    abort.current = new AbortController();
    setExporting({ kind, p: 0 });
    const opts = {
      width: 1080, height: 1440, timing, draw: drawOpts(), signal: abort.current.signal,
      onProgress: (p: number) => setExporting({ kind, p }),
    };
    try {
      // the GIF is drawn at half size: a full-size one is too big to share
      const blob = await busy(kind === 'video' ? exportVideo(frames, opts) : exportGif(frames, { ...opts, width: 540, height: 720 }), t('Exporting'));
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `timelapse-${poses.join('-')}-${frames[0].date}-${frames.at(-1)!.date}.${extForMime(blob.type)}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      toast(t('Timelapse saved'));
    } catch (err) {
      if ((err as Error).name !== 'AbortError') toast((err as Error).message);
    } finally {
      setExporting(null);
      abort.current = null;
    }
  }

  if (!current)
    return (
      <div>
        <PageHead title={t('Timelapse')} lede={t('Pick an athlete first.')} />
        <Link to="/athletes" className="btn primary">{t('Go to athletes')}</Link>
      </div>
    );

  const total = frames.length ? totalMs(frames.length, timing) : 0;
  const frameIdx = frames.length ? at(pos, frames.length, timing).i : 0;

  return (
    <div>
      <PageHead
        title={t('Timelapse')}
        lede={t('Any pose or view, over any range, as a reel. Photos are lined up by the body, so what changes is you, not the camera.')}
      />

      <div className="grid" style={{ gridTemplateColumns: '360px 1fr', alignItems: 'start' }}>
        <div className="card">
          <p className="card-title" style={{ marginBottom: 8 }}>{t('Poses, side by side')}</p>
          {slots.map((v, i) => (
            <label className="field" key={i} style={{ marginBottom: 8 }}>
              <span className="lab">{t('Panel {n}', { n: i + 1 })}</span>
              <select data-tiles="" value={v} onChange={(e) => setSlots((s) => s.map((x, j) => (j === i ? e.target.value : x)))}>
                {i > 0 && <option value="">{t('None')}</option>}
                {groups.map((g) => (
                  <optgroup key={g.label} label={g.label}>
                    {g.poses.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>
          ))}

          <p className="card-title" style={{ margin: '12px 0 8px' }}>{t('Range')}</p>
          <div className="tiles" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))' }}>
            {RANGES.map(([id, label]) => (
              <button key={id} type="button" className={range === id ? 'tile on' : 'tile'} style={{ minHeight: 48, padding: '8px 10px' }} onClick={() => setRange(id)}>
                <span className="t-name" style={{ fontSize: 14 }}>{t(label)}</span>
              </button>
            ))}
          </div>
          {range === 'custom' && (
            <div className="row" style={{ marginTop: 8 }}>
              <label className="field" style={{ flex: 1 }}><span className="lab">{t('From')}</span><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
              <label className="field" style={{ flex: 1 }}><span className="lab">{t('To')}</span><input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
            </div>
          )}

          <p className="card-title" style={{ margin: '12px 0 8px' }}>{t('Length')}</p>
          <div className="tiles" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
            {LENGTHS.map(([ms, label]) => (
              <button key={label} type="button" className={length === ms ? 'tile on' : 'tile'} style={{ minHeight: 48, padding: '8px 6px' }} onClick={() => setLength(ms)}>
                <span className="t-name" style={{ fontSize: 14 }}>{t(label)}</span>
              </button>
            ))}
          </div>

          <div className="stack" style={{ margin: '14px 0', gap: 8 }}>
            <Check on={align} set={setAlign} label={t('Line up by the body')} />
            <Check on={fade} set={setFade} label={t('Fade between photos')} />
            <Check on={stats} set={setStats} label={t('Show weight and body fat')} />
          </div>

          <button className="btn primary" style={{ width: '100%' }} onClick={build} disabled={!!building || !poses.length}>
            <Icon name="timelapse" size={14} /> {building ?? t('Build timelapse')}
          </button>
        </div>

        <div className="card" style={{ display: 'grid', placeItems: 'center' }}>
          {frames.length === 0 ? (
            <EmptyState title={t('No timelapse yet')}>
              {t('Pick a pose and a range, then press Build timelapse. Photos of the same pose on two or more days make a reel.')}
            </EmptyState>
          ) : (
            <>
              <canvas ref={canvasRef} width={W} height={H} style={{ width: '100%', maxWidth: 420, borderRadius: 8, border: '1px solid var(--line)' }} />
              <input
                type="range" min={0} max={total} step={10} value={pos} aria-label={t('Position')}
                onChange={(e) => { setPlaying(false); setPos(Number(e.target.value)); drawAt(Number(e.target.value)); }}
                style={{ marginTop: 10, width: '100%', maxWidth: 420 }}
              />
              <p className="tiny muted">
                {t('{date} · photo {n} of {total}', { date: formatDate(frames[frameIdx]?.date), n: fmt.number(frameIdx + 1, 0), total: fmt.number(frames.length, 0) })}
                {skipped > 0 && ` · ${t.n('{n} day left out to fit the length', '{n} days left out to fit the length', skipped)}`}
              </p>
              <div className="row wrap" style={{ marginTop: 10, justifyContent: 'center' }}>
                <button className="btn" onClick={() => setPlaying((p) => !p)} disabled={!!exporting}>
                  <Icon name="play" size={14} /> {playing ? t('Pause') : t('Play')}
                </button>
                {exporting ? (
                  <>
                    <span className="meter" style={{ width: 140 }}><span style={{ width: `${Math.round(exporting.p * 100)}%` }} /></span>
                    <span className="tiny mono">{fmt.percent(exporting.p)}</span>
                    <button className="btn" onClick={() => abort.current?.abort()}>{t('Cancel')}</button>
                  </>
                ) : (
                  <>
                    <button className="btn" onClick={() => exportAs('video')} disabled={!canRecordVideo()}>
                      <Icon name="download" size={14} /> {t('Video')}
                    </button>
                    <button className="btn" onClick={() => exportAs('gif')}>
                      <Icon name="download" size={14} /> {t('GIF')}
                    </button>
                  </>
                )}
              </div>
              {exporting?.kind === 'video' && <p className="tiny muted" style={{ marginTop: 6 }}>{t('A video takes as long to save as it lasts. Keep this screen open.')}</p>}
              {findPose(poses[0]) && isLook(poses[0]) && <p className="tiny muted" style={{ marginTop: 6 }}>{t('Close-ups are not lined up by the body: take them from the same distance each time.')}</p>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Check({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) {
  return (
    <label className="row" style={{ gap: 10, cursor: 'pointer', minHeight: 32 }}>
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} />
      <span className="tiny">{label}</span>
    </label>
  );
}
