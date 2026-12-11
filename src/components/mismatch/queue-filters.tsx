'use client';

/**
 * Filters v1 (UI-UX SPEC-filters.md, approved by Shaurya 11 Dec 2026): the mismatch queue's filter bar.
 * Desktop: search, Date, Patients, Views on row 1; Mismatch / AI diagnosis / AI treatment / Doctor facets,
 * the clinical-team flag and More filters on row 2; chips below. Phone: search, Date and Filters; everything
 * else in one bottom sheet. Every change applies at once (text 300 ms after typing stops). Same URL keys as before.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Bookmark, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Flag, Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import {
  DDX_VERDICTS, doctorLabel, mismatchAPI, TTX_VERDICTS,
  type ArchivePage, type Facets, type QueueCounts, type QueuePage, type QueueQuery, type QueueTab,
} from '@/lib/api/mismatch';
import {
  activeFilters, applies, clearedQuery, COMMON_VIEWS, dateLabel, FILTER, FILTERS, fromView, GROUPS, rangeLabel,
  readViews, toView, validRange, viewsKey, type FilterDef, type FilterKey, type Opt, type SavedView,
} from '@/lib/queue-filters';
import { monthLabel } from '@/lib/queue-url';
import { displayName } from '@/lib/format-display';
import { cn } from '@/lib/utils';

export type DatePreset = { key: string; label: string; from: string; to?: string; title?: string };
const POPS: { value: '' | 'paediatric' | 'general'; label: string; key: 'all' | 'paediatric' | 'general' }[] = [
  { value: '', label: 'All', key: 'all' }, { value: 'paediatric', label: 'Paediatric', key: 'paediatric' }, { value: 'general', label: 'General', key: 'general' },
];
const reasonLabel = (r: string) => r.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const VERDICT_OPTS: Opt[] = [
  ...DDX_VERDICTS.map((v) => ({ value: v.value, label: v.label })),
  ...TTX_VERDICTS.filter((t) => !DDX_VERDICTS.some((d) => d.value === t.value)).map((v) => ({ value: v.value, label: v.label })),
];
const COUNTED: Partial<Record<FilterKey, keyof QueueCounts>> = { mismatch: 'mismatch', ddx: 'ddx', ttx: 'ttx', doctor: 'doctor' };

/** < 720 px = phone layout (spec §5). */
function usePhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const m = window.matchMedia('(max-width: 719px)');
    const on = () => setPhone(m.matches);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return phone;
}

/** A text field that applies 300 ms after typing stops (Enter at once) and follows outside changes (chip ×). */
function useDebounced(value: string | undefined, apply: (v: string | undefined) => void) {
  const [text, setText] = useState(value ?? '');
  const applied = useRef(value ?? '');
  useEffect(() => {
    if ((value ?? '') !== applied.current) { applied.current = value ?? ''; setText(value ?? ''); }
  }, [value]);
  useEffect(() => {
    const v = text.trim();
    if (v === applied.current) return;
    const t = setTimeout(() => { applied.current = v; apply(v || undefined); }, 300);
    return () => clearTimeout(t);
  }, [text, apply]);
  const now = () => { const v = text.trim(); applied.current = v; apply(v || undefined); };
  return { text, setText, now };
}

const btn = 'inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-control bg-surface px-3 text-[13px] hover:bg-raised max-[719px]:h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--chart-1)]';
const onCls = 'border-[var(--chart-1)] bg-data-soft text-data';
const fmt = (n: number) => n.toLocaleString();

