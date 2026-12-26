// Body measurements agree with GymTracker: kg and cm stored, the same sites, and the runner's
// shared scale days filling only what this app has no value for.
import { describe, it, expect } from 'vitest';
import { girths, readings, readingOn, parseSharedBody, toKg, GIRTH_SITES } from './body';
import type { BodyComp } from './types';

const entry = (id: number, day: string, extra: Partial<BodyComp> = {}): BodyComp => ({
  id, athlete_id: 1, measured_at: day, weight: null, weight_unit: 'kg', body_fat_pct: null, lean_mass: null,
  measurements: {}, source: 'manual', notes: null, ...extra,
});

describe('measurements match GymTracker', () => {
  it('uses GymTracker’s site ids', () => {
    expect(GIRTH_SITES.map((s) => s.id)).toEqual(['neck', 'chest', 'waist', 'hips', 'biceps', 'thigh', 'calf', 'shoulders', 'forearm', 'wrist', 'ankle']);
  });
  it('reads old left/right arm and thigh as their mean, without touching what is stored', () => {
    const m = { arm_l: 40, arm_r: 42, thigh_r: 60, waist: 80 };
    expect(girths(m)).toEqual({ waist: 80, biceps: 41, thigh: 60 });
    expect(m).toEqual({ arm_l: 40, arm_r: 42, thigh_r: 60, waist: 80 });
  });
  it('stores in kg: an old entry in lb reads as kg', () => {
    expect(toKg(220, 'lb')).toBeCloseTo(99.79, 2);
    expect(toKg(90, 'kg')).toBe(90);
  });
  it('a shared scale day fills only empty values, and adds days this app lacks', () => {
    const shared = parseSharedBody({ days: [
      { date: '2026-12-01', weight_kg: 91, body_fat_pct: 14, muscle_kg: 70 },
      { date: '2026-12-02', weight_kg: 90.5 },
      { date: 'junk', weight_kg: 1 },
      { date: '2026-12-03', weight_kg: 9999 },
    ] });
    expect(shared.map((d) => d.date)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03']);
    expect(shared[2].weight_kg).toBeNull(); // out of range: dropped, not trusted
    const r = readings([entry(1, '2026-12-01', { weight: 92, measurements: { waist: 81 } })], shared);
    expect(r[0]).toMatchObject({ date: '2026-12-01', weightKg: 92, bodyFatPct: 14, muscleKg: 70, fromScale: true });
    expect(r[0].girths.waist).toBe(81);
    expect(r[1]).toMatchObject({ date: '2026-12-02', weightKg: 90.5, own: null });
    expect(readingOn(r, '2026-12-01T00:00')?.date).toBe('2026-12-01');
  });
});
