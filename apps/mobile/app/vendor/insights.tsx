import { router } from 'expo-router';
import { useState } from 'react';
import { toIstDate } from '@sabzi/shared';
import { Screen, TopAppBar } from '../../src/ui';
import { InsightsView } from '../../src/features/vendor/InsightsView';
import { monthStart, useMonthReport } from '../../src/features/vendor/insights';
import { useFollowerCounts, useStats } from '../../src/features/vendor/hooks';
import { en } from '../../src/i18n/en';

/** Vendor Insights (spec §6.7), from Home's takings card and Account. */
export default function VendorInsights() {
  const [which, setWhich] = useState<0 | 1>(0);
  const month = monthStart(which, toIstDate());
  const report = useMonthReport(month);
  const stats = useStats();
  const counts = useFollowerCounts();
  return (
    <Screen
      header={<TopAppBar title={en.vendorHome.insightsTitle} onBack={() => (router.canGoBack() ? router.back() : router.replace('/(vendor)/account'))} />}
      refreshing={report.isRefetching}
      onRefresh={() => Promise.all([report.refetch(), stats.refetch(), counts.refetch()])}
    >
      <InsightsView which={which} onWhich={setWhich} report={report.data} loading={report.isLoading} error={report.isError} stats={stats.data} followers={counts.data} />
    </Screen>
  );
}
