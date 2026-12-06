
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "action_log": {
                  Row: {
                    "action": string,"client_id": string,"created_at": string,"result": NonNullable<Json>,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"client_id": string,"created_at"?: string,"result"?: NonNullable<Json>,"user_id": string
                  }
                  Update: {
                    "action"?: string,"client_id"?: string,"created_at"?: string,"result"?: NonNullable<Json>,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "action_log_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"admin_actions": {
                  Row: {
                    "action": string,"actor_id": string | null,"created_at": string,"detail": NonNullable<Json>,"id": string,"subject_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"created_at"?: string,"detail"?: NonNullable<Json>,"id"?: string,"subject_id": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"created_at"?: string,"detail"?: NonNullable<Json>,"id"?: string,"subject_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "admin_actions_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "admin_actions_subject_id_fkey"
      columns: ["subject_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"admin_notes": {
                  Row: {
                    "author_id": string | null,"created_at": string,"id": string,"subject_id": string,"text": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string | null,"created_at"?: string,"id"?: string,"subject_id": string,"text": string
                  }
                  Update: {
                    "author_id"?: string | null,"created_at"?: string,"id"?: string,"subject_id"?: string,"text"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "admin_notes_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "admin_notes_subject_id_fkey"
      columns: ["subject_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"app_opens": {
                  Row: {
                    "date": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "date": string,"user_id": string
                  }
                  Update: {
                    "date"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "app_opens_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"app_settings": {
                  Row: {
                    "is_public": boolean,"key": string,"updated_at": string,"value": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "is_public"?: boolean,"key": string,"updated_at"?: string,"value": NonNullable<Json>
                  }
                  Update: {
                    "is_public"?: boolean,"key"?: string,"updated_at"?: string,"value"?: NonNullable<Json>
                  }
                  Relationships: [
                    
                  ]
                },"buyer_societies": {
                  Row: {
                    "buyer_id": string,"created_at": string,"flat_no": string | null,"is_primary": boolean,"label": string | null,"society_id": string,"tower": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "buyer_id": string,"created_at"?: string,"flat_no"?: string | null,"is_primary"?: boolean,"label"?: string | null,"society_id": string,"tower"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "buyer_id"?: string,"created_at"?: string,"flat_no"?: string | null,"is_primary"?: boolean,"label"?: string | null,"society_id"?: string,"tower"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "buyer_societies_buyer_id_fkey"
      columns: ["buyer_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "buyer_societies_society_id_fkey"
      columns: ["society_id"]
isOneToOne: false
      referencedRelation: "societies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "buyer_societies_society_id_fkey"
      columns: ["society_id"]
isOneToOne: false
      referencedRelation: "v_metric_society_adoption"
      referencedColumns: ["society_id"]
    }
                  ]
                },"daily_menus": {
                  Row: {
                    "created_at": string,"date": string,"id": string,"published_at": string | null,"stock_photo_at": string | null,"stock_photo_path": string | null,"updated_at": string,"vendor_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"date": string,"id"?: string,"published_at"?: string | null,"stock_photo_at"?: string | null,"stock_photo_path"?: string | null,"updated_at"?: string,"vendor_id": string
                  }
                  Update: {
                    "created_at"?: string,"date"?: string,"id"?: string,"published_at"?: string | null,"stock_photo_at"?: string | null,"stock_photo_path"?: string | null,"updated_at"?: string,"vendor_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "daily_menus_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "v_vendor_public"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "daily_menus_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "vendors"
      referencedColumns: ["user_id"]
    }
                  ]
                },"deals": {
                  Row: {
                    "client_id": string | null,"created_at": string,"date": string,"id": string,"vendor_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id"?: string | null,"created_at"?: string,"date": string,"id"?: string,"vendor_id": string
                  }
                  Update: {
                    "client_id"?: string | null,"created_at"?: string,"date"?: string,"id"?: string,"vendor_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "deals_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "v_vendor_public"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "deals_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "vendors"
      referencedColumns: ["user_id"]
    }
                  ]
                },"follows": {
                  Row: {
                    "buyer_id": string,"created_at": string,"notify_arrival": boolean,"notify_deals": boolean,"notify_requests": boolean,"society_id": string,"vendor_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "buyer_id": string,"created_at"?: string,"notify_arrival"?: boolean,"notify_deals"?: boolean,"notify_requests"?: boolean,"society_id": string,"vendor_id": string
                  }
                  Update: {
                    "buyer_id"?: string,"created_at"?: string,"notify_arrival"?: boolean,"notify_deals"?: boolean,"notify_requests"?: boolean,"society_id"?: string,"vendor_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "follows_buyer_id_fkey"
      columns: ["buyer_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "follows_society_id_fkey"
      columns: ["society_id"]
isOneToOne: false
      referencedRelation: "societies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "follows_society_id_fkey"
      columns: ["society_id"]
isOneToOne: false
      referencedRelation: "v_metric_society_adoption"
      referencedColumns: ["society_id"]
    },{
      foreignKeyName: "follows_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "v_vendor_public"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "follows_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "vendors"
      referencedColumns: ["user_id"]
    }
                  ]
                },"gates": {
                  Row: {
                    "created_at": string,"id": string,"lat": number,"lng": number,"name": string,"society_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"lat": number,"lng": number,"name": string,"society_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"lat"?: number,"lng"?: number,"name"?: string,"society_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "gates_society_id_fkey"
      columns: ["society_id"]
isOneToOne: false
      referencedRelation: "societies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "gates_society_id_fkey"
      columns: ["society_id"]
isOneToOne: false
      referencedRelation: "v_metric_society_adoption"
      referencedColumns: ["society_id"]
    }
                  ]
                },"item_categories": {
                  Row: {
                    "active": boolean,"created_at": string,"id": string,"image_path": string | null,"name": string,"slug": string,"sort": number
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"id"?: string,"image_path"?: string | null,"name": string,"slug": string,"sort"?: number
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"id"?: string,"image_path"?: string | null,"name"?: string,"slug"?: string,"sort"?: number
                  }
                  Relationships: [
                    
                  ]
                },"items": {
                  Row: {
                    "approved": boolean,"archived_at": string | null,"category_id": string,"created_at": string,"created_by": string | null,"default_unit": Database["public"]['Enums']["price_unit"],"description": string | null,"id": string,"image_path": string | null,"is_custom": boolean,"name": string,"review_reason": string | null,"review_status": Database["public"]['Enums']["item_review_status"],"reviewed_at": string | null,"reviewed_by": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approved"?: boolean,"archived_at"?: string | null,"category_id"?: string,"created_at"?: string,"created_by"?: string | null,"default_unit"?: Database["public"]['Enums']["price_unit"],"description"?: string | null,"id"?: string,"image_path"?: string | null,"is_custom"?: boolean,"name": string,"review_reason"?: string | null,"review_status"?: Database["public"]['Enums']["item_review_status"],"reviewed_at"?: string | null,"reviewed_by"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "approved"?: boolean,"archived_at"?: string | null,"category_id"?: string,"created_at"?: string,"created_by"?: string | null,"default_unit"?: Database["public"]['Enums']["price_unit"],"description"?: string | null,"id"?: string,"image_path"?: string | null,"is_custom"?: boolean,"name"?: string,"review_reason"?: string | null,"review_status"?: Database["public"]['Enums']["item_review_status"],"reviewed_at"?: string | null,"reviewed_by"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "items_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "item_categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "items_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "items_reviewed_by_fkey"
      columns: ["reviewed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"membership_plans": {
                  Row: {
                    "active": boolean,"created_at": string,"duration_days": number,"id": string,"name": string,"perks": (string)[],"price_paise": number,"razorpay_plan_id": string | null,"role": Database["public"]['Enums']["member_role"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"duration_days": number,"id"?: string,"name": string,"perks"?: (string)[],"price_paise": number,"razorpay_plan_id"?: string | null,"role": Database["public"]['Enums']["member_role"],"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"duration_days"?: number,"id"?: string,"name"?: string,"perks"?: (string)[],"price_paise"?: number,"razorpay_plan_id"?: string | null,"role"?: Database["public"]['Enums']["member_role"],"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"membership_reminders": {
                  Row: {
                    "kind": string,"membership_id": string,"sent_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "kind": string,"membership_id": string,"sent_at"?: string
                  }
                  Update: {
                    "kind"?: string,"membership_id"?: string,"sent_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "membership_reminders_membership_id_fkey"
      columns: ["membership_id"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["id"]
    }
                  ]
                },"memberships": {
                  Row: {
                    "cancel_reason": string | null,"cancelled_at": string | null,"created_at": string,"ends_at": string,"granted_by": string | null,"id": string,"note": string | null,"payment_id": string | null,"plan_id": string | null,"role": Database["public"]['Enums']["member_role"],"source": Database["public"]['Enums']["membership_source"],"starts_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cancel_reason"?: string | null,"cancelled_at"?: string | null,"created_at"?: string,"ends_at": string,"granted_by"?: string | null,"id"?: string,"note"?: string | null,"payment_id"?: string | null,"plan_id"?: string | null,"role": Database["public"]['Enums']["member_role"],"source": Database["public"]['Enums']["membership_source"],"starts_at": string,"user_id": string
                  }
                  Update: {
                    "cancel_reason"?: string | null,"cancelled_at"?: string | null,"created_at"?: string,"ends_at"?: string,"granted_by"?: string | null,"id"?: string,"note"?: string | null,"payment_id"?: string | null,"plan_id"?: string | null,"role"?: Database["public"]['Enums']["member_role"],"source"?: Database["public"]['Enums']["membership_source"],"starts_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "memberships_granted_by_fkey"
      columns: ["granted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "memberships_payment_fk"
      columns: ["payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "memberships_plan_id_fkey"
      columns: ["plan_id"]
isOneToOne: false
      referencedRelation: "membership_plans"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "memberships_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"menu_items": {
                  Row: {
                    "deal_at": string | null,"deal_price": number | null,"is_sold_out": boolean,"item_id": string,"menu_id": string,"price": number,"sort": number,"unit": Database["public"]['Enums']["price_unit"]
                  }
                  ComputedFields: never
                  Insert: {
                    "deal_at"?: string | null,"deal_price"?: number | null,"is_sold_out"?: boolean,"item_id": string,"menu_id": string,"price": number,"sort"?: number,"unit": Database["public"]['Enums']["price_unit"]
                  }
                  Update: {
                    "deal_at"?: string | null,"deal_price"?: number | null,"is_sold_out"?: boolean,"item_id"?: string,"menu_id"?: string,"price"?: number,"sort"?: number,"unit"?: Database["public"]['Enums']["price_unit"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "menu_items_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "menu_items_menu_id_fkey"
      columns: ["menu_id"]
isOneToOne: false
      referencedRelation: "daily_menus"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "created_at": string,"id": string,"opened_at": string | null,"payload": NonNullable<Json>,"sent_at": string,"type": Database["public"]['Enums']["notif_type"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"opened_at"?: string | null,"payload"?: NonNullable<Json>,"sent_at"?: string,"type": Database["public"]['Enums']["notif_type"],"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"opened_at"?: string | null,"payload"?: NonNullable<Json>,"sent_at"?: string,"type"?: Database["public"]['Enums']["notif_type"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"order_items": {
                  Row: {
                    "image_path": string | null,"item_id": string,"line_total": number,"name": string,"order_id": string,"qty": number,"sort": number,"unit": Database["public"]['Enums']["price_unit"],"unit_price": number,"vendor_price": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "image_path"?: string | null,"item_id": string,"line_total": number,"name": string,"order_id": string,"qty": number,"sort"?: number,"unit": Database["public"]['Enums']["price_unit"],"unit_price": number,"vendor_price"?: number | null
                  }
                  Update: {
                    "image_path"?: string | null,"item_id"?: string,"line_total"?: number,"name"?: string,"order_id"?: string,"qty"?: number,"sort"?: number,"unit"?: Database["public"]['Enums']["price_unit"],"unit_price"?: number,"vendor_price"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_items_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_items_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    }
                  ]
                },"orders": {
                  Row: {
                    "address_flat": string | null,"address_label": string | null,"address_tower": string | null,"answered_at": string | null,"buyer_disputed_at": string | null,"buyer_id": string,"buyer_note": string | null,"client_id": string | null,"closed_at": string | null,"confirmed_at": string | null,"created_at": string,"cutoff_at": string,"delivered_at": string | null,"final_amount": number | null,"fulfilment": Database["public"]['Enums']["order_fulfilment"],"gate_name": string | null,"id": string,"last_actor": string,"mark_until": string | null,"missed_reason": Database["public"]['Enums']["request_miss_reason"] | null,"number": string,"slot_date": string,"slot_end": string,"slot_start": string,"society_id": string,"status": Database["public"]['Enums']["order_status"],"stop_id": string | null,"total": number,"updated_at": string,"vendor_id": string,"vendor_note": string | null,"order_summary_json": Json | null
                  }
                  ComputedFields: "order_summary_json"
                  Insert: {
                    "address_flat"?: string | null,"address_label"?: string | null,"address_tower"?: string | null,"answered_at"?: string | null,"buyer_disputed_at"?: string | null,"buyer_id": string,"buyer_note"?: string | null,"client_id"?: string | null,"closed_at"?: string | null,"confirmed_at"?: string | null,"created_at"?: string,"cutoff_at": string,"delivered_at"?: string | null,"final_amount"?: number | null,"fulfilment": Database["public"]['Enums']["order_fulfilment"],"gate_name"?: string | null,"id"?: string,"last_actor"?: string,"mark_until"?: string | null,"missed_reason"?: Database["public"]['Enums']["request_miss_reason"] | null,"number": string,"slot_date": string,"slot_end": string,"slot_start": string,"society_id": string,"status"?: Database["public"]['Enums']["order_status"],"stop_id"?: string | null,"total": number,"updated_at"?: string,"vendor_id": string,"vendor_note"?: string | null
                  }
                  Update: {
                    "address_flat"?: string | null,"address_label"?: string | null,"address_tower"?: string | null,"answered_at"?: string | null,"buyer_disputed_at"?: string | null,"buyer_id"?: string,"buyer_note"?: string | null,"client_id"?: string | null,"closed_at"?: string | null,"confirmed_at"?: string | null,"created_at"?: string,"cutoff_at"?: string,"delivered_at"?: string | null,"final_amount"?: number | null,"fulfilment"?: Database["public"]['Enums']["order_fulfilment"],"gate_name"?: string | null,"id"?: string,"last_actor"?: string,"mark_until"?: string | null,"missed_reason"?: Database["public"]['Enums']["request_miss_reason"] | null,"number"?: string,"slot_date"?: string,"slot_end"?: string,"slot_start"?: string,"society_id"?: string,"status"?: Database["public"]['Enums']["order_status"],"stop_id"?: string | null,"total"?: number,"updated_at"?: string,"vendor_id"?: string,"vendor_note"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "orders_buyer_id_fkey"
      columns: ["buyer_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "orders_society_id_fkey"
      columns: ["society_id"]
isOneToOne: false
      referencedRelation: "societies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_society_id_fkey"
      columns: ["society_id"]
isOneToOne: false
      referencedRelation: "v_metric_society_adoption"
      referencedColumns: ["society_id"]
    },{
      foreignKeyName: "orders_stop_id_fkey"
      columns: ["stop_id"]
isOneToOne: false
      referencedRelation: "stops"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "v_vendor_public"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "vendors"
      referencedColumns: ["user_id"]
    }
                  ]
                },"otp_attempts": {
                  Row: {
                    "blocked_until": string | null,"failures": number,"first_failure_at": string | null,"phone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "blocked_until"?: string | null,"failures"?: number,"first_failure_at"?: string | null,"phone": string,"updated_at"?: string
                  }
                  Update: {
                    "blocked_until"?: string | null,"failures"?: number,"first_failure_at"?: string | null,"phone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"payment_events": {
                  Row: {
                    "event_id": string,"payload": NonNullable<Json>,"received_at": string,"type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "event_id": string,"payload"?: NonNullable<Json>,"received_at"?: string,"type": string
                  }
                  Update: {
                    "event_id"?: string,"payload"?: NonNullable<Json>,"received_at"?: string,"type"?: string
                  }
                  Relationships: [
                    
                  ]
                },"payments": {
                  Row: {
                    "amount_paise": number,"created_at": string,"currency": string,"duration_days": number,"failure_reason": string | null,"id": string,"paid_at": string | null,"plan_id": string | null,"razorpay_order_id": string | null,"razorpay_payment_id": string | null,"refunded_paise": number,"role": Database["public"]['Enums']["member_role"],"status": Database["public"]['Enums']["payment_status"],"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paise": number,"created_at"?: string,"currency"?: string,"duration_days": number,"failure_reason"?: string | null,"id"?: string,"paid_at"?: string | null,"plan_id"?: string | null,"razorpay_order_id"?: string | null,"razorpay_payment_id"?: string | null,"refunded_paise"?: number,"role": Database["public"]['Enums']["member_role"],"status"?: Database["public"]['Enums']["payment_status"],"user_id"?: string | null
                  }
                  Update: {
                    "amount_paise"?: number,"created_at"?: string,"currency"?: string,"duration_days"?: number,"failure_reason"?: string | null,"id"?: string,"paid_at"?: string | null,"plan_id"?: string | null,"razorpay_order_id"?: string | null,"razorpay_payment_id"?: string | null,"refunded_paise"?: number,"role"?: Database["public"]['Enums']["member_role"],"status"?: Database["public"]['Enums']["payment_status"],"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "payments_plan_id_fkey"
      columns: ["plan_id"]
isOneToOne: false
      referencedRelation: "membership_plans"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"profile_phones": {
                  Row: {
                    "phone": string,"updated_at": string,"user_id": string,"verified": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "phone": string,"updated_at"?: string,"user_id": string,"verified"?: boolean
                  }
                  Update: {
                    "phone"?: string,"updated_at"?: string,"user_id"?: string,"verified"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "profile_phones_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "admin_active": boolean,"admin_level": Database["public"]['Enums']["admin_level"] | null,"created_at": string,"deleted_at": string | null,"email": string | null,"email_verified": boolean,"name": string | null,"notify_prefs": NonNullable<Json>,"push_token": string | null,"role": Database["public"]['Enums']["user_role"] | null,"terms_accepted_at": string | null,"terms_version": number | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "admin_active"?: boolean,"admin_level"?: Database["public"]['Enums']["admin_level"] | null,"created_at"?: string,"deleted_at"?: string | null,"email"?: string | null,"email_verified"?: boolean,"name"?: string | null,"notify_prefs"?: NonNullable<Json>,"push_token"?: string | null,"role"?: Database["public"]['Enums']["user_role"] | null,"terms_accepted_at"?: string | null,"terms_version"?: number | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "admin_active"?: boolean,"admin_level"?: Database["public"]['Enums']["admin_level"] | null,"created_at"?: string,"deleted_at"?: string | null,"email"?: string | null,"email_verified"?: boolean,"name"?: string | null,"notify_prefs"?: NonNullable<Json>,"push_token"?: string | null,"role"?: Database["public"]['Enums']["user_role"] | null,"terms_accepted_at"?: string | null,"terms_version"?: number | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"qr_scans": {
                  Row: {
                    "created_at": string,"id": number,"society_id": string | null,"source": string,"vendor_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: never,"society_id"?: string | null,"source": string,"vendor_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: never,"society_id"?: string | null,"source"?: string,"vendor_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "qr_scans_society_id_fkey"
      columns: ["society_id"]
isOneToOne: false
      referencedRelation: "societies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "qr_scans_society_id_fkey"
      columns: ["society_id"]
isOneToOne: false
      referencedRelation: "v_metric_society_adoption"
      referencedColumns: ["society_id"]
    },{
      foreignKeyName: "qr_scans_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "v_vendor_public"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "qr_scans_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "vendors"
      referencedColumns: ["user_id"]
    }
                  ]
                },"reports": {
                  Row: {
                    "created_at": string,"id": string,"photo_path": string | null,"reason": Database["public"]['Enums']["report_reason"],"reporter_id": string,"resolution_note": string | null,"status": Database["public"]['Enums']["report_status"],"text": string | null,"vendor_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"photo_path"?: string | null,"reason": Database["public"]['Enums']["report_reason"],"reporter_id": string,"resolution_note"?: string | null,"status"?: Database["public"]['Enums']["report_status"],"text"?: string | null,"vendor_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"photo_path"?: string | null,"reason"?: Database["public"]['Enums']["report_reason"],"reporter_id"?: string,"resolution_note"?: string | null,"status"?: Database["public"]['Enums']["report_status"],"text"?: string | null,"vendor_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reports_reporter_id_fkey"
      columns: ["reporter_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "reports_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "v_vendor_public"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reports_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "vendors"
      referencedColumns: ["user_id"]
    }
                  ]
                },"review_flags": {
                  Row: {
                    "created_at": string,"id": string,"reason": string,"review_id": string,"status": Database["public"]['Enums']["report_status"],"vendor_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"reason": string,"review_id": string,"status"?: Database["public"]['Enums']["report_status"],"vendor_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"reason"?: string,"review_id"?: string,"status"?: Database["public"]['Enums']["report_status"],"vendor_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "review_flags_review_id_fkey"
      columns: ["review_id"]
isOneToOne: false
      referencedRelation: "reviews"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "review_flags_review_id_fkey"
      columns: ["review_id"]
isOneToOne: false
      referencedRelation: "v_review_public"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "review_flags_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "v_vendor_public"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "review_flags_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "vendors"
      referencedColumns: ["user_id"]
    }
                  ]
                },"reviews": {
                  Row: {
                    "buyer_id": string,"created_at": string,"hidden_reason": string | null,"id": string,"stars": number,"status": Database["public"]['Enums']["review_status"],"tags": (string)[],"text": string | null,"updated_at": string,"vendor_id": string,"vendor_replied_at": string | null,"vendor_reply": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "buyer_id": string,"created_at"?: string,"hidden_reason"?: string | null,"id"?: string,"stars": number,"status"?: Database["public"]['Enums']["review_status"],"tags"?: (string)[],"text"?: string | null,"updated_at"?: string,"vendor_id": string,"vendor_replied_at"?: string | null,"vendor_reply"?: string | null
                  }
                  Update: {
                    "buyer_id"?: string,"created_at"?: string,"hidden_reason"?: string | null,"id"?: string,"stars"?: number,"status"?: Database["public"]['Enums']["review_status"],"tags"?: (string)[],"text"?: string | null,"updated_at"?: string,"vendor_id"?: string,"vendor_replied_at"?: string | null,"vendor_reply"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "reviews_buyer_id_fkey"
      columns: ["buyer_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "reviews_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "v_vendor_public"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "vendors"
      referencedColumns: ["user_id"]
    }
                  ]
                },"societies": {
                  Row: {
                    "active": boolean,"address": string,"area": Database["public"]['Enums']["pilot_area"],"created_at": string,"flats_count": number,"id": string,"lat": number,"lng": number,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"address"?: string,"area": Database["public"]['Enums']["pilot_area"],"created_at"?: string,"flats_count"?: number,"id"?: string,"lat": number,"lng": number,"name": string
                  }
                  Update: {
                    "active"?: boolean,"address"?: string,"area"?: Database["public"]['Enums']["pilot_area"],"created_at"?: string,"flats_count"?: number,"id"?: string,"lat"?: number,"lng"?: number,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"stop_events": {
                  Row: {
                    "client_id": string | null,"created_at": string,"gate_id": string,"id": string,"lat": number | null,"lng": number | null,"type": Database["public"]['Enums']["stop_event_type"],"vendor_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id"?: string | null,"created_at"?: string,"gate_id": string,"id"?: string,"lat"?: number | null,"lng"?: number | null,"type": Database["public"]['Enums']["stop_event_type"],"vendor_id": string
                  }
                  Update: {
                    "client_id"?: string | null,"created_at"?: string,"gate_id"?: string,"id"?: string,"lat"?: number | null,"lng"?: number | null,"type"?: Database["public"]['Enums']["stop_event_type"],"vendor_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stop_events_gate_id_fkey"
      columns: ["gate_id"]
isOneToOne: false
      referencedRelation: "gates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stop_events_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "v_vendor_public"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stop_events_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "vendors"
      referencedColumns: ["user_id"]
    }
                  ]
                },"stop_skips": {
                  Row: {
                    "created_at": string,"date": string,"id": string,"stop_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"date": string,"id"?: string,"stop_id": string
                  }
                  Update: {
                    "created_at"?: string,"date"?: string,"id"?: string,"stop_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stop_skips_stop_id_fkey"
      columns: ["stop_id"]
isOneToOne: false
      referencedRelation: "stops"
      referencedColumns: ["id"]
    }
                  ]
                },"stops": {
                  Row: {
                    "active": boolean,"created_at": string,"days_of_week": (number)[],"gate_id": string,"id": string,"vendor_id": string,"window_end": string,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"days_of_week": (number)[],"gate_id": string,"id"?: string,"vendor_id": string,"window_end": string,"window_start": string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"days_of_week"?: (number)[],"gate_id"?: string,"id"?: string,"vendor_id"?: string,"window_end"?: string,"window_start"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stops_gate_id_fkey"
      columns: ["gate_id"]
isOneToOne: false
      referencedRelation: "gates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stops_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "v_vendor_public"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stops_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "vendors"
      referencedColumns: ["user_id"]
    }
                  ]
                },"vendor_item_hides": {
                  Row: {
                    "created_at": string,"hidden_by": string | null,"item_id": string,"reason": string,"vendor_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"hidden_by"?: string | null,"item_id": string,"reason": string,"vendor_id": string
                  }
                  Update: {
                    "created_at"?: string,"hidden_by"?: string | null,"item_id"?: string,"reason"?: string,"vendor_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "vendor_item_hides_hidden_by_fkey"
      columns: ["hidden_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "vendor_item_hides_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vendor_item_hides_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "v_vendor_public"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vendor_item_hides_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "vendors"
      referencedColumns: ["user_id"]
    }
                  ]
                },"vendor_items": {
                  Row: {
                    "created_at": string,"item_id": string,"paused": boolean,"price": number | null,"sort": number,"updated_at": string,"vendor_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"item_id": string,"paused"?: boolean,"price"?: number | null,"sort"?: number,"updated_at"?: string,"vendor_id": string
                  }
                  Update: {
                    "created_at"?: string,"item_id"?: string,"paused"?: boolean,"price"?: number | null,"sort"?: number,"updated_at"?: string,"vendor_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "vendor_items_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vendor_items_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "v_vendor_public"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vendor_items_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "vendors"
      referencedColumns: ["user_id"]
    }
                  ]
                },"vendor_page_views": {
                  Row: {
                    "created_at": string,"id": number,"vendor_id": string,"viewer_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: never,"vendor_id": string,"viewer_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: never,"vendor_id"?: string,"viewer_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "vendor_page_views_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "v_vendor_public"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vendor_page_views_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "vendors"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "vendor_page_views_viewer_id_fkey"
      columns: ["viewer_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"vendors": {
                  Row: {
                    "allow_calls": boolean,"code": string,"created_at": string,"delivery_available": boolean,"display_name": string,"orders_paused_on": string | null,"photo_path": string | null,"pmc_doc_path": string | null,"pmc_vendor_id": string | null,"status": Database["public"]['Enums']["vendor_status"],"status_reason": string | null,"updated_at": string,"user_id": string,"vehicle": Database["public"]['Enums']["vehicle_type"],"vehicle_no": string | null,"verified_at": string | null,"verified_by": string | null,"verified_seen_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "allow_calls"?: boolean,"code"?: string,"created_at"?: string,"delivery_available"?: boolean,"display_name": string,"orders_paused_on"?: string | null,"photo_path"?: string | null,"pmc_doc_path"?: string | null,"pmc_vendor_id"?: string | null,"status"?: Database["public"]['Enums']["vendor_status"],"status_reason"?: string | null,"updated_at"?: string,"user_id": string,"vehicle": Database["public"]['Enums']["vehicle_type"],"vehicle_no"?: string | null,"verified_at"?: string | null,"verified_by"?: string | null,"verified_seen_at"?: string | null
                  }
                  Update: {
                    "allow_calls"?: boolean,"code"?: string,"created_at"?: string,"delivery_available"?: boolean,"display_name"?: string,"orders_paused_on"?: string | null,"photo_path"?: string | null,"pmc_doc_path"?: string | null,"pmc_vendor_id"?: string | null,"status"?: Database["public"]['Enums']["vendor_status"],"status_reason"?: string | null,"updated_at"?: string,"user_id"?: string,"vehicle"?: Database["public"]['Enums']["vehicle_type"],"vehicle_no"?: string | null,"verified_at"?: string | null,"verified_by"?: string | null,"verified_seen_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "vendors_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "vendors_verified_by_fkey"
      columns: ["verified_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"waitlist": {
                  Row: {
                    "created_at": string,"id": string,"resolve_batch": string | null,"resolved_at": string | null,"resolved_by": string | null,"resolved_society_id": string | null,"society_address": string | null,"society_id": string | null,"society_name": string,"status": string,"user_id": string,"vendor_hint": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"resolve_batch"?: string | null,"resolved_at"?: string | null,"resolved_by"?: string | null,"resolved_society_id"?: string | null,"society_address"?: string | null,"society_id"?: string | null,"society_name": string,"status"?: string,"user_id": string,"vendor_hint"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"resolve_batch"?: string | null,"resolved_at"?: string | null,"resolved_by"?: string | null,"resolved_society_id"?: string | null,"society_address"?: string | null,"society_id"?: string | null,"society_name"?: string,"status"?: string,"user_id"?: string,"vendor_hint"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "waitlist_resolved_by_fkey"
      columns: ["resolved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "waitlist_resolved_society_id_fkey"
      columns: ["resolved_society_id"]
isOneToOne: false
      referencedRelation: "societies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "waitlist_resolved_society_id_fkey"
      columns: ["resolved_society_id"]
isOneToOne: false
      referencedRelation: "v_metric_society_adoption"
      referencedColumns: ["society_id"]
    },{
      foreignKeyName: "waitlist_society_id_fkey"
      columns: ["society_id"]
isOneToOne: false
      referencedRelation: "societies"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "waitlist_society_id_fkey"
      columns: ["society_id"]
isOneToOne: false
      referencedRelation: "v_metric_society_adoption"
      referencedColumns: ["society_id"]
    },{
      foreignKeyName: "waitlist_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                }
          }
          Views: {
            "v_metric_alerts_daily": {
                  Row: {
                    "alerts": number | null,"area": Database["public"]['Enums']["pilot_area"] | null,"date": string | null,"opens": number | null,"opens_15m": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"v_metric_society_adoption": {
                  Row: {
                    "area": Database["public"]['Enums']["pilot_area"],"flats_count": number,"followers": number | null,"name": string,"society_id": string,"vendors": number | null
                  }
                  ComputedFields: never
                  Insert: {
                           "area"?: Database["public"]['Enums']["pilot_area"] | null,"flats_count"?: number | null,"followers"?: never,"name"?: string | null,"society_id"?: string | null,"vendors"?: never
                         }
                        Update: {
                           "area"?: Database["public"]['Enums']["pilot_area"] | null,"flats_count"?: number | null,"followers"?: never,"name"?: string | null,"society_id"?: string | null,"vendors"?: never
                         }
                        Relationships: [
                    
                  ]
                },"v_review_public": {
                  Row: {
                    "created_at": string,"hidden_reason": string | null,"id": string,"is_mine": boolean | null,"reviewer_name": string | null,"society_name": string | null,"stars": number,"status": Database["public"]['Enums']["review_status"],"tags": (string)[],"text": string | null,"updated_at": string,"vendor_id": string,"vendor_replied_at": string | null,"vendor_reply": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "reviews_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "v_vendor_public"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "vendors"
      referencedColumns: ["user_id"]
    }
                  ]
                },"v_vendor_public": {
                  Row: {
                    "allow_calls": boolean,"avg_rating": number | null,"code": string,"delivery_available": boolean,"display_name": string,"id": string,"photo_path": string | null,"rating_count": number | null,"stars_1": number | null,"stars_2": number | null,"stars_3": number | null,"stars_4": number | null,"stars_5": number | null,"tag_counts": Json | null,"vehicle": Database["public"]['Enums']["vehicle_type"],"verified_at": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "vendors_user_id_fkey"
      columns: ["id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"v_vendor_rating": {
                  Row: {
                    "avg_rating": number | null,"rating_count": number | null,"stars_1": number | null,"stars_2": number | null,"stars_3": number | null,"stars_4": number | null,"stars_5": number | null,"tag_counts": Json | null,"vendor_id": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "reviews_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "v_vendor_public"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_vendor_id_fkey"
      columns: ["vendor_id"]
isOneToOne: false
      referencedRelation: "vendors"
      referencedColumns: ["user_id"]
    }
                  ]
                }
          }
          Functions: {
            "accept_terms":
{ Args: { "p_version": number }; Returns: undefined
                           },
"action_record":
{ Args: { "p_action": string,"p_client_id": string,"p_result": Json }; Returns: Json
                           },
"action_seen":
{ Args: { "p_client_id": string }; Returns: Json
                           },
"activate_payment":
{ Args: { "p_amount_paise": number,"p_order_id": string,"p_payment_id": string }; Returns: string
                           },
"add_my_product":
{ Args: { "p_category_id": string,"p_description"?: string,"p_image_path"?: string,"p_name": string,"p_price": number,"p_unit": Database["public"]['Enums']["price_unit"] }; Returns: Json
                           },
"admin_add_note":
{ Args: { "p_subject": string,"p_text": string }; Returns: Json
                           },
"admin_add_vendor_item":
{ Args: { "p_item_id": string,"p_price"?: number,"p_vendor": string }; Returns: undefined
                           },
"admin_buyer":
{ Args: { "p_buyer_id": string }; Returns: Json
                           },
"admin_buyers":
{ Args: { "p_q"?: string }; Returns: Json
                           },
"admin_cancel_membership":
{ Args: { "p_membership_id": string,"p_reason": string }; Returns: undefined
                           },
"admin_grant_membership":
{ Args: { "p_days": number,"p_note": string,"p_user_id": string }; Returns: string
                           },
"admin_hide_vendor_item":
{ Args: { "p_item_id": string,"p_reason": string,"p_vendor": string }; Returns: undefined
                           },
"admin_history":
{ Args: { "p_subject": string }; Returns: Json
                           },
"admin_items":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_me":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_members":
{ Args: { "p_limit"?: number,"p_offset"?: number,"p_role"?: Database["public"]['Enums']["member_role"],"p_search"?: string,"p_status"?: string }; Returns: Json
                           },
"admin_membership_summary":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_mfa_ok":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"admin_moderation":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_orders":
{ Args: { "p_from"?: string,"p_society"?: string,"p_status"?: string,"p_to"?: string,"p_vendor"?: string }; Returns: Json
                           },
"admin_payments":
{ Args: { "p_limit"?: number,"p_offset"?: number,"p_status"?: Database["public"]['Enums']["payment_status"] }; Returns: Json
                           },
"admin_remove_vendor_item":
{ Args: { "p_item_id": string,"p_vendor": string }; Returns: string
                           },
"admin_set_membership_settings":
{ Args: { "p": Json }; Returns: undefined
                           },
"admin_set_menu_price":
{ Args: { "p_item_id": string,"p_price": number,"p_vendor": string }; Returns: undefined
                           },
"admin_set_plan":
{ Args: { "p_active": boolean,"p_duration_days": number,"p_name": string,"p_perks": (string)[],"p_price_paise": number,"p_role": Database["public"]['Enums']["member_role"] }; Returns: undefined
                           },
"admin_set_vendor_item":
{ Args: { "p_item_id": string,"p_paused"?: boolean,"p_price": number,"p_vendor": string }; Returns: undefined
                           },
"admin_societies":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_society_requests":
{ Args: { "p_status"?: string }; Returns: Json
                           },
"admin_team":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_unhide_vendor_item":
{ Args: { "p_item_id": string,"p_vendor": string }; Returns: undefined
                           },
"admin_user_membership":
{ Args: { "p_user_id": string }; Returns: Json
                           },
"admin_vendor":
{ Args: { "p_vendor_id": string }; Returns: Json
                           },
"admin_vendor_items":
{ Args: { "p_vendor": string }; Returns: Json
                           },
"admin_vendors":
{ Args: { "p_status"?: Database["public"]['Enums']["vendor_status"] }; Returns: Json
                           },
"answer_order":
{ Args: { "p_action": string,"p_note"?: string,"p_order_id": string,"p_prices"?: Json }; Returns: Json
                           },
"approve_item":
{ Args: { "p_item_id": string,"p_name"?: string }; Returns: undefined
                           },
"attach_razorpay_order":
{ Args: { "p_order_id": string,"p_payment_id": string }; Returns: undefined
                           },
"auth_role":
{ Args: Record<PropertyKey, never>; Returns: Database["public"]['Enums']["user_role"]
                           },
"begin_membership_payment":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"buyer_home":
{ Args: { "p_society_id": string }; Returns: Json
                           },
"buyer_home_tomorrow":
{ Args: { "p_society_id": string }; Returns: Json
                           },
"cancel_order":
{ Args: { "p_order_id": string }; Returns: undefined
                           },
"complete_profile":
{ Args: { "p_name": string }; Returns: undefined
                           },
"complete_profile_with_phone":
{ Args: { "p_name": string,"p_phone": string }; Returns: undefined
                           },
"delete_my_account":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"delivery_deadline":
{ Args: { "p_slot_start": string }; Returns: string
                           },
"email_account_exists":
{ Args: { "p_email": string }; Returns: boolean
                           },
"email_login_available":
{ Args: { "p_email": string }; Returns: boolean
                           },
"event_open_count":
{ Args: { "p_event_id": string }; Returns: number
                           },
"flag_review":
{ Args: { "p_reason": string,"p_review_id": string }; Returns: undefined
                           },
"follow_vendor":
{ Args: { "p_prefs"?: Json,"p_society_id": string,"p_vendor_id": string }; Returns: undefined
                           },
"follower_count":
{ Args: { "p_society_id"?: string,"p_vendor_id": string }; Returns: number
                           },
"forget_payment_event":
{ Args: { "p_event_id": string }; Returns: undefined
                           },
"generate_vendor_code":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"get_vendor_phone":
{ Args: { "p_vendor_id": string }; Returns: string
                           },
"hide_review":
{ Args: { "p_reason": string,"p_review_id": string }; Returns: undefined
                           },
"hook_send_sms":
{ Args: { "event": Json }; Returns: Json
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_owner":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_verified_vendor":
{ Args: { "p_vendor_id": string }; Returns: boolean
                           },
"ist_dow":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"ist_now":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"ist_today":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"item_categories_list":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"keep_review":
{ Args: { "p_review_id": string }; Returns: undefined
                           },
"make_admin":
{ Args: { "p_level": Database["public"]['Enums']["admin_level"],"p_name": string,"p_user_id": string }; Returns: undefined
                           },
"mark_notification_opened":
{ Args: { "p_id": string }; Returns: undefined
                           },
"mark_order_delivery":
{ Args: { "p_final_amount"?: number,"p_order_ids": (string)[],"p_outcome": string,"p_reason"?: Database["public"]['Enums']["request_miss_reason"] }; Returns: number
                           },
"mark_payment_failed":
{ Args: { "p_order_id": string,"p_reason": string }; Returns: undefined
                           },
"mark_payment_refunded":
{ Args: { "p_payment_id": string,"p_refunded_paise": number }; Returns: undefined
                           },
"mark_verified_seen":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"membership_status":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"menu_json":
{ Args: { "p_date": string,"p_vendor": string }; Returns: Json
                           },
"metrics_daily":
{ Args: { "p_area"?: Database["public"]['Enums']["pilot_area"],"p_from"?: string,"p_to"?: string }; Returns: Json
                           },
"metrics_orders":
{ Args: { "p_area"?: Database["public"]['Enums']["pilot_area"],"p_from"?: string,"p_to"?: string }; Returns: Json
                           },
"metrics_societies":
{ Args: { "p_area"?: Database["public"]['Enums']["pilot_area"] }; Returns: Json
                           },
"metrics_summary":
{ Args: { "p_area"?: Database["public"]['Enums']["pilot_area"],"p_from"?: string,"p_to"?: string }; Returns: Json
                           },
"metrics_vendors":
{ Args: { "p_area"?: Database["public"]['Enums']["pilot_area"],"p_from"?: string,"p_to"?: string }; Returns: Json
                           },
"my_account":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"my_addresses":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"my_deal_today":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"my_deals_today":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"my_follower_counts":
{ Args: Record<PropertyKey, never>; Returns: {
              "followers": number,"society_id": string,"society_name": string
            }[]
                           },
"my_following":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"my_items":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"my_orders":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"my_payments":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"my_stops_today":
{ Args: Record<PropertyKey, never>; Returns: {
              "arrival_event_id": string,"arrived_at": string,"followers": number,"gate_id": string,"gate_lat": number,"gate_lng": number,"gate_name": string,"last_arrival_at": string,"leaving_at": string,"left_at": string,"skipped": boolean,"society_id": string,"society_name": string,"stop_id": string,"window_end": string,"window_start": string
            }[]
                           },
"my_stops_week":
{ Args: Record<PropertyKey, never>; Returns: {
              "days_of_week": (number)[],"gate_name": string,"society_name": string,"stop_id": string,"window_end": string,"window_start": string
            }[]
                           },
"my_vendor_stats":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"normalize_phone":
{ Args: { "p_phone": string }; Returns: string
                           },
"notify_context":
{ Args: { "p_kind": string,"p_ref": string }; Returns: Json
                           },
"order_detail":
{ Args: { "p_order_id": string }; Returns: Json
                           },
"order_effective_status":
{ Args: { "p_slot_start": string,"p_status": Database["public"]['Enums']["order_status"] }; Returns: string
                           },
"order_lines_json":
{ Args: { "p_order_id": string }; Returns: Json
                           },
"order_mark_deadline":
{ Args: { "p_mark_until": string,"p_slot_start": string }; Returns: string
                           },
"order_qty_ok":
{ Args: { "p_qty": number,"p_unit": Database["public"]['Enums']["price_unit"] }; Returns: boolean
                           },
"order_slots":
{ Args: { "p_society_id": string,"p_vendor_id": string }; Returns: Json
                           },
"order_summary_json":
{ Args: { "o": Omit<Database["public"]['Tables']["orders"]['Row'], Database["public"]['Tables']["orders"]['ComputedFields']> }; Returns: Json
                           },
"otp_blocked_until":
{ Args: { "p_phone": string }; Returns: string
                           },
"otp_record_failure":
{ Args: { "p_phone": string }; Returns: string
                           },
"otp_record_success":
{ Args: { "p_phone": string }; Returns: undefined
                           },
"otp_status":
{ Args: { "p_phone": string }; Returns: Json
                           },
"place_order":
{ Args: { "p_client_id"?: string,"p_date": string,"p_fulfilment": string,"p_items": Json,"p_note"?: string,"p_society_id": string,"p_stop_id": string,"p_vendor_id": string }; Returns: Json
                           },
"public_society_card":
{ Args: { "p_society_id": string }; Returns: Json
                           },
"public_vendor_card":
{ Args: { "p_code": string }; Returns: Json
                           },
"publish_menu":
{ Args: { "p_client_id"?: string,"p_date": string,"p_items": Json }; Returns: Json
                           },
"record_app_open":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"record_payment_event":
{ Args: { "p_event_id": string,"p_payload": Json,"p_type": string }; Returns: boolean
                           },
"record_qr_scan":
{ Args: { "p_code": string,"p_source": string }; Returns: undefined
                           },
"record_vendor_view":
{ Args: { "p_vendor_id": string }; Returns: undefined
                           },
"reject_item":
{ Args: { "p_item_id": string,"p_reason": string }; Returns: undefined
                           },
"remove_address":
{ Args: { "p_society_id": string }; Returns: undefined
                           },
"remove_my_item":
{ Args: { "p_item_id": string }; Returns: string
                           },
"reply_review":
{ Args: { "p_review_id": string,"p_text": string }; Returns: undefined
                           },
"report_order_not_received":
{ Args: { "p_order_id": string }; Returns: undefined
                           },
"report_vendor":
{ Args: { "p_photo_path"?: string,"p_reason": Database["public"]['Enums']["report_reason"],"p_text"?: string,"p_vendor_id": string }; Returns: string
                           },
"request_cutoff":
{ Args: { "p_date": string,"p_start": string }; Returns: string
                           },
"request_society":
{ Args: { "p_address": string,"p_name": string,"p_society_id"?: string }; Returns: string
                           },
"require_admin":
{ Args: { "p_owner_only"?: boolean }; Returns: string
                           },
"require_membership":
{ Args: { "p_role": Database["public"]['Enums']["member_role"] }; Returns: undefined
                           },
"require_role":
{ Args: { "p_role": Database["public"]['Enums']["user_role"] }; Returns: string
                           },
"resolve_report":
{ Args: { "p_note"?: string,"p_report_id": string,"p_status": Database["public"]['Enums']["report_status"] }; Returns: undefined
                           },
"resolve_society_requests":
{ Args: { "p_dismiss"?: boolean,"p_ids": (string)[],"p_society_id"?: string }; Returns: number
                           },
"respond_to_price":
{ Args: { "p_accept": boolean,"p_order_id": string }; Returns: undefined
                           },
"review_eligibility":
{ Args: { "p_vendor_id": string }; Returns: Json
                           },
"review_vendor":
{ Args: { "p_review_id": string }; Returns: string
                           },
"save_address":
{ Args: { "p_flat_no"?: string,"p_label"?: string,"p_society_id": string,"p_tower"?: string }; Returns: undefined
                           },
"save_push_token":
{ Args: { "p_token": string }; Returns: undefined
                           },
"save_society":
{ Args: { "p_society_id": string }; Returns: undefined
                           },
"send_deal":
{ Args: { "p_client_id"?: string,"p_items": Json }; Returns: Json
                           },
"set_admin_active":
{ Args: { "p_active": boolean,"p_user_id": string }; Returns: undefined
                           },
"set_admin_level":
{ Args: { "p_level": Database["public"]['Enums']["admin_level"],"p_user_id": string }; Returns: undefined
                           },
"set_my_phone":
{ Args: { "p_phone": string }; Returns: undefined
                           },
"set_notify_pref":
{ Args: { "p_key": string,"p_value": boolean }; Returns: Json
                           },
"set_orders_paused":
{ Args: { "p_paused": boolean }; Returns: Json
                           },
"set_primary_society":
{ Args: { "p_society_id": string }; Returns: undefined
                           },
"set_role":
{ Args: { "p_role": Database["public"]['Enums']["user_role"] }; Returns: undefined
                           },
"set_setting":
{ Args: { "p_key": string,"p_value": Json }; Returns: undefined
                           },
"set_sold_out":
{ Args: { "p_client_id"?: string,"p_item_id": string,"p_sold_out": boolean }; Returns: Json
                           },
"set_stock_photo":
{ Args: { "p_client_id"?: string,"p_path": string }; Returns: Json
                           },
"set_usual_items":
{ Args: { "p_item_ids": (string)[] }; Returns: undefined
                           },
"set_vendor_status":
{ Args: { "p_reason"?: string,"p_status": Database["public"]['Enums']["vendor_status"],"p_vendor_id": string }; Returns: undefined
                           },
"setting_int":
{ Args: { "p_default": number,"p_key": string }; Returns: number
                           },
"shop_home":
{ Args: { "p_society_id": string }; Returns: Json
                           },
"shop_menu":
{ Args: { "p_vendor": string }; Returns: Json
                           },
"shop_search":
{ Args: { "p_category_id"?: string,"p_q"?: string,"p_society_id": string }; Returns: Json
                           },
"shop_vendor":
{ Args: { "p_society_id"?: string,"p_vendor_id": string }; Returns: Json
                           },
"shop_vendor_card":
{ Args: { "p_society_id": string,"p_vendor": string }; Returns: Json
                           },
"shop_vendors_for":
{ Args: { "p_society_id": string }; Returns: string[]
                           },
"show_review":
{ Args: { "p_review_id": string }; Returns: undefined
                           },
"skip_stop":
{ Args: { "p_date"?: string,"p_stop_id": string }; Returns: Json
                           },
"society_served":
{ Args: { "p_society_id": string }; Returns: boolean
                           },
"storage_recent_uploads":
{ Args: { "p_since": string }; Returns: {
              "bucket_id": string,"name": string
            }[]
                           },
"storage_upload_allowed":
{ Args: { "p_bucket": string }; Returns: boolean
                           },
"submit_review":
{ Args: { "p_stars": number,"p_tags"?: (string)[],"p_text"?: string,"p_vendor_id": string }; Returns: string
                           },
"undo_stop_event":
{ Args: { "p_event_id": string }; Returns: undefined
                           },
"unfollow_vendor":
{ Args: { "p_society_id"?: string,"p_vendor_id": string }; Returns: undefined
                           },
"unskip_stop":
{ Args: { "p_date"?: string,"p_stop_id": string }; Returns: undefined
                           },
"update_my_product":
{ Args: { "p_category_id": string,"p_description"?: string,"p_image_path"?: string,"p_item_id": string,"p_name": string,"p_price": number,"p_unit": Database["public"]['Enums']["price_unit"] }; Returns: Json
                           },
"upsert_stop":
{ Args: { "p_active"?: boolean,"p_days": (number)[],"p_end": string,"p_gate_id": string,"p_id": string,"p_start": string,"p_vendor_id": string }; Returns: string
                           },
"user_phone":
{ Args: { "p_user_id": string }; Returns: string
                           },
"v_vendor_today":
{ Args: { "p_society_id": string }; Returns: {
              "gate_id": string,"gate_name": string,"is_following": boolean,"status": string,"status_at": string,"stop_id": string,"vendor_id": string,"window_end": string,"window_start": string
            }[]
                           },
"vendor_active_id":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"vendor_arrive":
{ Args: { "p_client_id"?: string,"p_gate_id": string,"p_lat"?: number,"p_lng"?: number }; Returns: Json
                           },
"vendor_by_code":
{ Args: { "p_code": string }; Returns: string
                           },
"vendor_leaving_soon":
{ Args: { "p_client_id"?: string,"p_gate_id": string }; Returns: Json
                           },
"vendor_left":
{ Args: { "p_client_id"?: string,"p_gate_id": string }; Returns: Json
                           },
"vendor_month_report":
{ Args: { "p_month": string }; Returns: Json
                           },
"vendor_next_visit":
{ Args: { "p_society_id": string,"p_vendor": string }; Returns: Json
                           },
"vendor_orders":
{ Args: { "p_from"?: string,"p_to"?: string }; Returns: Json
                           },
"vendor_orders_paused":
{ Args: { "p_vendor": string }; Returns: boolean
                           },
"vendor_page":
{ Args: { "p_society_id"?: string,"p_vendor_id": string }; Returns: Json
                           },
"vendor_public_stops":
{ Args: { "p_vendor_id": string }; Returns: {
              "days_of_week": (number)[],"gate_id": string,"gate_name": string,"skipped_today": boolean,"society_id": string,"society_name": string,"stop_id": string,"window_end": string,"window_start": string
            }[]
                           },
"vendor_serves_society":
{ Args: { "p_society": string,"p_vendor": string }; Returns: boolean
                           },
"vendor_stop_event":
{ Args: { "p_client_id": string,"p_gate_id": string,"p_type": Database["public"]['Enums']["stop_event_type"] }; Returns: Json
                           },
"vendor_stop_today":
{ Args: { "p_gate": string,"p_vendor": string }; Returns: string
                           },
"vendors_in_area":
{ Args: { "p_area": Database["public"]['Enums']["pilot_area"] }; Returns: string[]
                           },
"verify_vendor":
{ Args: { "p_vendor_id": string }; Returns: undefined
                           },
"warn_vendor":
{ Args: { "p_note": string,"p_report_id": string }; Returns: undefined
                           },
"webhook_first_seen":
{ Args: { "p_id": string }; Returns: boolean
                           }
          }
          Enums: {
            "admin_level": "owner"|"field_staff","item_review_status": "pending"|"approved"|"rejected","member_role": "buyer"|"vendor","membership_source": "payment"|"admin_grant"|"autopay","notif_type": "arrival"|"leaving_soon"|"deal"|"not_coming"|"request_reply"|"vendor_new_requests"|"vendor_new_rating"|"society_added"|"vendor_item_review"|"membership_expiring"|"membership_expired"|"order_update"|"vendor_order_update"|"vendor_new_orders"|"order_arrival"|"vendor_new_order","order_fulfilment": "pickup"|"door","order_status": "placed"|"price_changed"|"confirmed"|"rejected"|"cancelled"|"expired"|"delivered"|"not_delivered","payment_status": "created"|"paid"|"failed"|"refunded"|"mismatch"|"expired","pilot_area": "karve_nagar"|"sus_pashan","price_unit": "kg"|"g500"|"g250"|"bunch"|"piece"|"pack"|"box","report_reason": "wrong_weight"|"bad_quality"|"rude"|"fake_listing"|"other","report_status": "open"|"actioned"|"dismissed","request_miss_reason": "buyer_not_there"|"vendor_unavailable"|"other","review_status": "visible"|"hidden","stop_event_type": "arrived"|"leaving_soon"|"left"|"not_going","user_role": "buyer"|"vendor"|"admin","vehicle_type": "tempo"|"thela","vendor_status": "pending"|"needs_info"|"verified"|"rejected"|"suspended"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "admin_level": ["owner", "field_staff"],"item_review_status": ["pending", "approved", "rejected"],"member_role": ["buyer", "vendor"],"membership_source": ["payment", "admin_grant", "autopay"],"notif_type": ["arrival", "leaving_soon", "deal", "not_coming", "request_reply", "vendor_new_requests", "vendor_new_rating", "society_added", "vendor_item_review", "membership_expiring", "membership_expired", "order_update", "vendor_order_update", "vendor_new_orders", "order_arrival", "vendor_new_order"],"order_fulfilment": ["pickup", "door"],"order_status": ["placed", "price_changed", "confirmed", "rejected", "cancelled", "expired", "delivered", "not_delivered"],"payment_status": ["created", "paid", "failed", "refunded", "mismatch", "expired"],"pilot_area": ["karve_nagar", "sus_pashan"],"price_unit": ["kg", "g500", "g250", "bunch", "piece", "pack", "box"],"report_reason": ["wrong_weight", "bad_quality", "rude", "fake_listing", "other"],"report_status": ["open", "actioned", "dismissed"],"request_miss_reason": ["buyer_not_there", "vendor_unavailable", "other"],"review_status": ["visible", "hidden"],"stop_event_type": ["arrived", "leaving_soon", "left", "not_going"],"user_role": ["buyer", "vendor", "admin"],"vehicle_type": ["tempo", "thela"],"vendor_status": ["pending", "needs_info", "verified", "rejected", "suspended"]
          }
        }
} as const
