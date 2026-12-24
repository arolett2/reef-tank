// The row of buttons: is there one for every light, and does it show which light is on?
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { buildUI } from '../src/app/ui';
import type { LeanIn } from '../src/controls';
import { LIGHTS, type Light, type LightId } from '../src/render/lights';

/** As much of an HTML element as the buttons use. */
class FakeElement {
  textContent = '';
  onclick: (() => void) | null = null;
  readonly children: FakeElement[] = [];
  readonly attributes = new Map<string, string>();
  readonly style = {};
  readonly classList = { add() {}, remove() {} };
  append(...added: FakeElement[]) {
    this.children.push(...added);
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }
  /** Everything inside it, at any depth. */
  all(): FakeElement[] {
    return this.children.flatMap((child) => [child, ...child.all()]);
  }
}

const lights = Object.entries<Light>(LIGHTS) as [LightId, Light][];
const setLight = vi.fn();
let body: FakeElement;
let ui: ReturnType<typeof buildUI>;

const buttonFor = (label: string) => body.all().find(({ textContent }) => textContent === label);
const isPressed = (label: string) => buttonFor(label)?.attributes.get('aria-pressed') === 'true';

beforeEach(() => {
  vi.useFakeTimers();
  body = new FakeElement();
  vi.stubGlobal('document', { body, head: new FakeElement(), createElement: () => new FakeElement() });
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('addEventListener', () => {});
  setLight.mockClear();
  const lean = { spots: [] } as unknown as LeanIn;
  ui = buildUI({ lean, start: lights[0][0], setLight, feed() {}, backstage() {} });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test.each(lights)('light %s has a button that asks for it', (id, { label }) => {
  buttonFor(label)?.onclick?.();
  expect(setLight.mock.calls).toEqual([[id]]);
});

test.each(lights)('light %s, once on, has the only pressed button', (id, { label }) => {
  ui.markLight(id);
  const pressed = lights.filter(([, light]) => isPressed(light.label));
  expect(pressed.map(([, light]) => light.label)).toEqual([label]);
});
