import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ComponentRef, type ReactNode, type Ref, type RefObject } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollView, View } from 'react-native';

/** Instance types of View and ScrollView (function components in RN 0.88). */
export type RevealNode = ComponentRef<typeof View>;
export type RevealScroll = ComponentRef<typeof ScrollView>;

/**
 * Owner fix 2026-12-06: a message that appears after a tap (error, success, toast, field error) must come into view
 * by itself. Every scrolling container (Screen, BottomSheet) provides a reveal function; Banner, Snackbar and
 * TextInput call it when their message shows or changes.
 */

type Box = { y: number; h: number };
type Measurable = { measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => void };
type Scrollable = Measurable & { scrollTo: (o: { y: number; animated?: boolean }) => void };

/** Space kept between the message and the edge of the visible area. */
export const REVEAL_MARGIN = 24;

/**
 * Where to scroll so `target` (window coordinates) is fully inside `viewport`, or null when it already is.
 * A message taller than the viewport is aligned to the top.
 */
export function revealTarget(target: Box, viewport: Box, offset: number, margin = REVEAL_MARGIN): number | null {
  if (target.h <= 0 || viewport.h <= 0) return null;
  const top = viewport.y + margin;
  const bottom = viewport.y + viewport.h - margin;
  const tooTall = target.h > viewport.h - margin * 2;
  // A tall message counts as seen once its top is on screen.
  if (target.y >= top && (tooTall ? target.y < bottom : target.y + target.h <= bottom)) return null;
  const y = target.y < top || tooTall ? offset + (target.y - viewport.y) - margin : offset + (target.y + target.h) - (viewport.y + viewport.h) + margin;
  return Math.max(0, Math.round(y));
}

/** Measures both in window coordinates and scrolls when needed. Exported for tests. */
export function performReveal(node: Measurable | null, scroll: Scrollable | null, offset: number): void {
  if (!node || !scroll) return;
  node.measureInWindow((_x, y, _w, h) => {
    scroll.measureInWindow((_sx, sy, _sw, sh) => {
      const to = revealTarget({ y, h }, { y: sy, h: sh }, offset);
      if (to != null) scroll.scrollTo({ y: to, animated: true });
    });
  });
}

type Ctx = { reveal: (node: RevealNode | null) => void };
const ScrollRevealContext = createContext<Ctx | null>(null);

/** Sets a callback or object ref. Outside components so hook rules don't apply. */
export function assignRef<T>(ref: Ref<T> | undefined, node: T | null): void {
  if (typeof ref === 'function') ref(node);
  else if (ref && typeof ref === 'object') (ref as { current: T | null }).current = node;
}

/**
 * For a scrolling container: pass `setRef` and `onScroll` to its ScrollView and wrap the content in
 * `ScrollRevealProvider value={value}`. `forward` also receives the ScrollView (for callers that scroll it).
 */
export function useScrollRevealController(forward?: Ref<RevealScroll>): {
  setRef: (node: RevealScroll | null) => void;
  onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  value: Ctx;
} {
  const ref = useRef<RevealScroll | null>(null);
  const offset = useRef(0);
  const setRef = useCallback(
    (node: RevealScroll | null) => {
      ref.current = node;
      assignRef(forward, node);
    },
    [forward],
  );
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = e.nativeEvent.contentOffset.y;
  }, []);
  const value = useMemo<Ctx>(
    () => ({
      // Wait a frame so the new message has its layout before we measure it.
      reveal: (node) => {
        setTimeout(() => performReveal(node as unknown as Measurable, ref.current as unknown as Scrollable, offset.current), 60);
      },
    }),
    [],
  );
  return { setRef, onScroll, value };
}

export function ScrollRevealProvider({ value, children }: { value: Ctx | null; children: ReactNode }) {
  return <ScrollRevealContext.Provider value={value}>{children}</ScrollRevealContext.Provider>;
}

/** Scrolls `ref` into view whenever `key` turns truthy or changes. No-op outside a scrolling container. */
export function useRevealOnShow(ref: RefObject<RevealNode | null>, key: unknown, enabled = true): void {
  const ctx = useContext(ScrollRevealContext);
  useEffect(() => {
    if (!enabled || !key || !ctx) return;
    ctx.reveal(ref.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reveal only when the message itself changes
  }, [key, enabled, ctx]);
}
