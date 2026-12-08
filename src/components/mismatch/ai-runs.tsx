'use client';

/**
 * "AI runs" section of the visit page (SPEC-ai-runs.md, UI-UX, 8 Dec 2026): shown when a visit has 2+ AI runs.
 * Glance pills · the doctor's diagnoses with their source run and rank · suggestions-by-run matrix · follow-up questions per run.
 * Copy rule C1: labels, values and states only.
 */
import { Fragment, useState, type CSSProperties } from 'react';
import { Check, Layers } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { displayName } from '@/lib/format-display';
import { likelihoodWidth } from '@/lib/visit-v2-logic';
import { doctorItems, dxGroups, glancePills, groupLabel, matrix, questionGroups, sortRuns, type AiRun, type FlatDx, type PickKind, type PickedDx, type Pill } from '@/lib/ai-runs';

const T = { ink: 'text-[#111418]', ink2: 'text-[#3d4450]', ink3: 'text-[#59616c]', line: 'border-[#d9dee5]', attn: 'bg-[#fff4d6]', attnInk: 'text-[#8a4b00]' };
const TONE: Record<Pill['tone'], string> = {
  neutral: 'bg-[#e6e9ee] text-[#3d4450]',
  warn: 'bg-[#fff4d6] text-[#8a4b00]',
  data: 'bg-[#d9e5f7] text-[#14417f]',
};

/** Rank circle: filled = picked, outlined = picked then edited, dashed = typed with the same name, grey = rank not picked. */
function Dot({ rank, mark, size = 26 }: { rank: number | null; mark: PickKind | null; size?: number }) {
  if (rank === null) return <span className="text-[#cfd5dd]" aria-label="not suggested">–</span>;
  const cls =
    mark === 'Y' ? 'bg-[#1d5fbf] text-white'
      : mark === 'M' ? 'border-2 border-[#1d5fbf] bg-white text-[#1d5fbf]'
      : mark === 'name' ? 'border-2 border-dashed border-[#1d5fbf] bg-white text-[#1d5fbf]'
      : 'bg-[#e6e9ee] text-[#3d4450]';
  const label = mark === 'Y' ? 'picked' : mark === 'M' ? 'picked, then edited' : mark === 'name' ? 'typed, same name' : 'not picked';
  return (
    <span className={cn('inline-flex shrink-0 items-center justify-center rounded-full text-xs font-bold', cls)} style={{ width: size, height: size }} aria-label={`rank ${rank}, ${label}`}>
      {rank}
    </span>
  );
}

function LikelihoodBar({ label }: { label: string | null }) {
  if (!label) return null;
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs', T.ink3)}>
      <span className="h-[5px] w-[30px] overflow-hidden rounded-full bg-[#e6e9ee]"><i className="block h-full rounded-full bg-[#59616c]" style={{ width: `${likelihoodWidth(label)}%` }} /></span>
      {label}
    </span>
  );
}

