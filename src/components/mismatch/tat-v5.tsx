'use client';

/**
 * AI Use Dashboard, Turnaround tab v5 (UI-UX SPEC-dashboard.md D4, 11 Dec 2026): four tiles (Total, Shared within 1 h,
 * Wait, In the note) with delta pills and median -> p90 range bars on one shared scale; Over time (median by day,
 * 10+ day scale, low-n outliers clamped to the top edge); one breakdown table with a Group by switch.
 * Base = every visit (follow-ups included). Counts drill (tat_visits / tat_within1h / tat_24h).
 */
import { useMemo, useState, type ReactNode } from 'react';
import { CartesianGrid, ComposedChart, Line, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts';
import { doctorLabel, type DashboardData, type TatRow } from '@/lib/api/mismatch';
import type { DrillSpec } from '@/lib/drill';
import { cn } from '@/lib/utils';
import { Drill } from './drill-link';
import { Card, LOW_N, PhoneList, ScrollTable, Seg, StackRow, tblCls } from './diagnosis-v2';
import { Pill } from './overview';

const fmt = (n: number) => n.toLocaleString();
const pc = (n: number, d: number) => (d ? (100 * n) / d : 0);
const f1 = (x: number) => x.toFixed(1);
/** Minutes, readable: "2.3 min", "39 min", "4.2 h", "2.1 days". */
export const fmtMin = (m: number | null | undefined) => (m == null ? '—' : m < 10 ? `${m.toFixed(1)} min` : m < 120 ? `${Math.round(m)} min` : m < 2880 ? `${(m / 60).toFixed(1)} h` : `${(m / 1440).toFixed(1)} days`);
const minParts = (m: number | null) => {
  const t = fmtMin(m);
  const i = t.lastIndexOf(' ');
  return i < 0 ? [t, ''] : [t.slice(0, i), t.slice(i + 1)];
};
const shortDay = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const monthName = (ym: string) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const KIND: Record<string, string> = { new: 'New visit', follow_up: 'Follow-up visit' };
const TO_P90 = 'color-mix(in srgb, var(--data) 32%, var(--surface))';

/** Delta pill (the Overview's): chevron + change; green when it moved the good way. */
function Delta({ now, was, unit, downGood }: { now: number | null; was: number | null; unit: 'min' | 'pts'; downGood: boolean }) {
  if (now == null || was == null) return null;
  const d = now - was;
  if (Math.abs(d) < 0.05) return <Pill tone="flat">no change</Pill>;
  const good = downGood ? d < 0 : d > 0;
  return <Pill tone={good ? 'good' : 'bad'} dir={d > 0 ? 'up' : 'down'}>{unit === 'pts' ? `${f1(Math.abs(d))} pts` : fmtMin(Math.abs(d))}</Pill>;
}

/** 8 px median -> p90 bar on a shared scale (0 .. max). */
function RangeBar({ median, p90, max, faint }: { median: number | null; p90: number | null; max: number; faint?: boolean }) {
  const w = (v: number | null) => `${Math.min(100, pc(v ?? 0, max))}%`;
  return (
    <div aria-hidden className={cn('relative h-2 w-full overflow-hidden rounded-full bg-rule', faint && 'opacity-50')}>
      {p90 != null && <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: w(p90), background: TO_P90 }} />}
      {median != null && <span className="absolute inset-y-0 left-0 rounded-full bg-[var(--chart-1)]" style={{ width: w(median) }} />}
    </div>
  );
}

// ---------- 1. At a glance ----------

