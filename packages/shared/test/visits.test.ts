import { describe, expect, it } from 'vitest';
import { canMarkDelivery, cutoffPhrase, dayPart, slotDayLabel, slotPhrase, slotWindowLabel } from '../src/visits.ts';

// 21 Nov 2026 is a Saturday. 08:00 IST = 02:30Z, 18:00 IST = 12:30Z.
const morning = new Date('2026-11-21T03:30:00Z'); // 09:00 IST Sat

describe('slot labels', () => {
  it('day part by IST start', () => {
    expect(dayPart('2026-11-21T02:30:00Z')).toBe('morning');
    expect(dayPart('2026-11-21T08:30:00Z')).toBe('afternoon'); // 14:00
    expect(dayPart('2026-11-21T12:30:00Z')).toBe('evening');
  });
  it('today / tomorrow / weekday', () => {
    expect(slotDayLabel('2026-11-21T12:30:00Z', morning)).toBe('Today evening');
    expect(slotDayLabel('2026-11-22T02:30:00Z', morning)).toBe('Tomorrow morning');
    expect(slotDayLabel('2026-11-23T02:30:00Z', morning)).toBe('Monday morning');
    expect(slotPhrase('2026-11-21T12:30:00Z', morning)).toBe('this evening');
    expect(slotPhrase('2026-11-22T02:30:00Z', morning)).toBe('tomorrow morning');
  });
  it('time window in IST', () => {
    expect(slotWindowLabel('2026-11-22T02:30:00Z', '2026-11-22T03:15:00Z')).toBe('8:00–8:45 AM');
  });
  it('cutoff phrase: 5 h before an evening slot, 10:30 PM the night before a morning slot', () => {
    expect(cutoffPhrase('2026-11-21T07:30:00Z', morning)).toBe('1:00 PM today');
    expect(cutoffPhrase('2026-11-21T17:00:00Z', morning)).toBe('10:30 PM tonight');
    expect(cutoffPhrase('2026-11-22T17:00:00Z', morning)).toBe('10:30 PM tomorrow');
  });
});

describe('delivery window', () => {
  const during = new Date('2026-11-22T03:00:00Z');
  it('can be marked from 30 minutes before the visit until the end of the next day', () => {
    expect(canMarkDelivery('2026-11-22T02:30:00Z', new Date('2026-11-22T01:00:00Z'))).toBe(false);
    expect(canMarkDelivery('2026-11-22T02:30:00Z', new Date('2026-11-22T01:55:00Z'))).toBe(false); // 35 min before
    expect(canMarkDelivery('2026-11-22T02:30:00Z', new Date('2026-11-22T02:00:00Z'))).toBe(true); // 30 min before
    expect(canMarkDelivery('2026-11-22T02:30:00Z', during)).toBe(true);
    expect(canMarkDelivery('2026-11-22T02:30:00Z', new Date('2026-11-23T18:29:00Z'))).toBe(true);
    expect(canMarkDelivery('2026-11-22T02:30:00Z', new Date('2026-11-23T18:31:00Z'))).toBe(false);
  });
  it('after an undo it stays open until mark_until', () => {
    expect(canMarkDelivery('2026-11-22T02:30:00Z', new Date('2026-11-24T05:00:00Z'), '2026-11-24T10:00:00Z')).toBe(true);
    expect(canMarkDelivery('2026-11-22T02:30:00Z', new Date('2026-11-24T11:00:00Z'), '2026-11-24T10:00:00Z')).toBe(false);
  });
});
