// The lamps: can every setting be shown, and do they follow the size of the tank?
import { describe, expect, test } from 'vitest';
import { MIXES, resolveMix, type Setting } from '../src/render/reef-light';
import { ReefLights } from '../src/render/water';
import { TANKS } from '../src/tanks';
import type { TankDefinition } from '../src/tanks/definition';

describe.each(Object.entries<Setting>(MIXES))('lamp setting %s', (_, setting) => {
  test('gives colours that a screen can show', () => {
    const { rgb, band, lost } = resolveMix(setting);
    for (const value of [...rgb.toArray(), ...band.toArray(), ...lost.toArray()]) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(Infinity);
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
