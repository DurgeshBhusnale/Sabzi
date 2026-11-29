import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { VendorItem } from '@sabzi/shared/catalogue';
import type { VendorOrder } from '@sabzi/shared/orders';
import { ItemsView, type ItemsDeps } from '../components/vendor/ItemsView';
import { StopsView } from '../components/vendor/StopsView';
import { ReviewsView } from '../components/vendor/ReviewsView';
import { QrView } from '../components/vendor/QrView';
import { ProfileView, type ProfileDeps } from '../components/vendor/ProfileView';

// Vendor web portal (2026-11-29): My items, Stops, Reviews, QR code, Profile.
afterEach(cleanup);
const SPROUTS = 'a0000000-0000-4000-8000-000000000005';
const categories = [{ id: SPROUTS, name: 'Sprouts & healthy', slug: 'sprouts', image_path: null, sort: 5 }];
const vi_ = (o: Partial<VendorItem> = {}): VendorItem => ({
  item_id: 'i1', name: 'Tomato', kind: 'daily', category_id: 'veg', category_name: 'Vegetables', unit: 'kg', description: null, image_path: null, price: 40, paused: false,
  review_status: 'approved', review_reason: null, hidden_reason: null, hidden_at: null, today_price: null, sort: 1, live: false, ...o,
});
const own = (o: Partial<VendorItem> = {}) => vi_({ item_id: 'p1', name: 'Sprouts mix', kind: 'own', category_id: SPROUTS, category_name: 'Sprouts & healthy', unit: 'pack', price: 45, live: true, ...o });
const itemDeps = (o: Partial<ItemsDeps> = {}): ItemsDeps => ({
  setPrice: vi.fn(async () => undefined), setPaused: vi.fn(async () => undefined), remove: vi.fn(async () => 'removed' as const),
  saveProduct: vi.fn(async () => undefined), listMaster: vi.fn(async () => [{ id: 'm1', name: 'Onion' }]), setDaily: vi.fn(async () => undefined), ...o,
});

describe('My items', () => {
  it('daily items: default price edit and remove', async () => {
    const d = itemDeps();
    render(<ItemsView items={[vi_(), own()]} categories={categories} tab="daily" onTab={vi.fn()} deps={d} />);
    expect(screen.queryByText('Sprouts mix')).toBeNull();
    fireEvent.change(screen.getByLabelText('Default price of Tomato'), { target: { value: '42' } });
    fireEvent.blur(screen.getByLabelText('Default price of Tomato'));
    await waitFor(() => expect(d.setPrice).toHaveBeenCalledWith('i1', 42));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Tomato' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(d.remove).toHaveBeenCalledWith('i1'));
  });
  it('add from Pheri\'s list keeps the current daily items', async () => {
    const d = itemDeps();
    render(<ItemsView items={[vi_()]} categories={categories} tab="daily" onTab={vi.fn()} deps={d} />);
    fireEvent.click(screen.getByRole('button', { name: "Add from Pheri's list" }));
    fireEvent.click(await screen.findByLabelText('Onion'));
    fireEvent.click(screen.getByRole('button', { name: 'Add 1 item' }));
    await waitFor(() => expect(d.setDaily).toHaveBeenCalledWith(['i1', 'm1']));
  });
  it('own products: status, reason, on-sale switch only when approved', async () => {
    const d = itemDeps();
    render(<ItemsView items={[own(), own({ item_id: 'p2', name: 'Chaat', review_status: 'rejected', review_reason: 'Needs FSSAI', live: false })]} categories={categories} tab="own" onTab={vi.fn()} deps={d} />);
    expect(screen.getByText('Live')).toBeTruthy();
    expect(screen.getByText('Not approved: Needs FSSAI')).toBeTruthy();
    expect(screen.queryByRole('switch', { name: 'Chaat on sale' })).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: 'Sprouts mix on sale' }));
    await waitFor(() => expect(d.setPaused).toHaveBeenCalledWith('p1', true));
  });
  it('add a product needs a price; editing the name warns about re-approval', async () => {
    const d = itemDeps();
    render(<ItemsView items={[own()]} categories={categories} tab="own" onTab={vi.fn()} deps={d} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add a product' }));
    fireEvent.change(await screen.findByLabelText('Product name'), { target: { value: 'Ragi sprouts' } });
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: SPROUTS } });
    fireEvent.click(screen.getByRole('button', { name: 'Send for approval' }));
    expect(await screen.findByText('Add a price')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Your price (₹)'), { target: { value: '35' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send for approval' }));
    await waitFor(() => expect(d.saveProduct).toHaveBeenCalledWith(null, expect.objectContaining({ name: 'Ragi sprouts', price: 35, category_id: SPROUTS }), null));
    cleanup();
    render(<ItemsView items={[own()]} categories={categories} tab="own" onTab={vi.fn()} deps={d} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit Sprouts mix' }));
    fireEvent.change(await screen.findByLabelText('Product name'), { target: { value: 'Sprouts bowl' } });
    expect(screen.getByText(/sends it to our team again/)).toBeTruthy();
  });
});

