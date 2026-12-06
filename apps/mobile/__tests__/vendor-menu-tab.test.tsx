import { useState } from 'react';
import { fireEvent, screen, within } from '@testing-library/react-native';
import { renderUi } from '../src/test/render';
import { MenuListView, MenuUpdateBar } from '../src/features/vendor/MenuListView';
import { buildDraft, toPublishItems, type UsualItem } from '../src/features/vendor/menuLogic';
import { addable, applyEdits, changeCount, filterRows, liveEdits, menuRows, type MenuEdits } from '../src/features/vendor/menuTab';
import type { DayMenu } from '../src/features/vendor/api';

jest.setTimeout(20_000);

const VEG = 'c-veg';
const LEAF = 'c-leaf';
const usual: UsualItem[] = [
  { id: 't', name: 'Tomato', defaultUnit: 'kg', categoryId: VEG },
  { id: 'o', name: 'Onion', defaultUnit: 'kg', categoryId: VEG },
  { id: 'c', name: 'Coriander', defaultUnit: 'bunch', categoryId: LEAF },
  { id: 'p', name: 'Potato', defaultUnit: 'kg', categoryId: VEG, defaultPrice: 30 },
  { id: 'x', name: 'Mystery', defaultUnit: 'piece', categoryId: null },
];
const categories = [
  { id: VEG, name: 'Vegetables', sort: 1 },
  { id: LEAF, name: 'Leafy greens', sort: 2 },
];
const menu = (o: Partial<DayMenu> = {}): DayMenu => ({
  id: 'm', date: '2026-12-06', publishedAt: '2026-12-06T01:12:00Z', updatedAt: '2026-12-06T01:12:00Z', stockPhotoPath: null, stockPhotoAt: null,
  lines: [
    { itemId: 't', name: 'Tomato', price: 40, unit: 'kg', soldOut: false, dealPrice: null, categoryId: VEG },
    { itemId: 'c', name: 'Coriander', price: 10, unit: 'bunch', soldOut: true, dealPrice: null, categoryId: LEAF },
    { itemId: 'o', name: 'Onion', price: 30, unit: 'kg', soldOut: false, dealPrice: 25, categoryId: VEG },
  ],
  ...o,
});
const baseOf = (m: DayMenu) => buildDraft(usual, m.lines, null);

describe('menu tab rules', () => {
  const base = baseOf(menu());

  it('edits sit on top of the published menu and count once per item', () => {
    expect(changeCount(base, {})).toBe(0);
    const edits: MenuEdits = { t: { selected: true, price: 45, unit: 'kg' }, p: { selected: true, price: 30, unit: 'kg' }, c: { selected: false, price: 10, unit: 'bunch' } };
    expect(changeCount(base, edits)).toBe(3);
    const d = applyEdits(base, edits);
    expect(d.t!.price).toBe(45);
    expect(d.c!.selected).toBe(false);
    expect(toPublishItems(d).map((i) => i.item_id).sort()).toEqual(['o', 'p', 't']);
  });

  it('an edit back to the published value is no change', () => {
    const edits: MenuEdits = { t: { selected: true, price: 40, unit: 'kg' }, x: { selected: false, price: null, unit: 'piece' } };
    expect(changeCount(base, edits)).toBe(0);
    expect(liveEdits(base, edits)).toEqual({});
  });

  it('rows keep the published order, additions after; search and categories filter', () => {
    const d = applyEdits(base, { p: { selected: true, price: 30, unit: 'kg' } });
    const rows = menuRows(d, ['t', 'c', 'o']);
    expect(rows.map((r) => r.itemId)).toEqual(['t', 'c', 'o', 'p']);
    const known = new Set([VEG, LEAF]);
    expect(filterRows(rows, ' toM ', 'all', known).map((r) => r.name)).toEqual(['Tomato']);
    expect(filterRows(rows, '', LEAF, known).map((r) => r.name)).toEqual(['Coriander']);
    expect(filterRows(menuRows(applyEdits(base, { x: { selected: true, price: 5, unit: 'piece' } }), []), '', 'other', known).map((r) => r.name)).toEqual(['Mystery']);
    expect(addable(d).map((r) => r.name)).toEqual(['Mystery']);
  });
});

function Harness({ m = menu(), onToggleStock = jest.fn(), onUpdate = jest.fn(), onPhoto = jest.fn(), onDeal = jest.fn(), showDeal = false, stockError = null as null | { itemId: string; message: string } }) {
  const [edits, setEdits] = useState<MenuEdits>({});
  const base = baseOf(m);
  return (
    <>
      <MenuListView menu={m} base={base} edits={edits} onEdits={setEdits} categories={categories} photoUrl={null} onPhoto={onPhoto} showDeal={showDeal} onDeal={onDeal} onToggleStock={onToggleStock} stockError={stockError} />
      <MenuUpdateBar base={base} edits={edits} updating={false} onUpdate={() => onUpdate(toPublishItems(applyEdits(base, edits)))} onDiscard={() => setEdits({})} />
    </>
  );
}

