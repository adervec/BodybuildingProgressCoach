import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from 'recharts';
import { useApp } from '../state/store';
import { api } from '../api';
import type { BodyComp } from '../lib/types';
import { PageHead } from '../components/Layout';
import { Icon } from '../components/Icon';
import { shortDate, formatDate, todayISO } from '../lib/format';
import { GIRTH_SITES, readings, cachedSharedBody, refreshSharedBody, type Site, type SharedDay } from '../lib/body';
import { t, fmt, inputUnits } from '../lib/i18n';

const SHOWN_DAYS = 12; // history shows the newest few; "Show all" for the rest (standard 33)

export function Physique() {
  const { current, me, toast, refreshAthletes } = useApp();
  const isMe = !!current && current.id === me?.id;
  const [entries, setEntries] = useState<BodyComp[]>([]);
  const [shared, setShared] = useState<SharedDay[]>(() => cachedSharedBody());
  const [date, setDate] = useState(todayISO());
  const [weight, setWeight] = useState('');
  const [bf, setBf] = useState('');
  const [meas, setMeas] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [site, setSite] = useState<Site>('waist');
  const [all, setAll] = useState(false);
  const [undo, setUndo] = useState<BodyComp | null>(null);
  const u = inputUnits();

  const reload = () => current && api.bodycomp.list(current.id).then(setEntries);
  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);
  useEffect(() => {
    if (isMe) refreshSharedBody().then(setShared, () => {});
  }, [isMe]);

  // The scale days from the AI runner belong to the reader, so they join only the athlete marked as me.
  const list = useMemo(() => readings(entries, isMe ? shared : []), [entries, shared, isMe]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!current) return;
    setBusy(true);
    try {
      const measurements: Record<string, number> = {};
      for (const s of GIRTH_SITES) if (meas[s.id]) measurements[s.id] = Math.round(u.toCm(Number(meas[s.id])) * 10) / 10;
      const w = weight ? Math.round(u.toKg(Number(weight)) * 100) / 100 : null;
      const bfv = bf ? Number(bf) : null;
      await api.bodycomp.create(current.id, {
        measured_at: date,
        weight: w,
        weight_unit: 'kg', // stored in kg, like GymTracker; shown in the reader's units
        body_fat_pct: bfv,
        lean_mass: w != null && bfv != null ? Math.round(w * (1 - bfv / 100) * 10) / 10 : null,
        measurements,
        source: 'manual',
      });
      toast(t('Check-in saved'));
      setWeight('');
      setBf('');
      setMeas({});
      await reload();
      await refreshAthletes();
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // Delete at once, with Undo for a few seconds (standard 35).
  async function del(entry: BodyComp) {
    await api.bodycomp.remove(entry.id);
    setUndo(entry);
    await reload();
  }
  useEffect(() => {
    if (!undo) return;
    const id = setTimeout(() => setUndo(null), 8000);
    return () => clearTimeout(id);
  }, [undo]);
  async function restore() {
    if (!current || !undo) return;
    const { id: _id, athlete_id: _a, ...back } = undo;
    setUndo(null);
    await api.bodycomp.create(current.id, back);
    await reload();
  }

  const chart = useMemo(
    () => list.map((r) => ({
      date: shortDate(r.date),
      weight: r.weightKg != null ? Math.round(u.fromKg(r.weightKg) * 10) / 10 : null,
      lean: r.leanKg != null ? Math.round(u.fromKg(r.leanKg) * 10) / 10 : null,
      bf: r.bodyFatPct,
      girth: r.girths[site] != null ? Math.round(u.fromCm(r.girths[site]!) * 10) / 10 : null,
    })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [list, site, u.w]
  );

  if (!current)
    return (
      <div>
        <PageHead title={t('Physique')} lede={t('Pick an athlete first.')} />
        <Link to="/athletes" className="btn primary">{t('Go to athletes')}</Link>
      </div>
    );

  const days = [...list].reverse();
  const shown = all ? days : days.slice(0, SHOWN_DAYS);
  const latest = days[0];

  return (
    <div>
      <PageHead
        title={t('Physique')}
        lede={isMe ? t('Weight and tape measurements, the same sites as GymTracker. Scale readings from your AI runner join in where you logged nothing that day.') : t('Weight and tape measurements, the same sites as GymTracker.')}
      />

      {latest && (
        <div className="tiles" style={{ marginBottom: 16 }}>
          <Stat label={t('Weight')} value={latest.weightKg != null ? fmt.weight(latest.weightKg) : '—'} />
          <Stat label={t('Body fat')} value={latest.bodyFatPct != null ? fmt.percent(latest.bodyFatPct / 100, 1) : '—'} />
          <Stat label={t('Lean mass')} value={latest.leanKg != null ? fmt.weight(latest.leanKg) : '—'} />
          <Stat label={t('Waist')} value={latest.girths.waist != null ? fmt.length(latest.girths.waist) : '—'} />
        </div>
      )}

      <div className="grid" style={{ gridTemplateColumns: '360px 1fr', alignItems: 'start' }}>
        <form className="card" onSubmit={add}>
          <p className="card-title" style={{ marginBottom: 10 }}>{t('New check-in')}</p>
          <label className="field">
            <span className="lab">{t('Date')}</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <div className="row" style={{ gap: 10 }}>
            <label className="field" style={{ flex: 1 }}>
              <span className="lab">{t('Weight ({unit})', { unit: u.w })}</span>
              <input type="number" inputMode="decimal" step="0.1" enterKeyHint="next" value={weight} onChange={(e) => setWeight(e.target.value)} />
            </label>
            <label className="field" style={{ flex: 1 }}>
              <span className="lab">{t('Body fat %')}</span>
              <input type="number" inputMode="decimal" step="0.1" enterKeyHint="next" value={bf} onChange={(e) => setBf(e.target.value)} placeholder={t('optional')} />
            </label>
          </div>
          <p className="card-title" style={{ margin: '6px 0 8px' }}>{t('Tape ({unit})', { unit: u.l })}</p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {GIRTH_SITES.map((s) => (
              <label className="field" key={s.id} style={{ marginBottom: 4 }}>
                <span className="lab">{t(s.label)}</span>
                <input type="number" inputMode="decimal" step="0.1" enterKeyHint="next" value={meas[s.id] ?? ''} onChange={(e) => setMeas((m) => ({ ...m, [s.id]: e.target.value }))} />
              </label>
            ))}
          </div>
          <button className="btn primary" disabled={busy} style={{ marginTop: 8, width: '100%' }}>
            <Icon name="plus" size={14} /> {busy ? t('Saving…') : t('Save check-in')}
          </button>
        </form>

        <div className="stack">
          <div className="card">
            <p className="card-title" style={{ marginBottom: 10 }}>{t('Weight and body fat')}</p>
            {chart.filter((c) => c.weight != null || c.bf != null).length > 1 ? (
              <ResponsiveContainer width="100%" height={230}>
                <LineChart data={chart} margin={{ top: 6, right: 10, left: -16, bottom: 0 }}>
                  <CartesianGrid stroke="var(--line-soft)" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 12, fill: 'var(--text-mute)' }} stroke="var(--line)" />
                  <YAxis yAxisId="w" tick={{ fontSize: 12, fill: 'var(--text-mute)' }} stroke="var(--line)" domain={['auto', 'auto']} />
                  <YAxis yAxisId="bf" orientation="right" tick={{ fontSize: 12, fill: 'var(--text-mute)' }} stroke="var(--line)" domain={['auto', 'auto']} />
                  <Tooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 8, fontSize: 13 }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line yAxisId="w" type="monotone" dataKey="weight" name={t('Weight ({unit})', { unit: u.w })} stroke="var(--accent)" strokeWidth={2} dot={false} connectNulls />
                  <Line yAxisId="w" type="monotone" dataKey="lean" name={t('Lean ({unit})', { unit: u.w })} stroke="var(--good)" strokeWidth={2} dot={false} connectNulls />
                  <Line yAxisId="bf" type="monotone" dataKey="bf" name={t('Body fat %')} stroke="var(--warn)" strokeWidth={2} dot={false} strokeDasharray="4 3" connectNulls />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <p className="muted tiny">{t('Save at least two check-ins to see a trend.')}</p>
            )}
          </div>

          <div className="card">
            <p className="card-title" style={{ marginBottom: 10 }}>{t('Tape')}</p>
            <div className="tiles" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(92px, 1fr))', marginBottom: 12 }}>
              {GIRTH_SITES.map((s) => (
                <button key={s.id} type="button" className={site === s.id ? 'tile on' : 'tile'} style={{ minHeight: 48, padding: '8px 10px' }} onClick={() => setSite(s.id)}>
                  <span className="t-name" style={{ fontSize: 14 }}>{t(s.label)}</span>
                </button>
              ))}
            </div>
            {chart.filter((c) => c.girth != null).length > 1 ? (
              <ResponsiveContainer width="100%" height={200}>
                <LineChart data={chart} margin={{ top: 6, right: 10, left: -16, bottom: 0 }}>
                  <CartesianGrid stroke="var(--line-soft)" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 12, fill: 'var(--text-mute)' }} stroke="var(--line)" />
                  <YAxis tick={{ fontSize: 12, fill: 'var(--text-mute)' }} stroke="var(--line)" domain={['auto', 'auto']} />
                  <Tooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 8, fontSize: 13 }} />
                  <Line type="monotone" dataKey="girth" name={t("{site} ({unit})", { site: t(GIRTH_SITES.find((s) => s.id === site)!.label), unit: u.l })} stroke="var(--accent)" strokeWidth={2} dot connectNulls />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <p className="muted tiny">{t('Measure this site on two days to see a trend.')}</p>
            )}
          </div>

          <div className="card">
            <p className="card-title" style={{ marginBottom: 8 }}>{t('History')}</p>
            {undo && (
              <div className="banner row spread" style={{ marginBottom: 10 }}>
                <span>{t('Check-in deleted.')}</span>
                <button type="button" className="btn sm" onClick={restore}>{t('Undo')}</button>
              </div>
            )}
            {shown.length === 0 && <p className="muted tiny">{t('No check-ins yet. Save one with the form.')}</p>}
            <div className="stack" style={{ gap: 6 }}>
              {shown.map((r) => (
                <div key={r.date} className="row spread" style={{ borderBottom: '1px solid var(--line-soft)', padding: '6px 0', alignItems: 'flex-start' }}>
                  <div style={{ minWidth: 0 }}>
                    <b>{formatDate(r.date)}</b>
                    {r.fromScale && <span className="pill" style={{ marginInlineStart: 8 }}>{t('scale')}</span>}
                    <div className="tiny muted">
                      {[
                        r.weightKg != null ? fmt.weight(r.weightKg) : null,
                        r.bodyFatPct != null ? t('{pct} fat', { pct: fmt.percent(r.bodyFatPct / 100, 1) }) : null,
                        ...GIRTH_SITES.filter((s) => r.girths[s.id] != null).map((s) => t('{site} {value}', { site: t(s.label), value: fmt.length(r.girths[s.id]!) })),
                      ].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  {r.own && (
                    <button className="btn sm danger" onClick={() => del(r.own!)} aria-label={t('Delete')}>
                      <Icon name="trash" size={13} />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {days.length > SHOWN_DAYS && (
              <button type="button" className="btn sm" style={{ marginTop: 10 }} onClick={() => setAll((a) => !a)}>
                {all ? t('Show less') : t('Show all ({n})', { n: fmt.number(days.length, 0) })}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="tile stat-tile" style={{ cursor: 'default' }}>
      <span className="t-sub" style={{ fontWeight: 700 }}>{label}</span>
      <span className="num">{value}</span>
    </div>
  );
}
