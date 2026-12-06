import { StyleSheet, View } from 'react-native';
import { formatRupees, formatQty, type VendorMonthReport } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Banner, Card, EmptyState, SegmentedControl, SkeletonBlock, Text } from '../../ui';
import type { VendorStats } from './api';
import { monthName, pctChange } from './insights';
import { en } from '../../i18n/en';

const h = en.vendorHome;

/** Simple bars, one per day with sales; no chart library (spec §6.7). */
function DayBars({ days }: { days: VendorMonthReport['days'] }) {
  const t = useTheme();
  const max = Math.max(1, ...days.map((d) => Number(d.sales)));
  return (
    <View style={[styles.row, { alignItems: 'flex-end', gap: 2, height: 96 }]} testID="insights-days">
      {days.map((d) => (
        <View
          key={d.date}
          accessible
          accessibilityLabel={h.dayBarA11y(d.date.slice(8), formatRupees(Number(d.sales)))}
          style={{ flex: 1, height: Math.max(4, (Number(d.sales) / max) * 96), borderRadius: 2, backgroundColor: t.colors.brandLeaf }}
        />
      ))}
    </View>
  );
}

function BarRow({ label, value, share }: { label: string; value: string; share: number }) {
  const t = useTheme();
  return (
    <View style={{ gap: t.spacing.xxs }}>
      <View style={[styles.row, { justifyContent: 'space-between', gap: t.spacing.sm }]}>
        <Text style={{ flex: 1 }} numberOfLines={1}>{label}</Text>
        <Text weight="700">{value}</Text>
      </View>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: t.colors.surface2 }}>
        <View style={{ height: 8, borderRadius: 4, width: `${Math.max(2, share * 100)}%`, backgroundColor: t.colors.brandLeaf }} />
      </View>
    </View>
  );
}

/** Vendor Insights (spec §6.7): month sales, vs last month, by day, by society, top items, followers. Pure view. */
export function InsightsView({
  which,
  onWhich,
  report,
  loading,
  error,
  stats,
  followers,
}: {
  which: 0 | 1;
  onWhich: (w: 0 | 1) => void;
  report: VendorMonthReport | undefined;
  loading: boolean;
  error: boolean;
  stats: VendorStats | undefined;
  followers: { society_id: string; society_name: string; followers: number }[] | undefined;
}) {
  const t = useTheme();
  const sales = Number(report?.current.sales ?? 0);
  const pct = report ? pctChange(sales, Number(report.previous.sales)) : null;
  const maxSociety = Math.max(1, ...(report?.societies ?? []).map((s) => Number(s.sales)));
  const maxItem = Math.max(1, ...(report?.items ?? []).map((s) => Number(s.sales)));
  const maxFollow = Math.max(1, ...(followers ?? []).map((c) => c.followers));
  return (
    <View style={{ gap: t.spacing.md }} testID="insights-view">
      <SegmentedControl value={String(which)} onChange={(v) => onWhich(v === '1' ? 1 : 0)} options={[{ value: '0', label: h.thisMonth }, { value: '1', label: h.lastMonth }]} />
      {loading ? (
        <SkeletonBlock kind="statTile" count={2} />
      ) : error ? (
        <Banner kind="error" reveal={false} message={h.insightsError} testID="insights-error" />
      ) : report && Number(report.current.delivered) > 0 ? (
        <>
          <Card style={{ gap: t.spacing.xxs }} testID="insights-total">
            <Text variant="caption" weight="600" color="textSecondary">{which === 0 ? h.salesSoFar : h.sales}</Text>
            <Text variant="display">{formatRupees(sales)}</Text>
            <Text variant="bodySmall" color="textSecondary">{h.ordersCount(Number(report.current.delivered))}</Text>
            {pct != null ? <Text variant="label" color={pct >= 0 ? 'accent' : 'error'} testID="insights-pct">{h.vsPrev(pct, monthName(report.prev_month))}</Text> : null}
          </Card>
          <Card style={{ gap: t.spacing.sm }}>
            <Text variant="sectionTitle">{h.byDay}</Text>
            <DayBars days={report.days} />
          </Card>
          {report.societies.length ? (
            <Card style={{ gap: t.spacing.sm }} testID="insights-societies">
              <Text variant="sectionTitle">{h.bySociety}</Text>
              {report.societies.map((s) => (
                <BarRow key={s.society_id} label={s.name} value={formatRupees(Number(s.sales))} share={Number(s.sales) / maxSociety} />
              ))}
            </Card>
          ) : null}
          {report.items.length ? (
            <Card style={{ gap: t.spacing.sm }} testID="insights-items">
              <Text variant="sectionTitle">{h.topItems}</Text>
              {report.items.slice(0, 5).map((i) => (
                <BarRow key={i.item_id} label={`${i.name} · ${formatQty(Number(i.qty), i.unit)}`} value={formatRupees(Number(i.sales))} share={Number(i.sales) / maxItem} />
              ))}
            </Card>
          ) : null}
        </>
      ) : (
        <EmptyState illustration="crate" title={h.noSalesTitle} body={h.noSalesBody} testID="insights-empty" />
      )}

      <Card style={{ gap: t.spacing.sm }} testID="insights-followers">
        <Text variant="sectionTitle">{h.followersTitle}</Text>
        {stats ? (
          <>
            <Text variant="label">{h.followersLine(stats.followers, stats.followers_week_change)}</Text>
            <Text variant="caption" weight="400" color="textSecondary">{`${h.alertOpensToday(stats.alert_opens_today)} · ${h.profileViews(stats.profile_views_week)}`}</Text>
          </>
        ) : null}
        {(followers ?? []).length ? <Text variant="caption" weight="600" color="textSecondary">{h.followersByStop}</Text> : null}
        {(followers ?? []).map((c) => (
          <BarRow key={c.society_id} label={c.society_name} value={String(c.followers)} share={c.followers / maxFollow} />
        ))}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center' } });
