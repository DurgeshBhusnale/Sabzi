import type { AnswerOrderInput, MissReason, OrderDetail, OrderSummary, PlaceOrderInput, VendorOrder } from '@sabzi/shared';
import { getSupabase, type Client } from '../../lib/supabase';
import { raise } from '../../lib/errors';
import { track } from '../../lib/analytics';

/** Orders (spec §5.1). Every write is one RPC; the database enforces the rules. */
export const orderKeys = {
  all: ['orders'] as const,
  mine: ['orders', 'mine'] as const,
  detail: (id: string) => ['orders', 'detail', id] as const,
  vendor: ['orders', 'vendor'] as const,
};

export type PlaceOrderResult = { order_id: string; number: string; status: 'placed' };

/**
 * Place an order. `clientId` must stay the same for retries of the same cart submit (double tap, weak network),
 * so the server returns the same order instead of creating a second one.
 */
export async function placeOrder(input: PlaceOrderInput, clientId: string, c: Client = getSupabase()): Promise<PlaceOrderResult> {
  const { data, error } = await c.rpc('place_order', {
    p_vendor_id: input.vendor_id,
    p_society_id: input.society_id,
    p_stop_id: input.stop_id,
    p_date: input.date,
    p_fulfilment: input.fulfilment,
    p_items: input.items.map((l) => ({ item_id: l.item_id, qty: l.qty })),
    p_note: input.note?.trim() || undefined,
    p_client_id: clientId,
  });
  if (error) raise(error);
  return data as unknown as PlaceOrderResult;
}

export async function cancelOrder(orderId: string, c: Client = getSupabase()): Promise<void> {
  const { error } = await c.rpc('cancel_order', { p_order_id: orderId });
  if (error) raise(error);
  track('order_cancelled', { order_id: orderId });
}

export async function respondToPrice(orderId: string, accept: boolean, c: Client = getSupabase()): Promise<void> {
  const { error } = await c.rpc('respond_to_price', { p_order_id: orderId, p_accept: accept });
  if (error) raise(error);
  track('price_change_answered', { order_id: orderId, accepted: accept });
}

export async function myOrders(c: Client = getSupabase()): Promise<OrderSummary[]> {
  const { data, error } = await c.rpc('my_orders');
  if (error) raise(error);
  return (data ?? []) as unknown as OrderSummary[];
}

export async function orderDetail(orderId: string, c: Client = getSupabase()): Promise<OrderDetail> {
  const { data, error } = await c.rpc('order_detail', { p_order_id: orderId });
  if (error) raise(error);
  return data as unknown as OrderDetail;
}

export async function reportOrderNotReceived(orderId: string, c: Client = getSupabase()): Promise<void> {
  const { error } = await c.rpc('report_order_not_received', { p_order_id: orderId });
  if (error) raise(error);
  track('order_not_received_reported', { order_id: orderId });
}

// ---------------------------------------------------------------- vendor
export async function vendorOrders(range: { from?: string; to?: string } = {}, c: Client = getSupabase()): Promise<VendorOrder[]> {
  const { data, error } = await c.rpc('vendor_orders', { p_from: range.from ?? undefined, p_to: range.to ?? undefined });
  if (error) raise(error);
  return (data ?? []) as unknown as VendorOrder[];
}

export async function answerOrder(a: AnswerOrderInput, c: Client = getSupabase()): Promise<{ status: string }> {
  const { data, error } = await c.rpc('answer_order', {
    p_order_id: a.order_id,
    p_action: a.action,
    p_note: a.note?.trim() || undefined,
    p_prices: a.prices ?? undefined,
  });
  if (error) raise(error);
  track('order_answered', { order_id: a.order_id, action: a.action, repriced_lines: a.prices?.length ?? 0, has_note: !!a.note?.trim() });
  return data as unknown as { status: string };
}

export async function markOrderDelivery(
  orderIds: string[],
  outcome: 'delivered' | 'not_delivered' | 'reset',
  opts: { reason?: MissReason; finalAmount?: number } = {},
  c: Client = getSupabase(),
): Promise<number> {
  const { data, error } = await c.rpc('mark_order_delivery', {
    p_order_ids: orderIds,
    p_outcome: outcome,
    p_reason: opts.reason ?? undefined,
    p_final_amount: opts.finalAmount ?? undefined,
  });
  if (error) raise(error);
  track('order_delivery_marked', { outcome, orders: orderIds.length, changed: Number(data) || 0, reason: opts.reason ?? null, final_amount_changed: opts.finalAmount != null });
  return data as number;
}
