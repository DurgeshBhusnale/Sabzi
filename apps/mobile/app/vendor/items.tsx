import { Redirect, useLocalSearchParams } from 'expo-router';

/** Old My items route: Menu tab → My products now (vendor revamp spec §6.5). `?tab=own` still opens own products. */
export default function MyItemsRedirect() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  return <Redirect href={{ pathname: '/(vendor)/menu', params: tab === 'own' ? { segment: 'products', tab: 'own' } : { segment: 'products' } }} />;
}
