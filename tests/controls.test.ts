import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { bendRay } from '../src/controls';
import { apparentDepth } from '../src/render/glass';

const EYES = [
  [0.1, 0.3, 0.5],
  [-0.4, 0.2, 0.06],
  [0, 0.34, 1.45],
];
const POINTS = [
  [0.35, 0.1, -0.45],
  [-0.2, 0.4, -0.05],
  [0.05, 0.2, -0.2],
];

describe('looking through the glass', () => {
  it('a mouse ray lands on the point that is drawn there', () => {
    for (const [eyeX, eyeY, eyeZ] of EYES)
      for (const [x, y, z] of POINTS) {
        const sideways = Math.hypot(x - eyeX, y - eyeY);
        const drawnDepth = apparentDepth(-z, sideways, eyeZ).z;
        const towards = new THREE.Vector3(x - eyeX, y - eyeY, -drawnDepth - eyeZ).normalize();
        const { origin, dir } = bendRay(new THREE.Vector3(eyeX, eyeY, eyeZ), towards);
        const hit = origin.addScaledVector(dir, z / dir.z);
        expect(Math.hypot(hit.x - x, hit.y - y)).toBeLessThan(2e-4);
      }
  });

  it('things look about a quarter nearer straight on', () =>
    expect(apparentDepth(0.4, 0, 1).z / 0.4).toBeCloseTo(1 / 1.339, 4));
});
