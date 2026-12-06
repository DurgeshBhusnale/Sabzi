import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { EmptyState, Screen, SkeletonBlock, TopAppBar } from '../../src/ui';
import { AddressEditView } from '../../src/features/account-shop/AddressEditView';
import { useAddresses } from '../../src/features/account-shop/hooks';
import { addressKeys, saveAddress } from '../../src/features/address/api';
import { buyerKeys, useSocieties } from '../../src/features/buyer/hooks';
import { useBuyer } from '../../src/features/buyer/BuyerContext';
import { AppErrorException } from '../../src/lib/errors';
import { track } from '../../src/lib/analytics';
import { en } from '../../src/i18n/en';

/** Add or edit an address (spec §4.9): params `societyId`, optional `returnTo=home` (opened from the Home header). */
export default function AddressEdit() {
  const { societyId = '', returnTo } = useLocalSearchParams<{ societyId?: string; returnTo?: string }>();
  const addresses = useAddresses();
  const societies = useSocieties();
  const qc = useQueryClient();
  const { setSocietyId } = useBuyer();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const existing = addresses.data?.find((a) => a.society_id === societyId);
  const name = existing?.society_name ?? societies.data?.find((s) => s.id === societyId)?.name;
  const c = en.account.addressEdit;
  const header = <TopAppBar title={existing ? c.titleEdit : c.titleNew} onBack={() => router.back()} />;

  if (addresses.isLoading || (!name && societies.isLoading)) {
    return (
      <Screen header={header}>
        <SkeletonBlock kind="list" count={3} />
      </Screen>
    );
  }
  if (!name) {
    return (
      <Screen header={header}>
        <EmptyState illustration="pin" title={c.missingSociety} actionLabel={en.nav.back} onAction={() => router.back()} testID="address-missing" />
      </Screen>
    );
  }
  return (
    <Screen header={header}>
      <AddressEditView
        societyId={societyId}
        societyName={name}
        initial={{ label: existing ? existing.label : 'home', tower: existing?.tower ?? '', flat_no: existing?.flat_no ?? '' }}
        busy={busy}
        error={error}
        onSave={async (v) => {
          setBusy(true);
          setError(null);
          try {
            await saveAddress(v);
            track('address_saved', { context: existing ? 'edit' : 'new', has_tower: !!v.tower });
            if (!existing) {
              // A new address becomes the one the buyer is shopping for.
              setSocietyId(societyId);
              track('society_selected', { society_id: societyId, context: 'new_address' });
            }
            await Promise.all([qc.invalidateQueries({ queryKey: addressKeys.all }), qc.invalidateQueries({ queryKey: buyerKeys.mine })]);
            if (returnTo === 'home') router.dismissTo('/(buyer)/home');
            else router.back();
          } catch (e) {
            setError(e instanceof AppErrorException ? e.message : en.errors.unknown);
          } finally {
            setBusy(false);
          }
        }}
      />
    </Screen>
  );
}
