'use client';
import { useState } from 'react';
import { itemState, ITEM_STATE_LABELS, ITEM_STATE_TONE, type VendorItem } from '@sabzi/shared/catalogue';
import { formatPrice } from '@sabzi/shared/format';
import { UNIT_LABELS, type PriceUnit } from '@sabzi/shared/constants';
import { Badge, Button, Card, Confirm, Empty, Field, Input, Select, Skeleton, Table } from './ui';
import { rpc, sb } from '../lib/supabase';
import { useData } from '../lib/hooks';
import { adminItemError, parseAdminPrice } from '../lib/catalog';

type MasterOption = { id: string; name: string; default_unit: PriceUnit; is_custom: boolean; approved: boolean };
type Pending = { kind: 'reject' | 'hide'; item: VendorItem } | { kind: 'remove'; item: VendorItem } | null;
type Editing = { item: VendorItem; field: 'price' | 'today'; value: string } | null;

const imageUrl = (path: string | null) => (path ? sb().storage.from('item-images').getPublicUrl(path).data.publicUrl : null);
const num = (v: unknown) => (v == null ? null : Number(v));

/** Vendor page → Items: daily items and own products, prices, status; the team can edit and review for the vendor. */
export function VendorItemsPanel({ vendorId }: { vendorId: string }) {
  const d = useData(async () => (await rpc<VendorItem[]>('admin_vendor_items', { p_vendor: vendorId })).map((i) => ({ ...i, price: num(i.price), today_price: num(i.today_price) })), [vendorId]);
  const master = useData(async () => (await rpc<MasterOption[]>('admin_items')).filter((i) => !i.is_custom && i.approved));
  const [pending, setPending] = useState<Pending>(null);
  const [reason, setReason] = useState('');
  const [editing, setEditing] = useState<Editing>(null);
  const [addId, setAddId] = useState('');
  const [addPrice, setAddPrice] = useState('');
  const [error, setError] = useState<string | null>(null);

  const act = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      d.reload();
      return true;
    } catch (e) {
      setError(adminItemError((e as Error).message));
      return false;
    }
  };

  if (d.loading && !d.data) return <Skeleton rows={6} />;
  if (!d.data) return <Card><Empty title="Couldn't load items" body={d.error ?? undefined} /></Card>;
  const items = d.data;
  const listed = new Set(items.map((i) => i.item_id));
  const addable = (master.data ?? []).filter((m) => !listed.has(m.id));

  const savePrice = async () => {
    if (!editing) return;
    const p = parseAdminPrice(editing.value, editing.field === 'price' && editing.item.kind === 'daily');
    if (!p.ok) return setError(p.error);
    const { item, field } = editing;
    const ok = await act(() =>
      field === 'today'
        ? rpc('admin_set_menu_price', { p_vendor: vendorId, p_item_id: item.item_id, p_price: p.price })
        : rpc('admin_set_vendor_item', { p_vendor: vendorId, p_item_id: item.item_id, p_price: p.price, p_paused: null }),
    );
    if (ok) setEditing(null);
  };

  const confirmPending = async () => {
    if (!pending) return;
    const { item } = pending;
    const ok = await act(() =>
      pending.kind === 'reject'
        ? rpc('reject_item', { p_item_id: item.item_id, p_reason: reason })
        : pending.kind === 'hide'
          ? rpc('admin_hide_vendor_item', { p_vendor: vendorId, p_item_id: item.item_id, p_reason: reason })
          : rpc('admin_remove_vendor_item', { p_vendor: vendorId, p_item_id: item.item_id }),
    );
    if (ok) {
      setPending(null);
      setReason('');
    }
  };

  const priceCell = (i: VendorItem, field: 'price' | 'today') => {
    const value = field === 'price' ? i.price : i.today_price;
    if (editing && editing.item.item_id === i.item_id && editing.field === field) {
      return (
        <span className="flex items-center gap-xs">
          <Input aria-label={field === 'price' ? `Price of ${i.name}` : `Today's price of ${i.name}`} className="w-[90px]" inputMode="numeric" value={editing.value} onChange={(e) => setEditing({ ...editing, value: e.target.value })} />
          <Button onClick={savePrice}>Save</Button>
          <Button variant="tertiary" onClick={() => setEditing(null)}>Cancel</Button>
        </span>
      );
    }
    if (field === 'today' && i.kind === 'own') return <span className="text-text-muted">Standing price</span>;
    if (field === 'today' && value == null) return <span className="text-text-muted">Not on today&apos;s menu</span>;
    return (
      <span className="flex items-center gap-xs">
        <span className="tabular-nums">{value != null ? formatPrice(value, i.unit) : '—'}</span>
        <Button variant="tertiary" onClick={() => setEditing({ item: i, field, value: value != null ? String(value) : '' })}>Edit</Button>
      </span>
    );
  };

  return (
    <div className="flex flex-col gap-md">
      {error ? <p className="text-error" role="alert">{error}</p> : null}
      <Card className="grid grid-cols-[1fr_160px_auto] items-end gap-sm">
        <Field label="Add a daily item for him">
          <Select aria-label="Daily item" value={addId} onChange={(e) => setAddId(e.target.value)}>
            <option value="">Pick from Pheri&apos;s list</option>
            {addable.map((m) => <option key={m.id} value={m.id}>{`${m.name} (${UNIT_LABELS[m.default_unit]})`}</option>)}
          </Select>
        </Field>
        <Field label="Default price (optional)"><Input aria-label="Default price" inputMode="numeric" value={addPrice} onChange={(e) => setAddPrice(e.target.value)} /></Field>
        <Button
          disabled={!addId}
          onClick={async () => {
            const p = parseAdminPrice(addPrice, true);
            if (!p.ok) return setError(p.error);
            if (await act(() => rpc('admin_add_vendor_item', { p_vendor: vendorId, p_item_id: addId, p_price: p.price }))) {
              setAddId('');
              setAddPrice('');
            }
          }}
        >
          Add item
        </Button>
      </Card>
      <Table head={['Item', 'Kind', 'Category', 'Default / standing price', "Today's price", 'Status', '']} empty={items.length === 0 ? <Empty title="No items yet" /> : null}>
        {items.map((i) => {
          const st = itemState(i);
          return (
            <tr key={i.item_id} data-testid={`vendor-item-${i.name}`}>
              <td className="px-[20px] py-sm">
                <span className="flex items-center gap-sm">
                  {imageUrl(i.image_path) ? <img src={imageUrl(i.image_path)!} alt="" width={40} height={40} className="rounded-[10px]" /> : null}
                  <span className="flex flex-col">
                    <span className="font-medium">{i.name}</span>
                    {i.description ? <span className="text-xs text-text-secondary">{i.description}</span> : null}
                    {i.review_reason && i.review_status === 'rejected' ? <span className="text-xs text-error">{`Not approved: ${i.review_reason}`}</span> : null}
                    {i.hidden_reason ? <span className="text-xs text-error">{`Hidden: ${i.hidden_reason}`}</span> : null}
                  </span>
                </span>
              </td>
              <td className="px-[20px] py-sm">{i.kind === 'own' ? <Badge tone="blue">Own product</Badge> : <Badge>Daily</Badge>}</td>
              <td className="px-[20px] py-sm">{i.category_name ?? '—'}</td>
              <td className="px-[20px] py-sm">{priceCell(i, 'price')}</td>
              <td className="px-[20px] py-sm">{priceCell(i, 'today')}</td>
              <td className="px-[20px] py-sm"><Badge tone={ITEM_STATE_TONE[st]}>{ITEM_STATE_LABELS[st]}</Badge></td>
              <td className="px-[20px] py-sm">
                <span className="flex flex-wrap justify-end gap-xs">
                  {i.kind === 'own' && i.review_status !== 'approved' ? (
                    <Button variant="secondary" onClick={() => act(() => rpc('approve_item', { p_item_id: i.item_id }))}>Approve</Button>
                  ) : null}
                  {i.kind === 'own' && i.review_status === 'pending' ? <Button variant="secondary" onClick={() => setPending({ kind: 'reject', item: i })}>Reject</Button> : null}
                  {i.kind === 'own' && i.review_status === 'approved' ? (
                    <Button variant="tertiary" onClick={() => act(() => rpc('admin_set_vendor_item', { p_vendor: vendorId, p_item_id: i.item_id, p_price: i.price, p_paused: !i.paused }))}>
                      {i.paused ? 'Resume' : 'Pause'}
                    </Button>
                  ) : null}
                  {i.hidden_reason ? (
                    <Button variant="tertiary" onClick={() => act(() => rpc('admin_unhide_vendor_item', { p_vendor: vendorId, p_item_id: i.item_id }))}>Show in shop</Button>
                  ) : (
                    <Button variant="tertiary" onClick={() => setPending({ kind: 'hide', item: i })}>Hide from shop</Button>
                  )}
                  <Button variant="destructive" onClick={() => setPending({ kind: 'remove', item: i })}>Remove</Button>
                </span>
              </td>
            </tr>
          );
        })}
      </Table>
      <Confirm
        open={!!pending}
        title={pending ? (pending.kind === 'reject' ? `Don't approve ${pending.item.name}?` : pending.kind === 'hide' ? `Hide ${pending.item.name} from his shop?` : `Remove ${pending.item.name}?`) : ''}
        body={
          pending?.kind === 'reject'
            ? 'The vendor gets a notification with your reason and can fix it and send it again.'
            : pending?.kind === 'hide'
              ? 'Buyers stop seeing this one item. The vendor stays live and sees your reason.'
              : 'It leaves his items list. An own product used by old orders is kept for history.'
        }
        confirmLabel={pending?.kind === 'reject' ? 'Reject' : pending?.kind === 'hide' ? 'Hide' : 'Remove'}
        destructive
        onCancel={() => {
          setPending(null);
          setReason('');
        }}
        onConfirm={confirmPending}
      >
        {pending && pending.kind !== 'remove' ? (
          <div className="mt-md">
            <Field label={`Reason (shown to the vendor, ${reason.trim().length}/200)`} error={error}>
              <Input aria-label="Reason" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
          </div>
        ) : null}
      </Confirm>
    </div>
  );
}
