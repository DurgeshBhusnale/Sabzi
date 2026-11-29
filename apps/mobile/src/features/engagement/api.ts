import type { PriceUnit, ReviewInput } from '@sabzi/shared';
import { getSupabase, type Client } from '../../lib/supabase';
import { raise } from '../../lib/errors';
import { newClientId } from '../../lib/ids';
import type { PublicReview } from '../buyer/api';
import type { HomeVendor } from '../buyer/types';

export async function allReviews(vendorId: string, c: Client = getSupabase()): Promise<PublicReview[]> {
  const { data, error } = await c.from('v_review_public').select('*').eq('vendor_id', vendorId).order('created_at', { ascending: false });
  if (error) raise(error);
  return (data ?? []) as unknown as PublicReview[];
}

export type Eligibility =
  | { state: 'eligible' }
  | { state: 'not_following' }
  | { state: 'too_soon'; unlocks_at: string; days_left: number }
  | { state: 'locked'; review_id: string; unlocks_at: string }
  | { state: 'can_edit'; review_id: string; unlocks_at: string };

export async function reviewEligibility(vendorId: string, c: Client = getSupabase()): Promise<Eligibility> {
  const { data, error } = await c.rpc('review_eligibility', { p_vendor_id: vendorId });
  if (error) raise(error);
  return data as unknown as Eligibility;
}

export async function myReviewFor(vendorId: string, c: Client = getSupabase()) {
  const { data } = await c.from('reviews').select('id, stars, tags, text, status, hidden_reason, updated_at').eq('vendor_id', vendorId).maybeSingle();
  return data;
}

export async function submitReview(input: ReviewInput, c: Client = getSupabase()) {
  const { error } = await c.rpc('submit_review', { p_vendor_id: input.vendor_id, p_stars: input.stars, p_tags: input.tags, p_text: input.text ?? undefined });
  if (error) raise(error);
}

export type DealRow = { vendor_id: string; vendor_name: string; photo_path: string | null; sent_at: string; society_id: string; today: { status: HomeVendor['status']; gate_name: string; status_at: string | null; window_start: string; window_end: string } | null; items: { item_id: string; name: string; price: number; unit: PriceUnit; deal_price: number; sold_out: boolean }[] };
export async function myDealsToday(c: Client = getSupabase()): Promise<DealRow[]> {
  const { data, error } = await c.rpc('my_deals_today');
  if (error) raise(error);
  return (data ?? []) as unknown as DealRow[];
}

export async function reportVendor(vendorId: string, reason: string, text: string | null, photoPath: string | null, c: Client = getSupabase()) {
  const { error } = await c.rpc('report_vendor', { p_vendor_id: vendorId, p_reason: reason as never, p_text: text ?? undefined, p_photo_path: photoPath ?? undefined });
  if (error) raise(error);
}

export async function sendDeal(items: { item_id: string; deal_price: number }[], clientId = newClientId(), c: Client = getSupabase()) {
  const { data, error } = await c.rpc('send_deal', { p_items: items, p_client_id: clientId });
  if (error) raise(error);
  return data as unknown as { deal_id: string; followers: number };
}

export async function myDealToday(c: Client = getSupabase()): Promise<{ sent_at: string; followers: number } | null> {
  const { data } = await c.rpc('my_deal_today');
  return (data as { sent_at: string; followers: number } | null) ?? null;
}
