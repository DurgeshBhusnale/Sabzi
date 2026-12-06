/**
 * Vendor catalogue (2026-11-29): "My items" with daily items and own products, the product form,
 * "Not taking orders today" and Past orders. Reach them as `en.vendorItems`.
 */
const items = (n: number) => `${n} ${n === 1 ? 'item' : 'items'}`;

export const vendorItemsText = {
  title: 'My items',
  meLink: 'My items',
  segDaily: 'Daily items',
  segOwn: 'Custom products',
  loadError: "Couldn't load your items.",
  offlineTitle: "You're offline",
  offlineBody: 'Connect to the internet to change your items.',

  // Daily items
  dailySub: "Vegetables and fruits from Pheri's list. You set their price every day on Today's menu.",
  dailyEmpty: 'No daily items yet',
  dailyEmptyBody: "Pick the vegetables and fruits you usually sell.",
  addDaily: "Add from Pheri's list",
  defaultPrice: (p: string) => `Default ${p}`,
  setDefaultPrice: 'Set a default price',
  defaultPriceTitle: (name: string) => `Default price for ${name}`,
  defaultPriceSub: "It fills Today's menu so you only change what's different.",
  clearDefault: 'No default price',
  todayPrice: (p: string) => `Today ${p}`,
  remove: 'Remove',
  removeDailyTitle: (name: string) => `Remove ${name}?`,
  removeDailyBody: "It won't show in your menu editor. You can add it again any time.",

  // Own products
  ownSub: 'Products only you sell, like sprouts or pickles. Add once and keep the price until you change it.',
  ownEmpty: 'No products of your own yet',
  ownEmptyBody: 'Sell something that is not on our list? Add it here. Our team checks it within a day.',
  addProduct: 'Add a product',
  price: (p: string) => p,
  pausedSwitch: 'On sale',
  pausedA11y: (name: string) => `${name} on sale`,
  edit: 'Edit',
  hiddenBy: (reason: string) => `Hidden by the Pheri team: ${reason}`,
  rejectedBecause: (reason: string) => `Not approved: ${reason}`,
  pendingNote: 'Our team checks it within a day. Buyers see it after that.',
  fixAndResend: 'Edit and send again',
  removeOwnTitle: (name: string) => `Remove ${name}?`,
  removeOwnBody: 'Buyers will stop seeing it. Past orders keep it.',
  removed: (name: string) => `${name} removed`,
  saved: 'Saved',
  addedProduct: (name: string) => `${name} added to Custom products. Our team checks it within a day.`,
  count: items,

  // Product form
  addTitle: 'Add a product',
  editTitle: 'Edit product',
  formSub: 'Our team checks new products within a day. Then buyers can see it.',
  priceLabel: 'Your price',
  reviewAgain: "Changing the name, photo or description sends it to our team again. Buyers won't see it until it's approved.",
  saveNew: 'Send for approval',
  saveEdit: 'Save changes',

  // Not taking orders today
  takingOrders: 'Taking orders',
  takingOrdersOn: 'Buyers can order for your visits today and later.',
  pausedOn: 'Not taking orders today',
  pausedOnBody: "No new orders for today's visits. Buyers can still order for tomorrow. Turns back on at midnight.",
  pauseConfirmTitle: 'Stop taking orders today?',
  pauseConfirmBody: "Buyers can't order for today's visits until midnight. They can still order for your later visits. Orders you already have stay.",
  pauseConfirm: 'Stop orders',
  pausedBanner: "You're not taking orders for today's visits",
  resume: 'Take orders',

  // Past orders
  segPast: 'Past',
  pastSub: 'Last 30 days',
  pastEmpty: 'No past orders yet',
  pastEmptyBody: 'Orders you finish show here for 30 days.',
  pastDay: (delivered: number, total: number) => `${delivered} delivered · ₹${total}`,
  pastStatus: {
    delivered: 'Delivered',
    not_delivered: 'Not delivered',
    rejected: 'Rejected',
    cancelled: 'Cancelled',
    expired: 'Expired',
    confirmed: 'Not marked',
    placed: 'Not answered',
    price_changed: 'Waiting for buyer',
  } as Record<string, string>,
  pastLine: (n: string, buyer: string, total: number) => `#${n} · ${buyer} · ₹${total}`,
} as const;

export const vendorItemErrors = {
  item_name_taken: 'You already have a product with this name.',
  too_many_products: 'You can have up to 50 products.',
  invalid_category: 'Pick a category.',
  invalid_image: 'Take the photo again.',
  description_too_long: 'Keep the description under 200 characters.',
  item_not_found: 'This item has changed. Pull down to refresh.',
  invalid_item: 'One of these items is no longer on our list. Pull down to refresh.',
  invalid_unit: 'Pick how you sell it.',
  orders_paused: "This vendor isn't taking orders for today's visit. Pick a later visit.",
} as const;
