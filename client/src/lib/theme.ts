/**
 * House standard 24: the shared base theme list (font.js) plus this app's two own palettes as
 * extras, Ink (bronze on near-black) and Marble (gold on warm paper). Since 2026-12 every theme,
 * these two included, wears the same flat look (theme.css maps --t-* onto the app's variables);
 * a reader who chose Ink or Marble keeps it. "System" follows the device (font.js).
 */
import { t } from './i18n';

interface HouseTheme { id: string; dark: boolean }
interface HouseThemes {
  addThemes?(list: { id: string; label: string; dark: boolean; colors: Record<string, string> }[]): number;
  theme?(): string;
  themeNow?(): HouseTheme;
}
const fontJs = (): HouseThemes => (window as unknown as { appFont?: HouseThemes }).appFont ?? {};

// All eleven house colours, from theme.css (lines blended onto the background, since the house
// palette is opaque hex).
// i18n-keys: Ink | Marble
export const EXTRA_THEMES = [
  { id: 'ink', label: 'Ink', dark: true, colors: {
    bg: '#0c0b08', surface: '#15120c', surface2: '#1d1910', line: '#3d3220', text: '#ece4d4', dim: '#b3a88f',
    accent: '#c69a4c', 'on-accent': '#0c0b08', good: '#7bbf8a', warn: '#d8a14a', bad: '#cf6f5e' } },
  { id: 'marble', label: 'Marble', dark: false, colors: {
    bg: '#f3ecdd', surface: '#efe7d5', surface2: '#e9dfcb', line: '#d6c8a9', text: '#2c2318', dim: '#6e6150',
    accent: '#8a6626', 'on-accent': '#fffaf0', good: '#4f7a53', warn: '#94631f', bad: '#a14b35' } },
];

/** Register Ink and Marble once, at start-up (labels in the reader's language). */
export function registerThemes() {
  const appFont = fontJs();
  appFont.addThemes?.(EXTRA_THEMES.map((x) => ({ ...x, label: t(x.label) })));
}

/** One look for every theme now; kept as a no-op hook so callers need no change. */
export function followTheme(): () => void {
  document.documentElement.setAttribute('data-theme', 'house');
  return () => {};
}
