import { describe, expect, it } from 'vitest';
import { buildPanels, changeParts, defaultRun, runsToShow, type Pick } from './ai-dx-runs';
import type { AiRun } from './ai-runs';

const run = (n: number, names: [string, string?][], q: string[] = []): AiRun => ({
  run: n, diagnoses: names.map(([diagnosis, likelihood], i) => ({ diagnosis, rank: i + 1, likelihood: likelihood ?? 'Low', rationale: [`why ${diagnosis}`] })),
  conclusion: `c${n}`, furtherQuestions: q,
});

describe('runsToShow', () => {
  it('null builds run 1 from the current list; [] stays empty; stored runs are sorted', () => {
    const cur = [{ diagnosis: 'B', rank: 2 }, { diagnosis: 'A', rank: 1 }, { diagnosis: 'Lost', rank: null }];
    const r = runsToShow(null, cur, { rationale: (n) => [`w ${n}`], conclusion: 'c', furtherQuestions: ['q'] });
    expect(r).toHaveLength(1);
    expect(r[0].diagnoses.map((d) => d.diagnosis)).toEqual(['A', 'B']);
    expect(r[0].diagnoses[0].rationale).toEqual(['w A']);
    expect(runsToShow([], cur, { rationale: () => null })).toEqual([]);
    expect(runsToShow([run(2, [['X']]), run(1, [['Y']])], [], { rationale: () => null }).map((x) => x.run)).toEqual([1, 2]);
  });
});

describe('buildPanels', () => {
  // V38378 shape: gastritis picked #1 from run 2; dysmenorrhea dropped, arthritis new; questions changed.
  const r1 = run(1, [['Acute gastritis', 'High'], ['Osteoarthritis'], ['Dysmenorrhea'], ['Acid peptic disease'], ['Nutritional deficiency']], ['q1']);
  const r2 = run(2, [['Acute gastritis', 'High'], ['Osteoarthritis'], ['Arthritis'], ['Acid peptic disease'], ['Nutritional deficiency']], ['q2']);
  const picks: Pick[] = [{ name: 'Acute gastritis', kind: 'clicked', run: 2, rank: 1 }];

  it('filled "=" only in the source run, outlined in the other, change marks and dropped row on run 2', () => {
    const [p1, p2] = buildPanels([r1, r2], picks, null);
    expect(p1.rows[0].mark).toBe('pick-other');
    expect(p1.change).toBeNull();
    expect(p1.dropped).toEqual([]);
    expect(p2.rows[0].mark).toBe('pick');
    expect(p2.rows[2]).toMatchObject({ diagnosis: 'Arthritis', isNew: true });
    expect(p2.dropped).toEqual([{ name: 'Dysmenorrhea', was: 3 }]);
    expect(p2.state).toBe('changed');
    expect(changeParts(p2.change!)).toEqual({ lead: 'vs run 1', bits: ['1 new', '1 dropped', 'questions changed'] });
    expect(p2.questions).toEqual([{ text: 'q2', isNew: true }]);
    expect(p2.droppedQuestions).toEqual(['q1']);
    expect(defaultRun([p1, p2])).toBe(2);
  });

  it('moves, likelihood-only changes, "same as run J", and "same" state', () => {
    const a = run(1, [['URTI', 'High'], ['Rhinitis', 'Low'], ['Pharyngitis'], ['Nasopharyngitis']]);
    const b = run(2, [['URTI', 'High'], ['Rhinitis', 'Low-Moderate'], ['Nasopharyngitis'], ['Pharyngitis']]);
    const c = run(3, [['URTI', 'High'], ['Rhinitis', 'Low'], ['Pharyngitis'], ['Nasopharyngitis']]);
    const d = run(4, [['URTI', 'High'], ['Rhinitis', 'Low'], ['Pharyngitis'], ['Nasopharyngitis']]);
    const ps = buildPanels([a, b, c, d], [{ name: 'URTI', kind: 'clicked', run: 1, rank: 1 }], null);
    expect(ps[1].rows[2].move).toEqual({ dir: 'up', from: 4 });
    expect(ps[1].rows[3].move).toEqual({ dir: 'down', from: 3 });
    expect(ps[1].rows[1].wasLikelihood).toBe('Low');
    expect(ps[2].change!.sameAs).toBe(1);
    expect(changeParts(ps[2].change!).bits).toEqual(['2 moved', 'same as run 1']);
    expect(ps[3].state).toBe('same');
    expect(changeParts(ps[3].change!).bits).toEqual(['same top 5']);
    expect(ps.map((p) => p.rows[0].mark)).toEqual(['pick', 'pick-other', 'pick-other', 'pick-other']);
    expect(defaultRun(ps)).toBe(1);
  });

  it('picks in two runs open on the latest picked run; a pick missing from a run is "Not in run K"', () => {
    const a = run(1, [['URTI'], ['Rhinitis']]);
    const b = run(2, [['Rhinitis'], ['Sinusitis']]);
    const ps = buildPanels([a, b], [{ name: 'URTI', kind: 'clicked', run: 1, rank: 1 }, { name: 'Rhinitis', kind: 'clicked', run: 2, rank: 1 }], null);
    expect(defaultRun(ps)).toBe(2);
    expect(ps[1].notInRun.map((p) => p.name)).toEqual(['URTI']);
    expect(ps[0].notInRun).toEqual([]);
    expect(ps[0].rows[1].mark).toBe('pick-other');
    expect(ps[1].rows[0].mark).toBe('pick');
  });

  it('old data: a pick with no run belongs to the latest run; typed same name; ≈ only in the latest run', () => {
    const a = run(1, [['A'], ['B'], ['C']]);
    const b = run(2, [['A'], ['B'], ['C']]);
    const ps = buildPanels([a, b], [{ name: 'A', kind: 'clicked', run: null, rank: null }, { name: 'B', kind: 'name', run: null, rank: null }], { aiRank: 3 });
    expect(ps[1].rows[0].mark).toBe('pick');
    expect(ps[0].rows[0].mark).toBe('pick-other');
    expect(ps.map((p) => p.rows[1].mark)).toEqual(['typed-same', 'typed-same']);
    expect(ps.map((p) => p.rows[2].mark)).toEqual([null, 'eq']);
    expect(defaultRun(buildPanels([a, b], [], null))).toBe(2);
  });
});
