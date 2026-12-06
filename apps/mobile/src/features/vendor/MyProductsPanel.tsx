import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import type { VendorItem } from '@sabzi/shared';
import { useTheme } from '../../theme/ThemeProvider';
import { BottomSheet, Button, Dialog, PriceStepper, Snackbar, Text } from '../../ui';
import { MyItemsView, type ItemsSegment } from './MyItemsView';
import { CustomItemSheet } from './CustomItemSheet';
import { useInvalidateVendor, useMyItems, vendorKeys } from './hooks';
import { addProduct, removeMyItem, setItemPrice, setProductPaused, updateProduct } from './api';
import { captureCompressed, pickCompressed } from './photos';
import { categoriesList, shopKeys } from '../shop/api';
import { publicUrl, uploadImage } from '../../lib/storage';
import { useSession } from '../auth/session';
import { useOffline } from '../../lib/offline/OfflineProvider';
import { toAppError } from '../../lib/errors';
import { en } from '../../i18n/en';

const s = en.vendorItems;

/**
 * Menu tab → My products (vendor revamp spec §6.5; was the My items screen): daily items with default prices, and the
 * vendor's own products. Rendered inside the tab's Screen.
 */
export function MyProductsPanel({ initialSegment = 'daily' }: { initialSegment?: ItemsSegment }) {
  const t = useTheme();
  const [segment, setSegment] = useState<ItemsSegment>(initialSegment);
  const q = useMyItems();
  const categories = useQuery({ queryKey: shopKeys.categories, queryFn: () => categoriesList(), staleTime: 3_600_000 });
  const invalidate = useInvalidateVendor();
  const { online } = useOffline();
  const { account } = useSession();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [product, setProduct] = useState<{ item?: VendorItem } | null>(null);
  const [priceFor, setPriceFor] = useState<{ item: VendorItem; price: number } | null>(null);
  const [removing, setRemoving] = useState<VendorItem | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(id);
  }, [toast]);

  const refresh = () => invalidate(vendorKeys.myItems, vendorKeys.usual);
  const run = async (id: string, fn: () => Promise<unknown>, done?: string) => {
    setBusyId(id);
    try {
      await fn();
      await refresh();
      if (done) setToast(done);
    } catch (e) {
      setToast(toAppError(e).message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <MyItemsView
        items={q.data}
        loading={q.isLoading}
        error={q.isError}
        offline={!online}
        segment={segment}
        busyId={busyId}
        onSegment={setSegment}
        onRetry={() => q.refetch()}
        onAddDaily={() => router.push('/vendor-setup/items')}
        onSetDefault={(item) => setPriceFor({ item, price: item.price ?? item.today_price ?? 0 })}
        onRemove={setRemoving}
        onAddProduct={() => setProduct({})}
        onEditProduct={(item) => setProduct({ item })}
        onSetOnSale={(item, onSale) => run(item.item_id, () => setProductPaused(item.item_id, !onSale))}
      />

      {product ? (
        <CustomItemSheet
          visible
          initial={product.item}
          categories={categories.data}
          onClose={() => setProduct(null)}
          deps={{
            // Item photos are optional; 1 MB is the item-images bucket limit.
            takePhoto: () => captureCompressed(1024 * 1024),
            pickPhoto: () => pickCompressed(1024 * 1024),
            upload: async (uri) => {
              const path = `${account!.user_id}/custom-${Date.now()}.jpg`;
              await uploadImage('item-images', path, uri);
              return path;
            },
            photoUrl: (path) => publicUrl('item-images', path),
            save: (input) => (product.item ? updateProduct(product.item.item_id, input) : addProduct(input)),
          }}
          onSaved={async () => {
            setProduct(null);
            setSegment('own');
            await refresh();
            setToast(s.saved);
          }}
        />
      ) : null}

      {priceFor ? (
        <BottomSheet
          visible
          onClose={() => setPriceFor(null)}
          title={s.defaultPriceTitle(priceFor.item.name)}
          testID="default-price-sheet"
          footer={
            <View style={{ gap: t.spacing.xs }}>
              <Button
                size="xl"
                label={en.common.save}
                disabled={priceFor.price < 1}
                onPress={() => {
                  const { item, price } = priceFor;
                  setPriceFor(null);
                  void run(item.item_id, () => setItemPrice(item.item_id, price), s.saved);
                }}
                testID="default-price-save"
              />
              {priceFor.item.price != null ? (
                <Button
                  variant="tertiary"
                  label={s.clearDefault}
                  onPress={() => {
                    const { item } = priceFor;
                    setPriceFor(null);
                    void run(item.item_id, () => setItemPrice(item.item_id, null), s.saved);
                  }}
                  testID="default-price-clear"
                />
              ) : null}
            </View>
          }
        >
          <View style={{ gap: t.spacing.sm }}>
            <Text variant="bodySmall" color="textSecondary">{s.defaultPriceSub}</Text>
            <PriceStepper price={priceFor.price} unit={priceFor.item.unit} onChange={(price) => setPriceFor({ ...priceFor, price })} testID="default-price" />
          </View>
        </BottomSheet>
      ) : null}

      <Dialog
        visible={!!removing}
        kind="destructive"
        title={removing ? (removing.kind === 'own' ? s.removeOwnTitle(removing.name) : s.removeDailyTitle(removing.name)) : ''}
        body={removing?.kind === 'own' ? s.removeOwnBody : s.removeDailyBody}
        confirmLabel={s.remove}
        cancelLabel={en.common.cancel}
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          const item = removing!;
          setRemoving(null);
          void run(item.item_id, () => removeMyItem(item.item_id), s.removed(item.name));
        }}
      />
      {toast ? <Snackbar message={toast} testID="items-toast" /> : null}
    </>
  );
}
