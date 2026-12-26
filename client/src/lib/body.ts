// Body measurements, kept the same way GymTracker keeps them, so the two apps agree:
//   • weight in kg, girths in cm, stored; shown in the reader's shared units (appFont, standard 41)
//   • the same sites, ids and labels as GymTracker's GIRTH_FIELDS (one value per site)
//   • scale data both apps read from the AI runner's shared-body.json (weight, body fat, muscle,
//     bone, water), merged in only for the athlete marked as me, and only where this app has no
//     value of its own for that day (GymTracker's rule too: coworkMergeFeedBody).
import type { BodyComp } from './types';
import { parseJSON } from './i18n';

// Labels stay English here; translate where shown: t(s.label).
// i18n-keys: Neck | Chest | Waist | Hips | Biceps | Thigh | Calf | Shoulders | Forearm | Wrist | Ankle
export const GIRTH_SITES = [
  { id: 'neck', label: 'Neck' },
  { id: 'chest', label: 'Chest' },
  { id: 'waist', label: 'Waist' },
  { id: 'hips', label: 'Hips' },
  { id: 'biceps', label: 'Biceps' },
  { id: 'thigh', label: 'Thigh' },
  { id: 'calf', label: 'Calf' },
  { id: 'shoulders', label: 'Shoulders' },
  { id: 'forearm', label: 'Forearm' },
  { id: 'wrist', label: 'Wrist' },
  { id: 'ankle', label: 'Ankle' },
] as const;
export type Site = (typeof GIRTH_SITES)[number]['id'];

const LB = 0.45359237;
export const toKg = (w: number | null | undefined, unit?: string | null) => (w == null ? null : unit === 'lb' ? w * LB : w);

/**
 * Girths by GymTracker's site ids. Entries before 2026-12 kept left and right arm and thigh
 * (arm_l, arm_r, thigh_l, thigh_r): read as their mean, without rewriting what is stored.
 */
export function girths(m: Record<string, number> | null | undefined): Partial<Record<Site, number>> {
  const out: Partial<Record<Site, number>> = {};
  if (!m) return out;
  for (const s of GIRTH_SITES) if (typeof m[s.id] === 'number' && m[s.id] > 0) out[s.id] = m[s.id];
  const mean = (a?: number, b?: number) => {
    const v = [a, b].filter((x): x is number => typeof x === 'number' && x > 0);
    return v.length ? v.reduce((x, y) => x + y, 0) / v.length : undefined;
  };
  out.biceps ??= mean(m.arm_l, m.arm_r);
  out.thigh ??= mean(m.thigh_l, m.thigh_r);
  for (const k of Object.keys(out) as Site[]) if (out[k] === undefined) delete out[k];
  return out;
}

/** One day of the runner's shared-body.json (schema in HOUSE-STANDARDS 27). */
export interface SharedDay { date: string; weight_kg?: number | null; body_fat_pct?: number | null; muscle_kg?: number | null; bone_kg?: number | null; water_pct?: number | null; source?: string }

/** Check the shared file like an import (standard 22): only known fields, only sane numbers. */
export function parseSharedBody(v: unknown): SharedDay[] {
  const days = (v as { days?: unknown })?.days;
  if (!Array.isArray(days)) return [];
  const num = (x: unknown, lo: number, hi: number) => (typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi ? x : null);
  return days
    .filter((d) => d && typeof d.date === 'string' && /^\d{4}-\d\d-\d\d$/.test(d.date))
    .map((d) => ({
      date: d.date as string,
      weight_kg: num(d.weight_kg, 20, 400),
      body_fat_pct: num(d.body_fat_pct, 1, 75),
      muscle_kg: num(d.muscle_kg, 5, 200),
      bone_kg: num(d.bone_kg, 0.5, 15),
      water_pct: num(d.water_pct, 20, 85),
      source: typeof d.source === 'string' ? d.source.slice(0, 40) : 'scale',
    }));
}

