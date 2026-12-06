import * as WebBrowser from 'expo-web-browser';
import { CHECKOUT_RETURN, PUBLIC_BASE_URL, parseCheckoutReturn, type CheckoutResult } from '@sabzi/shared';

export type PayBrowser = { openAuthSessionAsync: (url: string, redirect: string) => Promise<{ type: string; url?: string }> };

/**
 * Razorpay Checkout runs on our hosted /pay page (spec §7). The page sends the browser back to
 * pheri://membership/return with the result; a closed browser is "cancelled".
 */
export async function payInBrowser(orderId: string, base: string = PUBLIC_BASE_URL, browser: PayBrowser = WebBrowser): Promise<CheckoutResult> {
  const res = await browser.openAuthSessionAsync(`${base}/pay?order=${encodeURIComponent(orderId)}`, CHECKOUT_RETURN);
  if (res.type !== 'success' || !res.url) return { status: 'cancelled' };
  return parseCheckoutReturn(res.url);
}
