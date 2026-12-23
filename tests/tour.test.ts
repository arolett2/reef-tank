// Does everything the tour's words point at exist: source files, corals, addresses, and words for what
// fish do?
import { describe, expect, test, vi } from 'vitest';
import { BUILD, buildAt } from '../src/backstage/build-up';
import type { SliderControl, Step } from '../src/backstage/step';
import { DOING, STEPS, addressOf, stepAtAddress } from '../src/backstage/words';
import { CORALS } from '../src/coral/species';
import { LAYERS } from '../src/render/stage';
import { homeReef } from '../src/tanks/home-reef';

// The list of corals brings the model loader along, which needs a browser. Nothing is loaded here.
vi.mock('../src/util/glb', () => ({}));

const sources = import.meta.glob('../src/**/*.ts', { query: '?raw', import: 'default', eager: true });

const standing = new Set<string>([homeReef.host, ...homeReef.corals].map(({ species }) => species));
const controls = STEPS.flatMap((step) => step.controls);

/** The corals a step shows: its seat, those to choose from, and those its sliders turn to. */
function coralsOf({ seat, controls }: Step): string[] {
  const corals: string[] = seat === 'outside' || seat === 'front' ? [] : [seat];
  for (const control of controls) {
    if (control.kind === 'choice' && control.id === 'where')
      corals.push(...control.options.map(([coral]) => coral));
    if (control.kind === 'slider' && control.coral) corals.push(control.coral);
  }
  return corals;
}

describe.each(STEPS.map((step) => [step.id, step] as const))('step %s', (_, step) => {
  test('names source files that exist', () => {
    expect(step.code.length).toBeGreaterThan(0);
    for (const [file] of step.code) expect(Object.keys(sources)).toContain(`../${file}`);
  });

  test('shows corals that are in the list and stand in the home reef', () => {
    for (const coral of coralsOf(step)) {
      expect(Object.keys(CORALS)).toContain(coral);
      expect(standing).toContain(coral);
    }
  });

  test('opens from its address', () => {
    expect(stepAtAddress(addressOf(step))).toBe(STEPS.indexOf(step));
  });
});

describe('addresses', () => {
  test('are different for every step, and can stand in an address as they are', () => {
    expect(new Set(STEPS.map(({ id }) => id)).size).toBe(STEPS.length);
    for (const { id } of STEPS) expect(encodeURIComponent(id)).toBe(id);
  });

  test('without a known step open the first one', () => {
    expect(stepAtAddress('#behind-the-scenes')).toBe(0);
    expect(stepAtAddress('#behind-the-scenes-nowhere')).toBe(0);
  });

  test('that ask for something else are left alone', () => {
    for (const hash of ['', '#', '#fish', '#behind-the-scenesfish']) expect(stepAtAddress(hash)).toBeNull();
  });
});

describe('controls', () => {
  test('start at a value they offer', () => {
    for (const control of controls) {
      if (control.kind === 'slider') {
        expect(control.start).toBeGreaterThanOrEqual(control.min);
        expect(control.start).toBeLessThanOrEqual(control.max);
      }
      if (control.kind === 'choice') {
        const values: string[] = control.options.map(([value]) => value);
        expect(values).toContain(control.start);
      }
    }
  });
});

describe('the last step', () => {
  const slider = controls.find(
    (control): control is SliderControl => control.kind === 'slider' && control.id === 'build',
  )!;

  test('has a slider that reaches every stop', () => {
    expect(slider.min).toBe(0);
    expect(slider.max).toBe(BUILD.length - 1);
    expect(slider.steps).toBe(BUILD.length - 1);
  });

  test('ends with the finished tank', () => {
    const { look, mirrors } = buildAt(slider.max);
    expect({ ...LAYERS, ...look }).toEqual(LAYERS);
    expect(mirrors).toBe(true);
  });
});

test('there are words for everything a fish can be doing', () => {
  const states = new Set<string>();
  for (const [path, source] of Object.entries(sources)) {
    if (!path.startsWith('../src/fish/')) continue;
    // `state = 'graze'`, and also `state = tired ? 'pause' : 'cruise'`
    for (const [, value] of (source as string).matchAll(/\bstate = ([^;]*);/g))
      for (const [, name] of value.matchAll(/'(\w+)'/g)) states.add(name);
  }
  expect(states).toContain('start');
  expect(states).toContain('graze');
  expect([...states].filter((state) => !(state in DOING))).toEqual([]);
});
