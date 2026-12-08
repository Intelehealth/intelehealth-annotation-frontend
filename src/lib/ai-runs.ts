/**
 * "AI runs" view (visit page, spec SPEC-ai-runs.md by UI-UX, 8 Dec 2026): pure shaping of `ddx.runs`
 * (every AI run of a visit, gateway shape since 6 Dec 2026) and `ddx.picked` (the doctor's saved list).
 */

export interface RunDx { diagnosis: string; rank: number; likelihood?: string | null; rationale?: string[] }
export interface AiRun { run: number; diagnoses: RunDx[]; conclusion?: string | null; furtherQuestions?: string[] }
export interface PickedDx { diagnosis: string; rank: number | null; run: number | null; modified?: boolean }
/** Fallback source when `ddx.picked` is null: the flattened API items. */
export interface FlatDx { diagnosis: string; rank?: string | number | null; aiAssisted?: string | null; pickedRank?: string | number | null; pickedRun?: number | null }

export type PickKind = 'Y' | 'M' | 'N' | 'name';

const key = (s: string) => s.trim().toLowerCase();
const num = (x: unknown): number | null => (x === null || x === undefined || x === '' || !Number.isFinite(Number(x)) ? null : Number(x));

/** Same list: the same names (case-insensitive, trimmed) in the same order. */
export const sameList = (a: AiRun, b: AiRun) =>
  a.diagnoses.length === b.diagnoses.length && a.diagnoses.every((d, i) => key(d.diagnosis) === key(b.diagnoses[i].diagnosis));
/** Same diagnoses: the same list with the same likelihood words. */
export const sameDx = (a: AiRun, b: AiRun) =>
  sameList(a, b) && a.diagnoses.every((d, i) => (d.likelihood ?? '') === (b.diagnoses[i].likelihood ?? ''));

/** Same follow-up questions, in the same order. */
export const sameQ = (a: AiRun, b: AiRun) => {
  const x = a.furtherQuestions ?? [], y = b.furtherQuestions ?? [];
  return x.length === y.length && x.every((q, i) => key(q) === key(y[i]));
};

/** changed: 'list' = names or order differ from the previous group; 'likelihood' = only likelihood words differ. */
export interface RunGroup { runs: number[]; run: AiRun; changed: false | 'list' | 'likelihood' }

/** Consecutive runs with the same value merge into one group ("Runs 1–4"). */
function groupBy(runs: AiRun[], same: (a: AiRun, b: AiRun) => boolean): RunGroup[] {
  const out: RunGroup[] = [];
  for (const r of runs) {
    const last = out[out.length - 1];
    if (last && same(last.run, r)) { last.runs.push(r.run); last.run = r; } else out.push({ runs: [r.run], run: r, changed: !last ? false : sameList(last.run, r) ? 'likelihood' : 'list' });
  }
  return out;
}

export const groupLabel = (g: RunGroup) => (g.runs.length > 1 ? `Runs ${g.runs[0]}–${g.runs[g.runs.length - 1]}` : `Run ${g.runs[0]}`);

/** One doctor's diagnosis, in the doctor's order. */
export interface DoctorItem { name: string; kind: PickKind; run: number | null; rank: number | null }

/**
 * The doctor's list from `ddx.picked` (fallback: flattened items with Y / M / N).
 * Typed (rank 99, no run) whose name matches an AI suggestion in any run is 'name'; 99 is never kept.
 */
export function doctorItems(picked: PickedDx[] | null | undefined, flat: FlatDx[] | null | undefined, runs: AiRun[]): DoctorItem[] {
  const aiRankIn = (name: string) => {
    for (const r of [...runs].reverse()) {
      const d = r.diagnoses.find((x) => key(x.diagnosis) === key(name));
      if (d) return { run: r.run, rank: d.rank };
    }
    return null;
  };
  const typed = (name: string): DoctorItem => {
    const ai = aiRankIn(name);
    return ai ? { name, kind: 'name', run: ai.run, rank: ai.rank } : { name, kind: 'N', run: null, rank: null };
  };
  if (picked) {
    return picked
      .filter((p) => p.diagnosis)
      .map((p) => (p.run !== null && p.rank !== null && p.rank >= 1 && p.rank <= 5 ? { name: p.diagnosis, kind: p.modified ? 'M' : 'Y', run: p.run, rank: p.rank } : typed(p.diagnosis)));
  }
  return (flat ?? [])
    .filter((d) => d.diagnosis && ['Y', 'M', 'N'].includes(String(d.aiAssisted ?? '')))
    .map((d) => {
      const pr = num(d.pickedRank);
      if (d.aiAssisted === 'N' && pr === null) return typed(d.diagnosis);
      return { name: d.diagnosis, kind: d.aiAssisted === 'M' ? 'M' : 'Y', run: d.pickedRun ?? null, rank: pr ?? num(d.rank) };
    });
}

export interface MatrixCell { rank: number | null; mark: PickKind | null; move: 'up' | 'down' | null }
export interface MatrixRow { name: string; newInRun: number | null; likelihood: string | null; inLatest: boolean; cells: MatrixCell[]; picked: boolean; why: { label: string; likelihood: string | null; rationale: string[] | null }[] }

