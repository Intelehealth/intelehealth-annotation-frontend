'use client';

/**
 * Paediatric vs general numbers table (the Overview's until v5, D1.4). Diagnosis rows live on the Diagnosis
 * tab (after "Right list, wrong #1"), treatment rows on the Treatment tab (last card). Same cells and drills.
 */
import { Drill } from './drill-link';
import type { AiHeadline, DashboardData } from '@/lib/api/mismatch';

const fmt = (n: number) => n.toLocaleString();
const pctText = (n: number, d: number) => (d ? `${((100 * n) / d).toFixed(1)}%` : '—');

type Row = [label: string, metric: string, value: (h: AiHeadline) => string];
const DX: Row[] = [
  ['Visits', 'visits', (h) => fmt(h.visits)],
  ['In the top 5', 'top5', (h) => pctText(h.top5, h.dxScored)],
  ['In the top 3', 'top3', (h) => pctText(h.top3, h.dxScored)],
  ["AI's #1", 'top1', (h) => pctText(h.top1, h.dxScored)],
];
const TX: Row[] = [
  ['Visits with AI medicines', 'ttx_generated', (h) => pctText(h.ttxGenerated, h.visits)],
  ['AI medicine kept', 'ttx_unchanged', (h) => pctText(h.casesUnchanged, h.ttxGenerated)],
  ['AI medicine changed', 'ttx_changed', (h) => pctText(h.casesChanged, h.ttxGenerated)],
  ['AI medicine not used', 'ttx_not_used', (h) => pctText(h.casesNotPicked, h.ttxGenerated)],
  ['Doctor added a medicine', 'ttx_added', (h) => pctText(h.casesAdded, h.ttxGenerated)],
];

export function PaedTable({ data, kind }: { data: DashboardData; kind: 'dx' | 'tx' }) {
  const { paediatric: ph, adult: ah } = data.ai.headline;
  return (
    <div className="grid max-w-md grid-cols-[minmax(0,1fr)_auto_auto] gap-x-6 gap-y-1.5 px-5 py-4 text-sm">
      <span /><span className="text-right text-xs text-muted-foreground">Paediatric</span><span className="text-right text-xs text-muted-foreground">General</span>
      {(kind === 'dx' ? DX : TX).map(([l, m, v]) => (
        <div key={l} className="contents">
          <span>{l}</span>
          <span className="text-right tabular-nums"><Drill spec={{ m, pop: 'paediatric' }} label={`Paediatric · ${l}`}>{v(ph)}</Drill></span>
          <span className="text-right tabular-nums"><Drill spec={{ m, pop: 'adult' }} label={`General · ${l}`}>{v(ah)}</Drill></span>
        </div>
      ))}
    </div>
  );
}
