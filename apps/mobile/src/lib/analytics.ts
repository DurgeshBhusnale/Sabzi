import { sanitizeEventProps, type AnalyticsEvent, type EventProps } from '@sabzi/shared';

export type Props = EventProps;

/**
 * Where events go. In the app this is PostHog (src/lib/posthog.ts); tests swap in a recorder; with no key
 * it is a no-op. Every method must be safe to call at any time and must never throw into the app.
 */
export type AnalyticsClient = {
  capture: (event: AnalyticsEvent, props: Props) => void;
  screen: (name: string, props: Props) => void;
  /** Ties this install's events to an account id (a random uuid, never a phone or email). */
  identify: (userId: string, personProps: Props) => void;
  /** Properties sent with every later event (role, society…), until reset. */
  register: (props: Props) => void;
  /** Sign-out: forget the account and start a new anonymous id. */
  reset: () => void;
  flush: () => void;
};

const noop: AnalyticsClient = {
  capture: () => undefined,
  screen: () => undefined,
  identify: () => undefined,
  register: () => undefined,
  reset: () => undefined,
  flush: () => undefined,
};

let client: AnalyticsClient = noop;

export function setAnalyticsClient(c: AnalyticsClient | null): void {
  client = c ?? noop;
}

/** Test helper and simple sinks: only events, nothing else. */
export function setAnalyticsSink(sink: (event: AnalyticsEvent, props: Props) => void): void {
  setAnalyticsClient({ ...noop, capture: sink });
}

/** TECH_SPEC §10: the shared privacy filter (packages/shared/src/analytics.ts). */
export const sanitize = (props: Props): Props => sanitizeEventProps(props);

function safely(fn: () => void): void {
  try {
    fn();
  } catch {
    // analytics must never break the app
  }
}

export function track(event: AnalyticsEvent, props: Props = {}): void {
  safely(() => client.capture(event, sanitize(props)));
}

export function trackScreen(name: string, props: Props = {}): void {
  safely(() => client.screen(name, sanitize(props)));
}

export function identifyUser(userId: string, personProps: Props = {}): void {
  safely(() => client.identify(userId, sanitize(personProps)));
}

export function registerSuperProps(props: Props): void {
  safely(() => client.register(sanitize(props)));
}

export function resetAnalytics(): void {
  safely(() => client.reset());
}

export function flushAnalytics(): void {
  safely(() => client.flush());
}

/**
 * Screen name from expo-router segments: groups like "(buyer)" are dropped and dynamic parts stay as their
 * pattern, so "/buyer/vendor/[id]" is one screen in PostHog, not one per vendor.
 */
export function screenNameFromSegments(segments: readonly string[]): string {
  const parts = segments.filter((s) => !(s.startsWith('(') && s.endsWith(')')));
  return '/' + parts.join('/');
}

/** Buckets for amounts and counts, so funnels can split by size without sending raw values everywhere. */
export function bucket(n: number, edges: readonly number[]): string {
  for (let i = 0; i < edges.length; i++) if (n < edges[i]!) return i === 0 ? `<${edges[0]}` : `${edges[i - 1]}-${edges[i]! - 1}`;
  return `${edges[edges.length - 1]}+`;
}
