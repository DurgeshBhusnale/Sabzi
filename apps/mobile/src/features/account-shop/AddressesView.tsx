import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { LocateFixed, Pencil, Plus, Star, Trash2 } from 'lucide-react-native';
import { LIMITS, type Address, type LatLng } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Banner, BottomSheet, Button, Dialog, EmptyState, Icon, SectionLabel, SkeletonBlock, Snackbar, StatusPill, Text, TextInput, type LucideIcon } from '../../ui';
import { SocietyList } from '../buyer/SocietyPicker';
import type { Society } from '../buyer/types';
import { en } from '../../i18n/en';
import { AddressCard, addressTitle } from './AddressCard';

function MenuRow({ icon, label, onPress, danger = false, testID }: { icon: LucideIcon; label: string; onPress: () => void; danger?: boolean; testID?: string }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm, minHeight: t.layout.listRowWithImage, opacity: pressed ? 0.7 : 1 })}
    >
      <Icon icon={icon} color={danger ? 'error' : 'textPrimary'} />
      <Text variant="label" color={danger ? 'error' : 'textPrimary'}>{label}</Text>
    </Pressable>
  );
}

export type AddressesHandlers = {
  onSelect: (a: Address) => void;
  onEdit: (a: Address) => void;
  onMakeDefault: (a: Address) => void;
  onRemove: (a: Address) => void;
  /** a society from search that is not saved yet */
  onPickSociety: (s: Society) => void;
  onNotListed: (q: string) => void;
  onUseLocation: () => void;
  onRetry: () => void;
};

/**
 * Select your society / saved addresses (spec §4.9, ref 10): search societies, Use my location, + Add new address,
 * saved list (max 3) with Selected chip and a ⋮ menu (Edit, Make default, Remove).
 */
export function AddressesView({
  addresses,
  loading,
  error,
  offline,
  activeId,
  societies,
  societiesLoading,
  position,
  locating,
  busyId,
  message,
  handlers: h,
}: {
  addresses: Address[] | undefined;
  loading: boolean;
  error: boolean;
  offline: boolean;
  activeId: string | null;
  societies: Society[];
  societiesLoading: boolean;
  position: LatLng | null;
  locating: boolean;
  busyId?: string | null;
  message?: { kind: 'success' | 'error' | 'info'; text: string } | null;
  handlers: AddressesHandlers;
}) {
  const t = useTheme();
  const c = en.account.addresses;
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [menu, setMenu] = useState<Address | null>(null);
  const [remove, setRemove] = useState<Address | null>(null);
  const list = addresses ?? [];
  const full = list.length >= LIMITS.maxSocieties;
  const picking = adding || !!q.trim() || !!position;
  const saved = new Map(list.map((a) => [a.society_id, a]));

  const savedList = () => {
    if (!addresses) {
      if (loading) return <View testID="addresses-loading"><SkeletonBlock kind="list" count={2} /></View>;
      if (offline) return <EmptyState illustration="offline" art="offline" title={en.account.orders.offlineTitle} body={en.system.offlineBody} actionLabel={en.common.retry} onAction={h.onRetry} testID="addresses-offline" />;
      if (error) return <EmptyState illustration="pin" art="error" title={c.loadError} body={en.account.orders.loadErrorBody} actionLabel={en.common.retry} onAction={h.onRetry} testID="addresses-error" />;
      return null;
    }
    if (!list.length) return <EmptyState illustration="pin" art="pickSociety" title={c.emptyTitle} body={c.emptyBody} actionLabel={c.addNew} onAction={() => setAdding(true)} testID="addresses-empty" />;
    return (
      <View style={{ gap: t.spacing.sectionHeaderGap }} testID="saved-addresses">
        <SectionLabel>{c.saved}</SectionLabel>
        {list.map((a) => (
          <AddressCard key={a.society_id} address={a} selected={a.society_id === activeId} onSelect={() => h.onSelect(a)} onMenu={() => setMenu(a)} />
        ))}
      </View>
    );
  };

  return (
    <View style={{ gap: t.spacing.md }}>
      <TextInput kind="search" placeholder={c.search} value={q} onChangeText={setQ} testID="address-search" />
      <View style={{ flexDirection: 'row', gap: t.spacing.xs }}>
        <View style={{ flex: 1 }}>
          <Button label={c.useLocation} icon={LocateFixed} variant="secondary" loading={locating} onPress={h.onUseLocation} testID="use-location" />
        </View>
        <View style={{ flex: 1 }}>
          <Button label={c.addNew} icon={Plus} variant="secondary" disabled={full} onPress={() => setAdding(true)} testID="add-address" />
        </View>
      </View>
      {full ? <Text variant="caption" color="textSecondary" testID="addresses-full">{c.full}</Text> : null}
      {message ? <Snackbar kind={message.kind} message={message.text} testID="addresses-message" /> : null}
      {error && addresses ? <Banner reveal={false} kind="error" message={c.loadError} actionLabel={en.common.retry} onAction={h.onRetry} /> : null}
      {picking ? (
        <View style={{ gap: t.spacing.xs }} testID="society-results">
          {adding && !q.trim() ? <Text variant="bodySmall" color="textSecondary">{c.pickToAdd}</Text> : null}
          <SocietyList
            societies={societies}
            q={q}
            position={position}
            loading={societiesLoading}
            busyId={busyId}
            onNotListed={h.onNotListed}
            onPick={(s) => {
              const a = saved.get(s.id);
              if (a) h.onSelect(a);
              else h.onPickSociety(s);
            }}
            rightFor={(s) => (saved.has(s.id) ? <StatusPill status={s.id === activeId ? 'verified' : 'waiting'} label={s.id === activeId ? c.selected : c.savedChip} /> : undefined)}
          />
        </View>
      ) : null}
      {savedList()}

      <BottomSheet visible={!!menu} onClose={() => setMenu(null)} title={menu ? addressTitle(menu) : undefined} testID="address-menu">
        {menu ? (
          <View>
            <MenuRow icon={Pencil} label={c.edit} testID="menu-edit" onPress={() => { const a = menu; setMenu(null); h.onEdit(a); }} />
            {!menu.is_primary ? <MenuRow icon={Star} label={c.makeDefault} testID="menu-default" onPress={() => { const a = menu; setMenu(null); h.onMakeDefault(a); }} /> : null}
            {list.length > 1 ? <MenuRow icon={Trash2} label={c.remove} danger testID="menu-remove" onPress={() => { const a = menu; setMenu(null); setRemove(a); }} /> : null}
          </View>
        ) : null}
      </BottomSheet>
      <Dialog
        visible={!!remove}
        kind="destructive"
        title={remove ? c.removeTitle(addressTitle(remove)) : ''}
        body={c.removeBody}
        confirmLabel={c.remove}
        cancelLabel={en.common.cancel}
        onCancel={() => setRemove(null)}
        onConfirm={() => {
          const a = remove;
          setRemove(null);
          if (a) h.onRemove(a);
        }}
      />
    </View>
  );
}
