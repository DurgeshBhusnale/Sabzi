import { View } from 'react-native';
import { CalendarClock, CircleCheck, CircleX, Clock, House, MapPin, Store } from 'lucide-react-native';
import { addressLine, raisedLines, type OrderDetail } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Banner, Button, Card, Icon, SectionLabel, Text, type LucideIcon } from '../../ui';
import { en } from '../../i18n/en';
import { BillDetails, OrderItemRow } from './BillDetails';
import { OrderTimeline } from './OrderTimeline';
import { footerActions, money, orderTimeline, statusLine, visitLabel, type FooterAction } from './orderView';
import type { CardNotice } from './useReorder';

function RouteRow({ icon, title, sub, accent = false, testID }: { icon: LucideIcon; title: string; sub?: string; accent?: boolean; testID?: string }) {
  const t = useTheme();
  return (
    <View testID={testID} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: t.spacing.sm }}>
      <View style={{ width: t.layout.iconSize + t.spacing.xxs, alignItems: 'center', paddingTop: t.spacing.xxs / 2 }}>
        <Icon icon={icon} color={accent ? 'accent' : 'textPrimary'} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="label" weight="600" color={accent ? 'accent' : 'textPrimary'}>{title}</Text>
        {sub ? <Text variant="bodySmall" color="textSecondary">{sub}</Text> : null}
      </View>
    </View>
  );
}

/** Dotted connector between the vendor and the address (ref 05). */
function Connector() {
  const t = useTheme();
  return (
    <View style={{ width: t.layout.iconSize + t.spacing.xxs, alignItems: 'center', gap: t.spacing.xxs / 2, paddingVertical: t.spacing.xxs }}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={{ width: 2, height: 2, borderRadius: 1, backgroundColor: t.colors.textMuted }} />
      ))}
    </View>
  );
}

export type DetailHandlers = {
  onCancel: () => void;
  onAcceptPrice: () => void;
  onDispute: () => void;
  onReorder: () => void;
};

/**
 * Order detail body (spec §4.10, ref 05): status line, vendor → address (or gate), visit, timeline, notes, items
 * (old → new price for changed lines) and bill details.
 */
