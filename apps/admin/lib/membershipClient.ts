'use client';
import type { ConfirmPayment, MembershipStatus } from '@sabzi/shared/membership';
import { sb } from './supabase';

/** Membership calls for signed-in buyers and vendors (portal). Same edge functions as the app. */
export type MyPayment = {
  id: string;
  amount_paise: number;
  status: 'paid' | 'refunded';
  refunded_paise: number;
  paid_at: string;
  razorpay_payment_id: string | null;
  plan_name: string | null;
  starts_at: string | null;
  ends_at: string | null;
};
export type CreatedOrder = { key_id: string; order_id: string; amount_paise: number };

async function rpcCall<T>(name: string): Promise<T> {
  const { data, error } = await (sb().rpc as unknown as (n: string) => Promise<{ data: unknown; error: { message: string } | null }>)(name);
  if (error) throw new Error(error.message);
  return data as T;
}

/** Edge function errors carry {error: code}; surface the code as the message. */
async function invoke<T>(name: string, body: unknown): Promise<T> {
  const { data, error } = await sb().functions.invoke(name, { body: body as Record<string, unknown> });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const code = ctx && typeof ctx.json === 'function' ? ((await ctx.json().catch(() => null)) as { error?: string } | null)?.error : null;
    throw new Error(code ?? 'payment_failed');
  }
  return data as T;
}

export const membershipStatus = () => rpcCall<MembershipStatus>('membership_status');
export const myPayments = () => rpcCall<MyPayment[]>('my_payments');
export const createMembershipOrder = () => invoke<CreatedOrder>('payments-create-order', {});
export const confirmMembershipPayment = async (ids: ConfirmPayment) => (await invoke<{ result: 'activated' | 'already' }>('payments-confirm', ids)).result;
