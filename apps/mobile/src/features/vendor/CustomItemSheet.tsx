import { useState } from 'react';
import { Image, View } from 'react-native';
import { catalogItemSchema, PRICE_UNITS, UNIT_LABELS, type CatalogItemInput, type Category, type PriceUnit } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Banner, BottomSheet, Button, Chip, Text, TextInput } from '../../ui';
import { AppErrorException } from '../../lib/errors';
import { en } from '../../i18n/en';
import type { CaptureResult } from './photos';
import type { Item } from './api';

const s = en.vendorOrders;

export type CustomItemForm = { name: string; category_id: string | null; default_unit: PriceUnit; description: string };
export type CustomItemErrors = Partial<Record<'name' | 'category_id' | 'description', string>>;

/** Zod-checked custom item (spec §7): category required, description ≤ 200, any unit including pack and box. */
export function validateCustomItem(f: CustomItemForm): { ok: true; data: CatalogItemInput } | { ok: false; errors: CustomItemErrors } {
  const r = catalogItemSchema.safeParse({ ...f, category_id: f.category_id ?? undefined });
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
  /** Uploads to item-images/<vendor id>/… and returns the storage path. */
  upload: (uri: string) => Promise<string>;
  save: (input: CatalogItemInput & { image_path?: string | null }) => Promise<Item>;
};

type PhotoState = { kind: 'none' } | { kind: 'uploading'; uri: string } | { kind: 'done'; uri: string; path: string } | { kind: 'failed'; uri: string } | { kind: 'denied' };

/** V-02 custom item: name, category, unit, description and photo. Goes live after the team approves it. */
export function CustomItemSheet({
  visible,
  initialName,
  categories,
  onClose,
  onSaved,
  deps,
}: {
  visible: boolean;
  initialName: string;
  categories: Category[] | undefined;
  onClose: () => void;
  onSaved: (item: Item) => void;
  deps: CustomItemDeps;
}) {
  const t = useTheme();
  const [form, setForm] = useState<CustomItemForm>({ name: initialName, category_id: null, default_unit: 'kg', description: '' });
  const [errors, setErrors] = useState<CustomItemErrors>({});
  const [photo, setPhoto] = useState<PhotoState>({ kind: 'none' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (p: Partial<CustomItemForm>) => {
    setForm({ ...form, ...p });
    setErrors({});
  };

  const upload = async (uri: string) => {
    setPhoto({ kind: 'uploading', uri });
    try {
      setPhoto({ kind: 'done', uri, path: await deps.upload(uri) });
    } catch {
      setPhoto({ kind: 'failed', uri });
    }
  };
  const takePhoto = async () => {
    const r = await deps.takePhoto();
    if (r.kind === 'denied') setPhoto({ kind: 'denied' });
    else if (r.kind === 'ok') await upload(r.uri);
  };

  const save = async () => {
    const v = validateCustomItem(form);
    if (!v.ok) {
      setErrors(v.errors);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onSaved(await deps.save({ ...v.data, image_path: photo.kind === 'done' ? photo.path : null }));
    } catch (e) {
      setError(e instanceof AppErrorException ? e.message : en.errors.unknown);
    } finally {
      setBusy(false);
    }
  };

  const preview = photo.kind === 'uploading' || photo.kind === 'done' || photo.kind === 'failed' ? photo.uri : null;
  return (
    <BottomSheet visible={visible} onClose={onClose} title={s.customTitle} testID="custom-item-sheet"
      footer={<Button size="xl" label={s.save} loading={busy} disabled={busy || photo.kind === 'uploading'} onPress={save} testID="custom-item-save" />}>
      <View style={{ gap: t.spacing.md }}>
        <Text variant="bodySmall" color="textSecondary">{s.customSub}</Text>
        <TextInput label={s.nameLabel} value={form.name} onChangeText={(name) => set({ name })} maxChars={40} error={errors.name} testID="custom-item-name" />

        <View style={{ gap: t.spacing.xs }}>
          <Text variant="label" weight="600">{s.categoryLabel}</Text>
          {categories ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.xs }}>
              {categories.map((c) => (
                <Chip key={c.id} label={c.name} selected={form.category_id === c.id} onPress={() => set({ category_id: c.id })} testID={`custom-cat-${c.slug}`} />
              ))}
            </View>
          ) : (
            <Banner kind="error" message={s.categoriesError} />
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

        <TextInput kind="multiline" label={s.descriptionLabel} placeholder={s.descriptionPh} value={form.description} onChangeText={(description) => set({ description })} maxChars={200} error={errors.description} testID="custom-item-description" />

        <View style={{ gap: t.spacing.xs }}>
          <Text variant="label" weight="600">{s.photoLabel}</Text>
          {preview ? <Image source={{ uri: preview }} style={{ width: t.heights.vendorXL * 2, height: t.heights.vendorXL * 2, borderRadius: t.radius.tile, backgroundColor: t.colors.surface2 }} testID="custom-photo-preview" /> : null}
          {photo.kind === 'uploading' ? <Text variant="caption" color="textSecondary">{s.photoUploading}</Text> : null}
          {photo.kind === 'failed' ? <Text variant="caption" color="error" testID="custom-photo-failed">{s.photoFailed}</Text> : null}
          {photo.kind === 'denied' ? <Text variant="caption" color="error" testID="custom-photo-denied">{s.cameraDenied}</Text> : null}
          <Button
            variant="secondary"
            label={photo.kind === 'failed' ? en.common.retry : preview ? s.retakePhoto : s.addPhoto}
            disabled={photo.kind === 'uploading'}
            onPress={() => (photo.kind === 'failed' ? upload(photo.uri) : takePhoto())}
            testID="custom-photo"
          />
        </View>
        {error ? <Banner kind="error" message={error} /> : null}
      </View>
    </BottomSheet>
  );
}
