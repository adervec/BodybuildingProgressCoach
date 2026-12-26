import { createElement, useEffect, useRef } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../state/store';
import { categoryLabel } from '../lib/poses';
import { Icon } from './Icon';
import { DisclaimerNotice } from './DisclaimerNotice';
import { thumbSrc } from '../api';
import { applyOrientation, savedOrientation } from '../lib/orientation';
import { t } from '../lib/i18n';

// GymTracker's shell: a fixed top bar (who, the app, the account; then back and the screen's name),
// no sidebar. Home leads with a tile per screen (see Dashboard), so every screen is one tap away.
// Screen names stay English here (module load); translate where shown: t(s.label).
// i18n-keys: Home | Capture | Pose Studio | Mirror | Physique | Compare | Timelapse | Guides | Athletes | Settings
export const SCREENS = [
  { to: '/', label: 'Home', icon: 'dashboard', emoji: '🏠' },
  { to: '/capture', label: 'Capture', icon: 'capture', emoji: '📷' },
  { to: '/pose', label: 'Pose Studio', icon: 'pose', emoji: '🧍' },
  { to: '/mirror', label: 'Mirror', icon: 'camera', emoji: '🪞' },
  { to: '/physique', label: 'Physique', icon: 'physique', emoji: '📏' },
  { to: '/compare', label: 'Compare', icon: 'compare', emoji: '↔️' },
  { to: '/timelapse', label: 'Timelapse', icon: 'timelapse', emoji: '🎞' },
  { to: '/guides', label: 'Guides', icon: 'guide', emoji: '📖' },
  { to: '/athletes', label: 'Athletes', icon: 'athletes', emoji: '👥' },
  { to: '/settings', label: 'Settings', icon: 'download', emoji: '⚙️' },
];

export function Layout() {
  const { current, me } = useApp();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const screen = SCREENS.find((s) => s.to === pathname) ?? SCREENS[0];
  const home = pathname === '/';

  // the page scrolls; a new screen starts at the top
  useEffect(() => window.scrollTo(0, 0), [pathname]);
  useEffect(() => void applyOrientation(savedOrientation()), []); // startup: browsers that can't lock ignore it

  // The account picture (font.js) opens the sync settings.
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = bar.current;
    const go = () => navigate('/settings');
    el?.addEventListener('app-account-click', go);
    return () => el?.removeEventListener('app-account-click', go);
  }, [navigate]);

  const initials = current?.name?.trim()?.[0]?.toUpperCase() ?? '?';
  return (
    <div className="app-shell">
      <header className="topbar" ref={bar}>
        <div className="topbar-brand">
          <Link to="/athletes" className="who" title={t('Athletes')}>
            <span className="avatar sm">{current?.latest_thumb ? <img src={thumbSrc(current.latest_thumb)} alt="" /> : initials}</span>
            <span className="who-text">
              <span className="who-name">{current?.name ?? t('No athlete')}</span>
              <span className="who-cat">
                {!current ? t('Pick or add one') : current.id === me?.id ? t('Me · {division}', { division: categoryLabel(current.category) }) : categoryLabel(current.category)}
              </span>
            </span>
          </Link>
          <Link to="/" className="brand">Living Sculpture</Link>
          <span className="acct">{createElement('app-account')}</span>
        </div>
        <div className="topbar-ctrl">
          {!home ? (
            <button type="button" className="nav-back" onClick={() => (history.length > 1 ? navigate(-1) : navigate('/'))} aria-label={t('Back')}>
              ◀
            </button>
          ) : (
            <span className="nav-back-space" />
          )}
          <span className="topbar-title">
            {!home && <Link to="/">{t('Home')}</Link>}
            {!home && <span className="crumb-sep">›</span>}
            <b>{t(screen.label)}</b>
          </span>
          <Link to="/settings" className="nav-gear" aria-label={t('Settings')}>⚙️</Link>
        </div>
      </header>

      <main className="content">
        <div className="content-inner">
          <Outlet />
        </div>
      </main>

      <DisclaimerNotice />
    </div>
  );
}

/** A screen's heading: short, with an optional one-sentence hint under it. */
export function PageHead({ title, lede }: { kicker?: string; title: string; lede?: string }) {
  return (
    <header className="page-head">
      <h1>{title}</h1>
      {lede && <p className="lede">{lede}</p>}
    </header>
  );
}

export function EmptyState({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="empty">
      <div className="glyph">
        <Icon name="capture" size={32} />
      </div>
      <h3 style={{ marginBottom: 6 }}>{title}</h3>
      <p>{children}</p>
    </div>
  );
}