export function QueueFilters({
  workspaceId, userId, tab, onTab, q, set, replace, data, facets, archive, presets,
}: {
  workspaceId: string; userId?: string | null; tab: QueueTab; onTab?: (t: QueueTab) => void;
  q: QueueQuery; set: (patch: Partial<QueueQuery>) => void; replace: (q: QueueQuery) => void;
  data: QueuePage | null; facets: Facets | null; archive: ArchivePage | null; presets: DatePreset[];
}) {
  const phone = usePhone();
  const search = useDebounced(q.q, (v) => set({ q: v }));
  const [sheet, setSheet] = useState(false);
  const [openFacet, setOpenFacet] = useState<FilterKey | null>(null);

  // Per-option counts (mismatch / AI diagnosis / AI treatment / doctor): only fetched while a list that shows them is open.
  const [got, setGot] = useState<{ key: string; c: QueueCounts | null } | null>(null);
  const countKey = useMemo(() => JSON.stringify({ ...Object.fromEntries(Object.entries(q).filter(([k]) => k !== 'page' && k !== 'sort' && k !== 'limit')), tab }), [q, tab]);
  // Counts for another filter state are never shown.
  const counts = got?.key === countKey ? got.c : null;
  const wantCounts = sheet || !!openFacet;
  useEffect(() => {
    if (!wantCounts) return;
    let live = true;
    mismatchAPI.queueCounts(workspaceId, { ...q, tab }).then((c) => live && setGot({ key: countKey, c })).catch(() => live && setGot({ key: countKey, c: null }));
    return () => { live = false; };
    // countKey carries every input except page / sort
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId, countKey, wantCounts]);

  const options = (f: FilterDef): Opt[] => {
    if (f.key === 'mismatch') return (f.opts ?? []).filter((o) => o.value !== 'none' || tab === 'all');
    if (f.key === 'doctor') return (facets?.doctors ?? []).map((d) => ({ value: d, label: doctorLabel(d) }));
    if (f.key === 'reviewer') return (facets?.reviewers ?? []).map((r) => ({ value: r._id, label: r.name }));
    if (f.key === 'specialty') return (facets?.specialties ?? []).map((s) => ({ value: s, label: displayName(s) }));
    if (f.key === 'model') return (facets?.models ?? []).map((m) => ({ value: m, label: m }));
    if (f.key === 'flag') return [{ value: 'any', label: 'Any stated reason' }, ...(facets?.rejectReasons ?? []).map((r) => ({ value: r, label: reasonLabel(r) }))];
    if (f.key === 'verdict') return VERDICT_OPTS;
    return f.opts ?? [];
  };
  /** As today: AI model and Doctor exist only when the server lists options. */
  const shown = (f: FilterDef) => applies(f, tab) && !((f.key === 'model' || f.key === 'doctor') && !options(f).length);
  const countOf = (f: FilterDef, v: string) => { const k = COUNTED[f.key]; return k && counts ? counts[k][v] ?? 0 : undefined; };
  const valueLabel = (f: FilterDef, v?: string) => (f.text ? `“${v}”` : options(f).find((o) => o.value === v)?.label ?? (f.key === 'doctor' && v ? doctorLabel(v) : v));
  const toggleCount = (k: FilterKey) => (k === 'followUp' ? data?.redFlagCount : k === 'fu' ? data?.followUpCount : k === 'nr' ? data?.noResponseCount : undefined);

  const active = activeFilters(q, tab);
  const nPhone = active.length + (q.population ? 1 : 0);
  const nMore = active.filter((k) => !FILTER[k].primary && k !== 'followUp').length;
  const months = useMemo(() => (archive?.months ?? []).map((m) => ({ ...m, label: monthLabel(m.month) })), [archive]);
  const idSearch = !!q.q && /^\s*[\w-]+\s*$/.test(q.q) && /\d/.test(q.q);
  const clearAll = () => replace(clearedQuery(q));

  const chips: { key: FilterKey | 'population'; text: ReactNode; aria: string; tone: 'data' | 'red' | 'wide'; n?: number }[] = [];
  if (phone && q.population) { const l = POPS.find((p) => p.value === q.population)?.label; chips.push({ key: 'population', text: <>Patients: <b className="font-semibold">{l}</b></>, aria: `Patients: ${l}`, tone: 'data' }); }
  for (const k of active) {
    const f = FILTER[k];
    const v = valueLabel(f, q[k] as string);
    if (f.widen) chips.push({ key: k, text: <>+ {f.label}</>, aria: f.label, tone: 'wide', n: toggleCount(k) });
    else if (f.toggle) chips.push({ key: k, text: f.label, aria: f.label, tone: k === 'followUp' ? 'red' : 'data', n: toggleCount(k) });
    else chips.push({ key: k, text: <>{f.label}: <b className="font-semibold">{v}</b></>, aria: `${f.label}: ${v}`, tone: 'data' });
  }

  const flagOn = q.followUp === '1';
  return (
    <div className="rounded-[10px] border border-border bg-surface max-[719px]:sticky max-[719px]:top-0 max-[719px]:z-20">
      {/* Row 1 */}
      <div className="flex flex-wrap items-center gap-2 px-3 py-2.5 max-[719px]:px-2 max-[719px]:py-2">
        <label className="relative min-w-0 flex-[1_1_220px] min-[720px]:max-w-[300px] max-[719px]:basis-full">
          <span className="sr-only">Search visits</span>
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" aria-hidden />
          <input value={search.text} onChange={(e) => search.setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') search.now(); }}
            placeholder="Search visit ID or text" type="search"
            className="h-9 w-full rounded-lg border border-control bg-surface pl-8 pr-2.5 text-sm max-[719px]:h-11 max-[719px]:text-base" />
        </label>
        <DateMenu q={q} set={set} presets={presets} months={months} idSearch={idSearch} phone={phone} />
        {phone ? (
          <button type="button" className={cn(btn, 'flex-1 justify-center')} onClick={() => setSheet(true)} aria-label={`Filters, ${nPhone} on`}>
            <SlidersHorizontal className="h-4 w-4" aria-hidden />Filters
            {nPhone > 0 && <span className="rounded-full bg-raised px-1.5 text-xs tabular-nums text-muted-foreground">{nPhone}</span>}
          </button>
        ) : (
          <>
            <Patients q={q} set={set} data={data} />
            <span className="flex-1" />
            <ViewsMenu workspaceId={workspaceId} userId={userId} q={q} tab={tab} presets={presets} onOpen={(t, nq) => { if (t !== tab) onTab?.(t); replace(nq); }} />
          </>
        )}
      </div>

      {/* Row 2 (desktop) */}
      {!phone && (
        <div className="flex flex-wrap items-center gap-2 px-3 pb-2.5">
          {FILTERS.filter((f) => f.primary && shown(f)).map((f) => (
            <FacetMenu key={f.key} f={f} value={q[f.key] as string | undefined} opts={options(f)} count={(v) => countOf(f, v)}
              open={openFacet === f.key} onOpenChange={(o) => setOpenFacet(o ? f.key : null)}
              onPick={(v) => set({ [f.key]: v })} />
          ))}
          <button type="button" aria-pressed={flagOn} onClick={() => set({ followUp: flagOn ? undefined : '1' })}
            className={cn(btn, flagOn ? 'border-bad bg-bad text-white hover:bg-bad' : 'border-[color-mix(in_srgb,var(--bad)_40%,transparent)] text-bad')}>
            <Flag className="h-4 w-4" aria-hidden />Flagged by clinical team
            {data?.redFlagCount !== undefined && <span className={cn('rounded-full px-1.5 text-xs tabular-nums', flagOn ? 'bg-white/20' : 'bg-[color-mix(in_srgb,var(--bad)_12%,var(--surface))]')}>{fmt(data.redFlagCount)}</span>}
          </button>
          <button type="button" className={btn} onClick={() => setSheet(true)}>
            <SlidersHorizontal className="h-4 w-4" aria-hidden />More filters
            {nMore > 0 && <span className="rounded-full bg-raised px-1.5 text-xs tabular-nums text-muted-foreground">{nMore}</span>}
          </button>
        </div>
      )}

      {/* Chips */}
      {chips.length > 0 && (
        <div aria-label="Active filters"
          className="flex flex-wrap items-center gap-1.5 border-t border-rule px-3 py-2 max-[719px]:flex-nowrap max-[719px]:overflow-x-auto max-[719px]:border-0 max-[719px]:px-2 max-[719px]:pt-0 max-[719px]:[mask-image:linear-gradient(90deg,#000_calc(100%-24px),transparent)] max-[719px]:[scrollbar-width:none]">
          {chips.map((c) => (
            <span key={c.key} className={cn('inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-full pl-2.5 pr-1 text-[13px] max-[719px]:h-8',
              c.tone === 'red' ? 'bg-[color-mix(in_srgb,var(--bad)_12%,var(--surface))] text-bad' : c.tone === 'wide' ? 'border border-dashed border-control bg-raised text-foreground' : 'bg-data-soft text-data')}>
              {c.text}{c.n !== undefined && <span className="text-xs tabular-nums opacity-75">{fmt(c.n)}</span>}
              <button type="button" aria-label={`Remove ${c.aria}`} onClick={() => set({ [c.key]: undefined })}
                className="grid h-6 w-6 place-items-center rounded-full hover:bg-black/10 max-[719px]:-my-1.5 max-[719px]:-ml-2.5 max-[719px]:-mr-1.5 max-[719px]:h-11 max-[719px]:w-11">
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </span>
          ))}
          <button type="button" onClick={clearAll} className="shrink-0 px-1 py-1 text-[13px] text-muted-foreground underline underline-offset-[3px]">Clear all</button>
        </div>
      )}

      <FilterSheet open={sheet} onOpenChange={setSheet} phone={phone} q={q} set={set} data={data}
        shown={shown} options={options} countOf={countOf} valueLabel={valueLabel} toggleCount={toggleCount} clearAll={clearAll}
        views={<ViewsMenu workspaceId={workspaceId} userId={userId} q={q} tab={tab} presets={presets} full onOpen={(t, nq) => { if (t !== tab) onTab?.(t); replace(nq); setSheet(false); }} />} />
    </div>
  );
}

function Patients({ q, set, data, full }: { q: QueueQuery; set: (p: Partial<QueueQuery>) => void; data: QueuePage | null; full?: boolean }) {
  return (
    <div role="group" aria-label="Patients" className={cn('inline-flex gap-0.5 rounded-lg bg-active p-0.5', full && 'flex w-full')}>
      {POPS.map((o) => {
        const on = (q.population ?? '') === o.value;
        return (
          <button key={o.key} type="button" aria-pressed={on} onClick={() => set({ population: o.value || undefined })}
            className={cn('h-8 whitespace-nowrap rounded-md px-2.5 text-[13px]', full && 'h-10 flex-1', on ? 'bg-surface font-semibold text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
            {o.label}{data?.populationCounts && <span className="ml-1 font-normal tabular-nums text-faint">{fmt(data.populationCounts[o.key])}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Radio option row (popover and sheet). */
function OptRow({ on, label, n, big }: { on: boolean; label: string; n?: number; big?: boolean }) {
  return (
    <>
      <span aria-hidden className={cn('grid h-4 w-4 shrink-0 place-items-center rounded-full border-[1.5px]', on ? 'border-[var(--chart-1)]' : 'border-control')}>
        {on && <span className="h-2 w-2 rounded-full bg-[var(--chart-1)]" />}
      </span>
      <span className={cn('min-w-0 flex-1', big ? 'text-[15px]' : 'text-[13px]')}>{label}</span>
      {n !== undefined && <span className="ml-auto text-xs tabular-nums text-faint">{fmt(n)}</span>}
    </>
  );
}

function FacetMenu({ f, value, opts, count, open, onOpenChange, onPick }: {
  f: FilterDef; value?: string; opts: Opt[]; count: (v: string) => number | undefined;
  open: boolean; onOpenChange: (o: boolean) => void; onPick: (v: string | undefined) => void;
}) {
  const label = opts.find((o) => o.value === value)?.label ?? value;
  const cmd = useRef<HTMLDivElement>(null);
  const searchable = !!f.search || opts.length > 6;
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={value ? `${f.label}: ${label}` : f.label} className={cn(btn, value ? onCls : 'border-dashed text-foreground')}>
          {value ? <>{f.label}<span aria-hidden className="h-1.5 w-1.5 rounded-full bg-[var(--chart-1)]" /></> : <><Plus className="h-4 w-4" aria-hidden />{f.label}</>}
          <ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden />
        </button>
      </PopoverTrigger>
      {/* Keyboard: focus goes into the list (or its search box) so arrows / Enter work; Esc closes and Radix returns focus. */}
      <PopoverContent align="start" className="w-[300px] p-0 motion-reduce:animate-none"
        onOpenAutoFocus={(e) => { if (!searchable) { e.preventDefault(); cmd.current?.focus(); } }}>
        <Command ref={cmd} tabIndex={-1} className="outline-none">
          {searchable && <CommandInput placeholder={`Search ${f.label.toLowerCase()}`} />}
          <CommandList className="max-h-[300px]">
            <CommandEmpty>No match</CommandEmpty>
            <CommandGroup heading={f.label}>
              {opts.map((o) => (
                <CommandItem key={o.value} value={`${o.label} ${o.value}`} role="option" aria-selected={value === o.value}
                  onSelect={() => { onPick(value === o.value ? undefined : o.value); onOpenChange(false); }} className="min-h-9 gap-2.5">
                  <OptRow on={value === o.value} label={o.label} n={count(o.value)} />
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
          {value && (
            <div className="border-t border-rule p-1">
              <button type="button" onClick={() => { onPick(undefined); onOpenChange(false); }} className="h-9 w-full rounded-md text-[13px] text-muted-foreground hover:bg-raised">Clear {f.label.toLowerCase()}</button>
            </div>
          )}
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function DateMenu({ q, set, presets, months, idSearch, phone }: {
  q: QueueQuery; set: (p: Partial<QueueQuery>) => void; presets: DatePreset[];
  months: (ArchivePage['months'][number] & { label: string })[]; idSearch: boolean; phone: boolean;
}) {
  const [open, setOpenRaw] = useState(false);
  const [from, setFrom] = useState(q.from ?? '');
  const [to, setTo] = useState(q.to ?? '');
  const setOpen = (o: boolean) => { if (o) { setFrom(q.from ?? ''); setTo(q.to ?? q.from ?? ''); } setOpenRaw(o); };
  const label = dateLabel(q, presets, months);
  const isDefault = presets[0] && q.from === presets[0].from && !q.to && !q.range;
  const allOn = q.range === 'all' && !q.from && !q.to;
  const pick = (patch: Partial<QueueQuery>) => { set(patch); setOpen(false); };
  if (idSearch) {
    return (
      <button type="button" disabled title="An ID search looks at every date" className={cn(btn, 'opacity-60', phone && 'flex-1 justify-center')}>
        <CalendarDays className="h-4 w-4" aria-hidden />All dates (search)
      </button>
    );
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={`Date: ${label}`} className={cn(btn, !isDefault && onCls, phone && 'flex-1 justify-center')}>
          <CalendarDays className="h-4 w-4" aria-hidden /><span className="font-semibold">{label}</span><ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={8}
        className="grid w-[600px] max-w-[calc(100vw-16px)] grid-cols-[270px_minmax(0,1fr)] p-0 motion-reduce:animate-none max-[719px]:max-h-[80dvh] max-[719px]:grid-cols-1 max-[719px]:overflow-auto">
        <div role="radiogroup" aria-label="Period" className="border-r border-rule p-1 max-[719px]:border-b max-[719px]:border-r-0">
          <div className="px-2.5 pb-0.5 pt-1.5 text-[11px] font-semibold text-faint">Period</div>
          {presets.map((p) => {
            const on = q.from === p.from && (q.to ?? undefined) === (p.to ?? undefined) && !q.range;
            return (
              <button key={p.key} type="button" role="radio" aria-checked={on} onClick={() => pick({ from: p.from, to: p.to, range: undefined })}
                className="flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 text-left hover:bg-raised max-[719px]:min-h-11">
                <OptRow on={on} label={p.label} />{p.title && <span className="text-xs text-faint">{p.title}</span>}
              </button>
            );
          })}
          <button type="button" role="radio" aria-checked={allOn} onClick={() => pick({ from: undefined, to: undefined, range: 'all' })}
            className="flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 text-left hover:bg-raised max-[719px]:min-h-11">
            <OptRow on={allOn} label="All dates" />
          </button>
          <div className="mt-1 grid grid-cols-2 gap-1.5 border-t border-rule px-2.5 pb-1.5 pt-2">
            <label className="min-w-0 flex-1 text-[11px] font-semibold text-faint">From
              <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)}
                className="mt-0.5 block h-8 w-full min-w-0 rounded-md border border-control bg-surface px-1.5 text-[13px] font-normal text-foreground [color-scheme:light] dark:[color-scheme:dark] max-[719px]:h-11 max-[719px]:text-base" />
            </label>
            <label className="min-w-0 flex-1 text-[11px] font-semibold text-faint">To
              <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)}
                className="mt-0.5 block h-8 w-full min-w-0 rounded-md border border-control bg-surface px-1.5 text-[13px] font-normal text-foreground [color-scheme:light] dark:[color-scheme:dark] max-[719px]:h-11 max-[719px]:text-base" />
            </label>
            <button type="button" disabled={!validRange(from, to)} onClick={() => pick({ from, to, range: undefined })}
              className={cn(btn, 'col-span-2 h-8 justify-center px-2.5 disabled:opacity-50 max-[719px]:h-11')} aria-label={validRange(from, to) ? `Use ${rangeLabel(from, to)}` : 'Use'}>{validRange(from, to) ? `Use ${rangeLabel(from, to)}` : 'Use'}</button>
          </div>
        </div>
        <div className="max-h-[360px] overflow-auto p-1 max-[719px]:max-h-none">
          <div className="grid grid-cols-[1fr_auto_auto] gap-x-2.5 px-2.5 pb-0.5 pt-1.5 text-[11px] font-semibold text-faint"><span>Month</span><span className="text-right">Visits</span><span className="text-right">To annotate</span></div>
          {months.length === 0 && <p className="px-2.5 py-3 text-[13px] text-faint">No months yet</p>}
          {months.map((m) => {
            const on = q.from === m.from && q.to === m.to;
            return (
              <button key={m.month} type="button" aria-pressed={on} onClick={() => pick({ from: m.from, to: m.to, range: undefined })}
                className={cn('grid min-h-8 w-full grid-cols-[1fr_auto_auto] items-center gap-x-2.5 rounded-md px-2.5 text-left text-[13px] hover:bg-raised max-[719px]:min-h-11', on && 'bg-raised font-semibold')}>
                <span>{m.label}{m.archived && <span className="ml-1.5 rounded bg-active px-1 text-[11px] font-normal text-muted-foreground">Archive</span>}</span>
                <span className="text-right tabular-nums text-faint">{fmt(m.total)}</span>
                <span className="text-right tabular-nums text-faint">{fmt(m.toAnnotate)}</span>
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function Switch({ on, label, n, onToggle }: { on: boolean; label: string; n?: number; onToggle: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={onToggle}
      className="flex min-h-11 w-full items-center gap-2.5 rounded-md px-0.5 text-left text-sm hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--chart-1)]">
      <span className="flex-1 text-foreground">{label}{n !== undefined && <span className="ml-1.5 text-xs tabular-nums text-faint">{fmt(n)}</span>}</span>
      <span aria-hidden className={cn('relative h-5 w-9 shrink-0 rounded-full transition-colors duration-150 motion-reduce:transition-none', on ? 'bg-[var(--chart-1)]' : 'bg-control')}>
        <span className={cn('absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-150 ease-out motion-reduce:transition-none', on && 'translate-x-4')} />
      </span>
    </button>
  );
}

function TextField({ f, value, set }: { f: FilterDef; value?: string; set: (p: Partial<QueueQuery>) => void }) {
  const t = useDebounced(value, (v) => set({ [f.key]: v }));
  return (
    <label className="flex min-h-11 items-center gap-2.5 text-sm">
      <span className="w-32 shrink-0 text-foreground">{f.label}</span>
      <input value={t.text} onChange={(e) => t.setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') t.now(); }} placeholder={f.text}
        className="h-10 min-w-0 flex-1 rounded-lg border border-control bg-surface px-2.5 text-sm max-[719px]:h-11 max-[719px]:text-base" />
    </label>
  );
}

function FilterSheet({ open, onOpenChange, phone, q, set, data, shown, options, countOf, valueLabel, toggleCount, clearAll, views }: {
  open: boolean; onOpenChange: (o: boolean) => void; phone: boolean; q: QueueQuery; set: (p: Partial<QueueQuery>) => void;
  data: QueuePage | null; shown: (f: FilterDef) => boolean; options: (f: FilterDef) => Opt[]; countOf: (f: FilterDef, v: string) => number | undefined;
  valueLabel: (f: FilterDef, v?: string) => string | undefined; toggleCount: (k: FilterKey) => number | undefined; clearAll: () => void; views: ReactNode;
}) {
  const [sub, setSubRaw] = useState<FilterKey | null>(null);
  const [find, setFind] = useState('');
  const setSub = (k: FilterKey | null) => { setFind(''); setSubRaw(k); };
  const close = (o: boolean) => { if (!o) setSub(null); onOpenChange(o); };
  const sf = sub ? FILTER[sub] : null;
  return (
    <Sheet open={open} onOpenChange={close}>
      <SheetContent side={phone ? 'bottom' : 'right'} aria-describedby={undefined}
        className={cn('flex flex-col gap-0 bg-surface p-0 motion-reduce:animate-none [&>button.absolute]:hidden',
          phone ? 'max-h-[88dvh] rounded-t-2xl' : 'w-[420px] max-w-[100vw] sm:max-w-[420px]')}>
        {phone && <div aria-hidden className="mx-auto mt-2 h-1 w-9 rounded-full bg-control" />}
        <div className="flex items-center gap-2 border-b border-rule px-4 py-3">
          {sf && (
            <button type="button" aria-label="Back to all filters" onClick={() => setSub(null)} className={cn(btn, 'h-9 px-2 max-[719px]:h-11')}>
              <ChevronLeft className="h-4 w-4" aria-hidden />
            </button>
          )}
          <SheetTitle className="text-base font-semibold">{sf ? sf.label : phone ? 'Filters' : 'More filters'}</SheetTitle>
          <button type="button" aria-label="Close" onClick={() => close(false)} className={cn(btn, 'ml-auto h-9 w-9 justify-center px-0 max-[719px]:h-11 max-[719px]:w-11')}>
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto px-4 pb-4">
          {sf ? (
            <div role="radiogroup" aria-label={sf.label} className="pt-2">
              {(sf.search || options(sf).length > 8) && (
                <label className="relative mb-2 block">
                  <span className="sr-only">Search {sf.label.toLowerCase()}</span>
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" aria-hidden />
                  <input value={find} onChange={(e) => setFind(e.target.value)} placeholder={`Search ${sf.label.toLowerCase()}`}
                    className="h-11 w-full rounded-lg border border-control bg-surface pl-8 pr-2.5 text-base" />
                </label>
              )}
              {[{ value: '', label: 'Any' }, ...options(sf)].filter((o) => !find || o.label.toLowerCase().includes(find.toLowerCase())).map((o) => {
                const on = ((q[sf.key] as string | undefined) ?? '') === o.value;
                return (
                  <button key={o.value || 'any'} type="button" role="radio" aria-checked={on}
                    onClick={() => { set({ [sf.key]: o.value || undefined }); setSub(null); }}
                    className="flex min-h-12 w-full items-center gap-2.5 rounded-md px-1 text-left hover:bg-raised">
                    <OptRow on={on} label={o.label} n={o.value ? countOf(sf, o.value) : undefined} big />
                  </button>
                );
              })}
            </div>
          ) : (
            <>
              {phone && <div className="border-b border-rule py-3">{views}</div>}
              {GROUPS.map((g) => {
                const fs = FILTERS.filter((f) => f.group === g && shown(f) && (phone || !f.primary));
                const pat = g === 'Patient' && phone;
                if (!fs.length && !pat) return null;
                return (
                  <section key={g} className="border-b border-rule py-3 last:border-0">
                    <h3 className="mb-1.5 text-xs font-semibold text-faint">{g}</h3>
                    {pat && <div className="pb-2"><Patients q={q} set={set} data={data} full /></div>}
                    {fs.map((f) => {
                      if (f.toggle) return <Switch key={f.key} on={q[f.key] === '1'} label={f.label} n={toggleCount(f.key)} onToggle={() => set({ [f.key]: q[f.key] === '1' ? undefined : '1' })} />;
                      if (f.text) return <TextField key={f.key} f={f} value={q[f.key] as string | undefined} set={set} />;
                      const v = q[f.key] as string | undefined;
                      return (
                        <button key={f.key} type="button" onClick={() => setSub(f.key)}
                          className="flex min-h-11 w-full items-center gap-2.5 rounded-md px-0.5 text-left text-sm hover:bg-raised focus-visible:outline-2 focus-visible:outline-[var(--chart-1)]">
                          <span className="flex-1 text-foreground">{f.label}</span>
                          <span className={cn('max-w-[58%] truncate text-right', v ? 'font-semibold text-data' : 'text-faint')}>{v ? valueLabel(f, v) : 'Any'}</span>
                          <ChevronRight className="h-4 w-4 shrink-0 text-faint" aria-hidden />
                        </button>
                      );
                    })}
                    {g === 'Also show' && <p className="mt-1 text-xs text-faint">Hidden by default. Turning these on adds visits to the list.</p>}
                  </section>
                );
              })}
            </>
          )}
        </div>
        <div className="flex gap-2 border-t border-border px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
          <button type="button" onClick={clearAll} className={cn(btn, 'h-11')}>Clear all</button>
          <button type="button" onClick={() => close(false)} className={cn(btn, 'h-11 flex-1 justify-center border-foreground bg-foreground font-semibold text-surface hover:bg-foreground')}>
            Show {data ? fmt(data.total) : '…'} visit{data?.total === 1 ? '' : 's'}
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function ViewsMenu({ workspaceId, userId, q, tab, presets, onOpen, full }: {
  workspaceId: string; userId?: string | null; q: QueueQuery; tab: QueueTab; presets: DatePreset[];
  onOpen: (tab: QueueTab, q: QueueQuery) => void; full?: boolean;
}) {
  const key = viewsKey(userId, workspaceId);
  const [open, setOpenRaw] = useState(false);
  const [saved, setSaved] = useState<SavedView[]>([]);
  const [name, setName] = useState('');
  const setOpen = (o: boolean) => { if (o) { try { setSaved(readViews(localStorage.getItem(key))); } catch { setSaved([]); } } setOpenRaw(o); };
  const store = (v: SavedView[]) => { setSaved(v); try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage unavailable */ } };
  const preset = presets.find((p) => p.from === q.from && (p.to ?? undefined) === (q.to ?? undefined) && !q.range)?.key;
  const save = () => { const n = name.trim(); if (!n) return; store([...saved.filter((v) => v.name !== n), toView(n, q, tab, preset)]); setName(''); };
  const use = (v: SavedView) => { const r = fromView(v, q); onOpen(r.tab, r.query); setOpen(false); };
  const item = 'flex min-h-9 w-full items-center gap-2 rounded-md px-2.5 text-left text-[13px] hover:bg-raised max-[719px]:min-h-11';
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className={cn(btn, full && 'w-full justify-center')}><Bookmark className="h-4 w-4" aria-hidden />Views<ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden /></button>
      </PopoverTrigger>
      <PopoverContent align="end" collisionPadding={8} className="w-[300px] max-w-[calc(100vw-16px)] p-1 motion-reduce:animate-none">
        <div className="px-2.5 pb-0.5 pt-1.5 text-[11px] font-semibold text-faint">Common</div>
        {COMMON_VIEWS.map((v) => <button key={v.name} type="button" className={item} onClick={() => use(v)}>{v.name}</button>)}
        <div className="px-2.5 pb-0.5 pt-2 text-[11px] font-semibold text-faint">Saved by you</div>
        {saved.length === 0 && <p className="px-2.5 py-1.5 text-[13px] text-faint">None yet</p>}
        {saved.map((v) => (
          <div key={v.name} className="flex items-center">
            <button type="button" className={cn(item, 'flex-1')} onClick={() => use(v)}>{v.name}</button>
            <button type="button" aria-label={`Delete view ${v.name}`} onClick={() => store(saved.filter((x) => x.name !== v.name))}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-md text-faint hover:bg-raised max-[719px]:h-11 max-[719px]:w-11"><X className="h-3.5 w-3.5" aria-hidden /></button>
          </div>
        ))}
        <form className="mt-1 flex gap-1.5 border-t border-rule p-1.5" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <label className="min-w-0 flex-1"><span className="sr-only">View name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name this view"
              className="h-8 w-full rounded-md border border-control bg-surface px-2 text-[13px] max-[719px]:h-11 max-[719px]:text-base" />
          </label>
          <button type="submit" disabled={!name.trim()} className={cn(btn, 'h-8 px-2.5 disabled:opacity-50 max-[719px]:h-11')}><Check className="h-4 w-4" aria-hidden />Save</button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

/** Sort lives in the results header (spec §4); it is not a filter. */
export function SortMenu({ value, onChange }: { value?: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const SORTS: Opt[] = [{ value: 'newest', label: 'Newest first' }, { value: 'missed', label: 'AI missed first' }, { value: 'oldest', label: 'Oldest first' }];
  const cur = SORTS.find((s) => s.value === (value ?? 'newest')) ?? SORTS[0];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={`Sort: ${cur.label}`} className={cn(btn, 'h-8 max-[719px]:h-11')}>{cur.label}<ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden /></button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[220px] p-1 motion-reduce:animate-none" role="radiogroup" aria-label="Sort">
        {SORTS.map((s) => (
          <button key={s.value} type="button" role="radio" aria-checked={s.value === cur.value} onClick={() => { onChange(s.value); setOpen(false); }}
            className="flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 text-left hover:bg-raised max-[719px]:min-h-11">
            <OptRow on={s.value === cur.value} label={s.label} />
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
