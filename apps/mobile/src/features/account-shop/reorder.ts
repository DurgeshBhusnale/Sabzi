import type { OrderLine, ShopVendor } from '@sabzi/shared';
import type { CartApi } from '../cart/CartProvider';
import type { CartItemInput, CartVendor } from '../cart/cart';

/**
 * Reorder (spec §4.10): copy an order's lines into the cart at the vendor's current prices. Lines no longer on his
 * menu are skipped (the screen says so). Pure planning + cart application so the rules are testable.
 */
export type ReorderPlan =
  | { ok: false; reason: 'unavailable' | 'none_available' }
  | { ok: true; vendor: CartVendor; items: CartItemInput[]; skipped: string[] };

export function planReorder(order: { society_id: string; vendor_name: string; lines: OrderLine[] }, shop: ShopVendor): ReorderPlan {
  if (!shop.available || !shop.serves_society || !shop.shop_menu) return { ok: false, reason: 'unavailable' };
  const menu = new Map(shop.shop_menu.items.map((i) => [i.item_id, i]));
  const items: CartItemInput[] = [];
  const skipped: string[] = [];
  for (const l of order.lines) {
    const m = menu.get(l.item_id);
    if (!m) {
      skipped.push(l.name);
      continue;
    }
    items.push({ item_id: m.item_id, name: m.name, unit: m.unit, price: Number(m.price), image_path: m.image_path, qty: Number(l.qty) });
  }
  if (!items.length) return { ok: false, reason: 'none_available' };
  const vendor: CartVendor = {
    vendorId: shop.vendor.id,
    vendorName: shop.vendor.display_name,
    societyId: order.society_id,
    deliveryAvailable: shop.vendor.delivery_available,
  };
  return { ok: true, vendor, items, skipped };
}

type CartOps = Pick<CartApi, 'add' | 'replaceWith' | 'setQty'>;

function addRest(cart: CartOps, vendor: CartVendor, items: CartItemInput[]) {
  for (const i of items) {
    // Already in the cart: use the quantity from the order.
    if (cart.add(vendor, i) === 'exists' && i.qty != null) cart.setQty(i.item_id, i.qty);
  }
}

/** Add every line; 'conflict' means the cart holds another vendor and nothing was changed. */
export function applyReorder(cart: CartOps, vendor: CartVendor, items: CartItemInput[]): 'added' | 'conflict' {
  const [head, ...rest] = items;
  if (!head) return 'added';
  const r = cart.add(vendor, head);
  if (r === 'conflict') return 'conflict';
  if (r === 'exists' && head.qty != null) cart.setQty(head.item_id, head.qty);
  addRest(cart, vendor, rest);
  return 'added';
}

/** "Start new cart" in the replace-cart dialog. */
export function replaceWithReorder(cart: CartOps, vendor: CartVendor, items: CartItemInput[]): void {
  const [head, ...rest] = items;
  if (!head) return;
  cart.replaceWith(vendor, head);
  addRest(cart, vendor, rest);
}