export function AiRuns({ runs: raw, picked, flat }: { runs: AiRun[]; picked: PickedDx[] | null | undefined; flat: FlatDx[] | null | undefined }) {
  const runs = sortRuns(raw);
  const items = doctorItems(picked, flat, runs);
  const groups = dxGroups(runs);
  const rows = matrix(groups, items);
  const qGroups = questionGroups(runs);
  const pills = glancePills(runs, items);
  const [open, setOpen] = useState<string | null>(null);
  const [qSel, setQSel] = useState(qGroups.length - 1);
  const q = qGroups[Math.min(qSel, qGroups.length - 1)];
  const many = groups.length >= 3;
  const colW = groups.length <= 2 ? 68 : 52;
  const cols = `minmax(0,1fr) ${groups.map((g) => `${g.runs.length > 1 ? 92 : colW}px`).join(' ')}`;
  // 3+ run groups on a phone: the name takes its own line, the run circles share the row under it.
  const gridStyle = { '--cols': cols, '--cols-xs': `repeat(${groups.length}, minmax(0,1fr))` } as CSSProperties;
  const gridCls = many ? '[grid-template-columns:var(--cols-xs)] sm:[grid-template-columns:var(--cols)]' : '[grid-template-columns:var(--cols)]';
  const nameCls = many ? 'col-span-full sm:col-span-1' : '';
  const has = (k: PickKind) => items.some((i) => i.kind === k);

  return (
    <section aria-label="AI runs" className={cn('mb-8 rounded-lg border bg-white p-3 sm:p-4 md:p-5', T.line)}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className={cn('text-base font-[650]', T.ink)}>AI runs</h2>
        <span className={cn('text-xs', T.ink3)}>The note was sent to the AI again; each send is a run</span>
      </div>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {pills.map((p) => (
          <Badge key={p.text} variant="outline" className={cn('h-6 gap-1 border-transparent px-2.5 text-xs font-semibold', TONE[p.tone])}>
            {p.icon === 'layers' && <Layers className="h-3.5 w-3.5" aria-hidden />}
            {p.icon === 'check' && <Check className="h-3.5 w-3.5" aria-hidden />}
            {p.text}
          </Badge>
        ))}
      </div>

      {items.length > 0 && (
        <>
          <h3 className={cn('mb-2 text-[13px] font-semibold', T.ink)}>Doctor&apos;s diagnosis</h3>
          <ul className="mb-5 space-y-1.5">
            {items.map((i, k) => (
              <li key={`${k}-${i.name}`} className={cn('flex min-h-[44px] flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-2 text-sm', i.kind === 'N' ? 'border-[#e9c46a] bg-[#fff4d6]' : T.line)}>
                <span className="min-w-0 flex-1">
                  <b className={cn('font-[650]', T.ink)}>{displayName(i.name)}</b>
                  {i.kind === 'M' && <span className={cn('block text-xs', T.ink3)}>AI wording shown; the doctor&apos;s edited wording is in the visit note</span>}
                </span>
                {i.kind === 'N' ? (
                  <span className={cn('text-xs font-semibold', T.attnInk)}>Typed, not from AI</span>
                ) : (
                  <span className={cn('inline-flex items-center gap-1.5 text-xs font-semibold', T.ink2)}>
                    {i.kind === 'name' ? <>Typed · same name as AI run {i.run}</> : i.run !== null && <>Run {i.run} ·</>}
                    <Dot rank={i.rank} mark={i.kind} size={22} />
                    {i.kind === 'M' && <span className="rounded bg-[#e6e9ee] px-1.5 py-0.5 text-[11px] text-[#3d4450]">edited</span>}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      <h3 className={cn('mb-2 text-[13px] font-semibold', T.ink)}>AI suggestions by run</h3>
      <div className={cn('overflow-hidden rounded-lg border text-sm', T.line)} role="table" aria-label="AI suggestions by run">
        <div className={cn('grid items-end border-b bg-[#f6f8fb] text-xs font-semibold', gridCls, T.line, T.ink3)} style={gridStyle} role="row">
          <div className={cn('min-w-0 px-3 py-2', nameCls, many && 'pb-0 sm:pb-2')} role="columnheader">AI suggestion · likelihood</div>
          {groups.map((g) => (
            <div key={g.runs[0]} className={cn('px-0.5 py-2 text-center leading-tight', groups.length > 2 && 'text-[10.5px]')} role="columnheader">
              {groupLabel(g)}
              {g.runs.length > 1 && <span className={cn('block font-normal', T.ink3)}>identical</span>}
              {g.changed === 'list' && <span className={cn('block font-semibold', T.attnInk)}>changed</span>}
              {g.changed === 'likelihood' && <span className={cn('block font-normal', T.ink3)}>likelihood</span>}
            </div>
          ))}
        </div>
        {rows.map((r) => (
          <div key={r.name} className={cn('border-b last:border-b-0', T.line, r.picked && 'bg-[#e8effb]')} role="row">
            <div className={cn('grid items-center', gridCls)} style={gridStyle}>
              <div className={cn('min-w-0 px-3 py-2 break-words', nameCls, many && 'pb-0 sm:pb-2')} role="cell">
                <span className={cn(r.picked ? 'font-[650]' : '', T.ink)}>{displayName(r.name)}</span>
                {r.newInRun !== null && <span className="ml-1.5 rounded bg-[#d9e5f7] px-1.5 py-0.5 text-[11px] font-semibold text-[#14417f]">new in run {r.newInRun}</span>}
                <span className="mt-0.5 flex flex-wrap items-center gap-x-3">
                  {r.inLatest ? <LikelihoodBar label={r.likelihood} /> : <span className={cn('text-xs', T.ink3)}>not in run {runs[runs.length - 1].run}</span>}
                  <button type="button" aria-expanded={open === r.name} onClick={() => setOpen(open === r.name ? null : r.name)}
                    className="-my-3 -mx-2 px-2 py-3 text-xs font-medium text-[#1d5fbf] hover:underline [@media(pointer:fine)]:my-0 [@media(pointer:fine)]:py-0">why</button>
                </span>
              </div>
              {r.cells.map((c, ci) => (
                <div key={ci} className="flex items-center justify-center gap-0.5 py-2" role="cell">
                  <Dot rank={c.rank} mark={c.mark} size={many ? 24 : 26} />
                  {c.move && <span className={cn('text-[10px]', T.ink3)} aria-label={c.move === 'up' ? 'moved up' : 'moved down'}>{c.move === 'up' ? '▲' : '▼'}</span>}
                </div>
              ))}
            </div>
            {open === r.name && (
              <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 px-3 pb-3 text-xs">
                {r.why.map((w) => (
                  <Fragment key={w.label}>
                    <b className={cn('font-semibold', T.ink)}>{w.label}</b>
                    <span className={T.ink2}>{w.rationale === null ? 'Not suggested' : [w.likelihood, ...w.rationale].filter(Boolean).join(' · ')}</span>
                  </Fragment>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      <div className={cn('mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]', T.ink3)}>
        <span className="inline-flex items-center gap-1"><Dot rank={1} mark="Y" size={16} /> picked</span>
        {has('M') && <span className="inline-flex items-center gap-1"><Dot rank={2} mark="M" size={16} /> picked, then edited</span>}
        {has('name') && <span className="inline-flex items-center gap-1"><Dot rank={4} mark="name" size={16} /> typed, same name</span>}
        <span className="inline-flex items-center gap-1"><Dot rank={3} mark={null} size={16} /> rank, not picked</span>
        {groups.length >= 2 && <span>▲▼ moved since the previous run</span>}
      </div>

      {qGroups.some((g) => g.questions.length || g.conclusion) && (
        <div className="mt-5">
          <h3 className={cn('mb-2 text-[13px] font-semibold', T.ink)}>
            AI follow-up questions{qGroups.length === 1 && <span className={cn('font-normal', T.ink3)}> · same in all {runs.length} runs</span>}
          </h3>
          {qGroups.length > 1 && (
            <div className={cn('mb-2 inline-flex overflow-hidden rounded-lg border', T.line)} role="group" aria-label="Run">
              {qGroups.map((g, i) => (
                <button key={g.label} type="button" aria-pressed={i === qSel} onClick={() => setQSel(i)}
                  className={cn('min-h-[44px] px-3 text-sm font-semibold', i === qSel ? 'bg-[#111418] text-white' : cn('bg-white', T.ink2))}>
                  {g.label}
                </button>
              ))}
            </div>
          )}
          {q.conclusion && <p className={cn('mb-2 text-sm', T.ink)}>{q.conclusion}</p>}
          <ol className={cn('divide-y divide-[#eef0f3] rounded-lg border text-sm', T.line)}>
            {q.questions.map((x, i) => (
              <li key={i} className="flex gap-3 px-3 py-2">
                <span className={cn('w-4 shrink-0 text-xs', T.ink3)}>{i + 1}</span>
                <span className={T.ink}>{x.text}{x.isNew && <span className="ml-1.5 rounded bg-[#d9e5f7] px-1.5 py-0.5 text-[11px] font-semibold text-[#14417f]">new</span>}</span>
              </li>
            ))}
            {q.dropped.map((x) => (
              <li key={`d-${x}`} className="flex gap-3 px-3 py-2">
                <span className="w-4 shrink-0" />
                <span className="text-[#6b7280]"><s>{x}</s> · dropped</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
