import { Redirect } from 'expo-router';

/** Old Me tab (before 2026-12-06): now Account. */
export default function OldMe() {
  return <Redirect href="/(vendor)/account" />;
}
