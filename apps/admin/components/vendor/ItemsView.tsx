'use client';
import { useEffect, useState } from 'react';
import { editNeedsReview, groupByCategory, itemState, ITEM_STATE_LABELS, ITEM_STATE_TONE, type VendorItem } from '@sabzi/shared/catalogue';
import { PRICE_UNITS, UNIT_LABELS, type PriceUnit } from '@sabzi/shared/constants';
import type { Category } from '@sabzi/shared/orders';
import { formatPrice } from '@sabzi/shared/format';
import { productSchema, type ProductInput } from '@sabzi/shared/schemas';
import { Badge, Button, Confirm, Empty, Field, Input, Select, Tabs } from '../ui';
import { Notice } from './ui';
import { friendly } from '../../lib/vendor/strings';

export type ItemsDeps = {
  setPrice: (itemId: string, price: number | null) => Promise<void>;
  setPaused: (itemId: string, paused: boolean) => Promise<void>;
  remove: (itemId: string) => Promise<'removed' | 'deleted' | 'archived'>;
  /** existing = null for a new product; file = a new photo to upload */
  saveProduct: (existing: VendorItem | null, input: ProductInput, file: File | null) => Promise<void>;
  listMaster: () => Promise<{ id: string; name: string }[]>;
  setDaily: (ids: string[]) => Promise<void>;
  imageUrl?: (path: string | null) => string | null;
};

