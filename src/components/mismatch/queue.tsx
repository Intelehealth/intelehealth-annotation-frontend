'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Flag, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { QueueFilters, SortMenu } from './queue-filters';
import { activeFilters, clearedQuery, dropForTab, FILTER, rangeLabel } from '@/lib/queue-filters';
import { DASH_KEY } from '@/lib/back-nav';
import { Empty } from '@/components/dashboard/kpi';
import { friendlyError } from '@/components/mismatch/shared';
import {
  DDX_VERDICTS, DISCUSSED_MAX, doctorLabel, mismatchAPI, TTX_VERDICTS, viewString,
  type ArchivePage, type Facets, type QueueItem, type QueuePage, type QueueQuery, type QueueTab,
} from '@/lib/api/mismatch';
import { isIdSearch, monthLabel, queueFromUrl, queueUrl, windowLabel } from '@/lib/queue-url';
import { drillOf } from '@/lib/drill';
import { choiceOf, dateMemoryKey, datesOf, defaultDates } from '@/lib/date-memory';
import { useAuth } from '@/contexts/AuthContext';
import { ageLabel, dash, displayName } from '@/lib/format-display';
import { Ladder, Pill } from './visit-layout';
import { cn } from '@/lib/utils';
import { fmtDate, fmtDay, HighlightChip, StatusBadge, TypeBadge } from './shared';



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

const DEFAULT: QueueQuery = { sort: 'newest', page: 1, limit: 25 };

