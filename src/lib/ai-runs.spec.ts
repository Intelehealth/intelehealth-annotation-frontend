import { describe, expect, it } from 'vitest';
import { doctorItems, dxGroups, glancePills, groupLabel, matrix, questionGroups, showRuns, type AiRun } from './ai-runs';

const run = (n: number, names: string[], qs: string[] = ['q1'], lk: string[] = []): AiRun => ({
  run: n, conclusion: `c${n}`, furtherQuestions: qs,
  diagnoses: names.map((diagnosis, i) => ({ diagnosis, rank: i + 1, likelihood: lk[i] ?? 'High', rationale: [`why ${diagnosis} ${n}`] })),
});
const L = ['URTI', 'Acute rhinitis', 'Acute nasopharyngitis', 'Acute pharyngitis', 'Underweight'];

describe('AI runs view', () => {
  it('shows only with 2 or more runs (old visit null, no AI run [])', () => {
    expect([null, undefined, [], [run(1, L)], [run(1, L), run(2, L)]].map(showRuns)).toEqual([false, false, false, false, true]);
  });

  it('4 identical runs merge into one column (V38315)', () => {
    const runs = [1, 2, 3, 4].map((n) => run(n, L));
    const items = doctorItems([{ diagnosis: 'URTI', rank: 1, run: 1 }], null, runs);
    const g = dxGroups(runs);
    expect(g.map(groupLabel)).toEqual(['Runs 1–4']);
    expect(glancePills(runs, items).map((p) => p.text)).toEqual(['4 AI runs', 'All 4 identical', '1 picked from AI (run 1)']);
    expect(matrix(g, items)[0].cells).toEqual([{ rank: 1, mark: 'Y', move: null }]);
    expect(questionGroups(runs)).toHaveLength(1);
  });

  it('2 changed runs: picks from run 1 #1 and run 2 #2, moves, new rows, questions new / dropped', () => {
    const runs = [run(1, ['A', 'B', 'C', 'D', 'E'], ['q1', 'q2']), run(2, ['A', 'D', 'B', 'C', 'F'], ['q1', 'q3'])];
    const items = doctorItems([{ diagnosis: 'A', rank: 1, run: 1 }, { diagnosis: 'D', rank: 2, run: 2, modified: true }, { diagnosis: 'Shoulder strain', rank: 99, run: null }], null, runs);
    expect(items.map((i) => [i.name, i.kind, i.run, i.rank])).toEqual([['A', 'Y', 1, 1], ['D', 'M', 2, 2], ['Shoulder strain', 'N', null, null]]);
    expect(glancePills(runs, items).map((p) => p.text)).toEqual(['2 AI runs', 'Diagnoses changed in run 2', 'Questions changed in run 2', '2 picked from AI (runs 1 & 2)', '1 typed, not from AI']);
    const g = dxGroups(runs);
    expect(g.map((x) => [groupLabel(x), x.changed])).toEqual([['Run 1', false], ['Run 2', 'list']]);
    const m = matrix(g, items);
    expect(m.map((r) => r.name)).toEqual(['A', 'B', 'C', 'D', 'E', 'F']);
    const row = (n: string) => m.find((r) => r.name === n)!;
    expect(row('A').cells.map((c) => c.mark)).toEqual(['Y', null]);
    expect(row('D').cells).toEqual([{ rank: 4, mark: null, move: null }, { rank: 2, mark: 'M', move: 'up' }]);
    expect(row('B').cells[1]).toEqual({ rank: 3, mark: null, move: 'down' });
    expect(row('E')).toMatchObject({ inLatest: false, picked: false });
    expect(row('E').cells[1].rank).toBeNull();
    expect(row('F')).toMatchObject({ newInRun: 2, inLatest: true });
    expect(row('D').why.map((w) => w.label)).toEqual(['Run 1', 'Run 2']);
    const q = questionGroups(runs);
    expect(q[1]).toEqual({ label: 'Run 2', conclusion: 'c2', questions: [{ text: 'q1', isNew: false }, { text: 'q3', isNew: true }], dropped: ['q2'] });
  });

  it('same diagnoses, different questions; likelihood change counts as a diagnosis change', () => {
    const a = [run(1, L, ['x']), run(2, L, ['y'])];
    expect(glancePills(a, []).map((p) => p.text).slice(0, 3)).toEqual(['2 AI runs', 'Same diagnoses in all 2', 'Questions changed in run 2']);
    // V38370: only a likelihood word changed: its own column, but not "Diagnoses changed".
    const b = [run(1, L), run(2, L, ['q1'], ['Low'])];
    expect(dxGroups(b).map((g) => g.changed)).toEqual([false, 'likelihood']);
    expect(glancePills(b, []).map((p) => p.text)).toEqual(['2 AI runs', 'Same diagnoses in all 2', 'Likelihood changed in run 2']);
  });

  it('typed with the same name as an AI suggestion is "name", never 99; fallback reads flattened items', () => {
    const runs = [run(1, L), run(2, L)];
    const items = doctorItems(null, [
      { diagnosis: 'URTI', rank: '1', aiAssisted: 'Y', pickedRank: '1', pickedRun: 1 },
      { diagnosis: 'Acute rhinitis', rank: '2', aiAssisted: 'I' },
      { diagnosis: 'acute pharyngitis', rank: '99', aiAssisted: 'N' },
      { diagnosis: 'Acne', rank: '99', aiAssisted: 'N' },
    ], runs);
    expect(items.map((i) => [i.kind, i.run, i.rank])).toEqual([['Y', 1, 1], ['name', 2, 4], ['N', null, null]]);
    const m = matrix(dxGroups(runs), items);
    expect(m.find((r) => r.name === 'Acute pharyngitis')!.cells[0].mark).toBe('name');
  });
});
