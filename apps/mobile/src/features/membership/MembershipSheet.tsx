import { useEffect, useReducer, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { formatPaise, planLabel, type CheckoutResult, type ConfirmPayment, type MemberRole, type MembershipStatus } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Banner, BottomSheet, Button, Card, Skeleton, Text } from '../../ui';
import { useOffline } from '../../lib/offline/OfflineProvider';
import { toAppError } from '../../lib/errors';
import { en } from '../../i18n/en';
import { confirmMembershipPayment, createMembershipOrder, membershipKeys, membershipStatus, type CreatedOrder } from './api';
import { payInBrowser } from './checkout';
import { useMembershipStatus } from './hooks';
import { membershipAdvanced, payReducer } from './logic';

export type MembershipSheetDeps = {
  createOrder: () => Promise<CreatedOrder>;
  pay: (orderId: string) => Promise<CheckoutResult>;
  confirm: (ids: ConfirmPayment) => Promise<'activated' | 'already'>;
  sleep: (ms: number) => Promise<void>;
};

const defaultDeps: MembershipSheetDeps = {
  createOrder: () => createMembershipOrder(),
  pay: (orderId) => payInBrowser(orderId),
  confirm: (ids) => confirmMembershipPayment(ids),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
};

/** While the server confirms: check membership_status every 3 s for up to 30 s (spec §7). */
const POLL_EVERY_MS = 3_000;
const POLL_TRIES = 10;
/** After a closed browser: the webhook usually lands within seconds of the payment. */
const CANCEL_TRIES = 3;

