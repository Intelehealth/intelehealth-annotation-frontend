'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Flag, Info, Search, SlidersHorizontal, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Empty } from '@/components/dashboard/kpi';
import { friendlyError } from '@/components/mismatch/shared';
import {
  DDX_VERDICTS, DISCUSSED_MAX, doctorLabel, mismatchAPI, TTX_VERDICTS, viewString,
  type ArchivePage, type Facets, type QueueItem, type QueuePage, type QueueQuery, type QueueTab,
} from '@/lib/api/mismatch';
import { monthLabel, queueFromUrl, queueUrl, windowLabel } from '@/lib/queue-url';
import { drillOf } from '@/lib/drill';
import { choiceOf, dateMemoryKey, datesOf, defaultDates } from '@/lib/date-memory';
import { useAuth } from '@/contexts/AuthContext';
import { ageLabel, dash, displayName } from '@/lib/format-display';
import { Ladder, Pill } from './visit-layout';
import { cn } from '@/lib/utils';
import { fmtDate, fmtDay, HighlightChip, StatusBadge, TypeBadge } from './shared';

type Opt = { value: string; label: string };

const MISMATCH: Opt[] = [
  { value: '', label: 'All' },
  { value: 'ddx', label: 'Diagnosis' },
  { value: 'ttx', label: 'Treatment' },
  { value: 'both', label: 'Both' },
  { value: 'none', label: 'No mismatch' },
];
const DDX: Opt[] = [
  { value: '', label: 'Any diagnosis outcome' },
  { value: 'not_in_top5', label: 'Doctor picked none of AI top 5' },
  { value: 'picked_top1', label: 'Doctor picked AI #1' },
  { value: 'picked_2_5', label: 'Doctor picked AI #2–#5' },
  { value: 'by_name', label: 'Picked by typing the AI name' },
  { value: 'doctor_added', label: 'Doctor added own diagnosis' },
  { value: 'equivalent_not_picked', label: 'Equivalent suggested, not picked' },
  { value: 'no_ai', label: 'No AI diagnosis' },
];
const TTX: Opt[] = [
  { value: '', label: 'Any treatment outcome' },
  { value: 'any_change', label: 'Any change to AI plan' },
  { value: 'dose_changed', label: 'Dose / frequency changed' },
  { value: 'not_used', label: 'AI medicine not used' },
  { value: 'added', label: 'Doctor added a medicine' },
  { value: 'exact_only', label: 'AI plan accepted exactly' },
  { value: 'no_ai', label: 'No AI treatment' },
];
const AGES: Opt[] = [
  { value: '', label: 'Any age' }, { value: 'lt5', label: 'Under 5' }, { value: '5to17', label: '5–17' },
  { value: '18to59', label: '18–59' }, { value: '60plus', label: '60+' },
];
const GENDERS: Opt[] = [{ value: '', label: 'Any gender' }, { value: 'F', label: 'Female' }, { value: 'M', label: 'Male' }];
const STATUS: Opt[] = [{ value: '', label: 'Any status' }, { value: 'pending', label: 'Not opened' }, { value: 'in_progress', label: 'Opened by someone' }];
const VERDICTS: Opt[] = [
  { value: '', label: 'Any verdict' },
  ...DDX_VERDICTS.map((v) => ({ value: v.value, label: v.label })),
  ...TTX_VERDICTS.filter((t) => !DDX_VERDICTS.some((d) => d.value === t.value)).map((v) => ({ value: v.value, label: v.label })),
];
const DISCUSSED: Opt[] = [{ value: '', label: 'Any' }, { value: '1', label: 'Yes' }, { value: '0', label: 'No' }];
// #52 newest first by default: the visit closest to now on top.
const SORTS: Opt[] = [{ value: 'newest', label: 'Newest first' }, { value: 'missed', label: 'AI missed first' }, { value: 'oldest', label: 'Oldest first' }];
const SORT_LABEL: Record<string, string> = { missed: 'AI missed first, then newest', newest: 'Newest first', oldest: 'Oldest first' };
const POPS: { value: '' | 'paediatric' | 'general'; label: string; key: 'all' | 'paediatric' | 'general' }[] = [
  { value: '', label: 'All', key: 'all' }, { value: 'paediatric', label: 'Paediatric', key: 'paediatric' }, { value: 'general', label: 'General', key: 'general' },
];