const order = (o: Partial<VendorOrder>) => ({ id: 'o1', status: 'confirmed', stop_id: 's1', slot_date: '2026-11-29', ...o }) as VendorOrder;
describe('Stops', () => {
  const week = [{ stop_id: 's1', gate_name: 'Gate 1', society_name: 'Green Park Residency', days_of_week: [1, 2, 3, 4, 5, 6, 7], window_start: '18:00:00', window_end: '20:00:00' }];
  it('week grid, skip today with the order warning, undo', async () => {
    const skip = vi.fn(async () => undefined);
    const unskip = vi.fn(async () => undefined);
    const r = render(<StopsView week={week} today={[{ stop_id: 's1', skipped: false }]} orders={[order({})]} todayDate="2026-11-29" deps={{ skip, unskip }} />);
    expect(screen.getAllByText('6:00–8:00 PM').length).toBe(7);
    fireEvent.click(screen.getByRole('button', { name: 'Skip today' }));
    expect(await screen.findByText('1 order for this visit will be rejected.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Skip visit' }));
    await waitFor(() => expect(skip).toHaveBeenCalledWith('s1'));
    r.rerender(<StopsView week={week} today={[{ stop_id: 's1', skipped: true }]} orders={[]} todayDate="2026-11-29" deps={{ skip, unskip }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Undo skip' }));
    await waitFor(() => expect(unskip).toHaveBeenCalledWith('s1'));
  });
});

describe('Reviews', () => {
  it('reply and flag', async () => {
    const reply = vi.fn(async () => undefined);
    const flag = vi.fn(async () => undefined);
    render(<ReviewsView reviews={[{ id: 'r1', reviewer_name: 'Priya', society_name: 'Green Park', stars: 4, tags: ['fresh'], text: 'Good tomatoes', vendor_reply: null, created_at: '2026-11-20T10:00:00Z' }]} deps={{ reply, flag }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Reply' }));
    fireEvent.change(screen.getByLabelText('Your reply'), { target: { value: 'Thank you!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Post reply' }));
    await waitFor(() => expect(reply).toHaveBeenCalledWith('r1', 'Thank you!'));
    fireEvent.click(screen.getByRole('button', { name: 'Report this review' }));
    fireEvent.change(await screen.findByLabelText('Why should our team look at it?'), { target: { value: 'Not my customer' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send to team' }));
    await waitFor(() => expect(flag).toHaveBeenCalledWith('r1', 'Not my customer'));
  });
});

describe('QR code', () => {
  it('shows the code and its link', () => {
    render(<QrView code="RMSH4K7P" qrDataUrl="data:image/png;base64,x" baseUrl="https://pheri.anchorlit.in" onSticker={vi.fn()} />);
    expect(screen.getByText('RMSH4K7P')).toBeTruthy();
    expect(screen.getByText('https://pheri.anchorlit.in/v/RMSH4K7P')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Download sticker (PDF)' })).toBeTruthy();
  });
});

describe('Profile', () => {
  const deps = (o: Partial<ProfileDeps> = {}): ProfileDeps => ({
    saveDetails: vi.fn(async () => undefined), saveName: vi.fn(async () => undefined), savePhone: vi.fn(async () => undefined), sendEmailCode: vi.fn(async () => undefined),
    verifyEmail: vi.fn(async () => undefined), setPref: vi.fn(async () => undefined), deleteAccount: vi.fn(async () => undefined), ...o,
  });
  const vendor = { user_id: 'v', display_name: 'Ramesh Sabzi', vehicle: 'tempo', vehicle_no: null, pmc_vendor_id: 'PMC-1', pmc_doc_path: null, photo_path: null, delivery_available: true, allow_calls: true, status: 'verified', status_reason: null, code: 'X', orders_paused_on: null } as never;
  const account = { user_id: 'v', role: 'vendor', name: 'Ramesh Pawar', phone_last4: '4521', has_phone: true, email: null, email_verified: false, pending_email: null } as never;
  it('changing the shop name warns about re-verification', () => {
    render(<ProfileView vendor={vendor} account={account} prefs={{ arrival: true, deals: true, replies: true, vendor_requests: true, vendor_ratings: true }} deps={deps()} />);
    fireEvent.change(screen.getByLabelText('Shop name (buyers see this)'), { target: { value: 'Ramesh Fresh' } });
    expect(screen.getByText(/sends your shop for a quick check again/)).toBeTruthy();
  });
  it('phone alerts switch and account delete with confirm', async () => {
    const d = deps();
    render(<ProfileView vendor={vendor} account={account} prefs={{ arrival: true, deals: true, replies: true, vendor_requests: true, vendor_ratings: true }} deps={d} />);
    fireEvent.click(screen.getByLabelText('New orders'));
    await waitFor(() => expect(d.setPref).toHaveBeenCalledWith('vendor_requests', false));
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete account' }));
    await waitFor(() => expect(d.deleteAccount).toHaveBeenCalled());
  });
});
