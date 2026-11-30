import type { DashboardData } from '@/lib/api/mismatch';
import { doctorLabel, PLAN_TYPE_LABEL } from '@/lib/api/mismatch';

/**
 * Pure row builders shared by the Excel export, so the sheets carry the same
 * tables as the dashboard tabs. Rates are fractions (0-1) for a % number format.
 */
export type XCell = string | number | null;
export type XCol = { header: string; pct?: boolean; width?: number };

/** One rule for per-doctor rates (Doctors tab, Overview "By doctor", Excel): below this many visits, show a dash. */
export const MIN_DOCTOR_N = 5;
const MIN_N = MIN_DOCTOR_N;
const rate = (n: number, d: number): number | null => (d >= MIN_N ? n / d : null);
const frac = (n: number, d: number): number | null => (d ? n / d : null);

/** D6: one row per consulting doctor (pseudo id), as on the Doctors tab. */
export function doctorTable(data: DashboardData): { cols: XCol[]; rows: XCell[][] } {
  const misBy = new Map((data.doctors ?? []).map((d) => [d.doctor, d]));
  const cols: XCol[] = [
    { header: 'Doctor', width: 16 }, { header: 'Scored' }, { header: 'Top 5 %', pct: true }, { header: 'Top 3 %', pct: true }, { header: 'Top 1 %', pct: true },
    { header: 'TTx cases' }, { header: 'Unchanged %', pct: true }, { header: 'Changed %', pct: true }, { header: 'Not used %', pct: true }, { header: 'Added meds %', pct: true },
    { header: 'Mismatches' }, { header: 'Reviewed' },
  ];
  // #35 the in-the-note times per doctor are on the Turnaround time sheet (By doctor: new vs follow-up).
  const rows = data.ai.byDoctor.map((r): XCell[] => {
    const x = misBy.get(r.name);
    return [
      doctorLabel(r.name), r.scored, rate(r.top5, r.scored), rate(r.top3, r.scored), rate(r.top1, r.scored),
      r.ttxGenerated, rate(r.casesUnchanged, r.ttxGenerated), rate(r.casesChanged, r.ttxGenerated),
      // #36 same base as Unchanged / Changed: the row's TTx cases
      r.casesNotPicked !== undefined ? rate(r.casesNotPicked, r.ttxGenerated) : null, r.casesAdded !== undefined ? rate(r.casesAdded, r.ttxGenerated) : null,
      x ? x.mismatches : null, x ? x.annotated : null,
    ];
  });
  return { cols, rows };
}

/** R2: the whole treatment plan by item type, as on the Treatment tab. */
export function planTable(data: DashboardData): { cols: XCol[]; rows: XCell[][] } {
  const cols: XCol[] = [
    { header: 'Type', width: 14 }, { header: 'AI suggested %', pct: true, width: 22 }, { header: 'Kept %', pct: true }, { header: 'Changed %', pct: true },
    { header: 'Not used %', pct: true }, { header: 'Doctor added %', pct: true }, { header: 'Doctor entered' }, { header: 'Doctor entered %', pct: true },
  ];
  // #35 only the types the AI suggests (medicines today); doctor-entered tests etc. are on their own sheet.
  const rows = (data.plan ?? []).filter((p) => p.aiAvailable).map((p): XCell[] => [
    PLAN_TYPE_LABEL[p.type] ?? p.type,
    ...(p.aiAvailable
      ? [frac(p.generated, p.visits), frac(p.casesUnchanged, p.generated), frac(p.casesChanged, p.generated), frac(p.casesNotPicked, p.generated), frac(p.casesAdded, p.generated)]
      : ['AI not suggesting yet', null, null, null, null]),
    p.doctorEntered, frac(p.doctorEntered, p.visits),
  ]);
  return { cols, rows };
}
