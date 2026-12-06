import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { LIMITS, type Address } from '@sabzi/shared';
import { Screen, TopAppBar } from '../../src/ui';
import { AddressesView } from '../../src/features/account-shop/AddressesView';
import { addressTitle } from '../../src/features/account-shop/AddressCard';
import { useAddresses } from '../../src/features/account-shop/hooks';
import { addressKeys, removeAddress } from '../../src/features/address/api';
import { buyerKeys, useSocieties } from '../../src/features/buyer/hooks';
import { setPrimarySociety, societyServed } from '../../src/features/buyer/api';
import { setActiveSociety, useBuyer } from '../../src/features/buyer/BuyerContext';
import { NetworkBanner } from '../../src/features/system/NetworkBanner';
import { useOffline } from '../../src/lib/offline/OfflineProvider';
import { currentPosition, locationPermission, requestLocationPermission } from '../../src/lib/permissions';
import { AppErrorException } from '../../src/lib/errors';
import { track } from '../../src/lib/analytics';
import { en } from '../../src/i18n/en';

type Msg = { kind: 'success' | 'error' | 'info'; text: string };
const errText = (e: unknown) => (e instanceof AppErrorException ? e.message : en.errors.unknown);

/**
 * Select your society / saved addresses (spec §4.9, ref 10). Opened from the Home header (`pick=1`: going back after
 * a pick) and from Profile → Saved addresses.
 */
export default function Addresses() {
  const { pick } = useLocalSearchParams<{ pick?: string }>();
  const picking = pick === '1';
  const q = useAddresses();
  const societies = useSocieties();
  const qc = useQueryClient();
  const { online } = useOffline();
  const { societyId, setSocietyId } = useBuyer();
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg | null>(null);

  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: addressKeys.all }), qc.invalidateQueries({ queryKey: buyerKeys.mine })]);
  const notServed = (name: string, id: string) => {
    track('society_not_served', { society_id: id, context: 'addresses' });
    return router.push({ pathname: '/buyer-setup/not-served', params: { name, id } });
  };
  const act = async (id: string, fn: () => Promise<unknown>, done: string) => {
    setBusyId(id);
    setMsg(null);
    try {
      await fn();
      setMsg({ kind: 'success', text: done });
    } catch (e) {
      setMsg({ kind: 'error', text: errText(e) });
    } finally {
      setBusyId(null);
      await refresh();
    }
  };

  return (
    <Screen
      header={<TopAppBar title={en.account.addresses.title} onBack={() => router.back()} />}
      refreshing={q.isRefetching}
      onRefresh={() => {
        void q.refetch();
        void societies.refetch();
      }}
    >
      <NetworkBanner dataUpdatedAt={q.dataUpdatedAt || undefined} />
      <AddressesView
        addresses={q.data}
        loading={q.isLoading}
        error={q.isError}
        offline={!online}
        activeId={societyId}
        societies={societies.data ?? []}
        societiesLoading={societies.isLoading}
        position={pos}
        locating={locating}
        busyId={busyId}
        message={msg}
        handlers={{
          onRetry: () => void q.refetch(),
          onSelect: (a: Address) => {
            // A saved society that lost its vendors keeps the existing "not served" behaviour.
            if (!a.served) return notServed(a.society_name, a.society_id);
            setSocietyId(a.society_id);
            track('society_selected', { society_id: a.society_id, context: 'switch' });
            if (picking && router.canGoBack()) router.back();
          },
          onEdit: (a) => router.push({ pathname: '/buyer/address-edit', params: { societyId: a.society_id } }),
          onMakeDefault: (a) => {
            track('address_made_default', { society_id: a.society_id });
            void act(a.society_id, () => setPrimarySociety(a.society_id), en.account.addresses.defaultSet(addressTitle(a)));
          },
          onRemove: (a) =>
            void act(
              a.society_id,
              async () => {
                await removeAddress(a.society_id);
                track('address_removed', { society_id: a.society_id });
                // The active society went away: fall back to the (new) primary one.
                if (societyId === a.society_id) setActiveSociety(null);
              },
              en.account.addresses.removed,
            ),
          onPickSociety: async (s) => {
            if ((q.data?.length ?? 0) >= LIMITS.maxSocieties) return setMsg({ kind: 'error', text: en.account.addresses.full });
            setBusyId(s.id);
            setMsg(null);
            try {
              if (!(await societyServed(s.id))) return notServed(s.name, s.id);
              router.push({ pathname: '/buyer/address-edit', params: { societyId: s.id, ...(picking ? { returnTo: 'home' } : {}) } });
            } catch (e) {
              setMsg({ kind: 'error', text: errText(e) });
            } finally {
              setBusyId(null);
            }
          },
          onNotListed: (name) => {
            track('society_not_listed', { context: 'addresses' });
            router.push({ pathname: '/buyer-setup/not-served', params: { name } });
          },
          onUseLocation: async () => {
            setLocating(true);
            setMsg(null);
            try {
              const ok = (await locationPermission()) === 'granted' || (await requestLocationPermission()) === 'granted';
              const p = ok ? await currentPosition() : null;
              setPos(p);
              if (!p) setMsg({ kind: 'info', text: en.buyer.locationOffSearch });
            } finally {
              setLocating(false);
            }
          },
        }}
      />
    </Screen>
  );
}
