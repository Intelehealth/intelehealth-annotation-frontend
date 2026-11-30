/**
 * D5 / P7: the Overview trend is daily, or weekly sums when the median active day has
 * fewer than 20 visits. A short range (14 active days or fewer, e.g. the default
 * Last 7 days) always stays daily, so it never collapses to one or two weekly points.
 */
export const WEEKLY_MEDIAN_BELOW = 20;
export const DAILY_UP_TO_DAYS = 14;

export function trendWeekly(visitsPerActiveDay: number[]): boolean {
  if (visitsPerActiveDay.length <= DAILY_UP_TO_DAYS) return false;
  const sorted = [...visitsPerActiveDay].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] < WEEKLY_MEDIAN_BELOW;
}

export type Grain = 'day' | 'week' | 'month';
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** Sums daily rows (name = YYYY-MM-DD) into weeks (named by their Monday) or months (YYYY-MM). Shared by the tabs and the Excel export (#39). */
export function bucketRows<T extends { name: string }>(rows: T[], grain: Grain): T[] {
  if (grain === 'day') return rows;
  const out = new Map<string, T>();
  for (const r of rows) {
    const d = new Date(`${r.name}T00:00:00Z`);
    if (grain === 'week') d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    const key = grain === 'month' ? r.name.slice(0, 7) : ymd(d);
    const cur = out.get(key);
    if (!cur) { out.set(key, { ...r, name: key }); continue; }
    const acc = cur as Record<string, unknown>;
    for (const [k, v] of Object.entries(r)) if (typeof v === 'number') acc[k] = ((acc[k] as number) ?? 0) + v;
  }
  return [...out.values()];
}

/** Column title for a period at this grain. */
export const grainHead = (grain: Grain) => (grain === 'day' ? 'Date' : grain === 'week' ? 'Week of' : 'Month');
