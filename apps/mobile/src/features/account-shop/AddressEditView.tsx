import { useState } from 'react';
import { View } from 'react-native';
import { ADDRESS_LABEL_NAMES, ADDRESS_LABELS, addressSchema, type AddressInput, type AddressLabel } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { Banner, Button, Card, Chip, Text, TextInput } from '../../ui';
import { en } from '../../i18n/en';

export type AddressDraft = { label: AddressLabel | null; tower: string; flat_no: string };

/** Zod check with one message per field (tower / flat / label). */
export function validateAddress(societyId: string, d: AddressDraft): { ok: true; value: AddressInput } | { ok: false; errors: Partial<Record<'label' | 'tower' | 'flat_no', string>> } {
  const r = addressSchema.safeParse({ society_id: societyId, label: d.label, tower: d.tower.trim() || null, flat_no: d.flat_no.trim() || null });
  if (r.success) return { ok: true, value: r.data };
  const errors: Partial<Record<'label' | 'tower' | 'flat_no', string>> = {};
  for (const i of r.error.issues) {
    const k = i.path[0];
    if ((k === 'label' || k === 'tower' || k === 'flat_no') && !errors[k]) errors[k] = i.message;
  }
  return { ok: false, errors };
}

/** Add / edit an address (spec §4.9): label chips Home · Parents · Other, tower or wing, flat number. */
export function AddressEditView({
  societyId,
  societyName,
  initial,
  busy = false,
  error,
  onSave,
}: {
  societyId: string;
  societyName: string;
  initial: AddressDraft;
  busy?: boolean;
  error?: string | null;
  onSave: (v: AddressInput) => void;
}) {
  const t = useTheme();
  const c = en.account.addressEdit;
  const [d, setD] = useState<AddressDraft>(initial);
  const [tried, setTried] = useState(false);
  const check = validateAddress(societyId, d);
  const errors = tried && !check.ok ? check.errors : {};
  return (
    <View style={{ gap: t.spacing.lg }}>
      <Card style={{ gap: t.spacing.xxs }} testID="edit-society">
        <Text variant="caption" color="textSecondary">{c.society}</Text>
        <Text variant="label" weight="600">{societyName}</Text>
      </Card>
      <View style={{ gap: t.spacing.xs }}>
        <Text variant="bodySmall" weight="500">{c.label}</Text>
        <View style={{ flexDirection: 'row', gap: t.spacing.xs }} accessibilityRole="radiogroup">
          {ADDRESS_LABELS.map((l) => (
            <Chip key={l} label={ADDRESS_LABEL_NAMES[l]} selected={d.label === l} onPress={() => setD({ ...d, label: l })} testID={`label-${l}`} />
          ))}
        </View>
        {errors.label ? <Text variant="bodySmall" color="error">{errors.label}</Text> : null}
      </View>
      <TextInput label={c.tower} placeholder={c.towerPh} value={d.tower} onChangeText={(v) => setD({ ...d, tower: v })} maxChars={20} autoCapitalize="characters" error={errors.tower} testID="address-tower" />
      <TextInput label={c.flat} placeholder={c.flatPh} value={d.flat_no} onChangeText={(v) => setD({ ...d, flat_no: v })} maxChars={20} autoCapitalize="characters" error={errors.flat_no} helper={c.hint} testID="address-flat" />
      {error ? <Banner kind="error" message={error} testID="address-save-error" /> : null}
      <Button
        label={c.save}
        loading={busy}
        testID="address-save"
        onPress={() => {
          setTried(true);
          if (check.ok) onSave(check.value);
        }}
      />
    </View>
  );
}
