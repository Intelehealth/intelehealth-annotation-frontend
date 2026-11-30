import { describe, expect, it } from 'vitest';
import { trendWeekly, bucketRows, grainHead } from './trend-grain';

describe('trendWeekly', () => {
  it('Last 7 days stays daily even on low-volume days', () => {
    expect(trendWeekly([3, 5, 2, 8, 4, 6, 1])).toBe(false);
  });
  it('14 active days or fewer stay daily', () => {
    expect(trendWeekly(Array(14).fill(2))).toBe(false);
  });
  it('a longer low-volume range goes weekly (median under 20)', () => {
    expect(trendWeekly(Array(30).fill(12))).toBe(true);
  });
  it('a longer busy range stays daily', () => {
    expect(trendWeekly(Array(30).fill(45))).toBe(false);
  });
  it('no days: daily', () => {
    expect(trendWeekly([])).toBe(false);
  });
});

describe('bucketRows (#39: shared by the tabs and the Excel export)', () => {
  const rows = [{ name: '2026-11-24', n: 1 }, { name: '2026-11-25', n: 2 }, { name: '2026-11-30', n: 4 }, { name: '2026-12-01', n: 8 }];
  it('keeps days, sums weeks (named by Monday) and months', () => {
    expect(bucketRows(rows, 'day')).toEqual(rows);
    expect(bucketRows(rows, 'week')).toEqual([{ name: '2026-11-23', n: 3 }, { name: '2026-11-30', n: 12 }]);
    expect(bucketRows(rows, 'month')).toEqual([{ name: '2026-11', n: 7 }, { name: '2026-12', n: 8 }]);
  });
  it('names the period column', () => {
    expect([grainHead('day'), grainHead('week'), grainHead('month')]).toEqual(['Date', 'Week of', 'Month']);
  });
});
