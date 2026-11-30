import { describe, expect, it } from 'vitest';
import { choiceOf, dateMemoryKey, datesOf, defaultDates, presetDates } from './date-memory';

// Mon 30 Nov 2026, 10:00 IST
const now = new Date('2026-11-30T04:30:00Z');

describe('date memory (#54)', () => {
  it('defaults to Today (IST)', () => {
    expect(defaultDates(now)).toEqual({ from: '2026-11-30' });
    // 23:30 UTC on 30 Nov is already 1 Dec in IST
    expect(defaultDates(new Date('2026-11-30T19:00:00Z'))).toEqual({ from: '2026-12-01' });
  });
  it('computes the relative presets', () => {
    expect(presetDates('7', now)).toEqual({ from: '2026-11-24' });
    expect(presetDates('30', now)).toEqual({ from: '2026-11-01' });
    expect(presetDates('month', now)).toEqual({ from: '2026-11-01' });
    expect(presetDates('week', new Date('2026-12-03T04:30:00Z'))).toEqual({ from: '2026-11-30' }); // Thu -> Mon
  });
  it('remembers a relative chip by name, so it moves with the clock', () => {
    const c = choiceOf({ from: '2026-11-24' }, '7');
    expect(c).toEqual({ preset: '7' });
    expect(datesOf(JSON.parse(JSON.stringify(c)), new Date('2026-12-05T04:30:00Z'))).toEqual({ from: '2026-11-29' });
  });
  it('remembers a month, the last working day, All dates or a custom range as dates', () => {
    expect(datesOf(choiceOf({ from: '2026-10-01', to: '2026-10-31' }))).toEqual({ from: '2026-10-01', to: '2026-10-31', range: undefined });
    expect(datesOf(choiceOf({ from: '2026-11-28', to: '2026-11-28' }, 'lastday'))).toEqual({ from: '2026-11-28', to: '2026-11-28', range: undefined });
    expect(datesOf(choiceOf({ range: 'all' }))).toEqual({ from: undefined, to: undefined, range: 'all' });
  });
  it('ignores missing or broken memory', () => {
    expect(datesOf(null)).toBeNull();
    expect(datesOf({ preset: 'yesterday' })).toBeNull();
    expect(datesOf({ dates: {} })).toBeNull();
  });
  it('is kept per login', () => {
    expect(dateMemoryKey('u1')).not.toBe(dateMemoryKey('u2'));
  });
});
