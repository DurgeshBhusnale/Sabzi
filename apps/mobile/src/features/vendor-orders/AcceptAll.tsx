import { useState } from 'react';
import { View } from 'react-native';
import { answerOrderSchema, bulkAcceptable, formatRupees, type VendorOrder } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Banner, BottomSheet, Button, Text } from '../../ui';
import { AppErrorException } from '../../lib/errors';
import { track } from '../../lib/analytics';
import { en } from '../../i18n/en';
import { firstName } from './logic';
import type { AnswerFn } from './OrderCard';

const s = en.vendorOrders;

export type AcceptFailure = { order: VendorOrder; message: string };

/**
 * Accept the orders one by one with `answer_order` (as the web portal does), reporting progress. Returns the ones that
 * failed with their message; the rest are accepted even when one fails.
 */
export async function runAcceptAll(orders: VendorOrder[], answer: AnswerFn, onProgress: (done: number) => void = () => undefined): Promise<AcceptFailure[]> {
  const failed: AcceptFailure[] = [];
  for (let i = 0; i < orders.length; i++) {
    onProgress(i + 1);
    const o = orders[i]!;
    try {
      await answer(answerOrderSchema.parse({ order_id: o.id, action: 'accept', note: null }));
    } catch (e) {
      failed.push({ order: o, message: e instanceof AppErrorException || e instanceof Error ? e.message : en.errors.unknown });
    }
  }
  return failed;
}

/**
 * "Accept all" for one visit (spec §6.4): shown when 2 or more new orders can be accepted without a reply. Orders with a
 * buyer note and orders waiting on a new price are left out, and the sheet says so.
 */
export function AcceptAll({ orders, now, onAnswer, onDone, testID }: { orders: VendorOrder[]; now: Date; onAnswer: AnswerFn; onDone: (msg: string) => void; testID: string }) {
  const t = useTheme();
  const { accept, skipped } = bulkAcceptable(orders, now);
  const [open, setOpen] = useState(false);
  const [running, setRunning] = useState<number | null>(null);
  const [todo, setTodo] = useState<VendorOrder[] | null>(null);
  const [failed, setFailed] = useState<AcceptFailure[]>([]);
  if (accept.length < 2 && !open) return null;
  const list = todo ?? accept;
  const total = list.reduce((n, o) => n + Number(o.total), 0);
  const go = async () => {
    setFailed([]);
    setTodo(list); // keep the count steady while the list refreshes underneath
    setRunning(0);
    const fails = await runAcceptAll(list, onAnswer, setRunning);
    setRunning(null);
    track('orders_accepted_all', { orders: list.length, failed: fails.length, skipped_notes: skipped.length });
    if (fails.length) {
      setFailed(fails);
      setTodo(fails.map((f) => f.order));
      return;
    }
    setOpen(false);
    setTodo(null);
    onDone(s.acceptAllDone(list.length));
  };
  const close = () => {
    if (running != null) return;
    setOpen(false);
    setTodo(null);
    setFailed([]);
  };
  return (
    <>
      <Button size="xl" label={s.acceptAll(accept.length, formatRupees(accept.reduce((n, o) => n + Number(o.total), 0)))} onPress={() => setOpen(true)} testID={testID} />
      <BottomSheet
        visible={open}
        onClose={close}
        title={s.acceptAllTitle}
        testID={`${testID}-sheet`}
        footer={
          <Button
            size="xl"
            label={failed.length ? s.retryFailed : s.acceptAllGo(list.length)}
            loading={running != null}
            disabled={running != null || !list.length}
            onPress={go}
            testID={`${testID}-go`}
          />
        }
      >
        <View style={{ gap: t.spacing.sm }}>
          {running != null ? (
            <Text variant="label" testID={`${testID}-progress`}>{s.accepting(running, list.length)}</Text>
          ) : failed.length ? (
            <>
              <Banner kind="error" message={s.acceptAllFailed(failed.length)} testID={`${testID}-failed`} />
              {failed.map((f) => (
                <Text key={f.order.id} variant="bodySmall" color="textSecondary">{`${firstName(f.order.buyer_name)} · ${formatRupees(Number(f.order.total))}: ${f.message}`}</Text>
              ))}
            </>
          ) : (
            <>
              <Text>{s.acceptAllWill(list.length)}</Text>
              <Text variant="label" weight="700">{formatRupees(total)}</Text>
              {skipped.length ? <Banner kind="pending" reveal={false} message={s.acceptAllSkipped(skipped.length)} testID={`${testID}-skipped`} /> : null}
            </>
          )}
        </View>
      </BottomSheet>
    </>
  );
}
