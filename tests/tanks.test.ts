// Is every tank in the list one that can be built and lived in? Its reef is built here by the same code
// as on the page, but every rock is made of the balls that stand in for it. Such a rock has gaps, and a
// coral can sink into one. So heights are taken from the reef that was saved from the page, and the one
// built here shows whether that is still the reef of the definition.
import { beforeAll, describe, expect, test, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import rockInfo from '../public/assets/rock/rock.json';
import { loadCorals, plantCorals } from '../src/coral/plant';
import { CORALS } from '../src/coral/species';
import { ReefLights } from '../src/render/water';
import { buildReef } from '../src/scene/aquascape';
import { buildHardware } from '../src/scene/hardware';
import type { Ball, TankContext } from '../src/scene/part';
import { insideTank, SAND_DEPTH, type TankSize } from '../src/tank';
import { TANKS } from '../src/tanks';
import type { TankDefinition } from '../src/tanks/definition';

/** What tools/fish-track.mjs saves from the page. */
interface SavedReef {
  /** The balls of every rock, coral and pump. */
  solids: Ball[];
  /** What the tank's definition said at that time. */
  madeFrom: Pick<TankDefinition, 'size' | 'rocks' | 'host' | 'corals' | 'equipment'>;
}
const savedReefs = import.meta.glob<SavedReef>('./solids/*.json', {
  import: 'default',
  eager: true,
});

/** What the .json files in public/assets say, by address. */
const descriptions = import.meta.glob<object>('../public/assets/**/*.json', { import: 'default' });
const describeFile = (url: string) => descriptions[`../public/${url}`]();

/** Adds the numbers that the models carry for their shaders. */
function withShaderData(geometry: THREE.BufferGeometry) {
  const { count } = geometry.getAttribute('position');
  for (const name of ['mask', 'color_1'])
    geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * 4), 4));
  geometry.setAttribute('uv1', geometry.getAttribute('uv').clone());
  return geometry;
}

/** A flat bed of the size and depth of the sand model. */
const flatSand = () =>
  new THREE.PlaneGeometry(1.2, 0.5, 24, 10).rotateX(-Math.PI / 2).translate(0, SAND_DEPTH, -0.25);

const crumb = () => new THREE.BoxGeometry(0.01, 0.01, 0.01);

/** The balls of a rock as one shape, or a crumb for anything else. */
function shapeOf(base: string) {
  const rock = rockInfo.pieces.find(({ id }) => base === `assets/rock/${id}`);
  if (!rock) return crumb();
  const balls = rock.spheres.map(([x, y, z, radius]) =>
    new THREE.SphereGeometry(radius, 8, 6).translate(x, y, z),
  );
  return mergeGeometries(balls);
}

// Models and pictures need a browser to be unpacked. Simple shapes and empty pictures take their place.
vi.mock('../src/util/glb', () => {
  const piece = (geometry: THREE.BufferGeometry) => ({
    name: '',
    geometry: withShaderData(geometry),
    map: null,
    normalMap: null,
  });
  return {
    // The sand has a second piece, its cut faces against the glass.
    loadPieces: async (url: string) =>
      (url === 'assets/sand/sand.glb' ? [flatSand(), crumb()] : [crumb()]).map(piece),
    loadPair: async (base: string) => {
      const light = piece(shapeOf(base));
      return { mid: light, close: { ...light }, whenFull() {} };
    },
  };
});
vi.mock('../src/util/picture', () => ({ loadPicture: async () => new THREE.Texture() }));
vi.mock('../src/util/fetch-file', () => ({
  fetchFile: async (url: string) => ({ json: () => describeFile(url) }),
}));
// The tables of cups, polyps and tentacles are not needed here: one empty row of each will do.
vi.mock('../src/util/blob', () => {
  const load = async (base: string) => ({
    meta: { ...(await describeFile(`${base}.json`)), tentacles: 1, points: 2 },
    array: () => new Float32Array(20),
    rowsIn: () => 1,
    tables: () => ({ whenHere() {} }),
  });
  return { loadBlob: load, loadBlobLater: load };
});

/** Builds the rocks of a tank, plants its corals, the host first, and hangs its equipment. */
async function buildTank({ size, lamp, rocks, host, corals, equipment }: TankDefinition) {
  const renderer = { compute() {} } as unknown as THREE.WebGPURenderer;
  const context: TankContext = { size, renderer, lights: new ReefLights(size, lamp), startTime: 0 };
  const reef = await buildReef(context, rocks);
  const places = [host, ...corals];
  const planted = await plantCorals(await loadCorals(context, places), reef, places);
  const hardware = await buildHardware(context, equipment);
  return { reef, planted, hardware };
}

/** Rocks and corals leave at least this much water at the glass, in metres. */
const GLASS_GAP = 0.01;

/** Whether a ball ends below the surface and away from the glass. Its lower part may be in the sand. */
function isUnderWater({ width, depth, water }: TankSize, [x, y, z, radius]: Ball) {
  const reach = radius + GLASS_GAP;
  return Math.abs(x) + reach < width / 2 && z + reach < 0 && z - reach > -depth && y + radius < water;
}

