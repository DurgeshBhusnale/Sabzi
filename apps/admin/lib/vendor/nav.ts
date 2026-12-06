/** Vendor web portal sidebar (layout A, owner 2026-11-29). */
export type VendorNavItem = { href: string; label: string; icon: 'today' | 'orders' | 'menu' | 'items' | 'stops' | 'reports' | 'reviews' | 'qr' | 'membership' | 'profile' };
export const VENDOR_NAV: VendorNavItem[] = [
  { href: '/vendor/today', label: 'Today', icon: 'today' },
  { href: '/vendor/orders', label: 'Orders', icon: 'orders' },
  { href: '/vendor/menu', label: "Today's menu", icon: 'menu' },
  { href: '/vendor/items', label: 'My items', icon: 'items' },
  { href: '/vendor/stops', label: 'Stops', icon: 'stops' },
  { href: '/vendor/reports', label: 'Reports', icon: 'reports' },
  { href: '/vendor/reviews', label: 'Reviews', icon: 'reviews' },
  { href: '/vendor/qr', label: 'QR code', icon: 'qr' },
  { href: '/vendor/membership', label: 'Membership', icon: 'membership' },
  { href: '/vendor/profile', label: 'Profile', icon: 'profile' },
];
