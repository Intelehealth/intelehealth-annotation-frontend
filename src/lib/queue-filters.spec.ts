import { describe, expect, it } from 'vitest';
import { activeFilters, clearedQuery, COMMON_VIEWS, dateLabel, dropForTab, fromView, rangeLabel, readViews, toView, validRange } from './queue-filters';

const presets = [{ label: 'Today', from: '2026-12-11' }, { label: 'Last working day', from: '2026-12-10', to: '2026-12-10' }, { label: 'Last 7 days', from: '2026-12-05' }];

describe('queue filters', () => {
  it('dates, sort, search and patients are not filters (an untouched queue shows none)', () => {
    expect(activeFilters({ from: '2026-12-11', sort: 'newest', page: 1 }, 'todo')).toEqual([]);
    expect(activeFilters({ from: '2026-12-11', range: 'all', q: 'x', population: 'paediatric' }, 'all')).toEqual([]);
    expect(activeFilters({ mismatch: 'ddx', gender: 'F', fu: '1' }, 'todo')).toEqual(['mismatch', 'gender', 'fu']);
  });
  it('a tab-only filter on another tab is not active', () => {
    expect(activeFilters({ status: 'in_progress', verdict: 'neither' }, 'todo')).toEqual(['status']);
    expect(activeFilters({ status: 'in_progress', verdict: 'neither' }, 'done')).toEqual(['verdict']);
  });
  it('switching tab drops the keys the new tab does not have', () => {
    expect(dropForTab({ status: 'in_progress', gender: 'F' }, 'done')).toEqual({ status: undefined });
    expect(dropForTab({ verdict: 'neither', discussed: '1' }, 'todo')).toEqual({ verdict: undefined, discussed: undefined });
    expect(dropForTab({ mismatch: 'none' }, 'todo')).toEqual({ mismatch: undefined });
    expect(dropForTab({ mismatch: 'none' }, 'all')).toEqual({});
  });
  it('clear all keeps tab-independent date and sort only', () => {
    expect(clearedQuery({ from: '2026-12-01', to: '2026-12-11', sort: 'missed', gender: 'F', q: 'x', population: 'general', limit: 25, page: 3 }))
      .toEqual({ from: '2026-12-01', to: '2026-12-11', range: undefined, sort: 'missed', page: 1, limit: 25 });
  });
  it('human date labels, never ISO', () => {
    expect(rangeLabel('2026-12-01', '2026-12-11')).toBe('1 Dec – 11 Dec 2026');
    expect(rangeLabel('2025-12-20', '2026-01-05')).toBe('20 Dec 2025 – 5 Jan 2026');
    expect(dateLabel({ from: '2026-12-11' }, presets)).toBe('Today');
    expect(dateLabel({ from: '2026-12-10', to: '2026-12-10' }, presets)).toBe('Last working day');
    expect(dateLabel({ range: 'all' }, presets)).toBe('All dates');
    expect(dateLabel({ from: '2026-11-01', to: '2026-11-30' }, presets, [{ from: '2026-11-01', to: '2026-11-30', label: 'Nov 2026' }])).toBe('Nov 2026');
    expect(dateLabel({ from: '2026-12-01', to: '2026-12-11' }, presets)).toBe('1 Dec – 11 Dec 2026');
  });
  it('custom range needs both dates in order', () => {
    expect(validRange('2026-12-01', '2026-12-11')).toBe(true);
    expect(validRange('2026-12-11', '2026-12-01')).toBe(false);
    expect(validRange('2026-12-01', '')).toBe(false);
  });
  it('views: relative dates by name, opening replaces filters and keeps sort', () => {
    const v = toView(' Mine ', { gender: 'F', from: '2026-12-05', sort: 'missed', page: 4 }, 'all', '7');
    expect(v).toEqual({ name: 'Mine', tab: 'all', query: { gender: 'F' }, date: { preset: '7' } });
    const now = new Date('2026-12-20T06:00:00Z');
    expect(fromView(v, { sort: 'oldest', ddx: 'no_ai', limit: 25 }, now)).toEqual({ tab: 'all', query: { sort: 'oldest', limit: 25, page: 1, gender: 'F', from: '2026-12-14', to: undefined, range: undefined } });
    expect(fromView(COMMON_VIEWS[1], {}, now).query).toMatchObject({ followUp: '1', range: 'all' });
    expect(readViews('[{"name":"x","tab":"all","query":{},"date":{"preset":"7"}},{"bad":1}]')).toHaveLength(1);
    expect(readViews('nope')).toEqual([]);
  });
});
