'use client';
import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useState } from 'react';
import { Button, Card, Empty, Skeleton } from '../../../../components/ui';
import { OfflineNotice, PageHead, useOnline } from '../../../../components/vendor/ui';
import { ItemsView } from '../../../../components/vendor/ItemsView';
import { getCategories, getMyItems, listMasterItems, publicImage, removeMyItem, saveProduct, setItemPrice, setProductPaused, setUsualItems, uploadFile } from '../../../../lib/vendor/api';
import { useData } from '../../../../lib/hooks';
import { useVendor } from '../../../../lib/vendor/session';

function ItemsPage() {
  const params = useSearchParams();
  const [tab, setTab] = useState<'daily' | 'own'>(params.get('tab') === 'own' ? 'own' : 'daily');
  const v = useVendor();
  const online = useOnline();
  const d = useData(async () => { const [items, categories] = await Promise.all([getMyItems(), getCategories()]); return { items, categories }; });
  const listMaster = useCallback(() => listMasterItems(), []);
  if (d.loading && !d.data) return <Skeleton rows={8} />;
  if (!d.data) return <Card><Empty title="Couldn't load your items" body="Check your internet and try again." action={<Button onClick={d.reload}>Try again</Button>} /></Card>;
  const uid = v.account!.user_id;
  const after = async <T,>(p: Promise<T>) => { const r = await p; d.reload(); return r; };
  return (
    <div className="flex flex-col gap-md">
      <PageHead title="My items" />
      <OfflineNotice online={online} />
      <ItemsView items={d.data.items} categories={d.data.categories} tab={tab} onTab={setTab} welcome={params.get('welcome') === '1'}
        deps={{
          setPrice: (id, p) => after(setItemPrice(id, p)),
          setPaused: (id, p) => after(setProductPaused(id, p)),
          remove: (id) => after(removeMyItem(id)),
          saveProduct: async (existing, input, file) => {
            const path = file ? await uploadFile('item-images', uid, 'product', file) : (existing?.image_path ?? null);
            await after(saveProduct(existing?.item_id ?? null, input, path));
          },
          listMaster,
          setDaily: async (ids) => { await after(setUsualItems(ids)); },
          imageUrl: (p) => publicImage('item-images', p),
        }} />
    </div>
  );
}
export default function Page() {
  return <Suspense fallback={<Skeleton rows={8} />}><ItemsPage /></Suspense>;
}
