import { Redirect, useLocalSearchParams } from 'expo-router';

/** Old Today tab (before 2026-12-06): Home replaced it. Keeps the "menu published" toast param. */
export default function OldToday() {
  const { published } = useLocalSearchParams<{ published?: string }>();
  return <Redirect href={published ? { pathname: '/(vendor)/home', params: { published } } : '/(vendor)/home'} />;
}
