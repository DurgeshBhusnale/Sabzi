'use client';
import { produceArtKey, produceTileGround } from '@sabzi/shared/produce';
import { useState } from 'react';
import { PRICE_UNITS, UNIT_LABELS, type PriceUnit } from '@sabzi/shared/constants';
import Link from 'next/link';
import { Badge, Button, Card, Confirm, Field, Input, PageTitle, Select, Skeleton, Table } from '../../../components/ui';
import { rpc, sb } from '../../../lib/supabase';
import { useData } from '../../../lib/hooks';
import { adminItemError, imagePath, sortCategories, validateItem, type CategoryRow } from '../../../lib/catalog';

type ItemRow = {
  id: string; name: string; default_unit: PriceUnit; image_path: string | null; approved: boolean; is_custom: boolean; created_by: string | null; created_by_name: string | null; used_by: number;
  category_id: string | null; category_name: string | null; description: string | null;
  review_status: 'pending' | 'approved' | 'rejected'; review_reason: string | null; price: number | null;
};

const imageUrl = (path: string | null) => (path ? sb().storage.from('item-images').getPublicUrl(path).data.publicUrl : null);

async function loadCategories(): Promise<CategoryRow[]> {
  const { data, error } = await sb().from('item_categories').select('id, name, slug, image_path, sort, active').order('sort');
  if (error) throw new Error(error.message);
  return sortCategories((data ?? []) as CategoryRow[]);
}

/**
 * A-08: Pheri's list (daily items) with add/edit and pictures; vendors' own products reviewed here
 * (approve keeps the product the vendor's own; reject needs a reason the vendor sees). Shop revamp §7: category + description.
 */
