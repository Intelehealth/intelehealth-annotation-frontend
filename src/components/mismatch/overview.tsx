'use client';

/**
 * Overview v5 (SPEC-dashboard D1 + polish pass, Shaurya 8 Dec): visual first, few numbers; every element
 * opens its tab or its visits. Shaping lives in src/lib/overview-v5.ts; these components are markup only.
 *   1 At a glance: 4 tiles (one number, a pill, a spark / progress bar)
 *   2 Visits: bars over days with visits only, break slots for skipped weekday runs
 *   3 Top diagnoses: split bars (in AI top 5 | not in top 5 | no AI list)
 *   4 Paediatric vs adult: dumbbell
 * The old KPI strips, trends, "Where it fails", "Right list, wrong #1", the Paediatric table and "By doctor"
 * live in the Diagnosis / Treatment / Doctors tabs.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ReactNode, useId, useMemo } from 'react';
import { ChevronDown, ChevronRight, ChevronUp } from 'lucide-react';
import { cn } from '@/lib/utils';
import { displayName } from '@/lib/format-display';
import { presetRange } from '@/lib/period-range';
import type { DashboardData } from '@/lib/api/mismatch';
import type { Tip } from '@/lib/chart-tooltip';
import { tipLabel } from '@/lib/chart-tooltip';
import { dumbbellRows, gapLabel, sparkPoints, topDiagnoses, visitSlots, type SparkPoint } from '@/lib/overview-v5';
import { Card, LOW_N } from './diagnosis-v2';
import { Drill, useDrill } from './drill-link';
import { FloatingTip, useFloatingTip } from './chart-tip';
import { ownerSvg, useWidth } from './trend-svg';

type TabKey = 'diagnosis' | 'treatment' | 'tat' | 'annotation';
const fmt = (n: number) => n.toLocaleString();
const rate = (n: number, d: number) => (d ? (100 * n) / d : null);
const day = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const short = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
/** Minutes as [number, unit] for a big display. */
const minParts = (m: number | null): [string, string] => (m == null ? ['—', ''] : m < 120 ? [String(Math.round(m)), 'min'] : m < 2880 ? [(m / 60).toFixed(1), 'h'] : [(m / 1440).toFixed(1), 'days']);
const minText = (m: number) => minParts(m).join(' ');
const DATA_MUTED = 'color-mix(in srgb, var(--data) 58%, var(--surface))';

// ---------- 1. At a glance ----------
function Pill({ tone, dir, children }: { tone: 'good' | 'bad' | 'flat' | 'none'; dir?: 'up' | 'down'; children: ReactNode }) {
  return (
    <span className={cn('inline-flex h-6 shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full px-2 text-xs font-semibold tabular-nums',
      tone === 'good' && 'bg-[color-mix(in_srgb,var(--good)_14%,transparent)] text-good',
      tone === 'bad' && 'bg-[color-mix(in_srgb,var(--bad)_14%,transparent)] text-bad',
      tone === 'flat' && 'bg-raised text-muted-foreground',
      tone === 'none' && 'border border-dashed border-control text-muted-foreground')}>
      {dir === 'up' && <ChevronUp className="h-3.5 w-3.5" aria-hidden />}{dir === 'down' && <ChevronDown className="h-3.5 w-3.5" aria-hidden />}{children}
    </span>
  );
}

/** Delta pill: `better` says which direction is good; under 0.05 is flat. */
function DeltaPill({ d, unit, better }: { d: number | null; unit: string; better: 'up' | 'down' }) {
  if (d === null) return null;
  const flat = Math.abs(d) < 0.05;
  const tone = flat ? 'flat' : (d > 0) === (better === 'up') ? 'good' : 'bad';
  return <Pill tone={tone} dir={flat ? undefined : d > 0 ? 'up' : 'down'}>{Math.abs(d).toFixed(1)} {unit}</Pill>;
}

