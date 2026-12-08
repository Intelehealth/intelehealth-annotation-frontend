/**
 * One "AI diagnosis runs" section on the visit page (SPEC-ai-dx-runs.md, 8 Dec 2026): pure shaping of
 * every AI run into one panel per run, with the doctor's picks marked against each run.
 */
import { sameList, sameQ, type AiRun } from '@/lib/ai-runs';

const key = (s: string) => s.trim().toLowerCase();

/** A doctor's diagnosis that matches an AI name: clicked from a run, or typed with the same name. */
export interface Pick { name: string; kind: 'clicked' | 'name'; run: number | null; rank: number | null; edited?: boolean }

export type Mark = 'pick' | 'pick-other' | 'typed-same' | 'eq' | null;

export interface PanelRow {
  rank: number; diagnosis: string; likelihood: string | null; rationale: unknown;
  mark: Mark; pick: Pick | null;
  /** Against the previous run (runs 2+ only). */
  isNew: boolean; move: { dir: 'up' | 'down'; from: number } | null; wasLikelihood: string | null;
}

export interface Panel {
  run: number;
  rows: PanelRow[];
  /** Picks from another run whose name is not in this run's list. */
  notInRun: Pick[];
  dropped: { name: string; was: number }[];
  /** null on the first run. */
  change: { vs: number; added: number; dropped: number; moved: number; questionsChanged: boolean; sameAs: number | null } | null;
  /** Trigger state against the previous run; null on the first run. Likelihood-only is 'same'. */
  state: 'changed' | 'same' | null;
  pickedHere: boolean;
  conclusion: string | null;
  questions: { text: string; isNew: boolean }[];
  droppedQuestions: string[];
}

/**
 * The runs to show: stored runs (sorted); for an old visit with no stored runs (null) run 1 is built from
 * the current list; an empty array (the AI did not run) stays empty.
 */
export function runsToShow(
  stored: AiRun[] | null | undefined,
  current: { diagnosis: string; rank: number | null; likelihood?: string | null }[],
  extra: { rationale: (name: string) => unknown; conclusion?: string | null; furtherQuestions?: string[] },
): AiRun[] {
  if (Array.isArray(stored)) return [...stored].sort((a, b) => a.run - b.run);
  const list = current.filter((d): d is typeof d & { rank: number } => typeof d.rank === 'number').sort((a, b) => a.rank - b.rank);
  if (!list.length) return [];
  return [{
    run: 1,
    diagnoses: list.map((d) => ({ diagnosis: d.diagnosis, rank: d.rank, likelihood: d.likelihood ?? null, rationale: extra.rationale(d.diagnosis) as string[] })),
    conclusion: extra.conclusion ?? null,
    furtherQuestions: extra.furtherQuestions ?? [],
  }];
}

/** A clicked pick with no stored run belongs to the latest run (pre-runs data); with no rank it takes the rank in that run. */
export function resolvePicks(picks: Pick[], runs: AiRun[]): Pick[] {
  const latest = runs[runs.length - 1];
  return picks.map((p) => {
    if (p.kind !== 'clicked') return p;
    const run = p.run ?? latest?.run ?? null;
    const inRun = runs.find((r) => r.run === run)?.diagnoses.find((d) => key(d.diagnosis) === key(p.name));
    return { ...p, run, rank: p.rank ?? inRun?.rank ?? null };
  });
}

export function buildPanels(runs: AiRun[], rawPicks: Pick[], eq: { aiRank: number } | null): Panel[] {
  const picks = resolvePicks(rawPicks, runs);
  const clicked = picks.filter((p) => p.kind === 'clicked');
  return runs.map((r, i) => {
    const prev = i > 0 ? runs[i - 1] : null;
    const last = i === runs.length - 1;
    const prevRank = (name: string) => prev?.diagnoses.find((d) => key(d.diagnosis) === key(name)) ?? null;
    const rows: PanelRow[] = r.diagnoses.map((d) => {
      const c = clicked.find((p) => key(p.name) === key(d.diagnosis));
      const typed = picks.find((p) => p.kind === 'name' && key(p.name) === key(d.diagnosis));
      const mark: Mark = c ? (c.run === r.run ? 'pick' : 'pick-other') : typed ? 'typed-same' : last && eq && eq.aiRank === d.rank ? 'eq' : null;
      const before = prev ? prevRank(d.diagnosis) : null;
      return {
        rank: d.rank, diagnosis: d.diagnosis, likelihood: d.likelihood ?? null, rationale: d.rationale ?? null,
        mark, pick: c ?? typed ?? null,
        isNew: !!prev && !before,
        move: before && before.rank !== d.rank ? { dir: d.rank < before.rank ? 'up' : 'down', from: before.rank } : null,
        wasLikelihood: before && (before.likelihood ?? null) !== (d.likelihood ?? null) ? before.likelihood ?? null : null,
      };
    });
    const dropped = prev ? prev.diagnoses.filter((d) => !r.diagnoses.some((x) => key(x.diagnosis) === key(d.diagnosis))).map((d) => ({ name: d.diagnosis, was: d.rank })) : [];
    const qChanged = !!prev && !sameQ(prev, r);
    const listChanged = !!prev && !sameList(prev, r);
    const sameAs = prev && listChanged ? runs.slice(0, i - 1).filter((e) => sameList(e, r)).map((e) => e.run).pop() ?? null : null;
    const qs = r.furtherQuestions ?? [], before = prev?.furtherQuestions ?? [];
    return {
      run: r.run,
      rows,
      notInRun: clicked.filter((p) => p.run !== r.run && !r.diagnoses.some((d) => key(d.diagnosis) === key(p.name))),
      dropped,
      change: prev ? { vs: prev.run, added: rows.filter((x) => x.isNew).length, dropped: dropped.length, moved: rows.filter((x) => x.move).length, questionsChanged: qChanged, sameAs } : null,
      state: prev ? (listChanged || qChanged ? 'changed' : 'same') : null,
      pickedHere: clicked.some((p) => p.run === r.run),
      conclusion: r.conclusion ?? null,
      questions: qs.map((text) => ({ text, isNew: !!prev && !before.some((b) => key(b) === key(text)) })),
      droppedQuestions: prev ? before.filter((b) => !qs.some((q) => key(q) === key(b))) : [],
    };
  });
}

/** Opens on the latest run the doctor picked from; with no pick, the latest run. */
export function defaultRun(panels: Panel[]): number | null {
  const picked = panels.filter((p) => p.pickedHere);
  return (picked[picked.length - 1] ?? panels[panels.length - 1])?.run ?? null;
}

/** "vs run 1 · 1 new · 1 dropped · questions changed" / "vs run 2 · same top 5". */
export function changeParts(c: NonNullable<Panel['change']>): { lead: string; bits: string[] } {
  const bits = [
    c.added ? `${c.added} new` : '', c.dropped ? `${c.dropped} dropped` : '', c.moved ? `${c.moved} moved` : '',
    c.questionsChanged ? 'questions changed' : '', c.sameAs ? `same as run ${c.sameAs}` : '',
  ].filter(Boolean);
  return { lead: `vs run ${c.vs}`, bits: bits.length ? bits : ['same top 5'] };
}
