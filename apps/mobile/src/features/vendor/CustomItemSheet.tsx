import { useRef, useState, type ComponentRef } from 'react';
import { Image, ScrollView, View } from 'react-native';
import { Camera, ImagePlus } from 'lucide-react-native';
import { editNeedsReview, PRICE_UNITS, productSchema, UNIT_LABELS, type Category, type PriceUnit, type ProductInput, type VendorItem } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Banner, BottomSheet, Button, Chip, PriceStepper, Text, TextInput } from '../../ui';
import { AppErrorException } from '../../lib/errors';
import { en } from '../../i18n/en';
import type { CaptureResult } from './photos';

const s = en.vendorOrders;
const p = en.vendorItems;

export type CustomItemForm = { name: string; category_id: string | null; default_unit: PriceUnit; description: string; price: number | null };
export type CustomItemErrors = Partial<Record<'name' | 'category_id' | 'description' | 'price', string>>;

/** Zod-checked own product: category required, description ≤ 200, any unit incl. pack and box, a standing price. */
export function validateCustomItem(f: CustomItemForm): { ok: true; data: ProductInput } | { ok: false; errors: CustomItemErrors } {
  const r = productSchema.safeParse({ ...f, category_id: f.category_id ?? undefined, price: f.price ?? undefined });
  if (r.success) return { ok: true, data: r.data };
  const errors: CustomItemErrors = {};
  for (const i of r.error.issues) {
    const k = i.path[0] as keyof CustomItemErrors;
    if (k && !errors[k]) errors[k] = i.message;
  }
  return { ok: false, errors };
}

export type CustomItemDeps = {
  takePhoto: () => Promise<CaptureResult>;
  /** Pick a photo from the gallery (own products only). */
  pickPhoto?: () => Promise<CaptureResult>;
  /** Uploads to item-images/<vendor id>/… and returns the storage path. */
  upload: (uri: string) => Promise<string>;
  save: (input: ProductInput & { image_path: string | null }) => Promise<unknown>;
  /** Public URL of an already uploaded photo (edit mode). */
  photoUrl?: (path: string) => string | null;
};

type PhotoState =
  | { kind: 'none' }
  | { kind: 'kept'; path: string }
  | { kind: 'uploading'; uri: string }
  | { kind: 'done'; uri: string; path: string }
  | { kind: 'failed'; uri: string };

/** Why the last camera / gallery attempt gave no photo. Shown under the photo; the current photo is kept. */
type PhotoProblem = 'denied' | 'tooBig' | 'openFailed';

/** Fields in screen order, so a failed save scrolls to the first one with an error. */
const FIELD_ORDER: (keyof CustomItemErrors)[] = ['name', 'category_id', 'price', 'description'];

/**
 * After an edit, keep only the errors of fields that are still wrong: an error goes away when its field is fixed,
 * not when something else on the form is tapped.
 */
export function remainingErrors(prev: CustomItemErrors, f: CustomItemForm): CustomItemErrors {
  const v = validateCustomItem(f);
  if (v.ok) return {};
  const next: CustomItemErrors = {};
  for (const k of Object.keys(prev) as (keyof CustomItemErrors)[]) if (v.errors[k]) next[k] = v.errors[k];
  return next;
}

const photoPath = (ph: PhotoState) => (ph.kind === 'done' || ph.kind === 'kept' ? ph.path : null);

/**
 * Own product form (vendor catalogue): name, category, unit, standing price, description and photo.
 * New products go to the team; editing name, photo or description of an approved one sends it back.
 */