function Tile({ title, number, unit, pill, onOpen, children }: { title: string; number: string; unit?: string; pill?: ReactNode; onOpen?: () => void; children: ReactNode }) {
  return (
    <section aria-label={title} onClick={onOpen} className={cn('flex min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-surface p-5 @max-[720px]:p-4', onOpen && 'cursor-pointer hover:border-control')}>
      {onOpen
        ? <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(); }} className="-m-1 flex items-start justify-between gap-2 whitespace-nowrap rounded p-1 text-left text-[12.5px] font-semibold text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-data max-[380px]:gap-1 max-[380px]:text-[12px]">{title}<ChevronRight className="h-4 w-4 shrink-0" aria-hidden /></button>
        : <h3 className="whitespace-nowrap text-[12.5px] font-semibold text-muted-foreground max-[380px]:text-[12px]">{title}</h3>}
      <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <span className="text-[40px] font-semibold leading-none tracking-tight tabular-nums @max-[720px]:text-[32px]">{number}{unit && <small className="ml-1 text-base font-medium text-muted-foreground">{unit}</small>}</span>
        {pill}
      </div>
      <div className="mt-auto pt-4">{children}</div>
    </section>
  );
}

/** 72 px (64 on phone) spark, no axes, own-range scale; full-day hit slots; bleeds to the tile's edges. */
function Spark({ rows, kind, label, fmtV }: { rows: { date: string; n: number; v: number | null }[]; kind: 'pct' | 'min'; label: string; fmtV: (v: number) => string }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const { shown, bind } = useFloatingTip();
  const grad = useId().replace(/:/g, '');
  // Low-n days are left out of the spark (an off-line dot read as a stray mark at this size); the trend charts keep them.
  const { points, domain } = useMemo(() => { const s = sparkPoints(rows, LOW_N, kind); const on = s.points.filter((p) => p.line !== null); return on.length ? { ...s, points: on } : s; }, [rows, kind]);
  const H = W && W < 260 ? 64 : 72, T = 8, B = 6;
  const step = points.length ? W / points.length : 0;
  const x = (i: number) => (i + 0.5) * step;
  const y = (v: number) => T + (1 - (v - domain[0]) / (domain[1] - domain[0] || 1)) * (H - T - B);
  // Line + area only through on-line points (low-n days sit off the line).
  const on = points.map((p, i) => ({ p, i })).filter(({ p }) => p.line !== null);
  const line = on.map(({ p, i }, k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.line!).toFixed(1)}`).join('');
  const area = on.length >= 2 ? `${line}L${x(on[on.length - 1].i).toFixed(1)},${H}L${x(on[0].i).toFixed(1)},${H}Z` : '';
  const tip = (p: SparkPoint): Tip => ({ title: day(p.date), rows: [{ name: label, color: 'var(--data)', value: fmtV(p.v), line: true }], n: `n ${fmt(p.n)}` });
  return (
    <div ref={ref} className="-mx-5 -mb-5 @max-[720px]:-mx-4 @max-[720px]:-mb-4" onClick={(e) => e.stopPropagation()}>
      {!points.length ? <div style={{ height: 72 }} className="grid place-items-center text-xs text-muted-foreground">No data</div>
        : W === 0 ? <div style={{ height: H }} aria-hidden /> : (
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`${label} by day`} className="block">
          <defs><linearGradient id={grad} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--data)" stopOpacity={0.22} /><stop offset="1" stopColor="var(--data)" stopOpacity={0} /></linearGradient></defs>
          {area && <path d={area} fill={`url(#${grad})`} />}
          {line && <path d={line} fill="none" stroke="var(--data)" strokeWidth={2} strokeLinejoin="round" />}
          {points.map((p, i) => p.line !== null
            ? <circle key={p.date} cx={x(i)} cy={y(p.line)} r={2.5} fill="var(--data)" />
            : (
              <g key={p.date} opacity={0.55}>
                <circle cx={x(i)} cy={y(p.low!)} r={3.5} fill="var(--surface)" stroke="var(--data)" strokeWidth={1.5} />
                {p.clamped && <path d={p.v > domain[1] ? `M${x(i) - 3},${y(p.low!) - 6}l3,-3l3,3` : `M${x(i) - 3},${y(p.low!) + 6}l3,3l3,-3`} fill="none" stroke="var(--data)" strokeWidth={1.5} />}
              </g>
            ))}
          {points.map((p, i) => {
            const t = tip(p);
            return <rect key={`h${p.date}`} x={i * step} y={0} width={step} height={H} fill="transparent" tabIndex={0} aria-label={tipLabel(t)} className="outline-none"
              {...bind(t, ownerSvg, (m) => { const s = ownerSvg(m)!.getBoundingClientRect(); return { x: s.left + x(i), y: s.top + y(p.line ?? p.low!) }; })} />;
          })}
        </svg>
      )}
      <FloatingTip shown={shown} />
    </div>
  );
}