/** A view may look past the middle of its coral by this much, in metres: a colony is some 10 cm wide. */
const VIEW_MISS = 0.06;

/**
 * The species that a view is named after: `mussa` in 'mussa' and in 'mussa-close'. The key of a species may
 * have hyphens of its own, so the longest that fits counts.
 */
function coralNamedIn(view: string, species: string[]) {
  const fitting = species.filter((key) => view === key || view.startsWith(`${key}-`));
  return fitting.sort((a, b) => b.length - a.length).at(0);
}

test('the name of a view tells the coral it shows, hyphens or not', () => {
  const species = ['green', 'green-lobo', 'mussa'];
  expect(coralNamedIn('mussa-close', species)).toBe('mussa');
  expect(coralNamedIn('green-lobo', species)).toBe('green-lobo');
  expect(coralNamedIn('green-lobo-close', species)).toBe('green-lobo');
  expect(coralNamedIn('green-close', species)).toBe('green');
  expect(coralNamedIn('corner', species)).toBeUndefined();
  expect(coralNamedIn('mussaurus', species)).toBeUndefined();
});

describe.each(Object.entries<TankDefinition>(TANKS))('tank %s', (tankId, tank) => {
  const { width, depth, height } = tank.size;
  const savedReef: SavedReef | undefined = savedReefs[`./solids/${tankId}.json`];
  const saved = savedReef?.solids ?? [];
  const saveAgain = `Save the reef again: node tools/fish-track.mjs 10 --save --tank ${tankId}`;
  let built: Awaited<ReturnType<typeof buildTank>>;
  beforeAll(async () => {
    built = await buildTank(tank);
  }, 60_000);

  test('the saved reef was made from this definition', () => {
    const { size, rocks, host, corals, equipment } = tank;
    expect(savedReef?.madeFrom, saveAgain).toEqual({ size, rocks, host, corals, equipment });
  });

  // Finds changed models and changed code. Only sideways, because heights are not right here.
  test('the saved reef stands where the code puts it', () => {
    const { reef, planted, hardware } = built;
    const balls = [...reef.solids, ...planted.solids, ...hardware.solids];
    const isNear = ([x, , z]: Ball, i: number) => Math.hypot(x - saved[i][0], z - saved[i][2]) < 0.008;
    expect(saved.length === balls.length && balls.every(isNear), saveAgain).toBe(true);
  });

  test('rocks and corals end below the surface and inside the glass', () => {
    const { reef, planted } = built;
    // Heights are taken from the saved balls. Those of the equipment, which touches the glass, come last.
    const rocksAndCorals = saved.slice(0, reef.solids.length + planted.solids.length);
    // The host is soft and has no balls of its own, so the ball round it is looked at instead.
    const { centre, radius } = planted.colonies[0];
    const host: Ball = [centre.x, centre.y, centre.z, radius];
    expect([...rocksAndCorals, host].filter((ball) => !isUnderWater(tank.size, ball))).toEqual([]);
  });

  test('equipment hangs on its pane', () => {
    for (const { wall, along, height: up } of tank.equipment) {
      expect(up).toBeGreaterThan(0);
      expect(up).toBeLessThanOrEqual(height);
      if (wall === 'back') expect(Math.abs(along)).toBeLessThan(width / 2);
      else {
        expect(along).toBeLessThan(0);
        expect(along).toBeGreaterThan(-depth);
      }
    }
  });

  test('the current flows away from the pumps, if they all hang on one side', () => {
    const sides = new Set(
      tank.equipment.filter(({ model }) => model === 'wavemaker').map(({ wall }) => wall),
    );
    if (sides.size !== 1) return;
    if (sides.has('left')) expect(tank.current).toBe(1);
    if (sides.has('right')) expect(tank.current).toBe(-1);
  });

  test('fish can live in the host coral', () => {
    const { host } = built.planted.colonies[0];
    expect(host).toBeDefined();
    expect(host!.top).toBeGreaterThan(host!.at.y);
    expect(insideTank(tank.size, ...host!.at.toArray())).toBe(true);
  });

  test('every view looks from the air into the water', () => {
    for (const { eye, target } of Object.values(tank.views)) {
      expect(eye[2]).toBeGreaterThan(tank.size.glass);
      expect(insideTank(tank.size, ...target)).toBe(true);
    }
  });

  test('a view named after a coral looks at one', () => {
    // Seen from above, because heights are not right here.
    const fromAbove = ([x, , z]: readonly number[]) => new THREE.Vector3(x, 0, z);
    const { spots } = built.planted;
    for (const [name, { eye, target }] of Object.entries(tank.views)) {
      const species = coralNamedIn(name, Object.keys(CORALS));
      if (!species) continue;
      const towards = fromAbove(target).sub(fromAbove(eye)).normalize();
      const lineOfSight = new THREE.Ray(fromAbove(eye), towards);
      const misses = spots
        .filter(({ kind }) => kind === species)
        .map(({ at }) => lineOfSight.distanceToPoint(fromAbove(at.toArray())));
      expect(Math.min(...misses), `${name} should show ${species}`).toBeLessThan(VIEW_MISS);
    }
  });
});
