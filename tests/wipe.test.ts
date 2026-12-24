// Moving the tour's before/after line with the arrow keys.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { buildWipe } from '../src/backstage/wipe';
import { split } from '../src/render/stage';

/** As much of an HTML element as the line touches. */
const fakeElement = () => ({
  style: { setProperty: () => {} },
  classList: { toggle: () => {} },
  setAttribute: () => {},
  append: () => {},
});
beforeEach(() => {
  vi.stubGlobal('document', { createElement: fakeElement });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** Presses a key on a line in the middle. Returns where the line is then, and if the browser gets the key. */
function press(key: string, held = {}) {
  const { line, moveTo } = buildWipe({ clientWidth: 1000 } as HTMLElement);
  moveTo(0.5);
  const event = Object.assign(new Event('keydown', { cancelable: true }), { key, ...held });
  line.onkeydown!(event as KeyboardEvent);
  return { share: split.value, isLeftToBrowser: !event.defaultPrevented };
}

test('the arrow keys move the line', () => {
  expect(press('ArrowLeft').share).toBeLessThan(0.5);
  const { share, isLeftToBrowser } = press('ArrowRight');
  expect(share).toBeGreaterThan(0.5);
  expect(isLeftToBrowser).toBe(false);
});

test.each(['ctrlKey', 'altKey', 'metaKey'])('leaves arrow keys pressed with %s to the browser', (held) => {
  expect(press('ArrowLeft', { [held]: true })).toEqual({ share: 0.5, isLeftToBrowser: true });
});
