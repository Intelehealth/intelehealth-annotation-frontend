'use client';

/**
 * AI Use Dashboard, Treatment tab v5 (UI-UX SPEC-dashboard.md D2, 11 Dec 2026): four "at least 1 per visit" meters,
 * the doctor-flag row, one "Over time" card (Chart | Table), each AI medicine as one 100% bar, By AI medicine
 * (Bars | Table), Type of change beside Medicines the doctor added, "More on treatment", Paediatric vs adult last.
 * Every number drills to its visits.
 */
import { useRouter } from 'next/navigation';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { CartesianGrid, ComposedChart, Line, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts';
import type { ChangeType, DashboardData } from '@/lib/api/mismatch';
import { bucketRange } from '@/lib/drill';
import { CHANGE_LABEL } from '@/lib/dashboard-labels';
import { displayName } from '@/lib/format-display';
import { bucketRows, grainHead, type Grain } from '@/lib/trend-grain';
import { cn } from '@/lib/utils';
import { Drill, useDrill } from './drill-link';
import { Card, Hollow, LOW_N, MoreItem, PhoneList, ScrollTable, Seg, StackRow, tblCls } from './diagnosis-v2';
import { FlagRow } from './flag-row';
import { TableSearch, useRowFilter } from './shared';

const fmt = (n: number) => n.toLocaleString();
const pc = (n: number, d: number) => (d ? (100 * n) / d : 0);
const f1 = (x: number) => x.toFixed(1);
const pctTxt = (n: number, d: number) => (d ? `${f1(pc(n, d))}%` : '—');
const shortDay = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const periodLabel = (name: string, grain: Grain) =>
  grain === 'month' ? new Date(`${name}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
    : grain === 'week' ? `wk ${shortDay(name)}` : shortDay(name);

/** "Changed": the not-used grey, striped at 135°. */
export const STRIPE = 'repeating-linear-gradient(135deg, var(--chart-3) 0 2.5px, transparent 2.5px 5px)';
const KEPT = 'var(--chart-1)', ADDED = 'var(--chart-2)', NOT_USED_LINE = 'var(--chart-3)', NOT_USED = 'var(--chart-4)';

type Row = DashboardData['ai']['byDay'][number];
type CaseKey = 'casesUnchanged' | 'casesAdded' | 'casesNotPicked' | 'casesChanged';
const TILES: { key: CaseKey; m: string; title: string; fill: string; stripe?: boolean; line: string; dash?: boolean; legend: string }[] = [
  { key: 'casesUnchanged', m: 'ttx_unchanged', title: 'AI medicine kept', fill: KEPT, line: KEPT, legend: 'Kept as is' },
  { key: 'casesAdded', m: 'ttx_added', title: 'Doctor added a medicine', fill: ADDED, line: ADDED, legend: 'Doctor added' },
  { key: 'casesNotPicked', m: 'ttx_not_used', title: 'AI medicine not used', fill: NOT_USED_LINE, line: NOT_USED_LINE, legend: 'Not used' },
  { key: 'casesChanged', m: 'ttx_changed', title: 'AI medicine changed', fill: STRIPE, stripe: true, line: NOT_USED_LINE, dash: true, legend: 'Changed' },
];

// ---------- 1. At a glance ----------

function Meter({ value, fill }: { value: number; fill: string }) {
  return (
    <div aria-hidden className="h-2 w-full overflow-hidden rounded-full bg-rule">
      <div className="h-full rounded-full" style={{ width: `${Math.min(100, value)}%`, background: fill }} />
    </div>
  );
}

function Glance({ data, vsLabel }: { data: DashboardData; vsLabel: string | null }) {
  const h = data.ai.headline.all;
  const base = h.ttxGenerated;
  return (
    <section aria-labelledby="tx-glance">
      <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="tx-glance" className="text-[15px] font-semibold">At a glance</h2>
        <span className="text-xs text-muted-foreground">% of visits with AI medicines · at least 1 per visit{vsLabel ? ` · not compared with ${vsLabel}` : ''}</span>
      </div>
      <div className="grid grid-cols-4 gap-4 @max-[960px]:grid-cols-2 @max-[720px]:gap-3">
        {TILES.map((t) => {
          const n = (h[t.key] as number | undefined) ?? 0;
          return (
            <section key={t.key} aria-label={t.title} className="flex min-w-0 flex-col rounded-lg border border-border bg-surface p-5 @max-[720px]:p-4">
              <h3 className="min-h-[2.7em] text-[12.5px] font-semibold leading-snug text-muted-foreground @min-[721px]:min-h-0">
                <Drill spec={{ m: t.m }} label={t.title} className="no-underline hover:underline">{t.title}</Drill>
              </h3>
              <div className="mt-2 text-[40px] font-semibold leading-none tracking-tight tabular-nums @max-[720px]:text-[32px]">
                {base ? <Drill spec={{ m: t.m }} label={t.title} className="no-underline">{f1(pc(n, base))}</Drill> : '—'}
                {base > 0 && <small className="ml-1 text-base font-medium text-muted-foreground">%</small>}
              </div>
              <div className="mt-auto pt-5"><Meter value={pc(n, base)} fill={t.fill} /></div>
              <div className="mt-2 text-xs text-muted-foreground tabular-nums">
                <Drill spec={{ m: t.m }} label={t.title}>{fmt(n)}</Drill> of <Drill spec={{ m: 'ttx_generated' }} label="Visits with AI medicines">{fmt(base)}</Drill>
              </div>
            </section>
          );
        })}
      </div>
    </section>
  );
}

// ---------- 2. Over time ----------

function LegendItem({ label, color, dash }: { label: string; color: string; dash?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <svg width="22" height="10" aria-hidden><line x1="0" x2="22" y1="5" y2="5" stroke={color} strokeWidth="2" strokeDasharray={dash ? '4 3' : undefined} /></svg>{label}
    </span>
  );
}

function OverTime({ data, grain, setGrain }: { data: DashboardData; grain: Grain; setGrain: (g: Grain) => void }) {
  const drill = useDrill();
  const router = useRouter();
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const [pinned, setPinned] = useState<number | null>(null);
  const pointer = useRef('mouse');
  // Only periods with AI medicines (no blank slots, A6).
  const rows = useMemo(() => bucketRows(data.ai.byDay, grain).filter((r) => r.ttxGenerated > 0), [data, grain]);
  const lineOk = rows.filter((r) => r.ttxGenerated >= LOW_N).length >= 2;
  const chart = rows.map((r) => {
    const n = r.ttxGenerated;
    const onLine = lineOk && n >= LOW_N;
    const o: Record<string, number | string | null> = { label: periodLabel(r.name, grain), n };
    for (const t of TILES) {
      const v = pc((r[t.key] as number | undefined) ?? 0, n);
      o[t.key] = onLine ? v : null;
      o[`${t.key}Lo`] = onLine ? null : v;
      o[`${t.key}V`] = v;
    }
    return o;
  });
  const at = (r: Row) => bucketRange(r.name, grain);
  const openHref = (i: number) => drill?.({ m: 'ttx_generated', ...at(rows[i]) }, `${rows[i].name} · visits with AI medicines`);
  const onPoint = (i: number) => {
    if (i < 0 || i >= rows.length) return;
    if (pointer.current === 'mouse') { const href = openHref(i); if (href) router.push(href); } else setPinned(i);
  };
  const tipText = (o: Record<string, number | string | null>) => TILES.map((t) => `${t.legend} ${f1(Number(o[`${t.key}V`]))}%`).join(' · ');
  const D2 = ({ m, r, label, children }: { m: string; r: Row; label: string; children: ReactNode }) =>
    <Drill spec={{ m, ...at(r) }} label={`${r.name} · ${label}`}>{children}</Drill>;
  const newest = [...rows].reverse();
  const cell = (r: Row, t: (typeof TILES)[number]) => {
    const n = (r[t.key] as number | undefined) ?? 0;
    return <D2 m={t.m} r={r} label={t.title}>{fmt(n)} ({pctTxt(n, r.ttxGenerated)})</D2>;
  };
  const table = (
    <ScrollTable>
      <table className={tblCls}>
        <thead><tr><th>{grainHead(grain)}</th><th>Visits with AI medicines</th>{TILES.map((t) => <th key={t.key}>{t.legend}</th>)}</tr></thead>
        <tbody>
          {newest.map((r) => (
            <tr key={r.name}>
              <td>{periodLabel(r.name, grain)}</td>
              <td><D2 m="ttx_generated" r={r} label="visits with AI medicines">{fmt(r.ttxGenerated)}</D2></td>
              {TILES.map((t) => <td key={t.key}>{cell(r, t)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollTable>
  );
  const list = newest.map((r) => (
    <StackRow key={r.name} name={periodLabel(r.name, grain)} n={<><D2 m="ttx_generated" r={r} label="visits with AI medicines">{fmt(r.ttxGenerated)}</D2> visits</>}
      stats={(['casesUnchanged', 'casesChanged', 'casesNotPicked'] as const).map((k) => {
        const t = TILES.find((x) => x.key === k)!;
        return [t.legend, <D2 key={k} m={t.m} r={r} label={t.title}>{pctTxt((r[k] as number | undefined) ?? 0, r.ttxGenerated)}</D2>] as [string, ReactNode];
      })} />
  ));
  const pin = pinned !== null && pinned < chart.length ? pinned : null;
  return (
    <Card labelId="tx-tr" title="Over time"
      right={(
        <>
          <Seg label="Trend by" value={grain} onChange={(g) => { setGrain(g); setPinned(null); }} options={[{ key: 'day', label: 'Day' }, { key: 'week', label: 'Week' }, { key: 'month', label: 'Month' }]} />
          <Seg label="View" value={view} onChange={setView} options={[{ key: 'chart', label: 'Chart' }, { key: 'table', label: 'Table' }]} />
        </>
      )}>
      {!rows.length ? <p className="py-8 text-center text-sm text-muted-foreground">No visits with AI medicines in this period</p>
        : view === 'table' ? <PhoneList table={table} list={list} />
          : (
            <>
              <div className="mb-1.5 flex flex-wrap gap-4 text-xs text-muted-foreground">
                {TILES.map((t) => <LegendItem key={t.key} label={t.legend} color={t.line} dash={t.dash} />)}
                <span className="inline-flex items-center gap-1.5"><svg width="22" height="10" aria-hidden><circle cx="11" cy="5" r="3.5" fill="none" stroke="var(--muted-foreground)" strokeWidth="1.5" /></svg>under {LOW_N} visits</span>
              </div>
              <div className="h-[260px] @max-[720px]:h-[220px]" onPointerDown={(e) => { pointer.current = e.pointerType || 'mouse'; }} role="img" aria-label="Treatment over time">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chart} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}
                    onClick={(st: unknown) => { const i = Number((st as { activeTooltipIndex?: number | string } | null)?.activeTooltipIndex); if (Number.isFinite(i)) onPoint(i); }}
                    style={{ cursor: drill ? 'pointer' : undefined }}>
                    <CartesianGrid vertical={false} stroke="var(--grid)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--faint)' }} tickLine={false} axisLine={{ stroke: 'var(--grid)' }} interval="preserveStartEnd" minTickGap={16} />
                    <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11, fill: 'var(--faint)' }} tickLine={false} axisLine={false} width={40} />
                    <Tooltip cursor={{ stroke: 'var(--control)' }} isAnimationActive={false}
                      content={({ active, payload }) => {
                        const o = payload?.[0]?.payload as Record<string, number | string | null> | undefined;
                        if (!active || !o || pointer.current !== 'mouse') return null;
                        return <div className="rounded-md bg-foreground px-2.5 py-2 text-xs leading-snug text-surface shadow-md"><b className="font-semibold">{o.label}</b> · {o.n} visits<br />{tipText(o)}</div>;
                      }} />
                    {TILES.map((t) => (
                      <Line key={t.key} type="linear" dataKey={t.key} stroke={t.line} strokeWidth={2} strokeDasharray={t.dash ? '5 4' : undefined}
                        dot={{ r: 3, fill: t.line, stroke: t.line }} activeDot={{ r: 4.5 }} connectNulls isAnimationActive={false} name={t.legend} />
                    ))}
                    {TILES.map((t) => <Scatter key={`${t.key}Lo`} dataKey={`${t.key}Lo`} fill={t.line} shape={<Hollow />} isAnimationActive={false} legendType="none" />)}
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

// ---------- 3. Breakdown ----------

const SWATCH = ({ bg, stripe }: { bg: string; stripe?: boolean }) =>
  <i aria-hidden className={cn('inline-block h-2.5 w-2.5 shrink-0 rounded-sm', stripe && 'bg-surface')} style={{ background: bg }} />;

function EachMedicine({ data }: { data: DashboardData }) {
  const t = data.ai.medicines.reduce((a, m) => ({ s: a.s + m.suggested, k: a.k + m.unchanged, c: a.c + m.changed, n: a.n + m.notPicked }), { s: 0, k: 0, c: 0, n: 0 });
  const parts = [
    { key: 'Kept as is', n: t.k, bg: KEPT, m: 'med_unchanged' },
    { key: 'Changed', n: t.c, bg: STRIPE, stripe: true, m: 'med_changed' },
    { key: 'Not used', n: t.n, bg: NOT_USED, m: 'med_not_used' },
  ];
  return (
    <Card labelId="tx-each" title="Each AI medicine" right={<span className="text-xs text-muted-foreground tabular-nums"><Drill spec={{ m: 'med_suggested' }} label="AI medicines">{fmt(t.s)}</Drill> medicines</span>}>
      {!t.s ? <p className="py-6 text-center text-sm text-muted-foreground">No AI medicines in this period</p> : (
        <>
          <div role="list" aria-label="Each AI medicine" className="flex h-[30px] gap-0.5">
            {parts.map((p) => p.n > 0 && (
              <div key={p.key} role="listitem" className="h-full first:rounded-l last:rounded-r" style={{ flex: p.n, background: p.bg }}>
                <Drill spec={{ m: p.m }} label={`AI medicines · ${p.key}`} className="block h-full w-full no-underline"><span className="sr-only">{p.key}: {p.n}, {pctTxt(p.n, t.s)}</span></Drill>
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-0.5 tabular-nums @max-[720px]:flex-wrap @max-[720px]:gap-x-4 @max-[720px]:gap-y-2">
            {parts.map((p) => (
              <div key={p.key} className="min-w-0 pr-1 text-xs leading-snug text-muted-foreground @max-[720px]:!flex-none" style={{ flex: Math.max(pc(p.n, t.s), 12) }}>
                <b className="flex items-center gap-1.5 text-[13px] font-semibold text-foreground"><SWATCH bg={p.bg} stripe={p.stripe} />{p.key}</b>
                {p.n ? <Drill spec={{ m: p.m }} label={`AI medicines · ${p.key}`}>{fmt(p.n)}</Drill> : 0} · {pctTxt(p.n, t.s)}
              </div>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}

const TOP = 10;

function ByMedicine({ data, table }: { data: DashboardData; table: ReactNode }) {
  const [view, setView] = useState<'bars' | 'table'>('bars');
  const [all, setAll] = useState(false);
  const meds = data.ai.medicines;
  const max = Math.max(1, ...meds.map((m) => m.suggested));
  const shown = all ? meds : meds.slice(0, TOP);
  const legend = (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1.5"><SWATCH bg={KEPT} />Kept as is</span>
      <span className="inline-flex items-center gap-1.5"><SWATCH bg={STRIPE} stripe />Changed</span>
      <span className="inline-flex items-center gap-1.5"><SWATCH bg={NOT_USED} />Not used</span>
    </span>
  );
  return (
    <Card labelId="tx-bymed" title="By AI medicine"
      right={<>{view === 'bars' && legend}<Seg label="View" value={view} onChange={setView} options={[{ key: 'bars', label: 'Bars' }, { key: 'table', label: 'Table' }]} /></>}>
      {view === 'table' ? table : !meds.length ? <p className="py-6 text-center text-sm text-muted-foreground">No AI medicines in this period</p> : (
        <>
          <ul className="grid grid-cols-[minmax(0,1fr)]">
            {shown.map((m) => {
              const name = displayName(m.name);
              const seg = (n: number, bg: string) => (n > 0 ? <span className="block h-full" style={{ width: `${pc(n, m.suggested)}%`, background: bg }} /> : null);
              return (
                <li key={m.name} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_3.5rem] items-center gap-x-4 py-1.5 text-[13px] @max-[720px]:grid-cols-[minmax(0,1fr)_3rem] @max-[720px]:gap-y-1">
                  <span className="min-w-0 break-words @max-[720px]:col-span-2">{name}</span>
                  <Drill spec={{ m: 'med_suggested', k: m.name }} label={`${name} · suggested`} className="block no-underline">
                    <span className="flex h-3 gap-px overflow-hidden rounded-sm" style={{ width: `${Math.max(2, pc(m.suggested, max))}%` }}>
                      {seg(m.unchanged, KEPT)}{seg(m.changed, STRIPE)}{seg(m.notPicked, NOT_USED)}
                    </span>
                    <span className="sr-only">{m.suggested} suggested: {m.unchanged} kept as is, {m.changed} changed, {m.notPicked} not used</span>
                  </Drill>
                  <span className="text-right tabular-nums"><Drill spec={{ m: 'med_suggested', k: m.name }} label={`${name} · suggested`}>{fmt(m.suggested)}</Drill></span>
                </li>
              );
            })}
          </ul>
          {meds.length > TOP && (
            <button type="button" onClick={() => setAll(!all)} className="mt-3 min-h-10 rounded-md border border-border px-3.5 text-[13px] font-semibold hover:bg-raised">
              {all ? 'Show top 10' : `Show all ${fmt(meds.length)}`}
            </button>
          )}
        </>
      )}
    </Card>
  );
}

function ChangeTypes({ data }: { data: DashboardData }) {
  const ct = data.ai.changeTypes;
  const rows = (Object.keys(CHANGE_LABEL) as ChangeType[]).map((k) => ({ k, label: CHANGE_LABEL[k], n: ct[k] ?? 0 })).sort((a, b) => b.n - a.n);
  const total = rows.reduce((a, r) => a + r.n, 0);
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <Card labelId="tx-ct" title="Type of change" right={<span className="text-xs text-muted-foreground tabular-nums"><Drill spec={{ m: 'med_changed' }} label="Changed AI medicines">{fmt(data.ai.medicines.reduce((a, m) => a + m.changed, 0))}</Drill> changed medicines</span>}>
      {!total ? <p className="py-6 text-center text-sm text-muted-foreground">No changed medicines in this period</p> : (
        <ul className="grid gap-1.5">
          {rows.map((r) => (
            <li key={r.k} className="grid grid-cols-[minmax(0,1fr)_3rem] items-center gap-3 text-[13px]">
              <span className="relative flex min-h-[28px] items-center rounded-sm px-2">
                <span aria-hidden className="absolute inset-y-0 left-0 rounded-sm bg-data-soft" style={{ width: `${pc(r.n, max)}%` }} />
                <span className="relative">{r.label}</span>
              </span>
              <span className="text-right tabular-nums">{r.n ? <Drill spec={{ m: 'change', k: r.k }} label={`Changed AI medicines · ${r.label}`}>{fmt(r.n)}</Drill> : 0}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

const ADDED_TOP = 8;
const nameOf = (r: { name: string }) => r.name;

function AddedMedicines({ data }: { data: DashboardData }) {
  const [all, setAll] = useState(false);
  const list = data.ai.addedMedicines;
  const search = useRowFilter(list, nameOf);
  const rows = all ? search.filtered : list.slice(0, ADDED_TOP);
  const total = list.reduce((a, m) => a + m.count, 0);
  return (
    <Card labelId="tx-added" title="Medicines the doctor added"
      right={all ? <TableSearch q={search.q} setQ={search.setQ} shown={search.filtered.length} total={list.length} placeholder="Find a medicine…" />
        : <span className="text-xs text-muted-foreground tabular-nums"><Drill spec={{ m: 'med_added' }} label="Medicines the doctor added">{fmt(total)}</Drill> medicines</span>}>
      {!list.length ? <p className="py-6 text-center text-sm text-muted-foreground">No medicines added in this period</p> : (
        <>
          <ul className="divide-y divide-rule">
            {rows.map((m) => {
              const name = displayName(m.name);
              return (
                <li key={m.name} className="py-2.5">
                  <div className="flex items-baseline justify-between gap-3 text-[13px] font-semibold">
                    <span className="min-w-0 break-words">{name}</span>
                    <Drill spec={{ m: 'med_added', k: m.name }} label={`${name} · added by the doctor`} className="tabular-nums">{fmt(m.count)}</Drill>
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground tabular-nums">
                    {[m.dose, m.frequency, m.duration].map((x, i) => <span key={i}>{x ?? '—'}</span>)}
                    {all && m.paediatric > 0 && <span>Paediatric {fmt(m.paediatric)}</span>}
                  </div>
                </li>
              );
            })}
          </ul>
          {list.length > ADDED_TOP && (
            <button type="button" onClick={() => { setAll(!all); search.setQ(''); }} className="mt-3 min-h-10 rounded-md border border-border px-3.5 text-[13px] font-semibold hover:bg-raised">
              {all ? `Show top ${ADDED_TOP}` : `Show all ${fmt(list.length)}`}
            </button>
          )}
        </>
      )}
    </Card>
  );
}

// ---------- the tab ----------

export function TreatmentTabV5({ data, grain, setGrain, prevLabel, onFlags, medTable, more, paed }: {
  data: DashboardData; grain: Grain; setGrain: (g: Grain) => void; prevLabel: string | null;
  /** Opens Annotation › Flagged by doctors filtered to treatment (absent for viewers without the Annotation tab). */
  onFlags?: () => void;
  /** The full medicine report (Bars | Table → Table). */ medTable: ReactNode;
  /** "More on treatment": collapsibles. */ more: { id: string; title: string; node: ReactNode }[];
  /** Paediatric vs adult, last. */ paed: ReactNode;
}) {
  const vs = prevLabel?.startsWith('deltas vs ') ? prevLabel.replace('deltas vs ', '') : null;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <Glance data={data} vsLabel={vs} />
      <FlagRow kind="ttx" n={data.doctorFlags?.ttx ?? 0} onOpen={onFlags} />
      <OverTime data={data} grain={grain} setGrain={setGrain} />
      <EachMedicine data={data} />
      <ByMedicine data={data} table={medTable} />
      <div className="grid grid-cols-2 items-start gap-4 @max-[960px]:grid-cols-[minmax(0,1fr)]">
        <ChangeTypes data={data} />
        <AddedMedicines data={data} />
      </div>
      <h2 className="mt-2 text-[15px] font-semibold">More on treatment</h2>
      {more.map((x) => <MoreItem key={x.id} id={`tx-${x.id}`} title={x.title}>{x.node}</MoreItem>)}
      {paed}
    </div>
  );
}
