import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const packKey = (visitKey: string) => `pheri.vendor.pack.${visitKey}`;

/**
 * Pack checklist ticks for one visit (spec §6.4), kept on this phone only so the helper loading the tempo can tick lines.
 * Ticks are item keys from `whatToCarry`.
 */
export function usePackTicks(visitKey: string): [Set<string>, (lineKey: string) => void] {
  const [ticks, setTicks] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(packKey(visitKey))
      .then((raw) => {
        if (!live) return;
        const list = raw ? (JSON.parse(raw) as unknown) : [];
        setTicks(new Set(Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [visitKey]);
  const toggle = useCallback(
    (lineKey: string) => {
      setTicks((prev) => {
        const next = new Set(prev);
        if (next.has(lineKey)) next.delete(lineKey);
        else next.add(lineKey);
        void AsyncStorage.setItem(packKey(visitKey), JSON.stringify([...next])).catch(() => undefined);
        return next;
      });
    },
    [visitKey],
  );
  return [ticks, toggle];
}
