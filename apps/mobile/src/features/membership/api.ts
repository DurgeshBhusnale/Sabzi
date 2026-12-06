import type { ConfirmPayment, MembershipStatus } from '@sabzi/shared';
import { getSupabase, type Client } from '../../lib/supabase';
import { raise } from '../../lib/errors';

/** Membership calls (spec docs/superpowers/specs/2026-12-05-membership-payments-design.md §7). */
export const membershipKeys = { all: ['membership'] as const, status: ['membership', 'status'] as const, payments: ['membership', 'payments'] as const };

export type MyPayment = {
  id: string;
  role: 'buyer' | 'vendor';
  amount_paise: number;
  currency: string;
  status: 'paid' | 'refunded';
  refunded_paise: number;
  paid_at: string;
  razorpay_payment_id: string | null;
  plan_name: string | null;
  starts_at: string | null;
  ends_at: string | null;
};
export type CreatedOrder = { key_id: string; order_id: string; amount_paise: number };

export async function membershipStatus(c: Client = getSupabase()): Promise<MembershipStatus> {
  const { data, error } = await c.rpc('membership_status');
  if (error) raise(error);
  return data as unknown as MembershipStatus;
}

export async function myPayments(c: Client = getSupabase()): Promise<MyPayment[]> {
  const { data, error } = await c.rpc('my_payments');
  if (error) raise(error);
  return (data ?? []) as unknown as MyPayment[];
}

/** Edge function errors carry {error: code}; the code becomes the Error message (mapped by toAppError). */
async function invoke<T>(name: string, body: Record<string, unknown>, c: Client): Promise<T> {
  const { data, error } = await c.functions.invoke(name, { body });
  if (error) {
    const ctx = (error as { context?: { json?: () => Promise<unknown> } }).context;
    const parsed = (await ctx?.json?.().catch(() => null)) as { error?: string } | null;
    throw new Error(parsed?.error ?? 'unknown');
  }
  return data as T;
}

export const createMembershipOrder = (c: Client = getSupabase()) => invoke<CreatedOrder>('payments-create-order', {}, c);

export async function confirmMembershipPayment(ids: ConfirmPayment, c: Client = getSupabase()): Promise<'activated' | 'already'> {
  return (await invoke<{ result: 'activated' | 'already' }>('payments-confirm', ids, c)).result;
}
