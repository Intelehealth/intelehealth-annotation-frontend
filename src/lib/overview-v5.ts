/**
 * Overview v5 (SPEC-dashboard D1): pure shaping for the tiles' sparks, the Visits bars with break slots,
 * Top diagnoses split bars and the Paediatric vs adult dumbbell. Components stay thin so a restyle
 * touches only markup and CSS.
 */
import type { AiHeadline, DxAgg } from '@/lib/api/mismatch';

const DAY = 86_400_000;
const toTime = (ymd: string) => Date.parse(`${ymd}T00:00:00Z`);
const toYmd = (t: number) => new Date(t).toISOString().slice(0, 10);
export const addDays = (ymd: string, n: number) => toYmd(toTime(ymd) + n * DAY);
const isWeekday = (ymd: string) => { const d = new Date(toTime(ymd)).getUTCDay(); return d >= 1 && d <= 5; };

/** True when any day in [from, to] is Monday-Friday. */
export function runHasWeekday(from: string, to: string): boolean {
  for (let t = toTime(from), end = toTime(to), i = 0; t <= end && i < 7; t += DAY, i++) if (isWeekday(toYmd(t))) return true;
  return false;
}

export type VisitSlot = { kind: 'day'; date: string; n: number } | { kind: 'gap'; from: string; to: string };

/**
 * Days with visits only (5 Nov rule: no blank slots). A skipped run that holds a weekday becomes one
 * narrow break slot; a weekend-only skip closes up. A leading gap starts at the period start and a
 * trailing gap ends at the period end and never covers today (the day isn't over); no period = no leading / trailing mark.
 */
export function visitSlots(trend: { date: string; visits: number }[], from: string | null, to: string | null, today: string): VisitSlot[] {
  const days = trend.filter((d) => d.visits > 0 && /^\d{4}-\d{2}-\d{2}$/.test(d.date)).sort((a, b) => a.date.localeCompare(b.date));
  if (!days.length) return [];
  const out: VisitSlot[] = [];
  const gap = (a: string, b: string) => { if (a <= b && runHasWeekday(a, b)) out.push({ kind: 'gap', from: a, to: b }); };
  if (from && from < days[0].date) gap(from, addDays(days[0].date, -1));
  days.forEach((d, i) => {
    if (i > 0) gap(addDays(days[i - 1].date, 1), addDays(d.date, -1));
    out.push({ kind: 'day', date: d.date, n: d.visits });
  });
  const yesterday = addDays(today, -1);
  const end = to ? (to < yesterday ? to : yesterday) : null;
  const last = days[days.length - 1].date;
  if (end && end > last) gap(addDays(last, 1), end);
  return out;
}

const dm = (ymd: string) => new Date(toTime(ymd)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
/** "No visits 8–15 Nov", "No visits 28 Nov – 3 Dec", "No visits 9 Nov". */
export function gapLabel(g: { from: string; to: string }): string {
  if (g.from === g.to) return `No visits ${dm(g.from)}`;
  if (g.from.slice(0, 7) === g.to.slice(0, 7)) return `No visits ${Number(g.from.slice(8))}–${dm(g.to)}`;
  return `No visits ${dm(g.from)} – ${dm(g.to)}`;
}

export type SparkPoint = { date: string; n: number; v: number; line: number | null; low: number | null; clamped: boolean };

/**
 * Low-n rule (A6): a day under `lowN` is a hollow dot off the line; under 2 days at lowN+, dots only.
 * Scale (polish pass, ih-pm 8 Dec): the range of the lowN+ days (all days if none), padded 15% each side,
 * at least `minSpan` wide (20 pts / 20 min); a smaller range is centred in that span, shifted up if it
 * would go below 0 (and, for rates, down if above 100). A day outside the scale sits on the edge
 * (clamped = true); the tooltip keeps the real value.
 */
export function sparkPoints(rows: { date: string; n: number; v: number | null }[], lowN: number, kind: 'pct' | 'min', minSpan = 20): { points: SparkPoint[]; domain: [number, number] } {
  const real = rows.filter((r): r is { date: string; n: number; v: number } => r.n > 0 && r.v !== null && Number.isFinite(r.v));
  const lineOk = real.filter((r) => r.n >= lowN).length >= 2;
  const base = real.filter((r) => r.n >= lowN);
  const vs = (base.length ? base : real).map((r) => r.v);
  const lo = vs.length ? Math.min(...vs) : 0, hi = vs.length ? Math.max(...vs) : 0;
  let a = lo - 0.15 * (hi - lo), b = hi + 0.15 * (hi - lo);
  if (b - a < minSpan) { const c = (lo + hi) / 2; a = c - minSpan / 2; b = c + minSpan / 2; }
  if (a < 0) { b -= a; a = 0; }
  if (kind === 'pct' && b > 100) { a = Math.max(0, a - (b - 100)); b = 100; }
  const domain: [number, number] = [a, b];
  const points = real.map((r) => {
    const on = lineOk && r.n >= lowN;
    const c = Math.min(Math.max(r.v, domain[0]), domain[1]);
    return { date: r.date, n: r.n, v: r.v, line: on ? c : null, low: on ? null : c, clamped: c !== r.v };
  });
  return { points, domain };
}

export type TopDxRow = { name: string; visits: number; scored: number; top5: number; notTop5: number; noList: number; share: number | null };

/** D1.3: top k doctor's diagnoses by visits; the AI-top-5 share is over scored, never over visits. */
export function topDiagnoses(byDx: DxAgg[], k = 8): TopDxRow[] {
  return [...byDx].filter((r) => r.visits > 0).sort((a, b) => b.visits - a.visits || a.name.localeCompare(b.name)).slice(0, k).map((r) => ({
    name: r.name, visits: r.visits, scored: r.scored, top5: r.top5,
    notTop5: Math.max(0, r.scored - r.top5), noList: Math.max(0, r.visits - r.scored),
    share: r.scored ? (100 * r.top5) / r.scored : null,
  }));
}

export type DumbbellRow = { key: 'top1' | 'top5' | 'kept'; label: string; tab: 'diagnosis' | 'treatment'; paed: number | null; adult: number | null; paedN: number; adultN: number };
const rate = (n: number, d: number) => (d ? (100 * n) / d : null);

/** D1.4: AI's #1 and In AI top 5 over scored, Medicine kept as is over visits with AI medicines. */
export function dumbbellRows(p: AiHeadline, a: AiHeadline): DumbbellRow[] {
  return [
    { key: 'top1', label: "AI's #1", tab: 'diagnosis', paed: rate(p.top1, p.dxScored), adult: rate(a.top1, a.dxScored), paedN: p.dxScored, adultN: a.dxScored },
    { key: 'top5', label: 'In AI top 5', tab: 'diagnosis', paed: rate(p.top5, p.dxScored), adult: rate(a.top5, a.dxScored), paedN: p.dxScored, adultN: a.dxScored },
    { key: 'kept', label: 'Medicine kept as is', tab: 'treatment', paed: rate(p.casesUnchanged, p.ttxGenerated), adult: rate(a.casesUnchanged, a.ttxGenerated), paedN: p.ttxGenerated, adultN: a.ttxGenerated },
  ];
}
