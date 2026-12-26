import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../state/store';
import { api, thumbSrc } from '../api';
import { CATEGORIES, categoryLabel } from '../lib/poses';
import type { Category } from '../lib/types';
import { PageHead } from '../components/Layout';
import { Icon } from '../components/Icon';
import { t, inputUnits } from '../lib/i18n';

export function Athletes() {
  const { athletes, refreshAthletes, selectAthlete, current, me, toast } = useApp();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [category, setCategory] = useState<Category>('men_bodybuilding');
  const [height, setHeight] = useState('');
  const [isMe, setIsMe] = useState(false);
  const [busy, setBusy] = useState(false);
  const u = inputUnits();
  const meFirst = !me; // nobody is marked yet: offer it on the new athlete

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      const a = await api.athletes.create({ name: name.trim(), category, height_cm: height ? Math.round(u.toCm(Number(height))) : null });
      if (isMe || (meFirst && athletes.length === 0)) await api.athletes.update(a.id, { is_me: true });
      await refreshAthletes();
      selectAthlete(a.id);
      setName('');
      setHeight('');
      setIsMe(false);
      toast(t('Created {name}', { name: a.name }));
      navigate('/');
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function markMe(id: number, on: boolean) {
    await api.athletes.update(id, { is_me: on });
    await refreshAthletes();
    toast(on ? t('Marked as you') : t('No longer marked as you'));
  }

  async function remove(id: number, n: string) {
    if (!confirm(t('Delete {name} and all their photos, analyses and measurements? This cannot be undone.', { name: n }))) return;
    await api.athletes.remove(id);
    const list = await refreshAthletes();
    if (current?.id === id) selectAthlete(list[0]?.id ?? null);
    toast(t('Deleted {name}', { name: n }));
  }

  // You first, then the rest.
  const list = [...athletes].sort((a, b) => Number(!!b.is_me) - Number(!!a.is_me));

  return (
    <div>
      <PageHead
        title={t('Athletes')}
        lede={t('Each athlete has their own photos, analyses and measurements. Mark the one who is you: the app opens on you, and scale readings from your AI runner join your measurements.')}
      />

      <div className="tiles" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', marginBottom: 24 }}>
        {list.map((a) => (
          <div key={a.id} className={current?.id === a.id ? 'tile on' : 'tile'} style={{ cursor: 'default' }}>
            <button
              type="button"
              className="row"
              style={{ background: 'none', border: 0, color: 'inherit', font: 'inherit', textAlign: 'start', cursor: 'pointer', padding: 0, minHeight: 44 }}
              onClick={() => { selectAthlete(a.id); navigate('/'); }}
            >
              <span className="avatar">{a.latest_thumb ? <img src={thumbSrc(a.latest_thumb)} alt="" /> : a.name[0]?.toUpperCase()}</span>
              <span style={{ minWidth: 0 }}>
                <span className="t-name" style={{ display: 'block' }}>{a.name}{a.is_me ? ` · ${t('Me')}` : ''}</span>
                <span className="t-sub">{categoryLabel(a.category)}</span>
              </span>
            </button>
            <span className="tiny muted">
              {t.n('{n} photo or video', '{n} photos and videos', a.media_count ?? 0)} · {t.n('{n} check-in', '{n} check-ins', a.comp_count ?? 0)}
            </span>
            <div className="row spread">
              <label className="row" style={{ gap: 8, cursor: 'pointer', minHeight: 44 }}>
                <input type="checkbox" checked={!!a.is_me} onChange={(e) => markMe(a.id, e.target.checked)} />
                <span className="tiny">{t('This is me')}</span>
              </label>
              <button className="btn sm danger" onClick={() => remove(a.id, a.name)} aria-label={t('Delete')}>
                <Icon name="trash" size={14} />
              </button>
            </div>
          </div>
        ))}
        {athletes.length === 0 && <p className="muted">{t('No athletes yet. Add yourself below.')}</p>}
      </div>

      <div className="card" style={{ maxWidth: 540 }}>
        <p className="card-title" style={{ marginBottom: 12 }}>{t('New athlete')}</p>
        <form onSubmit={create}>
          <label className="field">
            <span className="lab">{t('Name')}</span>
            <input value={name} onChange={(e) => setName(e.target.value)} enterKeyHint="next" autoComplete="off" />
          </label>
          <label className="field">
            <span className="lab">{t('Division')}</span>
            <select data-tiles="" value={category} onChange={(e) => setCategory(e.target.value as Category)}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{categoryLabel(c)}</option>
              ))}
            </select>
          </label>
          <p className="tiny muted" style={{ margin: '-4px 0 12px' }}>{t('The division sets the routine that comes first. Every pose stays open to every athlete.')}</p>
          <label className="field">
            <span className="lab">{t('Height ({unit}, optional)', { unit: u.l })}</span>
            <input value={height} onChange={(e) => setHeight(e.target.value)} type="number" inputMode="decimal" enterKeyHint="done" />
          </label>
          {!meFirst || athletes.length > 0 ? (
            <label className="row" style={{ gap: 8, cursor: 'pointer', marginBottom: 12, minHeight: 44 }}>
              <input type="checkbox" checked={isMe} onChange={(e) => setIsMe(e.target.checked)} />
              <span className="tiny">{t('This is me')}</span>
            </label>
          ) : (
            <p className="tiny muted" style={{ marginBottom: 12 }}>{t('Your first athlete is marked as you. You can change that later.')}</p>
          )}
          <button className="btn primary" disabled={busy || !name.trim()}>
            <Icon name="plus" size={14} /> {busy ? t('Creating…') : t('Add athlete')}
          </button>
        </form>
      </div>
    </div>
  );
}
