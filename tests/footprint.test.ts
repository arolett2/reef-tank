// Does the sand know how high it lies, and where the things that stand in it pass through its surface?
import * as THREE from 'three/webgpu';
import { describe, expect, test } from 'vitest';
import { VIEWER } from '../src/render/layers';
import { findFootprint } from '../src/scene/footprint';
import { readHeights } from '../src/scene/sand-height';

/** Radius of the ball that stands in the sand here, in metres. */
const RADIUS = 0.03;

/** A bed of 20 by 10 cm that climbs `slope` metres for each metre along x. */
function bed(slope: number) {
  const net = new THREE.PlaneGeometry(0.2, 0.1, 40, 20).rotateX(-Math.PI / 2);
  const position = net.getAttribute('position');
  for (let i = 0; i < position.count; i++) position.setY(i, position.getX(i) * slope);
  return net;
}

/** A ball whose middle lies in flat sand at x = 0.01, z = 0.02. */
function ball() {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 128, 64));
  mesh.position.set(0.01, 0, 0.02);
  return mesh;
}
const flat = () => 0;

describe('the height of the sand', () => {
  test('is blended between the corners, in whatever order they come', () => {
    const net = bed(0.3);
    const heightAt = readHeights(net);
    expect(heightAt(0.0123, -0.0077)).toBeCloseTo(0.0123 * 0.3, 6);
    const corners = net.getAttribute('position').array;
    const turnedRound = Array.from({ length: corners.length }, (_, i) => {
      const corner = corners.length / 3 - 1 - Math.floor(i / 3);
      return corners[corner * 3 + (i % 3)];
    });
    net.setAttribute('position', new THREE.Float32BufferAttribute(turnedRound, 3));
    expect(readHeights(net)(0.0123, -0.0077)).toBeCloseTo(0.0123 * 0.3, 6);
  });

  test('stays that of the edge beyond the edge', () => {
    expect(readHeights(bed(0.3))(5, 0)).toBeCloseTo(0.03, 6);
  });

  test('follows when sand is heaped on it', () => {
    const net = bed(0);
    const heightAt = readHeights(net);
    net.translate(0, 0.004, 0);
    expect(heightAt(0, 0)).toBeCloseTo(0.004, 6);
  });
});

describe('the footprint', () => {
  test('is the line on which a model passes through the sand', () => {
    const { points, distance } = findFootprint([ball()], flat);
    expect(points.length).toBeGreaterThan(40);
    for (const { x, z, outward } of points) {
      expect(Math.hypot(x - 0.01, z - 0.02)).toBeCloseTo(RADIUS, 3);
      expect(Math.cos(outward - Math.atan2(z - 0.02, x - 0.01))).toBeCloseTo(1, 3);
    }
    expect(distance(0.01 + RADIUS + 0.01, 0.02)).toBeCloseTo(0.01, 3);
    expect(distance(1, 0)).toBe(Infinity);
  });

  test('lies higher up, and is smaller, where more sand is heaped', () => {
    const { points } = findFootprint([ball()], () => 0.02);
    const widest = Math.max(...points.map(({ x, z }) => Math.hypot(x - 0.01, z - 0.02)));
    expect(widest).toBeLessThan(RADIUS * 0.85);
  });

  test('leaves out the full model, which arrives at no fixed moment', () => {
    const full = ball();
    full.layers.set(VIEWER);
    expect(findFootprint([full], flat).points).toEqual([]);
  });
});