// ---------- 2. Visits ----------
function VisitBars({ data }: { data: DashboardData }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const { shown, bind } = useFloatingTip();
  const drill = useDrill();
  const router = useRouter();
  const slots = useMemo(() => visitSlots(data.trend, data.from, data.to, presetRange('today')[0]!), [data]);
  if (!slots.length) return <p className="py-8 text-center text-sm text-muted-foreground">No visits in this period</p>;
  const units = slots.reduce((s, x) => s + (x.kind === 'day' ? 1 : 0.6), 0);
  const u = W / units;
  const max = Math.max(...slots.map((s) => (s.kind === 'day' ? s.n : 0)));
  const widths = slots.map((s) => (s.kind === 'day' ? 1 : 0.6) * u);
  const placed = slots.map((s, i) => ({ s, w: widths[i], x: widths.slice(0, i).reduce((a, b) => a + b, 0) }));
  // Gap labels: a label that would overlap the one before it drops to a second row.
  const rowOf = new Map<string, number>();
  const lastEnd = [-Infinity, -Infinity];
  for (const { s, x, w } of placed) {
    if (s.kind !== 'gap') continue;
    const len = gapLabel(s).length * 6.2, mid = x + w / 2;
    const a = mid < 70 ? Math.max(2, mid - 6) : mid > W - 70 ? Math.min(W - 2, mid + 6) - len : mid - len / 2;
    const row = a > lastEnd[0] + 8 ? 0 : a > lastEnd[1] + 8 ? 1 : 0;
    rowOf.set(s.from, row);
    lastEnd[row] = a + len;
  }
  const BAR = 116, TOP = [...rowOf.values()].some((r) => r === 1) ? 32 : 18, AX = 22, H = TOP + BAR + AX;
  const daysOnly = placed.filter((p) => p.s.kind === 'day');
  const firstDay = (daysOnly[0].s as { date: string }).date, lastDay = (daysOnly[daysOnly.length - 1].s as { date: string }).date;
  const labelAt = new Set([daysOnly[0], daysOnly[Math.floor((daysOnly.length - 1) / 2)], daysOnly[daysOnly.length - 1]].map((p) => (p.s as { date: string }).date));
  return (
    <div ref={ref}>
      {W === 0 ? <div style={{ height: H }} aria-hidden /> : (
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Visits per day" className="block">
          <line x1={0} x2={W} y1={TOP + BAR} y2={TOP + BAR} stroke="var(--rule)" />
          {placed.map(({ s, x, w }) => {
            if (s.kind === 'gap') {
              const mid = x + w / 2;
              const text = gapLabel(s);
              const anchor = mid < 70 ? 'start' : mid > W - 70 ? 'end' : 'middle';
              const tx = anchor === 'start' ? Math.max(2, mid - 6) : anchor === 'end' ? Math.min(W - 2, mid + 6) : mid;
              return (
                <g key={`g${s.from}`}>
                  <line x1={mid} x2={mid} y1={TOP - 4} y2={TOP + BAR} stroke="var(--faint)" strokeDasharray="2 3" />
                  <path d={`M${mid - 4},${TOP + BAR + 8}l4,-8l4,8`} fill="none" stroke="var(--muted-foreground)" strokeWidth={1.2} />
                  <text x={tx} y={11 + 14 * (rowOf.get(s.from) ?? 0)} textAnchor={anchor} fontSize={11} fill="var(--muted-foreground)">{text}</text>
                </g>
              );
            }
            const h = max ? Math.max(3, (BAR * s.n) / max) : 0;
            const t: Tip = { title: day(s.date), rows: [{ name: 'Visits', color: DATA_MUTED, value: fmt(s.n) }] };
            const href = drill?.({ m: 'all_visits', day: s.date }, `${s.date} · visits`);
            return (
              <g key={s.date}>
                <rect x={x + w * 0.06} y={TOP + BAR - h} width={w * 0.88} height={h} rx={2} fill={DATA_MUTED} />
                {labelAt.has(s.date) && (() => {
                  const first = s.date === firstDay, last = s.date === lastDay && !first;
                  return <text x={first ? x + w * 0.06 : last ? x + w * 0.94 : x + w / 2} y={H - 4} textAnchor={first ? 'start' : last ? 'end' : 'middle'} fontSize={11} fill="var(--muted-foreground)">{short(s.date)}</text>;
                })()}
                {(() => {
                  const b = bind(t, ownerSvg, (m) => { const r = (m as SVGRectElement).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.bottom - h }; });
                  // Mouse: click opens the visits. Touch: first tap shows the tip, a second tap on the same bar opens.
                  const open = (e: React.MouseEvent<SVGRectElement>) => {
                    const mouse = (e.nativeEvent as PointerEvent).pointerType === 'mouse';
                    if (href && (mouse || shown?.target === e.currentTarget)) router.push(href); else b.onClick(e);
                  };
                  return <rect x={x} y={TOP} width={w} height={BAR} fill="transparent" tabIndex={0} aria-label={tipLabel(t)} className={cn('outline-none', href && 'cursor-pointer')}
                    role={href ? 'link' : undefined} {...b} onClick={open}
                    onKeyDown={href ? (e) => { if (e.key === 'Enter') router.push(href); } : undefined} />;
                })()}
              </g>
            );
          })}
        </svg>
      )}
      <FloatingTip shown={shown} />
    </div>
  );
}

