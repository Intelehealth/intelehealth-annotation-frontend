'use client';

/**
 * AI Use Dashboard v2, Diagnosis tab (UI-UX SPEC-dashboard.md B1-B5, approved 8 Dec 2026):
 * headline + band bar, one "Over time" card (Top 1 and top 5 | Re-sent notes, Chart | Table), the AI runs
 * card, "By doctor's diagnosis", and the older sections folded under "More on diagnosis". Every number drills.
 */
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CartesianGrid, ComposedChart, Line, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts';
import { ChevronDown } from 'lucide-react';
import type { DashboardData, DxAgg } from '@/lib/api/mismatch';
import { bucketRange, type DrillSpec } from '@/lib/drill';
import { bucketRows, grainHead, type Grain } from '@/lib/trend-grain';
import { displayName } from '@/lib/format-display';
import { cn } from '@/lib/utils';
import { Drill, useDrill } from './drill-link';
import { useWrittenView } from './dx-view';
import { useRowFilter } from './shared';
import { FlagRow } from './flag-row';

const fmt = (n: number) => n.toLocaleString();
const pc = (n: number, d: number) => (d ? (100 * n) / d : 0);
const f1 = (x: number) => x.toFixed(1);
const pctTxt = (n: number, d: number) => (d ? `${f1(pc(n, d))}%` : '—');
/** Days (or weeks / months) under this many visits are hollow dots off the line. */
export const LOW_N = 10;
const COLORS = { c1: 'var(--chart-1)', c2: 'var(--chart-2)', c3: 'var(--chart-3)', c4: 'var(--chart-4)', c5: 'var(--chart-5)' };

