import { screen } from '@testing-library/react-native';
import { renderUi } from '../src/test/render';
import { Banner, Snackbar, TextInput } from '../src/ui';
import { performReveal, revealTarget, ScrollRevealProvider } from '../src/ui/ScrollReveal';

describe('revealTarget (owner fix 2026-12-06: messages come into view)', () => {
  const viewport = { y: 100, h: 600 }; // visible area 124..676 with the 24 dp margin
  it('returns null when the message is already visible', () => {
    expect(revealTarget({ y: 300, h: 60 }, viewport, 400)).toBeNull();
  });
  it('scrolls up to a message above the visible area', () => {
    // message top at window y 20 → 80 above the viewport top; keep a 24 dp margin
    expect(revealTarget({ y: 20, h: 60 }, viewport, 400)).toBe(400 - 80 - 24);
  });
  it('scrolls down to a message below the visible area', () => {
    // bottom at 900 vs viewport bottom 700 → 200 + margin
    expect(revealTarget({ y: 840, h: 60 }, viewport, 0)).toBe(224);
  });
  it('never scrolls above the top', () => {
    expect(revealTarget({ y: 50, h: 40 }, viewport, 10)).toBe(0);
  });
  it('aligns a message taller than the viewport to its top', () => {
    expect(revealTarget({ y: 900, h: 800 }, viewport, 0)).toBe(900 - 100 - 24);
  });
});

describe('performReveal', () => {
  it('measures both and scrolls when the message is out of view', () => {
    const scrollTo = jest.fn();
    const node = { measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => cb(0, 900, 300, 50) };
    const scroll = { scrollTo, measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => cb(0, 100, 360, 600) };
    performReveal(node, scroll, 0);
    expect(scrollTo).toHaveBeenCalledWith({ y: 274, animated: true });
  });
  it('does nothing when visible or when refs are missing', () => {
    const scrollTo = jest.fn();
    const node = { measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => cb(0, 300, 300, 50) };
    performReveal(node, { scrollTo, measureInWindow: (cb) => cb(0, 100, 360, 600) }, 0);
    performReveal(null, null, 0);
    expect(scrollTo).not.toHaveBeenCalled();
  });
});

describe('feedback components ask to be revealed', () => {
  const ctx = () => ({ reveal: jest.fn() });
  it('an error banner reveals itself; an info banner does not unless asked', async () => {
    const c = ctx();
    await renderUi(
      <ScrollRevealProvider value={c}>
        <Banner kind="error" message="Ramesh doesn't have these items today." />
        <Banner kind="info" message="Static note" />
      </ScrollRevealProvider>,
    );
    expect(screen.getByText("Ramesh doesn't have these items today.")).toBeTruthy();
    expect(c.reveal).toHaveBeenCalledTimes(1);
    const c2 = ctx();
    await renderUi(
      <ScrollRevealProvider value={c2}>
        <Banner kind="pending" message="Waiting" reveal />
      </ScrollRevealProvider>,
    );
    expect(c2.reveal).toHaveBeenCalledTimes(1);
  });
  it('a snackbar always reveals itself, again when its message changes', async () => {
    const c = ctx();
    const r = await renderUi(
      <ScrollRevealProvider value={c}>
        <Snackbar message="Saved" />
      </ScrollRevealProvider>,
    );
    expect(c.reveal).toHaveBeenCalledTimes(1);
    await r.rerender(
      <ScrollRevealProvider value={c}>
        <Snackbar message="Saved again" />
      </ScrollRevealProvider>,
    );
    expect(c.reveal).toHaveBeenCalledTimes(2);
  });
  it('a field reveals itself when its error appears', async () => {
    const c = ctx();
    const r = await renderUi(
      <ScrollRevealProvider value={c}>
        <TextInput label="Note" value="" error={null} />
      </ScrollRevealProvider>,
    );
    expect(c.reveal).not.toHaveBeenCalled();
    await r.rerender(
      <ScrollRevealProvider value={c}>
        <TextInput label="Note" value="" error="Please write a reply" />
      </ScrollRevealProvider>,
    );
    expect(c.reveal).toHaveBeenCalledTimes(1);
  });
});