/** "Become a member": opened from a gate (Place order / Publish) or from Profile → Membership. */
export function MembershipSheet({
  visible,
  role,
  onClose,
  onMember,
  deps = defaultDeps,
}: {
  visible: boolean;
  role: MemberRole;
  onClose: () => void;
  /** Called once a payment has made them a member (the gate then retries what they were doing). */
  onMember: () => void;
  deps?: MembershipSheetDeps;
}) {
  const t = useTheme();
  const qc = useQueryClient();
  const { online } = useOffline();
  const q = useMembershipStatus({ enabled: visible });
  const [state, dispatch] = useReducer(payReducer, 'idle');
  const [msg, setMsg] = useState<string | null>(null);
  /** Status when the last Pay started; null when they haven't tapped Pay since the sheet opened. */
  const payStart = useRef<{ before: MembershipStatus | undefined } | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // Each time the sheet opens it starts fresh (state adjusted during render, not in an effect).
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      dispatch({ type: 'reset' });
      setMsg(null);
    }
  }

  const landed = async (before: MembershipStatus | undefined) => {
    try {
      const s = await membershipStatus();
      qc.setQueryData(membershipKeys.status, s);
      return membershipAdvanced(before, s);
    } catch {
      return false;
    }
  };
  const finish = () => {
    void qc.invalidateQueries({ queryKey: membershipKeys.all });
    if (mounted.current) onMember();
  };

  const pay = async () => {
    const before = q.data;
    payStart.current = { before };
    setMsg(null);
    dispatch({ type: 'start' });
    if (!online) return dispatch({ type: 'offline' });
    let order: CreatedOrder;
    try {
      order = await deps.createOrder();
    } catch (e) {
      setMsg(toAppError(e).message);
      return dispatch({ type: 'error' });
    }
    dispatch({ type: 'created' });
    const result = await deps.pay(order.order_id);
    dispatch({ type: 'result', result });
    if (result.status === 'cancelled') {
      // The browser can close after Razorpay took the money; the webhook may already have made them a member,
      // or land in a few seconds. Check a few times so they aren't invited to pay twice.
      for (let i = 0; i < CANCEL_TRIES; i++) {
        if (i > 0) await deps.sleep(POLL_EVERY_MS);
        if (!mounted.current) return;
        if (await landed(before)) {
          dispatch({ type: 'statusActive' });
          return finish();
        }
      }
      return;
    }
    if (result.status === 'failed') {
      setMsg(en.membership.failed(result.reason));
      return;
    }
    try {
      await deps.confirm(result.ids);
      dispatch({ type: 'confirmed' });
      return finish();
    } catch {
      for (let i = 0; i < POLL_TRIES; i++) {
        await deps.sleep(POLL_EVERY_MS);
        if (!mounted.current) return;
        if (await landed(before)) {
          dispatch({ type: 'statusActive' });
          return finish();
        }
      }
      setMsg(en.membership.confirmLate);
      dispatch({ type: 'confirmFailed' });
    }
  };

  // A later status read (app back in front, pull to refresh, the webhook) that shows the payment also counts.
  useEffect(() => {
    if (!visible || (state !== 'cancelled' && state !== 'failed') || !payStart.current || !q.data) return;
    if (membershipAdvanced(payStart.current.before, q.data)) {
      payStart.current = null;
      dispatch({ type: 'statusActive' });
      finish();
    }
  }, [q.data, state, visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const s = q.data;
  const m = en.membership;
  let body: React.ReactNode;
  if (!s && !online) {
    body = <Banner kind="offline" testID="membership-offline" message={m.offline} />;
  } else if (!s && q.isError) {
    body = (
      <View style={{ gap: t.spacing.sm }}>
        <Text>{m.loadError}</Text>
        <Button label={en.common.retry} variant="secondary" onPress={() => void q.refetch()} />
      </View>
    );
  } else if (!s) {
    body = (
      <View testID="membership-skeleton" style={{ gap: t.spacing.sm }}>
        <Skeleton height={24} width="60%" />
        <Skeleton height={16} />
        <Skeleton height={t.heights.buyer} />
      </View>
    );
  } else if (!s.payments_enabled) {
    body = (
      <View style={{ gap: t.spacing.sm }}>
        <Text>{m.contactUs}</Text>
        <Button label={m.help} variant="secondary" onPress={() => { onClose(); router.push('/account/help'); }} />
      </View>
    );
  } else if (role === 'vendor' && s.vendor_verified === false) {
    body = <Text>{m.notVerified}</Text>;
  } else if (!s.plan) {
    body = <Text>{m.notOnSale}</Text>;
  } else {
    const working = state === 'creating' || state === 'paying' || state === 'confirming';
    body = (
      <View style={{ gap: t.spacing.md }}>
        {!online ? <Banner kind="offline" testID="membership-offline" message={m.offline} /> : null}
        <Card style={{ gap: t.spacing.xs }}>
          <Text variant="h2">{s.plan.name}</Text>
          <Text variant="price">{planLabel(s.plan)}</Text>
          {s.plan.perks.map((p) => (
            <Text key={p} color="textSecondary">{p}</Text>
          ))}
        </Card>
        {state === 'paying' ? <Text color="textSecondary">{m.paying}</Text> : null}
        {state === 'confirming' ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.xs }}>
            <ActivityIndicator color={t.colors.primary} />
            <Text color="textSecondary">{m.confirming}</Text>
          </View>
        ) : null}
        {state === 'cancelled' ? <Banner kind="info" message={m.cancelled} /> : null}
        {state === 'offline' ? <Banner kind="offline" message={m.offline} /> : null}
        {msg && (state === 'failed' || state === 'error') ? <Banner kind="error" message={msg} /> : null}
        <Button
          testID="membership-pay"
          label={m.pay(formatPaise(s.plan.price_paise))}
          size={role === 'vendor' ? 'xl' : 'default'}
          loading={working}
          onPress={() => void pay()}
        />
        <Text variant="caption" color="textSecondary">{m.refundLine}</Text>
      </View>
    );
  }

  return (
    <BottomSheet visible={visible} onClose={onClose} title={m.sheetTitle(role)} testID="membership-sheet">
      {body}
    </BottomSheet>
  );
}
