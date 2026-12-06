/** Vendor web portal copy (short Indian English, same words as the vendor app where the feature is the same). */
export const ERRORS: Record<string, string> = {
  membership_required: 'Your membership has ended. Renew it on the Membership page to publish your menu.',
  wrong_role: "This isn't available for your account.",
  vendor_suspended: 'Your account is paused. Our team will call you.',
  vendor_not_verified: 'Buyers will see you after our team verifies you.',
  role_locked: 'This account already has a role. Use the account you signed up with.',
  invalid_phone_db: 'Enter a 10-digit mobile number',
  order_closed: 'This order changed meanwhile. It was left as it is.',
  order_not_found: 'This order changed. Refresh the list.',
  note_required: 'Tell the buyer why.',
  reply_required: 'The buyer asked something. Write a reply first.',
  note_too_long: 'Keep the note under 140 characters.',
  reason_required: 'Pick why it wasn’t delivered.',
  delivery_window_closed: 'It’s too late to change this order now.',
  invalid_price: 'Enter a price between ₹1 and ₹999.',
  menu_empty: 'Pick at least one item for today.',
  deal_limit: 'You can send one deal a day. Next tomorrow.',
  deal_price_invalid: 'The deal price must be lower than today’s price.',
  item_name_taken: 'You already have a product with this name.',
  too_many_products: 'You can have up to 50 products.',
  item_not_found: 'This item changed. Refresh the page.',
  invalid_item: 'One of these items is no longer on our list. Refresh the page.',
  invalid_category: 'Pick a category.',
  not_authenticated: 'Please sign in again.',
  email_taken: 'This email is already used by another account.',
  otp_invalid: "That code doesn't match. Check your email and try again.",
  invalid_name: 'Enter a product name (2 to 40 letters).',
  file_type: 'Use a JPG, PNG or WebP photo (PDF also works for the PMC document).',
  file_too_large_1mb: 'This photo is too big. Use one under 1 MB.',
  file_too_large_2mb: 'This photo is too big. Use one under 2 MB.',
  file_too_large_5mb: 'This file is too big. Use one under 5 MB.',
};
export const friendly = (e: unknown) => {
  const m = e instanceof Error ? e.message : String(e ?? '');
  return ERRORS[m] ?? (/fetch|network/i.test(m) ? 'No internet. Check your connection and try again.' : 'Something went wrong on our side. Please try again.');
};
