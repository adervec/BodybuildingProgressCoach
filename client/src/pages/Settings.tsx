import { createElement, useState } from 'react';
import { useApp } from '../state/store';
import { PageHead } from '../components/Layout';
import { openDisclaimer } from '../components/DisclaimerNotice';
import { savedOrientation, saveOrientation, applyOrientation, type OrientationMode } from '../lib/orientation';
import { Backup } from './Backup';
import { t } from '../lib/i18n';

/** Everything that is set once: look, rotation, sync and backup, the legal note. */
export function Settings() {
  const { aiEnabled, aiModel, toast } = useApp();
  const [orient, setOrient] = useState<OrientationMode>(() => savedOrientation());
  async function changeOrient(mode: OrientationMode) {
    setOrient(mode);
    saveOrientation(mode);
    const ok = await applyOrientation(mode);
    if (!ok && mode !== 'auto') toast(t('Saved. This browser cannot lock rotation; it applies in the installed app (Android).'));
  }
  // i18n-keys: Portrait | Landscape | Auto-rotate
  const ORIENTS: [OrientationMode, string][] = [['portrait', 'Portrait'], ['landscape', 'Landscape'], ['auto', 'Auto-rotate']];

  return (
    <div>
      <PageHead title={t('Settings')} />

      <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', alignItems: 'start' }}>
        <section className="card">
          <p className="card-title" style={{ marginBottom: 10 }}>{t('Look')}</p>
          {/* shared pickers from font.js: the font applies to every app by this maker, the theme to this one */}
          {createElement('app-font-picker')}
          <div style={{ marginTop: 12 }}>{createElement('app-theme-picker', { label: t('Theme') })}</div>
        </section>

        <section className="card">
          <p className="card-title" style={{ marginBottom: 10 }}>{t('Screen rotation')}</p>
          <div className="tiles" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
            {ORIENTS.map(([id, label]) => (
              <button key={id} type="button" className={orient === id ? 'tile on' : 'tile'} style={{ minHeight: 56 }} onClick={() => changeOrient(id)}>
                <span className="t-name">{t(label)}</span>
              </button>
            ))}
          </div>
          <p className="card-title" style={{ margin: '16px 0 6px' }}>{t('AI on this server')}</p>
          <p className="tiny muted">{aiEnabled ? t('On: {model}', { model: aiModel }) : t('Off. The AI judge works through cowork instead (Home).')}</p>
          <button type="button" className="btn sm" style={{ marginTop: 14 }} onClick={openDisclaimer}>
            {t('Disclaimer and privacy')}
          </button>
        </section>
      </div>

      <div style={{ marginTop: 20 }}>
        <Backup />
      </div>
    </div>
  );
}