// ---------- 3. Top diagnoses ----------
const HOLLOW = 'inset 0 0 0 1px var(--chart-4)';
/** `hollow`: transparent with a 1px inset outline ("No AI list" = absent, readable in both themes). */
const Key = ({ c, l, hollow }: { c: string; l: string; hollow?: boolean }) => <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={hollow ? { boxShadow: HOLLOW } : { background: c }} />{l}</span>;

function TopDiagnoses({ data }: { data: DashboardData }) {
  const drill = useDrill();
  const rows = useMemo(() => topDiagnoses(data.ai.byDx, 8), [data]);
  const max = Math.max(1, ...rows.map((r) => r.visits));
  const anyNoList = rows.some((r) => r.noList > 0);
  return (
    <Card title="Top diagnoses" right={(
      <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <Key c="var(--data)" l="In AI top 5" /><Key c="var(--chart-4)" l="Not in top 5" />{anyNoList && <Key c="transparent" l="No AI list" hollow />}
      </span>
    )}>
      {!rows.length ? <p className="py-6 text-center text-sm text-muted-foreground">None in this period</p> : (
        <ul className="-mx-2">
          {rows.map((r) => {
            const label = `${displayName(r.name)} · visits`;
            const href = drill?.({ m: 'visits', finalDx: r.name }, label);
            const seg = (n: number, c: string | null) => (n > 0 ? <span style={{ width: `${(100 * n) / r.visits}%`, ...(c ? { background: c } : { boxShadow: HOLLOW }) }} className="h-full rounded-[1px]" /> : null);
            const body = (
              <>
                <span className="text-sm [grid-area:n]">{displayName(r.name)}</span>
                <span className="flex h-3 items-center [grid-area:b]">
                  <span className="flex h-full gap-px overflow-hidden rounded-sm" style={{ width: `${(100 * r.visits) / max}%` }}>
                    {seg(r.top5, 'var(--data)')}{seg(r.notTop5, 'var(--chart-4)')}{seg(r.noList, null)}
                  </span>
                </span>
                <span className="text-right text-sm tabular-nums text-muted-foreground [grid-area:v]">{fmt(r.visits)}</span>
              </>
            );
            const cls = 'grid min-h-11 items-center gap-x-4 gap-y-1.5 rounded-md px-2 py-1.5 [grid-template-areas:"n_b_v"] grid-cols-[minmax(0,11rem)_minmax(0,1fr)_3rem] @max-[720px]:[grid-template-areas:"n_n"_"b_v"] @max-[720px]:grid-cols-[minmax(0,1fr)_3rem]';
            const title = `${displayName(r.name)}: ${fmt(r.visits)} visits · in AI top 5 ${fmt(r.top5)} of ${fmt(r.scored)} with an AI list${r.share !== null ? ` (${r.share.toFixed(1)}%)` : ''}`;
            return (
              <li key={r.name}>
                {href ? <Link href={href} title={title} aria-label={title} className={cn(cls, 'hover:bg-raised focus-visible:outline-2')}>{body}</Link> : <div title={title} className={cls}>{body}</div>}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

// ---------- 4. Paediatric vs adult ----------
/** `population`: the Patients filter ('' | 'paediatric' | 'adult'); the filtered-out group leaves the legend. */
function Dumbbell({ data, onTab, population }: { data: DashboardData; onTab: (t: TabKey) => void; population: string }) {
  const { paediatric: ph, adult: ah, paediatricMaxAge } = data.ai.headline;
  const rows = dumbbellRows(ph, ah);
  const cut = paediatricMaxAge + 1;
  return (
    <Card title="Paediatric vs adult" right={(
      <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {population !== 'adult' && <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-full bg-data" />Paediatric (&lt; {cut})</span>}
        {population !== 'paediatric' && <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-full border-2 border-foreground" />Adult ({cut}+)</span>}
      </span>
    )} className="flex flex-col self-start">
      {population && <p className="-mt-1 mb-2 text-xs text-muted-foreground">{population === 'paediatric' ? 'Adult' : 'Paediatric'} hidden by the Patients filter</p>}
      <div className="flex flex-col gap-3">
        {rows.map((r) => {
          const vals = [r.paed, r.adult].filter((v): v is number => v !== null);
          const lo = vals.length ? Math.min(...vals) : 0, hi = vals.length ? Math.max(...vals) : 0;
          // Values sit beside their dots on the outer side.
          const lab = (v: number | null, who: 'p' | 'a') => {
            if (v === null) return null;
            const left = vals.length === 2 && v === lo && lo !== hi ? true : vals.length === 2 && lo === hi ? who === 'a' : false;
            return <span className={cn('absolute top-1/2 -translate-y-1/2 whitespace-nowrap text-xs font-semibold tabular-nums', left ? '-translate-x-full pr-2.5' : 'pl-2.5')} style={{ left: `${v}%` }}>{Math.round(v)}</span>;
          };
          // Within ~1.5 pts the dots overlap at any width: treat as a tie so the ring paints on top.
          const tie = r.paed !== null && r.adult !== null && Math.abs(r.paed - r.adult) < 1.5;
          const title = `${r.label}: paediatric ${r.paed === null ? '—' : `${r.paed.toFixed(1)}%`} (n ${fmt(r.paedN)}) · adult ${r.adult === null ? '—' : `${r.adult.toFixed(1)}%`} (n ${fmt(r.adultN)})`;
          return (
            <button key={r.key} type="button" onClick={() => onTab(r.tab)} title={title} aria-label={title}
              className="grid min-h-11 grid-cols-[minmax(160px,max-content)_minmax(0,1fr)] items-center gap-4 rounded-md px-2 text-left hover:bg-raised focus-visible:outline-2 @max-[960px]:grid-cols-[minmax(0,8rem)_minmax(0,1fr)] @max-[720px]:grid-cols-[minmax(0,6rem)_minmax(0,1fr)]">
              <span className="whitespace-nowrap text-sm @max-[960px]:whitespace-normal">{r.label}</span>
              <span className="relative mx-3 h-8">
                <span className="absolute inset-x-0 top-1/2 border-t border-dashed border-rule" />
                {vals.length === 2 && <span className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-control" style={{ left: `${lo}%`, width: `${hi - lo}%` }} />}
                {/* On a tie the hollow adult ring is painted over the filled dot so both stay visible. */}
                {tie && <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-data" style={{ left: `${r.paed}%` }} />}
                {r.adult !== null && <span className={cn('absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-foreground', tie ? 'h-4 w-4 bg-transparent' : 'h-3 w-3 bg-surface')} style={{ left: `${r.adult}%` }} />}
                {r.paed !== null && !tie && <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-data" style={{ left: `${r.paed}%` }} />}
                {lab(r.paed, 'p')}{lab(r.adult, 'a')}
              </span>
            </button>
          );
        })}
        <div className="grid grid-cols-[minmax(160px,max-content)_minmax(0,1fr)] gap-4 px-2 text-[11px] text-muted-foreground @max-[960px]:grid-cols-[minmax(0,8rem)_minmax(0,1fr)] @max-[720px]:grid-cols-[minmax(0,6rem)_minmax(0,1fr)]">
          <span /><span className="relative mx-3 h-4">{[0, 50, 100].map((t) => <span key={t} className={cn('absolute', t === 0 ? '' : t === 100 ? '-translate-x-full' : '-translate-x-1/2')} style={{ left: `${t}%` }}>{t}{t === 100 ? '%' : ''}</span>)}</span>
        </div>
      </div>
    </Card>
  );
}

// ---------- the tab ----------
export function OverviewTab({ data, prev, prevLabel, onTab, annotationOpen, population = '' }: {
  /** Patients filter: '' | 'paediatric' | 'adult'. */
  population?: string;
  data: DashboardData; prev: DashboardData | null; prevLabel: string | null; onTab: (t: TabKey) => void;
  /** The Annotation tab exists for workspace members only. */
  annotationOpen: boolean;
}) {
  const h = data.ai.headline.all;
  const p = prev?.ai.headline.all ?? null;
  const top5 = rate(h.top5, h.dxScored);
  const top5Was = p ? rate(p.top5, p.dxScored) : null;
  const kept = rate(h.casesUnchanged, h.ttxGenerated);
  const tat = data.tat?.all.totalMedian ?? null;
  const tatWas = prev?.tat?.all.totalMedian ?? null;
  const rv = data.summary.review;
  const queued = rv.done + rv.in_progress + rv.pending;
  const noResp = data.ai.noResponseExcluded ?? 0;
  const byDay = data.ai.byDay;
  const [tatN, tatU] = minParts(tat);
  const drill = useDrill();
  const visitsHref = drill?.({ m: 'all_visits' }, 'Visits');

  return (
    <div className="space-y-5">
      <section aria-labelledby="h-glance">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 id="h-glance" className="text-[15px] font-semibold">At a glance</h2>
          {prevLabel && <span className="text-xs text-muted-foreground">{prevLabel}</span>}
        </div>
        <div className="grid grid-cols-4 gap-4 @max-[960px]:grid-cols-2 @max-[720px]:gap-3">
          <Tile title="In AI top 5" number={top5 === null ? '—' : top5.toFixed(1)} unit={top5 === null ? undefined : '%'} onOpen={() => onTab('diagnosis')}
            pill={<DeltaPill d={top5 !== null && top5Was !== null ? top5 - top5Was : null} unit="pts" better="up" />}>
            <Spark kind="pct" label="In AI top 5" fmtV={(v) => `${v.toFixed(1)}%`} rows={byDay.map((d) => ({ date: d.name, n: d.scored, v: rate(d.top5, d.scored) }))} />
          </Tile>
          <Tile title="Medicine kept" number={kept === null ? '—' : kept.toFixed(1)} unit={kept === null ? undefined : '%'} onOpen={() => onTab('treatment')}
            pill={<Pill tone="none">Not compared</Pill>}>
            <Spark kind="pct" label="Medicine kept" fmtV={(v) => `${v.toFixed(1)}%`} rows={byDay.map((d) => ({ date: d.name, n: d.ttxGenerated, v: rate(d.casesUnchanged, d.ttxGenerated) }))} />
          </Tile>
          <Tile title="Turnaround" number={tatN} unit={tatU || undefined} onOpen={() => onTab('tat')}
            pill={<DeltaPill d={tat !== null && tatWas !== null ? tat - tatWas : null} unit="min" better="down" />}>
            <Spark kind="min" label="Turnaround (median)" fmtV={minText} rows={(data.tat?.byDay ?? []).map((d) => ({ date: d.name, n: d.shared, v: d.totalMedian }))} />
          </Tile>
          <Tile title="To review" number={fmt(rv.pending)} onOpen={annotationOpen ? () => onTab('annotation') : undefined}>
            <div className="h-2 overflow-hidden rounded-full bg-data-soft" role="progressbar" aria-label="Annotated" aria-valuenow={rv.done} aria-valuemin={0} aria-valuemax={queued}>
              <div className="h-full rounded-full bg-data" style={{ width: `${queued ? (100 * rv.done) / queued : 0}%` }} />
            </div>
            <div className="mt-2 whitespace-nowrap text-[13px] text-muted-foreground tabular-nums">{fmt(rv.done)} of {fmt(queued)} annotated</div>
          </Tile>
        </div>
      </section>

      <Card title="Visits" right={<span className="text-xs text-muted-foreground">with doctor response{noResp ? ` · ${fmt(noResp)} excluded` : ''}</span>}>
        <div className="mb-3 flex items-baseline gap-2.5 tabular-nums">
          <b className="text-[32px] font-semibold leading-none">{visitsHref && data.summary.visits ? <Drill spec={{ m: 'all_visits' }} label="Visits">{fmt(data.summary.visits)}</Drill> : fmt(data.summary.visits)}</b>
          {prev && <span className="text-sm text-muted-foreground">was {fmt(prev.summary.visits)}</span>}
        </div>
        <VisitBars data={data} />
      </Card>

      <div className="grid items-stretch gap-5 grid-cols-2 @max-[960px]:grid-cols-1">
        <TopDiagnoses data={data} />
        <Dumbbell data={data} onTab={onTab} population={population} />
      </div>
    </div>
  );
}
