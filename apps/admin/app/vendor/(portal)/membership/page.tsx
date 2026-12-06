'use client';
import { MembershipView } from '../../../../components/vendor/MembershipView';
import { confirmMembershipPayment, createMembershipOrder, membershipStatus, myPayments } from '../../../../lib/membershipClient';
import { loadCheckout, openCheckout } from '../../../../lib/razorpay';

/** Vendor portal → Membership (spec §8). */
export default function MembershipPage() {
  return (
    <MembershipView
      deps={{
        status: membershipStatus,
        payments: myPayments,
        createOrder: createMembershipOrder,
        open: async (o) => {
          await loadCheckout();
          return openCheckout(o);
        },
        confirm: confirmMembershipPayment,
      }}
    />
  );
}
