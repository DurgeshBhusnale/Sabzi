import { Redirect, Tabs } from 'expo-router';
import { useSession } from '../../src/features/auth/session';
import { TypeModeScope } from '../../src/theme/ThemeProvider';
import { makeTabBar } from '../../src/ui/TabBar';
import { Screen, SkeletonBlock } from '../../src/ui';
import { BottomInsetContext } from '../../src/ui/Screen';
import { usePrimarySociety, useLiveStopEvents } from '../../src/features/buyer/hooks';
import { BuyerProvider, useBuyer } from '../../src/features/buyer/BuyerContext';
import { useSuperProps } from '../../src/features/system/AnalyticsBridge';
import { BUYER_TABS } from '../../src/features/account-shop/tabs';

const TabBar = makeTabBar(BUYER_TABS);

/** Every buyer event carries the society they are shopping in (an id, not the name). */
function BuyerAnalytics() {
  const { societyId } = useBuyer();
  useSuperProps({ society_id: societyId });
  return null;
}

/** TECH-06: a crash in one tab shows a retry screen, not a blank app. */
export { ReportingErrorBoundary as ErrorBoundary } from '../../src/features/system/AppErrorBoundary';

export default function BuyerLayout() {
  const { status, step } = useSession();
  const societies = usePrimarySociety();
  useLiveStopEvents(status === 'signedIn' && step === 'buyer');
  // index decides between welcome and sign-in (TECH-02, TECH-13)
  if (status === 'signedOut') return <Redirect href="/" />;
  if (status === 'signedIn' && step !== 'buyer') return <Redirect href="/" />;
  if (societies.isLoading) return <Screen><SkeletonBlock kind="vendorCard" count={3} /></Screen>;
  if (societies.isSuccess && !societies.primary) return <Redirect href="/buyer-setup/society" />;
  return (
    <TypeModeScope mode="buyer">
      <BuyerProvider initial={societies.primary?.id ?? null}>
        <BuyerAnalytics />
        <BottomInsetContext.Provider value={false}>
          <Tabs tabBar={TabBar} screenOptions={{ headerShown: false }}>
            <Tabs.Screen name="home" />
            <Tabs.Screen name="categories" />
            <Tabs.Screen name="orders" />
            <Tabs.Screen name="profile" />
          </Tabs>
        </BottomInsetContext.Provider>
      </BuyerProvider>
    </TypeModeScope>
  );
}
