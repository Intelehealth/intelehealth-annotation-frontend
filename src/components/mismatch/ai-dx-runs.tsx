'use client';

/**
 * One "AI diagnosis runs" section (SPEC-ai-dx-runs.md, 8 Dec 2026): a run switcher (2+ runs) and, per run,
 * the AI top 5 matched to the doctor's diagnoses, the change marks against the previous run, and that
 * run's conclusion and questions. Shaping lives in src/lib/ai-dx-runs.ts.
 */
import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Check, Layers } from 'lucide-react';
import { DoctorNote } from './doctor-note';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Likelihood, SecH, type MatchDoctor } from '@/components/mismatch/visit-v2';
import { changeParts, type Mark, type Panel, type PanelRow, type Pick } from '@/lib/ai-dx-runs';
import { displayName } from '@/lib/format-display';
import { cn } from '@/lib/utils';

const T = {
  ink: 'text-[#111418]', ink2: 'text-[#3d4450]', ink3: 'text-[#59616c]', dim: 'text-[#6b7280]',
  line: 'border-[#d9dee5]', match: 'bg-[#e8effb]', attn: 'bg-[#fff4d6]', attnInk: 'text-[#8a4b00]',
};
const GRID = 'grid grid-cols-[minmax(0,1.45fr)_40px_minmax(0,1fr)] @max-[560px]:grid-cols-[minmax(0,1fr)_40px]';
const CELL = 'flex min-h-[44px] items-center px-3 py-2';
const DOC = 'col-span-1 @max-[560px]:col-span-2 @max-[560px]:pl-11 @max-[560px]:pt-0';

function Marker({ m }: { m: Mark | 'plus' }) {
  const base = 'flex h-6 w-6 items-center justify-center rounded-full text-sm font-bold';
  if (m === 'pick') return <span className={cn(base, 'bg-[#1d5fbf] text-white')} aria-label="picked from this run">=</span>;
  if (m === 'pick-other') return <span className={cn(base, 'border-2 border-[#1d5fbf] text-[#1d5fbf]')} aria-label="picked from another run">=</span>;
  if (m === 'typed-same') return <span className={cn(base, 'border-2 border-dashed border-[#1d5fbf] text-[#1d5fbf]')} aria-label="typed, same name as AI">=</span>;
  if (m === 'eq') return <span className={cn(base, 'bg-[#b86e00] text-white')} aria-label="equivalent">≈</span>;
  if (m === 'plus') return <span className={cn(base, 'bg-[#b86e00] text-white')} aria-label="not in the AI list">+</span>;
  return <span className={T.dim}>·</span>;
}

function Doctor({ d, tag }: { d: MatchDoctor; tag?: ReactNode }) {
  return (
    <span>
      <b className={cn('font-[650]', T.ink)} title={d.code ? `SNOMED ${d.code}` : undefined}>{d.name}</b>
      <span className={cn('block text-xs', T.ink3)}>{d.sub}</span>
      {tag}
    </span>
  );
}

const SmallTag = ({ children, tone }: { children: ReactNode; tone: 'data' | 'warn' | 'neutral' }) => (
  <span className={cn('inline-block rounded px-1.5 text-[11px] font-semibold leading-[18px]',
    tone === 'data' && 'bg-[#1d5fbf] text-white', tone === 'warn' && 'bg-[#fff3d6] text-[#7a4d00]', tone === 'neutral' && 'bg-[#e6e9ee] text-[#3d4450]')}>{children}</span>
);

