import { istDateLabel, type CheckoutResult, type MemberRole, type MembershipStatus } from '@sabzi/shared';
import { en } from '../../i18n/en';

export type PayState = 'idle' | 'creating' | 'paying' | 'confirming' | 'success' | 'failed' | 'cancelled' | 'offline' | 'error';
export type PayEvent =
  | { type: 'start' }
  | { type: 'created' }
  | { type: 'result'; result: CheckoutResult }
  | { type: 'confirmed' }
  | { type: 'confirmFailed' }
  | { type: 'statusActive' }
  | { type: 'offline' }
  | { type: 'error' }
  | { type: 'reset' };

const busy = (s: PayState) => s === 'creating' || s === 'paying' || s === 'confirming';

export function payReducer(s: PayState, e: PayEvent): PayState {
  switch (e.type) {
    case 'start':
      return busy(s) ? s : 'creating';
    case 'created':
      return s === 'creating' ? 'paying' : s;
    case 'result':
      if (s !== 'paying') return s;
      return e.result.status === 'success' ? 'confirming' : e.result.status === 'cancelled' ? 'cancelled' : 'failed';
    case 'confirmed':
      return s === 'confirming' ? 'success' : s;
    case 'confirmFailed':
      return s === 'confirming' ? 'failed' : s;
    case 'statusActive':
      return s === 'cancelled' || s === 'failed' || s === 'confirming' ? 'success' : s;
    case 'offline':
      return s === 'creating' ? 'offline' : s;
    case 'error':
      return s === 'creating' ? 'error' : s;
    case 'reset':
      return 'idle';
  }
}

/** Did a new paid period land since `before`? (A renewal moves ends_at later; anything else becoming paid is new.) */
export function membershipAdvanced(before: MembershipStatus | undefined, after: MembershipStatus): boolean {
  if (!after.active || after.source !== 'paid' || !after.ends_at) return false;
  if (!before || before.source !== 'paid' || !before.ends_at) return true;
  return new Date(after.ends_at).getTime() > new Date(before.ends_at).getTime();
}

export function statusLine(s: MembershipStatus, role: MemberRole): string {
  const m = en.membership;
  if (s.active && s.source === 'paid' && s.ends_at) return m.memberUntil(istDateLabel(s.ends_at));
  if (s.active && s.source === 'grace' && s.grace_until) return m.grace(istDateLabel(s.grace_until), role);
  if (s.active && s.source === 'trial' && s.ends_at) return m.trial(istDateLabel(s.ends_at));
  if (s.active && s.source === 'free_until' && s.ends_at) return m.freeUntil(istDateLabel(s.ends_at));
  return s.required ? m.notMemberRequired(role) : m.notMember;
}
