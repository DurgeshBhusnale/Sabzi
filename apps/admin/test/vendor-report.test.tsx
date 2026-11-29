import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { VendorMonthReport } from '@sabzi/shared/vendorOrders';
import type { VendorOrder } from '@sabzi/shared/orders';
import { acceptRate, changePct, monthOptions, toCsv } from '../lib/vendor/report';
import { ReportView } from '../components/vendor/ReportView';

// Vendor web portal (2026-11-29): monthly sales report.
afterEach(cleanup);
const totals = (o: Partial<VendorMonthReport['current']> = {}) => ({ sales: 0, delivered: 0, accepted: 0, rejected: 0, placed: 0, avg_order: 0, ...o });
const report = (o: Partial<VendorMonthReport> = {}): VendorMonthReport => ({
  month: '2026-11-01', prev_month: '2026-10-01',
  current: totals({ sales: 38450, delivered: 412, accepted: 455, rejected: 29, placed: 500, avg_order: 93 }),
  previous: totals({ sales: 32585, delivered: 380, accepted: 400, rejected: 20, placed: 430, avg_order: 86 }),
  days: [{ date: '2026-11-01', sales: 1200, orders: 13 }, { date: '2026-11-02', sales: 2400, orders: 25 }],
  societies: [{ society_id: 'gp', name: 'Green Park Residency', sales: 19800, orders: 210 }, { society_id: 'sh', name: 'Sahyadri Heights', sales: 12300, orders: 130 }],
  items: [{ item_id: 't', name: 'Tomato', unit: 'kg', qty: 182, orders: 201, sales: 7280, prev_sales: 5967 }, { item_id: 'k', name: 'Kantola', unit: 'kg', qty: 36, orders: 41, sales: 2160, prev_sales: 0 }],
  not_delivered: { buyer_not_there: 12, vendor_unavailable: 5, other: 2 }, rejected: 29, ...o,
});

describe('report maths', () => {
  it('change vs last month and accept rate', () => {
    expect(changePct(38450, 32585)).toBe('+18%');
    expect(changePct(90, 100)).toBe('−10%');
    expect(changePct(50, 0)).toBe('new');
    expect(changePct(0, 0)).toBeNull();
    expect(acceptRate(totals({ accepted: 455, rejected: 29 }))).toBe('94%');
    expect(acceptRate(totals())).toBe('—');
  });
  it('month picker: this month and the 11 before', () => {
    const m = monthOptions('2026-11-29');
    expect(m).toHaveLength(12);
    expect(m[0]).toEqual({ value: '2026-11-01', label: 'November 2026' });
    expect(m[11]!.value).toBe('2025-12-01');
  });
  it('CSV: one row per order line, quoted', () => {
    const o = { id: 'o1', number: 'K7Q2M9', slot_date: '2026-11-03', society_name: 'Green Park, Residency', buyer_name: 'Priya "P" K', status: 'delivered', total: 100, final_amount: 90,
      lines: [{ item_id: 't', name: 'Tomato', unit: 'kg', qty: 2.5, unit_price: 40, vendor_price: null, line_total: 100, image_path: null }] } as unknown as VendorOrder;
    const csv = toCsv([o]).split('\n');
    expect(csv[0]).toBe('Order,Visit date,Society,Buyer,Item,Quantity,Unit,Unit price,Line total,Order status,Order total');
    expect(csv[1]).toBe('K7Q2M9,2026-11-03,"Green Park, Residency","Priya ""P"" K",Tomato,2.5,kg,40,100,delivered,90');
  });
});

describe('report page', () => {
  it('KPIs with change, societies, reasons and top items', () => {
    render(<ReportView report={report()} month="2026-11-01" months={monthOptions('2026-11-29')} onMonth={vi.fn()} onCsv={vi.fn()} />);
    const sales = screen.getByRole('group', { name: 'Sales' });
    expect(within(sales).getByText('₹38,450')).toBeTruthy();
    expect(within(sales).getByText('+18% vs October')).toBeTruthy();
    expect(within(screen.getByRole('group', { name: 'Accept rate' })).getByText('94%')).toBeTruthy();
    expect(screen.getByText('Green Park Residency')).toBeTruthy();
    expect(screen.getByText(/Buyer wasn't there 12/)).toBeTruthy();
    expect(within(screen.getByRole('table', { name: 'Top items' })).getByText('new')).toBeTruthy();
  });
  it('empty month and CSV download', () => {
    const onCsv = vi.fn();
    render(<ReportView report={report({ current: totals(), days: [], societies: [], items: [], not_delivered: { buyer_not_there: 0, vendor_unavailable: 0, other: 0 }, rejected: 0 })} month="2026-11-01" months={monthOptions('2026-11-29')} onMonth={vi.fn()} onCsv={onCsv} />);
    expect(screen.getByText('No orders delivered in November 2026')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/NaN|undefined/);
    fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }));
    expect(onCsv).toHaveBeenCalled();
  });
});
