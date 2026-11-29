import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildMenuRows, pctOff, type MenuLine, type UsualDaily } from '../lib/vendor/menu';
import { MenuEditor } from '../components/vendor/MenuEditor';
import { DealPanel } from '../components/vendor/DealPanel';

// Vendor web portal (2026-11-29): Today's menu and the evening deal (same rules as the app).
afterEach(cleanup);
const VEG = 'c-veg';
const LEAFY = 'c-leafy';
const categories = [{ id: VEG, name: 'Vegetables', slug: 'vegetables', image_path: null, sort: 1 }, { id: LEAFY, name: 'Leafy greens', slug: 'leafy-greens', image_path: null, sort: 2 }];
const usual: UsualDaily[] = [
  { itemId: 't', name: 'Tomato', unit: 'kg', categoryId: VEG, defaultPrice: 40 },
  { itemId: 'o', name: 'Onion', unit: 'kg', categoryId: VEG, defaultPrice: null },
  { itemId: 'm', name: 'Methi', unit: 'bunch', categoryId: LEAFY, defaultPrice: 15 },
];
const last: MenuLine[] = [{ itemId: 't', price: 35, unit: 'kg', soldOut: false }, { itemId: 'o', price: 30, unit: 'kg', soldOut: false }];

describe('menu rows', () => {
  it('today wins, then the default price; last menu gives the "was" price', () => {
    const rows = buildMenuRows(usual, [{ itemId: 'm', price: 12, unit: 'bunch', soldOut: true }], last);
    expect(rows.map((r) => [r.itemId, r.selected, r.price, r.wasPrice, r.soldOut])).toEqual([['t', false, 40, 35, false], ['o', false, null, 30, false], ['m', true, 12, null, true]]);
  });
  it('deal presets round down and never go below ₹1', () => {
    expect([pctOff(40, 10), pctOff(45, 20), pctOff(1, 20)]).toEqual([36, 36, 1]);
  });
});

describe('menu editor', () => {
  const editor = (o: Partial<Parameters<typeof MenuEditor>[0]> = {}) =>
    render(<MenuEditor rows={buildMenuRows(usual, null, last)} lastMenu={last} categories={categories} published={false} onPublish={vi.fn(async () => undefined)} onSoldOut={vi.fn(async () => undefined)} {...o} />);
  it('items under category headers with the default price filled in', () => {
    editor();
    expect(within(screen.getByRole('region', { name: 'Vegetables' })).getByText('Tomato')).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Leafy greens' })).getByText('Methi')).toBeTruthy();
    expect((screen.getByLabelText('Price of Tomato') as HTMLInputElement).value).toBe('40');
    expect(screen.getByText('was ₹35')).toBeTruthy();
  });
  it('Last menu ticks its items with its prices', () => {
    editor();
    fireEvent.click(screen.getByRole('button', { name: 'Copy last menu' }));
    expect((screen.getByLabelText('Tomato on today’s menu') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('Price of Tomato') as HTMLInputElement).value).toBe('35');
    expect((screen.getByLabelText('Price of Onion') as HTMLInputElement).value).toBe('30');
  });
  it('a ticked item without a price blocks publishing', async () => {
    const onPublish = vi.fn(async () => undefined);
    editor({ onPublish });
    fireEvent.click(screen.getByLabelText('Onion on today’s menu'));
    fireEvent.click(screen.getByRole('button', { name: 'Publish menu' }));
    expect(await screen.findByText('Add a price for Onion')).toBeTruthy();
    expect(onPublish).not.toHaveBeenCalled();
  });
  it('publishes the ticked items with their prices', async () => {
    const onPublish = vi.fn(async () => undefined);
    editor({ onPublish });
    fireEvent.click(screen.getByLabelText('Tomato on today’s menu'));
    fireEvent.change(screen.getByLabelText('Price of Tomato'), { target: { value: '42' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publish menu' }));
    await waitFor(() => expect(onPublish).toHaveBeenCalledWith([{ item_id: 't', price: 42, unit: 'kg' }]));
  });
  it('sold out only for items on the published menu', async () => {
    const onSoldOut = vi.fn(async () => undefined);
    editor({ rows: buildMenuRows(usual, [{ itemId: 't', price: 40, unit: 'kg', soldOut: false }], last), published: true, onSoldOut });
    fireEvent.click(screen.getByLabelText('Tomato sold out'));
    await waitFor(() => expect(onSoldOut).toHaveBeenCalledWith('t', true));
    expect(screen.queryByLabelText('Onion sold out')).toBeNull();
    expect(screen.getByRole('button', { name: 'Update menu' })).toBeTruthy();
  });
});

describe('evening deal', () => {
  const lines = [{ itemId: 't', name: 'Tomato', price: 40, unit: 'kg' as const, soldOut: false }, { itemId: 'c', name: 'Coriander', price: 10, unit: 'bunch' as const, soldOut: true }];
  const EVENING = new Date('2026-11-29T11:30:00Z'); // 5 PM IST
  it('unsold items only, −10 % preset, preview, then send', async () => {
    const onSend = vi.fn(async () => undefined);
    render(<DealPanel lines={lines} alreadySentAt={null} remainingFollowers={58} hasRemainingStops now={EVENING} onSend={onSend} />);
    expect(screen.queryByText('Coriander')).toBeNull();
    fireEvent.click(screen.getByLabelText('Add Tomato to the deal'));
    fireEvent.click(screen.getByRole('button', { name: '−10% on Tomato' }));
    expect(screen.getByText('Tomato ₹40 → ₹36')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Send to 58 followers' }));
    await waitFor(() => expect(onSend).toHaveBeenCalledWith([{ item_id: 't', deal_price: 36 }]));
  });
  it('once a day, and not after the last stop', () => {
    const r = render(<DealPanel lines={lines} alreadySentAt="2026-11-29T11:00:00Z" remainingFollowers={58} hasRemainingStops now={EVENING} onSend={vi.fn()} />);
    expect(screen.getByText(/Today’s deal went out at 4:30 PM/)).toBeTruthy();
    r.rerender(<DealPanel lines={lines} alreadySentAt={null} remainingFollowers={0} hasRemainingStops={false} now={EVENING} onSend={vi.fn()} />);
    expect(screen.getByText('No stops left today, so there is no one to send a deal to.')).toBeTruthy();
  });
});
