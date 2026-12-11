/**
 * Filters v1 (UI-UX SPEC-filters.md, approved by Shaurya 11 Dec 2026): the queue's filter inventory and the
 * pure rules around it (which filters are on, chips, the tab-only keys, the date label). The component
 * (components/mismatch/queue-filters.tsx) renders; every key and value is the same as before.
 */
import type { QueueQuery, QueueTab } from '@/lib/api/mismatch';
import { choiceOf, datesOf, type DateChoice } from '@/lib/date-memory';

export type FilterKey =
  | 'mismatch' | 'ddx' | 'ttx' | 'doctor' | 'flag' | 'model' | 'reviewer' | 'specialty' | 'gender' | 'age'
  | 'dx' | 'med' | 'status' | 'verdict' | 'discussed' | 'images' | 'followUp' | 'fu' | 'nr';
export type Group = 'AI outcome' | 'People' | 'Patient' | 'Names' | 'Review' | 'Visit' | 'Also show';
export type Opt = { value: string; label: string };
export type FilterDef = {
  key: FilterKey; label: string; group: Group;
  /** On the desktop bar (row 2); in the sheet only on phones. */
  primary?: boolean;
  /** Free text, applied 300 ms after typing stops. */
  text?: string;
  /** An on/off switch ('1'). */
  toggle?: boolean;
  /** Adds visits instead of narrowing (dashed "+" chip). */
  widen?: boolean;
  /** Search box in the option list. */
  search?: boolean;
  /** Only on these tabs. */
  tabs?: QueueTab[];
  opts?: Opt[];
};

export const MISMATCH_OPTS: Opt[] = [
  { value: 'ddx', label: 'Diagnosis' }, { value: 'ttx', label: 'Treatment' }, { value: 'both', label: 'Both' }, { value: 'none', label: 'No mismatch' },
];
export const DDX_OPTS: Opt[] = [
  { value: 'not_in_top5', label: 'Doctor picked none of AI top 5' },
  { value: 'picked_top1', label: 'Doctor picked AI #1' },
  { value: 'picked_2_5', label: 'Doctor picked AI #2–#5' },
  { value: 'by_name', label: 'Picked by typing the AI name' },
  { value: 'doctor_added', label: 'Doctor added own diagnosis' },
  { value: 'equivalent_not_picked', label: 'Equivalent suggested, not picked' },
  { value: 'no_ai', label: 'No AI diagnosis' },
];
export const TTX_OPTS: Opt[] = [
  { value: 'any_change', label: 'Any change to AI plan' },
  { value: 'dose_changed', label: 'Dose / frequency changed' },
  { value: 'not_used', label: 'AI medicine not used' },
  { value: 'added', label: 'Doctor added a medicine' },
  { value: 'exact_only', label: 'AI plan accepted exactly' },
  { value: 'no_ai', label: 'No AI treatment' },
];
export const AGE_OPTS: Opt[] = [{ value: 'lt5', label: 'Under 5' }, { value: '5to17', label: '5–17' }, { value: '18to59', label: '18–59' }, { value: '60plus', label: '60+' }];
export const GENDER_OPTS: Opt[] = [{ value: 'F', label: 'Female' }, { value: 'M', label: 'Male' }];
export const STATUS_OPTS: Opt[] = [{ value: 'pending', label: 'Not opened' }, { value: 'in_progress', label: 'Opened by someone' }];
export const DISCUSSED_OPTS: Opt[] = [{ value: '1', label: 'Yes' }, { value: '0', label: 'No' }];

/** Every queue filter, in the sheet's group order. Options that come from the server are filled in by the component. */
export const FILTERS: FilterDef[] = [
  { key: 'mismatch', label: 'Mismatch', group: 'AI outcome', primary: true, opts: MISMATCH_OPTS },
  { key: 'ddx', label: 'AI diagnosis', group: 'AI outcome', primary: true, opts: DDX_OPTS },
  { key: 'ttx', label: 'AI treatment', group: 'AI outcome', primary: true, opts: TTX_OPTS },
  { key: 'flag', label: 'Doctor flagged the AI', group: 'AI outcome' },
  { key: 'model', label: 'AI model', group: 'AI outcome' },
  { key: 'doctor', label: 'Doctor', group: 'People', primary: true, search: true },
  { key: 'reviewer', label: 'Annotated by', group: 'People', search: true },
  { key: 'specialty', label: 'Specialty', group: 'Patient' },
  { key: 'gender', label: 'Gender', group: 'Patient', opts: GENDER_OPTS },
  { key: 'age', label: 'Age', group: 'Patient', opts: AGE_OPTS },
  { key: 'dx', label: 'Diagnosis name', group: 'Names', text: 'e.g. gastritis' },
  { key: 'med', label: 'Medicine name', group: 'Names', text: 'e.g. cetirizine' },
  { key: 'status', label: 'Review status', group: 'Review', tabs: ['todo'], opts: STATUS_OPTS },
  { key: 'verdict', label: 'Verdict', group: 'Review', tabs: ['done', 'all'] },
  { key: 'discussed', label: 'Discussed with clinical team', group: 'Review', tabs: ['done', 'all'], opts: DISCUSSED_OPTS },
  { key: 'images', label: 'Has images', group: 'Visit', toggle: true },
  { key: 'followUp', label: 'Flagged by clinical team', group: 'Visit', toggle: true },
  { key: 'fu', label: 'Follow-up visits', group: 'Also show', toggle: true, widen: true },
  { key: 'nr', label: 'No doctor response', group: 'Also show', toggle: true, widen: true },
];
export const GROUPS: Group[] = ['AI outcome', 'People', 'Patient', 'Names', 'Review', 'Visit', 'Also show'];
export const FILTER = Object.fromEntries(FILTERS.map((f) => [f.key, f])) as Record<FilterKey, FilterDef>;

