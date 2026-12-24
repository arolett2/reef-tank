// The small things on a stony coral, seen by a made-up camera: do polyps and cups come and go with the
// eye? How the view itself is measured is tested in coral.test.ts.
import * as THREE from 'three/webgpu';
import { storage, vec3 } from 'three/tsl';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { cupField, type Cups } from '../src/coral/cups';
import { polypField } from '../src/coral/polyps';
import type { TableReader } from '../src/util/blob';
import type { Arriving } from '../src/util/detail';
import type { ShaderNode } from '../src/render/tsl';

// The cups bring the model loader along, which needs a browser. Nothing is loaded here.
vi.mock('../src/util/glb', () => ({}));

/** Height of the window, in pixels. */
const WINDOW = 1000;
/** Of the camera, in degrees. */
const LENS = 30;
/** Models of a cup: six full ones, then the light version of each. */
const CUP_MODELS = 12;
const FIRST_LIGHT = 6;

beforeEach(() => {
  vi.stubGlobal('innerWidth', WINDOW);
  vi.stubGlobal('innerHeight', WINDOW);
  vi.stubGlobal('devicePixelRatio', 1);
});

/** A coral in the middle of the tank, at this scale. */
function coralAt(scale: number) {
  const coral = new THREE.Group();
  coral.scale.setScalar(scale);
  coral.updateMatrixWorld(true);
  return coral;
}

/** An eye this many metres in front of the coral, looking straight at it. */
function eyeAt(distance: number) {
  const camera = new THREE.PerspectiveCamera(LENS, 1);
  camera.position.z = distance;
  camera.updateMatrixWorld(true);
  return camera;
}

/** How many copies of each mesh on the coral are drawn. */
const drawn = (coral: THREE.Group) =>
  (coral.children as THREE.InstancedMesh[]).map((mesh) => (mesh.visible ? mesh.count : 0));

/** Tables that have arrived. */
const here = (tables: Record<string, Float32Array>): Arriving<TableReader> => ({
  whenHere: (use) => use((name) => tables[name]),
});

/** Two polyps, one facing the eye and one turned away. */
function growPolyps(coral: THREE.Group) {
  const towards = [0, 0, 0, 0.0006, 0, 0, 1, 0.3];
  const away = [0, 0, 0, 0.0006, 0, 0, -1, 0.6];
  const look = { color: vec3(1), glow: vec3(0), tissue: vec3(1) };
  return polypField(here({ polyps: new Float32Array([...towards, ...away]) }), coral, look);
}

/** One cup of the first kind, facing the eye. */
function growCup(coral: THREE.Group) {
  const rows = new Float32Array(20);
  rows[3] = 1; // size
  rows[6] = 1; // faces the eye
  rows[9] = 1; // its tip is up
  const shape = () => {
    const geometry = new THREE.BoxGeometry(0.0014, 0.001, 0.0014);
    const { count } = geometry.getAttribute('position');
    return geometry.setAttribute('mask', new THREE.BufferAttribute(new Float32Array(count * 4), 4));
  };
  const cups: Cups = {
    rows,
    count: 1,
    store: storage(new THREE.StorageBufferAttribute(rows, 4), 'vec4', 5) as ShaderNode,
    tables: here({}),
    skinY: 0.15,
    bend: { radialRadius: 1.9, axialRadius: 1.3 },
    normals: new THREE.Texture(),
    models: Array.from({ length: CUP_MODELS }, shape),
  };
  return cupField(cups, coral, () => new THREE.MeshStandardNodeMaterial());
}

describe.each([
  ['polyps', growPolyps],
  ['cups', growCup],
])('%s', (_name, grow) => {
  test('come back to an eye that has not moved while they were hidden', () => {
    const coral = coralAt(1);
    const field = grow(coral);
    const eye = eyeAt(0.05);
    const total = () => drawn(coral).reduce((sum, count) => sum + count);

    field.update(eye);
    expect(total()).toBe(1);
    field.hide();
    expect(total()).toBe(0);
    field.update(eye);
    expect(total()).toBe(1);
  });

  test('are not drawn from afar', () => {
    const coral = coralAt(1);
    grow(coral).update(eyeAt(0.7));
    expect(drawn(coral).every((count) => count === 0)).toBe(true);
  });
});

test.each([0.5, 1, 2])('on a coral at scale %d a cup gets the full model at 20 pixels', (scale) => {
  const coral = coralAt(scale);
  const field = growCup(coral);
  /** From where the cup, 1.4 mm wide on a coral at scale 1, covers this many pixels. */
  const eyeAtPixels = (pixels: number) => {
    const pictureAtOneMetre = 2 * Math.tan((LENS * Math.PI) / 360);
    return eyeAt((0.0014 * scale * WINDOW) / (pictureAtOneMetre * pixels));
  };

  field.update(eyeAtPixels(22));
  expect(drawn(coral)[0]).toBe(1);
  field.update(eyeAtPixels(18));
  expect(drawn(coral)[0]).toBe(0);
  expect(drawn(coral)[FIRST_LIGHT]).toBe(1);
});
