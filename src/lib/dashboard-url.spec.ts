import { describe, expect, it } from 'vitest';
import { DASH_DEFAULTS, dashNonDefault, dashUrl, readDashUrl } from './dashboard-url';

describe('dashboard url', () => {
  it('defaults leave the URL clean and keep other params', () => {
    expect(dashUrl('?program=NAS', DASH_DEFAULTS)).toBe('?program=NAS');
    expect(dashUrl('', DASH_DEFAULTS)).toBe('');
  });
  it('round-trips a full view', () => {
    const s = { ...DASH_DEFAULTS, period: '30', population: 'paediatric', followUps: 'include' as const, dxMatch: 'assisted' as const, grain: 'week' as const, tab: 'annotation' as const, flagKind: 'ttx' as const };
    const u = dashUrl('?program=TURN', s);
    expect(u).toBe('?program=TURN&period=30&pop=paediatric&fu=include&dx=assisted&grain=week&tab=annotation&flag=ttx');
    expect({ ...DASH_DEFAULTS, ...readDashUrl(u) }).toEqual(s);
  });
  it('custom period carries its dates', () => {
    const u = dashUrl('', { ...DASH_DEFAULTS, period: 'custom', from: '2026-12-01', to: '2026-12-11' });
    expect(u).toBe('?period=custom&from=2026-12-01&to=2026-12-11');
    expect(readDashUrl(u)).toEqual({ period: 'custom', from: '2026-12-01', to: '2026-12-11' });
  });
  it('a URL without dashboard keys is null (storage fills it); junk values are ignored', () => {
    expect(readDashUrl('?program=NAS')).toBeNull();
    expect(readDashUrl('?period=forever&tab=nope&pop=x&from=2026-12-01')).toEqual({});
  });
  it('non-default filters', () => {
    expect(Object.values(dashNonDefault(DASH_DEFAULTS)).some(Boolean)).toBe(false);
    expect(dashNonDefault({ ...DASH_DEFAULTS, population: 'adult' }).population).toBe(true);
  });
});
