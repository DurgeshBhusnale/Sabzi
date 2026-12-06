import { IST_OFFSET_MINUTES, istHour } from '@sabzi/shared';
import { stopPhase, type TodayStop } from './arrival';

/** "08:00" or "08:00:00" → minutes after IST midnight. */
export const clockMinutes = (hhmm: string): number => {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** Minutes after IST midnight for an instant. */
export const istMinutes = (d: Date): number => {
  const m = (d.getUTCHours() * 60 + d.getUTCMinutes() + IST_OFFSET_MINUTES) % 1440;
  return m < 0 ? m + 1440 : m;
};

/** "I've arrived" shows from this many minutes before a stop's window. */
export const ARRIVE_LEAD_MINUTES = 30;

/**
 * The stop "I've arrived" is offered for on Home (spec §6.3): not skipped, not arrived yet, and its window opens
 * within 30 minutes or is open now. Never after the window ended (the arrive sheet still lists every stop).
 */
export function arriveStopFor(stops: TodayStop[], now: Date = new Date()): TodayStop | null {
  const m = istMinutes(now);
  return (
    stops.find(
      (s) => stopPhase(s, now) === 'upcoming' && m >= clockMinutes(s.windowStart) - ARRIVE_LEAD_MINUTES && m < clockMinutes(s.windowEnd),
    ) ?? null
  );
}

/** Evening deal card: from 4 PM IST, or once every stop is done. */
export const DEAL_FROM_HOUR_IST = 16;
export const dealOpen = (allDone: boolean, now: Date = new Date()) => allDone || istHour(now) >= DEAL_FROM_HOUR_IST;

export type AttentionKey = 'not_verified' | 'offline' | 'pending_actions' | 'unmarked' | 'orders_paused' | 'membership' | 'notifications_blocked';

/** Home shows one attention banner at a time, most important first; the rest sit behind "+n more" (spec §6.2). */
export const ATTENTION_ORDER: AttentionKey[] = ['not_verified', 'offline', 'pending_actions', 'unmarked', 'orders_paused', 'membership', 'notifications_blocked'];

export function attentionItems(flags: Partial<Record<AttentionKey, boolean>>): AttentionKey[] {
  return ATTENTION_ORDER.filter((k) => flags[k]);
}
