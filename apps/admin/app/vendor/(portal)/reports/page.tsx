'use client';
import { useState } from 'react';
import { toIstDate } from '@sabzi/shared/format';
import type { VendorMonthReport } from '@sabzi/shared/vendorOrders';
import { Button, Card, Empty, Skeleton } from '../../../../components/ui';
import { Notice, OfflineNotice, PageHead, useOnline } from '../../../../components/vendor/ui';
import { ReportView } from '../../../../components/vendor/ReportView';
import { call, vendorOrders } from '../../../../lib/vendor/api';
import { monthOptions, monthRange, toCsv } from '../../../../lib/vendor/report';
import { useData } from '../../../../lib/hooks';
import { useVendor } from '../../../../lib/vendor/session';
import { track } from '../../../../lib/analytics';

export default function ReportsPage() {
  const v = useVendor();
  const online = useOnline();
  const months = monthOptions(toIstDate());
  const [month, setMonth] = useState(months[0]!.value);
  const [csvError, setCsvError] = useState<string | null>(null);
  const d = useData(() => call<VendorMonthReport>('vendor_month_report', { p_month: month }), [month]);
  const downloadCsv = async () => {
    setCsvError(null);
    try {
      const orders = await vendorOrders(monthRange(month));
      const blob = new Blob([`﻿${toCsv(orders)}`], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `pheri-${v.vendor!.code}-${month.slice(0, 7)}.csv`;
      a.click();
      URL.revokeObjectURL(a.href);
      track('vendor_report_csv_downloaded', { month: month.slice(0, 7), orders: orders.length });
    } catch {
      setCsvError("Couldn't download the CSV. Check your internet and try again.");
    }
  };
  return (
    <div className="flex flex-col gap-md">
      <PageHead title="Reports" sub="Monthly sales by visit date. Sales count delivered orders at the final amount." />
      <OfflineNotice online={online} />
      {csvError ? <Notice tone="red">{csvError}</Notice> : null}
      {d.loading && !d.data ? <Skeleton rows={8} /> : !d.data ? (
        <Card><Empty title="Couldn't load the report" body="Check your internet and try again." action={<Button onClick={d.reload}>Try again</Button>} /></Card>
      ) : (
        <ReportView report={d.data} month={month} months={months} onMonth={setMonth} onCsv={downloadCsv} />
      )}
    </div>
  );
}
