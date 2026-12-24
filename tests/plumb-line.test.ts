// Looking straight down through the index must give what three.js finds by testing every triangle.
import * as THREE from 'three/webgpu';
import { expect, test } from 'vitest';
import { plumbLine } from '../src/scene/plumb-line';
import { randomShares } from '../src/util/random';

const material = new THREE.MeshBasicMaterial();

/** A crumpled ball, turned and stretched, with overhangs. */
function boulder(x: number, z: number) {
  const shape = new THREE.TorusKnotGeometry(0.06, 0.025, 120, 16);
  const mesh = new THREE.Mesh(shape, material);
  mesh.position.set(x, 0.12, z);
  mesh.rotation.set(0.4, 1.1, 0.2);
  mesh.scale.set(1, 1.3, 0.8);
  mesh.updateMatrixWorld(true);
  return mesh;
}

function floor() {
  const shape = new THREE.PlaneGeometry(0.6, 0.6, 30, 30).rotateX(-Math.PI / 2);
  return new THREE.Mesh(shape.toNonIndexed(), material);
}

test('finds the same surface as testing every triangle', () => {
  const meshes = [floor(), boulder(-0.05, 0)];
  const look = plumbLine(meshes);
  const ray = new THREE.Raycaster();
  const random = randomShares(7);
  const compare = () => {
    let hits = 0;
    for (let i = 0; i < 400; i++) {
      const from = new THREE.Vector3(random() * 0.7 - 0.35, 0.05 + random() * 0.3, random() * 0.7 - 0.35);
      ray.set(from, new THREE.Vector3(0, -1, 0));
      const expected = ray.intersectObjects(meshes, false)[0];
      const found = look(from);
      expect(found?.point.y).toBe(expected?.point.y);
      if (!expected || !found) continue;
      hits++;
      const normal = expected.face!.normal.clone().transformDirection(expected.object.matrixWorld);
      expect(found.normal.distanceTo(normal)).toBeLessThan(1e-9);
    }
    expect(hits).toBeGreaterThan(200);
  };
  compare();

  // The sand is heaped after the first question, and another rock is set down.
  const sand = meshes[0].geometry.getAttribute('position');
  for (let i = 0; i < sand.count; i++) sand.setY(i, 0.03 * Math.sin(sand.getX(i) * 20));
  meshes[0].geometry.computeBoundingSphere();
  meshes[0].geometry.computeBoundingBox();
  meshes.push(boulder(0.12, 0.05));
  compare();
});