function Glance({ data, prev, prevLabel }: { data: DashboardData; prev: DashboardData | null; prevLabel: string | null }) {
  const a = data.tat!.all;
  const p = prev?.tat?.all ?? null;
  const max = Math.max(1, a.totalP90 ?? 0, a.waitP90 ?? 0, a.consultP90 ?? 0);
  const vs = prevLabel?.startsWith('deltas vs ') ? prevLabel.replace('deltas ', '') : null;
  const within = a.shared ? pc(a.sharedWithin1h, a.shared) : null;
  const tile = (title: string, value: number | null, pill: ReactNode, visual: ReactNode, caption: ReactNode, pctVal?: boolean) => {
    const [n, u] = pctVal ? [value == null ? '—' : f1(value), value == null ? '' : '%'] : minParts(value);
    return (
      <section aria-label={title} className="flex min-w-0 flex-col rounded-lg border border-border bg-surface p-5 @max-[720px]:p-4">
        <h3 className="min-h-[2.7em] text-[12.5px] font-semibold leading-snug text-muted-foreground @min-[721px]:min-h-0">{title}</h3>
        <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <span className="text-[40px] font-semibold leading-none tracking-tight tabular-nums @max-[720px]:text-[32px]">{n}{u && <small className="ml-1 text-base font-medium text-muted-foreground">{u}</small>}</span>
          {pill}
        </div>
        <div className="mt-auto pt-5">{visual}</div>
        <div className="mt-2 text-xs text-muted-foreground tabular-nums">{caption}</div>
      </section>
    );
  };
  return (
    <section aria-labelledby="tat-glance" className="grid gap-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="tat-glance" className="text-[15px] font-semibold">At a glance</h2>
        <span className="text-xs text-muted-foreground tabular-nums">
          median · follow-ups included · over 24 h <Drill spec={{ m: 'tat_24h' }} label="Shared after more than 24 h">{fmt(a.over24h)}</Drill>{vs ? ` · ${vs}` : ''}
        </span>
      </div>
      <div className="grid grid-cols-4 gap-4 @max-[960px]:grid-cols-2 @max-[720px]:gap-3">
        {tile('Total turnaround', a.totalMedian, <Delta now={a.totalMedian} was={p?.totalMedian ?? null} unit="min" downGood />,
          <RangeBar median={a.totalMedian} p90={a.totalP90} max={max} />, <>p90 {fmtMin(a.totalP90)}</>)}
        {tile('Shared within 1 h', within, <Delta now={within} was={p && p.shared ? pc(p.sharedWithin1h, p.shared) : null} unit="pts" downGood={false} />,
          <div aria-hidden className="h-2 w-full overflow-hidden rounded-full bg-rule"><div className="h-full rounded-full bg-[var(--chart-1)]" style={{ width: `${within ?? 0}%` }} /></div>,
          <><Drill spec={{ m: 'tat_within1h' }} label="Shared within 1 h">{fmt(a.sharedWithin1h)}</Drill> of <Drill spec={{ m: 'tat_shared' }} label="Prescription shared">{fmt(a.shared)}</Drill></>, true)}
        {tile('Wait for the doctor', a.waitMedian, <Delta now={a.waitMedian} was={p?.waitMedian ?? null} unit="min" downGood />,
          <RangeBar median={a.waitMedian} p90={a.waitP90} max={max} />, <>p90 {fmtMin(a.waitP90)}</>)}
        {tile('In the note', a.consultMedian, <Delta now={a.consultMedian} was={p?.consultMedian ?? null} unit="min" downGood />,
          <RangeBar median={a.consultMedian} p90={a.consultP90} max={max} />, <>p90 {fmtMin(a.consultP90)}</>)}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><i aria-hidden className="inline-block h-2 w-4 rounded-full bg-[var(--chart-1)]" />median</span>
        <span className="inline-flex items-center gap-1.5"><i aria-hidden className="inline-block h-2 w-4 rounded-full" style={{ background: TO_P90 }} />to p90</span>
        <span>same scale on every bar · 0–{fmtMin(max)}</span>
      </div>
    </section>
  );
}

// ---------- 2. Over time ----------

const SERIES = [
  { key: 'totalMedian', label: 'Total', color: 'var(--chart-1)' },
  { key: 'waitMedian', label: 'Wait', color: 'var(--chart-2)' },
  { key: 'consultMedian', label: 'In the note', color: 'var(--chart-3)', dash: true },
] as const;

