/**
 * Vendor revamp (2026-12-06): Home, live bar, Account, Insights, What's new. Reach them as `en.vendorHome`.
 */
const orders = (n: number) => `${n} ${n === 1 ? 'order' : 'orders'}`;
const items = (n: number) => `${n} ${n === 1 ? 'item' : 'items'}`;

export const vendorHomeText = {
  tabs: { home: 'Home', orders: 'Orders', menu: 'Menu', account: 'Account' },

  // header
  takingOrders: 'Taking orders',
  ordersPaused: 'Paused today',
  takingOrdersA11y: (on: boolean) => (on ? "Taking orders. Tap to stop orders for today's visits." : "Not taking orders for today's visits. Tap to take orders again."),
  pauseFailed: "Couldn't change that. Check your internet and try again.",

  // attention
  moreAlerts: (n: number) => `+${n} more`,
  alertsTitle: 'Needs your attention',
  unmarked: (n: number) => `${orders(n)} from earlier ${n === 1 ? 'visit is' : 'visits are'} not marked yet`,
  unmarkedAction: 'Mark now',

  // next step
  nextStep: 'Next step',
  setPricesTitle: "Set today's prices",
  setPricesBody: (n: number) => (n > 0 ? `${n} ${n === 1 ? 'follower is' : 'followers are'} waiting to see what you have` : 'Buyers at your stops see your menu as soon as you publish'),
  setMenu: 'Set menu',
  newOrdersTitle: (n: number, where: string) => `${n} new ${n === 1 ? 'order' : 'orders'} for ${where}`,
  newOrdersTitleMany: (n: number) => `${n} new ${n === 1 ? 'order' : 'orders'} to answer`,
  replyBy: (when: string) => `Reply before ${when}, or they expire`,
  answerOrders: 'Answer orders',
  nextStopEyebrow: (mins: number) => (mins > 0 ? `Next stop · in ${mins} min` : 'Next stop · now'),
  nextStopTitle: (where: string, time: string) => `${where} at ${time}`,
  nextStopBody: (orderCount: number, followers: number) =>
    [orderCount ? `${orders(orderCount)} to hand over` : null, `${followers} ${followers === 1 ? 'follower' : 'followers'} will be told`].filter(Boolean).join(' · '),
  laterStopBody: 'Tap “I’ve arrived” on the route when you reach the gate.',
  arrived: "I've arrived",
  liveTitle: (where: string) => `You're at ${where}`,
  liveBody: (since: string, opened: number) => `Since ${since} · ${opened} opened your alert`,
  openLive: 'Open live mode',
  doneTitle: 'Done for today',
  doneBody: 'Great work. Clear what is left with an evening deal.',
  noMoreStops: 'No more stops today',

  // takings
  today: 'Today',
  hide: 'Hide',
  show: 'Show',
  hideA11y: 'Hide amounts',
  showA11y: 'Show amounts',
  hidden: '₹ •••',
  takingsLine: (orderCount: number, delivered: number, toHandOver: number) =>
    [orders(orderCount), `${delivered} delivered`, toHandOver ? `${toHandOver} to hand over` : null].filter(Boolean).join(' · '),
  expectedLine: (amount: string) => `${amount} more to collect when you hand over`,
  noOrdersYet: 'No orders yet today. Share your QR so more buyers follow you.',
  shareQr: 'Share my QR',
  takingsHint: 'What buyers pay you for delivered orders. Tap for your month.',

  // route
  route: "Today's route",
  fullWeek: 'Full week',
  noStopsToday: 'No stops today.',
  noStopsYet: 'Our team will add your stops after verification.',
  callSupport: 'Call support',
  stopOrders: (n: number) => orders(n),
  stopFollowers: (n: number) => `${n} ${n === 1 ? 'follower' : 'followers'}`,
  stopDone: (n: number) => (n ? `Done · ${n} handed over` : 'Done'),
  stopNow: 'At the gate now',
  stopNext: 'Next',
  stopSkipped: 'Not going today',
  stopMenuA11y: (society: string) => `More for ${society}`,
  skipStop: 'Not going today',
  undoSkip: 'Going after all',
  skipped: (n: number) => `${n} ${n === 1 ? 'follower' : 'followers'} told you're not coming`,
  undo: 'Undo',

  // menu card
  menuLive: (n: number) => `Menu live · ${items(n)}`,
  menuSub: (soldOut: number, time: string) => [soldOut ? `${soldOut} sold out` : null, `updated ${time}`].filter(Boolean).join(' · '),
  edit: 'Edit',
  freshPhotoTitle: 'Add a fresh photo',
  freshPhotoBody: 'Show buyers your fresh stock, or how you pack their orders. Optional.',
  freshPhotoAdded: 'Fresh photo added',
  change: 'Change',
  changePhoto: 'Change fresh photo',

  // menu tab (until the full Menu tab lands)
  menuTitle: 'Menu',
  menuNotLive: "Today's menu isn't live yet",
  menuNotLiveBody: 'Buyers see your prices and order once you publish.',
  editTodayMenu: "Edit today's menu",
  soldOutLink: 'Mark sold out',
  soldOutSub: (n: number) => (n ? `${n} sold out now` : 'Tap items as they finish'),
  freshPhotoLink: 'Fresh photo',
  freshPhotoSub: (has: boolean) => (has ? 'Added today. Tap to change.' : 'Optional. Fresh stock, or you packing orders.'),
  dealLink: 'Evening deal',
  dealSub: 'One alert to followers at your remaining stops',
  productsSub: 'Daily items, default prices and your own products',

  // deal card
  dealEyebrow: 'Leftovers?',
  dealTitle: (n: number) => (n > 0 ? `Send an evening deal to ${n} ${n === 1 ? 'follower' : 'followers'}` : 'Send an evening deal'),
  dealBody: 'Drop prices on what is left. One alert to followers at your remaining stops.',
  dealCta: 'Send evening deal',

  // live bar
  liveBar: (where: string, opened: number) => `At ${where} · ${opened} opened`,
  handOver: (n: number) => (n ? `Hand over (${n})` : 'Open'),
  liveBarA11y: (where: string) => `Live at ${where}. Open live mode.`,

  // account
  accountTitle: 'Account',
  editShop: 'Edit shop',
  ratingLine: (avg: string, count: number) => `${avg} (${count})`,
  noRatings: 'No ratings yet',
  vehicle: { tempo: 'Tempo', thela: 'Thela' } as const,
  deliversHome: 'Delivers home',
  tiles: { qr: 'My QR', reviews: 'Reviews', insights: 'Insights' },
  shop: 'Shop',
  app: 'App',
  accountSection: 'Account',
  businessDetails: 'Business details',
  businessDetailsSub: 'Name, photo, vehicle, PMC ID',
  homeDelivery: 'Home delivery',
  homeDeliverySub: 'Buyers can choose delivery to their door',
  allowCalls: 'Buyers can call me',
  allowCallsSub: 'Your number shows on your page only when this is on',
  toggleFailed: "Couldn't save that. Check your internet and try again.",
  myStops: 'My stops & timings',
  myStopsSub: (n: number) => (n ? `${n} ${n === 1 ? 'stop' : 'stops'} a week` : 'Our team adds them after verification'),
  myProducts: 'My products',
  myProductsSub: 'Daily items, default prices and your own products',
  notifications: 'Notifications',
  appearance: 'Appearance and settings',
  help: 'Help & support',
  profile: 'Profile (phone, email)',

  // stops week
  stopsTitle: 'My stops & timings',
  askChange: 'Ask our team to change stops',

  // insights
  insightsTitle: 'Insights',
  thisMonth: 'This month',
  lastMonth: 'Last month',
  sales: 'Sales',
  salesSoFar: 'Sales so far',
  vsPrev: (pct: number, month: string) => (pct === 0 ? `Same as ${month}` : `${pct > 0 ? '▲' : '▼'} ${Math.abs(pct)}% vs ${month}`),
  ordersCount: (n: number) => orders(n),
  byDay: 'By day',
  bySociety: 'By society',
  topItems: 'Top items',
  followersTitle: 'Followers',
  followersLine: (n: number, week: number) => `${n} ${n === 1 ? 'follower' : 'followers'}${week ? ` · +${week} this week` : ''}`,
  alertOpensToday: (n: number) => `${n} alert ${n === 1 ? 'open' : 'opens'} today`,
  profileViews: (n: number) => `${n} profile ${n === 1 ? 'view' : 'views'} this week`,
  followersByStop: 'Followers by stop',
  noSalesTitle: 'No sales yet this month',
  noSalesBody: 'Your sales show here once buyers order and you mark orders delivered.',
  insightsError: "Couldn't load your numbers.",
  dayBarA11y: (day: string, amount: string) => `${day}: ${amount}`,

  // what's new
  whatsNewTitle: "What's new in Pheri",
  whatsNew: [
    { title: 'Your menu has its own tab', body: 'Prices, sold out, your products, the fresh photo and the evening deal are all in Menu.' },
    { title: 'Answer orders faster', body: 'Accept every order for a visit at once, pack with a checklist and hand over flat by flat.' },
    { title: 'Your day on Home', body: "Today's takings, the next step and your route with orders per stop. Stops and timings are in Account." },
  ],
  gotIt: 'Got it',
};