const shortDay = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const periodLabel = (name: string, grain: Grain) =>
  grain === 'month' ? new Date(`${name}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
    : grain === 'week' ? `wk ${shortDay(name)}` : shortDay(name);

// ---------- small shared pieces ----------

/** Segmented control (aria-pressed buttons). */
export function Seg<T extends string>({ label, value, onChange, options, className }: {
  label: string; value: T; onChange: (v: T) => void; options: { key: T; label: string }[]; className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn('inline-flex shrink-0 gap-0.5 rounded-md bg-raised p-0.5', className)}>
      {options.map((o) => (
        <button key={o.key} type="button" aria-pressed={value === o.key} onClick={() => onChange(o.key)}
          className={cn('min-h-[30px] shrink-0 whitespace-nowrap rounded px-2.5 text-[13px]',
            value === o.key ? 'bg-foreground font-semibold text-surface' : 'text-muted-foreground hover:text-foreground')}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Open state remembered per browser (B5). */
function useStoredOpen(key: string) {
  // Rendered only after the dashboard data loads (client side), so reading storage here cannot mismatch the server HTML.
  const [open, setOpen] = useState(() => { try { return localStorage.getItem(`dash-open:${key}`) === '1'; } catch { return false; } });
  const set = (v: boolean) => {
    setOpen(v);
    try { localStorage.setItem(`dash-open:${key}`, v ? '1' : '0'); } catch { /* storage unavailable */ }
  };
  return [open, set] as const;
}

/** B5 collapsible, closed by default. */
export function MoreItem({ id, title, children }: { id: string; title: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useStoredOpen(id);
  return (
    <section className="rounded-lg border border-border bg-surface">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
        className="flex min-h-[48px] w-full items-center justify-between gap-3 px-5 text-left text-[15px] font-semibold">
        <span className="min-w-0">{title}</span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none', open && 'rotate-180')} />
      </button>
      {open && <div className="border-t border-rule">{children}</div>}
    </section>
  );
}

export const Card = ({ title, right, rightBelow, children, className, labelId }: { title: ReactNode; right?: ReactNode; rightBelow?: boolean; children: ReactNode; className?: string; labelId?: string }) => (
  <section aria-labelledby={labelId} className={cn('min-w-0 rounded-lg border border-border bg-surface p-5 @max-[720px]:p-4', className)}>
    <div className="mb-3.5 flex flex-wrap items-center gap-x-3 gap-y-2">
      <h2 id={labelId} className="text-[15px] font-semibold">{title}</h2>
      {right && <div className={cn('ml-auto flex min-w-0 flex-wrap items-center gap-2', rightBelow && '@max-[720px]:ml-0 @max-[720px]:basis-full')}>{right}</div>}
    </div>
    {children}
  </section>
);

/** A5: scrolls sideways inside its card, first column sticky, right-edge fade while columns are hidden. */
export function ScrollTable({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setMore(el.scrollWidth - el.clientWidth - el.scrollLeft > 4);
    check();
    el.addEventListener('scroll', check, { passive: true });
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => { el.removeEventListener('scroll', check); ro.disconnect(); };
  }, []);
  return (
    <div className="relative">
      <div ref={ref} className={cn('overflow-x-auto', className)}>{children}</div>
      <div aria-hidden className={cn('pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-r from-transparent to-surface transition-opacity', more ? 'opacity-100' : 'opacity-0')} />
    </div>
  );
}
export const tblCls = 'w-full border-collapse text-[13px] tabular-nums [&_th]:whitespace-nowrap [&_th]:border-b [&_th]:border-border [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-right [&_th]:text-xs [&_th]:font-semibold [&_th]:text-muted-foreground [&_td]:whitespace-nowrap [&_td]:border-b [&_td]:border-rule [&_td]:px-2.5 [&_td]:py-2 [&_td]:text-right [&_tr:last-child_td]:border-b-0 [&_th:first-child]:sticky [&_th:first-child]:left-0 [&_th:first-child]:z-[1] [&_th:first-child]:bg-surface [&_th:first-child]:pl-0 [&_th:first-child]:text-left [&_td:first-child]:sticky [&_td:first-child]:left-0 [&_td:first-child]:z-[1] [&_td:first-child]:bg-surface [&_td:first-child]:pl-0 [&_td:first-child]:text-left';

/** A5 phone: a table with more than 4 columns becomes a stacked list; "All columns" shows the table. */
export function PhoneList({ table, list }: { table: ReactNode; list: ReactNode }) {
  const [all, setAll] = useState(false);
  return (
    <>
      <div className="@max-[720px]:hidden">{table}</div>
      <div className="hidden @max-[720px]:block">
        <label className="mb-2 flex min-h-[32px] items-center justify-end gap-2 text-xs font-medium text-muted-foreground">
          All columns
          <button type="button" role="switch" aria-checked={all} onClick={() => setAll(!all)}
            className={cn('relative h-5 w-9 shrink-0 rounded-full transition-colors motion-reduce:transition-none', all ? 'bg-foreground' : 'bg-control')}>
            <span className={cn('absolute left-0 top-0.5 h-4 w-4 rounded-full bg-surface shadow-sm transition-transform motion-reduce:transition-none', all ? 'translate-x-[18px]' : 'translate-x-0.5 dark:bg-muted-foreground')} />
          </button>
        </label>
        {all ? table : list}
      </div>
    </>
  );
}

export function StackRow({ name, n, bar, stats }: { name: ReactNode; n: ReactNode; bar?: ReactNode; stats: [string, ReactNode][] }) {
  return (
    <div className="border-t border-rule py-3 first:border-t-0">
      <div className="flex justify-between gap-3 font-semibold"><span className="min-w-0">{name}</span><span className="whitespace-nowrap text-[12.5px] font-medium text-muted-foreground">{n}</span></div>
      {bar && <div className="mb-1.5 mt-2">{bar}</div>}
      <div className="mt-1 flex flex-wrap gap-x-3.5 gap-y-1 text-[12.5px] text-muted-foreground tabular-nums">
        {stats.map(([l, v]) => <span key={l}>{l} <b className="font-semibold text-foreground">{v}</b></span>)}
      </div>
    </div>
  );
}

/** The four rank bands of the scored visits: #1 | #2-3 | #4-5 | not in top 5. */
const bandsOf = (g: { scored: number; top1: number; top3: number; top5: number }) => [
  { key: '#1', n: g.top1, color: COLORS.c1, m: 'top1' },
  { key: '#2–3', n: g.top3 - g.top1, color: COLORS.c3, m: 'rank_2_3' },
  { key: '#4–5', n: g.top5 - g.top3, color: COLORS.c4, m: 'rank_4_5' },
  { key: 'Not in top 5', n: g.scored - g.top5, color: COLORS.c5, m: 'not_top5' },
];

function MiniBar({ g, h = 12 }: { g: DxAgg; h?: number }) {
  return (
    <div aria-hidden className="flex min-w-[120px] gap-px overflow-hidden rounded-[3px]" style={{ height: h }}>
      {bandsOf(g).map((b) => <span key={b.key} className="block h-full" style={{ flex: b.n, background: b.color }} />)}
    </div>
  );
}

// ---------- B1 headline ----------

function Delta({ now, was }: { now: number; was: number | null }) {
  if (was === null) return null;
  const d = now - was;
  return <span className={cn('font-semibold', d >= 0.05 ? 'text-good' : d <= -0.05 ? 'text-bad' : '')}>{d >= 0 ? '+' : '−'}{f1(Math.abs(d))} pts</span>;
}

function Headline({ data, prev, prevLabel }: { data: DashboardData; prev: DashboardData | null; prevLabel: string | null }) {
  const written = useWrittenView();
  const h = data.ai.headline.all;
  const p = prev?.ai.headline.all ?? null;
  const s = h.dxScored;
  const bands = bandsOf({ scored: s, top1: h.top1, top3: h.top3, top5: h.top5 });
  const W = bands.map((b) => pc(b.n, s));
  const cum = (k: number) => W.slice(0, k).reduce((a, b) => a + b, 0);
  // Bracket k ends exactly at the right edge of the k-th band: the bar's flex track loses 2 px per gap.
  const shown = bands.filter((b) => b.n > 0).length;
  const edge = (k: number) => {
    const before = bands.slice(0, k).filter((b) => b.n > 0).length;
    return `calc((100% - ${2 * Math.max(0, shown - 1)}px) * ${cum(k) / 100} + ${2 * Math.max(0, before - 1)}px)`;
  };
  const vs = prevLabel?.startsWith('deltas vs ') ? prevLabel.replace('deltas ', '') : null;
  const was = (n: number, d: number) => (p && d ? pc(n, d) : null);
  const perCase = h.patterns?.dxScored ? (h.patterns.dxAiSelected / h.patterns.dxScored).toFixed(1) : '—';
  const kpi = (label: string, n: number, m: string, prevN: number | null, lead: boolean) => (
    <div className="min-w-0">
      <div className="text-[13px] font-semibold text-muted-foreground">{label}</div>
      <div className={cn('mt-1 text-[44px] font-bold leading-[1.05] tracking-tight tabular-nums @max-[720px]:text-[34px]', lead && 'text-data')}>
        {s ? <Drill spec={{ m }} label={label}>{f1(pc(n, s))}</Drill> : '—'}<span className="ml-0.5 text-[22px] font-semibold text-muted-foreground @max-[720px]:text-lg">%</span>
      </div>
      <div className="mt-1 text-[12.5px] text-muted-foreground tabular-nums">
        <Delta now={pc(n, s)} was={prevN} />{prevN !== null && ' · '}<b className="font-semibold text-foreground"><Drill spec={{ m }} label={label}>{fmt(n)}</Drill></b> of {fmt(s)}
      </div>
    </div>
  );
  return (
    <Card labelId="h-hl" title="Doctor's diagnosis in the AI list"
      rightBelow
      right={<span className="text-xs text-muted-foreground tabular-nums"><Drill spec={{ m: 'dx_scored' }} label="Visits with an AI list">{fmt(s)}</Drill> visits with an AI list{vs ? ` · ${vs}` : ''}</span>}>
      <div className="grid grid-cols-[auto_auto] items-end justify-start gap-x-12 gap-y-2 @max-[720px]:grid-cols-2 @max-[720px]:gap-x-4">
        {kpi("AI's #1 = doctor's Dx", h.top1, 'top1', p ? was(p.top1, p.dxScored) : null, true)}
        {kpi('In AI top 5', h.top5, 'top5', p ? was(p.top5, p.dxScored) : null, false)}
      </div>
      {s > 0 && (
        <div className="mt-5">
          <div aria-hidden className="relative h-[54px]">
            {[{ t: 0, k: 3, l: 'Top 5' }, { t: 19, k: 2, l: 'Top 3' }, { t: 38, k: 1, l: 'Top 1' }].map((b) => (
              <div key={b.l} className="absolute left-0 h-4 rounded-t-[3px] border-[1.5px] border-b-0 border-muted-foreground" style={{ top: b.t, width: edge(b.k) }}>
                <span className="absolute -top-[9px] left-1.5 whitespace-nowrap bg-surface px-1.5 text-[11.5px] font-bold text-foreground @max-[720px]:text-[11px]">{b.l} <em className="font-semibold not-italic text-muted-foreground">{f1(cum(b.k))}%</em></span>
              </div>
            ))}
          </div>
          <div role="list" aria-label="Where the doctor's diagnosis sat in the AI list" className="flex h-[30px] gap-0.5">
            {bands.map((b, i) => b.n > 0 && (
              <div key={b.key} role="listitem" className="h-full first:rounded-l last:rounded-r" style={{ flex: W[i], background: b.color }}>
                <Drill spec={{ m: b.m }} label={`${b.key} in the AI list`} className="block h-full w-full no-underline"><span className="sr-only">{b.key}: {b.n} visits, {f1(W[i])}%</span></Drill>
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-0.5 tabular-nums @max-[720px]:flex-wrap @max-[720px]:gap-x-3.5 @max-[720px]:gap-y-2">
            {bands.map((b, i) => (
              <div key={b.key} className="min-w-0 pr-1 text-xs leading-snug text-muted-foreground @max-[720px]:!flex-none" style={{ flex: Math.max(W[i], 9) }}>
                <b className="block text-[13px] font-semibold text-foreground"><i className="mr-1.5 inline-block h-[9px] w-[9px] rounded-sm" style={{ background: b.color }} />{b.key}</b>
                <Drill spec={{ m: b.m }} label={`${b.key} in the AI list`}>{fmt(b.n)}</Drill> · {f1(W[i])}%
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 border-t border-rule pt-3.5 text-[13px] text-muted-foreground tabular-nums">
        <span>AI list generated <b className="font-semibold text-foreground"><Drill spec={{ m: 'dx_generated' }} label="AI list generated">{pctTxt(h.dxGenerated, h.visits)}</Drill></b> <span className="text-xs">{fmt(h.dxGenerated)}</span></span>
        <span>Doctor added own Dx <b className="font-semibold text-foreground"><Drill spec={{ m: 'dx_added' }} label="Doctor added own Dx">{pctTxt(h.dxAddedNonAi, s)}</Drill></b> <span className="text-xs">{fmt(h.dxAddedNonAi)}</span></span>
        <span>AI diagnoses selected per case <b className="font-semibold text-foreground">{perCase}</b></span>
        {!written && <span>Equivalent listed, not picked <b className="font-semibold text-foreground"><Drill spec={{ m: 'dx_equiv' }} label="Equivalent listed, not picked">{fmt(h.dxEquivalentNotPicked)}</Drill></b></span>}
      </div>
    </Card>
  );
}

// ---------- B2 over time ----------

type Series = { key: string; label: string; color: string; dash?: boolean; num: (r: DxAgg) => number };
type Mode = 'acc' | 'run';

const ACC: Series[] = [
  { key: 't5', label: 'In top 5', color: COLORS.c2, num: (r) => r.top5 },
  { key: 't1', label: "AI's #1", color: COLORS.c1, num: (r) => r.top1 },
];
const RUN: Series[] = [
  { key: 'multi', label: '2+ AI runs', color: COLORS.c2, num: (r) => r.multiRun ?? 0 },
  { key: 'newdx', label: 'New diagnosis in a later run', color: COLORS.c1, num: (r) => r.newDxRun ?? 0 },
  { key: 'order', label: 'Order changed only', color: COLORS.c3, dash: true, num: (r) => r.orderOnly ?? 0 },
];

export function Hollow(props: { cx?: number; cy?: number; fill?: string }) {
  const { cx, cy, fill } = props;
  if (cx == null || cy == null) return <g />;
  return <circle cx={cx} cy={cy} r={4} fill="var(--surface)" stroke={fill} strokeWidth={1.5} opacity={0.55} />;
}

function LegendLine({ s }: { s: Series }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <svg width="22" height="10" aria-hidden><line x1="0" x2="22" y1="5" y2="5" stroke={s.color} strokeWidth="2" strokeDasharray={s.dash ? '4 3' : undefined} /></svg>{s.label}
    </span>
  );
}

function OverTime({ data, grain, setGrain }: { data: DashboardData; grain: Grain; setGrain: (g: Grain) => void }) {
  const written = useWrittenView();
  const drill = useDrill();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('acc');
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const [pinned, setPinned] = useState<number | null>(null);
  const pointer = useRef('mouse');
  const all = useMemo(() => bucketRows(data.ai.byDay, grain), [data, grain]);
  const base = (r: DxAgg) => (mode === 'acc' ? r.scored : r.runScored ?? 0);
  // No slots for periods without data (A6).
  const rows = useMemo(() => all.filter((r) => (mode === 'acc' ? r.scored : r.runScored ?? 0) > 0), [all, mode]);
  const series = mode === 'acc' ? ACC : RUN;
  // Fewer than 2 periods with LOW_N+ visits (one doctor, paediatric): no line, hollow dots only.
  const lineOk = rows.filter((r) => base(r) >= LOW_N).length >= 2;
  const chart = rows.map((r) => {
    const n = base(r);
    const onLine = lineOk && n >= LOW_N;
    const o: Record<string, number | string | null> = { label: periodLabel(r.name, grain), n };
    for (const s of series) {
      const v = pc(s.num(r), n);
      o[s.key] = onLine ? v : null;
      o[`${s.key}Lo`] = onLine ? null : v;
      o[`${s.key}V`] = v;
    }
    return o;
  });
  const dataMax = Math.max(0, ...chart.flatMap((o) => series.map((s) => Number(o[`${s.key}V`]) || 0)));
  const yMax = mode === 'acc' ? 100 : Math.max(20, Math.ceil(dataMax / 5) * 5);
  const ticks = mode === 'acc' ? [0, 25, 50, 75, 100] : Array.from({ length: yMax / 5 + 1 }, (_, i) => i * 5);
  const at = (r: DxAgg) => bucketRange(r.name, grain);
  const openHref = (i: number) => drill?.({ m: mode === 'acc' ? 'dx_scored' : 'run_scored', ...at(rows[i]) }, `${rows[i].name} · ${mode === 'acc' ? 'scored' : 'scored with runs'}`);
  const onPoint = (i: number) => {
    if (i < 0 || i >= rows.length) return;
    if (pointer.current === 'mouse') { const href = openHref(i); if (href) router.push(href); } else setPinned(i);
  };
  const tipText = (o: Record<string, number | string | null>) => series.map((s) => `${s.label} ${f1(Number(o[`${s.key}V`]))}%`).join(' · ');
  const D2 = ({ m, r, label, children }: { m: string; r: DxAgg; label: string; children: ReactNode }) =>
    <Drill spec={{ m, ...at(r) }} label={`${r.name} · ${label}`}>{children}</Drill>;
  const newest = [...rows].reverse();
  const accTable = (
    <ScrollTable>
      <table className={tblCls}>
        <thead><tr><th>{grainHead(grain)}</th><th>Visits</th><th>Scored</th><th>Top 1</th><th>Top 3</th><th>Top 5</th><th>Not in top 5</th><th>Added own Dx</th>{!written && <th>Equivalent, not picked</th>}</tr></thead>
        <tbody>
          {newest.map((r) => (
            <tr key={r.name}>
              <td>{periodLabel(r.name, grain)}</td>
              <td><D2 m="visits" r={r} label="visits">{fmt(r.visits)}</D2></td>
              <td><D2 m="dx_scored" r={r} label="scored">{fmt(r.scored)}</D2></td>
              <td><D2 m="top1" r={r} label="top 1">{pctTxt(r.top1, r.scored)}</D2></td>
              <td><D2 m="top3" r={r} label="top 3">{pctTxt(r.top3, r.scored)}</D2></td>
              <td><D2 m="top5" r={r} label="top 5">{pctTxt(r.top5, r.scored)}</D2></td>
              <td>{r.scored - r.top5 ? <D2 m="not_top5" r={r} label="not in the AI top 5">{fmt(r.scored - r.top5)}</D2> : '—'}</td>
              <td>{r.addedNonAi ? <D2 m="dx_added" r={r} label="added own Dx">{fmt(r.addedNonAi)}</D2> : '—'}</td>
              {!written && <td>{r.equivalent ? <D2 m="dx_equiv" r={r} label="equivalent, not picked">{fmt(r.equivalent)}</D2> : '—'}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollTable>
  );
  const accList = newest.map((r) => (
    <StackRow key={r.name} name={periodLabel(r.name, grain)} n={<><D2 m="dx_scored" r={r} label="scored">{fmt(r.scored)}</D2> scored</>}
      stats={[['Top 1', <D2 key="1" m="top1" r={r} label="top 1">{pctTxt(r.top1, r.scored)}</D2>], ['Top 5', <D2 key="5" m="top5" r={r} label="top 5">{pctTxt(r.top5, r.scored)}</D2>],
        ['Not in top 5', r.scored - r.top5 ? <D2 key="n" m="not_top5" r={r} label="not in the AI top 5">{fmt(r.scored - r.top5)}</D2> : '—']]} />
  ));
  const pair = (r: DxAgg, a: [string, number | undefined, string], b: [string, number | undefined, string]) => (
    <><D2 m={a[0]} r={r} label={a[2]}>{pctTxt(a[1] ?? 0, r.runScored ?? 0)}</D2> · <D2 m={b[0]} r={r} label={b[2]}>{pctTxt(b[1] ?? 0, r.runScored ?? 0)}</D2></>
  );
  const runTable = (
    <ScrollTable>
      <table className={tblCls}>
        <thead><tr><th>{grainHead(grain)}</th><th>With runs</th><th>2+ runs</th><th>New diagnosis</th><th>Order only</th><th>#1 picked · first run</th><th>Top 5 picked · first run</th><th>Picked from a later run</th></tr></thead>
        <tbody>
          {newest.map((r) => (
            <tr key={r.name}>
              <td>{periodLabel(r.name, grain)}</td>
              <td><D2 m="run_scored" r={r} label="scored with runs">{fmt(r.runScored ?? 0)}</D2></td>
              <td>{r.multiRun ? <D2 m="multi_run" r={r} label="2+ AI runs">{fmt(r.multiRun)}</D2> : '—'}</td>
              <td>{r.newDxRun ? <D2 m="run_new_dx" r={r} label="new diagnosis in a later run">{fmt(r.newDxRun)}</D2> : '—'}</td>
              <td>{r.orderOnly ? <D2 m="run_order_only" r={r} label="order changed only">{fmt(r.orderOnly)}</D2> : '—'}</td>
              <td>{pair(r, ['run_top1', r.runTop1, 'top 1 where picked'], ['run1_top1', r.run1Top1, 'top 1 in run 1'])}</td>
              <td>{pair(r, ['run_top5', r.runTop5, 'top 5 where picked'], ['run1_top5', r.run1Top5, 'top 5 in run 1'])}</td>
              <td>{r.pickedLater ? <D2 m="run_picked_later" r={r} label="picked from a later run">{fmt(r.pickedLater)}</D2> : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollTable>
  );
  const runList = newest.map((r) => (
    <StackRow key={r.name} name={periodLabel(r.name, grain)} n={<><D2 m="run_scored" r={r} label="scored with runs">{fmt(r.runScored ?? 0)}</D2> with runs</>}
      stats={[['2+ runs', r.multiRun ? <D2 key="m" m="multi_run" r={r} label="2+ AI runs">{fmt(r.multiRun)}</D2> : '—'],
        ['New diagnosis', r.newDxRun ? <D2 key="d" m="run_new_dx" r={r} label="new diagnosis in a later run">{fmt(r.newDxRun)}</D2> : '—'],
        ['Order only', r.orderOnly ? <D2 key="o" m="run_order_only" r={r} label="order changed only">{fmt(r.orderOnly)}</D2> : '—']]} />
  ));
  const pin = pinned !== null && pinned < chart.length ? pinned : null;
  return (
    <Card labelId="h-tr" title="Over time"
      right={(
        <>
          <Seg label="Series" value={mode} onChange={(m) => { setMode(m); setPinned(null); }} options={[{ key: 'acc', label: 'Top 1 and top 5' }, { key: 'run', label: 'Re-sent notes' }]} />
          <Seg label="Trend by" value={grain} onChange={(g) => { setGrain(g); setPinned(null); }} options={[{ key: 'day', label: 'Day' }, { key: 'week', label: 'Week' }, { key: 'month', label: 'Month' }]} />
          <Seg label="View" value={view} onChange={setView} options={[{ key: 'chart', label: 'Chart' }, { key: 'table', label: 'Table' }]} />
        </>
      )}>
      {!rows.length ? <p className="py-8 text-center text-sm text-muted-foreground">{mode === 'acc' ? 'No visits with an AI list in this period' : 'No AI runs stored in this period'}</p>
        : view === 'table' ? <PhoneList table={mode === 'acc' ? accTable : runTable} list={mode === 'acc' ? accList : runList} />
          : (
            <>
              <div className="mb-1.5 flex flex-wrap gap-4 text-xs text-muted-foreground">
                {series.map((s) => <LegendLine key={s.key} s={s} />)}
                <span className="inline-flex items-center gap-1.5"><svg width="22" height="10" aria-hidden><circle cx="11" cy="5" r="3.5" fill="none" stroke="var(--muted-foreground)" strokeWidth="1.5" /></svg>under {LOW_N} visits</span>
              </div>
              <div className="h-[260px] @max-[720px]:h-[220px]" onPointerDown={(e) => { pointer.current = e.pointerType || 'mouse'; }}
                role="img" aria-label={mode === 'acc' ? 'Top 1 and top 5 over time' : 'Re-sent notes over time'}>
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chart} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}
                    onClick={(st: unknown) => { const i = Number((st as { activeTooltipIndex?: number | string } | null)?.activeTooltipIndex); if (Number.isFinite(i)) onPoint(i); }}
                    style={{ cursor: drill ? 'pointer' : undefined }}>
                    <CartesianGrid vertical={false} stroke="var(--grid)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--faint)' }} tickLine={false} axisLine={{ stroke: 'var(--grid)' }} interval="preserveStartEnd" minTickGap={16} />
                    <YAxis domain={[0, yMax]} ticks={ticks} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11, fill: 'var(--faint)' }} tickLine={false} axisLine={false} width={40} />
                    <Tooltip cursor={{ stroke: 'var(--control)' }} isAnimationActive={false}
                      content={({ active, payload }) => {
                        const o = payload?.[0]?.payload as Record<string, number | string | null> | undefined;
                        if (!active || !o || pointer.current !== 'mouse') return null;
                        return <div className="rounded-md bg-foreground px-2.5 py-2 text-xs leading-snug text-surface shadow-md"><b className="font-semibold">{o.label}</b> · {o.n} visits<br />{tipText(o)}</div>;
                      }} />
                    {series.map((s) => (
                      <Line key={s.key} type="linear" dataKey={s.key} stroke={s.color} strokeWidth={2} strokeDasharray={s.dash ? '5 4' : undefined}
                        dot={{ r: 3.5, fill: s.color, stroke: s.color }} activeDot={{ r: 4.5 }} connectNulls isAnimationActive={false} name={s.label} />
                    ))}
                    {series.map((s) => <Scatter key={`${s.key}Lo`} dataKey={`${s.key}Lo`} fill={s.color} shape={<Hollow />} isAnimationActive={false} legendType="none" />)}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              {pin !== null && (
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-foreground px-3 py-0.5 text-xs text-surface">
                  <span><b className="font-semibold">{chart[pin].label}</b> · {chart[pin].n} visits</span>
                  <span>{tipText(chart[pin])}</span>
                  {openHref(pin) && <a href={openHref(pin)} className="inline-flex min-h-11 items-center font-semibold underline" onClick={(e) => { e.preventDefault(); router.push(openHref(pin)!); }}>Open {chart[pin].n} visits</a>}
                  <button type="button" className="ml-auto inline-flex min-h-11 min-w-11 items-center justify-center" aria-label="Close" onClick={() => setPinned(null)}>×</button>
                </div>
              )}
            </>
          )}
    </Card>
  );
}

// ---------- B3 AI runs ----------

function RunsCard({ data }: { data: DashboardData }) {
  const r = data.ai.headline.all.runs;
  const runDx = data.ai.runDx ?? [];
  const [open, setOpen] = useStoredOpen('runs-moves');
  if (!r || !r.runScored) {
    return <Card labelId="h-runs" title="AI runs"><p className="text-sm text-muted-foreground">No AI runs stored in this period</p></Card>;
  }
  const n = r.runScored;
  const newDx = r.newDxRun ?? 0;
  const order = r.orderOnly ?? 0;
  const dropped = Math.max(0, r.listChanged - newDx - order);
  const parts = [
    { k: 'One run', n: n - r.multiRun, color: COLORS.c4, m: 'run_single' },
    { k: 'Re-sent, same top 5', n: r.multiRun - r.listChanged, color: COLORS.c3, m: 'run_same' },
    { k: 'Order changed', n: order, color: COLORS.c2, m: 'run_order_only' },
    { k: 'New diagnosis', n: newDx, color: COLORS.c1, m: 'run_new_dx' },
    // Only when a later run dropped a diagnosis without a new one entering (0 so far): keeps the bar a partition.
    ...(dropped ? [{ k: 'Diagnosis dropped', n: dropped, color: COLORS.c5, m: 'run_dropped_only' }] : []),
  ];
  const cmp = (picked: number, first: number, m: string) => {
    const p = <Drill spec={{ m }} label={`AI runs · ${m === 'run_top1' ? 'top 1' : 'top 5'} where the doctor picked`}>picked</Drill>;
    return picked === first
      ? <><b className="font-semibold text-good">same</b> as {p}</>
      : <>{p} {f1(pc(picked, n))}% · {first - picked > 0 ? '+' : '−'}{f1(Math.abs(pc(first - picked, n)))} pts</>;
  };
  const moves = runDx.flatMap((d) => (['entered', 'dropped', 'moved'] as const).filter((k) => d[k]).map((k) => ({ name: d.name, k, c: d[k] })));
  const since = data.ai.byDay.find((d) => (d.runScored ?? 0) > 0)?.name;
  return (
    <Card labelId="h-runs" title="AI runs"
      right={<span className="text-xs text-muted-foreground tabular-nums"><Drill spec={{ m: 'run_scored' }} label="Visits with AI runs stored">{fmt(n)}</Drill> visits with AI runs stored{since ? ` · since ${shortDay(since)}` : ''}</span>}>
      <div role="list" aria-label="Visits by what re-sending the note did" className="flex h-4 gap-0.5">
        {parts.map((x) => x.n > 0 && (
          <div key={x.k} role="listitem" className="h-full first:rounded-l last:rounded-r" style={{ flex: Math.max(x.n, n * 0.012), background: x.color }}>
            <Drill spec={{ m: x.m }} label={`AI runs · ${x.k}`} className="block h-full w-full no-underline"><span className="sr-only">{x.k}: {x.n}</span></Drill>
          </div>
        ))}
      </div>
      <div className="mt-2.5 flex flex-wrap gap-x-[18px] gap-y-1.5 text-[13px] text-muted-foreground tabular-nums">
        {parts.map((x) => (
          <span key={x.k}><i className="mr-1.5 inline-block h-[9px] w-[9px] rounded-sm" style={{ background: x.color }} />{x.k} <b className="font-semibold text-foreground"><Drill spec={{ m: x.m }} label={`AI runs · ${x.k}`}>{fmt(x.n)}</Drill></b> <small className="text-xs">{f1(pc(x.n, n))}%</small></span>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-3 gap-4 border-t border-rule pt-3.5 tabular-nums @max-[720px]:grid-cols-1">
        <div>
          <div className="text-[12.5px] font-semibold text-muted-foreground">Picked from a later run</div>
          <div className="mt-0.5 text-[22px] font-bold tracking-tight"><Drill spec={{ m: 'run_picked_later' }} label="Picked from a later run">{fmt(r.pickedLater ?? 0)}</Drill><small className="ml-1.5 text-[12.5px] font-medium tracking-normal text-muted-foreground">of <Drill spec={{ m: 'multi_run' }} label="Re-sent (2+ AI runs)">{fmt(r.multiRun)}</Drill> re-sent</small></div>
        </div>
        {([['First run: AI\'s #1 = doctor\'s Dx', r.run1Top1, r.runTop1, 'run1_top1', 'run_top1'], ['First run: in AI top 5', r.run1Top5, r.runTop5, 'run1_top5', 'run_top5']] as const).map(([l, first, picked, m, pm]) => (
          <div key={m}>
            <div className="text-[12.5px] font-semibold text-muted-foreground">{l}</div>
            <div className="mt-0.5 text-[22px] font-bold tracking-tight"><Drill spec={{ m }} label={l}>{f1(pc(first, n))}%</Drill><small className="ml-1.5 text-[12.5px] font-medium tracking-normal text-muted-foreground">{fmt(first)} of {fmt(n)}</small></div>
            <div className="mt-0.5 text-xs text-muted-foreground">{cmp(picked, first, pm)}</div>
          </div>
        ))}
      </div>
      {moves.length > 0 && (
        <div className="mt-3 border-t border-rule pt-2.5 text-[13px]">
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-[32px] items-center gap-1.5 text-left font-semibold text-muted-foreground">
            Diagnoses that entered, dropped or moved · {moves.length}<ChevronDown className={cn('h-4 w-4 transition-transform motion-reduce:transition-none', open && 'rotate-180')} />
          </button>
          {open && (
            <ul className="mt-1.5 tabular-nums">
              {moves.map((x) => (
                <li key={`${x.name}|${x.k}`} className="flex justify-between gap-3 border-t border-rule py-1.5">
                  <span className="min-w-0">{displayName(x.name)}</span>
                  <span className="whitespace-nowrap"><span className={cn('mr-1.5 rounded px-1.5 py-px text-[11px] font-bold', x.k === 'entered' ? 'bg-data-soft text-data' : 'bg-active text-muted-foreground')}>{x.k}</span>
                    <Drill spec={{ m: 'run_dx', k: JSON.stringify([x.name, x.k]) }} label={`${displayName(x.name)} · ${x.k} between runs`}>{fmt(x.c)}</Drill></span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}

// ---------- B4 by doctor's diagnosis ----------

const byName = (r: { name: string }) => r.name;

function ByDiagnosis({ data }: { data: DashboardData }) {
  const written = useWrittenView();
  // D0: "Where it fails" (Overview until v5) is this table sorted by the visits not at the AI's #1.
  const [sort, setSort] = useState<'visits' | 'not1'>('visits');
  const sorted = useMemo(() => [...data.ai.byDx].filter((r) => r.scored > 0 || r.visits > 0)
    .sort((a, b) => (sort === 'not1' ? (b.scored - b.top1) - (a.scored - a.top1) : 0) || b.scored - a.scored || b.visits - a.visits), [data, sort]);
  const f = useRowFilter(sorted, byName);
  const [showAll, setShowAll] = useState(false);
  const rows = f.q || showAll ? f.filtered : f.filtered.slice(0, 10);
  const D2 = ({ m, r, label, children }: { m: string; r: DxAgg; label: string; children: ReactNode }) =>
    <Drill spec={{ m, finalDx: r.name }} label={`${displayName(r.name)} · ${label}`}>{children}</Drill>;
  const table = (
    <ScrollTable>
      <table className={tblCls}>
        <thead><tr><th>Doctor&apos;s final diagnosis</th><th>Visits</th><th>Scored</th><th className="!text-left">Where the AI ranked it</th><th>Top 1</th><th>Top 3</th><th>Top 5</th><th>Not at #1</th><th>Not in top 5</th><th>Added own Dx</th>{!written && <th>Equivalent, not picked</th>}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name}>
              <td className="!whitespace-normal">{displayName(r.name)}</td>
              <td><D2 m="visits" r={r} label="visits">{fmt(r.visits)}</D2></td>
              <td><D2 m="dx_scored" r={r} label="scored">{fmt(r.scored)}</D2></td>
              <td className="w-40">{r.scored ? <MiniBar g={r} /> : null}</td>
              <td>{r.scored ? <D2 m="top1" r={r} label="top 1">{pctTxt(r.top1, r.scored)}</D2> : '—'}</td>
              <td>{r.scored ? <D2 m="top3" r={r} label="top 3">{pctTxt(r.top3, r.scored)}</D2> : '—'}</td>
              <td>{r.scored ? <D2 m="top5" r={r} label="top 5">{pctTxt(r.top5, r.scored)}</D2> : '—'}</td>
              <td>{r.scored - r.top1 ? <D2 m="not_top1" r={r} label="not at the AI's #1">{fmt(r.scored - r.top1)}</D2> : '—'}</td>
              <td>{r.scored - r.top5 ? <D2 m="not_top5" r={r} label="not in the AI top 5">{fmt(r.scored - r.top5)}</D2> : '—'}</td>
              <td>{r.addedNonAi ? <D2 m="dx_added" r={r} label="added own Dx">{fmt(r.addedNonAi)}</D2> : '—'}</td>
              {!written && <td>{r.equivalent ? <D2 m="dx_equiv" r={r} label="equivalent, not picked">{fmt(r.equivalent)}</D2> : '—'}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollTable>
  );
  const list = rows.map((r) => (
    <StackRow key={r.name} name={displayName(r.name)} n={<><D2 m="dx_scored" r={r} label="scored">{fmt(r.scored)}</D2> scored</>}
      bar={r.scored ? <MiniBar g={r} h={10} /> : undefined}
      stats={[...(sort === 'not1' ? [['Not at #1', r.scored - r.top1 ? <D2 key="n1" m="not_top1" r={r} label="not at the AI's #1">{fmt(r.scored - r.top1)}</D2> : '—'] as [string, ReactNode]] : []), ['#1', r.scored ? <D2 key="1" m="top1" r={r} label="top 1">{pctTxt(r.top1, r.scored)}</D2> : '—'], ['Top 5', r.scored ? <D2 key="5" m="top5" r={r} label="top 5">{pctTxt(r.top5, r.scored)}</D2> : '—'],
        ['Not in top 5', r.scored - r.top5 ? <D2 key="n" m="not_top5" r={r} label="not in the AI top 5">{fmt(r.scored - r.top5)}</D2> : '—']]} />
  ));
  return (
    <Card labelId="h-dx" title="By doctor's diagnosis"
      right={<><Seg label="Sort" value={sort} onChange={setSort} options={[{ key: 'visits', label: 'Most visits' }, { key: 'not1', label: 'Most not at #1' }]} /><input className="h-[34px] w-[200px] rounded-md border border-border bg-surface px-2.5 text-[13px] @max-[720px]:w-full" placeholder="Find a diagnosis" aria-label="Find a diagnosis" value={f.q} onChange={(e) => f.setQ(e.target.value)} /></>}>
      {rows.length ? <PhoneList table={table} list={list} /> : <p className="py-6 text-center text-sm text-muted-foreground">None in this period</p>}
      {!f.q && f.filtered.length > 10 && (
        <button type="button" className="mt-3 min-h-[36px] rounded-md border border-border bg-surface px-3 text-[13px] font-semibold" onClick={() => setShowAll(!showAll)}>
          {showAll ? 'Show top 10' : `Show all ${fmt(f.filtered.length)}`}
        </button>
      )}
    </Card>
  );
}

// ---------- the tab ----------

export function DiagnosisTabV2({ data, grain, setGrain, prev, prevLabel, more, onFlags }: {
  data: DashboardData; grain: Grain; setGrain: (g: Grain) => void; prev: DashboardData | null; prevLabel: string | null;
  /** B5 "More on diagnosis": the existing sections, each a collapsible. */
  more: { id: string; title: string; node: ReactNode }[];
  /** D2b: opens Annotation › Flagged by doctors filtered to diagnosis. */ onFlags?: () => void;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <Headline data={data} prev={prev} prevLabel={prevLabel} />
      <FlagRow kind="ddx" n={data.doctorFlags?.ddx ?? 0} onOpen={onFlags} />
      <OverTime data={data} grain={grain} setGrain={setGrain} />
      <RunsCard data={data} />
      <ByDiagnosis data={data} />
      <h2 className="mt-2 text-[15px] font-semibold">More on diagnosis</h2>
      {more.map((x) => <MoreItem key={x.id} id={`dx-${x.id}`} title={x.title}>{x.node}</MoreItem>)}
    </div>
  );
}

export type { DrillSpec };