export default function Items() {
  const d = useData(() => rpc<ItemRow[]>('admin_items'));
  const cats = useData(loadCategories);
  const [name, setName] = useState('');
  const [unit, setUnit] = useState<PriceUnit>('kg');
  const [categoryId, setCategoryId] = useState('');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<ItemRow | null>(null);
  const [reason, setReason] = useState('');
  const [reviewError, setReviewError] = useState<string | null>(null);
  const pending = (d.data ?? []).filter((i) => i.is_custom && i.review_status === 'pending');
  const ownReviewed = (d.data ?? []).filter((i) => i.is_custom && i.review_status !== 'pending');
  const master = (d.data ?? []).filter((i) => !i.is_custom && i.approved);

  const save = async () => {
    const parsed = validateItem({ name, default_unit: unit, category_id: categoryId, description });
    if (!parsed.ok) return setError(parsed.error);
    let image_path: string | undefined;
    if (file) {
      image_path = imagePath('master', file.name);
      const up = await sb().storage.from('item-images').upload(image_path, file, { upsert: true });
      if (up.error) return setError(up.error.message);
    }
    const row = { ...parsed.data, description: parsed.data.description ?? null, ...(image_path ? { image_path } : {}) };
    const res = editing ? await sb().from('items').update(row).eq('id', editing) : await sb().from('items').insert({ ...row, approved: true });
    if (res.error) return setError(res.error.message);
    setName('');
    setDescription('');
    setCategoryId('');
    setFile(null);
    setEditing(null);
    setError(null);
    d.reload();
  };

  if (d.loading && !d.data) return <Skeleton rows={8} />;
  return (
    <>
      <PageTitle title="Items" />
      {pending.length ? (
        <Card className="mb-lg flex flex-col gap-xs">
          <h2 className="font-heading text-xl italic">{`Own products waiting (${pending.length})`}</h2>
          <p className="text-sm text-text-secondary">Approved products stay the vendor&apos;s own and go on sale at his price. Rejected ones go back to him with your reason.</p>
          {pending.map((i) => (
            <div key={i.id} className="flex items-center justify-between gap-md" data-testid={`pending-${i.name}`}>
              <span className="flex items-center gap-sm">
                {imageUrl(i.image_path) ? <img src={imageUrl(i.image_path)!} alt="" width={48} height={48} className="rounded-[10px]" /> : null}
                <span className="flex flex-col">
                  <span className="font-medium">{`${i.name} · ${i.price != null ? `₹${Number(i.price)} / ` : ''}${UNIT_LABELS[i.default_unit]} · ${i.category_name ?? 'No category'}`}</span>
                  {i.description ? <span className="text-sm text-text-secondary">{i.description}</span> : null}
                  <span className="text-xs text-text-muted">Added by {i.created_by ? <Link className="text-accent" href={`/vendors/${i.created_by}`}>{i.created_by_name ?? 'a vendor'}</Link> : 'a vendor'}</span>
                </span>
              </span>
              <span className="flex gap-xs">
                <Button variant="tertiary" onClick={() => { setEditing(i.id); setName(i.name); setUnit(i.default_unit); setCategoryId(i.category_id ?? ''); setDescription(i.description ?? ''); }}>Edit</Button>
                <Button variant="secondary" onClick={() => setRejecting(i)}>Reject</Button>
                <Button onClick={async () => { await rpc('approve_item', { p_item_id: i.id }); d.reload(); }}>Approve</Button>
              </span>
            </div>
          ))}
        </Card>
      ) : null}
      <Card className="mb-lg grid grid-cols-[1fr_140px_180px_1fr_auto] items-end gap-sm">
        <Field label={editing ? 'Edit item name' : 'New item name'} error={error}><Input aria-label="Item name" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Default unit"><Select aria-label="Default unit" value={unit} onChange={(e) => setUnit(e.target.value as PriceUnit)}>{PRICE_UNITS.map((u) => <option key={u} value={u}>{UNIT_LABELS[u]}</option>)}</Select></Field>
        <Field label="Category">
          <Select aria-label="Category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Pick a category</option>
            {(cats.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.active ? c.name : `${c.name} (hidden)`}</option>)}
          </Select>
        </Field>
        <Field label="Picture (optional)"><Input type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
        <Button onClick={save}>{editing ? 'Save' : 'Add item'}</Button>
        <div className="col-span-5">
          <Field label={`Description (optional, ${description.trim().length}/200)`}>
            <Input aria-label="Description" maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Shown on the buyer's item sheet" />
          </Field>
        </div>
      </Card>
      <h2 className="mb-sm font-heading text-xl italic">Pheri&apos;s list (daily items)</h2>
      <Table head={['Picture', 'Name', 'Category', 'Default unit', 'Used by', '']}>
        {master.map((i) => (
          <tr key={i.id}>
            <td className="px-[20px] py-sm">{i.image_path ? <Badge tone="green">Uploaded</Badge> : produceArtKey(i.name) ? <Badge tone="green">Built-in</Badge> : <Badge>Letter tile</Badge>}</td>
            <td className="px-[20px] py-sm font-medium">
              <span className="flex items-center gap-sm">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]" style={{ background: produceTileGround(i.name) }}>
                  {produceArtKey(i.name) ? (
                    <img src={`/images/produce/${produceArtKey(i.name)}.webp`} alt="" width={30} height={30} />
                  ) : (
                    <span className="font-heading text-lg text-primary">{i.name.charAt(0)}</span>
                  )}
                </span>
                <span className="flex flex-col">
                  {i.name}
                  {i.description ? <span className="text-xs font-normal text-text-secondary">{i.description}</span> : null}
                </span>
              </span>
            </td>
            <td className="px-[20px] py-sm">{i.category_name ?? '—'}</td>
            <td className="px-[20px] py-sm">{UNIT_LABELS[i.default_unit]}</td>
            <td className="px-[20px] py-sm">{`${i.used_by} vendors`}</td>
            <td className="px-[20px] py-sm"><Button variant="tertiary" onClick={() => { setEditing(i.id); setName(i.name); setUnit(i.default_unit); setCategoryId(i.category_id ?? ''); setDescription(i.description ?? ''); }}>Edit</Button></td>
          </tr>
        ))}
      </Table>
      {ownReviewed.length ? (
        <>
          <h2 className="mb-sm mt-xl font-heading text-xl italic">Vendors&apos; own products</h2>
          <Table head={['Name', 'Vendor', 'Category', 'Price', 'Status', '']}>
            {ownReviewed.map((i) => (
              <tr key={i.id} data-testid={`own-${i.name}`}>
                <td className="px-[20px] py-sm font-medium">
                  <span className="flex flex-col">
                    {i.name}
                    {i.review_reason ? <span className="text-xs font-normal text-error">{`Not approved: ${i.review_reason}`}</span> : null}
                  </span>
                </td>
                <td className="px-[20px] py-sm">{i.created_by ? <Link className="text-accent" href={`/vendors/${i.created_by}`}>{i.created_by_name ?? '—'}</Link> : '—'}</td>
                <td className="px-[20px] py-sm">{i.category_name ?? '—'}</td>
                <td className="px-[20px] py-sm tabular-nums">{i.price != null ? `₹${Number(i.price)} / ${UNIT_LABELS[i.default_unit]}` : '—'}</td>
                <td className="px-[20px] py-sm">{i.review_status === 'approved' ? <Badge tone="green">Approved</Badge> : <Badge tone="red">Not approved</Badge>}</td>
                <td className="px-[20px] py-sm">
                  {i.review_status === 'approved' ? (
                    <Button variant="tertiary" onClick={() => setRejecting(i)}>Withdraw approval</Button>
                  ) : (
                    <Button variant="tertiary" onClick={async () => { await rpc('approve_item', { p_item_id: i.id }); d.reload(); }}>Approve</Button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        </>
      ) : null}
      <Confirm
        open={!!rejecting}
        title={rejecting ? `Don't approve ${rejecting.name}?` : ''}
        body="The vendor gets a notification with your reason. He can fix the product and send it again."
        confirmLabel="Reject"
        destructive
        onCancel={() => { setRejecting(null); setReason(''); setReviewError(null); }}
        onConfirm={async () => {
          try {
            await rpc('reject_item', { p_item_id: rejecting!.id, p_reason: reason });
            setRejecting(null);
            setReason('');
            setReviewError(null);
            d.reload();
          } catch (e) {
            setReviewError(adminItemError((e as Error).message));
          }
        }}
      >
        <div className="mt-md">
          <Field label={`Reason (shown to the vendor, ${reason.trim().length}/200)`} error={reviewError}>
            <Input aria-label="Reason" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Please add a clear photo of the pack" />
          </Field>
        </div>
      </Confirm>
    </>
  );
}
