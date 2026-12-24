// The corals without a graphics card: do all species have their files, can one species stand in many
// places, and what is seen of a coral from close up?
import * as THREE from 'three/webgpu';
import { vec3 } from 'three/tsl';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { drape } from '../src/coral/drape';
import { NearView } from '../src/coral/near-view';
import { soft } from '../src/coral/soft';
import { stony } from '../src/coral/stony';
import { CORALS } from '../src/coral/species';
import type { CoralSpecies } from '../src/coral/species/species';
import { ReefLights } from '../src/render/water';
import type { TankContext } from '../src/scene/part';
import { homeReef } from '../src/tanks/home-reef';

/** The addresses of all files in public/assets, and what the .json files among them say. */
const files = import.meta.glob('../public/assets/**');
const texts = import.meta.glob<string>('../public/assets/**/*.json', { query: '?raw', import: 'default' });

/** Every file the corals ask for during one test, in order. */
const asked: string[] = [];
/** The same for all tests so far. */
const everAsked = new Set<string>();

/** Notes the address, and fails as the browser would if there is no such file. */
function ask(url: string) {
  asked.push(url);
  everAsked.add(url);
  if (!(`../public/${url}` in files)) throw new Error(`${url} is missing`);
}

/** Answers for a .json file with its text, and for the .bin file beside it with as many zeros as it needs. */
async function answer(url: string) {
  ask(url);
  const text = await texts[`../public/${url.replace(/bin$/, 'json')}`]();
  if (url.endsWith('.json')) return new Response(text);
  const { layout } = JSON.parse(text) as { layout: Record<string, { offset: number; shape: number[] }> };
  const ends = Object.values(layout).map(({ offset, shape }) => offset + 4 * shape.reduce((a, b) => a * b));
  return new Response(new ArrayBuffer(Math.max(...ends)));
}

/** A 4 cm slab with every attribute that the coral models carry. */
function slab() {
  const geometry = new THREE.BoxGeometry(0.04, 0.01, 0.04, 8, 1, 8);
  const { count } = geometry.getAttribute('position');
  for (const name of ['mask', 'color_1'])
    geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * 4), 4));
  return geometry;
}

// Models and pictures need a browser to be unpacked, so a slab stands for each of them here.
vi.mock('../src/util/glb', () => {
  const piece = () => ({ name: '', geometry: slab(), map: null, normalMap: null });
  return {
    loadPieces: async (url: string) => {
      ask(url);
      return [piece()];
    },
    loadPair: async (base: string) => {
      ask(`${base}-mid.glb`);
      ask(`${base}.glb`);
      const light = piece();
      return { mid: light, close: { ...light }, whenFull: () => {} };
    },
  };
});
vi.mock('../src/util/picture', () => ({
  loadPicture: async (url: string) => {
    ask(url);
    return new THREE.Texture();
  },
}));
vi.stubGlobal('fetch', answer);

const context: TankContext = {
  size: homeReef.size,
  renderer: { compute() {} } as unknown as THREE.WebGPURenderer,
  lights: new ReefLights(homeReef.size, homeReef.lamp),
  startTime: 0,
};
const seatAt = (x: number) => ({ at: new THREE.Vector3(x, 0.1, -0.2), turn: new THREE.Euler() });
const flatRock = () => 0.1;

beforeEach(() => {
  asked.length = 0;
});

describe.each(Object.entries<CoralSpecies>(CORALS))('%s', (_key, species) => {
  test('has its files, asks for each once, and can be planted twice', async () => {
    const model = await species.load(context);
    const first = await model.plant(seatAt(-0.1), 1, flatRock);
    const second = await model.plant(seatAt(0.2), 1, flatRock);
    // Nothing is asked for if an earlier species uses the same folder.
    expect(asked).toEqual([...new Set(asked)]);
    expect(first.object).not.toBe(second.object);
    expect(second.object.position.x - first.object.position.x).toBeCloseTo(0.3, 9);
    expect(second.centre.x - first.centre.x).toBeCloseTo(0.3, 6);
    expect(second.solids).toHaveLength(first.solids.length);
  });
});

test('every coral with a folder of its own name takes its files from there', () => {
  const isUsed = (key: string) => [...everAsked].some((url) => url.startsWith(`assets/${key}/`));
  const hasFolder = (key: string) =>
    Object.keys(files).some((path) => path.startsWith(`../public/assets/${key}/`));
  const withFolder = Object.keys(CORALS).filter(hasFolder);
  expect(withFolder).toContain('torch');
  expect(withFolder.filter((key) => !isUsed(key))).toEqual([]);
});

test('a new colour of a coral shares the files of the first', async () => {
  const kinds = [CORALS.hyacinthus, CORALS.zoanthid];
  await Promise.all(kinds.map((species) => species.load(context)));
  asked.length = 0;
  const white: [number, number, number] = [0.8, 0.8, 0.8];
  const skin = { body: white, edge: white, valley: white, tissue: white };
  const colours = () => ({ color: vec3(...white), glow: vec3(0), tissue: vec3(...white) });
  await stony('hyacinthus', { ...skin, cups: true })(context);
  await soft('zoanthid', { colours, sway: 0.02, shutsAtNight: { least: 0.5 } })(context);
  expect(asked).toEqual([]);
});

