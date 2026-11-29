import { Stack } from 'expo-router';
import { useTheme } from '../../src/theme/ThemeProvider';
import { BuyerProvider } from '../../src/features/buyer/BuyerContext';
import { usePrimarySociety } from '../../src/features/buyer/hooks';

/** Buyer stack screens share the active society with the tabs (useBuyer); the primary one is the fallback. */
export default function BuyerStackLayout() {
  const t = useTheme();
  const societies = usePrimarySociety();
  return (
    <BuyerProvider initial={societies.primary?.id ?? null}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.colors.bg } }} />
    </BuyerProvider>
  );
}
