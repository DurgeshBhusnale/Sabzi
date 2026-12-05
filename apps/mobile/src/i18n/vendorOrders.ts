/**
 * Buyer shop revamp strings. Lane 3 (vendor + admin): vendor Orders tab, menu categories, custom item fields.
 * Kept in their own file so the parallel lanes don't edit the same lines of en.ts; reach them as `en.vendorOrders`.
 */
const orders = (n: number) => `${n} ${n === 1 ? 'order' : 'orders'}`;

export const vendorOrdersText = {
  // tab + screen
  tab: 'Orders',
  title: 'Orders',
  segNew: 'New',
  segConfirmed: 'Confirmed',
  segCount: (label: string, n: number) => (n ? `${label} (${n})` : label),
  loadError: "Couldn't load your orders.",
  offlineTitle: "You're offline",
  offlineBody: 'Connect to the internet to see new orders.',

  // New
  newSub: 'Accept, reject or change the price. Buyers are told straight away.',
  replyBy: (when: string) => `Reply before ${when}, or these orders expire`,
  noNew: 'No new orders',
  noNewBody: 'Orders from buyers show here. Share your QR code so more buyers find you.',
  shareQr: 'Share my QR code',
  pickup: 'Pick up at gate',
  door: (flat: string, label?: string | null) => `Door: ${flat}${label ? ` (${label})` : ''}`,
  doorNoFlat: 'Deliver to door',
  line: (qty: string, name: string) => `${qty} × ${name}`,
  lineTotal: (amount: number) => `₹${amount}`,
  buyerNote: (note: string) => `“${note}”`,
  total: (amount: number) => `Total ₹${amount}`,
  waitingBuyer: (buyer: string) => `Waiting for ${buyer} to accept the new price`,
  yourNote: (note: string) => `Your note: “${note}”`,
  accept: 'Accept',
  reject: 'Reject',
  changePrice: 'Change price',

  // Accept sheet
  acceptTitle: (buyer: string) => `Accept ${buyer}'s order?`,
  acceptNoteLabel: 'Note for the buyer (optional)',
  // Buyer's note: shown in every answer sheet; a note needs a reply
  buyerNoteTitle: 'The buyer wrote',
  replyLabel: 'Reply to the buyer',
  replyPh: 'Answer the buyer’s note',
  replyNeeded: 'The buyer asked something. Write a reply first.',
  acceptNotePh: 'e.g. Coriander bunches are small today',
  acceptConfirm: (total: number) => `Accept order · ₹${total}`,
  accepted: (buyer: string) => `Order accepted. ${buyer} has been told.`,

  // Reject sheet
  rejectTitle: 'Why are you rejecting it?',
  rejectSub: 'The buyer sees this note.',
  rejectChips: ['Not coming that day', 'Out of stock', 'Too far'],
  rejectNoteLabel: 'Note for the buyer',
  rejectNotePh: 'Tell the buyer why',
  rejectNeedNote: 'Tell the buyer why, or tap a reason.',
  rejectConfirm: 'Reject order',
  rejected: 'Order rejected. The buyer has been told.',

  // Change price sheet
  repriceTitle: 'Change price',
  repriceSub: 'Tap a price to change it. You cannot remove items: reject with a note instead.',
  repriceLine: (name: string, qty: string) => `${name} · ${qty}`,
  repriceWas: (price: string) => `Listed at ${price}`,
  repriceRaise: (buyer: string) => `You raised a price, so ${buyer} must accept the new price before the order is confirmed.`,
  repriceLower: 'Lower prices confirm the order straight away.',
  repriceNoChange: 'Change at least one price.',
  repriceSendRaise: (total: number) => `Ask buyer · ₹${total}`,
  repriceSendLower: (total: number) => `Accept at ₹${total}`,
  repriceDone: (price: string) => `Use ${price}`,
  repriceNoteLabel: 'Note for the buyer (optional)',
  repriceNotePh: 'e.g. Tomatoes cost more at the market today',
  priceA11y: (name: string, price: string) => `${name}, ${price}. Tap to change`,
  repricedRaise: (buyer: string) => `New price sent. Waiting for ${buyer} to accept.`,
  repricedLower: 'Order accepted at the new price.',

  // Confirmed
  confirmedSub: 'Orders to hand over for each visit, with what to carry. Marked orders move to Past.',
  noConfirmed: 'No confirmed orders yet',
  noConfirmedBody: 'Orders you accept show here with a list of what to carry.',
  filterAll: 'All visits',
  carryTitle: 'What to carry',
  carryOrders: orders,
  ordersTitle: 'Orders to hand over',
  markAll: (n: number) => `Mark all ${n} delivered`,
  delivered: 'Delivered',
  notDelivered: 'Not delivered',
  whyNot: 'Why not delivered?',
  reasons: {
    buyer_not_there: "Buyer wasn't there",
    vendor_unavailable: "I couldn't get it",
    other: 'Other reason',
  },
  deliveredAt: (time: string) => `Delivered · ${time}`,
  notDeliveredBecause: (why: string) => `Not delivered · ${why}`,
  change: 'Change',
  undo: 'Undo',
  markedDelivered: (n: number) => `${orders(n)} marked delivered`,
  markedNot: 'Marked not delivered',
  markFrom: (time: string) => `You can mark these from ${time}.`,
  // Past: undo a mark for 24 hours
  notYetDelivered: 'Not yet delivered',
  undoNotDelivered: 'Undo “Not delivered”',
  undoUntil: (time: string) => `Marked by mistake? You can undo until ${time}.`,
  undone: 'Moved back to Confirmed. Mark it again when you hand it over.',
  toMark: (n: number) => `${n} to mark`,
  finalAdd: 'Add final amount',
  finalLabel: 'Final amount after weighing (optional)',
  finalHelp: 'Leave it empty to keep the order total.',
  finalSave: 'Save amount',
  finalShown: (amount: number) => `Final amount ₹${amount}`,
  finalInvalid: 'Enter an amount in rupees.',

  // Hand-over sheet (At the stop)
  handOverTitle: 'Hand over these orders?',
  handOverSub: 'Mark each one before you go. You can also do it later from Orders.',
  handOverDone: 'Done',
  handOverOpen: (n: number) => (n ? `Hand over orders (${n})` : 'Orders for this stop'),

  // Today
  todayNew: (n: number) => `${n} new ${n === 1 ? 'order' : 'orders'} to answer`,
  todayNewBody: 'Reply before the visit, or they expire.',
  todayNewCta: 'See orders',
  todayUnmarked: (n: number) => `${orders(n)} not marked yet`,
  todayUnmarkedBody: 'Tell buyers whether you handed them over.',
  todayUnmarkedCta: 'Mark now',
  quickOrders: 'Orders',

  // Skip a stop / mark today done
  skipWarn: (n: number) => `${orders(n)} for this visit will be rejected.`,
  skipWarnRemaining: (n: number) => `${orders(n)} for your remaining stops will be rejected.`,

  // Menu editor
  otherCategory: 'Other',

  // Custom item
  customTitle: 'Add your own item',
  customSub: 'Our team checks new items within a day. Then buyers can see it.',
  nameLabel: 'Item name',
  categoryLabel: 'Category',
  unitLabel: 'Sold by',
  descriptionLabel: 'Description (optional)',
  descriptionPh: 'e.g. Fresh from Manchar farms',
  photoLabel: 'Photo (optional)',
  addPhoto: 'Take a photo',
  fromGallery: 'From gallery',
  photoTooBig: 'That photo is too big. Try another one.',
  photoOpenFailed: "Couldn't open that photo. Try another one.",
  retakePhoto: 'Retake photo',
  photoUploading: 'Uploading photo…',
  photoFailed: "Photo didn't upload. Try again or add the item without it.",
  cameraDenied: 'Allow the camera in settings to add a photo.',
  categoriesError: "Couldn't load categories. Go back and try again.",
  save: 'Add item',
} as const;
