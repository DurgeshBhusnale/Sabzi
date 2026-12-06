import { useState } from 'react';
import { istDateLabel, membershipBanner, type MemberRole, type MembershipStatus } from '@sabzi/shared';
import { Banner } from '../../ui';
import { en } from '../../i18n/en';
import { MembershipSheet } from './MembershipSheet';
import { useMembershipStatus } from './hooks';

/** Ending in ≤ 3 days, in grace, or ended (spec §7). Renew opens the sheet. Nothing otherwise. */
export function MembershipBanner({ status, role, now = new Date() }: { status: MembershipStatus | undefined; role: MemberRole; now?: Date }) {
  const [open, setOpen] = useState(false);
  if (!status) return null;
  const kind = membershipBanner(status, now);
  if (kind === 'none') return null;
  const m = en.membership;
  const message =
    kind === 'expiring' && status.ends_at ? m.bannerExpiring(istDateLabel(status.ends_at), role)
      : kind === 'grace' && status.grace_until ? m.grace(istDateLabel(status.grace_until), role)
        : m.bannerExpired(role);
  return (
    <>
      <Banner reveal={false} kind={kind === 'expired' ? 'error' : kind === 'grace' ? 'pending' : 'info'} testID="membership-banner" message={message} actionLabel={m.renew} onAction={() => setOpen(true)} />
      <MembershipSheet visible={open} role={role} onClose={() => setOpen(false)} onMember={() => setOpen(false)} />
    </>
  );
}

/** The banner for the signed-in user (vendor Today). */
export function MyMembershipBanner({ role }: { role: MemberRole }) {
  const q = useMembershipStatus();
  return <MembershipBanner status={q.data} role={role} />;
}
