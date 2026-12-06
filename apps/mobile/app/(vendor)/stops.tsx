import { Redirect } from 'expo-router';

/** Old Stops tab (before 2026-12-06): today's route is on Home; the week is under Account → My stops & timings. */
export default function OldStops() {
  return <Redirect href="/vendor/stops" />;
}
