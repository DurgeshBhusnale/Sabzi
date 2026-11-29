import type { Address, AddressInput } from '@sabzi/shared';
import { getSupabase, type Client } from '../../lib/supabase';
import { raise } from '../../lib/errors';

/** Buyer address book: one address per society, up to 3 (spec §4.9). */
export const addressKeys = { all: ['addresses'] as const };

export async function myAddresses(c: Client = getSupabase()): Promise<Address[]> {
  const { data, error } = await c.rpc('my_addresses');
  if (error) raise(error);
  return (data ?? []) as unknown as Address[];
}

/** Creates the address for a society or updates it (label, tower, flat). */
export async function saveAddress(a: AddressInput, c: Client = getSupabase()): Promise<void> {
  const { error } = await c.rpc('save_address', {
    p_society_id: a.society_id,
    p_label: a.label ?? undefined,
    p_tower: a.tower ?? undefined,
    p_flat_no: a.flat_no ?? undefined,
  });
  if (error) raise(error);
}

export async function removeAddress(societyId: string, c: Client = getSupabase()): Promise<void> {
  const { error } = await c.rpc('remove_address', { p_society_id: societyId });
  if (error) raise(error);
}