export function CustomItemSheet({
  visible,
  initialName = '',
  initial,
  categories,
  onClose,
  onSaved,
  deps,
}: {
  visible: boolean;
  initialName?: string;
  /** Edit mode: the product as it is now. */
  initial?: VendorItem;
  categories: Category[] | undefined;
  onClose: () => void;
  onSaved: (item: unknown) => void;
  deps: CustomItemDeps;
}) {
  const t = useTheme();
  const [form, setForm] = useState<CustomItemForm>(
    initial
      ? { name: initial.name, category_id: initial.category_id, default_unit: initial.unit, description: initial.description ?? '', price: initial.price }
      : { name: initialName, category_id: null, default_unit: 'kg', description: '', price: null },
  );
  const [errors, setErrors] = useState<CustomItemErrors>({});
  const [photo, setPhoto] = useState<PhotoState>(initial?.image_path ? { kind: 'kept', path: initial.image_path } : { kind: 'none' });
  const [photoProblem, setPhotoProblem] = useState<PhotoProblem | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [fieldY, setFieldY] = useState<Partial<Record<keyof CustomItemErrors, number>>>({});
  const at = (k: keyof CustomItemErrors) => ({
    onLayout: (e: { nativeEvent: { layout: { y: number } } }) => {
      const y = e.nativeEvent.layout.y;
      setFieldY((cur) => (cur[k] === y ? cur : { ...cur, [k]: y }));
    },
  });
  const set = (patch: Partial<CustomItemForm>) => {
    const next = { ...form, ...patch };
    setForm(next);
    setErrors((prev) => remainingErrors(prev, next));
  };

  const upload = async (uri: string) => {
    setPhoto({ kind: 'uploading', uri });
    try {
      setPhoto({ kind: 'done', uri, path: await deps.upload(uri) });
    } catch {
      setPhoto({ kind: 'failed', uri });
    }
  };
  // A refused, too big or unreadable photo leaves the current one as it is (it must not be saved away).
  const applyPhoto = async (get: () => Promise<CaptureResult>) => {
    setPhotoProblem(null);
    let r: CaptureResult;
    try {
      r = await get();
    } catch {
      setPhotoProblem('openFailed');
      return;
    }
    if (r.kind === 'denied') setPhotoProblem('denied');
    else if (r.kind === 'too_big') setPhotoProblem('tooBig');
    else if (r.kind === 'ok') await upload(r.uri);
  };

  const backToReview = initial
    ? initial.review_status !== 'pending' && editNeedsReview(initial, { name: form.name, description: form.description, image_path: photoPath(photo) ?? (photo.kind === 'none' ? null : initial.image_path) })
    : false;

  const save = async () => {
    const v = validateCustomItem(form);
    if (!v.ok) {
      setErrors(v.errors);
      // The save button is at the bottom: bring the first wrong field into view.
      const first = FIELD_ORDER.find((k) => v.errors[k]);
      const y = first ? fieldY[first] : undefined;
      if (y !== undefined) scroll.current?.scrollTo({ y: Math.max(0, y - t.spacing.md), animated: true });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onSaved(await deps.save({ ...v.data, image_path: photoPath(photo) }));
    } catch (e) {
      setError(e instanceof AppErrorException ? e.message : en.errors.unknown);
    } finally {
      setBusy(false);
    }
  };

  const preview =
    photo.kind === 'uploading' || photo.kind === 'done' || photo.kind === 'failed' ? photo.uri : photo.kind === 'kept' ? (deps.photoUrl?.(photo.path) ?? null) : null;
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={initial ? p.editTitle : p.addTitle}
      testID="custom-item-sheet"
      scrollRef={scroll}
      footer={<Button size="xl" label={initial ? p.saveEdit : p.saveNew} loading={busy} disabled={busy || photo.kind === 'uploading'} onPress={save} testID="custom-item-save" />}
    >
      <View style={{ gap: t.spacing.md }}>
        <Text variant="bodySmall" color="textSecondary">{p.formSub}</Text>
        <View {...at('name')}>
          <TextInput label={s.nameLabel} value={form.name} onChangeText={(name) => set({ name })} maxChars={40} error={errors.name} testID="custom-item-name" />
        </View>

        <View style={{ gap: t.spacing.xs }} {...at('category_id')} testID="custom-field-category">
          <Text variant="label" weight="600">{s.categoryLabel}</Text>
          {categories ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.xs }}>
              {categories.map((c) => (
                <Chip key={c.id} label={c.name} selected={form.category_id === c.id} onPress={() => set({ category_id: c.id })} testID={`custom-cat-${c.slug}`} />
              ))}
            </View>
          ) : (
            <Banner reveal={false} kind="error" message={s.categoriesError} />
          )}
          {errors.category_id ? <Text variant="caption" color="error" testID="custom-cat-error">{errors.category_id}</Text> : null}
        </View>

        <View style={{ gap: t.spacing.xs }}>
          <Text variant="label" weight="600">{s.unitLabel}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.xs }}>
            {PRICE_UNITS.map((u) => (
              <Chip key={u} kind="unit" label={UNIT_LABELS[u]} selected={form.default_unit === u} onPress={() => set({ default_unit: u })} testID={`custom-unit-${u}`} />
            ))}
          </View>
        </View>

        <View style={{ gap: t.spacing.xs }} {...at('price')}>
          <Text variant="label" weight="600">{p.priceLabel}</Text>
          <PriceStepper price={form.price ?? 0} unit={form.default_unit} onChange={(price) => set({ price })} testID="custom-price" />
          {errors.price ? <Text variant="caption" color="error" testID="custom-price-error">{errors.price}</Text> : null}
        </View>

        <View {...at('description')}>
          <TextInput kind="multiline" label={s.descriptionLabel} placeholder={s.descriptionPh} value={form.description} onChangeText={(description) => set({ description })} maxChars={200} error={errors.description} testID="custom-item-description" />
        </View>

        <View style={{ gap: t.spacing.xs }}>
          <Text variant="label" weight="600">{s.photoLabel}</Text>
          {preview ? <Image source={{ uri: preview }} style={{ width: t.heights.vendorXL * 2, height: t.heights.vendorXL * 2, borderRadius: t.radius.tile, backgroundColor: t.colors.surface2 }} testID="custom-photo-preview" /> : null}
          {photo.kind === 'uploading' ? <Text variant="caption" color="textSecondary">{s.photoUploading}</Text> : null}
          {photo.kind === 'failed' ? <Text variant="caption" color="error" testID="custom-photo-failed">{s.photoFailed}</Text> : null}
          {photoProblem === 'denied' ? <Text variant="caption" color="error" testID="custom-photo-denied">{s.cameraDenied}</Text> : null}
          {photoProblem === 'tooBig' ? <Text variant="caption" color="error" testID="custom-photo-too-big">{s.photoTooBig}</Text> : null}
          {photoProblem === 'openFailed' ? <Text variant="caption" color="error" testID="custom-photo-open-failed">{s.photoOpenFailed}</Text> : null}
          {photo.kind === 'failed' ? (
            <Button variant="secondary" label={en.common.retry} onPress={() => upload(photo.uri)} testID="custom-photo" />
          ) : (
            <View style={{ flexDirection: 'row', gap: t.spacing.xs }}>
              <View style={{ flex: 1 }}>
                <Button variant="secondary" icon={Camera} label={preview ? s.retakePhoto : s.addPhoto} disabled={photo.kind === 'uploading'}
                  onPress={() => applyPhoto(deps.takePhoto)} testID="custom-photo" />
              </View>
              {deps.pickPhoto ? (
                <View style={{ flex: 1 }}>
                  <Button variant="secondary" icon={ImagePlus} label={s.fromGallery} disabled={photo.kind === 'uploading'}
                    onPress={() => applyPhoto(deps.pickPhoto!)} testID="custom-photo-gallery" />
                </View>
              ) : null}
            </View>
          )}
        </View>
        {backToReview ? <Banner kind="info" message={p.reviewAgain} testID="custom-review-again" /> : null}
        {error ? <Banner kind="error" message={error} /> : null}
      </View>
    </BottomSheet>
  );
}
