/**
 * House standard 20. English is written straight into the code — `t('Saved {n} photos', { n })`,
 * plurals with `t.n('{n} photo', '{n} photos', count)` — and font.js swaps in the chosen language
 * from client/public/locales/<lang>.json (machine translated, and the app says so). The English IS
 * the key. Outside a browser (tests) or before font.js loads, the English is used as written.
 *
 * Numbers, dates and weights the reader sees go through `fmt` (appFont.fmt: the shared language,
 * units, week start and clock), never toFixed or toLocaleString with a hard-coded locale.
 */
type Params = Record<string, string | number>;
interface Fmt {
  number(n: number, o?: { max?: number; min?: number }): string;
  percent(x: number, max?: number): string;
  date(d: Date | string | number, style?: 'full' | 'long' | 'medium' | 'short'): string;
  dateTime(d: Date | string | number, style?: 'full' | 'long' | 'medium' | 'short'): string;
  custom(d: Date | string | number, opts: Intl.DateTimeFormatOptions): string;
  unit(value: number, unit: string, max?: number): string;
  weight?(kg: number, max?: number): string;
}
type House = {
  t?: ((k: string, p?: Params) => string) & { n(one: string, other: string, n: number, p?: Params): string };
  fmt?: Fmt;
  ready?: Promise<unknown>;
  units?: () => 'metric' | 'imperial';
};
const house = (): House => (typeof window !== 'undefined' ? ((window as unknown as { appFont?: House }).appFont ?? {}) : {});

const interp = (s: string, p?: Params) =>
  p ? s.replace(/\{(\w+)\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(p, k) ? String(p[k]) : m)) : s;

export function t(key: string, params?: Params): string {
  const h = house().t;
  return h ? h(key, params) : interp(key, params);
}
t.n = (one: string, other: string, n: number, params?: Params): string => {
  const h = house().t;
  return h ? h.n(one, other, n, params) : interp(n === 1 ? one : other, { n: fmtNumber(n), ...params });
};

function fmtNumber(n: number, max = 2) {
  const f = house().fmt;
  return f ? f.number(n, { max }) : String(Math.round(n * 10 ** max) / 10 ** max);
}

/** The reader's shared units, chosen once for every app (standard 41). */
export const units = (): 'metric' | 'imperial' => house().units?.() ?? 'metric';

/** Parse outside JSON the house way (drops __proto__ keys, refuses oversized input), with a plain fallback. */
export function parseJSON(text: string, maxBytes: number): unknown {
  const pj = (house() as { parseJSON?: (s: string, m: number) => unknown }).parseJSON;
  if (pj) return pj(text, maxBytes);
  if (text.length > maxBytes) throw new Error('too large');
  return JSON.parse(text);
}

/** The shared formatters, with plain fallbacks for tests. */
export const fmt: {
  number(n: number, max?: number): string; fixed(n: number, digits: number): string; percent(x: number, max?: number): string;
  date(d: Date, style?: 'full' | 'long' | 'medium' | 'short'): string; dateTime(d: Date): string; custom(d: Date, opts: Intl.DateTimeFormatOptions): string;
  unit(v: number, unit: string, max?: number): string; weight(kg: number, max?: number): string; length(cm: number, max?: number): string;
} = {
  number: (n: number, max = 2) => fmtNumber(n, max),
  /** A fixed number of decimals (the replacement for toFixed in text the reader sees). */
  fixed: (n: number, digits: number) => {
    const f = house().fmt;
    return f ? f.number(n, { max: digits, min: digits }) : n.toFixed(digits);
  },
  percent: (x: number, max = 0) => house().fmt?.percent(x, max) ?? `${Math.round(x * 100)}%`,
  date: (d: Date, style: 'full' | 'long' | 'medium' | 'short' = 'medium') => house().fmt?.date(d, style) ?? d.toDateString(),
  dateTime: (d: Date) => house().fmt?.dateTime(d) ?? d.toString(),
  custom: (d: Date, opts: Intl.DateTimeFormatOptions) => house().fmt?.custom(d, opts) ?? d.toDateString(),
  unit: (v: number, unit: string, max = 1) => house().fmt?.unit(v, unit, max) ?? `${fmtNumber(v, max)} ${unit}`,
  /** A stored weight (kg) in the reader's units. */
  weight: (kg: number, max = 1) => house().fmt?.weight?.(kg, max) ?? (units() === 'imperial' ? fmt.unit(kg / 0.45359237, 'pound', max) : fmt.unit(kg, 'kilogram', max)),
  /** A stored length (cm) in the reader's units. */
  length: (cm: number, max = 1) => (units() === 'imperial' ? fmt.unit(cm / 2.54, 'inch', max) : fmt.unit(cm, 'centimeter', max)),
};
/** The reader's weight and length units for inputs: what a typed number means. */
export const inputUnits = () => (units() === 'imperial' ? { w: 'lb', l: 'in', toKg: (v: number) => v * 0.45359237, toCm: (v: number) => v * 2.54, fromKg: (kg: number) => kg / 0.45359237, fromCm: (cm: number) => cm / 2.54 } : { w: 'kg', l: 'cm', toKg: (v: number) => v, toCm: (v: number) => v, fromKg: (kg: number) => kg, fromCm: (cm: number) => cm });

/** Resolve once font.js has the chosen language's words (or after a short wait), so the first render is translated. */
export function i18nReady(timeoutMs = 2000): Promise<void> {
  const r = house().ready;
  if (!r) return Promise.resolve();
  return Promise.race([r.then(() => undefined, () => undefined), new Promise<void>((res) => setTimeout(res, timeoutMs))]);
}

/** Show the house working bar while slow work runs (standard 34); plain await without font.js. */
export function busy<T>(work: Promise<T>, label: string): Promise<T> {
  const appFont = house() as { busy?: (w: Promise<T>, l: string) => Promise<T> };
  return appFont.busy ? appFont.busy(work, label) : work;
}
