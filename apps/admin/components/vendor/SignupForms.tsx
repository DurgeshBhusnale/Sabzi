'use client';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { nameSchema, phoneLocalSchema, vendorProfileSchema, type VendorProfileInput } from '@sabzi/shared/schemas';
import { Button, Field, Input, Select } from '../ui';
import { friendly } from '../../lib/vendor/strings';
import type { MyVendor } from '../../lib/vendor/api';

/** Sign-up step 1 (same as the app): terms, your name and your mobile number. */
export function SignupProfileForm({ onSave, initialName = '' }: { onSave: (name: string, phone: string) => Promise<void>; initialName?: string }) {
  const [agree, setAgree] = useState(false);
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!agree) return setError('Please accept the terms to continue');
    const n = nameSchema.safeParse(name);
    if (!n.success) return setError(n.error.issues[0]!.message);
    const p = phoneLocalSchema.safeParse(phone.replace(/\D/g, ''));
    if (!p.success) return setError(p.error.issues[0]!.message);
    setBusy(true);
    setError(null);
    try {
      await onSave(n.data, p.data);
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-md" aria-label="Create your vendor account">
      <Field label="Your name"><Input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="Mobile number"><Input inputMode="numeric" autoComplete="tel-national" maxLength={10} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="10 digits" /></Field>
      <p className="text-xs text-text-muted">Our team uses it to reach you. Buyers only see it if you allow calls.</p>
      <label className="flex items-start gap-xs text-sm">
        <input type="checkbox" className="mt-[3px] h-4 w-4" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
        <span>I agree to the <Link className="underline" href="/terms">terms</Link> and <Link className="underline" href="/privacy">privacy policy</Link></span>
      </label>
      {error ? <p role="alert" className="text-sm text-error">{error}</p> : null}
      <Button type="submit" loading={busy} className="min-h-12">Continue</Button>
    </form>
  );
}

export type DetailsInput = VendorProfileInput & { pmcFile: File | null; photoFile: File | null };

/** Business details (V-01): shop name, vehicle, PMC ID and document, delivery and calls. Used by sign-up and Profile. */
export function BusinessDetailsForm({ vendor, onSave, submitLabel = 'Save' }: { vendor: MyVendor | null; onSave: (d: DetailsInput) => Promise<void>; submitLabel?: string }) {
  const [f, setF] = useState<VendorProfileInput>({
    display_name: vendor?.display_name ?? '', vehicle: vendor?.vehicle ?? 'thela', vehicle_no: vendor?.vehicle_no ?? '', pmc_vendor_id: vendor?.pmc_vendor_id ?? '',
    delivery_available: vendor?.delivery_available ?? false, allow_calls: vendor?.allow_calls ?? false,
  });
  const [pmcFile, setPmc] = useState<File | null>(null);
  const [photoFile, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (p: Partial<VendorProfileInput>) => setF({ ...f, ...p });
  const reverify = vendor?.status === 'verified' && (f.display_name.trim() !== vendor.display_name || (f.pmc_vendor_id ?? '') !== (vendor.pmc_vendor_id ?? '') || !!pmcFile);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const r = vendorProfileSchema.safeParse(f);
    if (!r.success) return setError(r.error.issues[0]!.message);
    setBusy(true);
    setError(null);
    try {
      await onSave({ ...r.data, pmcFile, photoFile });
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="grid grid-cols-2 gap-md" aria-label="Business details">
      <div className="col-span-2"><Field label="Shop name (buyers see this)"><Input value={f.display_name} onChange={(e) => set({ display_name: e.target.value })} placeholder="e.g. Ramesh Sabzi" /></Field></div>
      <Field label="You sell from">
        <Select value={f.vehicle} onChange={(e) => set({ vehicle: e.target.value as 'tempo' | 'thela' })}><option value="thela">Thela (handcart)</option><option value="tempo">Tempo</option></Select>
      </Field>
      <Field label="Vehicle number (optional)"><Input value={f.vehicle_no ?? ''} onChange={(e) => set({ vehicle_no: e.target.value })} /></Field>
      <Field label="PMC vendor ID (optional)"><Input value={f.pmc_vendor_id ?? ''} onChange={(e) => set({ pmc_vendor_id: e.target.value })} /></Field>
      <Field label={vendor?.pmc_doc_path ? 'New PMC ID photo (optional)' : 'PMC ID photo (optional)'}><Input type="file" accept="image/*" onChange={(e) => setPmc(e.target.files?.[0] ?? null)} /></Field>
      <Field label="Your photo (optional)"><Input type="file" accept="image/*" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} /></Field>
      <div className="col-span-2 flex flex-col gap-xs">
        <label className="flex items-center gap-xs text-sm"><input type="checkbox" className="h-4 w-4" checked={f.delivery_available} onChange={(e) => set({ delivery_available: e.target.checked })} />I deliver to the buyer&apos;s door</label>
        <label className="flex items-center gap-xs text-sm"><input type="checkbox" className="h-4 w-4" checked={f.allow_calls} onChange={(e) => set({ allow_calls: e.target.checked })} />Buyers may call me</label>
      </div>
      {reverify ? <p className="col-span-2 rounded-input bg-deal-amber-tint p-sm text-sm text-deal-amber-text" role="status">Changing your shop name or PMC details sends your shop for a quick check again. Buyers won&apos;t see you until our team verifies you.</p> : null}
      {error ? <p role="alert" className="col-span-2 text-sm text-error">{error}</p> : null}
      <div className="col-span-2"><Button type="submit" loading={busy} className="min-h-12">{submitLabel}</Button></div>
    </form>
  );
}
