import { expect, test } from 'vitest';
import { profileRadius, tentacleGeometry } from '../src/coral/tentacle';
test('profile is closed at the end, has a soft neck, and its knob is the widest part', () => {
  const r = Array.from({ length: 501 }, (_, i) => profileRadius(i / 500));
  expect(r[500]).toBe(0); expect(Math.max(...r)).toBeCloseTo(2.62, 2); expect(Math.min(...r.slice(0, 480))).toBeGreaterThan(0.95);
});
test('normals point outward on the shaft and forward at the end', () => {
  const p = tentacleGeometry().getAttribute('profile'); expect(p.getW(p.count - 1)).toBeCloseTo(Math.PI / 2, 5);
  for (let i = 0; i < p.count; i++) expect(Math.abs(p.getW(i))).toBeLessThanOrEqual(Math.PI / 2 + 1e-6);
});
