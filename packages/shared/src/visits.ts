import { addDays, formatIstTime, formatTimeWindow, istHour, toIstDate } from './format.ts';

/**
 * Visit slots: a vendor's scheduled visit to a society (stop + date). Labels and the delivery-marking window,
 * shared by orders (buyer checkout, vendor Orders tab, admin Orders). Moved out of the retired request flow.
 */

export type MissReason = 'buyer_not_there' | 'vendor_unavailable' | 'other';

/** Morning before 12:00 IST, afternoon before 16:00, evening after. */
export function dayPart(slotStart: string | Date): 'morning' | 'afternoon' | 'evening' {
  const h = istHour(typeof slotStart === 'string' ? new Date(slotStart) : slotStart);
  if (h < 12) return 'morning';
  if (h < 16) return 'afternoon';
  return 'evening';
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function dayWord(isoDate: string, now: Date): string {
  const today = toIstDate(now);
  if (isoDate === today) return 'Today';
  if (isoDate === addDays(today, 1)) return 'Tomorrow';
  return WEEKDAYS[new Date(`${isoDate}T00:00:00Z`).getUTCDay()]!;
}

const asDate = (d: string | Date) => (typeof d === 'string' ? new Date(d) : d);

/** "Today evening", "Tomorrow morning", "Sunday morning" */
export function slotDayLabel(slotStart: string | Date, now: Date = new Date()): string {
  const d = asDate(slotStart);
  return `${dayWord(toIstDate(d), now)} ${dayPart(d)}`;
}

/** For sentences: "tomorrow morning", "this evening", "Sunday morning" */
export function slotPhrase(slotStart: string | Date, now: Date = new Date()): string {
  const d = asDate(slotStart);
  const word = dayWord(toIstDate(d), now);
  if (word === 'Today') return `this ${dayPart(d)}`;
  if (word === 'Tomorrow') return `tomorrow ${dayPart(d)}`;
  return `${word} ${dayPart(d)}`;
}

function istClock(d: Date): string {
  const ist = new Date(d.getTime() + 330 * 60_000);
  return `${String(ist.getUTCHours()).padStart(2, '0')}:${String(ist.getUTCMinutes()).padStart(2, '0')}`;
}

/** "8:00–8:45 AM" from the slot's UTC timestamps */
export function slotWindowLabel(slotStart: string | Date, slotEnd: string | Date): string {
  return formatTimeWindow(istClock(asDate(slotStart)), istClock(asDate(slotEnd)));
}

/** "1:00 PM today", "10:30 PM tonight", "10:30 PM tomorrow", "10:30 PM Saturday" */
export function cutoffPhrase(cutoff: string | Date, now: Date = new Date()): string {
  const c = asDate(cutoff);
  const time = formatIstTime(c);
  const word = dayWord(toIstDate(c), now);
  if (word === 'Today') return `${time} ${istHour(c) >= 18 ? 'tonight' : 'today'}`;
  return `${time} ${word === 'Tomorrow' ? 'tomorrow' : word}`;
}

/** One of the vendor's next visits still open for orders (`order_slots`). */
export type VisitSlot = {
  stop_id: string;
  date: string;
  window_start: string;
  window_end: string;
  gate_name: string;
  slot_start: string;
  slot_end?: string;
  cutoff_at: string;
};

/** End of the day after the visit, IST (same rule as public.delivery_deadline). */
export function deliveryDeadline(slotStart: string | Date): Date {
  const d = toIstDate(asDate(slotStart));
  return new Date(`${addDays(d, 2)}T00:00:00+05:30`);
}

/** Marking opens this long before the visit starts (same rule as public.mark_order_delivery). */
export const MARK_OPENS_BEFORE_MS = 30 * 60_000;

/** When the vendor can start marking a visit's orders. */
export const markOpensAt = (slotStart: string): Date => new Date(Date.parse(slotStart) - MARK_OPENS_BEFORE_MS);

/**
 * Delivered / Not delivered can be marked from 30 min before the visit until the end of the next day (IST).
 * After an undo the order stays markable until `markUntil` (24 h from the undo) if that is later.
 */
export function canMarkDelivery(slotStart: string, now: Date = new Date(), markUntil?: string | null): boolean {
  const t = now.getTime();
  const closes = Math.max(deliveryDeadline(slotStart).getTime(), markUntil ? Date.parse(markUntil) : 0);
  return t >= markOpensAt(slotStart).getTime() && t < closes;
}
