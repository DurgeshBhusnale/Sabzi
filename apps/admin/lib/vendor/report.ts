import type { VendorOrder } from '@sabzi/shared/orders';
import type { MonthTotals } from '@sabzi/shared/vendorOrders';

/** Monthly report on the web: pure helpers (tested in test/vendor-report.test.tsx). */

/** "+18%", "−10%", "new" when last month had nothing, null when both are zero. */
export function changePct(cur: number, prev: number): string | null {
  if (!prev) return cur ? 'new' : null;
  const p = Math.round(((cur - prev) / prev) * 100);
  return p >= 0 ? `+${p}%` : `−${Math.abs(p)}%`;
}

/** Accepted ÷ (accepted + rejected), as on the admin vendor page. */
export const acceptRate = (t: Pick<MonthTotals, 'accepted' | 'rejected'>) => (t.accepted + t.rejected > 0 ? `${Math.round((100 * t.accepted) / (t.accepted + t.rejected))}%` : '—');

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthLabel = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

/** This month (IST) and the 11 before, newest first. */
export function monthOptions(today: string): { value: string; label: string }[] {
  let y = Number(today.slice(0, 4));
  let m = Number(today.slice(5, 7));
  const out: { value: string; label: string }[] = [];
  for (let i = 0; i < 12; i++) {
    const value = `${y}-${String(m).padStart(2, '0')}-01`;
    out.push({ value, label: monthLabel(value) });
    m -= 1;
    if (m === 0) { m = 12; y -= 1; }
  }
  return out;
}

const cell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** One row per order line, for the vendor's own accounts. */
export function toCsv(orders: VendorOrder[]): string {
  const head = ['Order', 'Visit date', 'Society', 'Buyer', 'Item', 'Quantity', 'Unit', 'Unit price', 'Line total', 'Order status', 'Order total'];
  const rows = orders.flatMap((o) => o.lines.map((l) => [o.number, o.slot_date, o.society_name, o.buyer_name, l.name, Number(l.qty), l.unit, Number(l.vendor_price ?? l.unit_price), Number(l.line_total), o.status, Number(o.final_amount ?? o.total)]));
  return [head, ...rows].map((r) => r.map(cell).join(',')).join('\n');
}

/** Month bounds for vendor_orders(from, to). */
export function monthRange(month: string): { from: string; to: string } {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month.slice(0, 7)}-01`, to: `${month.slice(0, 7)}-${String(last).padStart(2, '0')}` };
}