describe('Menu tab: published list', () => {
  it('one row per item with price, deal and In stock switch; no update bar yet', async () => {
    await renderUi(<Harness />, { mode: 'vendor' });
    expect(screen.getByTestId('menu-price-text-Tomato').props.children).toBe('₹40 / kg');
    expect(screen.getByText('Deal ₹25')).toBeTruthy();
    expect(screen.getByTestId('menu-stock-Tomato').props.accessibilityState.checked).toBe(true);
    expect(screen.getByTestId('menu-stock-Coriander').props.accessibilityState.checked).toBe(false);
    expect(within(screen.getByTestId('menu-row-Coriander')).getByText('Sold out')).toBeTruthy();
    expect(screen.queryByTestId('menu-update')).toBeNull();
    expect(screen.queryByTestId('menu-search')).toBeNull(); // short list
    expect(screen.getByTestId('menu-cat-all')).toBeTruthy();
    expect(screen.queryByTestId('menu-deal')).toBeNull();
  });

  it('the In stock switch saves at once (sold out and back)', async () => {
    const onToggleStock = jest.fn();
    await renderUi(<Harness onToggleStock={onToggleStock} />, { mode: 'vendor' });
    await fireEvent.press(screen.getByTestId('menu-stock-Tomato'));
    expect(onToggleStock).toHaveBeenLastCalledWith('t', true);
    await fireEvent.press(screen.getByTestId('menu-stock-Coriander'));
    expect(onToggleStock).toHaveBeenLastCalledWith('c', false);
    expect(screen.queryByTestId('menu-update')).toBeNull();
  });

  it('stock switch and price are 56 dp targets', async () => {
    await renderUi(<Harness />, { mode: 'vendor' });
    const { flat } = jest.requireActual('../src/test/render');
    const style = (id: string) => {
      const st = screen.getByTestId(id).props.style;
      return flat(typeof st === 'function' ? st({ pressed: false }) : st);
    };
    expect(style('menu-stock-Tomato').minHeight).toBeGreaterThanOrEqual(56);
    expect(style('menu-price-Tomato').minHeight).toBeGreaterThanOrEqual(56);
  });

  it('a failed stock switch shows the error under that row', async () => {
    await renderUi(<Harness stockError={{ itemId: 't', message: "Couldn't save that. Check your internet and try again." }} />, { mode: 'vendor' });
    expect(within(screen.getByTestId('menu-row-Tomato')).getByTestId('menu-stock-error-Tomato')).toBeTruthy();
  });

  it('price change, removal and addition become "Update menu (3 changes)"', async () => {
    const onUpdate = jest.fn();
    await renderUi(<Harness onUpdate={onUpdate} />, { mode: 'vendor' });
    // reprice Tomato
    await fireEvent.press(screen.getByTestId('menu-price-Tomato'));
    await fireEvent.press(screen.getByTestId('menu-stepper-wheel-row-45'));
    await fireEvent.press(screen.getByTestId('menu-price-save'));
    expect(screen.getByTestId('menu-pending-Tomato').props.children).toBe('Changed');
    expect(screen.getByText('Update menu (1 change)')).toBeTruthy();
    // remove Onion
    await fireEvent.press(screen.getByTestId('menu-price-Onion'));
    await fireEvent.press(screen.getByTestId('menu-remove'));
    expect(screen.queryByTestId('menu-row-Onion')).toBeNull();
    // add Potato (default price 30)
    await fireEvent.press(screen.getByTestId('menu-add'));
    await fireEvent.press(screen.getByTestId('menu-add-Potato'));
    await fireEvent.press(screen.getByTestId('menu-price-save'));
    expect(screen.getByTestId('menu-pending-Potato').props.children).toBe('New');
    expect(screen.queryByTestId('menu-stock-Potato')).toBeNull(); // not on the menu yet
    await fireEvent.press(screen.getByText('Update menu (3 changes)'));
    const items = onUpdate.mock.calls[0][0] as { item_id: string; price: number }[];
    expect(items.map((i) => i.item_id).sort()).toEqual(['c', 'p', 't']);
    expect(items.find((i) => i.item_id === 't')!.price).toBe(45);
    expect(items.find((i) => i.item_id === 'p')!.price).toBe(30);
  });

  it('Discard drops every pending change', async () => {
    await renderUi(<Harness />, { mode: 'vendor' });
    await fireEvent.press(screen.getByTestId('menu-price-Onion'));
    await fireEvent.press(screen.getByTestId('menu-remove'));
    expect(screen.getByText('Update menu (1 change)')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('menu-discard'));
    expect(screen.getByTestId('menu-row-Onion')).toBeTruthy();
    expect(screen.queryByTestId('menu-update')).toBeNull();
  });

  it('category chips and search narrow the list', async () => {
    const many = menu({
      lines: ['Tomato', 'Onion', 'Potato', 'Coriander', 'Mystery'].map((name, i) => ({ itemId: usual.find((u) => u.name === name)!.id, name, price: 10 + i, unit: 'kg' as const, soldOut: false, dealPrice: null })),
    });
    // add two extra usual items so the list reaches the search threshold
    usual.push({ id: 'b', name: 'Brinjal', defaultUnit: 'kg', categoryId: VEG }, { id: 'm2', name: 'Methi', defaultUnit: 'bunch', categoryId: LEAF });
    many.lines.push({ itemId: 'b', name: 'Brinjal', price: 50, unit: 'kg', soldOut: false, dealPrice: null }, { itemId: 'm2', name: 'Methi', price: 15, unit: 'bunch', soldOut: false, dealPrice: null });
    try {
      await renderUi(<Harness m={many} />, { mode: 'vendor' });
      await fireEvent.press(screen.getByTestId(`menu-cat-${LEAF}`));
      expect(screen.getByTestId('menu-row-Coriander')).toBeTruthy();
      expect(screen.queryByTestId('menu-row-Tomato')).toBeNull();
      await fireEvent.press(screen.getByTestId('menu-cat-all'));
      await fireEvent.changeText(screen.getByTestId('menu-search'), 'bri');
      expect(screen.getByTestId('menu-row-Brinjal')).toBeTruthy();
      expect(screen.queryByTestId('menu-row-Tomato')).toBeNull();
      await fireEvent.changeText(screen.getByTestId('menu-search'), 'zzz');
      expect(screen.getByTestId('menu-no-match')).toBeTruthy();
    } finally {
      usual.splice(-2, 2);
    }
  });

  it('fresh photo tile and the evening deal card', async () => {
    const onPhoto = jest.fn();
    const onDeal = jest.fn();
    await renderUi(<Harness onPhoto={onPhoto} onDeal={onDeal} showDeal />, { mode: 'vendor' });
    await fireEvent.press(screen.getByTestId('menu-photo-add'));
    expect(onPhoto).toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('menu-deal-send'));
    expect(onDeal).toHaveBeenCalled();
  });

  it('add sheet says when every usual item is already on the menu', async () => {
    const all = menu({ lines: usual.map((u, i) => ({ itemId: u.id, name: u.name, price: 10 + i, unit: u.defaultUnit, soldOut: false, dealPrice: null })) });
    await renderUi(<Harness m={all} />, { mode: 'vendor' });
    expect(screen.getByText('Every usual item is on the menu')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('menu-add'));
    expect(screen.getByTestId('menu-add-empty')).toBeTruthy();
  });
});

