import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * A yes/no setting kept on this phone only (vendor revamp: hide amounts, What's new seen). `undefined` while loading.
 * Not personal data, so it is not cleared on sign-out.
 */
export function useLocalFlag(key: string): [boolean | undefined, (v: boolean) => void] {
  const [value, setValue] = useState<boolean | undefined>(undefined);
  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(key)
      .then((v) => {
        if (live) setValue(v === '1');
      })
      .catch(() => {
        if (live) setValue(false);
      });
    return () => {
      live = false;
    };
  }, [key]);
  const set = useCallback(
    (v: boolean) => {
      setValue(v);
      void AsyncStorage.setItem(key, v ? '1' : '0').catch(() => undefined);
    },
    [key],
  );
  return [value, set];
}