describe('draping', () => {
  /** The slab as a mat: no point belongs to a polyp, so all of them follow the rock. */
  const mat = () => {
    const shape = slab();
    const { count } = shape.getAttribute('position');
    return shape.setAttribute('home', new THREE.BufferAttribute(new Float32Array(count * 4), 4));
  };
  const numbers = (shape: THREE.BufferGeometry, name: string) => [...shape.getAttribute(name).array];
  const heights = (shape: THREE.BufferGeometry) => numbers(shape, 'position').filter((_, i) => i % 3 === 1);

  test('two colonies of one shape follow the rock each in its own place', () => {
    const shape = mat();
    const before = numbers(shape, 'position');
    const higher = drape(shape, seatAt(0), 1, () => 0.105)(shape);
    const lower = drape(shape, seatAt(0), 1, () => 0.09)(shape);
    expect(numbers(shape, 'position')).toEqual(before);
    heights(shape).forEach((height, i) => {
      expect(heights(higher)[i]).toBeCloseTo(height + 0.005, 6);
      expect(heights(lower)[i]).toBeCloseTo(height - 0.01, 6);
    });
  });

  test('on a slope the mat tilts, but a polyp is lifted as a whole', () => {
    const slope = (x: number) => 0.1 + x * 0.2;
    const shape = mat();
    /** First corner of the mat's top side that lies at this x, in its middle row. */
    const cornerAt = (x: number) =>
      numbers(shape, 'normal').findIndex((_, i) => {
        const position = shape.getAttribute('position');
        const isTop = shape.getAttribute('normal').getY(i) === 1;
        return isTop && Math.abs(position.getX(i) - x) < 1e-6 && Math.abs(position.getZ(i)) < 1e-6;
      });
    const onMat = cornerAt(-0.005);
    const onPolyp = cornerAt(0.005);
    shape.getAttribute('home').setXYZW(onPolyp, 0, 0, 0, 1); // its middle is at x = 0
    const laid = drape(shape, seatAt(0), 1, slope)(shape);
    expect(laid.getAttribute('normal').getX(onMat)).toBeCloseTo(-0.196, 2);
    expect(laid.getAttribute('normal').getX(onPolyp)).toBe(0);
    expect(laid.getAttribute('position').getY(onMat)).toBeCloseTo(0.004, 4);
    expect(laid.getAttribute('position').getY(onPolyp)).toBeCloseTo(0.005, 4);
  });

  test('a mat reaches down only so far where the rock falls away', () => {
    const shape = mat();
    const laid = drape(shape, seatAt(0), 1, () => -1)(shape);
    expect(heights(laid)[0]).toBeCloseTo(heights(shape)[0] - 0.03, 6);
  });
});

describe('the near view', () => {
  /** A coral at half size, 20 cm in front of an eye that looks straight at it. */
  const lookAtCoral = () => {
    const coral = new THREE.Group();
    coral.position.set(0.1, 0, -0.2);
    coral.scale.setScalar(0.5);
    coral.updateMatrixWorld(true);
    const camera = new THREE.PerspectiveCamera(30, 1.5);
    camera.position.set(0.1, 0, 0);
    camera.updateMatrixWorld(true);
    return { camera, nearView: new NearView(coral) };
  };
  /** One row of baked data: a point on the coral and the way it faces. */
  const row = (x: number, facing: number) => new Float32Array([x, 0, 0, 1, 0, 0, facing, 0]);

  test('measures in the space of the coral', () => {
    const { camera, nearView } = lookAtCoral();
    nearView.follow(camera);
    expect(nearView.inCoral(0.2)).toBeCloseTo(0.4, 6);
    expect(nearView.distanceTo(row(0, 1), 0, -0.1)).toBeCloseTo(0.4, 6);
  });

  test('leaves out what faces away or lies beside the picture', () => {
    const { camera, nearView } = lookAtCoral();
    nearView.follow(camera);
    expect(nearView.distanceTo(row(0, -1), 0, -0.1)).toBe(Infinity);
    expect(nearView.distanceTo(row(1, 1), 0, -0.1)).toBe(Infinity);
  });

  test('looks again only after a noticeable change, or when told to forget', () => {
    const { camera, nearView } = lookAtCoral();
    expect(nearView.follow(camera)).toBe(true);
    expect(nearView.follow(camera)).toBe(false);
    camera.position.x += 0.0005;
    camera.updateMatrixWorld(true);
    expect(nearView.follow(camera)).toBe(false);
    camera.position.x += 0.01;
    camera.updateMatrixWorld(true);
    expect(nearView.follow(camera)).toBe(true);
    nearView.forget();
    expect(nearView.follow(camera)).toBe(true);
  });
});
