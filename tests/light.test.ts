// The light: can every light in the list be shown, chosen and faded to, and do the lamps follow the size
// of the tank?
import { describe, expect, test, vi } from 'vitest';
import { LIGHTS, type Light, type LightId, type Setting } from '../src/render/lights';
import { resolveMix } from '../src/render/reef-light';
import { ReefLights } from '../src/render/water';
import { TANKS } from '../src/tanks';
import type { TankDefinition } from '../src/tanks/definition';

const allLights = Object.entries<Light>(LIGHTS);
const lightIds = Object.keys(LIGHTS) as LightId[];

describe.each(allLights)('light %s', (id, { setting }) => {
  test('has a name that can stand in an address as it is', () => {
    expect(encodeURIComponent(id)).toBe(id);
  });

  test('gives colours that a screen can show', () => {
    const { rgb, band, lost } = resolveMix(setting);
    for (const value of [...rgb.toArray(), ...band.toArray(), ...lost.toArray()]) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(Infinity);
    }
  });
});

describe('fades', () => {
  const pairs = lightIds.flatMap((from) => lightIds.map((to) => [from, to] as const));

  test.each(pairs)('from %s to %s pass through what lies between, and arrive', (from, to) => {
    const { size, lamp } = TANKS.home;
    const reef = new ReefLights(size, lamp);
    const start: Setting = LIGHTS[from].setting;
    const end: Setting = LIGHTS[to].setting;
    const setMix = vi.spyOn(reef, 'setMix');
    reef.setMix(start);
    reef.fadeTo(to, 4);
    for (let second = 0; second < 5; second++) reef.step(1);
    const seen = setMix.mock.calls.map(([setting]) => setting);

    expect(seen.at(-1)).toEqual(end);
    const halfway = seen[2]; // seen[0] is the start itself
    for (const key of Object.keys(end) as (keyof Setting)[]) {
      const [low, high] = [start[key], end[key]].sort((a, b) => a - b);
      if (low === high) expect(halfway[key]).toBeCloseTo(low, 9);
      else {
        expect(halfway[key]).toBeGreaterThan(low);
        expect(halfway[key]).toBeLessThan(high);
      }
    }
  });
});

describe.each(Object.entries<TankDefinition>(TANKS))('lamps over tank %s', (_, { size, lamp }) => {
  const { lamps, atlasTexture } = new ReefLights(size, lamp);

  test('hang above the water, in the order of the list', () => {
    expect(lamps.map(({ position }) => position.x)).toEqual(lamp.xs);
    for (const { position } of lamps) {
      expect(position.y).toBeGreaterThan(size.water);
      expect(position.z).toBeLessThan(0);
      expect(position.z).toBeGreaterThan(-size.depth);
    }
  });

  test('cast shadows from the surface down to the floor', () => {
    for (const { position, shadow } of lamps) {
      expect(position.y - shadow.camera.near).toBeGreaterThan(size.water);
      expect(position.y - shadow.camera.far).toBeLessThan(0);
    }
  });

  test('each have a column of the ripple picture', () => {
    expect((atlasTexture.image as { width: number }).width).toBe(512 * lamp.xs.length);
  });
});

test('the home reef keeps the shadow range it was tuned with', () => {
  const { size, lamp } = TANKS.home;
  for (const { shadow } of new ReefLights(size, lamp).lamps) {
    expect(shadow.camera.near).toBe(0.24);
    expect(shadow.camera.far).toBe(0.95);
  }
});

test('a lamp of twice the strength is twice as bright', () => {
  const { size, lamp } = TANKS.home;
  const [usual] = new ReefLights(size, lamp).lamps;
  const [strong] = new ReefLights(size, { ...lamp, strength: 2 }).lamps;
  expect(strong.intensity).toBeCloseTo(2 * usual.intensity, 9);
});