const istDay = (offset = 0) => new Date(Date.now() + 5.5 * 3600_000 - offset * 86400_000).toISOString().slice(0, 10);
/** Monday of the current IST week. */
const istMonday = () => { const d = new Date(Date.now() + 5.5 * 3600_000); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
const shortDay = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
type DatePreset = { key: string; label: string; from: string; to?: string; title?: string };
/** #54 Date chips: Today, Last working day (latest day before today with visits, from the server), This week, 7 / 30 days, This month. */
const datePresets = (lastWorkingDay?: string | null): DatePreset[] => [
  { key: 'today', label: 'Today', from: istDay(0) },
  ...(lastWorkingDay ? [{ key: 'lastday', label: 'Last working day', from: lastWorkingDay, to: lastWorkingDay, title: shortDay(lastWorkingDay) }] : []),
  { key: 'week', label: 'This week', from: istMonday() },
  { key: '7', label: 'Last 7 days', from: istDay(6) },
  { key: '30', label: 'Last 30 days', from: istDay(29) },
  { key: 'month', label: 'This month', from: `${istDay(0).slice(0, 8)}01` },
];
// #54 Default dates: Today for everyone; the last choice is remembered per login and tab (src/lib/date-memory.ts).
/** The chip that is on: the dates match it exactly (Today wins over This week / This month on the same day). */
const matchPreset = (presets: DatePreset[], q: QueueQuery) =>
  presets.find((p) => q.from === p.from && (q.to ?? undefined) === (p.to ?? undefined) && !q.range)?.key;
export const RED_FLAG_LABEL = 'Flagged by clinical team';
export const FOLLOW_UPS_LABEL = 'Follow-ups';
export const NO_RESPONSE_LABEL = 'No doctor response';

const field = 'h-9 w-full rounded-md border bg-background px-2 text-sm';
const DEFAULT: QueueQuery = { sort: 'newest', page: 1, limit: 25 };
// Keys that count as user filters (shown as chips, cleared by "Clear all").
const FILTER_KEYS: (keyof QueueQuery)[] = ['mismatch', 'ddx', 'ttx', 'flag', 'model', 'doctor', 'status', 'from', 'to', 'range', 'specialty', 'gender', 'age', 'dx', 'med', 'reviewer', 'verdict', 'followUp', 'discussed', 'images', 'fu', 'nr', 'q'];
const reasonLabel = (r: string) => r.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

export function MismatchQueue({ workspaceId, tab, refreshKey, onCounts, canAnnotate = false }: {
  workspaceId: string; tab: QueueTab; refreshKey: number; onCounts: (c: QueuePage['counts']) => void;
  /** Annotators, workspace admins and the owner may bulk-mark annotated visits as discussed. */
  canAnnotate?: boolean;
}) {
  const storeKey = `mismatch-filters-${workspaceId}`;
  const { user } = useAuth();
  const datesKey = dateMemoryKey(user?._id);
  const router = useRouter();
  const [q, setQ] = useState<QueueQuery>(DEFAULT);
  const [ready, setReady] = useState(false);
  const [more, setMore] = useState(false);
  const [search, setSearch] = useState(q.q ?? '');
  const [dx, setDx] = useState(q.dx ?? '');
  const [med, setMed] = useState(q.med ?? '');
  const [facets, setFacets] = useState<Facets | null>(null);
  const [data, setData] = useState<QueuePage | null>(null);
  const lastWorkingDay = data?.window?.lastWorkingDay ?? null;
  const [error, setError] = useState<string | null>(null);
  // Annotated tab: rows ticked for "Discussed with clinical team" (current page only).
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkMsg, setBulkMsg] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const selectable = tab === 'done' && canAnnotate;

  useEffect(() => { mismatchAPI.facets(workspaceId).then(setFacets).catch(() => undefined); }, [workspaceId, refreshKey]);
  // Filters survive navigating to a visit and back (per browser tab).
  useEffect(() => {
    try {
      // #20/#21: filters live in the URL so a view can be shared and linked; URL > this tab's saved filters > default.
      const fromUrl = queueFromUrl(window.location.search);
      const saved = fromUrl ?? (JSON.parse(sessionStorage.getItem(storeKey) ?? '{}') as QueueQuery);
      // #54 Dates: the URL's > this login's last choice in this tab (any workspace) > Today.
      const urlDates = !!(fromUrl && (fromUrl.from || fromUrl.to || fromUrl.range || fromUrl.dm));
      const rest: QueueQuery = { ...saved };
      delete rest.from; delete rest.to; delete rest.range;
      const dates = urlDates ? { from: saved.from, to: saved.to, range: saved.range } : datesOf(JSON.parse(sessionStorage.getItem(datesKey) ?? 'null')) ?? defaultDates();
      setQ({ ...DEFAULT, ...rest, ...dates, page: 1 });
      setSearch(saved.q ?? ''); setDx(saved.dx ?? ''); setMed(saved.med ?? '');
    } catch { /* storage unavailable */ }
    setReady(true);
  }, [storeKey, datesKey]);
  useEffect(() => { setQ((p) => ({ ...p, page: 1 })); }, [tab]);
  useEffect(() => {
    if (!ready) return;
    // A drill is never saved: it opens only from its dashboard link.
    try {
      const { page: _p, ...keep } = q;
      if (!drillOf(keep as Record<string, unknown>)) {
        sessionStorage.setItem(storeKey, JSON.stringify(keep));
        // #54 the date choice is shared by every workspace in this tab, for this login.
        if (!keep.q) {
          const chip = matchPreset(datePresets(lastWorkingDay), q);
          sessionStorage.setItem(datesKey, JSON.stringify(choiceOf({ from: q.from, to: q.to, range: q.range }, chip)));
        }
      }
    } catch { /* storage unavailable */ }
    const next = queueUrl(window.location.search, q, tab);
    if (next !== window.location.search) router.replace(`${window.location.pathname}${next}`, { scroll: false });
  }, [q, tab, storeKey, datesKey, lastWorkingDay, ready, router]);
  // #21 month picker (loaded once per workspace).
  const [archive, setArchive] = useState<ArchivePage | null>(null);
  const [monthsOpen, setMonthsOpen] = useState(false);
  useEffect(() => { mismatchAPI.archive(workspaceId, { fu: q.fu, nr: q.nr }).then(setArchive).catch(() => undefined); }, [workspaceId, refreshKey, q.fu, q.nr]);

  useEffect(() => {
    if (!ready) return;
    let live = true;
    mismatchAPI.queue(workspaceId, { ...q, tab })
      .then((d) => {
        if (!live) return;
        setData(d); setError(null); onCounts(d.counts);
        // Keep only ticks that are still on this page.
        setSelected((s) => new Set(d.items.filter((i) => s.has(i.uuid)).map((i) => i.uuid)));
      })
      .catch((e) => live && setError(friendlyError(e, 'Could not load the queue')));
    return () => { live = false; };
  }, [workspaceId, q, tab, refreshKey, onCounts, ready, reload]);

  const toggle = (uuid: string) => { setBulkMsg(null); setSelected((s) => { const n = new Set(s); if (n.has(uuid)) n.delete(uuid); else n.add(uuid); return n; }); };
  const pageIds = data?.items.map((i) => i.uuid) ?? [];
  const allTicked = pageIds.length > 0 && pageIds.every((u) => selected.has(u));
  const toggleAll = () => { setBulkMsg(null); setSelected(allTicked ? new Set() : new Set(pageIds)); };
  const markDiscussed = async (discussed: boolean) => {
    const uuids = [...selected].slice(0, DISCUSSED_MAX);
    if (!uuids.length) return;
    setBulkBusy(true);
    try {
      const r = await mismatchAPI.markDiscussed(workspaceId, uuids, discussed);
      setBulkMsg(`${discussed ? 'Marked discussed' : 'Cleared'}: ${r.updated}${r.skipped ? ` · unchanged: ${r.skipped}` : ''}`);
      setSelected(new Set());
      setReload((n) => n + 1);
    } catch (e) {
      setBulkMsg(friendlyError(e, 'Could not save'));
    } finally {
      setBulkBusy(false);
    }
  };

  // Carried on visit links so "Save & next" stays in this exact view (ticket V3).
  const view = useMemo(() => viewString({ ...q, tab }), [q, tab]);
  // Q1: the population toggle; like every filter it is kept in the URL.
  const setPopulation = (p: '' | 'paediatric' | 'general') => set({ population: p || undefined });
  const set = (patch: Partial<QueueQuery>) => setQ((p) => ({ ...p, ...patch, page: patch.page ?? 1 }));
  const clearAll = () => { setSearch(''); setDx(''); setMed(''); setQ({ ...DEFAULT, ...defaultDates(), sort: q.sort }); };
  const drill = drillOf(q as Record<string, unknown>);
  const pages = data ? Math.max(1, Math.ceil(data.total / (q.limit ?? 25))) : 1;

  const label = (opts: Opt[], v?: string) => opts.find((o) => o.value === v)?.label ?? v;
  const chips = useMemo(() => {
    const out: { key: keyof QueueQuery; text: string }[] = [];
    for (const k of FILTER_KEYS) {
      const v = q[k];
      if (v === undefined || v === '') continue;
      const text =
        k === 'mismatch' ? `Mismatch: ${label(MISMATCH, String(v))}`
        : k === 'ddx' ? label(DDX, String(v))
        : k === 'ttx' ? label(TTX, String(v))
        : k === 'status' ? label(STATUS, String(v))
        : k === 'from' ? `From ${v}`
        : k === 'to' ? `To ${v}`
        : k === 'gender' ? label(GENDERS, String(v))
        : k === 'age' ? `Age ${label(AGES, String(v))}`
        : k === 'dx' ? `Diagnosis: “${v}”`
        : k === 'med' ? `Medicine: “${v}”`
        : k === 'reviewer' ? `Annotated by: ${facets?.reviewers.find((r) => r._id === v)?.name ?? '…'}`
        : k === 'verdict' ? `Verdict: ${label(VERDICTS, String(v))}`
        : k === 'followUp' ? RED_FLAG_LABEL
        : k === 'fu' ? FOLLOW_UPS_LABEL
        : k === 'nr' ? NO_RESPONSE_LABEL
        : k === 'range' ? 'All dates'
        : k === 'discussed' ? `Discussed with clinical team: ${label(DISCUSSED, String(v))}`
        : k === 'images' ? 'Has images'
        : k === 'flag' ? (v === 'any' ? 'Doctor rejected AI' : `Doctor rejected AI: ${reasonLabel(String(v))}`)
        : k === 'model' ? `AI model: ${v}`
        : k === 'doctor' ? `Doctor: ${doctorLabel(String(v))}`
        : k === 'q' ? `Search: “${v}”`
        : String(v);
      out.push({ key: k, text: text ?? String(v) });
    }
    return out;
  }, [q, facets]);
  const presets = datePresets(lastWorkingDay);
  const datePreset = matchPreset(presets, q);
  const allOn = !q.from && !q.to && q.range === 'all';
  const monthOn = archive?.months.find((m) => q.from === m.from && q.to === m.to);
  const years = useMemo(() => {
    const by = new Map<number, ArchivePage['months']>();
    for (const m of archive?.months ?? []) by.set(m.year, [...(by.get(m.year) ?? []), m]);
    return [...by.entries()];
  }, [archive]);
  const flagOn = q.followUp === '1';

  return (
    <div className="space-y-4">
      {/* #20/#29 a drill from an AI Dashboard number: exactly its visits, no other filter. */}
      {drill ? (
        <div role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-950">
          <span className="font-semibold">{drill.dl ?? 'AI Dashboard'}</span>
          {data?.drill && (
            <span className="tabular-nums">
              · {data.drill.visits.toLocaleString()} visit{data.drill.visits === 1 ? '' : 's'}
              {drill.du && data.drill.units !== data.drill.visits ? ` · ${data.drill.units.toLocaleString()} ${drill.du}` : ''}
            </span>
          )}
          <button className="ml-auto inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-white px-2 py-1 text-xs hover:bg-indigo-100" onClick={clearAll}>
            <X className="h-3.5 w-3.5" />Clear
          </button>
        </div>
      ) : (<>
      {/* Q1: All / Paediatric (≤ 17 y) / General, with counts; kept in the URL and in the ?view= that V3 follows. */}
      <div className="max-w-full overflow-x-auto">
        <div className="inline-flex gap-0.5 rounded-lg bg-active p-0.5" role="group" aria-label="Patients">
          {POPS.map((o) => (
            <button key={o.key} type="button" aria-pressed={(q.population ?? '') === o.value} onClick={() => setPopulation(o.value)}
              className={cn('h-7 whitespace-nowrap rounded-md px-2.5 text-[13px]', (q.population ?? '') === o.value ? 'bg-surface font-medium text-foreground outline outline-1 outline-border' : 'text-muted-foreground hover:text-foreground')}>
              {o.label}{data?.populationCounts && <span className="ml-1 tabular-nums text-faint">{data.populationCounts[o.key].toLocaleString()}</span>}
            </button>
          ))}
        </div>
        <span className="ml-2 inline-flex cursor-help align-middle text-muted-foreground" title="Paediatric = age 17 or under; General = 18 and over" aria-label="Paediatric = age 17 or under; General = 18 and over"><Info className="h-3.5 w-3.5" /></span>
      </div>
      <div className="rounded-lg border bg-card">
        <div className="flex flex-wrap items-center gap-2 px-4 py-3">
          <div className="inline-flex rounded-lg border bg-muted/40 p-0.5" role="group" aria-label="Mismatch type">
            {MISMATCH.filter((m) => tab === 'all' || m.value !== 'none').map((m) => (
              <button key={m.value} onClick={() => set({ mismatch: m.value || undefined })}
                className={cn('rounded-md px-3 py-1.5 text-sm font-medium', (q.mismatch ?? '') === m.value ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
                {m.label}
              </button>
            ))}
          </div>
          <div className="relative inline-flex flex-wrap gap-1" role="group" aria-label="Dates">
            {presets.map((p) => (
              <button key={p.key} aria-pressed={datePreset === p.key} title={p.title}
                onClick={() => set(datePreset === p.key ? { ...defaultDates(), to: undefined, range: undefined } : { from: p.from, to: p.to, range: undefined })}
                className={cn('rounded-full border px-3 py-1 text-xs font-medium', datePreset === p.key ? 'border-indigo-600 bg-indigo-600 text-white' : 'hover:bg-accent')}>
                {p.label}{p.title ? <span className="ml-1 opacity-75">· {p.title}</span> : null}
              </button>
            ))}
            <button onClick={() => setMonthsOpen((o) => !o)} aria-expanded={monthsOpen} aria-pressed={!!monthOn}
              className={cn('inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium', monthOn ? 'border-indigo-600 bg-indigo-600 text-white' : 'hover:bg-accent')}>
              <CalendarDays className="h-3.5 w-3.5" />{monthOn ? monthLabel(monthOn.month) : 'Months'}<ChevronDown className="h-3 w-3" />
            </button>
            <button onClick={() => set({ from: undefined, to: undefined, range: allOn ? undefined : 'all' })} aria-pressed={allOn}
              className={cn('rounded-full border px-3 py-1 text-xs font-medium', allOn ? 'border-indigo-600 bg-indigo-600 text-white' : 'hover:bg-accent')}>
              All dates
            </button>
            {monthsOpen && archive && (
              <div role="dialog" aria-label="Months" className="absolute left-0 top-full z-30 mt-2 max-h-[420px] w-[460px] max-w-[90vw] overflow-auto rounded-lg border bg-card p-2 shadow-lg">
                {years.map(([year, months]) => (
                  <div key={year} className="mb-1">
                    <div className="px-2 pb-1 pt-2 text-xs font-semibold text-muted-foreground">{year}</div>
                    <table className="w-full text-xs">
                      <thead className="text-muted-foreground">
                        <tr>
                          <th className="px-2 py-1 text-left font-medium">Month</th><th className="px-2 py-1 text-right font-medium">Visits</th>
                          <th className="px-2 py-1 text-right font-medium">To annotate</th><th className="px-2 py-1 text-right font-medium">Annotated</th>
                          <th className="px-2 py-1 text-right font-medium" title={RED_FLAG_LABEL}><Flag className="ml-auto h-3 w-3 text-rose-600" aria-label={RED_FLAG_LABEL} /></th>
                        </tr>
                      </thead>
                      <tbody>
                        {months.map((m) => (
                          <tr key={m.month} onClick={() => { set({ from: m.from, to: m.to, range: undefined }); setMonthsOpen(false); }}
                            className={cn('cursor-pointer hover:bg-accent', monthOn?.month === m.month && 'bg-accent font-medium')}>
                            <td className="px-2 py-1.5">{monthLabel(m.month)}{m.archived ? <span className="ml-1.5 rounded bg-muted px-1 text-[10px] text-muted-foreground">Archive</span> : null}</td>
                            <td className="px-2 py-1.5 text-right tabular-nums">{m.total.toLocaleString()}</td>
                            <td className="px-2 py-1.5 text-right tabular-nums">{m.toAnnotate.toLocaleString()}</td>
                            <td className="px-2 py-1.5 text-right tabular-nums">{m.annotated.toLocaleString()}</td>
                            <td className="px-2 py-1.5 text-right tabular-nums">{m.redFlag ? m.redFlag.toLocaleString() : ''}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            )}
          </div>
          {/* #23: whoever saved a review on the visit (draft or final), on every tab. */}
          <select aria-label="Annotated by" value={q.reviewer ?? ''} onChange={(e) => set({ reviewer: e.target.value || undefined })}
            className={cn('h-7 rounded-full border px-2 text-xs font-medium', q.reviewer ? 'border-indigo-600 bg-indigo-600 text-white' : 'bg-transparent')}>
            <option value="">Annotated by: anyone</option>
            {(facets?.reviewers ?? []).map((r) => <option key={r._id} value={r._id}>Annotated by: {r.name}</option>)}
          </select>
          <button onClick={() => set({ followUp: flagOn ? undefined : '1' })} aria-pressed={flagOn}
            className={cn('inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium', flagOn ? 'border-rose-600 bg-rose-600 text-white' : 'border-rose-300 text-rose-700 hover:bg-rose-50')}>
            <Flag className="h-3.5 w-3.5" />{RED_FLAG_LABEL}
            {data?.redFlagCount !== undefined && <span className={cn('rounded-full px-1.5 tabular-nums', flagOn ? 'bg-white/20' : 'bg-rose-100')}>{data.redFlagCount.toLocaleString()}</span>}
          </button>
          {/* Hidden by default: follow-up visits, and visits the doctor has not written or clicked a diagnosis for yet. */}
          {([['fu', FOLLOW_UPS_LABEL, data?.followUpCount], ['nr', NO_RESPONSE_LABEL, data?.noResponseCount]] as const).map(([k, l, n]) => {
            const on = q[k] === '1';
            return (
              <button key={k} onClick={() => set({ [k]: on ? undefined : '1' })} aria-pressed={on}
                className={cn('inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium', on ? 'border-slate-700 bg-slate-700 text-white' : 'border-slate-300 text-slate-700 hover:bg-slate-50')}>
                {l}
                {n !== undefined && <span className={cn('rounded-full px-1.5 tabular-nums', on ? 'bg-white/20' : 'bg-slate-100')}>{n.toLocaleString()}</span>}
              </button>
            );
          })}
          <form className="relative ml-auto min-w-[220px] flex-1 sm:max-w-xs" onSubmit={(e) => { e.preventDefault(); set({ q: search.trim() || undefined }); }}>
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="h-9 pl-8" placeholder="Visit ID, UUID, patient / doctor / health worker ID, or any text" value={search} onChange={(e) => setSearch(e.target.value)} />
          </form>
          <Button variant={more ? 'secondary' : 'outline'} size="sm" className="h-9" onClick={() => setMore((m) => !m)}>
            <SlidersHorizontal className="mr-1.5 h-4 w-4" /> Filters{chips.length ? ` (${chips.length})` : ''}
          </Button>
        </div>

        {more && (
          <div className="grid gap-3 border-t px-4 py-4 sm:grid-cols-2 lg:grid-cols-4">
            <Labeled label="Diagnosis outcome"><Select opts={DDX} value={q.ddx} onChange={(v) => set({ ddx: v })} /></Labeled>
            <Labeled label="Treatment outcome"><Select opts={TTX} value={q.ttx} onChange={(v) => set({ ttx: v })} /></Labeled>
            <Labeled label="From"><input type="date" className={field} value={q.from ?? ''} onChange={(e) => set({ from: e.target.value || undefined })} /></Labeled>
            <Labeled label="To"><input type="date" className={field} value={q.to ?? ''} onChange={(e) => set({ to: e.target.value || undefined })} /></Labeled>
            <Labeled label="Diagnosis name (doctor or AI)">
              <form onSubmit={(e) => { e.preventDefault(); set({ dx: dx.trim() || undefined }); }}>
                <Input className="h-9" placeholder="e.g. gastritis — press Enter" value={dx} onChange={(e) => setDx(e.target.value)} onBlur={() => set({ dx: dx.trim() || undefined })} />
              </form>
            </Labeled>
            <Labeled label="Medicine name (doctor or AI)">
              <form onSubmit={(e) => { e.preventDefault(); set({ med: med.trim() || undefined }); }}>
                <Input className="h-9" placeholder="e.g. cetirizine — press Enter" value={med} onChange={(e) => setMed(e.target.value)} onBlur={() => set({ med: med.trim() || undefined })} />
              </form>
            </Labeled>
            <Labeled label="Doctor rejected the AI">
              <Select opts={[{ value: '', label: 'Any' }, { value: 'any', label: 'Any stated reason' }, ...(facets?.rejectReasons ?? []).map((r) => ({ value: r, label: reasonLabel(r) }))]} value={q.flag} onChange={(v) => set({ flag: v })} />
            </Labeled>
            {(facets?.models.length ?? 0) > 0 && (
              <Labeled label="AI model">
                <Select opts={[{ value: '', label: 'Any model' }, ...(facets?.models ?? []).map((m) => ({ value: m, label: m }))]} value={q.model} onChange={(v) => set({ model: v })} />
              </Labeled>
            )}
            {(facets?.doctors.length ?? 0) > 0 && (
              <Labeled label="Consulting doctor">
                <Select opts={[{ value: '', label: 'Any doctor' }, ...(facets?.doctors ?? []).map((d) => ({ value: d, label: doctorLabel(d) }))]} value={q.doctor} onChange={(v) => set({ doctor: v })} />
              </Labeled>
            )}
            <Labeled label="Specialty">
              <Select opts={[{ value: '', label: 'Any specialty' }, ...(facets?.specialties ?? []).map((s) => ({ value: s, label: displayName(s) }))]} value={q.specialty} onChange={(v) => set({ specialty: v })} />
            </Labeled>
            <div className="grid grid-cols-2 gap-2">
              <Labeled label="Gender"><Select opts={GENDERS} value={q.gender} onChange={(v) => set({ gender: v })} /></Labeled>
              <Labeled label="Age"><Select opts={AGES} value={q.age} onChange={(v) => set({ age: v })} /></Labeled>
            </div>
            {tab === 'todo' && <Labeled label="Review status"><Select opts={STATUS} value={q.status} onChange={(v) => set({ status: v })} /></Labeled>}
            {tab !== 'todo' && <Labeled label="Reviewer verdict"><Select opts={VERDICTS} value={q.verdict} onChange={(v) => set({ verdict: v })} /></Labeled>}
            {tab !== 'todo' && <Labeled label="Discussed with clinical team"><Select opts={DISCUSSED} value={q.discussed} onChange={(v) => set({ discussed: v })} /></Labeled>}
            <Labeled label="Sort"><Select opts={SORTS} value={q.sort} onChange={(v) => set({ sort: v || 'newest' })} /></Labeled>
            <div className="flex items-end gap-4 pb-2 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={q.followUp === '1'} onChange={(e) => set({ followUp: e.target.checked ? '1' : undefined })} /> {RED_FLAG_LABEL}</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={q.images === '1'} onChange={(e) => set({ images: e.target.checked ? '1' : undefined })} /> Has images</label>
            </div>
          </div>
        )}

        {chips.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-t px-4 py-2.5">
            {chips.map((c) => (
              <span key={c.key} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-800">
                {c.text}
                <button aria-label={`Remove ${c.text}`} className="rounded-full hover:bg-indigo-100"
                  onClick={() => { if (c.key === 'q') setSearch(''); if (c.key === 'dx') setDx(''); if (c.key === 'med') setMed(''); set({ [c.key]: undefined }); }}>
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ))}
            <button className="ml-1 text-xs text-muted-foreground underline-offset-2 hover:underline" onClick={clearAll}>Clear all</button>
          </div>
        )}
      </div>
      </>)}

      <div className="rounded-lg border bg-card">
        <div className="flex items-center justify-between border-b px-4 py-2.5 text-xs text-muted-foreground">
          <span className="tabular-nums">{data ? `${data.total.toLocaleString()} visit${data.total === 1 ? '' : 's'}` : 'Loading…'}{data?.window && !drill && <span className="ml-1.5">· {windowLabel(data.window, !!q.q)}</span>}</span>
          <span>{SORT_LABEL[q.sort ?? 'newest'] ?? 'Newest first'}</span>
        </div>
        {error && <p className="px-4 py-3 text-sm text-destructive">{error}</p>}
        {!data ? (
          <div className="m-4 h-40 animate-pulse rounded-md bg-muted" />
        ) : data.items.length === 0 ? (
          <Empty>{tab === 'todo' ? 'Nothing left to annotate' : 'No visits match'}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="block w-full text-sm sm:table">
              <thead className="hidden bg-muted/40 text-left text-xs text-muted-foreground sm:table-header-group">
                <tr>
                  {selectable && (
                    <th className="w-8 py-2 pl-4">
                      <input type="checkbox" aria-label="Select all on this page" checked={allTicked} onChange={toggleAll} />
                    </th>
                  )}
                  <th className="px-4 py-2 font-medium">Visit</th>
                  <th className="px-4 py-2 font-medium">Complaint</th>
                  <th className="px-4 py-2 font-medium">Where the doctor&apos;s Dx sat in the AI list</th>
                  <th className="px-4 py-2 font-medium">Mismatch</th>
                  <th className="px-4 py-2 font-medium">What differs</th>
                  <th className="px-4 py-2 font-medium">{tab === 'todo' ? 'Status' : 'Review'}</th>
                </tr>
              </thead>
              <tbody className="block divide-y sm:table-row-group">{data.items.map((v) => <Row key={v.uuid} v={v} workspaceId={workspaceId} view={view} archivedBefore={q.q ? data.window?.recentFrom : undefined} select={selectable ? { checked: selected.has(v.uuid), onToggle: () => toggle(v.uuid) } : undefined} />)}</tbody>
            </table>
          </div>
        )}
        <div className="flex items-center justify-end gap-2 border-t px-4 py-2 text-xs text-muted-foreground">
          Page {q.page} of {pages}
          <Button variant="ghost" size="sm" disabled={(q.page ?? 1) <= 1} onClick={() => setQ((p) => ({ ...p, page: (p.page ?? 1) - 1 }))}><ChevronLeft className="h-4 w-4" /></Button>
          <Button variant="ghost" size="sm" disabled={(q.page ?? 1) >= pages} onClick={() => setQ((p) => ({ ...p, page: (p.page ?? 1) + 1 }))}><ChevronRight className="h-4 w-4" /></Button>
        </div>
      </div>
      {selectable && (selected.size > 0 || bulkMsg) && (
        <div role="region" aria-label="Selected visits" className="sticky bottom-0 z-20 flex flex-wrap items-center gap-2 rounded-lg border bg-card px-4 py-3 shadow-md">
          <span className="text-sm tabular-nums">{selected.size > 0 ? `${selected.size} selected` : null}</span>
          {bulkMsg && <span role="status" className="text-xs text-muted-foreground">{bulkMsg}</span>}
          <div className="ml-auto flex flex-wrap gap-2">
            {selected.size > 0 && <>
              <Button size="sm" variant="ghost" disabled={bulkBusy} onClick={() => setSelected(new Set())}>Deselect</Button>
              <Button size="sm" variant="outline" disabled={bulkBusy} onClick={() => markDiscussed(false)}>Clear discussed</Button>
              <Button size="sm" disabled={bulkBusy} onClick={() => markDiscussed(true)}>Mark discussed with clinical team ({selected.size})</Button>
            </>}
            {selected.size === 0 && <Button size="sm" variant="ghost" onClick={() => setBulkMsg(null)} aria-label="Dismiss"><X className="h-4 w-4" /></Button>}
          </div>
        </div>
      )}
    </div>
  );
}

const VERDICT_LABEL = Object.fromEntries([...DDX_VERDICTS, ...TTX_VERDICTS].map((v) => [v.value, v.label]));

function Row({ v, workspaceId, view, select, archivedBefore }: {
  v: QueueItem; workspaceId: string; view: string; select?: { checked: boolean; onToggle: () => void };
  /** #21: on an ID search, visits older than the recent window carry an "Archived · <month>" badge. */
  archivedBefore?: string;
}) {
  const day = v.encounterAt ? new Date(new Date(v.encounterAt).getTime() + 5.5 * 3600_000).toISOString().slice(0, 10) : null;
  const archived = !!(archivedBefore && day && day < archivedBefore);
  return (
    // Phone: each row becomes a stacked card (date + status, complaints, rank ladder + AI vs doctor, pills).
    <tr className={cn('block border-b border-rule px-4 py-3 align-top hover:bg-raised sm:table-row sm:border-0 sm:p-0', select?.checked && 'bg-raised')}>
      {select && (
        <td className="block pb-1 sm:table-cell sm:w-8 sm:py-3 sm:pl-4">
          <input type="checkbox" aria-label={`Select visit ${fmtDate(v.encounterAt)}`} checked={select.checked} onChange={select.onToggle} />
        </td>
      )}
      <td className="block whitespace-nowrap sm:table-cell sm:px-4 sm:py-3">
        <Link href={`/workspaces/${workspaceId}/mismatch/${v.uuid}?view=${encodeURIComponent(view)}`} className="font-medium text-blue-700 hover:underline">{fmtDate(v.encounterAt)}</Link>
        <div className="text-xs text-muted-foreground">{[v.gender, ageLabel(v.age, v.ageMonths, true), v.specialty ? displayName(v.specialty) : null].filter(Boolean).join(' · ')}</div>
        {v.doctor && <div className="text-xs text-muted-foreground">{doctorLabel(v.doctor)}</div>}
        {v.visitId != null && <div className="text-xs tabular-nums text-muted-foreground">Visit ID {v.visitId}</div>}
        {archived && day && <div className="mt-1"><Pill tone="n">Archived · {monthLabel(day.slice(0, 7))}</Pill></div>}
      </td>
      <td className="block pt-1 text-xs text-muted-foreground sm:table-cell sm:max-w-[220px] sm:px-4 sm:py-3">{dash(v.complaint)}</td>
      <td className="block pt-1 text-xs sm:table-cell sm:max-w-[280px] sm:px-4 sm:py-3">
        <div className="mb-1"><Ladder rank={v.bestRank} miss={!v.bestRank && !v.followUpOnly && !!v.aiTop1} /></div>
        <div className="text-muted-foreground">
          AI #1: {displayName(v.aiTop1)}
          {v.bestRank ? <span className="ml-1 text-emerald-700">(picked #{v.bestRank}{v.pickedBy === 'name' ? ', typed' : ''})</span> : null}
        </div>
        {(v.laterPicks ?? []).map((p) => (
          <div key={p.diagnosis} className="text-muted-foreground">
            Run {p.pickedRun}{p.pickedRank ? ` #${p.pickedRank}` : ''}: {displayName(p.diagnosis)} ·{' '}
            {p.status === 'new' ? 'new in a later run' : p.status === 'same_rank' ? 'same rank in run 1' : `moved from #${p.run1Rank}`}
          </div>
        ))}
        <div className="font-medium">Dr: {v.doctorDx.map(displayName).join(', ') || '—'}</div>
      </td>
      <td className="block pt-1 sm:table-cell sm:px-4 sm:py-3"><TypeBadge type={v.mismatchType} /></td>
      <td className="block pt-1 sm:table-cell sm:max-w-[320px] sm:px-4 sm:py-3">
        <div className="flex flex-wrap gap-1">
          {v.referral && <Pill tone={v.referral.urgent ? 'neg' : 'n'}>{v.referral.urgent ? 'Urgent referral' : 'Referred'}: {displayName(v.referral.specialist)}</Pill>}
          {v.doctorResponded === false && <Pill tone="warn">{NO_RESPONSE_LABEL}</Pill>}
          {v.followUpOnly && <Pill tone="warn">Follow-up visit</Pill>}
          {v.followUpInDays != null && v.followUpInDays >= 0 && v.followUpInDays <= 3 && <Pill tone="warn">Follow-up {v.followUpInDays === 0 ? 'today' : `in ${v.followUpInDays} day${v.followUpInDays === 1 ? '' : 's'}`}</Pill>}
          {/* Up to 3 on desktop, 2 on a phone, then a +N count. */}
          {v.highlights.slice(0, 3).map((h, i) => <span key={i} className={i >= 2 ? 'hidden sm:contents' : 'contents'}><HighlightChip h={h} /></span>)}
          {v.highlights.length > 2 && <span className="self-center text-xs text-muted-foreground sm:hidden">+{v.highlights.length - 2}</span>}
          {v.highlights.length > 3 && <span className="hidden self-center text-xs text-muted-foreground sm:inline">+{v.highlights.length - 3} more</span>}
        </div>
      </td>
      <td className="block pt-1 sm:table-cell sm:px-4 sm:py-3">
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          <StatusBadge status={v.review.status} />
        </div>
        {v.review.followUp && <div className="mt-1"><Pill tone="neg"><Flag className="mr-1 inline h-3 w-3 align-[-2px]" />{RED_FLAG_LABEL}</Pill></div>}
        {v.review.discussed && <div className="mt-1"><Pill tone="pos" title={`Discussed with clinical team · ${fmtDate(v.review.discussed.at)} · ${v.review.discussed.by}`}>Discussed · {fmtDay(v.review.discussed.at)}</Pill></div>}
        {/* #27 status = mine; who else finished it (only people this viewer may see) */}
        {v.review.annotatedBy && <div className="mt-1 max-w-[180px] text-xs text-muted-foreground">Annotated by {v.review.annotatedBy}</div>}
        {v.review.status === 'done' && (v.review.ddxVerdict || v.review.ttxVerdict) && (
          <div className="mt-0.5 max-w-[180px] text-xs text-muted-foreground">{VERDICT_LABEL[v.review.ddxVerdict ?? v.review.ttxVerdict ?? '']}</div>
        )}
      </td>
    </tr>
  );
}

function Labeled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

function Select({ opts, value, onChange }: { opts: Opt[]; value?: string; onChange: (v: string | undefined) => void }) {
  return (
    <select className={field} value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
      {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

