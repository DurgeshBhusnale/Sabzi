'use client';
import { useEffect, useRef, useState } from 'react';
import { APP_NAME } from '@sabzi/shared/constants';
import { checkoutReturnUrl, razorpayIds, type CheckoutResult } from '@sabzi/shared/membership';
import { loadCheckout, openCheckout, type CheckoutOptions } from '../lib/razorpay';

export type PayDeps = { load: () => Promise<void>; open: (o: CheckoutOptions) => Promise<CheckoutResult>; go: (url: string) => void };
const defaultDeps: PayDeps = { load: loadCheckout, open: openCheckout, go: (url) => window.location.assign(url) };

/**
 * /pay?order=order_… — the app opens this in a browser tab (spec §7). No login: the Razorpay order id is the only
 * input, the key comes from our own config, and the result goes back only to pheri://membership/return.
 */
export function PayView({ order, keyId, deps = defaultDeps }: { order: string; keyId: string; deps?: PayDeps }) {
  const valid = razorpayIds.order_id.safeParse(order).success;
  const [state, setState] = useState<'ready' | 'paying' | 'returning' | 'error'>('ready');
  const [back, setBack] = useState<string | null>(null);
  const started = useRef(false);

  const pay = async () => {
    setState('paying');
    try {
      await deps.load();
      const result = await deps.open({ key: keyId, orderId: order, name: APP_NAME, description: 'Membership' });
      const url = checkoutReturnUrl(result);
      setBack(url);
      setState('returning');
      deps.go(url);
    } catch {
      setState('error');
    }
  };

  useEffect(() => {
    if (!valid || !keyId || started.current) return;
    started.current = true;
    void pay();
  });

  let body: React.ReactNode;
  if (!valid) body = <h1 className="font-heading text-2xl">This payment link isn&apos;t valid</h1>;
  else if (!keyId) body = <h1 className="font-heading text-2xl">Payments aren&apos;t set up yet</h1>;
  else if (state === 'returning') {
    body = (
      <>
        <h1 className="font-heading text-2xl">Returning to the app…</h1>
        {back ? <a className="font-semibold text-accent" href={back}>Open the app</a> : null}
      </>
    );
  } else {
    body = (
      <>
        <h1 className="font-heading text-2xl">{`${APP_NAME} membership`}</h1>
        {state === 'error' ? <p className="text-error">Couldn&apos;t open the payment page. Check your internet and try again.</p> : null}
        <button type="button" onClick={pay} disabled={state === 'paying'} className="h-12 rounded-[10px] bg-primary px-lg font-semibold text-on-primary disabled:opacity-60">
          Pay now
        </button>
        <a className="text-sm text-text-secondary" href={checkoutReturnUrl({ status: 'cancelled' })}>Back to the app</a>
      </>
    );
  }
  return <main className="mx-auto flex min-h-dvh max-w-[28rem] flex-col items-center justify-center gap-md p-xl text-center">{body}</main>;
}
