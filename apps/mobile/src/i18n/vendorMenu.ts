/**
 * Vendor revamp 3/4 (2026-12-06, spec §6.5): the Menu tab. Reach them as `en.vendorMenu`.
 */
const items = (n: number) => `${n} ${n === 1 ? 'item' : 'items'}`;
const changes = (n: number) => `${n} ${n === 1 ? 'change' : 'changes'}`;

export const vendorMenuText = {
  title: 'Menu',
  segToday: "Today's menu",
  segProducts: 'My products',
  statusLive: (n: number, time: string) => `Live · ${items(n)} · ${time}`,
  statusNotLive: 'Not published today',

  // photo strip
  photoAdd: 'Add a fresh photo',
  photoAddSub: 'Buyers trust a fresh photo. Optional.',
  photoChange: 'Change',
  photoA11y: 'Fresh photo for today',

  // list
  searchPh: 'Search your menu',
  searchA11y: 'Search your menu',
  allCategories: 'All',
  otherCategory: 'Other',
  priceA11y: (name: string, price: string) => `${name}, ${price}. Tap to change the price.`,
  dealWas: (deal: string) => `Deal ${deal}`,
  inStock: 'In stock',
  soldOut: 'Sold out',
  stockA11y: (name: string, inStock: boolean) => `${name}: ${inStock ? 'in stock' : 'sold out today'}`,
  newBadge: 'New',
  changedBadge: 'Changed',
  noMatch: 'No items match',
  noMatchBody: 'Try another name or category.',
  addItems: "Add items to today's menu",
  addItemsSub: (n: number) => (n ? `${items(n)} from your usual list` : 'Every usual item is on the menu'),
  addTitle: 'Add to today',
  addEmpty: 'Every usual item is already on today\'s menu. Add more under My products.',
  addRowA11y: (name: string) => `Add ${name}`,
  removeFromToday: (name: string) => `Remove ${name} from today`,
  update: (n: number) => `Update menu (${changes(n)})`,
  discard: 'Discard changes',
  keepOne: 'Keep at least one item on the menu. Finished for today? Switch items to Sold out instead.',
  updated: 'Menu updated. Buyers see it now.',
  stockFailed: "Couldn't save that. Check your internet and try again.",

  // evening deal
  dealTitle: 'Evening deal',
  dealBody: 'Send one alert to followers at your remaining stops.',
  dealAction: 'Send a deal',

  // published from the tiles
  liveFor: (n: number) => `Menu is live for ${n} ${n === 1 ? 'follower' : 'followers'}`,
};
