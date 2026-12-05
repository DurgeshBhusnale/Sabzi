import { answerOrder, cancelOrder, markOrderDelivery, placeOrder } from '../src/features/orders/api';
import { saveAddress } from '../src/features/address/api';
import { shopSearch } from '../src/features/shop/api';
import type { Client } from '../src/lib/supabase';
import { AppErrorException } from '../src/lib/errors';
import { setAnalyticsSink } from '../src/lib/analytics';

function fakeClient(result: { data?: unknown; error?: { message: string } | null } = {}) {
  const rpc = jest.fn(async () => ({ data: result.data ?? null, error: result.error ?? null }));
  return { rpc } as unknown as Client & { rpc: jest.Mock };
}
const order = {
  vendor_id: '10000000-0000-4000-8000-000000000001',
  society_id: '40000000-0000-4000-8000-000000000001',
  stop_id: '60000000-0000-4000-8000-000000000001',
  date: '2026-11-30',
  fulfilment: 'door' as const,
  items: [{ item_id: '70000000-0000-4000-8000-000000000001', unit: 'kg' as const, qty: 1.5 }],
  note: '  Ring the bell ',
};

describe('orders api', () => {
  const events: string[] = [];
  beforeAll(() => setAnalyticsSink((e) => events.push(e)));

  it('place_order sends the cart with the same client_id on retry (checkout tracks order_placed)', async () => {
    const c = fakeClient({ data: { order_id: 'o1', number: 'K7Q2M9', status: 'placed' } });
    await placeOrder(order, 'client-1', c);
    await placeOrder(order, 'client-1', c);
    expect(c.rpc).toHaveBeenNthCalledWith(1, 'place_order', {
      p_vendor_id: order.vendor_id,
      p_society_id: order.society_id,
      p_stop_id: order.stop_id,
      p_date: '2026-11-30',
      p_fulfilment: 'door',
      p_items: [{ item_id: '70000000-0000-4000-8000-000000000001', qty: 1.5 }],
      p_note: 'Ring the bell',
      p_client_id: 'client-1',
    });
    expect((c.rpc.mock.calls[1] as unknown[])[1]).toMatchObject({ p_client_id: 'client-1' });
    // order_placed is tracked by the checkout screen, which knows the total and the visit (one event per order).
    expect(events).not.toContain('order_placed');
  });

  it('server error codes become friendly app errors', async () => {
    const c = fakeClient({ error: { message: 'address_incomplete' } });
    await expect(placeOrder(order, 'client-2', c)).rejects.toBeInstanceOf(AppErrorException);
    await placeOrder(order, 'client-2', c).catch((e: AppErrorException) => {
      expect(e.appError.code).toBe('address_incomplete');
      expect(e.appError.message).toBe('Add your flat number for door delivery.');
    });
  });

  it('answer, cancel and delivery map to their RPCs', async () => {
    const c = fakeClient({ data: { status: 'confirmed' } });
    await answerOrder({ order_id: 'o1', action: 'reject', note: ' Not coming ' }, c);
    expect(c.rpc).toHaveBeenLastCalledWith('answer_order', { p_order_id: 'o1', p_action: 'reject', p_note: 'Not coming', p_prices: undefined });
    await cancelOrder('o1', c);
    expect(c.rpc).toHaveBeenLastCalledWith('cancel_order', { p_order_id: 'o1' });
    await markOrderDelivery(['o1'], 'not_delivered', { reason: 'buyer_not_there' }, c);
    expect(c.rpc).toHaveBeenLastCalledWith('mark_order_delivery', { p_order_ids: ['o1'], p_outcome: 'not_delivered', p_reason: 'buyer_not_there', p_final_amount: undefined });
    expect(events).toEqual(expect.arrayContaining(['order_answered', 'order_cancelled']));
  });

  it('address and search', async () => {
    const c = fakeClient({ data: [] });
    await saveAddress({ society_id: 'gp', label: 'home', tower: 'B', flat_no: '304' }, c);
    expect(c.rpc).toHaveBeenLastCalledWith('save_address', { p_society_id: 'gp', p_label: 'home', p_tower: 'B', p_flat_no: '304' });
    await shopSearch('gp', 'tom', null, c);
    expect(c.rpc).toHaveBeenLastCalledWith('shop_search', { p_society_id: 'gp', p_q: 'tom', p_category_id: undefined });
  });
});
