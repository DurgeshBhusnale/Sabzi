import { Redirect } from 'expo-router';

/** Old V-05 route: today's menu now lives in the Menu tab (vendor revamp spec §6.5). Kept for old links. */
export default function SetMenuRedirect() {
  return <Redirect href="/(vendor)/menu" />;
}
