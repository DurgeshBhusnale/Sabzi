import { router } from 'expo-router';
import Constants from 'expo-constants';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { Code, FileText, HelpCircle, Languages, LogOut, Shield, Trash2 } from 'lucide-react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PUBLIC_BASE_URL } from '@sabzi/shared';
import { useTheme, type SchemePreference } from '../../src/theme/ThemeProvider';
import { Banner, Screen, SegmentedControl, SkeletonBlock, Text, Toggle, TopAppBar } from '../../src/ui';
import { LinkRow } from '../../src/features/account/ProfileScreen';
import { SettingsGroup } from '../../src/features/account/SettingsGroup';
import { SignOutDialog } from '../../src/features/account/SignOutDialog';
import { getNotifyPrefs, setNotifyPref, type NotifyPrefs } from '../../src/features/account/api';
import { useSession } from '../../src/features/auth/session';
import { notificationPermission, openAppSettings } from '../../src/lib/permissions';
import { en } from '../../src/i18n/en';
import { track } from '../../src/lib/analytics';

const PREFS_KEY = ['notify-prefs'] as const;

/**
 * S-12 restyled like ref 08 (buyer shop revamp §4.11): grouped sections — Notifications (the S-13 global switches,
 * same API), Appearance, Help and legal, Account (log out with the S-15 confirm, delete). No new behaviour.
 */
export default function Settings() {
  const t = useTheme();
  const { account } = useSession();
  const qc = useQueryClient();
  const [logout, setLogout] = useState(false);
  const prefs = useQuery({ queryKey: PREFS_KEY, queryFn: () => getNotifyPrefs() });
  const perm = useQuery({ queryKey: ['perm', 'notifications'], queryFn: notificationPermission });
  const vendor = account?.role === 'vendor';
  const s = en.account.settings;
  const set = async (k: keyof NotifyPrefs, v: boolean) => {
    if (prefs.data) qc.setQueryData(PREFS_KEY, { ...prefs.data, [k]: v });
    try {
      qc.setQueryData(PREFS_KEY, await setNotifyPref(k, v));
    } catch {
      qc.invalidateQueries({ queryKey: PREFS_KEY });
    }
  };
  // Request replies are retired with the request flow; order updates are always sent (spec §5.5).
  const rows: { key: keyof NotifyPrefs; label: string }[] = vendor
    ? [
        { key: 'vendor_requests', label: s.vendorOrders },
        { key: 'vendor_ratings', label: s.vendorRatings },
      ]
    : [
        { key: 'arrival', label: s.buyerArrival },
        { key: 'deals', label: s.buyerDeals },
      ];
  return (
    <Screen header={<TopAppBar title={en.settings.title} onBack={() => router.back()} />}>
      <View style={{ gap: t.spacing.xl }}>
        <SettingsGroup title={s.notifications} note={s.notificationsNote} testID="group-notifications">
          {perm.data === 'denied' ? (
            <View style={{ paddingTop: t.spacing.sm }}>
              <Banner reveal={false} kind="error" message={vendor ? en.permissions.notifBlockedVendor : en.permissions.notifBlockedBuyer} actionLabel={en.common.openSettings} onAction={openAppSettings} />
            </View>
          ) : null}
          {prefs.isLoading ? (
            <View style={{ paddingVertical: t.spacing.sm }}>
              <SkeletonBlock kind="list" count={2} />
            </View>
          ) : (
            rows.map((r) => <Toggle key={r.key} label={r.label} value={!!prefs.data?.[r.key]} onChange={(v) => void set(r.key, v)} testID={`pref-${r.key}`} />)
          )}
        </SettingsGroup>

        <SettingsGroup title={s.appearance} testID="group-appearance">
          <View style={{ gap: t.spacing.sm, paddingVertical: t.spacing.sm }}>
            <Text variant="label">{en.settings.darkMode}</Text>
            <SegmentedControl<SchemePreference>
              testID="theme"
              value={t.preference}
              onChange={(v) => {
                track('theme_changed', { theme: v });
                t.setPreference(v);
              }}
              options={[
                { value: 'system', label: en.settings.system },
                { value: 'light', label: en.settings.light },
                { value: 'dark', label: en.settings.dark },
              ]}
            />
          </View>
          <LinkRow icon={Languages} label={en.settings.language} sub={`${en.settings.english} · ${en.settings.comingSoon}`} onPress={() => undefined} chevron={false} last />
        </SettingsGroup>

        <SettingsGroup title={s.helpLegal} testID="group-help">
          <LinkRow icon={HelpCircle} label={en.settings.help} onPress={() => router.push('/account/help')} />
          <LinkRow icon={Shield} label={en.settings.privacy} onPress={() => Linking.openURL(`${PUBLIC_BASE_URL}/privacy`)} />
          <LinkRow icon={FileText} label={en.settings.terms} onPress={() => Linking.openURL(`${PUBLIC_BASE_URL}/terms`)} last />
        </SettingsGroup>

        {/* UX-29: log out and delete in their own last group */}
        <SettingsGroup title={s.account} testID="account-actions">
          <LinkRow icon={LogOut} label={en.settings.logOut} onPress={() => setLogout(true)} chevron={false} />
          <LinkRow icon={Trash2} label={en.settings.deleteAccount} danger last onPress={() => router.push('/account/delete')} />
        </SettingsGroup>

        {__DEV__ ? (
          <SettingsGroup title={s.developer}>
            <LinkRow icon={Code} label="Dev: components" onPress={() => router.push('/_dev/components')} />
            <LinkRow icon={Code} label="Dev: system states X-01…X-17" onPress={() => router.push('/_dev/states')} last />
          </SettingsGroup>
        ) : null}
        <Text variant="caption" color="textMuted" align="center">{en.settings.version(Constants.expoConfig?.version ?? '0.0.0')}</Text>
      </View>
      <SignOutDialog visible={logout} onClose={() => setLogout(false)} />
    </Screen>
  );
}
