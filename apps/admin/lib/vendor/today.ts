import { LIMITS } from '@sabzi/shared/constants';

/** One row of my_stops_today (the vendor's stops today with what happened at each gate). */
export type StopRow = {
  stop_id: string; gate_id: string; gate_name: string; society_name: string; window_start: string; window_end: string;
  followers: number; skipped: boolean; arrived_at: string | null; left_at: string | null; leaving_at: string | null;
};
export type StopPhase = 'upcoming' | 'at_gate' | 'leaving_soon' | 'left' | 'skipped';

/** Same rules as the app's Today timeline: arrival counts for `LIMITS.atGateHours` unless he tapped "I've left". */
export function stopPhase(s: StopRow, now: Date = new Date()): StopPhase {
  if (s.skipped) return 'skipped';
  if (!s.arrived_at) return 'upcoming';
  const live = !s.left_at && now.getTime() - Date.parse(s.arrived_at) < LIMITS.atGateHours * 3_600_000;
  if (!live) return 'left';
  return s.leaving_at && Date.parse(s.leaving_at) >= Date.parse(s.arrived_at) ? 'leaving_soon' : 'at_gate';
}
export const PHASE_LABEL: Record<StopPhase, string> = { upcoming: 'Coming up', at_gate: 'At the gate', leaving_soon: 'Leaving soon', left: 'Done', skipped: 'Skipped today' };

export const allStopsDone = (stops: StopRow[], now: Date = new Date()) => stops.length > 0 && stops.every((s) => ['left', 'skipped'].includes(stopPhase(s, now)));

export type NextAction = 'orders' | 'set_menu' | 'next_stop' | 'done';
export function nextAction(o: { published: boolean; newOrders: number; done: boolean }): NextAction {
  if (o.newOrders > 0) return 'orders';
  if (!o.published) return 'set_menu';
  if (o.done) return 'done';
  return 'next_stop';
}
