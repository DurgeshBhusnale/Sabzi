import type { VendorOrder } from '@sabzi/shared';
import { Dialog } from '../../ui';
import { en } from '../../i18n/en';
import type { TodayStop } from '../vendor/arrival';
import { skipWarning } from './logic';

/** V-12 "Not going today?" confirm; warns first when the visit has open orders (they will be rejected). */
export function SkipStopDialog({ stop, orders, date, onConfirm, onCancel }: { stop: TodayStop | null; orders: VendorOrder[] | undefined; date?: string; onConfirm: () => void; onCancel: () => void }) {
  const warning = stop ? skipWarning(orders, stop.stopId, date) : null;
  return (
    <Dialog
      visible={!!stop}
      kind="destructive"
      title={stop ? en.vendor.notGoingQ(stop.societyName) : ''}
      body={stop ? [warning, en.vendor.notGoingBody(stop.followers)].filter(Boolean).join(' ') : ''}
      confirmLabel={en.vendor.yesTell}
      cancelLabel={en.common.cancel}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}
