import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { LIMITS } from '@sabzi/shared';
import { track } from '../../lib/analytics';

export type CaptureResult = { kind: 'ok'; uri: string; bytes: number } | { kind: 'cancelled' } | { kind: 'denied' } | { kind: 'too_big'; bytes: number };

/**
 * VEN-4: camera only (no gallery), then compress until under 300 KB.
 * Starts at 1280 px wide / 0.7 quality and steps down; `too_big` if even 480 px is over the limit.
 */
export async function captureCompressed(maxBytes: number = LIMITS.stockPhotoMaxBytes): Promise<CaptureResult> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  track('permission_result', { permission: 'camera', result: perm.status });
  if (!perm.granted) return { kind: 'denied' };
  const shot = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8, allowsEditing: false, exif: false });
  if (shot.canceled || !shot.assets?.[0]) return { kind: 'cancelled' };
  return compressUnder(shot.assets[0].uri, maxBytes);
}

/**
 * Own products (owner, 2026-12-05): a photo from the gallery as well as the camera. Uses the system photo picker
 * (no storage permission). Same compression, so the upload is always a JPEG under the limit. Today's stock photo
 * stays camera-only (VEN-4: it must be live).
 */
export async function pickCompressed(maxBytes: number = LIMITS.stockPhotoMaxBytes): Promise<CaptureResult> {
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, allowsEditing: false, allowsMultipleSelection: false, exif: false });
  if (picked.canceled || !picked.assets?.[0]) return { kind: 'cancelled' };
  return compressUnder(picked.assets[0].uri, maxBytes);
}

export async function compressUnder(uri: string, maxBytes: number): Promise<CaptureResult> {
  const steps: [number, number][] = [
    [1280, 0.7],
    [1080, 0.6],
    [960, 0.5],
    [800, 0.45],
    [640, 0.4],
    [480, 0.35],
  ];
  let last = { uri, bytes: Number.POSITIVE_INFINITY };
  for (const [width, compress] of steps) {
    const out = await ImageManipulator.manipulateAsync(uri, [{ resize: { width } }], { compress, format: ImageManipulator.SaveFormat.JPEG });
    const bytes = (await (await fetch(out.uri)).blob()).size;
    last = { uri: out.uri, bytes };
    if (bytes <= maxBytes) return { kind: 'ok', ...last };
  }
  // TECH-11: never hand back a file the bucket will reject.
  return { kind: 'too_big', bytes: last.bytes };
}
