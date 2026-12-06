export type AdminLevel = 'owner' | 'field_staff';

export type NavItem = { href: string; label: string; ownerOnly?: boolean; icon: NavIcon };
export type NavIcon = 'dashboard' | 'societies' | 'requests' | 'vendors' | 'buyers' | 'stops' | 'items' | 'categories' | 'orders' | 'members' | 'payments' | 'moderation' | 'team' | 'settings';

/** Left sidebar (design brief §3, plus Society requests; shop revamp adds Categories and Orders). */
export const NAV: NavItem[] = [
  { href: '/dashboard', icon: 'dashboard', label: 'Dashboard' },
  { href: '/societies', icon: 'societies', label: 'Societies' },
  /** Owner review 2026-11-21: societies buyers asked for */
  { href: '/society-requests', icon: 'requests', label: 'Society requests' },
  { href: '/vendors', icon: 'vendors', label: 'Vendors' },
  /** Vendor catalogue 2026-11-29: every buyer, with orders and reports */
  { href: '/buyers', icon: 'buyers', label: 'Buyers' },
  { href: '/stops', icon: 'stops', label: 'Stops' },
  { href: '/items', icon: 'items', label: 'Items' },
  { href: '/categories', icon: 'categories', label: 'Categories' },
  { href: '/orders', icon: 'orders', label: 'Orders' },
  /** Membership 2026-12-05: owner only (money) */
  { href: '/members', icon: 'members', label: 'Members', ownerOnly: true },
  { href: '/payments', icon: 'payments', label: 'Payments', ownerOnly: true },
  { href: '/moderation', icon: 'moderation', label: 'Moderation' },
  { href: '/team', icon: 'team', label: 'Team', ownerOnly: true },
  { href: '/settings', icon: 'settings', label: 'Settings', ownerOnly: true },
];

/** ADM-8: field staff cannot open Team or Settings. The database enforces the same rule. */
export function canAccess(level: AdminLevel | null | undefined, pathname: string): boolean {
  if (!level) return false;
  const item = NAV.find((n) => pathname === n.href || pathname.startsWith(`${n.href}/`));
  if (!item) return true;
  return !item.ownerOnly || level === 'owner';
}

export function navFor(level: AdminLevel): NavItem[] {
  return NAV.filter((n) => !n.ownerOnly || level === 'owner');
}
