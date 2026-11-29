-- Buyer shop revamp (spec docs/superpowers/specs/2026-11-29-buyer-shop-revamp-design.md):
-- packaged products (sprouts and other healthy foods) are sold per pack or box.
-- Enum values must be committed before they are used, so they live in their own migration.
alter type public.price_unit add value if not exists 'pack';
alter type public.price_unit add value if not exists 'box';
