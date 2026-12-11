'use client';

/**
 * AI Use Dashboard, Doctors tab v5 (UI-UX SPEC-dashboard.md D3, 11 Dec 2026): one In-AI-top-5 tile per doctor with
 * 10+ scored visits, the doctor-flag row, small-multiple sparks on one shared scale, and the By doctor table
 * (header groups, under-10 rows grey with "—" rates, by-day expansion; a details list on phone). Every number drills.
 */
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { doctorLabel, type DashboardData, type DxAgg } from '@/lib/api/mismatch';
import type { DrillSpec } from '@/lib/drill';
import { cn } from '@/lib/utils';
import { Drill } from './drill-link';
import { Card, LOW_N, ScrollTable, Seg, tblCls } from './diagnosis-v2';
import { FlagRow } from './flag-row';
import { useWidth } from './trend-svg';

const fmt = (n: number) => n.toLocaleString();
const pc = (n: number, d: number) => (d ? (100 * n) / d : 0);
const f1 = (x: number) => x.toFixed(1);
const shortDay = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const MAX_TILES = 8;

type Doc = DashboardData['ai']['byDoctor'][number];
const BANDS = [
  { key: '#1', color: 'var(--chart-1)', m: 'top1', n: (g: DxAgg) => g.top1 },
  { key: '#2–3', color: 'var(--chart-3)', m: 'rank_2_3', n: (g: DxAgg) => g.top3 - g.top1 },
  { key: '#4–5', color: 'var(--chart-4)', m: 'rank_4_5', n: (g: DxAgg) => g.top5 - g.top3 },
  { key: 'Not in top 5', color: 'var(--chart-5)', m: 'not_top5', n: (g: DxAgg) => g.scored - g.top5 },
];

function BandBar({ g, h = 10, faint }: { g: DxAgg; h?: number; faint?: boolean }) {
  return (
    <div aria-hidden className={cn('flex w-full min-w-[96px] gap-px overflow-hidden rounded-[2px]', faint && 'opacity-50')} style={{ height: h }}>
      {BANDS.map((b) => { const n = b.n(g); return n > 0 ? <span key={b.key} className="block h-full" style={{ flex: n, background: b.color }} /> : null; })}
    </div>
  );
}

function BandLegend({ under }: { under?: boolean }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {BANDS.map((b) => <span key={b.key} className="inline-flex items-center gap-1.5"><i aria-hidden className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: b.color }} />{b.key}</span>)}
      {under && <span className="inline-flex items-center gap-1.5"><i aria-hidden className="inline-block h-2.5 w-4 rounded-sm bg-[var(--chart-1)] opacity-50" />under {LOW_N} scored</span>}
    </div>
  );
}

/** A rate, or a faint dash under LOW_N (with "n of d, under 10" on hover). */
function Rate({ n, d, spec, label }: { n: number; d: number; spec: DrillSpec; label: string }) {
  if (!d) return <span className="text-muted-foreground/60">—</span>;
  if (d < LOW_N) return <span className="text-muted-foreground/60" title={`${fmt(n)} of ${fmt(d)}, under ${LOW_N}`}>—</span>;
  return <Drill spec={spec} label={label}>{f1(pc(n, d))}%</Drill>;
}

// ---------- 1. At a glance ----------