/** A check-in as the screens show it: kg, the shared sites, and where each part came from. */
export interface Reading {
  date: string;
  weightKg: number | null;
  bodyFatPct: number | null;
  leanKg: number | null;
  muscleKg: number | null;
  boneKg: number | null;
  waterPct: number | null;
  girths: Partial<Record<Site, number>>;
  own: BodyComp | null; // this app's entry for the day, if any (editable, deletable)
  fromScale: boolean; // some values came from shared-body.json
}

/** This app's entries plus the shared scale days, one reading per day, oldest first. */
export function readings(entries: BodyComp[], shared: SharedDay[] = []): Reading[] {
  const byDay = new Map<string, Reading>();
  for (const e of entries) {
    const day = e.measured_at.slice(0, 10);
    const w = toKg(e.weight, e.weight_unit);
    const lean = e.lean_mass != null ? toKg(e.lean_mass, e.weight_unit) : w != null && e.body_fat_pct != null ? w * (1 - e.body_fat_pct / 100) : null;
    const had = byDay.get(day);
    if (had?.own && had.own.id > e.id) continue; // two entries one day: the newer one
    byDay.set(day, { date: day, weightKg: w, bodyFatPct: e.body_fat_pct, leanKg: lean, muscleKg: null, boneKg: null, waterPct: null, girths: girths(e.measurements), own: e, fromScale: false });
  }
  for (const s of shared) {
    const r = byDay.get(s.date) ?? { date: s.date, weightKg: null, bodyFatPct: null, leanKg: null, muscleKg: null, boneKg: null, waterPct: null, girths: {}, own: null, fromScale: false };
    const fill = <K extends 'weightKg' | 'bodyFatPct' | 'muscleKg' | 'boneKg' | 'waterPct'>(k: K, v: number | null | undefined) => {
      if (r[k] == null && v != null) { r[k] = v; r.fromScale = true; }
    };
    fill('weightKg', s.weight_kg);
    fill('bodyFatPct', s.body_fat_pct);
    fill('muscleKg', s.muscle_kg);
    fill('boneKg', s.bone_kg);
    fill('waterPct', s.water_pct);
    if (r.leanKg == null && r.weightKg != null && r.bodyFatPct != null) r.leanKg = r.weightKg * (1 - r.bodyFatPct / 100);
    byDay.set(s.date, r);
  }
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** The reading on or before a day (for a timelapse frame's caption). */
export function readingOn(list: Reading[], day: string): Reading | null {
  let hit: Reading | null = null;
  for (const r of list) if (r.date <= day) hit = r; else break;
  return hit;
}

// ---- the shared file, read through appFont.cloud and kept for offline use ------------------------
const CACHE = 'bpc-shared-body';
type Cloud = { signedIn(): boolean; read(name: string, max?: number): Promise<string | null> };
const cloud = (): Cloud | null => (typeof window !== 'undefined' && (window as unknown as { appFont?: { cloud?: Cloud } }).appFont?.cloud) || null;

/** The last copy read, instantly (this device first, standard 38). */
export function cachedSharedBody(): SharedDay[] {
  try {
    return parseSharedBody(JSON.parse(localStorage.getItem(CACHE) || 'null'));
  } catch {
    return [];
  }
}

/** Read shared-body.json when signed in; never writes it (the runner owns it). */
export async function refreshSharedBody(): Promise<SharedDay[]> {
  const c = cloud();
  if (!c?.signedIn()) return cachedSharedBody();
  const text = await c.read('shared-body.json', 5e6).catch(() => null);
  if (!text) return cachedSharedBody();
  let v: unknown = null;
  try {
    v = parseJSON(text, 5e6);
  } catch {
    return cachedSharedBody();
  }
  const days = parseSharedBody(v);
  try {
    localStorage.setItem(CACHE, JSON.stringify({ days }));
  } catch { /* storage full: the live copy still works */ }
  return days;
}
