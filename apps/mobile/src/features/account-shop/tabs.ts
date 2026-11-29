import { House, LayoutGrid, ReceiptText, User } from 'lucide-react-native';
import type { NavItem } from '../../ui/BottomNav';
import { en } from '../../i18n/en';

/** Buyer shop revamp §4.1: bottom tabs Home · Categories · Orders · Profile (Following moved to Profile). */
export const BUYER_TABS: NavItem[] = [
  { key: 'home', label: en.account.tabs.home, icon: House },
  { key: 'categories', label: en.account.tabs.categories, icon: LayoutGrid },
  { key: 'orders', label: en.account.tabs.orders, icon: ReceiptText },
  { key: 'profile', label: en.account.tabs.profile, icon: User },
];
