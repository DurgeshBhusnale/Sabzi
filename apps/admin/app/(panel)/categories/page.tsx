'use client';
import { useState } from 'react';
import { Badge, Button, Card, Confirm, Empty, Field, Input, PageTitle, Skeleton, Table } from '../../../components/ui';
import { sb } from '../../../lib/supabase';
import { useData } from '../../../lib/hooks';
import { imagePath, nextSort, slugify, sortCategories, validateCategory, type CategoryForm, type CategoryRow } from '../../../lib/catalog';

const imageUrl = (path: string | null) => (path ? sb().storage.from('item-images').getPublicUrl(path).data.publicUrl : null);

async function loadCategories(): Promise<CategoryRow[]> {
  const { data, error } = await sb().from('item_categories').select('id, name, slug, image_path, sort, active').order('sort');
  if (error) throw new Error(error.message);
  return (data ?? []) as CategoryRow[];
}

/** Shop revamp §7: item categories (list, add, edit name/slug/image/sort, deactivate). Writes go through admin RLS. */
export default function Categories() {
  const d = useData(loadCategories);
  const rows = sortCategories(d.data ?? []);
  const empty: CategoryForm = { name: '', slug: '', sort: '' };
  const [form, setForm] = useState<CategoryForm>(empty);
  const [slugTouched, setSlugTouched] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [toggle, setToggle] = useState<CategoryRow | null>(null);

  const reset = () => {
    setForm(empty);
    setSlugTouched(false);
    setFile(null);
    setEditing(null);
    setError(null);
  };

  const save = async () => {
    const v = validateCategory({ ...form, sort: form.sort || String(nextSort(rows)) }, rows, editing);
    if (!v.ok) return setError(v.error);
    setBusy(true);
    try {
      let image_path: string | undefined;
      if (file) {
        image_path = imagePath('categories', file.name);
        const up = await sb().storage.from('item-images').upload(image_path, file, { upsert: true });
        if (up.error) return setError(up.error.message);
      }
      const row = { ...v.data, ...(image_path ? { image_path } : {}) };
      const res = editing ? await sb().from('item_categories').update(row).eq('id', editing) : await sb().from('item_categories').insert(row);
      if (res.error) return setError(res.error.message.includes('duplicate') ? 'Another category already uses this slug' : res.error.message);
      reset();
      d.reload();
    } finally {
      setBusy(false);
    }
  };

  if (d.loading && !d.data) return <Skeleton rows={6} />;
  return (
    <>
      <PageTitle title="Categories" />
      <Card className="mb-lg grid grid-cols-[1fr_1fr_120px_1fr_auto] items-end gap-sm">
        <Field label={editing ? 'Edit name' : 'New category name'} error={error}>
          <Input aria-label="Category name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value, slug: slugTouched ? form.slug : slugify(e.target.value) })} />
        </Field>
        <Field label="Slug (used in links)">
          <Input aria-label="Slug" value={form.slug} onChange={(e) => { setSlugTouched(true); setForm({ ...form, slug: e.target.value }); }} />
        </Field>
        <Field label="Sort">
          <Input aria-label="Sort" type="number" min={0} max={999} placeholder={String(nextSort(rows))} value={form.sort} onChange={(e) => setForm({ ...form, sort: e.target.value })} />
        </Field>
        <Field label="Image (optional)"><Input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
        <div className="flex gap-xs">
          {editing ? <Button variant="tertiary" onClick={reset}>Cancel</Button> : null}
          <Button onClick={save} loading={busy}>{editing ? 'Save' : 'Add category'}</Button>
        </div>
      </Card>
      {d.error && !d.data ? (
        <Card><Empty title="Couldn't load categories" body={d.error} action={<Button variant="secondary" onClick={d.reload}>Try again</Button>} /></Card>
      ) : (
        <Table head={['Image', 'Name', 'Slug', 'Sort', 'Status', '']} empty={rows.length === 0 ? <Empty title="No categories yet" body="Add the first one above." /> : null}>
          {rows.map((c) => (
            <tr key={c.id} className={c.active ? '' : 'text-text-muted'}>
              <td className="px-[20px] py-sm">{imageUrl(c.image_path) ? <img src={imageUrl(c.image_path)!} alt="" width={36} height={36} className="rounded-[10px]" /> : <Badge>No image</Badge>}</td>
              <td className="px-[20px] py-sm font-medium">{c.name}</td>
              <td className="px-[20px] py-sm">{c.slug}</td>
              <td className="px-[20px] py-sm tabular-nums">{c.sort}</td>
              <td className="px-[20px] py-sm">{c.active ? <Badge tone="green">Active</Badge> : <Badge>Hidden</Badge>}</td>
              <td className="px-[20px] py-sm">
                <span className="flex gap-xs">
                  <Button variant="tertiary" onClick={() => { setEditing(c.id); setForm({ name: c.name, slug: c.slug, sort: String(c.sort) }); setSlugTouched(true); setError(null); }}>Edit</Button>
                  <Button variant={c.active ? 'destructive' : 'secondary'} onClick={() => setToggle(c)}>{c.active ? 'Deactivate' : 'Activate'}</Button>
                </span>
              </td>
            </tr>
          ))}
        </Table>
      )}
      <Confirm
        open={!!toggle}
        title={toggle?.active ? `Hide ${toggle.name}?` : `Show ${toggle?.name ?? ''} again?`}
        body={toggle?.active ? 'Buyers stop seeing this category tile. Its items stay on menus; vendors cannot pick it for new items.' : 'Buyers see the category tile again.'}
        confirmLabel={toggle?.active ? 'Deactivate' : 'Activate'}
        destructive={toggle?.active}
        onCancel={() => setToggle(null)}
        onConfirm={async () => {
          const c = toggle!;
          setToggle(null);
          const res = await sb().from('item_categories').update({ active: !c.active }).eq('id', c.id);
          if (res.error) setError(res.error.message);
          d.reload();
        }}
      />
    </>
  );
}
