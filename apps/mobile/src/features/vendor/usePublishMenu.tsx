import { useState } from 'react';
import { publishMenu } from './api';
import { useInvalidateVendor, vendorKeys } from './hooks';
import { useOffline } from '../../lib/offline/OfflineProvider';
import { AppErrorException } from '../../lib/errors';
import { track } from '../../lib/analytics';
import { en } from '../../i18n/en';
import { useMembershipGate } from '../membership/gate';

export type PublishItems = Parameters<typeof publishMenu>[0];
export type PublishResult = { queued: true } | { queued: false; followers: number };

/**
 * Publish or update today's menu (V-05, revamp spec §6.5): the membership gate on the first publish of the day (editing
 * an already published menu is allowed, as on the server), the offline queue and the `menu_published` event.
 * `publish` resolves with the result, or null when it failed (see `error`) or waits on the membership sheet.
 */
export function usePublishMenu({ publishedToday, hadLastMenu, onDone }: { publishedToday: boolean; hadLastMenu: boolean; onDone: (r: PublishResult) => void }) {
  const invalidate = useInvalidateVendor();
  const offline = useOffline();
  const gate = useMembershipGate('vendor');
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queued, setQueued] = useState(false);

  const publish = async (items: PublishItems, opts: { member?: boolean } = {}): Promise<void> => {
    if (gate.blocked && !publishedToday && !opts.member) {
      gate.openFor(() => void publish(items, { member: true }));
      return;
    }
    setPublishing(true);
    setError(null);
    setQueued(false);
    try {
      const r = await offline.runOrQueue('publish_menu', { items }, 'menu', (cid) => publishMenu(items, cid));
      track('menu_published', { items: items.length, queued: r.queued, republish: publishedToday, followers: r.queued ? null : r.result.followers, had_last_menu: hadLastMenu });
      if (r.queued) {
        setQueued(true);
        setError(en.system.queuedMenu);
        onDone({ queued: true });
        return;
      }
      await invalidate(vendorKeys.today);
      onDone({ queued: false, followers: r.result.followers });
    } catch (e) {
      if (e instanceof AppErrorException && e.appError.code === 'membership_required') {
        void gate.refetch();
        gate.openFor(() => void publish(items, { member: true }));
        return;
      }
      setError(e instanceof AppErrorException ? e.message : en.errors.network);
    } finally {
      setPublishing(false);
    }
  };

  return {
    publish,
    publishing,
    /** The last failure, or the "saved, will go live when online" note when `queued`. */
    error,
    queued,
    clearError: () => {
      setError(null);
      setQueued(false);
    },
    sheet: gate.sheet,
  };
}
