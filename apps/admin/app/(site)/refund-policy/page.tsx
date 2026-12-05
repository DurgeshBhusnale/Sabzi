import Link from 'next/link';
import { APP_NAME } from '@sabzi/shared/constants';

export const metadata = { title: 'Cancellation and refund policy' };

/** Membership payments (spec §9). Razorpay asks for this page before it activates live payments. */
export default function RefundPolicy() {
  return (
    <main className="mx-auto max-w-2xl p-md py-xxl leading-relaxed">
      <h1 className="font-heading text-[30px] leading-[34px]">Cancellation and refund policy</h1>
      <p className="text-sm text-text-secondary">December 2026</p>
      <ol className="mt-md flex list-decimal flex-col gap-sm pl-lg">
        <li>{`This policy covers ${APP_NAME} memberships paid online. Vegetables and fruit are paid to the vendor in person; ${APP_NAME} does not take that money.`}</li>
        <li>Memberships are not refundable once paid. A membership lasts for the period shown when you pay and does not renew on its own, so there is nothing to cancel.</li>
        <li>If you were charged twice or by mistake, contact us within 7 days. We will refund the extra charge to your original payment method within 5–7 working days.</li>
        <li>If we close your account for breaking our terms, the unused part of your membership is not refunded.</li>
      </ol>
      <p className="mt-md">
        Questions? <Link className="font-semibold text-accent" href="/contact">Contact us</Link>.
      </p>
    </main>
  );
}
