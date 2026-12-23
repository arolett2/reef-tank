import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { bendRay } from '../src/controls';
import { apparentDepth } from '../src/render/glass';

describe('looking through the glass', () => {
  it('a mouse ray lands on the point that is drawn there', () => {
    for (const [ex, ey, ez] of [
      [0.1, 0.3, 0.5],
      [-0.4, 0.2, 0.06],
      [0, 0.34, 1.45],
    ])
      for (const [px, py, pz] of [
        [0.35, 0.1, -0.45],
        [-0.2, 0.4, -0.05],
        [0.05, 0.2, -0.2],
      ]) {
        const r = Math.hypot(px - ex, py - ey),
          { z } = apparentDepth(-pz, r, ez);
        const dir = new THREE.Vector3(px - ex, py - ey, -z - ez).normalize(),
          b = bendRay(new THREE.Vector3(ex, ey, ez), dir);
        const hit = b.origin.addScaledVector(b.dir, pz / b.dir.z);
        expect(Math.hypot(hit.x - px, hit.y - py)).toBeLessThan(2e-4);
      }
  });
  it('things look about a quarter nearer straight on', () =>
    expect(apparentDepth(0.4, 0, 1).z / 0.4).toBeCloseTo(1 / 1.339, 4));
});
