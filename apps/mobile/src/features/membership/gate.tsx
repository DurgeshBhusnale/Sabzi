import { useRef, useState } from 'react';
import type { MemberRole } from '@sabzi/shared';
import { MembershipSheet } from './MembershipSheet';
import { useMembershipStatus } from './hooks';

/**
 * Gate for Place order / Publish (spec §7). The server is the real gate (membership_required);
 * this only saves a round trip and gives the sheet. `openFor(retry)` shows the sheet and runs
 * `retry` once a payment has made them a member.
 */
export function useMembershipGate(role: MemberRole) {
  const q = useMembershipStatus();
  const [open, setOpen] = useState(false);
  const retry = useRef<(() => void) | null>(null);
  const s = q.data;
  const blocked = !!s && s.required && !s.active;
  const openFor = (action: () => void) => {
    retry.current = action;
    setOpen(true);
  };
  const sheet = (
    <MembershipSheet
      visible={open}
      role={role}
      onClose={() => {
        retry.current = null;
        setOpen(false);
      }}
      onMember={() => {
        const r = retry.current;
        retry.current = null;
        setOpen(false);
        r?.();
      }}
    />
  );
  return { blocked, openFor, sheet, refetch: q.refetch };
}
