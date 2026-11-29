import type { ComponentProps } from 'react';
import type { Tabs } from 'expo-router';
import { BottomNav, type NavItem } from '../../ui/BottomNav';

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

/** Vendor tabs with a live badge (new orders to answer) on Orders. Same adapter as ui/TabBar, plus badges. */
export function VendorTabBar({ items, badges, state, navigateToTab }: BottomTabBarProps & { items: NavItem[]; badges: Record<string, number> }) {
  const current = state.routes[state.index]?.name ?? '';
  return (
    <BottomNav
      items={items.map((i) => ({ ...i, badge: badges[i.key] || undefined }))}
      selected={current}
      onSelect={(key) => {
        const route = state.routes.find((r) => r.name === key);
        if (route) navigateToTab(route.key);
      }}
    />
  );
}
