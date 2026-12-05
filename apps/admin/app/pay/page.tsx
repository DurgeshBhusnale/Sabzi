import type { Metadata } from 'next';
import { PayView } from '../../components/PayView';

export const metadata: Metadata = { title: 'Membership payment', robots: { index: false, follow: false } };

/** Hosted Razorpay checkout for the app (spec §7). The key id is public but comes only from our own config. */
export default async function PayPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const order = typeof sp.order === 'string' ? sp.order : '';
  return <PayView order={order} keyId={process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID ?? ''} />;
}
