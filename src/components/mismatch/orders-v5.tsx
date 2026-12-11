'use client';

/**
 * AI Use Dashboard, Tests, advice & referrals tab v5 (UI-UX SPEC-dashboard.md D5, 11 Dec 2026): four tiles with neutral
 * delta pills and 0-100 meters, Over time (% of visits by day), and the investigation / referral / advice lists as
 * top-10 bars. What the doctor entered; the AI does not suggest these yet. Tiles and days drill (inv / adv / ref / fu).
 */
import { useMemo, useState, type ReactNode } from 'react';
import { CartesianGrid, ComposedChart, Line, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts';
import type { DashboardData } from '@/lib/api/mismatch';
import { bucketRange } from '@/lib/drill';
import { adviceEnglish, orderName } from '@/lib/format-display';
import { bucketRows, grainHead, type Grain } from '@/lib/trend-grain';
import { cn } from '@/lib/utils';
import { Drill } from './drill-link';
import { Card, Hollow, LOW_N, PhoneList, ScrollTable, Seg, StackRow, tblCls } from './diagnosis-v2';
import { Pill } from './overview';

const fmt = (n: number) => n.toLocaleString();
const pc = (n: number, d: number) => (d ? (100 * n) / d : 0);
const f1 = (x: number) => x.toFixed(1);
const pctTxt = (n: number, d: number) => (d ? `${f1(pc(n, d))}%` : '—');
const shortDay = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const periodLabel = (name: string, grain: Grain) =>
  grain === 'month' ? new Date(`${name}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
    : grain === 'week' ? `wk ${shortDay(name)}` : shortDay(name);

type Key = 'investigations' | 'advice' | 'referral' | 'followUp';
const ORDERS: { key: Key; m: string; title: string; legend: string; color: string; dash?: boolean }[] = [
  { key: 'investigations', m: 'inv', title: 'Investigations ordered', legend: 'Investigations', color: 'var(--chart-3)' },
  { key: 'advice', m: 'adv', title: 'Advice given', legend: 'Advice', color: 'var(--chart-1)' },
  { key: 'referral', m: 'ref', title: 'Referred', legend: 'Referred', color: 'var(--chart-3)', dash: true },
  { key: 'followUp', m: 'fu', title: 'Follow-up scheduled', legend: 'Follow-up', color: 'var(--chart-2)' },
];
type Row = DashboardData['ai']['byDay'][number] & Partial<Record<Key, number>>;

// ---------- 1. At a glance ----------

function Glance({ data, prev, prevLabel }: { data: DashboardData; prev: DashboardData | null; prevLabel: string | null }) {
  const h = data.ai.headline.all;
  const p = prev?.ai.headline.all ?? null;
  const vs = prevLabel?.startsWith('deltas vs ') ? prevLabel.replace('deltas ', '') : null;
  return (
    <section aria-labelledby="ord-glance" className="grid gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
        <h2 id="ord-glance" className="text-[15px] font-semibold">At a glance</h2>
        <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="rounded-full border border-border bg-raised px-2 py-0.5 font-semibold text-foreground">No AI suggestions yet</span>
          <span>% of visits · follow-ups {data.ai.headline.includeFollowUps ? 'included' : 'excluded'}{vs ? ` · ${vs}` : ''}</span>
        </span>
      </div>
      <div className="grid grid-cols-4 gap-4 @max-[960px]:grid-cols-2 @max-[720px]:gap-3">
        {ORDERS.map((o) => {
          const n = h[o.key] ?? 0;
          const now = pc(n, h.visits);
          const was = p && p.visits ? pc(p[o.key] ?? 0, p.visits) : null;
          const d = was === null ? null : now - was;
          return (
            <section key={o.key} aria-label={o.title} className="flex min-w-0 flex-col rounded-lg border border-border bg-surface p-5 @max-[720px]:p-4">
              <h3 className="min-h-[2.7em] text-[12.5px] font-semibold leading-snug text-muted-foreground @min-[721px]:min-h-0">
                <Drill spec={{ m: o.m }} label={o.title} className="no-underline hover:underline">{o.title}</Drill>
              </h3>
              <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                <span className="text-[40px] font-semibold leading-none tracking-tight tabular-nums @max-[720px]:text-[32px]">
                  {h.visits ? <Drill spec={{ m: o.m }} label={o.title} className="no-underline">{f1(now)}</Drill> : '—'}
                  {h.visits > 0 && <small className="ml-1 text-base font-medium text-muted-foreground">%</small>}
                </span>
                {/* Ordering more or less is neither good nor bad: always the neutral pill. */}
                {d !== null && <Pill tone="flat" dir={Math.abs(d) < 0.05 ? undefined : d > 0 ? 'up' : 'down'}>{Math.abs(d) < 0.05 ? 'no change' : `${f1(Math.abs(d))} pts`}</Pill>}
              </div>
              <div className="mt-auto pt-5">
                <div aria-hidden className="h-2 w-full overflow-hidden rounded-full bg-rule"><div className="h-full rounded-full bg-[var(--chart-1)]" style={{ width: `${Math.min(100, now)}%` }} /></div>
              </div>
              <div className="mt-2 text-xs text-muted-foreground tabular-nums">
                <Drill spec={{ m: o.m }} label={o.title}>{fmt(n)}</Drill> of <Drill spec={{ m: 'visits' }} label="Visits">{fmt(h.visits)}</Drill>
              </div>
            </section>
          );
        })}
      </div>
    </section>
  );
}

// ---------- 2. Over time ----------

function OverTime({ data, grain, setGrain }: { data: DashboardData; grain: Grain; setGrain: (g: Grain) => void }) {
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const rows = useMemo(() => (bucketRows(data.ai.byDay, grain) as Row[]).filter((r) => r.visits > 0), [data, grain]);
  const lineOk = rows.filter((r) => r.visits >= LOW_N).length >= 2;
  const chart = rows.map((r) => {
    const onLine = lineOk && r.visits >= LOW_N;
    const o: Record<string, number | string | null> = { label: periodLabel(r.name, grain), n: r.visits };
    for (const s of ORDERS) {
      const v = pc(r[s.key] ?? 0, r.visits);
      o[s.key] = onLine ? v : null;
      o[`${s.key}Lo`] = onLine ? null : v;
      o[`${s.key}V`] = v;
    }
    return o;
  });
  const at = (r: Row) => bucketRange(r.name, grain);
  const D2 = ({ m, r, label, children }: { m: string; r: Row; label: string; children: ReactNode }) => <Drill spec={{ m, ...at(r) }} label={`${r.name} · ${label}`}>{children}</Drill>;
  const newest = [...rows].reverse();
  const table = (
    <ScrollTable>
      <table className={tblCls}>
        <thead><tr><th>{grainHead(grain)}</th><th>Visits</th>{ORDERS.map((o) => <th key={o.key}>{o.title}</th>)}</tr></thead>
        <tbody>
          {newest.map((r) => (
            <tr key={r.name}>
              <td>{periodLabel(r.name, grain)}</td>
              <td><D2 m="visits" r={r} label="visits">{fmt(r.visits)}</D2></td>
              {ORDERS.map((o) => <td key={o.key}>{r[o.key] ? <D2 m={o.m} r={r} label={o.title}>{fmt(r[o.key] ?? 0)} ({pctTxt(r[o.key] ?? 0, r.visits)})</D2> : <span className="text-muted-foreground/60">0</span>}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollTable>
  );
  const list = newest.map((r) => (
    <StackRow key={r.name} name={periodLabel(r.name, grain)} n={<><D2 m="visits" r={r} label="visits">{fmt(r.visits)}</D2> visits</>}
      stats={ORDERS.slice(0, 3).map((o) => [o.legend, r[o.key] ? <D2 key={o.key} m={o.m} r={r} label={o.title}>{pctTxt(r[o.key] ?? 0, r.visits)}</D2> : '0'] as [string, ReactNode])} />
  ));
  return (
    <Card labelId="ord-tr" title="Over time"
      right={(
        <>
          <Seg label="Trend by" value={grain} onChange={setGrain} options={[{ key: 'day', label: 'Day' }, { key: 'week', label: 'Week' }, { key: 'month', label: 'Month' }]} />
          <Seg label="View" value={view} onChange={setView} options={[{ key: 'chart', label: 'Chart' }, { key: 'table', label: 'Table' }]} />
        </>
      )}>
      {!rows.length ? <p className="py-8 text-center text-sm text-muted-foreground">No visits in this period</p>
        : view === 'table' ? <PhoneList table={table} list={list} /> : (
          <>
            <div className="mb-1.5 flex flex-wrap gap-4 text-xs text-muted-foreground">
              {ORDERS.map((o) => (
                <span key={o.key} className="inline-flex items-center gap-1.5">
                  <svg width="22" height="10" aria-hidden><line x1="0" x2="22" y1="5" y2="5" stroke={o.color} strokeWidth="2" strokeDasharray={o.dash ? '4 3' : undefined} /></svg>{o.legend}
                </span>
              ))}
              <span className="inline-flex items-center gap-1.5"><svg width="22" height="10" aria-hidden><circle cx="11" cy="5" r="3.5" fill="none" stroke="var(--muted-foreground)" strokeWidth="1.5" /></svg>under {LOW_N} visits</span>
            </div>
            <div className="h-[260px] @max-[720px]:h-[220px]" role="img" aria-label="Tests, advice and referrals over time">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chart} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}>
                  <CartesianGrid vertical={false} stroke="var(--grid)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--faint)' }} tickLine={false} axisLine={{ stroke: 'var(--grid)' }} interval="preserveStartEnd" minTickGap={16} />
                  <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11, fill: 'var(--faint)' }} tickLine={false} axisLine={false} width={40} />
                  <Tooltip cursor={{ stroke: 'var(--control)' }} isAnimationActive={false}
                    content={({ active, payload }) => {
                      const o = payload?.[0]?.payload as Record<string, number | string | null> | undefined;
                      if (!active || !o) return null;
                      return <div className="rounded-md bg-foreground px-2.5 py-2 text-xs leading-snug text-surface shadow-md"><b className="font-semibold">{o.label}</b> · {o.n} visits<br />{ORDERS.map((s) => `${s.legend} ${f1(Number(o[`${s.key}V`]))}%`).join(' · ')}</div>;
                    }} />
                  {ORDERS.map((s) => (
                    <Line key={s.key} type="linear" dataKey={s.key} stroke={s.color} strokeWidth={2} strokeDasharray={s.dash ? '5 4' : undefined}
                      dot={{ r: 3, fill: s.color, stroke: s.color }} activeDot={{ r: 4.5 }} connectNulls isAnimationActive={false} name={s.legend} />
                  ))}
                  {ORDERS.map((s) => <Scatter key={`${s.key}Lo`} dataKey={`${s.key}Lo`} fill={s.color} shape={<Hollow />} isAnimationActive={false} legendType="none" />)}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </>
        )}
    </Card>
  );
}

// ---------- 3. Breakdown ----------

const TOP = 10;

function BarList({ title, unit, items, render, m }: { title: string; unit: string; items: { name: string; count: number }[]; render: (name: string) => ReactNode; /** by-name drill metric */ m: string }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, TOP);
  const max = Math.max(1, ...items.map((i) => i.count));
  const total = items.reduce((a, i) => a + i.count, 0);
  return (
    <Card title={title} right={<span className="text-xs text-muted-foreground tabular-nums">{fmt(total)} {unit}</span>}>
      {!items.length ? <p className="py-6 text-center text-sm text-muted-foreground">None in this period</p> : (
        <>
          <ul className="grid gap-1.5">
            {shown.map((i) => (
              <li key={i.name} className="grid grid-cols-[minmax(0,1fr)_3rem] items-center gap-3 text-[13px]">
                <span className="relative flex min-h-[28px] items-center rounded-sm px-2 py-1">
                  <span aria-hidden className="absolute inset-y-0 left-0 rounded-sm bg-data-soft" style={{ width: `${pc(i.count, max)}%` }} />
                  <span className="relative min-w-0 break-words">{render(i.name)}</span>
                </span>
                <span className="text-right tabular-nums"><Drill spec={{ m, k: i.name }} label={`${title} · ${i.name}`}>{fmt(i.count)}</Drill></span>
              </li>
            ))}
          </ul>
          {items.length > TOP && (
            <button type="button" onClick={() => setAll(!all)} className="mt-3 min-h-10 rounded-md border border-border px-3.5 text-[13px] font-semibold hover:bg-raised">
              {all ? 'Show top 10' : `Show all ${fmt(items.length)}`}
            </button>
          )}
        </>
      )}
    </Card>
  );
}

const referral = (name: string) => {
  const [who, where] = name.split(' · ');
  return <>{orderName(who)}{where && <span className="ml-1.5 text-muted-foreground">· {orderName(where)}</span>}</>;
};

// ---------- the tab ----------

export function OrdersTabV5({ data, grain, setGrain, prev, prevLabel }: { data: DashboardData; grain: Grain; setGrain: (g: Grain) => void; prev: DashboardData | null; prevLabel: string | null }) {
  const o = data.ai.orders;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <Glance data={data} prev={prev} prevLabel={prevLabel} />
      <OverTime data={data} grain={grain} setGrain={setGrain} />
      <div className={cn('grid grid-cols-2 items-start gap-4 @max-[960px]:grid-cols-[minmax(0,1fr)]')}>
        <BarList title="Most ordered investigations" unit="times ordered" items={o.investigations} render={orderName} m="inv_name" />
        <BarList title="Referred to" unit="referrals" items={o.referrals} render={referral} m="ref_name" />
      </div>
      <BarList title="Most common advice" unit="times given" items={o.advice} render={(n) => orderName(adviceEnglish(n))} m="adv_name" />
    </div>
  );
}
