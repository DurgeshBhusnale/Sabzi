import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Building2, ChevronRight, LocateFixed } from 'lucide-react-native';
import { distanceMeters, formatDistance, PILOT_AREA_LABELS, type LatLng } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Banner, Button, EmptyState, Icon, SectionLabel, SkeletonBlock, Text, TextInput } from '../../ui';
import type { Society } from './types';
import { en } from '../../i18n/en';

/** Search filter + "Near you" ordering, shared by the onboarding picker and Select your society. */
export function rankSocieties(societies: Society[], q: string, position: LatLng | null): { s: Society; d: number | null }[] {
  const f = societies.filter((s) => s.name.toLowerCase().includes(q.trim().toLowerCase()));
  if (!position) return f.map((s) => ({ s, d: null }));
  return f.map((s) => ({ s, d: distanceMeters(position, s) })).sort((a, b) => a.d! - b.d!);
}

/** One society row (ref 10): icon tile, name, area · distance, optional right node. */
export function SocietyRow({ society: s, distance, onPress, right, busy = false }: { society: Society; distance: number | null; onPress: () => void; right?: ReactNode; busy?: boolean }) {
  const t = useTheme();
  const tile = t.layout.minTouch - t.spacing.xxs;
  return (
    <Pressable
      testID={`society-${s.name}`}
      accessibilityRole="button"
      accessibilityLabel={s.name}
      accessibilityState={{ busy }}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: t.spacing.sm,
        minHeight: t.layout.listRowWithImage + t.spacing.xs,
        paddingVertical: t.spacing.xs,
        borderBottomWidth: t.layout.cardBorderWidth,
        borderBottomColor: t.colors.divider,
        opacity: pressed || busy ? 0.6 : 1,
      })}
    >
      <View style={{ width: tile, height: tile, borderRadius: t.radius.tile, backgroundColor: t.colors.surface2, alignItems: 'center', justifyContent: 'center' }}>
        <Icon icon={Building2} size={20} color="textSecondary" />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="label" weight="600" numberOfLines={1}>{s.name}</Text>
        <Text variant="caption" weight="400" color="textSecondary" numberOfLines={1}>
          {[PILOT_AREA_LABELS[s.area], distance != null ? en.buyer.kmAway(formatDistance(distance)) : null].filter(Boolean).join(' · ')}
        </Text>
      </View>
      {busy ? <Text color="primary">…</Text> : right ?? <Icon icon={ChevronRight} size={16} color="textMuted" />}
    </Pressable>
  );
}

/** Results list with the "My society isn't listed" way out (B-01 / B-02). */
export function SocietyList({
  societies,
  q,
  position,
  loading,
  onPick,
  onNotListed,
  busyId,
  rightFor,
}: {
  societies: Society[];
  q: string;
  position: LatLng | null;
  loading: boolean;
  onPick: (s: Society) => void;
  onNotListed: (q: string) => void;
  busyId?: string | null;
  rightFor?: (s: Society) => ReactNode;
}) {
  const t = useTheme();
  const list = useMemo(() => rankSocieties(societies, q, position), [societies, q, position]);
  if (loading) return <SkeletonBlock kind="list" count={4} />;
  return (
    <View style={{ gap: t.spacing.xs }}>
      {list.length === 0 ? (
        <EmptyState illustration="search" art="noResults" title={en.buyer.noSearchResults(q)} actionLabel={en.buyer.notListed} onAction={() => onNotListed(q)} testID="no-society" />
      ) : (
        <View>
          <SectionLabel>{position ? en.buyer.nearYou : en.buyer.allSocieties}</SectionLabel>
          {list.map(({ s, d }) => (
            <SocietyRow key={s.id} society={s} distance={d} busy={busyId === s.id} onPress={() => onPick(s)} right={rightFor?.(s)} />
          ))}
        </View>
      )}
      <Pressable accessibilityRole="button" onPress={() => onNotListed(q)} style={{ minHeight: t.layout.minTouch, justifyContent: 'center' }} testID="not-listed">
        <Text weight="600" color="accent" align="center">{en.buyer.notListed}</Text>
      </Pressable>
    </View>
  );
}

/** B-01 list restyled like "Select your society" (ref 10): search, GPS "Near you" ordering, search by name always. */
export function SocietyPicker({
  societies,
  loading,
  position,
  locating,
  locationOff,
  onPick,
  onNotListed,
  onUseLocation,
  busyId,
}: {
  societies: Society[];
  loading: boolean;
  position: LatLng | null;
  locating: boolean;
  locationOff: boolean;
  onPick: (s: Society) => void;
  onNotListed: (q: string) => void;
  /** shows a "Use my location" button while location is off */
  onUseLocation?: () => void;
  busyId?: string | null;
}) {
  const t = useTheme();
  const [q, setQ] = useState('');
  return (
    <View style={{ gap: t.spacing.md }}>
      <TextInput kind="search" placeholder={en.buyer.searchSociety} value={q} onChangeText={setQ} testID="society-search" />
      {locationOff && onUseLocation ? <Button label={en.account.addresses.useLocation} icon={LocateFixed} variant="secondary" onPress={onUseLocation} testID="use-location" /> : null}
      {locationOff ? <Banner kind="offline" message={en.buyer.locationOffSearch} testID="loc-off" /> : null}
      {locating ? <Text color="textSecondary">{en.buyer.findingNearby}</Text> : null}
      <SocietyList societies={societies} q={q} position={position} loading={loading} onPick={onPick} onNotListed={onNotListed} busyId={busyId} />
    </View>
  );
}
