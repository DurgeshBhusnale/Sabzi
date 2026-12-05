import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { ScrollView } from 'react-native';
import type { Category } from '@sabzi/shared';
import { renderUi } from '../src/test/render';
import { MenuEditor } from '../src/features/vendor/MenuEditor';
import { buildDraft, groupDraft } from '../src/features/vendor/menuLogic';
import { CustomItemSheet, validateCustomItem, type CustomItemDeps } from '../src/features/vendor/CustomItemSheet';
import type { Item } from '../src/features/vendor/api';

const VEG = 'a0000000-0000-4000-8000-000000000001';
const LEAFY = 'a0000000-0000-4000-8000-000000000002';
const HERBS = 'a0000000-0000-4000-8000-000000000006';
const categories: Category[] = [
  { id: HERBS, name: 'Herbs & others', slug: 'herbs-others', image_path: null, sort: 6 },
  { id: VEG, name: 'Vegetables', slug: 'vegetables', image_path: null, sort: 1 },
  { id: LEAFY, name: 'Leafy greens', slug: 'leafy-greens', image_path: null, sort: 2 },
];
const usual = [
  { id: 'i1', name: 'Tomato', defaultUnit: 'kg' as const, categoryId: VEG },
  { id: 'i2', name: 'Methi', defaultUnit: 'bunch' as const, categoryId: LEAFY },
  { id: 'i3', name: 'Coriander', defaultUnit: 'bunch' as const, categoryId: HERBS },
  { id: 'i4', name: 'Onion', defaultUnit: 'kg' as const, categoryId: VEG },
  { id: 'i5', name: 'Kokum', defaultUnit: 'pack' as const, categoryId: 'retired-category' },
];

describe('menu editor grouped by category (spec §7)', () => {
  it('groupDraft: admin sort order, unknown categories under Other, empty groups left out', () => {
    const draft = buildDraft(usual, null, [{ itemId: 'x9', name: 'Mushroom', price: 60, unit: 'g250', categoryId: null }]);
    const groups = groupDraft(Object.values(draft), [...categories, { id: 'empty', name: 'Fruits', sort: 3 }], 'Other');
    expect(groups.map((g) => [g.name, g.items.map((i) => i.name)])).toEqual([
      ['Vegetables', ['Tomato', 'Onion']],
      ['Leafy greens', ['Methi']],
      ['Herbs & others', ['Coriander']],
      ['Other', ['Kokum', 'Mushroom']],
    ]);
  });

  it('renders tiles under category headers', async () => {
    await renderUi(<MenuEditor initial={buildDraft(usual, null, null)} lastMenu={null} categories={categories} onPublish={jest.fn()} publishing={false} />, { mode: 'vendor' });
    expect(screen.getByTestId(`menu-group-title-${VEG}`).props.children).toBe('Vegetables');
    expect(within(screen.getByTestId(`menu-group-${VEG}`)).getByTestId('tile-Tomato')).toBeTruthy();
    expect(within(screen.getByTestId(`menu-group-${LEAFY}`)).getByTestId('tile-Methi')).toBeTruthy();
    expect(within(screen.getByTestId('menu-group-other')).getByTestId('tile-Kokum')).toBeTruthy();
  });

  it('without categories (still loading) one flat grid, no headers', async () => {
    await renderUi(<MenuEditor initial={buildDraft(usual, null, null)} lastMenu={null} onPublish={jest.fn()} publishing={false} />);
    expect(screen.queryByTestId(`menu-group-title-${VEG}`)).toBeNull();
    expect(screen.getByTestId('tile-Kokum')).toBeTruthy();
  });
});

