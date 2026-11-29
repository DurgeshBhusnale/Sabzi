-- Buyer shop revamp (2026-11-29): item categories, descriptions, pack/box units, address book.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

create schema tests;
create function tests.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function tests.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;
grant usage on schema tests to anon, authenticated;
grant execute on all functions in schema tests to anon, authenticated;

select plan(20);
\set priya '''20000000-0000-4000-8000-000000000001'''
\set arjun '''20000000-0000-4000-8000-000000000002'''
\set ramesh '''10000000-0000-4000-8000-000000000001'''
\set gp '''40000000-0000-4000-8000-000000000001'''
\set sh '''40000000-0000-4000-8000-000000000002'''
\set tv '''40000000-0000-4000-8000-000000000003'''
\set nv '''40000000-0000-4000-8000-000000000004'''

-- ---------------------------------------------------------------- categories
select is((select count(*)::int from item_categories where active), 6, 'six categories seeded');
select is((select count(*)::int from items where category_id is null), 0, 'every item has a category');
select is((select c.slug from items i join item_categories c on c.id = i.category_id where i.name = 'Palak (spinach)'), 'leafy-greens', 'palak is a leafy green');
select is((select c.slug from items i join item_categories c on c.id = i.category_id where i.name = 'Coriander'), 'herbs-others', 'coriander is a herb');
select is((select c.slug from items i join item_categories c on c.id = i.category_id where i.name = 'Moong sprouts'), 'sprouts-healthy', 'sprouts category');
select is((select default_unit::text from items where name = 'Moong sprouts'), 'pack', 'sprouts sold per pack');
select ok((select description is not null from items where name = 'Tomato'), 'common items have a description');

select tests.login(:ramesh);
insert into items (name, default_unit, is_custom, created_by, approved) values ('Kokum test', 'g250', true, :ramesh, false);
select is((select c.slug from items i join item_categories c on c.id = i.category_id where i.name = 'Kokum test'), 'vegetables', 'custom item without a category defaults to vegetables');
select throws_ok($$ insert into item_categories (name, slug) values ('Dairy', 'dairy') $$, '42501', null, 'vendors cannot add categories');
select is(jsonb_array_length(item_categories_list()), 6, 'category list for the app');

-- ---------------------------------------------------------------- addresses
select tests.login(:priya);
select is((select a->>'flat_no' from jsonb_array_elements(my_addresses()) a where (a->>'society_id')::uuid = :gp::uuid), '304', 'seeded address has the flat');
select lives_ok(format($$ select save_address(%L, 'home', 'C', '1102') $$, :gp), 'update the address for a saved society');
select is((select a->>'tower' || '-' || (a->>'flat_no') from jsonb_array_elements(my_addresses()) a where (a->>'society_id')::uuid = :gp::uuid), 'C-1102', 'updated tower and flat');
select lives_ok(format($$ select save_address(%L, 'parents', null, '12') $$, :sh), 'add a second society');
select lives_ok(format($$ select save_address(%L, 'other', null, null) $$, :tv), 'add a third society');
select throws_ok(format($$ select save_address(%L, null, null, null) $$, :nv), 'P0001', 'too_many_addresses', 'a fourth society is refused');
select throws_ok(format($$ select save_address(%L, 'office', null, null) $$, :gp), 'P0001', 'invalid_label', 'unknown label refused');
select lives_ok(format($$ select remove_address(%L) $$, :gp), 'remove the primary address');
select is((select (a->>'society_id')::uuid from jsonb_array_elements(my_addresses()) a where (a->>'is_primary')::boolean), :sh::uuid, 'oldest remaining address becomes primary');

select tests.login(:arjun);
select ok(not exists (select 1 from jsonb_array_elements(my_addresses()) a where (a->>'society_id')::uuid = :tv::uuid), 'another buyer never sees Priya''s addresses');

select tests.logout();
select * from finish();
rollback;