function Glance({ data, docs, onFlags }: { data: DashboardData; docs: Doc[]; onFlags?: () => void }) {
  const shown = docs.filter((d) => d.scored >= LOW_N).slice(0, MAX_TILES);
  const under = docs.filter((d) => d.scored > 0 && d.scored < LOW_N);
  return (
    <section aria-labelledby="doc-glance" className="grid gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="doc-glance" className="text-[15px] font-semibold">At a glance</h2>
        <span className="text-xs text-muted-foreground">In AI top 5 · per doctor · follow-ups excluded</span>
      </div>
      {shown.length ? (
        <div className="grid grid-cols-4 gap-4 @max-[960px]:grid-cols-2 @max-[720px]:gap-3">
          {shown.map((d) => {
            const who = doctorLabel(d.name);
            return (
              <section key={d.name} aria-label={who} className="flex min-w-0 flex-col rounded-lg border border-border bg-surface p-5 @max-[720px]:p-4">
                <h3 className="truncate text-[12.5px] font-semibold text-muted-foreground">
                  <Drill spec={{ m: 'dx_scored', doctor: d.name }} label={`${who} · scored`} className="no-underline hover:underline">{who}</Drill>
                </h3>
                <div className="mt-2 text-[40px] font-semibold leading-none tracking-tight tabular-nums @max-[720px]:text-[32px]">
                  <Drill spec={{ m: 'top5', doctor: d.name }} label={`${who} · in AI top 5`} className="no-underline">{f1(pc(d.top5, d.scored))}</Drill>
                  <small className="ml-1 text-base font-medium text-muted-foreground">%</small>
                </div>
                <div className="mt-auto pt-5"><BandBar g={d} /></div>
                <div className="mt-2 text-xs text-muted-foreground tabular-nums">
                  <Drill spec={{ m: 'top5', doctor: d.name }} label={`${who} · in AI top 5`}>{fmt(d.top5)}</Drill> of <Drill spec={{ m: 'dx_scored', doctor: d.name }} label={`${who} · scored`}>{fmt(d.scored)}</Drill> · #1 <Drill spec={{ m: 'top1', doctor: d.name }} label={`${who} · AI's #1`}>{f1(pc(d.top1, d.scored))}%</Drill>
                </div>
              </section>
            );
          })}
        </div>
      ) : <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">No doctor with {LOW_N}+ scored visits in this period</p>}
      {shown.length > 0 && <BandLegend />}
      {under.length > 0 && (
        <p className="text-xs text-muted-foreground tabular-nums">
          Under {LOW_N} scored: {under.map((d, i) => <Fragment key={d.name}>{i > 0 && ', '}{doctorLabel(d.name)} (<Drill spec={{ m: 'dx_scored', doctor: d.name }} label={`${doctorLabel(d.name)} · scored`}>{d.scored}</Drill>)</Fragment>)}
        </p>
      )}
      <FlagRow kind="any" n={data.doctorFlags?.visits ?? 0} onOpen={onFlags} />
    </section>
  );
}

// ---------- 2. Over time: small multiples, one shared scale ----------

type Metric = 'top5' | 'top1';

function Spark({ days, metric, domain, who }: { days: (DxAgg & { date?: string })[]; metric: Metric; domain: [number, number]; who: string }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const H = 56, T = 6, B = 6;
  const pts = days.map((d) => ({ d, v: pc(d[metric], d.scored), low: d.scored < LOW_N }));
  const lineOk = pts.filter((p) => !p.low).length >= 2;
  const step = pts.length ? W / pts.length : 0;
  const x = (i: number) => (i + 0.5) * step;
  const clamp = (v: number) => Math.min(domain[1], Math.max(domain[0], v));
  const y = (v: number) => T + (1 - (clamp(v) - domain[0]) / (domain[1] - domain[0] || 1)) * (H - T - B);
  const on = pts.map((p, i) => ({ p, i })).filter(({ p }) => lineOk && !p.low);
  const line = on.map(({ p, i }, k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
  const area = on.length >= 2 ? `${line}L${x(on[on.length - 1].i).toFixed(1)},${H}L${x(on[0].i).toFixed(1)},${H}Z` : '';
  const grad = `g${who.replace(/\W/g, '')}${metric}`;
  return (
    <div ref={ref} className="min-w-0">
      {W > 0 && (
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${who} by day`} className="block">
          <defs><linearGradient id={grad} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--data)" stopOpacity={0.22} /><stop offset="1" stopColor="var(--data)" stopOpacity={0} /></linearGradient></defs>
          {area && <path d={area} fill={`url(#${grad})`} />}
          {line && <path d={line} fill="none" stroke="var(--data)" strokeWidth={2} strokeLinejoin="round" />}
          {pts.map((p, i) => (lineOk && !p.low
            ? <circle key={p.d.name} cx={x(i)} cy={y(p.v)} r={2.5} fill="var(--data)"><title>{`${shortDay(p.d.date ?? p.d.name)} · ${f1(p.v)}% · ${p.d.scored} scored`}</title></circle>
            : <circle key={p.d.name} cx={x(i)} cy={y(p.v)} r={3.5} fill="var(--surface)" stroke="var(--data)" strokeWidth={1.5} opacity={0.55}><title>{`${shortDay(p.d.date ?? p.d.name)} · ${f1(p.v)}% · ${p.d.scored} scored`}</title></circle>))}
        </svg>
      )}
    </div>
  );
}

function OverTime({ data, docs }: { data: DashboardData; docs: Doc[] }) {
  const [metric, setMetric] = useState<Metric>('top5');
  const shown = docs.filter((d) => d.scored >= LOW_N).slice(0, MAX_TILES);
  // Each doctor's own days with scored visits, oldest first (no blank days).
  const byDoc = useMemo(() => {
    const m = new Map<string, (DxAgg & { date?: string })[]>();
    for (const d of data.ai.byDoctorDay) if (d.scored > 0) m.set(d.doctor, [...(m.get(d.doctor) ?? []), d]);
    for (const v of m.values()) v.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    return m;
  }, [data]);
  // One y-range for every row: 10+ days of the shown doctors, 15% padding, min span 20, clamped 0-100.
  const domain = useMemo<[number, number]>(() => {
    const vs = shown.flatMap((d) => (byDoc.get(d.name) ?? []).filter((r) => r.scored >= LOW_N).map((r) => pc(r[metric], r.scored)));
    if (!vs.length) return [0, 100];
    const lo = Math.min(...vs), hi = Math.max(...vs);
    let a = lo - 0.15 * (hi - lo), b = hi + 0.15 * (hi - lo);
    if (b - a < 20) { const c = (lo + hi) / 2; a = c - 10; b = c + 10; }
    if (a < 0) { b -= a; a = 0; }
    if (b > 100) { a = Math.max(0, a - (b - 100)); b = 100; }
    return [a, b];
  }, [shown, byDoc, metric]);
  if (!shown.length) return null;
  return (
    <Card labelId="doc-tr" title={<>Over time <span className="ml-2 text-xs font-normal text-muted-foreground">same scale for every doctor · {Math.round(domain[0])}–{Math.round(domain[1])}%</span></>}
      right={<Seg label="Measure" value={metric} onChange={setMetric} options={[{ key: 'top5', label: 'In AI top 5' }, { key: 'top1', label: "AI's #1" }]} />}>
      <ul className="divide-y divide-rule">
        {shown.map((d) => {
          const who = doctorLabel(d.name);
          return (
            <li key={d.name} className="grid grid-cols-[9.5rem_minmax(0,1fr)] items-center gap-4 py-2.5 @max-[720px]:grid-cols-[minmax(0,1fr)] @max-[720px]:gap-1">
              <div className="min-w-0">
                <div className="truncate text-[13px] font-semibold">{who}</div>
                <div className="text-[22px] font-semibold leading-tight tabular-nums">
                  <Drill spec={{ m: metric, doctor: d.name }} label={`${who} · ${metric === 'top5' ? 'in AI top 5' : "AI's #1"}`} className="no-underline">{f1(pc(d[metric], d.scored))}%</Drill>
                </div>
              </div>
              <Spark days={byDoc.get(d.name) ?? []} metric={metric} domain={domain} who={who} />
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

// ---------- 3. By doctor ----------

function ByDay({ data, doctor }: { data: DashboardData; doctor: string }) {
  const days = data.ai.byDoctorDay.filter((d) => d.doctor === doctor && d.scored > 0).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const who = doctorLabel(doctor);
  if (!days.length) return <p className="py-3 text-sm text-muted-foreground">No scored visits</p>;
  return (
    <ScrollTable>
      <table className={tblCls}>
        <thead><tr><th>Date</th><th>Scored</th><th>Top 1</th><th>Top 3</th><th>Top 5</th></tr></thead>
        <tbody>
          {days.map((d) => {
            const at = { doctor, day: d.date };
            const lbl = `${who} · ${d.date}`;
            return (
              <tr key={d.date} className={cn(d.scored < LOW_N && 'text-muted-foreground')}>
                <td>{shortDay(String(d.date))}</td>
                <td><Drill spec={{ m: 'dx_scored', ...at }} label={`${lbl} · scored`}>{fmt(d.scored)}</Drill></td>
                {(['top1', 'top3', 'top5'] as const).map((k) => <td key={k}><Drill spec={{ m: k, ...at }} label={`${lbl} · ${k.replace('top', 'top ')}`}>{f1(pc(d[k], d.scored))}%</Drill></td>)}
              </tr>
            );
          })}
        </tbody>
      </table>
    </ScrollTable>
  );
}

function ByDoctor({ data, docs }: { data: DashboardData; docs: Doc[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const mis = new Map((data.doctors ?? []).map((d) => [d.doctor, d]));
  const flags = new Map((data.doctorFlags?.byDoctor ?? []).map((d) => [d.doctor, d.visits]));
  const tenPlus = docs.filter((d) => d.scored >= LOW_N).length;
  const anyUnder = docs.some((d) => d.scored < LOW_N);
  const cnt = (n: number | undefined, spec: DrillSpec, label: string) => (n ? <Drill spec={spec} label={label}>{fmt(n)}</Drill> : <span className="text-muted-foreground/60">{n === 0 ? 0 : '—'}</span>);
  const cells = (d: Doc) => {
    const who = doctorLabel(d.name);
    const at = { doctor: d.name };
    const x = mis.get(d.name);
    const r = (m: string, n: number, base: number, label: string) => <Rate n={n} d={base} spec={{ m, ...at }} label={`${who} · ${label}`} />;
    return {
      who, x,
      scored: cnt(d.scored, { m: 'dx_scored', ...at }, `${who} · scored`),
      top1: r('top1', d.top1, d.scored, "AI's #1"), top3: r('top3', d.top3, d.scored, 'top 3'), top5: r('top5', d.top5, d.scored, 'top 5'),
      ttx: cnt(d.ttxGenerated, { m: 'ttx_generated', ...at }, `${who} · visits with AI medicines`),
      kept: r('ttx_unchanged', d.casesUnchanged, d.ttxGenerated, 'AI medicine kept'),
      changed: r('ttx_changed', d.casesChanged, d.ttxGenerated, 'AI medicine changed'),
      notUsed: r('ttx_not_used', d.casesNotPicked ?? 0, d.ttxGenerated, 'AI medicine not used'),
      added: r('ttx_added', d.casesAdded ?? 0, d.ttxGenerated, 'added a medicine'),
      mismatch: x ? cnt(x.mismatches, { m: 'mismatch', k: 'any', ...at }, `${who} · visits with a mismatch`) : '—',
      reviewed: x ? cnt(x.annotated, { m: 'annotated', ...at }, `${who} · reviewed`) : '—',
      flagged: cnt(flags.get(d.name), { m: 'doctor_flag', k: 'any', ...at }, `${who} · flagged the AI`),
    };
  };
  const right = <span className="text-xs text-muted-foreground tabular-nums">{fmt(docs.length)} doctors · {fmt(tenPlus)} with {LOW_N}+ scored visits</span>;
  const table = (
    <ScrollTable>
      <table className={cn(tblCls, '[&_thead_tr:first-child_th]:border-b-0 [&_thead_tr:first-child_th]:pb-0 [&_thead_tr:first-child_th]:text-[11px] [&_thead_tr:first-child_th]:font-medium')}>
        <thead>
          <tr>
            <th />
            <th colSpan={6} className="!text-left">Diagnosis · follow-ups excluded</th>
            <th colSpan={5} className="!text-left">Treatment · follow-ups excluded</th>
            <th colSpan={3} className="!text-left">Queue · all visits</th>
          </tr>
          <tr>
            <th>Doctor</th><th>Scored</th><th className="!text-left">Where the AI ranked the Dx</th><th>AI&apos;s #1</th><th>Top 3</th><th>Top 5</th>
            <th>Visits with AI medicines</th><th>AI medicine kept</th><th>Changed</th><th>Not used</th><th>Added a medicine</th>
            <th>Visits with a mismatch (Dx or Tx)</th><th>Reviewed</th><th>Flagged</th>
          </tr>
        </thead>
        <tbody>
          {docs.map((d) => {
            const c = cells(d);
            const low = d.scored < LOW_N;
            return (
              <Fragment key={d.name}>
                <tr className={cn(low && 'text-muted-foreground')}>
                  <td>
                    <button type="button" aria-expanded={open === d.name} onClick={() => setOpen(open === d.name ? null : d.name)}
                      className="inline-flex min-h-[28px] items-center gap-1 text-left font-semibold" aria-label={`${c.who}: by day`}>
                      <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none', open === d.name && 'rotate-180')} />{c.who}
                    </button>
                  </td>
                  <td>{c.scored}</td>
                  <td className="!text-left"><div className="w-[110px]"><BandBar g={d} faint={low} /></div></td>
                  <td>{c.top1}</td><td>{c.top3}</td><td>{c.top5}</td>
                  <td>{c.ttx}</td><td>{c.kept}</td><td>{c.changed}</td><td>{c.notUsed}</td><td>{c.added}</td>
                  <td>{c.mismatch}</td><td>{c.reviewed}</td><td>{c.flagged}</td>
                </tr>
                {open === d.name && <tr><td colSpan={14} className="!static bg-raised !px-3 !py-2"><ByDay data={data} doctor={d.name} /></td></tr>}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </ScrollTable>
  );
  const list = (
    <div className="divide-y divide-rule">
      {docs.map((d) => {
        const c = cells(d);
        const low = d.scored < LOW_N;
        return (
          <details key={d.name} className={cn('group py-3', low && 'text-muted-foreground')}>
            <summary className="flex min-h-11 cursor-pointer list-none flex-col gap-1.5 [&::-webkit-details-marker]:hidden">
              <span className="flex items-baseline justify-between gap-3 font-semibold">
                <span className="inline-flex items-center gap-1"><ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />{c.who}</span>
                <span className="text-[12.5px] font-medium text-muted-foreground tabular-nums">{c.scored} scored</span>
              </span>
              <BandBar g={d} faint={low} />
              <span className="flex flex-wrap gap-x-3.5 gap-y-1 text-[12.5px] text-muted-foreground tabular-nums">
                {([["AI's #1", c.top1], ['Top 5', c.top5], ['Kept', c.kept], ['Mismatch', c.mismatch], ['Flagged', c.flagged]] as [string, ReactNode][]).map(([l, v]) => <span key={l}>{l} <b className="font-semibold text-foreground">{v}</b></span>)}
              </span>
            </summary>
            <div className="mt-2"><ByDay data={data} doctor={d.name} /></div>
          </details>
        );
      })}
    </div>
  );
  return (
    <Card labelId="doc-table" title="By doctor" right={right}>
      <div className="mb-3"><BandLegend under={anyUnder} /></div>
      {!docs.length ? <p className="py-6 text-center text-sm text-muted-foreground">No visits in this period</p> : <PhoneOrTable table={table} list={list} />}
    </Card>
  );
}

/** A5 phone: the details list by default; "All columns" shows the table. */
function PhoneOrTable({ table, list }: { table: ReactNode; list: ReactNode }) {
  const [all, setAll] = useState(false);
  return (
    <>
      <div className="@max-[720px]:hidden">{table}</div>
      <div className="hidden @max-[720px]:block">
        <label className="mb-2 flex min-h-[32px] items-center justify-end gap-2 text-xs font-medium text-muted-foreground">
          All columns
          <button type="button" role="switch" aria-checked={all} onClick={() => setAll(!all)}
            className={cn('relative h-5 w-9 shrink-0 rounded-full transition-colors motion-reduce:transition-none', all ? 'bg-foreground' : 'bg-control')}>
            <span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-surface transition-transform motion-reduce:transition-none', all ? 'translate-x-[18px]' : 'translate-x-0.5')} />
          </button>
        </label>
        {all ? table : list}
      </div>
    </>
  );
}

// ---------- the tab ----------

export function DoctorsTabV5({ data, onFlags }: { data: DashboardData; /** Annotation › Flagged by doctors (all kinds). */ onFlags?: () => void }) {
  const docs = useMemo(() => [...data.ai.byDoctor].sort((a, b) => b.scored - a.scored || b.visits - a.visits || a.name.localeCompare(b.name)), [data]);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <Glance data={data} docs={docs} onFlags={onFlags} />
      <OverTime data={data} docs={docs} />
      <ByDoctor data={data} docs={docs} />
    </div>
  );
}