describe('custom item: category, photo, description, unit incl. pack/box (spec §7)', () => {
  const item: Item = { id: 'n1', name: 'Kokum', default_unit: 'pack', approved: false, image_path: null, category_id: HERBS };
  const deps = (o: Partial<CustomItemDeps> = {}): CustomItemDeps => ({
    takePhoto: jest.fn(async () => ({ kind: 'ok' as const, uri: 'file:///kokum.jpg', bytes: 1000 })),
    upload: jest.fn(async () => 'vendor-id/custom-1.jpg'),
    save: jest.fn(async () => item),
    ...o,
  });

  it('validation: category required, description ≤ 200', () => {
    const base = { name: 'Kokum', default_unit: 'pack' as const, description: '', price: 40 };
    expect(validateCustomItem({ ...base, category_id: null })).toEqual({ ok: false, errors: { category_id: 'Pick a category' } });
    expect(validateCustomItem({ ...base, category_id: HERBS, description: 'x'.repeat(201) })).toEqual({ ok: false, errors: { description: 'Keep it under 200 characters' } });
    expect(validateCustomItem({ ...base, name: 'K', category_id: HERBS }).ok).toBe(false);
    expect(validateCustomItem({ ...base, category_id: HERBS, default_unit: 'box' })).toEqual({ ok: true, data: { name: 'Kokum', default_unit: 'box', category_id: HERBS, description: null, price: 40 } });
    expect(validateCustomItem({ ...base, category_id: HERBS, price: null })).toEqual({ ok: false, errors: { price: 'Add a price' } });
  });

  it('save without a category shows the error and saves nothing', async () => {
    const d = deps();
    await renderUi(<CustomItemSheet visible initialName="Kokum" categories={categories} onClose={jest.fn()} onSaved={jest.fn()} deps={d} />, { mode: 'vendor' });
    await fireEvent.press(screen.getByTestId('custom-item-save'));
    expect(screen.getByTestId('custom-cat-error').props.children).toBe('Pick a category');
    expect(d.save).not.toHaveBeenCalled();
  });

  it('an error stays until its field is fixed, not when something else is tapped', async () => {
    const d = deps();
    await renderUi(<CustomItemSheet visible initialName="Kokum" categories={categories} onClose={jest.fn()} onSaved={jest.fn()} deps={d} />, { mode: 'vendor' });
    await fireEvent.press(screen.getByTestId('custom-item-save'));
    expect(screen.getByTestId('custom-cat-error')).toBeTruthy();
    expect(screen.getByTestId('custom-price-error')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('custom-item-description'), 'Dried kokum');
    await fireEvent.press(screen.getByTestId('custom-unit-pack'));
    expect(screen.getByTestId('custom-cat-error')).toBeTruthy(); // still there
    await fireEvent.press(screen.getByTestId('custom-cat-herbs-others'));
    expect(screen.queryByTestId('custom-cat-error')).toBeNull(); // fixed: gone
    expect(screen.getByTestId('custom-price-error')).toBeTruthy(); // price still missing
  });

  it('a failed save scrolls up to the first field with an error', async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
    await renderUi(<CustomItemSheet visible initialName="Kokum" categories={categories} onClose={jest.fn()} onSaved={jest.fn()} deps={deps()} />, { mode: 'vendor' });
    await fireEvent(screen.getByTestId('custom-field-category'), 'layout', { nativeEvent: { layout: { x: 0, y: 320, width: 300, height: 120 } } });
    await fireEvent.press(screen.getByTestId('custom-item-save'));
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ y: expect.any(Number), animated: true }));
    expect((scrollTo.mock.calls[0]![0] as { y: number }).y).toBeLessThanOrEqual(320);
    scrollTo.mockRestore();
  });

  it('photo from the gallery as well as the camera', async () => {
    const d = deps({ pickPhoto: jest.fn(async () => ({ kind: 'ok' as const, uri: 'file:///gallery.jpg', bytes: 900 })) });
    await renderUi(<CustomItemSheet visible initialName="Kokum" categories={categories} onClose={jest.fn()} onSaved={jest.fn()} deps={d} />, { mode: 'vendor' });
    expect(screen.getByText('Take a photo')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('custom-photo-gallery'));
    await waitFor(() => expect(d.upload).toHaveBeenCalledWith('file:///gallery.jpg'));
    expect(d.takePhoto).not.toHaveBeenCalled();
    expect(screen.getByTestId('custom-photo-preview')).toBeTruthy();
  });

  it('a too big or unreadable gallery photo keeps the photo already there', async () => {
    const pickPhoto = jest.fn().mockResolvedValueOnce({ kind: 'too_big' }).mockRejectedValueOnce(new Error('cloud-only photo'));
    const d = deps({ pickPhoto });
    await renderUi(<CustomItemSheet visible initialName="Kokum" categories={categories} onClose={jest.fn()} onSaved={jest.fn()} deps={d} />, { mode: 'vendor' });
    await fireEvent.press(screen.getByTestId('custom-photo'));
    await waitFor(() => expect(d.upload).toHaveBeenCalledWith('file:///kokum.jpg'));
    await fireEvent.press(screen.getByTestId('custom-photo-gallery'));
    expect(await screen.findByTestId('custom-photo-too-big')).toBeTruthy();
    expect(screen.getByTestId('custom-photo-preview')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('custom-photo-gallery'));
    expect(await screen.findByTestId('custom-photo-open-failed')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('custom-cat-vegetables'));
    await fireEvent.press(screen.getByTestId('price-value'));
    await fireEvent.changeText(screen.getByTestId('price-typing'), '30');
    await fireEvent.press(screen.getByTestId('custom-item-save'));
    expect(d.save).toHaveBeenCalledWith(expect.objectContaining({ image_path: 'vendor-id/custom-1.jpg' }));
  });

  it('category + pack unit + description + photo', async () => {
    const d = deps();
    const onSaved = jest.fn();
    await renderUi(<CustomItemSheet visible initialName="Kokum" categories={categories} onClose={jest.fn()} onSaved={onSaved} deps={d} />, { mode: 'vendor' });
    expect(screen.getByTestId('custom-unit-pack')).toBeTruthy();
    expect(screen.getByTestId('custom-unit-box')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('custom-cat-herbs-others'));
    await fireEvent.press(screen.getByTestId('custom-unit-pack'));
    await fireEvent.changeText(screen.getByTestId('custom-item-description'), 'Dried kokum for solkadhi');
    await fireEvent.press(screen.getByTestId('price-value'));
    await fireEvent.changeText(screen.getByTestId('price-typing'), '45');
    await fireEvent.press(screen.getByTestId('custom-photo'));
    await waitFor(() => expect(d.upload).toHaveBeenCalledWith('file:///kokum.jpg'));
    expect(screen.getByTestId('custom-photo-preview')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('custom-item-save'));
    expect(d.save).toHaveBeenCalledWith({ name: 'Kokum', default_unit: 'pack', category_id: HERBS, description: 'Dried kokum for solkadhi', price: 45, image_path: 'vendor-id/custom-1.jpg' });
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(item));
  });

  it('photo is optional; camera denied and failed upload are explained', async () => {
    const d = deps({ takePhoto: jest.fn(async () => ({ kind: 'denied' as const })) });
    await renderUi(<CustomItemSheet visible initialName="Kokum" categories={categories} onClose={jest.fn()} onSaved={jest.fn()} deps={d} />, { mode: 'vendor' });
    await fireEvent.press(screen.getByTestId('custom-photo'));
    expect(await screen.findByTestId('custom-photo-denied')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('custom-cat-vegetables'));
    await fireEvent.press(screen.getByTestId('custom-item-save'));
    expect(screen.getByTestId('custom-price-error').props.children).toBe('Add a price');
    await fireEvent.press(screen.getByTestId('price-value'));
    await fireEvent.changeText(screen.getByTestId('price-typing'), '30');
    await fireEvent.press(screen.getByTestId('custom-item-save'));
    expect(d.save).toHaveBeenCalledWith({ name: 'Kokum', default_unit: 'kg', category_id: VEG, description: null, price: 30, image_path: null });

    const f = deps({ upload: jest.fn(async () => { throw new Error('net'); }) });
    await renderUi(<CustomItemSheet visible initialName="Kokum" categories={categories} onClose={jest.fn()} onSaved={jest.fn()} deps={f} />, { mode: 'vendor' });
    await fireEvent.press(screen.getByTestId('custom-photo'));
    expect(await screen.findByTestId('custom-photo-failed')).toBeTruthy();
  });

  it('categories failed to load: a clear message', async () => {
    await renderUi(<CustomItemSheet visible initialName="Kokum" categories={undefined} onClose={jest.fn()} onSaved={jest.fn()} deps={deps()} />);
    expect(screen.getByText("Couldn't load categories. Go back and try again.")).toBeTruthy();
  });
});
