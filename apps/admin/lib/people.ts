import type { AdminBuyerRow } from '@sabzi/shared/catalogue';

/** Admin vendor and buyer pages (vendor catalogue, 2026-11-29). Pure helpers, tested in test/people.test.ts. */

export type VendorTab = 'overview' | 'items' | 'orders' | 'ratings' | 'reports' | 'notes';
export const VENDOR_TABS: { value: VendorTab; label: string }[] = [
  { value: 'overview', label: 'Overview' },
  { value: 'items', label: 'Items' },
  { value: 'orders', label: 'Orders' },
  { value: 'ratings', label: 'Ratings' },
  { value: 'reports', label: 'Reports' },
  { value: 'notes', label: 'Notes & history' },
];

export type BuyerTab = 'orders' | 'reports' | 'reviews' | 'notes';
export const BUYER_TABS: { value: BuyerTab; label: string }[] = [
  { value: 'orders', label: 'Orders' },
  { value: 'reports', label: 'Reports filed' },
  { value: 'reviews', label: 'Reviews' },
  { value: 'notes', label: 'Notes & history' },
];

export type BuyerFilter = 'all' | 'ordered' | 'reported' | 'deleted';
export const BUYER_FILTERS: { value: BuyerFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'ordered', label: 'Have ordered' },
  { value: 'reported', label: 'Filed reports' },
  { value: 'deleted', label: 'Deleted' },
];

/** List filter and society search (the name search runs on the server). */
export function filterBuyers(rows: AdminBuyerRow[], filter: BuyerFilter, society = ''): AdminBuyerRow[] {
  const s = society.trim().toLowerCase();
  return rows.filter(
    (r) =>
      (filter === 'all' ? !r.deleted : filter === 'ordered' ? r.orders > 0 && !r.deleted : filter === 'reported' ? r.reports_filed > 0 : r.deleted) &&
      (!s || r.societies.some((x) => x.toLowerCase().includes(s))),
  );
}

export const countBuyers = (rows: AdminBuyerRow[]) =>
  Object.fromEntries(BUYER_FILTERS.map((f) => [f.value, filterBuyers(rows, f.value).length])) as Record<BuyerFilter, number>;
