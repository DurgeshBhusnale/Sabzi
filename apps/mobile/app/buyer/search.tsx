import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { ArrowLeft, History } from 'lucide-react-native';
import { useTheme } from '../../src/theme/ThemeProvider';
import { Icon, IconCircleButton, Screen, Text, TextInput } from '../../src/ui';
import { NetworkBanner } from '../../src/features/system/NetworkBanner';
import { useShopSearch, useShopSociety } from '../../src/features/shop/hooks';
import { ResultsGrid } from '../../src/features/shop/ResultsGrid';
import { ShopScope } from '../../src/features/shop/ShopScope';
import { useCartBarFooter } from '../../src/features/shop/CartBar';
import { parseRecent, pushRecent, RECENT_SEARCHES_KEY } from '../../src/features/shop/logic';
import { en } from '../../src/i18n/en';
import { track } from '../../src/lib/analytics';

const DEBOUNCE_MS = 300;
const MIN_CHARS = 2;

/** Search (spec §4.4, reference `06`): recent searches on the device, 2-column results across vendors. */
export default function Search() {
  const t = useTheme();
  const { q: initial = '', society } = useLocalSearchParams<{ q?: string; society?: string }>();
  const societyId = useShopSociety(society);
  const [q, setQ] = useState(initial);
  const [term, setTerm] = useState(initial.trim());
  const [recent, setRecent] = useState<string[]>([]);
  const footer = useCartBarFooter();
  const active = term.length >= MIN_CHARS;
  const res = useShopSearch(societyId, term, null, active);

  useEffect(() => {
    AsyncStorage.getItem(RECENT_SEARCHES_KEY)
      .then((raw) => setRecent(parseRecent(raw)))
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    const id = setTimeout(() => setTerm(q.trim()), DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [q]);
  // One event per settled search: what people look for, and what we don't have (results: 0).
  const tracked = useRef<string | null>(null);
  const resultCount = res.data?.length;
  useEffect(() => {
    if (!active || resultCount === undefined || tracked.current === term) return;
    tracked.current = term;
    track('search_performed', { query: term.toLowerCase().slice(0, 40), results: resultCount, has_results: resultCount > 0 });
  }, [active, term, resultCount]);

  const remember = (value: string) => {
    const next = pushRecent(recent, value);
    setRecent(next);
    AsyncStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next)).catch(() => undefined);
  };
  const runRecent = (value: string) => {
    track('search_recent_used');
    setQ(value);
    setTerm(value);
    remember(value);
  };
  const clearRecent = () => {
    setRecent([]);
    AsyncStorage.removeItem(RECENT_SEARCHES_KEY).catch(() => undefined);
  };
  const goBack = () => (router.canGoBack() ? router.back() : router.dismissTo('/(buyer)/home'));

  return (
    <ShopScope societyId={societyId}>
      <Screen
        header={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm, paddingHorizontal: t.spacing.screen, paddingVertical: t.spacing.xs }}>
            <IconCircleButton icon={ArrowLeft} label={en.nav.back} onPress={goBack} testID="app-bar-back" />
            <View style={{ flex: 1 }}>
              <TextInput
                kind="search"
                autoFocus
                value={q}
                onChangeText={setQ}
                placeholder={en.shop.searchPlaceholder}
                accessibilityLabel={en.shop.searchTitle}
                returnKeyType="search"
                onSubmitEditing={() => remember(q)}
                maxLength={40}
                testID="search-input"
              />
            </View>
          </View>
        }
        footer={footer}
        testID="search-screen"
      >
        <NetworkBanner />
        {!active ? (
          <View style={{ gap: t.spacing.sm }}>
            {recent.length ? (
              <View testID="recent-searches" style={{ gap: t.spacing.xxs }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text variant="sectionLabel" color="textSecondary">{en.shop.recentSearches}</Text>
                  <Pressable accessibilityRole="button" onPress={clearRecent} style={{ minHeight: t.layout.minTouch, minWidth: t.layout.minTouch, alignItems: 'flex-end', justifyContent: 'center' }} testID="clear-recent">
                    <Text variant="button" color="accent">{en.shop.clearRecent}</Text>
                  </Pressable>
                </View>
                {recent.map((r) => (
                  <Pressable key={r} accessibilityRole="button" accessibilityLabel={r} onPress={() => runRecent(r)} style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm, minHeight: t.layout.minTouch }} testID={`recent-${r}`}>
                    <Icon icon={History} size={18} color="textSecondary" />
                    <Text variant="body">{r}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <Text variant="bodySmall" color="textSecondary">{en.shop.searchHint}</Text>
          </View>
        ) : (
          <ResultsGrid
            items={res.data}
            loading={res.isLoading || !societyId}
            error={res.isError}
            onRetry={() => res.refetch()}
            emptyTitle={en.shop.noResults(term)}
            emptyBody={en.shop.noResultsBody}
          />
        )}
      </Screen>
    </ShopScope>
  );
}
