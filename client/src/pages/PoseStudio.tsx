import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApp } from '../state/store';
import { api, IS_STATIC } from '../api';
import type { AiCoaching, Landmark, MediaAsset, PoseMetrics } from '../lib/types';
import { posesForCategory, findPose, poseLabel, isLook } from '../lib/poses';
import { PoseSelect } from '../components/PoseSelect';
import { analyzePose } from '../lib/geometry';
import { detectPose, loadImage } from '../lib/poseDetect';
import { PageHead, EmptyState } from '../components/Layout';
import { PoseDiagram } from '../components/PoseDiagram';
import { LandmarkCanvas } from '../components/LandmarkCanvas';
import { ScoreBar, BigScore } from '../components/Score';
import { Icon } from '../components/Icon';
import { shortDate, scoreColor } from '../lib/format';
import { reviewFor, type PoseReview, CRITERIA, CRITERION_LABEL } from '../lib/poseReview';
import { requestCowork } from '../lib/coworkQueue';
import { t, fmt } from '../lib/i18n';

/** Put React nodes into a translated sentence at its {placeholders} (so markup never splits a sentence). */
function fill(text: string, parts: Record<string, React.ReactNode>): React.ReactNode[] {
  return text.split(/(\{\w+\})/).map((bit, i) => {
    const k = bit.slice(1, -1);
    return bit.startsWith('{') && k in parts ? <span key={i}>{parts[k]}</span> : bit;
  });
}

interface LocalAnalysis {
  landmarks: Landmark[] | null;
  metrics: PoseMetrics | null;
  form_score: number | null;
  symmetry_score: number | null;
  ref_match_score: number | null;
  confidence: number | null;
}

