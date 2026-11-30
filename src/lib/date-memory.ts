/**
 * #54 The queue's date choice, remembered per login and per browser tab (sessionStorage), across workspaces:
 * pick "Last 7 days" in one programme and the next workspace opened in that tab starts on Last 7 days.
 * A new tab starts on Today. Relative choices are stored by name and recomputed, so "Today" is always today;
 * a month, the last working day, All dates or a custom range is stored as its dates.
 */
export type DateRange = { from?: string; to?: string; range?: string };
export type DateChoice = { preset: RelativePreset } | { dates: DateRange };
export type RelativePreset = 'today' | 'week' | '7' | '30' | 'month';
const RELATIVE: RelativePreset[] = ['today', 'week', '7', '30', 'month'];

const ist = (now: Date) => new Date(now.getTime() + 5.5 * 3600_000);
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const daysAgo = (now: Date, n: number) => ymd(new Date(ist(now).getTime() - n * 86400_000));

/** The dates of a relative preset, now (IST). */
export function presetDates(p: RelativePreset, now = new Date()): DateRange {
  if (p === 'today') return { from: daysAgo(now, 0) };
  if (p === '7') return { from: daysAgo(now, 6) };
  if (p === '30') return { from: daysAgo(now, 29) };
  if (p === 'month') return { from: `${daysAgo(now, 0).slice(0, 8)}01` };
  const d = ist(now);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return { from: ymd(d) };
}

/** Default for everyone: Today. */
export const defaultDates = (now = new Date()): DateRange => presetDates('today', now);

/** What to remember for the current dates (`presetKey` = the chip that is on, if any). */
export function choiceOf(dates: DateRange, presetKey?: string): DateChoice {
  if (presetKey && (RELATIVE as string[]).includes(presetKey)) return { preset: presetKey as RelativePreset };
  return { dates: { from: dates.from, to: dates.to, range: dates.range } };
}

/** The dates a remembered choice stands for now (null = nothing usable remembered). */
export function datesOf(choice: unknown, now = new Date()): DateRange | null {
  if (!choice || typeof choice !== 'object') return null;
  const c = choice as { preset?: unknown; dates?: unknown };
  if (typeof c.preset === 'string' && (RELATIVE as string[]).includes(c.preset)) return presetDates(c.preset as RelativePreset, now);
  const d = (c.dates && typeof c.dates === 'object' ? c.dates : {}) as Record<string, unknown>;
  const s = (x: unknown) => (typeof x === 'string' && x ? x : undefined);
  if (s(d.from) || s(d.to) || s(d.range)) return { from: s(d.from), to: s(d.to), range: s(d.range) };
  return null;
}

export const dateMemoryKey = (userId?: string | null) => `mismatch-dates:${userId || 'anon'}`;