/** Does this filter apply on this tab? ("No mismatch" only exists on All visits.) */
export const applies = (f: FilterDef, tab: QueueTab) => !f.tabs || f.tabs.includes(tab);

/** Filters that are on (date, sort, search and patients are not filters here). */
export function activeFilters(q: QueueQuery, tab: QueueTab): FilterKey[] {
  return FILTERS.filter((f) => applies(f, tab) && q[f.key] !== undefined && q[f.key] !== '').map((f) => f.key);
}

/**
 * Switching tab drops the keys the new tab does not have, so no hidden filter keeps narrowing the list
 * (spec §7.3): status off To annotate, verdict / discussed on To annotate, mismatch=none off All visits.
 */
export function dropForTab(q: QueueQuery, tab: QueueTab): Partial<QueueQuery> {
  const patch: Partial<QueueQuery> = {};
  for (const f of FILTERS) if (!applies(f, tab) && q[f.key] !== undefined) patch[f.key] = undefined;
  if (q.mismatch === 'none' && tab !== 'all') patch.mismatch = undefined;
  return patch;
}

/** Clear all keeps the tab, the date window and the sort; everything else goes (search and patients too). */
export function clearedQuery(q: QueueQuery): QueueQuery {
  return { sort: q.sort, page: 1, limit: q.limit, from: q.from, to: q.to, range: q.range };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dm = (ymd: string) => `${Number(ymd.slice(8, 10))} ${MONTHS[Number(ymd.slice(5, 7)) - 1]}`;
/** "1 Dec – 11 Dec 2026" (the year once when both dates share it). */
export function rangeLabel(from?: string, to?: string): string {
  if (from && to) return from.slice(0, 4) === to.slice(0, 4) ? `${dm(from)} – ${dm(to)} ${to.slice(0, 4)}` : `${dm(from)} ${from.slice(0, 4)} – ${dm(to)} ${to.slice(0, 4)}`;
  if (from) return `Since ${dm(from)} ${from.slice(0, 4)}`;
  if (to) return `Up to ${dm(to)} ${to.slice(0, 4)}`;
  return 'All dates';
}

/** The Date button's text: a preset or month name when it matches, else the human range. */
export function dateLabel(q: QueueQuery, presets: { label: string; from: string; to?: string }[], months: { from: string; to: string; label: string }[] = []): string {
  if (q.range === 'all' && !q.from && !q.to) return 'All dates';
  const p = presets.find((x) => x.from === q.from && (x.to ?? undefined) === (q.to ?? undefined) && !q.range);
  if (p) return p.label;
  const m = months.find((x) => x.from === q.from && x.to === q.to);
  if (m) return m.label;
  return rangeLabel(q.from, q.to);
}

/** A valid custom range: both dates, From <= To. */
export const validRange = (from: string, to: string) => /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) && from <= to;

// ---------- Views (spec §4.5): presets + views saved by this user in this workspace (localStorage) ----------

/** A view: the tab, every filter except dates, and the date choice (relative presets by name, so they never freeze). */
export type SavedView = { name: string; tab: QueueTab; query: Partial<QueueQuery>; date: DateChoice };
const VIEW_KEYS: (keyof QueueQuery)[] = [...FILTERS.map((f) => f.key), 'population', 'q'];

export const COMMON_VIEWS: SavedView[] = [
  { name: 'AI missed, last 30 days', tab: 'all', query: { ddx: 'not_in_top5' }, date: { preset: '30' } },
  { name: 'Flagged by clinical team, all dates', tab: 'all', query: { followUp: '1' }, date: { dates: { range: 'all' } } },
  { name: 'Paediatric, this week', tab: 'todo', query: { population: 'paediatric' }, date: { preset: 'week' } },
  { name: 'Annotated by me, not discussed yet', tab: 'done', query: { discussed: '0' }, date: { dates: { range: 'all' } } },
];

/** The current view as a saveable view. `presetKey` = the relative date chip that is on, if any. */
export function toView(name: string, q: QueueQuery, tab: QueueTab, presetKey?: string): SavedView {
  const query: Partial<QueueQuery> = {};
  for (const k of VIEW_KEYS) if (q[k] !== undefined && q[k] !== '') (query as Record<string, unknown>)[k] = q[k];
  return { name: name.trim(), tab, query, date: choiceOf({ from: q.from, to: q.to, range: q.range }, presetKey) };
}

/** Opening a view replaces every filter (no merge), keeps the sort; relative dates are recomputed now. */
export function fromView(v: SavedView, q: QueueQuery, now = new Date()): { tab: QueueTab; query: QueueQuery } {
  const dates = datesOf(v.date, now) ?? {};
  return { tab: v.tab, query: { sort: q.sort, limit: q.limit, page: 1, ...v.query, from: dates.from, to: dates.to, range: dates.range } };
}

export const viewsKey = (userId: string | null | undefined, workspaceId: string) => `mismatch-views:${userId || 'anon'}:${workspaceId}`;
export function readViews(raw: string | null): SavedView[] {
  try {
    const a = JSON.parse(raw ?? '[]');
    return Array.isArray(a) ? a.filter((v) => v && typeof v.name === 'string' && v.name && ['todo', 'done', 'all'].includes(v.tab) && v.query && typeof v.query === 'object') : [];
  } catch { return []; }
}
