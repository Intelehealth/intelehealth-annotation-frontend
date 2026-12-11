/**
 * Filters v1 §6: the AI Dashboard's view lives in the URL (shareable, opens in a new tab, Back returns to it):
 * ?program=NAS&period=30&pop=paediatric&fu=include&dx=assisted&grain=week&tab=diagnosis&flag=ttx (custom
 * period: period=custom&from=&to=). Defaults are left out. URL > this tab's saved state (PR #68) > defaults.
 */
export type DashTab = 'overview' | 'diagnosis' | 'treatment' | 'doctors' | 'tat' | 'orders' | 'annotation';
export type DashState = {
  period: string; from?: string; to?: string; population: string; grain: 'day' | 'week' | 'month';
  followUps: 'exclude' | 'include'; dxMatch: 'clicked' | 'assisted'; tab: DashTab; flagKind: 'ddx' | 'ttx' | null;
};
export const DASH_DEFAULTS: DashState = { period: '7', population: '', grain: 'day', followUps: 'exclude', dxMatch: 'clicked', tab: 'overview', flagKind: null };
const PERIODS = ['today', 'yesterday', 'week', 'month', 'quarter', 'year', '7', '30', 'all', 'custom'];
const TABS: DashTab[] = ['overview', 'diagnosis', 'treatment', 'doctors', 'tat', 'orders', 'annotation'];
export const DASH_URL_KEYS = ['period', 'from', 'to', 'pop', 'fu', 'dx', 'grain', 'tab', 'flag'] as const;
const ymd = (s: string | null) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined);

/** The dashboard view in a URL, or null when the URL holds none of its keys. Invalid values are ignored. */
export function readDashUrl(search: string): Partial<DashState> | null {
  const p = new URLSearchParams(search);
  if (!DASH_URL_KEYS.some((k) => p.has(k))) return null;
  const out: Partial<DashState> = {};
  const period = p.get('period');
  if (period && PERIODS.includes(period)) out.period = period;
  if (out.period === 'custom') { out.from = ymd(p.get('from')); out.to = ymd(p.get('to')); }
  const pop = p.get('pop');
  if (pop === 'paediatric' || pop === 'adult') out.population = pop;
  const g = p.get('grain');
  if (g === 'week' || g === 'month' || g === 'day') out.grain = g;
  if (p.get('fu') === 'include') out.followUps = 'include';
  if (p.get('dx') === 'assisted') out.dxMatch = 'assisted';
  const t = p.get('tab') as DashTab | null;
  if (t && TABS.includes(t)) out.tab = t;
  const f = p.get('flag');
  if (f === 'ddx' || f === 'ttx') out.flagKind = f;
  return out;
}

/** `?…` for this view: other params kept (program), dashboard keys replaced, defaults left out. */
export function dashUrl(search: string, s: DashState): string {
  const p = new URLSearchParams(search);
  for (const k of DASH_URL_KEYS) p.delete(k);
  if (s.period !== DASH_DEFAULTS.period) p.set('period', s.period);
  if (s.period === 'custom') { if (s.from) p.set('from', s.from); if (s.to) p.set('to', s.to); }
  if (s.population) p.set('pop', s.population);
  if (s.followUps !== DASH_DEFAULTS.followUps) p.set('fu', s.followUps);
  if (s.dxMatch !== DASH_DEFAULTS.dxMatch) p.set('dx', s.dxMatch);
  if (s.grain !== DASH_DEFAULTS.grain) p.set('grain', s.grain);
  if (s.tab !== DASH_DEFAULTS.tab) p.set('tab', s.tab);
  if (s.flagKind) p.set('flag', s.flagKind);
  const out = p.toString();
  return out ? `?${out}` : '';
}

/** Filters that differ from the default (period, patients, follow-ups, AI Dx): drives the tint and Reset. */
export const dashNonDefault = (s: DashState) => ({
  period: s.period !== DASH_DEFAULTS.period, population: !!s.population, followUps: s.followUps !== DASH_DEFAULTS.followUps, dxMatch: s.dxMatch !== DASH_DEFAULTS.dxMatch,
});
