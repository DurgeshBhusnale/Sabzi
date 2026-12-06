import { router, useLocalSearchParams } from 'expo-router';
import { CheckoutView } from '../../src/features/shop/CheckoutView';
import { useShopSociety } from '../../src/features/shop/hooks';
import { firstName } from '../../src/features/shop/logic';

/** Cart + checkout (spec §4.7–4.8). */
export default function CartScreen() {
  const { society } = useLocalSearchParams<{ society?: string }>();
  const societyId = useShopSociety(society);
  return (
    <CheckoutView
      societyId={societyId}
      nav={{
        back: () => (router.canGoBack() ? router.back() : router.dismissTo('/(buyer)/home')),
        home: () => router.dismissTo('/(buyer)/home'),
        addMore: (vendorId) => router.push({ pathname: '/buyer/vendor/[id]', params: { id: vendorId } }),
        placed: (r, vendorName) =>
          router.replace({ pathname: '/buyer/order-placed', params: { orderId: r.order_id, number: r.number, vendor: firstName(vendorName) } }),
      }}
    />
  );
}
