import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, render, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';
import { addToCart, cartTotal, parseSavedCart, replaceCart, setLineQty, syncCartWithMenu, type CartVendor } from '../src/features/cart/cart';
import { CART_STORAGE_KEY, CartProvider, useCart, type CartApi } from '../src/features/cart/CartProvider';
import { USER_STORAGE_KEYS } from '../src/lib/signOutCleanup';

// Buyer shop revamp (spec §4.7): one vendor per cart, persisted on the device.
const ramesh: CartVendor = { vendorId: 'v-ramesh', vendorName: 'Ramesh Sabzi', societyId: 'gp', deliveryAvailable: true };
const sunita: CartVendor = { vendorId: 'v-sunita', vendorName: 'Sunita Fresh', societyId: 'gp', deliveryAvailable: false };
const tomato = { item_id: 'tomato', name: 'Tomato', unit: 'kg' as const, price: 40, image_path: null };
const methi = { item_id: 'methi', name: 'Methi (fenugreek)', unit: 'bunch' as const, price: 15, image_path: null };

describe('cart rules', () => {
  it('first add starts the cart with the default quantity (500 g / 1)', () => {
    const r = addToCart(null, ramesh, tomato);
    expect(r.result).toBe('added');
    expect(r.cart!.lines[0]).toMatchObject({ itemId: 'tomato', qty: 0.5, price: 40 });
    expect(addToCart(r.cart, ramesh, methi).cart!.lines[1]!.qty).toBe(1);
  });
  it('another vendor is a conflict and leaves the cart alone', () => {
    const c = addToCart(null, ramesh, tomato).cart;
    const r = addToCart(c, sunita, methi);
    expect(r.result).toBe('conflict');
    expect(r.cart).toBe(c);
  });
  it('the same vendor at another society is also a conflict', () => {
    const c = addToCart(null, ramesh, tomato).cart;
    expect(addToCart(c, { ...ramesh, societyId: 'sh' }, methi).result).toBe('conflict');
  });
  it('replace starts a new cart with the new vendor', () => {
    const c = replaceCart(sunita, methi);
    expect(c.vendorId).toBe('v-sunita');
    expect(c.lines).toHaveLength(1);
  });
  it('quantities: valid steps only; 0 removes; empty cart is null', () => {
    let c = addToCart(addToCart(null, ramesh, tomato).cart, ramesh, methi).cart;
    c = setLineQty(c, 'tomato', 1.5);
    expect(c!.lines[0]!.qty).toBe(1.5);
    expect(setLineQty(c, 'tomato', 0.3)).toBe(c);
    c = setLineQty(c, 'tomato', 0);
    expect(c!.lines.map((l) => l.itemId)).toEqual(['methi']);
    expect(setLineQty(c, 'methi', 0)).toBeNull();
  });
  it('total rounds each line like the server', () => {
    const c = setLineQty(addToCart(addToCart(null, ramesh, tomato).cart, ramesh, methi).cart, 'tomato', 0.75);
    expect(cartTotal(c)).toBe(30 + 15);
  });
  it('sync with the menu updates prices and drops items no longer offered', () => {
    const c = addToCart(addToCart(null, ramesh, tomato).cart, ramesh, methi).cart;
    const r = syncCartWithMenu(c, 'v-ramesh', [{ ...tomato, price: 44 }]);
    expect(r.dropped).toEqual(['Methi (fenugreek)']);
    expect(r.cart!.lines).toEqual([expect.objectContaining({ itemId: 'tomato', price: 44 })]);
    expect(syncCartWithMenu(c, 'v-ramesh', [tomato, methi]).cart).toBe(c);
  });
  it('malformed saved carts are ignored', () => {
    expect(parseSavedCart('{oops')).toBeNull();
    expect(parseSavedCart(JSON.stringify({ vendorId: 'x', societyId: 'y', lines: [] }))).toBeNull();
  });
});

describe('CartProvider', () => {
  function Probe({ onApi }: { onApi: (a: CartApi) => void }) {
    const api = useCart();
    onApi(api);
    return <Text>{`${api.count}:${api.total}`}</Text>;
  }

  beforeEach(() => AsyncStorage.clear());

  it('saves the cart on the device and restores it on start', async () => {
    let api!: CartApi;
    const first = await render(<CartProvider><Probe onApi={(a) => (api = a)} /></CartProvider>);
    await waitFor(() => expect(api.ready).toBe(true));
    await act(async () => {
      expect(api.add(ramesh, tomato)).toBe('added');
    });
    await waitFor(async () => expect(await AsyncStorage.getItem(CART_STORAGE_KEY)).toContain('v-ramesh'));
    await first.unmount();

    let again!: CartApi;
    const second = await render(<CartProvider><Probe onApi={(a) => (again = a)} /></CartProvider>);
    await waitFor(() => expect(again.cart?.vendorId).toBe('v-ramesh'));
    expect(second.getByText('1:20')).toBeTruthy();
  });

  it('reports a conflict for a second vendor; replaceWith swaps the cart; clear removes it from storage', async () => {
    let api!: CartApi;
    await render(<CartProvider><Probe onApi={(a) => (api = a)} /></CartProvider>);
    await waitFor(() => expect(api.ready).toBe(true));
    await act(async () => {
      api.add(ramesh, tomato);
    });
    let result = '';
    await act(async () => {
      result = api.add(sunita, methi);
    });
    expect(result).toBe('conflict');
    await act(async () => api.replaceWith(sunita, methi));
    await waitFor(() => expect(api.cart?.vendorId).toBe('v-sunita'));
    await act(async () => api.clear());
    await waitFor(async () => expect(await AsyncStorage.getItem(CART_STORAGE_KEY)).toBeNull());
  });

  it('the cart is removed on sign out', () => {
    expect(USER_STORAGE_KEYS).toContain(CART_STORAGE_KEY);
  });
});