/** My items on the web: daily items (Pheri's list, priced each day) and own products (standing price). */
export function ItemsView({ items, categories, tab, onTab, deps, welcome }: { items: VendorItem[]; categories: Category[]; tab: 'daily' | 'own'; onTab: (t: 'daily' | 'own') => void; deps: ItemsDeps; welcome?: boolean }) {
  const [removing, setRemoving] = useState<VendorItem | null>(null);
  const [form, setForm] = useState<{ item: VendorItem | null } | null>(null);
  const [picker, setPicker] = useState(false);
  const [message, setMessage] = useState<{ text: string; tone: 'green' | 'red' } | null>(null);
  const daily = items.filter((i) => i.kind === 'daily');
  const own = items.filter((i) => i.kind === 'own');
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn();
      if (ok) setMessage({ text: ok, tone: 'green' });
    } catch (e) {
      setMessage({ text: friendly(e), tone: 'red' });
    }
  };
  return (
    <div className="flex flex-col gap-md">
      {welcome ? <Notice tone="green">Welcome! Pick the vegetables and fruits you usually sell, and add products of your own. Our team will call you to verify your shop.</Notice> : null}
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <Tabs value={tab} onChange={onTab} options={[{ value: 'daily', label: 'Daily items', count: daily.length || undefined }, { value: 'own', label: 'My products', count: own.length || undefined }]} />
        {tab === 'daily' ? <Button variant="secondary" onClick={() => setPicker(true)}>Add from Pheri&apos;s list</Button> : <Button onClick={() => setForm({ item: null })}>Add a product</Button>}
      </div>
      {message ? <Notice tone={message.tone} action={<Button variant="tertiary" onClick={() => setMessage(null)}>Close</Button>}>{message.text}</Notice> : null}
      <p className="text-sm text-text-secondary">{tab === 'daily' ? "Vegetables and fruits from Pheri's list. You set their price every day on Today's menu; a default price fills it in." : 'Products only you sell, like sprouts or pickles. Add once and keep the price until you change it. Our team checks new products within a day.'}</p>

      {tab === 'daily' ? (
        daily.length === 0 ? <Empty title="No daily items yet" body="Pick the vegetables and fruits you usually sell." action={<Button onClick={() => setPicker(true)}>Add from Pheri&apos;s list</Button>} /> : (
          groupByCategory(daily).map((g) => (
            <section key={g.title} aria-label={g.title} className="overflow-hidden rounded-[14px] border border-border bg-surface">
              <h2 className="border-b border-divider px-md py-xs font-semibold">{g.title}</h2>
              <div className="divide-y divide-divider">
                {g.items.map((i) => (
                  <div key={i.item_id} className="grid grid-cols-[minmax(0,1fr)_170px_150px_auto] items-center gap-sm px-md py-xs text-sm">
                    <span><span className="font-medium">{i.name}</span>{i.hidden_reason ? <span className="block text-xs text-error">{`Hidden by the Pheri team: ${i.hidden_reason}`}</span> : null}</span>
                    <DefaultPrice item={i} onSave={(p) => run(() => deps.setPrice(i.item_id, p), 'Saved')} />
                    <span className="text-xs text-text-secondary">{i.today_price != null ? `Today ${formatPrice(i.today_price, i.unit)}` : 'Not on today’s menu'}</span>
                    <Button variant="tertiary" aria-label={`Remove ${i.name}`} onClick={() => setRemoving(i)}>Remove</Button>
                  </div>
                ))}
              </div>
            </section>
          ))
        )
      ) : own.length === 0 ? <Empty title="No products of your own yet" body="Sell something that is not on our list? Add it here." action={<Button onClick={() => setForm({ item: null })}>Add a product</Button>} /> : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-md">
          {own.map((i) => {
            const st = itemState(i);
            const url = deps.imageUrl?.(i.image_path) ?? null;
            return (
              <div key={i.item_id} className="flex flex-col gap-xs rounded-[14px] border border-border bg-surface p-md">
                <div className="flex gap-sm">
                  {url ? <img src={url} alt="" width={64} height={64} className="h-16 w-16 rounded-[10px] object-cover" /> : <span className="flex h-16 w-16 items-center justify-center rounded-[10px] bg-art-panel font-heading text-xl text-primary">{i.name.charAt(0)}</span>}
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{i.name}</p>
                    <p className="text-sm text-text-secondary">{i.price != null ? formatPrice(i.price, i.unit) : 'Add a price'}</p>
                    <Badge tone={ITEM_STATE_TONE[st]}>{ITEM_STATE_LABELS[st]}</Badge>
                  </div>
                </div>
                {st === 'rejected' ? <p className="text-sm text-error">{`Not approved: ${i.review_reason ?? ''}`}</p> : null}
                {st === 'hidden' ? <p className="text-sm text-error">{`Hidden by the Pheri team: ${i.hidden_reason}`}</p> : null}
                {st === 'pending' ? <p className="text-xs text-text-muted">Our team checks it within a day. Buyers see it after that.</p> : null}
                {i.review_status === 'approved' && !i.hidden_reason ? (
                  <button type="button" role="switch" aria-checked={!i.paused} aria-label={`${i.name} on sale`} onClick={() => run(() => deps.setPaused(i.item_id, !i.paused))} className="flex items-center gap-xs text-sm">
                    <span className={`relative h-5 w-9 rounded-pill ${i.paused ? 'bg-switch-track-off' : 'bg-accent'}`}><span className={`absolute top-[3px] h-[14px] w-[14px] rounded-full bg-surface ${i.paused ? 'left-[3px]' : 'right-[3px]'}`} /></span>
                    {i.paused ? 'Paused' : 'On sale'}
                  </button>
                ) : null}
                <div className="mt-auto flex gap-xs">
                  <Button variant="secondary" aria-label={`Edit ${i.name}`} onClick={() => setForm({ item: i })}>{st === 'rejected' ? 'Edit and send again' : 'Edit'}</Button>
                  <Button variant="tertiary" aria-label={`Remove ${i.name}`} onClick={() => setRemoving(i)}>Remove</Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Confirm open={!!removing} title={removing ? `Remove ${removing.name}?` : ''} body={removing?.kind === 'own' ? 'Buyers will stop seeing it. Past orders keep it.' : "It won't show in Today's menu. You can add it again any time."} confirmLabel="Remove" destructive
        onCancel={() => setRemoving(null)} onConfirm={async () => { const i = removing!; setRemoving(null); await run(() => deps.remove(i.item_id), `${i.name} removed`); }} />
      {form ? <ProductForm item={form.item} categories={categories} onCancel={() => setForm(null)} onSave={async (input, file) => { await deps.saveProduct(form.item, input, file); setForm(null); setMessage({ text: form.item ? 'Saved' : 'Sent to our team for approval', tone: 'green' }); }} /> : null}
      {picker ? <MasterPicker current={daily.map((i) => i.item_id)} load={deps.listMaster} onCancel={() => setPicker(false)} onSave={async (ids) => { await deps.setDaily(ids); setPicker(false); setMessage({ text: 'Daily items saved', tone: 'green' }); }} /> : null}
    </div>
  );
}

function DefaultPrice({ item, onSave }: { item: VendorItem; onSave: (p: number | null) => void }) {
  const [v, setV] = useState(item.price != null ? String(item.price) : '');
  const commit = () => {
    const p = v ? Number(v) : null;
    if (p === item.price || (p != null && (p < 1 || p > 999))) return;
    onSave(p);
  };
  return (
    <label className="flex items-center gap-[4px] text-xs text-text-secondary">
      Default ₹
      <Input aria-label={`Default price of ${item.name}`} inputMode="numeric" placeholder="—" className="min-h-10 w-[72px]" value={v} onChange={(e) => setV(e.target.value.replace(/\D/g, '').slice(0, 3))} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
      {`/ ${UNIT_LABELS[item.unit]}`}
    </label>
  );
}

function Modal({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div role="dialog" aria-modal aria-label={title} className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-xl">
      <div className="flex max-h-[90dvh] w-full max-w-[34rem] flex-col gap-md overflow-y-auto rounded-[20px] bg-bg p-xl"><h2 className="font-heading text-xl italic">{title}</h2>{children}</div>
    </div>
  );
}

/** Own product form: name, category, unit, standing price, description, photo (≤ 1 MB). */
export function ProductForm({ item, categories, onCancel, onSave }: { item: VendorItem | null; categories: Category[]; onCancel: () => void; onSave: (input: ProductInput, file: File | null) => Promise<void> }) {
  const [f, setF] = useState({ name: item?.name ?? '', category_id: item?.category_id ?? '', default_unit: (item?.unit ?? 'pack') as PriceUnit, price: item?.price != null ? String(item.price) : '', description: item?.description ?? '' });
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<typeof f>) => { setF({ ...f, ...p }); setError(null); };
  const review = item && item.review_status !== 'pending' && editNeedsReview(item, { name: f.name, description: f.description, image_path: file ? 'new' : item.image_path });
  const save = async () => {
    const r = productSchema.safeParse({ name: f.name, category_id: f.category_id || undefined, default_unit: f.default_unit, price: f.price ? Number(f.price) : undefined, description: f.description });
    if (!r.success) return setError(r.error.issues[0]!.message);
    setBusy(true);
    try {
      await onSave(r.data, file);
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={item ? 'Edit product' : 'Add a product'}>
      <Field label="Product name"><Input maxLength={40} value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Moong sprouts" /></Field>
      <div className="grid grid-cols-2 gap-sm">
        <Field label="Category"><Select value={f.category_id} onChange={(e) => set({ category_id: e.target.value })}><option value="">Pick a category</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        <Field label="Sold by"><Select value={f.default_unit} onChange={(e) => set({ default_unit: e.target.value as PriceUnit })}>{PRICE_UNITS.map((u) => <option key={u} value={u}>{UNIT_LABELS[u]}</option>)}</Select></Field>
      </div>
      <Field label="Your price (₹)"><Input inputMode="numeric" value={f.price} onChange={(e) => set({ price: e.target.value.replace(/\D/g, '').slice(0, 3) })} /></Field>
      <Field label={`Description (optional, ${f.description.trim().length}/200)`}><Input maxLength={200} value={f.description} onChange={(e) => set({ description: e.target.value })} placeholder="e.g. Sprouted at home this morning" /></Field>
      <Field label="Photo (optional, under 1 MB)"><Input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
      {review ? <Notice tone="amber">Changing the name, photo or description sends it to our team again. Buyers won&apos;t see it until it&apos;s approved.</Notice> : null}
      {error ? <p className="text-sm text-error" role="alert">{error}</p> : null}
      <div className="flex justify-end gap-xs"><Button variant="tertiary" onClick={onCancel}>Cancel</Button><Button loading={busy} onClick={save}>{item ? 'Save changes' : 'Send for approval'}</Button></div>
    </Modal>
  );
}

function MasterPicker({ current, load, onCancel, onSave }: { current: string[]; load: () => Promise<{ id: string; name: string }[]>; onCancel: () => void; onSave: (ids: string[]) => Promise<void> }) {
  const [all, setAll] = useState<{ id: string; name: string }[] | null>(null);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => {
    load().then(setAll).catch(() => setAll([]));
  }, [load]);
  const list = (all ?? []).filter((i) => !current.includes(i.id) && i.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Modal title="Add from Pheri's list">
      <Field label="Search"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Bhindi" /></Field>
      <div className="grid max-h-[50dvh] grid-cols-2 gap-xs overflow-y-auto">
        {all === null ? <p className="text-text-secondary">Loading…</p> : list.length === 0 ? <p className="col-span-2 text-text-secondary">Nothing to add. Not on the list? Add it under My products.</p> : list.map((i) => (
          <label key={i.id} className="flex items-center gap-xs rounded-input border border-border bg-surface px-sm py-xs text-sm">
            <input type="checkbox" className="h-4 w-4" checked={picked.includes(i.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, i.id] : picked.filter((x) => x !== i.id))} />{i.name}
          </label>
        ))}
      </div>
      <div className="flex justify-end gap-xs"><Button variant="tertiary" onClick={onCancel}>Cancel</Button><Button disabled={!picked.length} onClick={() => onSave([...current, ...picked])}>{`Add ${picked.length} ${picked.length === 1 ? 'item' : 'items'}`}</Button></div>
    </Modal>
  );
}
