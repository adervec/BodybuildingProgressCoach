// The timelapse plan: one frame per photo day, the newest photo of each pose, fitted to a length.
import { describe, it, expect, vi } from 'vitest';
vi.mock('gifenc', () => ({ GIFEncoder: vi.fn(), quantize: vi.fn(), applyPalette: vi.fn() }));
import { planDays, fitToLength, at, totalMs, MIN_HOLD_MS, MAX_HOLD_MS, END_HOLD_MS } from './timelapse';

const ph = (id: number, date: string, pose: string, created_at = '') => ({ id, date, pose, created_at });

describe('timelapse plan', () => {
  it('one frame per day, newest photo of each pose, other poses and days outside the range left out', () => {
    const days = planDays(
      [ph(1, '2026-01-02', 'fdb', 'a'), ph(2, '2026-01-02', 'fdb', 'b'), ph(3, '2026-01-02', 'bdb'), ph(4, '2026-03-01', 'bdb'), ph(5, '2026-02-01', 'mm'), ph(6, '2025-12-01', 'fdb')],
      ['fdb', 'bdb'], '2026-01-01',
    );
    expect(days.map((d) => d.date)).toEqual(['2026-01-02', '2026-03-01']);
    expect(days[0].picks.map((p) => p?.id)).toEqual([2, 3]);
    expect(days[1].picks.map((p) => p?.id ?? null)).toEqual([null, 4]);
  });

  it('fits any number of days into the length, keeping the first and the last', () => {
    expect(fitToLength(20, 30000)).toEqual({ keep: [...Array(20).keys()], holdMs: Math.floor((30000 - END_HOLD_MS) / 20) });
    expect(fitToLength(3, 60000).holdMs).toBe(MAX_HOLD_MS); // few photos: each held long, not forever
    const big = fitToLength(2000, 15000);
    expect(big.keep[0]).toBe(0);
    expect(big.keep.at(-1)).toBe(1999);
    expect(big.holdMs).toBeGreaterThanOrEqual(MIN_HOLD_MS);
    expect(big.keep.length * big.holdMs + END_HOLD_MS).toBeLessThanOrEqual(15000 + MIN_HOLD_MS);
  });

  it('plays each frame for its hold, fades only into the next, and ends on the last', () => {
    const tm = { holdMs: 1000, fadeMs: 300 };
    expect(at(0, 3, tm)).toMatchObject({ i: 0, fade: 0, done: false });
    expect(at(850, 3, tm).fade).toBeCloseTo(0.5, 5);
    expect(at(2900, 3, tm)).toMatchObject({ i: 2, fade: 0 }); // no fade after the last frame
    expect(at(totalMs(3, tm), 3, tm).done).toBe(true);
  });
});
