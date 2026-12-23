import { expect, test } from 'vitest';
import { profileRadius, tentacleGeometry } from '../src/coral/tentacle';
test('profile is closed at the end, tapers to a soft neck, and swells only slightly at the tip', () => {
  const r = Array.from({ length: 501 }, (_, i) => profileRadius(i / 500));
  expect(r[500]).toBe(0);
  const neck = Math.min(...r.slice(0, 480)),
    tip = Math.max(...r.slice(430));
  expect(tip / neck).toBeGreaterThan(1.1);
  expect(tip / neck).toBeLessThan(1.35);
  expect(Math.max(...r)).toBeLessThan(2);
});
test('normals point outward on the shaft and forward at the end', () => {
  const p = tentacleGeometry().getAttribute('profile');
  expect(p.getW(p.count - 1)).toBeCloseTo(Math.PI / 2, 5);
  for (let i = 0; i < p.count; i++) expect(Math.abs(p.getW(i))).toBeLessThanOrEqual(Math.PI / 2 + 1e-6);
});