function Row({ r, doctor, eqDoctor, open, onWhy, why }: {
  r: PanelRow; doctor: (p: Pick) => MatchDoctor; eqDoctor: (MatchDoctor & { rule: string }) | null;
  open: boolean; onWhy: () => void; why: (r: unknown) => ReactNode;
}) {
  const strong = r.mark !== null;
  const tint = r.mark === 'pick' ? T.match : r.mark === 'eq' ? T.attn : '';
  const doc = r.mark === 'eq' ? eqDoctor : r.pick ? doctor(r.pick) : null;
  return (
    <div className={cn('border-b last:border-b-0', T.line, tint)} role="row">
      <div className={GRID}>
        <div className={cn(CELL, 'flex-wrap gap-x-2 gap-y-1', strong ? T.ink : T.dim)}>
          <span className={cn('w-6 shrink-0 text-xs', T.ink3)}>#{r.rank}</span>
          <span className={cn('min-w-[8rem] flex-1 break-words', strong && 'font-[650]')}>
            {displayName(r.diagnosis)}
            {r.isNew && <> <SmallTag tone="data">New</SmallTag></>}
            {r.move && <span className="ml-1.5 whitespace-nowrap text-[11px] font-bold text-[#3d4450]">{r.move.dir === 'up' ? '▲' : '▼'} from #{r.move.from}</span>}
          </span>
          <span className="ml-auto inline-flex shrink-0 items-center gap-2">
            <Likelihood label={r.likelihood} />
            {r.wasLikelihood && <span className={cn('whitespace-nowrap text-xs', T.dim)}>· was {r.wasLikelihood}</span>}
            {r.rationale != null && (
              <button type="button" onClick={onWhy} aria-expanded={open}
                className="relative text-xs font-medium text-[#1d5fbf] hover:underline after:absolute after:-inset-x-2 after:-inset-y-3 after:content-['']">why</button>
            )}
          </span>
        </div>
        <div className={cn(CELL, 'justify-center')}><Marker m={r.mark} /></div>
        <div className={cn(CELL, DOC, !doc && '@max-[560px]:hidden')}>
          {doc ? (
            <Doctor d={doc} tag={r.mark === 'eq' && eqDoctor ? <span className="mt-0.5 inline-block"><SmallTag tone="warn">{eqDoctor.rule}</SmallTag></span>
              : r.pick?.edited ? <span className="mt-0.5 inline-block"><SmallTag tone="neutral">edited</SmallTag></span> : undefined} />
          ) : <span className={T.dim}>—</span>}
        </div>
      </div>
      {open && <div className="px-3 pb-3 pl-11">{why(r.rationale)}</div>}
    </div>
  );
}

function LabelRow({ label, tone, marker, d }: { label: string; tone: 'attn' | 'neutral'; marker: Mark | 'plus'; d: MatchDoctor }) {
  return (
    <div className={cn(GRID, 'border-b last:border-b-0', T.line, tone === 'attn' && T.attn)} role="row">
      <div className={cn(CELL, 'text-xs font-semibold', tone === 'attn' ? T.attnInk : T.ink3)}>{label}</div>
      <div className={cn(CELL, 'justify-center')}><Marker m={marker} /></div>
      <div className={cn(CELL, DOC)}><Doctor d={d} /></div>
    </div>
  );
}

function RunPanel({ p, multi, latest, doctor, typed, eqDoctor, why }: {
  p: Panel; multi: boolean; latest: boolean; doctor: (p: Pick) => MatchDoctor; typed: MatchDoctor[];
  eqDoctor: (MatchDoctor & { rule: string }) | null; why: (r: unknown) => ReactNode;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const ch = p.change ? changeParts(p.change) : null;
  // The doctor's ≈ diagnosis has its row only in the latest run; elsewhere it is a typed diagnosis like any other.
  const typedHere = !latest && eqDoctor ? [...typed, { name: eqDoctor.name, sub: eqDoctor.sub, code: eqDoctor.code }] : typed;
  const hasQ = !!p.conclusion || p.questions.length > 0 || p.droppedQuestions.length > 0;
  return (
    <div>
      {ch && (
        <p className={cn('mb-2 text-xs', T.ink3)}>
          {ch.lead}{ch.bits.map((b) => <span key={b}> · <b className={cn('font-[650]', b === 'same top 5' ? T.ink3 : T.attnInk)}>{b}</b></span>)}
        </p>
      )}
      <div className={cn('overflow-hidden rounded-lg border text-sm', T.line)} role="table" aria-label={multi ? `Run ${p.run}: AI diagnoses matched to the doctor's` : "AI diagnoses matched to the doctor's"}>
        <div className={cn(GRID, 'border-b bg-[#f6f8fb] text-xs font-semibold @max-[560px]:hidden', T.line, T.ink3)} role="row">
          <div className="px-3 py-2">AI suggested · likelihood</div><div /><div className="px-3 py-2">Doctor</div>
        </div>
        {p.rows.map((r) => (
          <Row key={`${r.rank}-${r.diagnosis}`} r={r} doctor={doctor} eqDoctor={latest ? eqDoctor : null}
            open={open === r.rank} onWhy={() => setOpen(open === r.rank ? null : r.rank)} why={why} />
        ))}
        {p.dropped.length > 0 && (
          <div className={cn('border-b bg-[#f6f8fb] px-3 py-2.5 text-xs last:border-b-0', T.line, T.ink3)} role="row">
            Dropped since run {p.change?.vs}:{' '}
            {p.dropped.map((d, i) => <span key={d.name}>{i ? ', ' : ''}<del>{displayName(d.name)}</del> · was #{d.was}</span>)}
          </div>
        )}
        {p.notInRun.map((x) => <LabelRow key={`n-${x.name}`} label={`Not in run ${p.run}`} tone="neutral" marker="pick-other" d={doctor(x)} />)}
        {typedHere.map((x) => <LabelRow key={`t-${x.name}`} label="Not in the AI list" tone="attn" marker="plus" d={x} />)}
      </div>
      {hasQ && (
        <details className="mt-3 text-sm">
          <summary className={cn('cursor-pointer py-1 text-[13px]', T.ink2)}>
            AI conclusion and questions{p.change?.questionsChanged && <> · <b className={cn('font-[650]', T.attnInk)}>changed</b></>}
          </summary>
          {p.conclusion && <p className={cn('mt-2', T.ink)}>{p.conclusion}</p>}
          {(p.questions.length > 0 || p.droppedQuestions.length > 0) && (
            <ul className={cn('mt-2 list-disc space-y-0.5 pl-5', T.ink)}>
              {p.questions.map((q, i) => <li key={i}>{q.text}{q.isNew && <> <SmallTag tone="data">New</SmallTag></>}</li>)}
              {p.droppedQuestions.map((q, i) => <li key={`d${i}`} className={T.dim}><del>{q}</del></li>)}
            </ul>
          )}
        </details>
      )}
    </div>
  );
}

export function AiDxRuns({ panels, initialRun, doctor, typed, eqDoctor, why, note }: {
  panels: Panel[];
  /** The doctor's note (2+ runs: shown once above the run tabs). */
  note?: string | null;
  initialRun: number | null;
  /** The doctor cell for a pick (name, role · status · how, SNOMED code). */
  doctor: (p: Pick) => MatchDoctor;
  /** The doctor's diagnoses that are in no run ("Not in the AI list"). */
  typed: MatchDoctor[];
  /** The doctor's diagnosis that a latest-run suggestion says in other words (≈). */
  eqDoctor: (MatchDoctor & { rule: string }) | null;
  why: (r: unknown) => ReactNode;
}) {
  const [sel, setSel] = useState(String(initialRun ?? panels[panels.length - 1]?.run ?? ''));
  const listId = useId();
  const multi = panels.length >= 2;
  const latestRun = panels[panels.length - 1]?.run;
  const pick = (run: string) => {
    setSel(run);
    // Keep the selected trigger visible inside its own scrolling list (never scroll the page).
    const list = document.getElementById(listId), el = list?.querySelector<HTMLElement>(`[data-run="${run}"]`);
    if (list && el) {
      el.focus({ preventScroll: true });
      if (el.offsetLeft < list.scrollLeft || el.offsetLeft + el.offsetWidth > list.scrollLeft + list.clientWidth) list.scrollTo({ left: el.offsetLeft - 8 });
    }
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = panels.findIndex((p) => String(p.run) === sel);
    const next = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? panels.length - 1 : null;
    if (next === null || next < 0 || next >= panels.length) return;
    e.preventDefault();
    pick(String(panels[next].run));
  };
  const nTyped = typed.length;
  return (
    <section aria-label="AI diagnosis runs" className="@container">
      <SecH title="AI diagnosis runs" />
      {(panels.length > 0 || nTyped > 0) && (
        <div className="-mt-1 mb-3 flex flex-wrap gap-1.5 text-xs font-semibold">
          {panels.length > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-[#e6e9ee] px-2.5 py-1 text-[#3d4450]"><Layers className="h-3.5 w-3.5" aria-hidden />{panels.length} AI run{panels.length === 1 ? '' : 's'}</span>}
          {nTyped > 0 && <span className="rounded-full bg-[#fff4d6] px-2.5 py-1 text-[#8a4b00]">{nTyped} typed, not from AI</span>}
        </div>
      )}
      {multi && <DoctorNote text={note} className="mb-3" />}
      {!panels.length ? (
        typed.length ? (
          <div className={cn('overflow-hidden rounded-lg border text-sm', T.line)} role="table" aria-label="The doctor's diagnoses">
            {typed.map((x) => <LabelRow key={x.name} label="Not in the AI list" tone="attn" marker="plus" d={x} />)}
          </div>
        ) : <p className={cn('text-sm', T.ink3)}>No diagnosis recorded</p>
      ) : (
        <Tabs value={sel} onValueChange={pick}>
          {multi && (
            <TabsList id={listId} role="tablist" onKeyDown={onKey} aria-label="AI runs"
              className="mb-3 flex h-auto w-full snap-x snap-proximity justify-start gap-1 overflow-x-auto overscroll-x-contain rounded-[10px] bg-[var(--active)] p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {panels.map((p) => {
                const on = String(p.run) === sel;
                const state = p.state === 'changed' ? 'changed' : p.state === 'same' ? 'same' : '';
                return (
                  <TabsTrigger key={p.run} value={String(p.run)} data-run={p.run} tabIndex={on ? 0 : -1}
                    aria-label={[`Run ${p.run}`, p.pickedHere && 'doctor picked from this run', state].filter(Boolean).join(', ')}
                    className={cn('min-h-11 flex-[1_0_76px] snap-start flex-col gap-0 rounded-lg px-2 py-1.5 transition-none',
                      on ? 'bg-surface text-[#111418] shadow-sm ring-1 ring-[#d9dee5]' : 'text-[#3d4450] hover:bg-surface/60')}>
                    <span className="inline-flex items-center gap-1 text-[13.5px] font-[650]">Run {p.run}{p.pickedHere && <Check className="h-3.5 w-3.5 text-[#1d5fbf]" aria-hidden />}</span>
                    <span className={cn('inline-flex h-4 items-center gap-1 text-[11px] font-semibold', state === 'changed' ? 'text-[#8a4b00]' : T.dim)}>
                      {state === 'changed' && <i className="inline-block h-1.5 w-1.5 rounded-full bg-[#d98a00]" aria-hidden />}{state}
                    </span>
                  </TabsTrigger>
                );
              })}
            </TabsList>
          )}
          {panels.map((p) => (
            <TabsContent key={p.run} value={String(p.run)} className="mt-0 focus-visible:ring-0">
              <RunPanel p={p} multi={multi} latest={p.run === latestRun} doctor={doctor} typed={typed} eqDoctor={eqDoctor} why={why} />
            </TabsContent>
          ))}
        </Tabs>
      )}
    </section>
  );
}
