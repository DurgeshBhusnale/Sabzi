import { useQuery } from '@tanstack/react-query';
import { toIstDate, type VendorMonthReport } from '@sabzi/shared';
import { getSupabase, type Client } from '../../lib/supabase';
import { raise } from '../../lib/errors';

/** vendor_month_report(p_month): the vendor's month by visit date (security definer, vendor only). */
export async function monthReport(month: string, c: Client = getSupabase()): Promise<VendorMonthReport> {
  const { data, error } = await c.rpc('vendor_month_report', { p_month: month });
  if (error) raise(error);
  return data as unknown as VendorMonthReport;
}

export const useMonthReport = (month: string) => useQuery({ queryKey: ['vendor', 'monthReport', month], queryFn: () => monthReport(month) });

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** First day of this month (back = 0) or last month (back = 1), IST, as YYYY-MM-01. */
export function monthStart(back: 0 | 1, today: string = toIstDate()): string {
  const [y, m] = today.split('-').map(Number) as [number, number];
  const idx = y * 12 + (m - 1) - back;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}-01`;
}

/** "2026-11-01" → "November". */
export const monthName = (iso: string) => MONTHS[Number(iso.slice(5, 7)) - 1] ?? '';

/** Whole-number % change vs the previous month; null when there is nothing to compare with. */
export function pctChange(current: number, previous: number): number | null {
  if (!previous) return null;
  return Math.round(((current - previous) / previous) * 100);
}