/** Rows = the union of names over all runs, in first-seen order; one cell per diagnosis group. */
export function matrix(groups: RunGroup[], items: DoctorItem[]): MatrixRow[] {
  const order: { name: string; first: number }[] = [];
  for (const g of groups) for (const d of g.run.diagnoses) if (!order.some((o) => key(o.name) === key(d.diagnosis))) order.push({ name: d.diagnosis, first: g.runs[0] });
  const latest = groups[groups.length - 1]?.run;
  return order.map(({ name, first }) => {
    const mine = items.filter((i) => i.kind !== 'N' && key(i.name) === key(name));
    let prev: number | null = null;
    const cells = groups.map((g, gi) => {
      const rank = g.run.diagnoses.find((d) => key(d.diagnosis) === key(name))?.rank ?? null;
      const hit = mine.find((i) => i.run !== null && g.runs.includes(i.run) && (i.kind === 'name' || i.rank === rank));
      const move = gi > 0 && rank !== null && prev !== null && rank !== prev ? (rank < prev ? 'up' : 'down') : null;
      prev = rank;
      return { rank, mark: hit ? hit.kind : null, move } as MatrixCell;
    });
    const inLatestDx = latest?.diagnoses.find((d) => key(d.diagnosis) === key(name));
    return {
      name,
      newInRun: first > (groups[0]?.runs[0] ?? 1) ? first : null,
      likelihood: inLatestDx?.likelihood ?? null,
      inLatest: !!inLatestDx,
      cells,
      picked: mine.some((i) => i.kind === 'Y' || i.kind === 'M'),
      why: groups.map((g) => {
        const d = g.run.diagnoses.find((x) => key(x.diagnosis) === key(name));
        return { label: groupLabel(g), likelihood: d?.likelihood ?? null, rationale: d ? d.rationale ?? [] : null };
      }),
    };
  });
}

export interface QuestionGroup { label: string; conclusion: string | null; questions: { text: string; isNew: boolean }[]; dropped: string[] }

/** Follow-up questions grouped on their own; "new" / "dropped" compare with the previous group. */
export function questionGroups(runs: AiRun[]): QuestionGroup[] {
  const gs = groupBy(runs, sameQ);
  return gs.map((g, i) => {
    const qs = g.run.furtherQuestions ?? [];
    const before = i > 0 ? gs[i - 1].run.furtherQuestions ?? [] : null;
    return {
      label: groupLabel(g),
      conclusion: g.run.conclusion ?? null,
      questions: qs.map((text) => ({ text, isNew: !!before && !before.some((b) => key(b) === key(text)) })),
      dropped: before ? before.filter((b) => !qs.some((q) => key(q) === key(b))) : [],
    };
  });
}

export interface Pill { text: string; tone: 'neutral' | 'warn' | 'data'; icon?: 'layers' | 'check' }

export function glancePills(runs: AiRun[], items: DoctorItem[]): Pill[] {
  const n = runs.length;
  const out: Pill[] = [];
  if (n >= 1) out.push({ text: `${n} AI run${n === 1 ? '' : 's'}`, tone: 'neutral', icon: 'layers' });
  if (n >= 2) {
    const listChange = runs.findIndex((r, i) => i > 0 && !sameList(runs[i - 1], r));
    const lkChange = runs.findIndex((r, i) => i > 0 && sameList(runs[i - 1], r) && !sameDx(runs[i - 1], r));
    const qChange = runs.findIndex((r, i) => i > 0 && !sameQ(runs[i - 1], r));
    if (listChange < 0 && lkChange < 0 && qChange < 0) out.push({ text: `All ${n} identical`, tone: 'neutral' });
    else if (listChange < 0) out.push({ text: `Same diagnoses in all ${n}`, tone: 'neutral' });
    if (listChange >= 0) out.push({ text: `Diagnoses changed in run ${runs[listChange].run}`, tone: 'warn' });
    if (lkChange >= 0) out.push({ text: `Likelihood changed in run ${runs[lkChange].run}`, tone: 'neutral' });
    if (qChange >= 0) out.push({ text: `Questions changed in run ${runs[qChange].run}`, tone: 'warn' });
  }
  const picks = items.filter((i) => i.kind === 'Y' || i.kind === 'M');
  if (picks.length) {
    const from = [...new Set(picks.map((p) => p.run).filter((r): r is number => r !== null))].sort((a, b) => a - b);
    const src = n >= 2 && from.length ? ` (${from.length === 1 ? `run ${from[0]}` : `runs ${from.slice(0, -1).join(', ')} & ${from[from.length - 1]}`})` : '';
    out.push({ text: `${picks.length} picked from AI${src}`, tone: 'data', icon: 'check' });
  }
  const typed = items.filter((i) => i.kind === 'N').length;
  if (typed) out.push({ text: `${typed} typed, not from AI`, tone: 'warn' });
  const same = items.filter((i) => i.kind === 'name').length;
  if (same) out.push({ text: `${same} typed, same name as AI`, tone: 'neutral' });
  if (n === 0) out.push({ text: 'No AI run for this visit', tone: 'neutral' });
  return out;
}

/** Spec rule (ih-pm to confirm): the section shows only when the visit has 2 or more runs. */
export const showRuns = (runs: AiRun[] | null | undefined): runs is AiRun[] => Array.isArray(runs) && runs.length >= 2;

export const sortRuns = (runs: AiRun[]) => [...runs].sort((a, b) => a.run - b.run);
export { groupBy as groupRuns };
export const dxGroups = (runs: AiRun[]) => groupBy(runs, sameDx);