export function MismatchQueue({ workspaceId, tab, refreshKey, onCounts, canAnnotate = false, onTab }: {
  workspaceId: string; tab: QueueTab; refreshKey: number; onCounts: (c: QueuePage['counts']) => void;
  /** Views can open another tab. */
  onTab?: (t: QueueTab) => void;
  /** Annotators, workspace admins and the owner may bulk-mark annotated visits as discussed. */
  canAnnotate?: boolean;
}) {
  const storeKey = `mismatch-filters-${workspaceId}`;
  const { user } = useAuth();
  const datesKey = dateMemoryKey(user?._id);
  const router = useRouter();
  const [q, setQ] = useState<QueueQuery>(DEFAULT);
  const [ready, setReady] = useState(false);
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
    } catch { /* storage unavailable */ }
    setReady(true);
  }, [storeKey, datesKey]);
  // Switching tab drops the filters the new tab does not have (no ghost chips; spec §7.3).
  // Only a real switch after load: on first load the tab prop arrives after the URL's filters (a ?tab=all link
  // with mismatch=none must keep it).
  const lastTab = useRef<QueueTab | null>(null);
  useEffect(() => {
    if (!ready) return;
    const prev = lastTab.current;
    lastTab.current = tab;
    if (prev === null || prev === tab) return;
    setQ((p) => ({ ...p, ...dropForTab(p, tab), page: 1 }));
  }, [tab, ready]);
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
  useEffect(() => { mismatchAPI.archive(workspaceId, { fu: q.fu, nr: q.nr }).then(setArchive).catch(() => undefined); }, [workspaceId, refreshKey, q.fu, q.nr]);

  // While a new list loads, the current rows stay (dimmed) under a thin progress bar (spec §3.1).
  const loadKey = JSON.stringify({ q, tab, refreshKey, reload });
  const [loadedKey, setLoadedKey] = useState('');
  const busy = !!data && loadedKey !== loadKey;
  useEffect(() => {
    if (!ready) return;
    let live = true;
    mismatchAPI.queue(workspaceId, { ...q, tab })
      .then((d) => {
        if (!live) return;
        setData(d); setError(null); onCounts(d.counts); setLoadedKey(loadKey);
        // Keep only ticks that are still on this page.
        setSelected((s) => new Set(d.items.filter((i) => s.has(i.uuid)).map((i) => i.uuid)));
      })
      .catch((e) => { if (live) { setError(friendlyError(e, 'Could not load the queue')); setLoadedKey(loadKey); } });
    return () => { live = false; };
    // loadKey is derived from these inputs
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
  const set = (patch: Partial<QueueQuery>) => setQ((p) => ({ ...p, ...patch, page: patch.page ?? 1 }));
  // Clear a drill: the queue with this tab's remembered date (not Today).
  const clearDrill = () => {
    let dates = defaultDates();
    try { dates = datesOf(JSON.parse(sessionStorage.getItem(datesKey) ?? 'null')) ?? dates; } catch { /* storage unavailable */ }
    setQ({ ...DEFAULT, ...dates, sort: q.sort });
  };
  // Back to the dashboard view the drill came from (PR #68 remembers it), else the dashboard.
  const dashboardBack = () => {
    try { const o = sessionStorage.getItem(DASH_KEY); if (o?.startsWith('/ai-dashboard')) return o; } catch { /* storage unavailable */ }
    return '/ai-dashboard';
  };
  const drill = drillOf(q as Record<string, unknown>);
  const pages = data ? Math.max(1, Math.ceil(data.total / (q.limit ?? 25))) : 1;

  const presets = datePresets(lastWorkingDay);

  return (
    <div className="space-y-4">
      {/* #20/#29 a drill from an AI Dashboard number: exactly its visits, no other filter (spec §7.1). */}
      {drill ? (
        <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[10px] border border-border bg-surface px-3 py-2.5 text-sm">
          <div className="min-w-0">
            <div className="text-xs text-faint">From AI Dashboard</div>
            <b className="font-semibold">{drill.dl ?? 'Visits'}</b>
            <span className="tabular-nums text-muted-foreground">
              {(q.dfrom || q.dto) && <> · {rangeLabel(q.dfrom, q.dto)}</>}
              {data?.drill && <> · {data.drill.visits.toLocaleString()} visit{data.drill.visits === 1 ? '' : 's'}{drill.du && data.drill.units !== data.drill.visits ? ` · ${data.drill.units.toLocaleString()} ${drill.du}` : ''}</>}
            </span>
          </div>
          <div className="flex gap-1.5 min-[720px]:ml-auto max-[719px]:w-full">
            <Link href={dashboardBack()} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-control bg-surface px-3 text-[13px] hover:bg-raised max-[719px]:h-11 max-[719px]:flex-1 max-[719px]:justify-center">
              <ChevronLeft className="h-4 w-4" aria-hidden />Back to dashboard
            </Link>
            <button type="button" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-control bg-surface px-3 text-[13px] hover:bg-raised max-[719px]:h-11 max-[719px]:flex-1 max-[719px]:justify-center" onClick={clearDrill}>
              <X className="h-4 w-4" aria-hidden />Clear
            </button>
          </div>
        </div>
      ) : (
        <QueueFilters workspaceId={workspaceId} userId={user?._id} tab={tab} onTab={onTab} q={q} set={set} replace={(nq) => setQ({ ...nq, page: 1 })}
          data={data} facets={facets} archive={archive} presets={presets} />
      )}

      <div className="rounded-lg border bg-card">
        <div className="flex items-center justify-between border-b px-4 py-2.5 text-xs text-muted-foreground">
          <span className="tabular-nums">{data ? `${data.total.toLocaleString()} visit${data.total === 1 ? '' : 's'}` : 'Loading…'}{data?.window && !drill && <span className="ml-1.5">· {windowLabel(data.window, isIdSearch(q.q))}</span>}</span>
          {!drill && <SortMenu value={q.sort} onChange={(v) => set({ sort: v })} />}
        </div>
        {/* Error: the last rows stay; the message and Retry sit over them (spec §7.6). */}
        {error && (
          <div role="alert" className="flex items-center gap-3 border-b border-rule bg-[color-mix(in_srgb,var(--bad)_8%,var(--surface))] px-4 py-2.5 text-sm text-bad">
            Could not load the queue
            <button type="button" onClick={() => { setError(null); setReload((n) => n + 1); }} className="rounded-md border border-current px-2.5 py-1 text-[13px] font-semibold">Retry</button>
          </div>
        )}
        <div className="relative" aria-busy={busy}>
        {busy && <div aria-hidden className="absolute left-0 right-0 top-0 z-10 h-0.5 overflow-hidden"><div className="h-full w-2/5 animate-[queue-load_1s_ease-in-out_infinite] bg-[var(--chart-1)] opacity-0 [animation-delay:150ms] [animation-fill-mode:both] motion-reduce:w-full motion-reduce:animate-none motion-reduce:opacity-100" /></div>}
        {!data ? (
          <div className="m-4 h-40 animate-pulse rounded-md bg-muted" />
        ) : data.items.length === 0 ? (
          tab === 'todo' && !activeFilters(q, tab).length && !q.q ? <Empty>Nothing left to annotate</Empty> : (
            // Empty result: a way out per filter (the last two) and Clear all (spec §7.5).
            <div className="flex flex-col items-center gap-3 px-4 py-10 text-center text-sm text-muted-foreground">
              No visits match these filters
              <div className="flex flex-wrap justify-center gap-2">
                {q.q && (
                  <button type="button" onClick={() => set({ q: undefined })} className="inline-flex min-h-9 items-center rounded-lg border border-control bg-surface px-3 text-[13px] text-foreground hover:bg-raised max-[719px]:min-h-11">
                    Clear search
                  </button>
                )}
                {activeFilters(q, tab).slice(-2).map((k) => {
                  const f = FILTER[k];
                  const v = f.opts?.find((o) => o.value === q[k])?.label;
                  return (
                    <button key={k} type="button" onClick={() => set({ [k]: undefined })} className="inline-flex min-h-9 items-center rounded-lg border border-control bg-surface px-3 text-[13px] text-foreground hover:bg-raised max-[719px]:min-h-11">
                      Remove {f.label}{v ? `: ${v}` : ''}
                    </button>
                  );
                })}
                <button type="button" onClick={() => setQ({ ...clearedQuery(q) })} className="inline-flex min-h-9 items-center rounded-lg px-3 text-[13px] text-muted-foreground underline underline-offset-[3px] max-[719px]:min-h-11">Clear all</button>
              </div>
            </div>
          )
        ) : (
          <div className={cn('overflow-x-auto transition-opacity duration-150 motion-reduce:transition-none', busy && 'opacity-55')}>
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
        </div>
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
      <td className="block pt-1 sm:table-cell sm:max-w-[260px] sm:px-4 sm:py-3">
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
      <td className="block pt-1 sm:table-cell sm:w-[150px] sm:min-w-[150px] sm:px-4 sm:py-3">
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          <StatusBadge status={v.review.status} />
        </div>
        {v.review.followUp && <div className="mt-1"><Pill tone="neg" className="h-auto min-h-5 whitespace-normal py-0.5"><Flag className="mr-1 inline h-3 w-3 shrink-0 align-[-2px]" />{RED_FLAG_LABEL}</Pill></div>}
        {v.review.discussed && <div className="mt-1"><Pill tone="pos" className="h-auto min-h-5 whitespace-normal py-0.5" title={`Discussed with clinical team · ${fmtDate(v.review.discussed.at)} · ${v.review.discussed.by}`}>Discussed · {fmtDay(v.review.discussed.at)}</Pill></div>}
        {/* #27 status = mine; who else finished it (only people this viewer may see) */}
        {v.review.annotatedBy && <div className="mt-1 max-w-[180px] text-xs text-muted-foreground">Annotated by {v.review.annotatedBy}</div>}
        {v.review.status === 'done' && (v.review.ddxVerdict || v.review.ttxVerdict) && (
          <div className="mt-0.5 max-w-[180px] text-xs text-muted-foreground">{VERDICT_LABEL[v.review.ddxVerdict ?? v.review.ttxVerdict ?? '']}</div>
        )}
      </td>
    </tr>
  );
}



