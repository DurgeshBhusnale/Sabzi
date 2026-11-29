import { View } from 'react-native';
import { formatAmount, formatQty, hasWeighedItems, UNIT_LABELS, type OrderLine } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { ItemArt, Text } from '../../ui';
import { en } from '../../i18n/en';
import { money } from './orderView';

function Row({ label, value, strong = false, accent = false, testID }: { label: string; value: string; strong?: boolean; accent?: boolean; testID?: string }) {
  const t = useTheme();
  return (
    <View testID={testID} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: t.spacing.md, minHeight: t.spacing.xxl - t.spacing.xxs }}>
      <Text variant={strong ? 'label' : 'bodySmall'} weight={strong ? '600' : '400'} color={strong ? 'textPrimary' : 'textSecondary'}>{label}</Text>
      <Text variant={strong ? 'label' : 'bodySmall'} weight={strong ? '700' : '500'} color={accent ? 'accent' : 'textPrimary'}>{value}</Text>
    </View>
  );
}

/** One order line: picture, name and quantity, unit price (old → new when the vendor changed it), line total. */
export function OrderItemRow({ line: l }: { line: OrderLine }) {
  const t = useTheme();
  const changed = l.vendor_price != null && Number(l.vendor_price) !== Number(l.unit_price);
  const unit = UNIT_LABELS[l.unit];
  return (
    <View testID={`item-${l.item_id}`} style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm, minHeight: t.layout.listRowWithImage }}>
      <ItemArt name={l.name} size={40} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="label" numberOfLines={1}>{l.name}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: t.spacing.xxs }}>
          <Text variant="caption" weight="400" color="textSecondary">{`${formatQty(Number(l.qty), l.unit)} · `}</Text>
          {changed ? (
            <>
              <Text variant="caption" weight="400" color="textMuted" strike testID={`old-price-${l.item_id}`}>{`${formatAmount(Number(l.unit_price))} / ${unit}`}</Text>
              <Text variant="caption" weight="600" color={Number(l.vendor_price) > Number(l.unit_price) ? 'dealAmberText' : 'accent'} testID={`new-price-${l.item_id}`}>
                {`${formatAmount(Number(l.vendor_price))} / ${unit}`}
              </Text>
            </>
          ) : (
            <Text variant="caption" weight="400" color="textSecondary">{`${formatAmount(Number(l.unit_price))} / ${unit}`}</Text>
          )}
        </View>
      </View>
      <Text variant="label" weight="600">{money(l.line_total)}</Text>
    </View>
  );
}

/** Bill: item total, free delivery, total (and the vendor's final amount when he recorded one). No fee rows (spec §4.8). */
export function BillDetails({ lines, total, finalAmount, vendorName }: { lines: OrderLine[]; total: number; finalAmount: number | null; vendorName: string }) {
  const t = useTheme();
  const d = en.account.detail;
  const items = lines.reduce((n, l) => n + Number(l.line_total), 0);
  return (
    <View testID="bill-details" style={{ gap: t.spacing.xxs }}>
      <Row label={d.itemTotal} value={money(items)} testID="bill-items" />
      <Row label={d.delivery} value={d.free} accent testID="bill-delivery" />
      <View style={{ height: t.layout.cardBorderWidth, backgroundColor: t.colors.divider, marginVertical: t.spacing.xxs }} />
      <Row label={d.billTotal} value={money(total)} strong testID="bill-total" />
      {finalAmount != null ? <Row label={d.finalAmount} value={money(finalAmount)} strong testID="bill-final" /> : null}
      <Text variant="caption" weight="400" color="textSecondary" style={{ marginTop: t.spacing.xs }}>{d.payNote(vendorName)}</Text>
      {hasWeighedItems(lines) && finalAmount == null ? <Text variant="caption" weight="400" color="textSecondary">{d.weightNote}</Text> : null}
    </View>
  );
}