describe('Menu update bar', () => {
  it('shows a failure or the offline note above the button', async () => {
    const base = baseOf(menu());
    const edits: MenuEdits = { t: { selected: true, price: 45, unit: 'kg' } };
    const r = await renderUi(<MenuUpdateBar base={base} edits={edits} updating={false} notice={{ kind: 'error', message: 'Network down' }} onUpdate={jest.fn()} onDiscard={jest.fn()} />, { mode: 'vendor' });
    expect(screen.getByText('Network down')).toBeTruthy();
    expect(screen.getByText('Update menu (1 change)')).toBeTruthy();
    await r.unmount();
    await renderUi(<MenuUpdateBar base={base} edits={{}} updating={false} notice={null} onUpdate={jest.fn()} onDiscard={jest.fn()} />, { mode: 'vendor' });
    expect(screen.queryByTestId('menu-update-bar')).toBeNull();
  });
});

describe('Menu update bar: never an empty menu', () => {
  it('removing every item blocks Update and says why', async () => {
    const m = menu();
    const base = baseOf(m);
    const edits: MenuEdits = Object.fromEntries(m.lines.map((l) => [l.itemId, { selected: false, price: l.price, unit: l.unit }]));
    const onUpdate = jest.fn();
    await renderUi(<MenuUpdateBar base={base} edits={edits} updating={false} notice={null} onUpdate={onUpdate} onDiscard={jest.fn()} />, { mode: 'vendor' });
    expect(screen.getByTestId('menu-keep-one')).toBeTruthy();
    expect(screen.getByTestId('menu-update').props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(screen.getByTestId('menu-update'));
    expect(onUpdate).not.toHaveBeenCalled();
  });
});
