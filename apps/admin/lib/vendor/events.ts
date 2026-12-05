import type { EventProps, WebAnalyticsEvent } from '@sabzi/shared/analytics';

/**
 * Which analytics event a successful vendor-portal RPC means, with the same names and properties the
 * vendor app sends (docs/ANALYTICS.md), so a vendor's actions count the same on the web and in the app.
 * Only ids, counts, enums and flags; never names, notes, reply text or phone numbers.
 */
export function rpcEvent(name: string, args: Record<string, unknown>, data: unknown): [WebAnalyticsEvent, EventProps] | null {
  const len = (v: unknown) => (Array.isArray(v) ? v.length : 0);
  const str = (v: unknown) => (typeof v === 'string' ? v : null);
  const field = (k: string) => (data && typeof data === 'object' && k in data ? (data as Record<string, unknown>)[k] : null);
  const num = (v: unknown) => (typeof v === 'number' ? v : null);
  switch (name) {
    case 'publish_menu':
      return ['menu_published', { items: len(args.p_items), queued: false, followers: num(field('followers')) }];
    case 'set_sold_out':
      return ['item_sold_out_toggled', { item_id: str(args.p_item_id), sold_out: !!args.p_sold_out }];
    case 'send_deal':
      return ['deal_sent', { items: len(args.p_items), queued: false, followers: num(field('followers')) }];
    case 'answer_order':
      return ['order_answered', { order_id: str(args.p_order_id), action: str(args.p_action), repriced_lines: len(args.p_prices), has_note: !!str(args.p_note)?.trim() }];
    case 'mark_order_delivery':
      return ['order_delivery_marked', { outcome: str(args.p_outcome), orders: len(args.p_order_ids), changed: Number(data) || 0, reason: str(args.p_reason), final_amount_changed: args.p_final_amount != null }];
    case 'set_orders_paused':
      return ['orders_paused_toggled', { paused: !!args.p_paused }];
    case 'skip_stop':
      return ['stop_skipped', { stop_id: str(args.p_stop_id) }];
    case 'unskip_stop':
      return ['stop_unskipped', { stop_id: str(args.p_stop_id) }];
    case 'set_usual_items':
      return ['usual_items_saved', { count: len(args.p_item_ids) }];
    case 'add_my_product':
      return ['own_product_submitted', { item_id: str(data), category_id: str(args.p_category_id), unit: str(args.p_unit), price: num(args.p_price), has_photo: !!args.p_image_path, has_description: !!str(args.p_description) }];
    case 'update_my_product':
      return ['own_product_updated', { item_id: str(args.p_item_id), has_photo: !!args.p_image_path }];
    case 'remove_my_item':
      return ['my_item_removed', { item_id: str(args.p_item_id), result: str(data) }];
    case 'reply_review':
      return ['review_replied', { review_id: str(args.p_review_id) }];
    case 'flag_review':
      return ['review_flagged', { review_id: str(args.p_review_id), reason_length: str(args.p_reason)?.trim().length ?? 0 }];
    case 'set_notify_pref':
      return ['notification_pref_changed', { pref: str(args.p_key), on: !!args.p_value }];
    case 'set_my_phone':
      return ['mobile_number_updated', {}];
    case 'set_role':
      return ['signup_completed', { role: str(args.p_role) }];
    case 'complete_profile_with_phone':
      return ['profile_completed', { role: 'vendor', gave_mobile: true }];
    case 'delete_my_account':
      return ['account_deleted', {}];
    default:
      return null;
  }
}
