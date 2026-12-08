import { describe, expect, it } from 'vitest';
import { gapLabel, runHasWeekday, sparkPoints, topDiagnoses, visitSlots } from './overview-v5';
import type { DxAgg } from '@/lib/api/mismatch';

const t = (...xs: [string, number][]) => xs.map(([date, visits]) => ({ date, visits }));

describe('visitSlots', () => {
  it('weekend-only skip closes up; a weekday run is one break slot', () => {
    // Fri 4 Dec -> Mon 7 Dec: weekend only. Fri 6 Nov -> Mon 16 Nov: holds weekdays.
    expect(visitSlots(t(['2026-12-04', 5], ['2026-12-07', 3]), null, null, '2026-12-08').map((s) => s.kind)).toEqual(['day', 'day']);
    expect(visitSlots(t(['2026-11-06', 5], ['2026-11-16', 3]), null, null, '2026-12-08')).toEqual([
      { kind: 'day', date: '2026-11-06', n: 5 }, { kind: 'gap', from: '2026-11-07', to: '2026-11-15' }, { kind: 'day', date: '2026-11-16', n: 3 },
    ]);
  });
  it('leading gap from the period start, trailing gap stops before today, none without a period', () => {
    const tr = t(['2026-11-16', 9], ['2026-12-02', 4]);
    const s = visitSlots(tr, '2026-11-08', '2026-12-31', '2026-12-08');
    expect(s[0]).toEqual({ kind: 'gap', from: '2026-11-08', to: '2026-11-15' });
    expect(s[s.length - 1]).toEqual({ kind: 'gap', from: '2026-12-03', to: '2026-12-07' });
    // Only today is empty after the last visit day: no mark.
    expect(visitSlots(t(['2026-12-07', 4]), '2026-12-01', '2026-12-08', '2026-12-08').at(-1)).toEqual({ kind: 'day', date: '2026-12-07', n: 4 });
    expect(visitSlots(tr, null, null, '2026-12-08').filter((x) => x.kind === 'gap')).toHaveLength(1);
  });
  it('zero-visit and undated rows are dropped; empty in, empty out', () => {
    expect(visitSlots(t(['unknown', 2], ['2026-12-01', 0]), null, null, '2026-12-08')).toEqual([]);
  });
});

describe('gapLabel', () => {
  it('same month, across a month, single day', () => {
    expect(gapLabel({ from: '2026-11-08', to: '2026-11-15' })).toBe('No visits 8–15 Nov');
    expect(gapLabel({ from: '2026-11-28', to: '2026-12-03' })).toBe('No visits 28 Nov – 3 Dec');
    expect(gapLabel({ from: '2026-11-09', to: '2026-11-09' })).toBe('No visits 9 Nov');
  });
  it('runHasWeekday', () => {
    expect(runHasWeekday('2026-12-05', '2026-12-06')).toBe(false);
    expect(runHasWeekday('2026-12-05', '2026-12-07')).toBe(true);
  });
});

describe('sparkPoints', () => {
  it('low-n days leave the line; under 2 lowN+ days = dots only', () => {
    const r = sparkPoints([{ date: 'a', n: 20, v: 50 }, { date: 'b', n: 1, v: 100 }, { date: 'c', n: 30, v: 60 }], 10, 'pct');
    expect(r.points.map((p) => [p.line, p.low, p.clamped])).toEqual([[50, null, false], [null, 65, true], [60, null, false]]);
    const one = sparkPoints([{ date: 'a', n: 20, v: 50 }, { date: 'b', n: 3, v: 40 }], 10, 'pct');
    expect(one.points.every((p) => p.line === null)).toBe(true);
  });
  it('own range from lowN+ days, min span 20 centred, kept in 0-100; low-n outlier clamped', () => {
    const r = sparkPoints([{ date: 'a', n: 20, v: 40 }, { date: 'b', n: 1, v: 1260 }, { date: 'c', n: 30, v: 50 }], 10, 'min');
    expect(r.domain).toEqual([35, 55]);
    expect(r.points[1]).toMatchObject({ v: 1260, low: 55, clamped: true });
    expect(sparkPoints([{ date: 'a', n: 20, v: 2 }, { date: 'c', n: 30, v: 4 }], 10, 'min').domain).toEqual([0, 20]);
    expect(sparkPoints([{ date: 'a', n: 20, v: 95 }, { date: 'c', n: 30, v: 98 }], 10, 'pct').domain).toEqual([80, 100]);
    const wide = sparkPoints([{ date: 'a', n: 20, v: 40 }, { date: 'c', n: 30, v: 80 }], 10, 'pct').domain;
    expect(wide[0]).toBeCloseTo(34); expect(wide[1]).toBeCloseTo(86);
  });
});

describe('topDiagnoses', () => {
  it('top k by visits; share over scored; parts sum to visits', () => {
    const g = (name: string, visits: number, scored: number, top5: number) => ({ name, visits, scored, top5, picked: 0, top1: 0, top3: 0, addedNonAi: 0, equivalent: 0 }) as DxAgg;
    const r = topDiagnoses([g('b', 10, 8, 6), g('a', 30, 20, 15), g('c', 0, 0, 0)], 8);
    expect(r.map((x) => x.name)).toEqual(['a', 'b']);
    expect(r[0]).toMatchObject({ share: 75, notTop5: 5, noList: 10 });
    expect(r[0].top5 + r[0].notTop5 + r[0].noList).toBe(r[0].visits);
  });
});
