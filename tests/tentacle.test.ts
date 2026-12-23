/** The outline of a torch coral tentacle and the normals of its tube. */
import { expect, test } from 'vitest';
import { profileRadius, tentacleGeometry } from '../src/coral/tentacle';

test('profile is closed at the end, tapers to a soft neck, and swells only slightly at the tip', () => {
  const radii = Array.from({ length: 501 }, (_, i) => profileRadius(i / 500));
  expect(radii[500]).toBe(0);
  const neck = Math.min(...radii.slice(0, 480));
  const tip = Math.max(...radii.slice(430));
  expect(tip / neck).toBeGreaterThan(1.1);
  expect(tip / neck).toBeLessThan(1.35);
  expect(Math.max(...radii)).toBeLessThan(2);
});

test('normals point outward on the shaft and forward at the end', () => {
  const profile = tentacleGeometry().getAttribute('profile');
  const tilt = (i: number) => profile.getW(i);
  expect(tilt(profile.count - 1)).toBeCloseTo(Math.PI / 2, 5);
  for (let i = 0; i < profile.count; i++) expect(Math.abs(tilt(i))).toBeLessThanOrEqual(Math.PI / 2 + 1e-6);
});