export function OrderDetailView({ order: o, now = new Date(), disputeSent = false, error }: { order: OrderDetail; now?: Date; disputeSent?: boolean; error?: string | null }) {
  const t = useTheme();
  const d = en.account.detail;
  const raised = raisedLines(o.lines);
  const label = o.address.label ? d.addressLabel[o.address.label] ?? d.door : d.door;
  const closedBad = o.status === 'rejected' || o.status === 'cancelled' || o.status === 'expired' || o.status === 'not_delivered';
  const done = o.status === 'delivered' || o.status === 'confirmed';
  return (
    <View style={{ gap: t.spacing.lg }} testID={`order-detail-${o.status}`}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: t.spacing.sm }} testID="status-line">
        <Icon icon={closedBad ? CircleX : done ? CircleCheck : Clock} color={closedBad ? 'error' : done ? 'accent' : 'dealAmberText'} />
        <Text variant="label" weight="600" style={{ flex: 1 }}>{statusLine(o, now)}</Text>
      </View>

      {o.status === 'price_changed' && raised.length ? <Banner kind="deal" message={d.priceReview(o.vendor_name, raised.length, money(o.total))} testID="price-review" /> : null}
      {error ? <Banner kind="error" message={error} testID="detail-error" /> : null}
      {disputeSent || (o.buyer_disputed_at && o.status === 'delivered') ? <Banner kind="success" message={d.notReceivedSent} testID="dispute-sent" /> : null}

      <Card style={{ gap: t.spacing.xxs }}>
        <RouteRow icon={Store} title={o.vendor_name} sub={o.society_name} accent testID="route-vendor" />
        <Connector />
        {o.fulfilment === 'door' ? (
          <RouteRow icon={House} title={label} sub={addressLine({ tower: o.address.tower, flat_no: o.address.flat_no, society_name: o.society_name })} testID="route-door" />
        ) : (
          <RouteRow icon={MapPin} title={o.gate_name ? d.pickup(o.gate_name) : d.pickupGeneric} sub={o.society_name} testID="route-pickup" />
        )}
        <View style={{ height: t.layout.cardBorderWidth, backgroundColor: t.colors.divider, marginVertical: t.spacing.xs }} />
        <RouteRow icon={CalendarClock} title={visitLabel(o, now)} testID="route-visit" />
      </Card>

      <View style={{ gap: t.spacing.sectionHeaderGap }}>
        <SectionLabel>{d.timeline}</SectionLabel>
        <Card>
          <OrderTimeline steps={orderTimeline(o)} now={now} />
        </Card>
      </View>

      {o.vendor_note ? (
        <Card tint="muted" testID="vendor-note" style={{ gap: t.spacing.xxs }}>
          <Text variant="caption" color="textSecondary">{d.vendorNote(o.vendor_name)}</Text>
          <Text>{`“${o.vendor_note}”`}</Text>
        </Card>
      ) : null}

      <View style={{ gap: t.spacing.sectionHeaderGap }}>
        <SectionLabel>{d.items}</SectionLabel>
        <Card style={{ gap: t.spacing.xxs }}>
          {o.lines.map((l) => (
            <OrderItemRow key={l.item_id} line={l} />
          ))}
        </Card>
      </View>

      <View style={{ gap: t.spacing.sectionHeaderGap }}>
        <SectionLabel>{d.bill}</SectionLabel>
        <Card>
          <BillDetails lines={o.lines} total={Number(o.total)} finalAmount={o.final_amount != null ? Number(o.final_amount) : null} vendorName={o.vendor_name} />
        </Card>
      </View>

      {o.buyer_note ? (
        <Card tint="muted" testID="buyer-note" style={{ gap: t.spacing.xxs }}>
          <Text variant="caption" color="textSecondary">{d.yourNote}</Text>
          <Text>{`“${o.buyer_note}”`}</Text>
        </Card>
      ) : null}
    </View>
  );
}

/** Footer buttons by state: Cancel · Accept new price + Cancel · Reorder + "I didn't get it" · Reorder. */
/** `notice`: the answer to a footer tap (an error, or reorder's "some items left out"), shown just above the buttons. */
export function OrderDetailFooter({
  order: o,
  now = new Date(),
  busy = null,
  disputeSent = false,
  handlers,
  notice = null,
}: {
  order: OrderDetail;
  now?: Date;
  busy?: FooterAction | null;
  disputeSent?: boolean;
  handlers: DetailHandlers;
  notice?: CardNotice | null;
}) {
  const t = useTheme();
  const d = en.account.detail;
  const actions = footerActions(o, now).filter((a) => !(a === 'dispute' && disputeSent));
  const note = notice ? <Banner kind={notice.kind} message={notice.message} actionLabel={notice.actionLabel} onAction={notice.onAction} testID="detail-notice" /> : null;
  if (!actions.length) return note;
  const node = (a: FooterAction) => {
    switch (a) {
      case 'cancel':
        return <Button key={a} label={d.cancelOrder} variant={actions.includes('accept_price') ? 'tertiary' : 'destructive'} loading={busy === 'cancel'} disabled={!!busy && busy !== 'cancel'} onPress={handlers.onCancel} testID="detail-cancel" />;
      case 'accept_price':
        return <Button key={a} label={d.acceptPrice} loading={busy === 'accept_price'} disabled={!!busy && busy !== 'accept_price'} onPress={handlers.onAcceptPrice} testID="detail-accept-price" />;
      case 'dispute':
        return <Button key={a} label={d.notReceived} variant="tertiary" loading={busy === 'dispute'} onPress={handlers.onDispute} testID="detail-dispute" />;
      case 'reorder':
        return <Button key={a} label={d.reorder} loading={busy === 'reorder'} onPress={handlers.onReorder} testID="detail-reorder" />;
    }
  };
  return (
    <View style={{ gap: t.spacing.xs }}>
      {note}
      {actions.map(node)}
    </View>
  );
}
