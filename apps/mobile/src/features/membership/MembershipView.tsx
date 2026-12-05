import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { formatPaise, istDateLabel, type MemberRole } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Button, Card, Screen, SectionLabel, Skeleton, Text, TopAppBar } from '../../ui';
import { NetworkBanner } from '../system/NetworkBanner';
import { en } from '../../i18n/en';
import { useMembershipStatus, useMyPayments } from './hooks';
import { statusLine } from './logic';
import { MembershipSheet } from './MembershipSheet';

const m = en.membership;

/** Profile → Membership: status, Renew / Become a member, payment history (spec §7). */
export function MembershipView({ role }: { role: MemberRole }) {
  const t = useTheme();
  const status = useMembershipStatus();
  const payments = useMyPayments();
  const [open, setOpen] = useState(false);
  const s = status.data;

  return (
    <Screen
      header={<TopAppBar title={m.title} onBack={() => router.back()} />}
      refreshing={status.isRefetching}
      onRefresh={() => {
        void status.refetch();
        void payments.refetch();
      }}
    >
      <NetworkBanner dataUpdatedAt={status.dataUpdatedAt || undefined} />
      {!s ? (
        status.isError ? (
          <Card style={{ gap: t.spacing.sm }}>
            <Text>{m.loadError}</Text>
            <Button label={en.common.retry} variant="secondary" onPress={() => void status.refetch()} />
          </Card>
        ) : (
          <View testID="membership-skeleton" style={{ gap: t.spacing.sm }}>
            <Skeleton height={24} width="70%" />
            <Skeleton height={t.heights.buyer} />
          </View>
        )
      ) : (
        <Card style={{ gap: t.spacing.sm }}>
          <Text variant="h2">{statusLine(s, role)}</Text>
          {s.plan ? <Text color="textSecondary">{s.plan.name}</Text> : null}
          <Button
            label={s.source === 'paid' || s.source === 'grace' ? m.renew : m.become}
            size={role === 'vendor' ? 'xl' : 'default'}
            onPress={() => setOpen(true)}
          />
        </Card>
      )}
      <View style={{ gap: t.spacing.xs }}>
        <SectionLabel>{m.payments}</SectionLabel>
        {payments.data && payments.data.length === 0 ? <Text color="textSecondary">{m.noPayments}</Text> : null}
        {(payments.data ?? []).map((p) => (
          <Pressable
            key={p.id}
            accessibilityRole="button"
            onPress={() => router.push(`/account/receipt?id=${p.id}`)}
            style={{ minHeight: t.layout.minTouch, justifyContent: 'center', flexDirection: 'row', alignItems: 'center', gap: t.spacing.xs }}
          >
            <Text style={{ flex: 1 }}>{m.paymentRow(formatPaise(p.amount_paise), istDateLabel(p.paid_at))}</Text>
            {p.status === 'refunded' ? <Text variant="caption" color="textSecondary">{m.refunded}</Text> : null}
          </Pressable>
        ))}
      </View>
      <MembershipSheet visible={open} role={role} onClose={() => setOpen(false)} onMember={() => setOpen(false)} />
    </Screen>
  );
}

/** One payment: date, amount, Razorpay payment id, period covered (spec §7). */
export function ReceiptView({ id }: { id: string }) {
  const t = useTheme();
  const payments = useMyPayments();
  const p = payments.data?.find((x) => x.id === id);
  const row = (label: string, value: string) => (
    <View key={label} style={{ gap: t.spacing.xxs }}>
      <Text variant="caption" color="textSecondary">{label}</Text>
      <Text selectable>{value}</Text>
    </View>
  );
  return (
    <Screen header={<TopAppBar title={m.receiptTitle} onBack={() => router.back()} />}>
      {!payments.data ? (
        <Skeleton height={120} />
      ) : !p ? (
        <Text>{m.receiptMissing}</Text>
      ) : (
        <Card style={{ gap: t.spacing.sm }}>
          {row(m.receipt.plan, p.plan_name ?? m.title)}
          {row(m.receipt.paidOn, istDateLabel(p.paid_at))}
          {row(m.receipt.amount, formatPaise(p.amount_paise))}
          {p.starts_at && p.ends_at ? row(m.receipt.period, m.period(istDateLabel(p.starts_at), istDateLabel(p.ends_at))) : null}
          {row(m.receipt.paymentId, p.razorpay_payment_id ?? '—')}
          {p.status === 'refunded' ? row(m.receipt.refunded, formatPaise(p.refunded_paise)) : null}
        </Card>
      )}
    </Screen>
  );
}
