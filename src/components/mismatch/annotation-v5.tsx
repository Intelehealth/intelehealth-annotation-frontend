'use client';

/**
 * AI Use Dashboard, Annotation tab v5 (UI-UX SPEC-dashboard.md D6, 11 Dec 2026): the four-tile strip and the two
 * by-day cards. The breakdown cards (flag list, clinical-team flags, mismatch type, annotator progress) stay in
 * dashboard.tsx. Doctor flags are purple (--flag-*, feedback); clinical-team flags keep --bad red.
 */
import { useRouter } from 'next/navigation';
import { Flag } from 'lucide-react';
import type { DashboardData } from '@/lib/api/mismatch';
import { cn } from '@/lib/utils';
import { Drill, useDrill } from './drill-link';
import { Card } from './diagnosis-v2';
import { Pill } from './overview';

const fmt = (n: number) => n.toLocaleString();
const pc = (n: number, d: number) => (d ? (100 * n) / d : 0);
const f1 = (x: number) => x.toFixed(1);
const shortDay = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const FLAG_DDX = 'color-mix(in srgb, var(--flag-ink) 45%, var(--surface))';

function Tile({ title, number, numberClass, pill, visual, caption }: { title: string; number: React.ReactNode; numberClass?: string; pill?: React.ReactNode; visual: React.ReactNode; caption: React.ReactNode }) {
  return (
    <section aria-label={title} className="flex min-w-0 flex-col rounded-lg border border-border bg-surface p-5 @max-[720px]:p-4">
      <h3 className="min-h-[2.7em] text-[12.5px] font-semibold leading-snug text-muted-foreground @min-[721px]:min-h-0">{title}</h3>
      <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <span className={cn('text-[40px] font-semibold leading-none tracking-tight tabular-nums @max-[720px]:text-[32px]', numberClass)}>{number}</span>
        {pill}
      </div>
      <div className="mt-auto pt-5">{visual}</div>
      <div className="mt-2 min-h-[2.6em] text-xs text-muted-foreground tabular-nums @min-[721px]:min-h-0">{caption}</div>
    </section>
  );
}

const Was = ({ was }: { was: number | null }) => (was === null ? null : <Pill tone="flat">was {fmt(was)}</Pill>);

export function AnnotationGlance({ data, prev, prevLabel }: { data: DashboardData; prev: DashboardData | null; prevLabel: string | null }) {
  const r = data.summary.review;
  const queued = r.done + r.in_progress + r.pending;
  const f = data.doctorFlags;
  const red = r.redFlag ?? 0;
  const vs = prevLabel?.startsWith('deltas vs ') ? prevLabel.replace('deltas ', '') : null;
  const seg = [
    { key: 'Annotated', n: r.done, color: 'var(--chart-1)', m: 'annotated' },
    { key: 'In review', n: r.in_progress, color: 'var(--chart-3)', m: 'in_review' },
    { key: 'To review', n: r.pending, color: 'var(--chart-4)', m: 'to_review' },
  ];
  return (
    <section aria-labelledby="ann-glance" className="grid gap-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="ann-glance" className="text-[15px] font-semibold">At a glance</h2>
        <span className="text-xs text-muted-foreground">mismatch queue · follow-ups not included{vs ? ` · ${vs}` : ''}</span>
      </div>
      <div className="grid grid-cols-4 gap-4 @max-[960px]:grid-cols-2 @max-[720px]:gap-3">
        <Tile title="To review" number={<Drill spec={{ m: 'to_review' }} label="To review" className="no-underline">{fmt(r.pending)}</Drill>}
          pill={<Was was={prev ? prev.summary.review.pending : null} />}
          visual={(
            // Zero segments are not drawn.
            <div role="list" aria-label="Mismatch queue" className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-rule">
              {seg.map((s) => s.n > 0 && <span role="listitem" key={s.key} className="block h-full" style={{ flex: s.n, background: s.color }}><span className="sr-only">{s.key} {s.n}</span></span>)}
            </div>
          )}
          caption={<><Drill spec={{ m: 'in_review' }} label="In review">{fmt(r.in_progress)}</Drill> in review · <Drill spec={{ m: 'annotated' }} label="Annotated">{fmt(r.done)}</Drill> annotated</>} />
        <Tile title="Annotated" number={queued ? <><Drill spec={{ m: 'annotated' }} label="Annotated" className="no-underline">{f1(pc(r.done, queued))}</Drill><small className="ml-1 text-base font-medium text-muted-foreground">%</small></> : '—'}
          visual={<div aria-hidden className="h-2 w-full overflow-hidden rounded-full bg-rule"><div className="h-full rounded-full bg-[var(--chart-1)]" style={{ width: `${pc(r.done, queued)}%` }} /></div>}
          caption={<><Drill spec={{ m: 'annotated' }} label="Annotated">{fmt(r.done)}</Drill> of <Drill spec={{ m: 'queued', k: 'any' }} label="Mismatch queue">{fmt(queued)}</Drill> · discussed {r.done ? <Drill spec={{ m: 'discussed' }} label="Discussed with clinical team">{fmt(r.discussed ?? 0)}</Drill> : '—'}</>} />
        <Tile title="Flagged by doctors" numberClass="text-[var(--flag-ink)]"
          number={f?.visits ? <Drill spec={{ m: 'doctor_flag', k: 'any' }} label="Flagged by doctors" className="no-underline">{fmt(f.visits)}</Drill> : 0}
          pill={<Was was={prev?.doctorFlags ? prev.doctorFlags.visits : null} />}
          visual={(
            <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px] text-[var(--flag-ink)] tabular-nums">
              <Flag className="h-4 w-4 shrink-0" aria-hidden />
              <span className="whitespace-nowrap">Treatment {f?.ttx ? <Drill spec={{ m: 'doctor_flag', k: 'ttx' }} label="Flagged by doctors · Treatment">{fmt(f.ttx)}</Drill> : 0}</span>
              <span aria-hidden>·</span>
              <span className="whitespace-nowrap">Diagnosis {f?.ddx ? <Drill spec={{ m: 'doctor_flag', k: 'ddx' }} label="Flagged by doctors · Diagnosis">{fmt(f.ddx)}</Drill> : 0}</span>
            </span>
          )}
          caption={<>{data.summary.visits ? `${f1(pc(f?.visits ?? 0, data.summary.visits))}%` : '—'} of all visits</>} />
        <Tile title="Flagged by clinical team" number={red ? <Drill spec={{ m: 'red_flag' }} label="Flagged by clinical team" className="no-underline">{fmt(red)}</Drill> : 0}
          visual={red
            ? <span className="flex items-center gap-1.5 text-[13px] text-bad"><Flag className="h-4 w-4 shrink-0" aria-hidden />{fmt(red)} visits</span>
            : <span className="text-[13px] text-muted-foreground/70">None in this period</span>}
          caption={<>of {fmt(r.done)} annotated</>} />
      </div>
    </section>
  );
}

