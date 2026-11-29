import { isValidQty, lineTotal, qtyDefault, type PriceUnit, type ShopItem } from '@sabzi/shared';

/**
 * Buyer shop revamp (spec §4.7): one cart, one vendor, one society. Pure functions so the rules are easy to test;
 * CartProvider keeps the state and saves it on the device.
 */
export type CartVendor = { vendorId: string; vendorName: string; societyId: string; deliveryAvailable: boolean };
export type CartLine = { itemId: string; name: string; unit: PriceUnit; price: number; qty: number; imagePath: string | null };
export type Cart = CartVendor & { lines: CartLine[]; updatedAt: string };
export type CartItemInput = Pick<ShopItem, 'item_id' | 'name' | 'unit' | 'price' | 'image_path'> & { qty?: number };

export type AddResult = { cart: Cart | null; result: 'added' | 'exists' | 'conflict' };

const now = () => new Date().toISOString();

const toLine = (i: CartItemInput): CartLine => ({
  itemId: i.item_id,
  name: i.name,
  unit: i.unit,
  price: Number(i.price),
  qty: i.qty != null && isValidQty(i.unit, i.qty) ? i.qty : qtyDefault(i.unit),
  imagePath: i.image_path ?? null,
});

const sameOwner = (cart: Cart, v: CartVendor) => cart.vendorId === v.vendorId && cart.societyId === v.societyId;

/** Add an item. Another vendor's (or another society's) item returns 'conflict' and leaves the cart alone. */
export function addToCart(cart: Cart | null, vendor: CartVendor, item: CartItemInput): AddResult {
  if (!cart || cart.lines.length === 0) return { cart: { ...vendor, lines: [toLine(item)], updatedAt: now() }, result: 'added' };
  if (!sameOwner(cart, vendor)) return { cart, result: 'conflict' };
  if (cart.lines.some((l) => l.itemId === item.item_id)) return { cart, result: 'exists' };
  return { cart: { ...cart, ...vendor, lines: [...cart.lines, toLine(item)], updatedAt: now() }, result: 'added' };
}

/** "Start new cart" in the replace-cart dialog. */
export function replaceCart(vendor: CartVendor, item: CartItemInput): Cart {
  return { ...vendor, lines: [toLine(item)], updatedAt: now() };
}

/** Set a line's quantity; 0 removes the line; an empty cart becomes null. Invalid quantities are ignored. */
export function setLineQty(cart: Cart | null, itemId: string, qty: number): Cart | null {
  if (!cart) return null;
  const line = cart.lines.find((l) => l.itemId === itemId);
  if (!line) return cart;
  if (qty <= 0) {
    const lines = cart.lines.filter((l) => l.itemId !== itemId);
    return lines.length ? { ...cart, lines, updatedAt: now() } : null;
  }
  if (!isValidQty(line.unit, qty)) return cart;
  return { ...cart, lines: cart.lines.map((l) => (l.itemId === itemId ? { ...l, qty } : l)), updatedAt: now() };
}

/**
 * Bring the cart in line with the vendor's current menu: prices update, items no longer offered are dropped.
 * Returns the names of dropped items so the screen can say so (spec §4.10 Reorder uses the same rule).
 */
export function syncCartWithMenu(cart: Cart | null, vendorId: string, items: Pick<ShopItem, 'item_id' | 'price' | 'unit' | 'name'>[]): { cart: Cart | null; dropped: string[] } {
  if (!cart || cart.vendorId !== vendorId) return { cart, dropped: [] };
  const byId = new Map(items.map((i) => [i.item_id, i]));
  const dropped: string[] = [];
  const lines: CartLine[] = [];
  for (const l of cart.lines) {
    const m = byId.get(l.itemId);
    if (!m) {
      dropped.push(l.name);
      continue;
    }
    const unit = m.unit;
    lines.push({ ...l, price: Number(m.price), unit, qty: isValidQty(unit, l.qty) ? l.qty : qtyDefault(unit) });
  }
  const changed = dropped.length > 0 || lines.some((l, i) => l.price !== cart.lines[i]?.price || l.unit !== cart.lines[i]?.unit);
  if (!changed) return { cart, dropped };
  return { cart: lines.length ? { ...cart, lines, updatedAt: now() } : null, dropped };
}

export const cartCount = (cart: Cart | null) => cart?.lines.length ?? 0;
export const cartTotal = (cart: Cart | null) => (cart?.lines ?? []).reduce((n, l) => n + lineTotal(l.price, l.qty), 0);
export const cartQtyOf = (cart: Cart | null, itemId: string) => cart?.lines.find((l) => l.itemId === itemId)?.qty ?? 0;

/** Parse what was saved on the device; anything malformed is dropped. */
export function parseSavedCart(raw: string | null): Cart | null {
  if (!raw) return null;
  try {
    const c = JSON.parse(raw) as Cart;
    if (!c || typeof c.vendorId !== 'string' || typeof c.societyId !== 'string' || !Array.isArray(c.lines) || c.lines.length === 0) return null;
    return c;
  } catch {
    return null;
  }
}
