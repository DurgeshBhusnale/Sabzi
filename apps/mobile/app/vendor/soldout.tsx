import { Redirect } from 'expo-router';

/** Old V-10 route: the In stock switches are on the Menu tab now (vendor revamp spec §6.5). Kept for old links. */
export default function SoldOutRedirect() {
  return <Redirect href="/(vendor)/menu" />;
}