/** Day labels: first, last and every k-th so they never collide. */
const showLabel = (i: number, n: number) => i === 0 || i === n - 1 || (n > 8 && i % Math.ceil(n / 7) === 0 && n - 1 - i >= Math.ceil(n / 14));

export function FlagsByDay({ data }: { data: DashboardData }) {
  const drill = useDrill();
  const router = useRouter();
  const f = data.doctorFlags;
  const by = new Map((f?.byDay ?? []).map((d) => [d.date, d]));
  // Days with visits only (every visit counts, as for the flags); zero-flag days keep their slot.
  const days = (data.tat?.byDay ?? []).filter((d) => d.visits > 0).map((d) => ({ date: d.name, visits: d.visits, ddx: by.get(d.name)?.ddx ?? 0, ttx: by.get(d.name)?.ttx ?? 0, flagged: by.get(d.name)?.visits ?? 0 }));
  const max = Math.max(1, ...days.map((d) => d.ddx + d.ttx));
  return (
    <Card labelId="ann-fbd" title="Doctor flags by day"
      right={(
        <span className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5"><i aria-hidden className="inline-block h-2.5 w-2.5 rounded-sm bg-[var(--flag-ink)]" />Treatment</span>
          <span className="inline-flex items-center gap-1.5"><i aria-hidden className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: FLAG_DDX }} />Diagnosis</span>
        </span>
      )}>
      {!days.length ? <p className="py-6 text-center text-sm text-muted-foreground">No visits in this period</p> : (
        <div className="flex h-[150px] items-end gap-0.5">
          {days.map((d, i) => {
            const n = d.ddx + d.ttx;
            const tip = `${shortDay(d.date)} · ${d.flagged} flagged of ${d.visits} visits`;
            const href = d.flagged && drill ? drill({ m: 'doctor_flag', k: 'any', day: d.date }, `${d.date} · flagged by doctors`) : undefined;
            return (
              <div key={d.date} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
                {n > 0 && <span className="mb-0.5 text-[11px] font-semibold text-[var(--flag-ink)] tabular-nums">{d.flagged}</span>}
                <button type="button" title={tip} aria-label={tip} disabled={!href} onClick={() => href && router.push(href)}
                  className={cn('flex w-full max-w-[22px] flex-col-reverse overflow-hidden rounded-t-[2px] outline-none focus-visible:ring-2 focus-visible:ring-[var(--flag-ink)]', href && 'cursor-pointer')}
                  style={{ height: n ? `${Math.max(6, (100 * n) / max)}px` : '2px', background: n ? undefined : 'var(--control)' }}>
                  {d.ttx > 0 && <span className="block w-full" style={{ flex: d.ttx, background: 'var(--flag-ink)' }} />}
                  {d.ddx > 0 && <span className="block w-full" style={{ flex: d.ddx, background: FLAG_DDX }} />}
                </button>
                <span className="mt-1 h-3.5 whitespace-nowrap text-[10.5px] text-muted-foreground">{showLabel(i, days.length) ? shortDay(d.date) : ''}</span>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

export function AnnotatedByDay({ data }: { data: DashboardData }) {
  const days = data.progress.daily.map((d) => ({ date: String(d.date), n: Object.entries(d).reduce((t, [k, v]) => (k === 'date' ? t : t + (Number(v) || 0)), 0) })).filter((d) => d.n > 0);
  const max = Math.max(1, ...days.map((d) => d.n));
  return (
    <Card labelId="ann-abd" title="Annotated by day">
      {!days.length ? <p className="py-6 text-center text-sm text-muted-foreground">No annotations in this period</p> : (
        <div className="flex h-[150px] items-end gap-0.5">
          {days.map((d, i) => (
            <div key={d.date} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end" title={`${shortDay(d.date)} · ${d.n} annotations`}>
              <span className="mb-0.5 text-[11px] font-semibold tabular-nums">{d.n}</span>
              <span aria-hidden className="block w-full max-w-[22px] rounded-t-[2px] bg-[var(--chart-1)]" style={{ height: `${Math.max(4, (100 * d.n) / max)}px` }} />
              <span className="mt-1 h-3.5 whitespace-nowrap text-[10.5px] text-muted-foreground">{showLabel(i, days.length) ? shortDay(d.date) : ''}</span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