export function PoseStudio() {
  const { current, aiEnabled, aiModel, toast } = useApp();
  const poses = current ? posesForCategory(current.category) : [];
  const [params, setParams] = useSearchParams();
  const poseId = params.get('pose') || poses[0]?.id || '';
  const pose = findPose(poseId);

  const [media, setMedia] = useState<MediaAsset[]>([]);
  const [selId, setSelId] = useState<number | null>(null);
  const [analysis, setAnalysis] = useState<LocalAnalysis | null>(null);
  const [ai, setAi] = useState<AiCoaching | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);

  // Load photos for this pose.
  useEffect(() => {
    if (!current || !poseId) return;
    api.media.list(current.id, { pose_type: poseId, kind: 'photo' }).then((list) => {
      setMedia(list);
      setSelId(list.at(-1)?.id ?? null);
    });
  }, [current, poseId]);

  const selected = useMemo(() => media.find((m) => m.id === selId) ?? null, [media, selId]);

  // The cowork AI review of this session, shown beside (never instead of) the app's own score.
  const [reviewTick, setReviewTick] = useState(0);
  useEffect(() => {
    const bump = () => setReviewTick((n) => n + 1);
    window.addEventListener('bpc-pose-reviews', bump);
    window.addEventListener('storage', bump);
    return () => { window.removeEventListener('bpc-pose-reviews', bump); window.removeEventListener('storage', bump); };
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const review = useMemo(() => reviewFor(selected?.file_name), [selected, reviewTick]);

  // When a photo is selected, pull any stored analysis.
  useEffect(() => {
    setAnalysis(null);
    setAi(null);
    if (!selId) return;
    api.media.get(selId).then((full) => {
      const geo = full.analyses?.find((a) => a.source === 'geometry');
      const aiA = full.analyses?.find((a) => a.source === 'ai');
      if (geo) {
        setAnalysis({
          landmarks: geo.landmarks ?? null,
          metrics: geo.metrics ?? null,
          form_score: geo.form_score,
          symmetry_score: geo.symmetry_score,
          ref_match_score: geo.ref_match_score,
          confidence: geo.confidence,
        });
      }
      if (aiA?.ai_feedback) setAi(aiA.ai_feedback);
    });
  }, [selId]);

  async function runGeometry() {
    if (!selected) return;
    setDetecting(true);
    try {
      const img = await loadImage(selected.url);
      const res = await detectPose(img);
      if (!res) {
        toast(t('No body found. Try a clearer photo with the whole body in it.'));
        return;
      }
      const out = analyzePose(res.landmarks, res.width, res.height, pose);
      setAnalysis({ landmarks: res.landmarks, metrics: out.metrics, form_score: out.form_score, symmetry_score: out.symmetry_score, ref_match_score: out.ref_match_score, confidence: out.confidence });
      await api.analysis.saveGeometry(selected.id, {
        pose_type: poseId,
        form_score: out.form_score,
        symmetry_score: out.symmetry_score,
        ref_match_score: out.ref_match_score,
        confidence: out.confidence,
        metrics: out.metrics,
        landmarks: res.landmarks,
      });
      toast(t('Geometry analysis saved'));
      requestCowork('pose-review', 'checkin-review');
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setDetecting(false);
    }
  }

  async function runAi() {
    if (!selected) return;
    setAiBusy(true);
    try {
      const res = await api.analysis.runAi(selected.id, {
        pose_type: poseId,
        division: current?.category,
        objectiveMetrics: analysis?.metrics ?? undefined,
      });
      setAi(res.ai_feedback);
      toast(t('AI coaching ready'));
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setAiBusy(false);
    }
  }

  if (!current)
    return (
      <div>
        <PageHead title={t('Pose Studio')} lede={t('Select an athlete first.')} />
        <Link to="/athletes" className="btn primary">{t('Go to athletes')}</Link>
      </div>
    );

  return (
    <div>
      <PageHead title={pose?.label ?? t('Pick a pose')} lede={pose?.reveals} />

      <label className="field" style={{ maxWidth: 420 }}>
        <span className="lab">{t('Pose or view')}</span>
        <PoseSelect category={current?.category} value={poseId} onChange={(id) => setParams({ pose: id })} />
      </label>
      {isLook(poseId) && (
        <p className="banner" style={{ marginBottom: 16 }}>
          {t('Appearance photos have no body to measure, so there is no form score. The AI judge reads them directly: skin, swelling, vascularity and change over time.')}
        </p>
      )}

      <div className="grid" style={{ gridTemplateColumns: '300px 1fr', gap: 24, alignItems: 'start' }}>
        {/* Ideal diagram + criteria */}
        <div className="card">
          <p className="card-title" style={{ marginBottom: 8 }}>{t('Reference form')}</p>
          {pose && <PoseDiagram poseId={pose.id} maxWidth={210} />}
          {pose && (
            <div style={{ marginTop: 16 }}>
              <Criteria label={t('Judge sees')} text={pose.judgeSees} />
              <p className="card-title" style={{ margin: '14px 0 6px' }}>{t('Execution')}</p>
              <ul className="stack" style={{ gap: 6, listStyle: 'none' }}>
                {pose.cues.map((c, i) => (
                  <li key={i} className="tiny muted" style={{ paddingInlineStart: 14, position: 'relative' }}>
                    <span style={{ position: 'absolute', insetInlineStart: 0, top: 7, width: 7, height: 1, background: 'var(--accent)' }} />
                    {c}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Selected photo + analysis */}
        <div className="stack">
          {media.length === 0 ? (
            <EmptyState title={t('No {pose} photos yet', { pose: pose?.label ?? '' })}>
              {fill(t('Add some in {capture} (tag them with this pose), then analyze them here.'), { capture: <Link to="/capture">{t('Capture')}</Link> })}
            </EmptyState>
          ) : (
            <>
              <div className="row wrap" style={{ gap: 8 }}>
                {media.map((m) => (
                  <button
                    key={m.id}
                    className="thumb"
                    style={{ width: 64, aspectRatio: '3/4', outline: m.id === selId ? '2px solid var(--accent)' : 'none' }}
                    onClick={() => setSelId(m.id)}
                  >
                    {m.thumb_url && <img src={m.thumb_url} alt="" />}
                    <span className="meta" style={{ fontSize: 8, padding: '3px 4px' }}>{shortDate(m.captured_at)}</span>
                  </button>
                ))}
              </div>

              {selected && (
                <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 20, alignItems: 'start' }}>
                  <div className="card">
                    <LandmarkCanvas imageUrl={selected.url} landmarks={analysis?.landmarks ?? null} />
                    <button className="btn primary" style={{ marginTop: 14, width: '100%' }} onClick={runGeometry} disabled={detecting}>
                      <Icon name="pose" size={14} /> {detecting ? t('Analyzing… (first run loads the model)') : analysis ? t('Re-run geometry analysis') : t('Analyze pose geometry')}
                    </button>
                  </div>

                  <div className="card">
                    {review ? (
                      <ReviewPanel r={review} />
                    ) : (
                      <p className="tiny muted" style={{ marginBottom: 14 }}>
                        <Icon name="ai" size={12} /> {t('Not judged yet: this photo goes to your cowork folder with the next pose review (Dashboard).')}
                      </p>
                    )}
                    <div style={review ? { marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--line)' } : undefined}>
                      <p className="card-title" style={{ marginBottom: 10 }}>{t('Geometry check')}</p>
                      {analysis ? (
                        <ScorePanel a={analysis} />
                      ) : (
                        <p className="muted tiny">{t('Run geometry analysis to measure symmetry, proportions and reference-form match for this photo.')}</p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Instant AI coaching through the self-hosted server's own API key. The browser-only build
                  has no server, so there the cowork judge above is the AI read and this card is hidden. */}
              {(aiEnabled || !IS_STATIC) && <div className="card">
                <div className="row spread" style={{ marginBottom: 10 }}>
                  <p className="card-title"><Icon name="ai" size={12} /> {t('AI coach')} {aiEnabled ? `· ${aiModel}` : ''}</p>
                  {aiEnabled && selected && (
                    <button className="btn sm" onClick={runAi} disabled={aiBusy}>
                      {aiBusy ? t('Thinking…') : ai ? t('Re-analyze') : t('Get AI coaching')}
                    </button>
                  )}
                </div>
                {!aiEnabled ? (
                  <p className="tiny muted">
                    {fill(t('Optional AI coaching is disabled. Add {key} to {file} to enable an honest, criteria-based written critique. The local geometry analysis above is always available and fully private.'), {
                      key: <span className="mono">ANTHROPIC_API_KEY</span>,
                      file: <span className="mono">server/.env</span>,
                    })}
                  </p>
                ) : ai ? (
                  <AiPanel ai={ai} />
                ) : (
                  <p className="tiny muted">
                    {t('Runs the selected photo against the same judging rubric. Note: this sends the photo to Anthropic for that one request.')}
                  </p>
                )}
              </div>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Criteria({ label, text }: { label: string; text: string }) {
  return (
    <div>
      <p className="card-title" style={{ marginBottom: 4 }}>{label}</p>
      <p className="tiny muted">{text}</p>
    </div>
  );
}

function ScorePanel({ a }: { a: LocalAnalysis }) {
  const m = a.metrics;
  return (
    <div>
      <BigScore value={a.form_score} caption={a.form_score == null ? t('Not geometrically scored') : t('Form score')} />
      <div style={{ marginTop: 18 }}>
        <ScoreBar label={t('Symmetry')} value={a.symmetry_score} hint={t('Left and right balance, measured from the photo.')} />
        <ScoreBar label={t('Reference-form')} value={a.ref_match_score} hint={t("Closeness of joint angles to the guide's stylized ideal.")} />
      </div>
      {m && (
        <>
          <div className="row wrap" style={{ gap: 14, marginTop: 14, fontSize: 12 }}>
            <Metric label={t('Shoulder : waist')} value={fmt.fixed(m.vTaper, 2)} />
            <Metric label={t('Shoulder width')} value={fmt.fixed(m.shoulderWidth, 2)} />
            <Metric label={t('Hip width')} value={fmt.fixed(m.hipWidth, 2)} />
            <Metric label={t('Confidence')} value={fmt.percent(m.confidence ?? 0)} />
          </div>
          <details style={{ marginTop: 12 }}>
            <summary className="tiny mono" style={{ cursor: 'pointer', color: 'var(--accent)' }}>{t('Symmetry detail')}</summary>
            <div className="tiny muted" style={{ marginTop: 8, lineHeight: 1.8 }}>
              {t('shoulder tilt {shoulder}° · hip tilt {hip}° · arm Δ {arm}° · elbow Δ {elbow}° · leg Δ {leg}°', {
                shoulder: fmt.number(m.symmetry.shoulderTilt, 1), hip: fmt.number(m.symmetry.hipTilt, 1), arm: fmt.number(m.symmetry.armElevationDiff, 1),
                elbow: fmt.number(m.symmetry.elbowAngleDiff, 1), leg: fmt.number(m.symmetry.legAngleDiff, 1) })}
            </div>
          </details>
          {m.notes.map((n, i) => (
            <p key={i} className="tiny" style={{ marginTop: 10, color: 'var(--text-dim)', fontStyle: 'italic' }}>
              {t(n)}
            </p>
          ))}
        </>
      )}
    </div>
  );
}

function ReviewPanel({ r }: { r: PoseReview }) {
  return (
    <div>
      <div className="row spread" style={{ marginBottom: 10 }}>
        <p className="card-title"><Icon name="ai" size={12} /> {t('AI judge')}</p>
        <span className="pill solid">{t('grade {grade}', { grade: r.grade })}</span>
      </div>
      {CRITERIA.some((c) => r.scores?.[c] != null) && (
        <div style={{ marginBottom: 12 }}>
          {CRITERIA.filter((c) => r.scores?.[c] != null).map((c) => (
            <ScoreBar key={c} label={t(CRITERION_LABEL[c])} value={r.scores![c]! * 10} />
          ))}
        </div>
      )}
      {r.lagging && r.lagging.length > 0 && (
        <p className="tiny" style={{ marginBottom: 8 }}><b>{t('Lagging:')}</b> {r.lagging.join(', ')}</p>
      )}
      <div data-clamp="6">
        <p className="tiny" style={{ color: 'var(--text-dim)' }}>{r.summary}</p>
        {r.strengths.length > 0 && <Section title={t('Strengths')}>{r.strengths.map((s, i) => <li key={i}>{s}</li>)}</Section>}
        {r.fixes.length > 0 && <Section title={t('Fix')}>{r.fixes.map((s, i) => <li key={i}>{s}</li>)}</Section>}
        {r.next && <p className="tiny" style={{ marginTop: 8 }}><b>{t('Next:')}</b> {r.next}</p>}
      </div>
      <p className="tiny muted" style={{ marginTop: 6 }}>
        {r.fromPhoto
          ? t('Judged from the photo by your AI runner. The check below is the app’s own measurement.')
          : t('Judged from the numbers only: no photo went with that request. The check below is the app’s own measurement.')}
      </p>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div style={{ color: 'var(--text)', fontSize: 18, fontFamily: 'var(--display)' }}>{value}</div>
      <div className="tiny" style={{ color: 'var(--text-mute)' }}>{label}</div>
    </div>
  );
}

function AiPanel({ ai }: { ai: AiCoaching }) {
  return (
    <div className="stack" style={{ gap: 14 }}>
      <p style={{ fontStyle: 'italic' }}>{ai.overall_impression}</p>
      <div className="banner tiny">{t('Pose match: {match}', { match: ai.estimated_pose_match })}</div>
      <Section title={t('Strengths')}>
        {ai.strengths.map((s, i) => (
          <li key={i}><b>{s.area}.</b> {s.note}</li>
        ))}
      </Section>
      <Section title={t('Improvements')}>
        {ai.improvements.map((s, i) => (
          <li key={i}>
            <span className="pill" style={{ marginInlineEnd: 8, color: s.priority === 'high' ? 'var(--bad)' : s.priority === 'medium' ? 'var(--warn)' : 'var(--text-dim)' }}>{s.priority}</span>
            <b>{s.area}.</b> {s.note}
          </li>
        ))}
      </Section>
      {ai.pose_specific_cues.length > 0 && (
        <Section title={t('Drill these cues')}>
          {ai.pose_specific_cues.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
        </Section>
      )}
      {ai.conditioning_notes && <p className="tiny muted">{t('Conditioning: {notes}', { notes: ai.conditioning_notes })}</p>}
      <p className="tiny" style={{ color: 'var(--text-mute)', fontStyle: 'italic' }}>
        {t('Caveats: {caveats} · confidence {confidence} · model {model}', { caveats: ai.honesty_caveats, confidence: fmt.percent(ai.confidence ?? 0), model: ai.model })}
      </p>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="card-title" style={{ marginBottom: 6 }}>{title}</p>
      <ul className="stack" style={{ gap: 6, listStyle: 'none', fontSize: 14, color: 'var(--text-dim)' }}>{children}</ul>
    </div>
  );
}