/** Low-n point: hollow; above the 10+ scale it sits on the top edge with an up-chevron. */
function LowDot(props: { cx?: number; cy?: number; fill?: string; payload?: Record<string, unknown>; dataKey?: string }) {
  const { cx, cy, fill } = props;
  if (cx == null || cy == null) return <g />;
  const clamped = !!props.payload?.[`${String(props.dataKey).replace(/Lo$/, '')}Up`];
  return (
    <g opacity={0.6}>
      <circle cx={cx} cy={cy} r={4} fill="var(--surface)" stroke={fill} strokeWidth={1.5} />
      {clamped && <path d={`M${cx - 3},${cy - 6}l3,-3l3,3`} fill="none" stroke={fill} strokeWidth={1.5} />}
    </g>
  );
}

function OverTime({ data }: { data: DashboardData }) {
  const [view, setView] = useState<'chart' | 'table'>('chart');
  // Only days with visits (no blank slots).
  const rows = useMemo(() => (data.tat?.byDay ?? []).filter((r) => r.visits > 0), [data]);
  const lineOk = rows.filter((r) => r.visits >= LOW_N).length >= 2;
  // Scale from 10+ visit days only.
  const big = rows.filter((r) => r.visits >= LOW_N);
  const top = Math.max(10, ...big.flatMap((r) => SERIES.map((s) => (r[s.key] as number | null) ?? 0)));
  const yMax = Math.ceil((top * 1.1) / 10) * 10;
  const chart = rows.map((r) => {
    const onLine = lineOk && r.visits >= LOW_N;
    const o: Record<string, number | string | boolean | null> = { label: shortDay(r.name), n: r.visits };
    for (const s of SERIES) {
      const v = r[s.key] as number | null;
      o[s.key] = onLine ? v : null;
      o[`${s.key}Lo`] = onLine || v == null ? null : Math.min(v, yMax);
      o[`${s.key}Up`] = !onLine && v != null && v > yMax;
      o[`${s.key}V`] = v;
    }
    return o;
  });
  const newest = [...rows].reverse();
  const table = (
    <ScrollTable>
      <table className={tblCls}>
        <thead><tr><th>Date</th><th>Visits</th><th>Total</th><th>Wait</th><th>In the note</th><th>Within 1 h</th><th>Over 24 h</th></tr></thead>
        <tbody>
          {newest.map((r) => (
            <tr key={r.name} className={cn(r.visits < LOW_N && 'text-muted-foreground')}>
              <td>{shortDay(r.name)}</td>
              <td><Drill spec={{ m: 'tat_visits', day: r.name }} label={`${r.name} · visits`}>{fmt(r.visits)}</Drill></td>
              <td>{fmtMin(r.totalMedian)}</td><td>{fmtMin(r.waitMedian)}</td><td>{fmtMin(r.consultMedian)}</td>
              <td><Within r={r} spec={{ day: r.name }} label={r.name} /></td>
              <td><Over r={r} spec={{ day: r.name }} label={r.name} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollTable>
  );
  const list = newest.map((r) => (
    <StackRow key={r.name} name={shortDay(r.name)} n={<><Drill spec={{ m: 'tat_visits', day: r.name }} label={`${r.name} · visits`}>{fmt(r.visits)}</Drill> visits</>}
      stats={[['Total', fmtMin(r.totalMedian)], ['Wait', fmtMin(r.waitMedian)], ['In the note', fmtMin(r.consultMedian)]]} />
  ));
  return (
    <Card labelId="tat-tr" title="Over time" right={<Seg label="View" value={view} onChange={setView} options={[{ key: 'chart', label: 'Chart' }, { key: 'table', label: 'Table' }]} />}>
      {!rows.length ? <p className="py-8 text-center text-sm text-muted-foreground">No visits in this period</p>
        : view === 'table' ? <PhoneList table={table} list={list} /> : (
          <>
            <div className="mb-1.5 flex flex-wrap gap-4 text-xs text-muted-foreground">
              {SERIES.map((s) => (
                <span key={s.key} className="inline-flex items-center gap-1.5">
                  <svg width="22" height="10" aria-hidden><line x1="0" x2="22" y1="5" y2="5" stroke={s.color} strokeWidth="2" strokeDasharray={'dash' in s ? '4 3' : undefined} /></svg>{s.label} · median
                </span>
              ))}
              <span className="inline-flex items-center gap-1.5"><svg width="22" height="10" aria-hidden><circle cx="11" cy="5" r="3.5" fill="none" stroke="var(--muted-foreground)" strokeWidth="1.5" /></svg>under {LOW_N} visits</span>
            </div>
            <div className="h-[260px] @max-[720px]:h-[220px]" role="img" aria-label="Turnaround over time">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chart} margin={{ top: 12, right: 16, bottom: 4, left: 0 }}>
                  <CartesianGrid vertical={false} stroke="var(--grid)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--faint)' }} tickLine={false} axisLine={{ stroke: 'var(--grid)' }} interval="preserveStartEnd" minTickGap={16} />
                  <YAxis domain={[0, yMax]} allowDataOverflow tickFormatter={(v) => `${v}`} tick={{ fontSize: 11, fill: 'var(--faint)' }} tickLine={false} axisLine={false} width={40}
                    label={{ value: 'min', position: 'insideTopLeft', offset: -2, fontSize: 11, fill: 'var(--faint)' }} />
                  <Tooltip cursor={{ stroke: 'var(--control)' }} isAnimationActive={false}
                    content={({ active, payload }) => {
                      const o = payload?.[0]?.payload as Record<string, number | string | null> | undefined;
                      if (!active || !o) return null;
                      return <div className="rounded-md bg-foreground px-2.5 py-2 text-xs leading-snug text-surface shadow-md"><b className="font-semibold">{o.label}</b> · {o.n} visits<br />{SERIES.map((s) => `${s.label} ${fmtMin(o[`${s.key}V`] as number | null)}`).join(' · ')}</div>;
                    }} />
                  {SERIES.map((s) => (
                    <Line key={s.key} type="linear" dataKey={s.key} stroke={s.color} strokeWidth={2} strokeDasharray={'dash' in s ? '5 4' : undefined}
                      dot={{ r: 3, fill: s.color, stroke: s.color }} activeDot={{ r: 4.5 }} connectNulls isAnimationActive={false} name={s.label} />
                  ))}
                  {SERIES.map((s) => <Scatter key={`${s.key}Lo`} dataKey={`${s.key}Lo`} fill={s.color} shape={<LowDot />} isAnimationActive={false} legendType="none" />)}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </>
        )}
    </Card>
  );
}

// ---------- 3. Breakdown ----------

type Dims = Omit<DrillSpec, 'm'>;
type GRow = { key: string; name: ReactNode; r: TatRow; dims: Dims };
type Group = 'pop' | 'kind' | 'doctor' | 'doctorKind' | 'month' | 'doctorMonth';
const GROUPS: { key: Group; label: string }[] = [
  { key: 'pop', label: 'Patients' }, { key: 'kind', label: 'Visit type' }, { key: 'doctor', label: 'Doctor' },
  { key: 'doctorKind', label: 'Doctor and visit type' }, { key: 'month', label: 'Month' }, { key: 'doctorMonth', label: 'Doctor and month' },
];

function Within({ r, spec, label }: { r: TatRow; spec: Dims; label: string }) {
  if (r.visits < LOW_N || !r.shared) return <span className="text-muted-foreground/60" title={`${fmt(r.sharedWithin1h)} of ${fmt(r.shared)}${r.visits < LOW_N ? `, under ${LOW_N}` : ''}`}>—</span>;
  return <Drill spec={{ m: 'tat_within1h', ...spec }} label={`${label} · shared within 1 h`}>{f1(pc(r.sharedWithin1h, r.shared))}%</Drill>;
}
function Over({ r, spec, label }: { r: TatRow; spec: Dims; label: string }) {
  return r.over24h ? <Drill spec={{ m: 'tat_24h', ...spec }} label={`${label} · over 24 h`}>{fmt(r.over24h)}</Drill> : <span className="text-muted-foreground/60">0</span>;
}
const MedP90 = ({ m, p }: { m: number | null; p: number | null }) => <span className="inline-flex flex-col items-end leading-tight">{fmtMin(m)}<small className="text-[11px] text-muted-foreground">p90 {fmtMin(p)}</small></span>;

function Breakdown({ data }: { data: DashboardData }) {
  const [group, setGroup] = useState<Group>('pop');
  const t = data.tat!;
  const rows: GRow[] = useMemo(() => {
    switch (group) {
      case 'pop': return [{ key: 'paed', name: 'Paediatric', r: t.paediatric, dims: { pop: 'paediatric' } }, { key: 'adult', name: 'Adult', r: t.adult, dims: { pop: 'adult' } }];
      case 'kind': return (t.byKind ?? []).map((r) => ({ key: r.name, name: KIND[r.name] ?? r.name, r, dims: { k: r.name } }));
      case 'doctor': return t.byDoctor.map((r) => ({ key: r.name, name: doctorLabel(r.name), r, dims: { doctor: r.name } }));
      case 'doctorKind': return (t.byDoctorKind ?? []).map((r) => ({ key: r.name, name: <>{doctorLabel(r.doctor)} <span className="font-normal text-muted-foreground">· {KIND[r.kind]}</span></>, r, dims: { doctor: r.doctor, k: r.kind } }));
      case 'month': return [...t.byMonth].reverse().map((r) => ({ key: r.name, name: monthName(r.name), r, dims: { k: r.name } }));
      case 'doctorMonth': return t.byDoctorMonth.map((r) => ({ key: r.name, name: <>{monthName(r.month)} <span className="font-normal text-muted-foreground">· {doctorLabel(r.doctor)}</span></>, r, dims: { doctor: r.doctor, k: r.month } }));
    }
  }, [group, t]);
  const max = Math.max(1, ...rows.map((x) => x.r.totalP90 ?? 0));
  const labelOf = (x: GRow) => (typeof x.name === 'string' ? x.name : x.key);
  return (
    <Card labelId="tat-bd" title="Breakdown"
      right={<div className="max-w-full overflow-x-auto [scrollbar-width:none]"><Seg label="Group by" value={group} onChange={setGroup} options={GROUPS} /></div>} rightBelow>
      {!rows.length ? <p className="py-6 text-center text-sm text-muted-foreground">No visits in this period</p> : (
        <ScrollTable>
          <table className={tblCls}>
            <thead><tr><th>{GROUPS.find((g) => g.key === group)!.label}</th><th>Visits</th><th className="!text-left">Total · median → p90</th><th>Total</th><th>Wait</th><th>In the note</th><th>Within 1 h</th><th>Over 24 h</th></tr></thead>
            <tbody>
              {rows.map((x) => {
                const low = x.r.visits < LOW_N;
                return (
                  <tr key={x.key} className={cn(low && 'text-muted-foreground')}>
                    <td className="font-semibold">{x.name}</td>
                    <td><Drill spec={{ m: 'tat_visits', ...x.dims }} label={`${labelOf(x)} · visits`}>{fmt(x.r.visits)}</Drill></td>
                    <td className="!text-left"><div className="w-[160px]"><RangeBar median={x.r.totalMedian} p90={x.r.totalP90} max={max} faint={low} /></div></td>
                    <td><MedP90 m={x.r.totalMedian} p={x.r.totalP90} /></td>
                    <td><MedP90 m={x.r.waitMedian} p={x.r.waitP90} /></td>
                    <td><MedP90 m={x.r.consultMedian} p={x.r.consultP90} /></td>
                    <td><Within r={x.r} spec={x.dims} label={labelOf(x)} /></td>
                    <td><Over r={x.r} spec={x.dims} label={labelOf(x)} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </ScrollTable>
      )}
    </Card>
  );
}

// ---------- the tab ----------

export function TatTabV5({ data, prev, prevLabel }: { data: DashboardData; prev: DashboardData | null; prevLabel: string | null }) {
  if (!data.tat) return <p className="py-8 text-center text-sm text-muted-foreground">Turnaround times need the latest backend</p>;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <Glance data={data} prev={prev} prevLabel={prevLabel} />
      <OverTime data={data} />
      <Breakdown data={data} />
    </div>
  );
}
