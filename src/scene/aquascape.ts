// Builds the ground of the tank: the sand bed, the rocks, and the loose grains and drifts where
// they meet. Where the pieces stand is written down in layout.ts.
import * as THREE from 'three/webgpu';
import {
  attribute,
  cross,
  dot,
  float,
  hash,
  instanceIndex,
  mix,
  normalLocal,
  normalMap,
  normalView,
  normalize,
  positionLocal,
  positionView,
  positionWorld,
  smoothstep,
  texture,
  triplanarTexture,
  varying,
  vec2,
  vec3,
} from 'three/tsl';
import { living, pigment } from '../render/living-material';
import { tune } from '../render/stage';
import type { ReefLights } from '../render/water';
import { TANK } from '../tank';
import { exists, loadPair, loadPieces, type Pair, type Piece } from '../util/glb';
import { ROCKS, type RockPlace } from './layout';

export { CORALS, ROCKS, TORCH } from './layout';

/** A solid sphere in tank position: x, y, z, radius, in metres. */
export type Ball = [number, number, number, number];

/** three's TSL types do not cover everything used here, so shader expressions are untyped. */
type Tsl = any;

/**
 * Render layers (see VIEWER_ONLY in shell.ts): full models for the viewer, light models for the
 * mirrors.
 */
const EVERYONE = 0;
const VIEWER = 1;
const MIRRORS = 2;

/** Metres from a rock's bounding sphere at which its full model takes over from the light one. */
const FULL_MODEL_WITHIN = 0.7;

/** Sand heights on a regular grid over the whole bed, rows from front to back, x ascending. */
interface HeightGrid {
  nx: number;
  nz: number;
  values: number[];
}

/** The parts of assets/sand/sand.json used here. */
interface SandInfo {
  height: HeightGrid;
  /** Each row: x, y, z, yaw, tilt, roll, scale, and which grain model. */
  lipGrains?: { rows: number[][] };
}

/** The circle in which a solid ball cuts the sand surface. */
interface Foot {
  x: number;
  z: number;
  radius: number;
}

/** A rock in its two versions, with the sphere round it that decides which one is shown. */
interface Rock {
  near: THREE.Mesh;
  far: THREE.Mesh;
  centre: THREE.Vector3;
  radius: number;
}

// --- shared shader pieces

/** A colour picture as linear light. Pictures are loaded without conversion (see util/glb.ts). */
const srgb = (map: THREE.Texture) => (texture(map).rgb as Tsl).pow(2.2);

/**
 * Tilts a view-space normal by a height in metres, using screen derivatives (Mikkelsen's surface
 * gradient).
 */
const carve = (normal: Tsl, height: Tsl) => {
  const positionDx = positionView.dFdx() as Tsl;
  const positionDy = positionView.dFdy() as Tsl;
  const tangentX = cross(positionDy, normal) as Tsl;
  const tangentY = cross(normal, positionDx) as Tsl;
  const det = dot(positionDx, tangentX).toVar() as Tsl;
  return normalize(
    det
      .abs()
      .mul(normal)
      .sub(det.sign().mul(tangentX.mul(height.dFdx()).add(tangentY.mul(height.dFdy())))),
  );
};

// --- sand

/** Sand for the bed or for loose grains; `piece` is null when the sand model has not been built. */
const sandMaterial = (piece: Piece | null) => {
  const tiledUV = positionWorld.xz.div(0.3);
  const colour = piece?.map ? srgb(piece.map) : vec3(0.6, 0.55, 0.47);
  // Against the glass we see a cut through the bed: light soaks a few millimetres down between the
  // grains and fades. `deep` = mm below the surface, -1 on top.
  const deep = varying(piece?.geometry.hasAttribute('deep') ? attribute('deep', 'float') : float(-1)) as Tsl;
  const cut = smoothstep(-0.5, 0, deep) as Tsl;
  // Two exponentials: the larger part of the light fades over 4.5 mm, the rest over 22 mm.
  const soak = (
    deep
      .max(0)
      .mul(-1 / 4.5)
      .exp()
      .mul(0.62) as Tsl
  ).add(
    deep
      .max(0)
      .mul(-1 / 22)
      .exp()
      .mul(0.26),
  );
  return living({
    color: colour,
    tissue: colour,
    thicknessMM: float(12),
    softShadowMM: mix(float(0.4), deep.add(3), cut),
    scatter: cut.mul(soak),
    wrap: 0.15,
    roughness: float(0.92),
    normal: piece?.normalMap
      ? normalMap(
          texture(piece.normalMap, piece.geometry.hasAttribute('uv') ? undefined : tiledUV),
          vec2(1, 1),
        )
      : undefined,
  });
};

/** Height of the sand surface at a point, blended between the four nearest grid values. */
const sandHeight = ({ nx, nz, values }: HeightGrid, x: number, z: number) => {
  const u = Math.min(Math.max(x / TANK.width + 0.5, 0), 0.9999) * (nx - 1);
  const v = Math.min(Math.max(-z / TANK.depth, 0), 0.9999) * (nz - 1);
  const i = u | 0;
  const j = v | 0;
  const a = u - i;
  const b = v - j;
  const at = (column: number, row: number) => values[row * nx + column];
  return (
    (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
  );
};

/**
 * Gives every vertex its depth below the sand surface in mm; -1 for those that belong to the top.
 */
const measureDepth = (geometry: THREE.BufferGeometry, grid: HeightGrid) => {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const depth = new Float32Array(position.count);
  for (let i = 0; i < position.count; i++) {
    const upright = Math.abs(normal.getY(i)) < 0.3;
    depth[i] = upright
      ? Math.max(sandHeight(grid, position.getX(i), position.getZ(i)) - position.getY(i), 0) * 1e3
      : -1;
  }
  geometry.setAttribute('deep', new THREE.BufferAttribute(depth, 1));
};

/** One piece of the sand bed, or a plain box in its place when the model is missing. */
const sandBed = (piece: Piece | null) => {
  const bed = new THREE.Mesh(
    piece?.geometry ??
      new THREE.BoxGeometry(TANK.width, TANK.sand, TANK.depth).translate(0, TANK.sand / 2, -TANK.depth / 2),
    sandMaterial(piece) as any,
  );
  bed.receiveShadow = true;
  bed.frustumCulled = false;
  return bed;
};

/** Many copies of one small grain, seen by the viewer only. */
const grainMesh = (geometry: THREE.BufferGeometry, material: any, places: THREE.Matrix4[]) => {
  const mesh = new THREE.InstancedMesh(geometry, material, places.length);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.layers.set(VIEWER);
  places.forEach((place, i) => mesh.setMatrixAt(i, place));
  return mesh;
};

/** Loose grains along the front lip, where the eye is nearest the sand. */
async function addLipGrains(root: THREE.Group, rows: number[][]) {
  const grains = await loadPieces('assets/sand/sand-grains.glb');
  const pose = new THREE.Object3D();
  grains.forEach((grain, kind) => {
    const own = rows.filter((row) => row[7] === kind);
    if (!own.length) return;
    const places = own.map(([x, y, z, yaw, tilt, roll, size]) => {
      pose.position.set(x, y, z);
      pose.rotation.set(tilt, yaw, roll, 'YXZ');
      pose.scale.setScalar(size);
      pose.updateMatrix();
      return pose.matrix.clone();
    });
    root.add(grainMesh(grain.geometry, sandMaterial(grain), places));
  });
}

// --- rock

/** A tiling height picture of fine grain, or null when it has not been built. */
async function loadGrain() {
  if (!(await exists('assets/sand/sand-height.jpg'))) return null;
  const grain = await new THREE.TextureLoader().loadAsync('assets/sand/sand-height.jpg');
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
  grain.anisotropy = 8;
  return grain;
}

/**
 * Live rock with coralline algae and dust. The baked maps hold about 0.15 mm per texel; the tiling
 * `grain` carries the surface below that, fading out with distance. Leave it out for the light
 * models.
 */
const rockMaterial = (piece: Piece, lights: ReefLights, grain: THREE.Texture | null) => {
  // Baked per vertex: r coralline algae, g dust on faces that look up, b crevice, a ambient
  // occlusion.
  const mask = varying(attribute('mask', 'vec4')) as Tsl;
  const base = piece.map ? srgb(piece.map) : vec3(0.3, 0.26, 0.2);
  const grainAt = (scale: number): Tsl =>
    grain
      ? triplanarTexture(texture(grain), null as any, null as any, float(scale), positionLocal, normalLocal).r
      : float(0.5);
  const fine = grainAt(11);
  const coarse = grainAt(3.2);
  const cut = fine.sub(0.55).mul(1.3).add(coarse.sub(0.55).mul(1.0)).add(1).clamp(0.35, 1.6);
  const algae = smoothstep(0.35, 0.7, mask.r);
  const baked = piece.normalMap
    ? (normalMap(texture(piece.normalMap), vec2(1, 1)) as Tsl)
    : (normalView as Tsl);
  const dust = smoothstep(0.75, 1, mask.g).mul(0.18);
  // Wet live rock photographs paler than the dry scan.
  const color = mix(base.mul(1.35), vec3(0.46, 0.41, 0.33), dust).mul(cut);
  return living({
    color,
    glow: pigment(lights, 'orange').mul(algae).mul(0.06),
    tissue: base.mul(algae).mul(0.5),
    thicknessMM: float(6),
    softShadowMM: float(0.6),
    scatter: float(0.03),
    wrap: 0.1,
    ao: mask.a.mul(cut.min(1)),
    roughness: mix(float(0.88), float(0.62), algae),
    normal: grain ? carve(baked, fine.mul(0.0007).add(coarse.mul(0.0016))) : baked,
  });
};

/** Sets one rock down at height `y` and returns its two versions. */
function placeRock(
  root: THREE.Group,
  place: RockPlace,
  { close, mid, whenFull }: Pair,
  lights: ReefLights,
  grain: THREE.Texture | null,
  surface: ReturnType<typeof surfaceProbe>,
): Rock {
  const holder = new THREE.Group();
  const near = new THREE.Mesh(close.geometry, rockMaterial(close, lights, grain) as any);
  const far = new THREE.Mesh(mid.geometry, rockMaterial(mid, lights, null) as any);
  const floor = surface.ground(place.x, place.z, 0.05);
  holder.position.set(place.x, floor.y - place.sink, place.z);
  holder.rotation.y = place.turn;
  holder.add(near, far);
  root.add(holder);
  holder.updateMatrixWorld(true);
  for (const mesh of [near, far]) {
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
  }
  near.layers.set(VIEWER);
  whenFull((geometry) => {
    near.geometry = geometry;
  });
  const box = new THREE.Box3().setFromObject(far);
  return {
    near,
    far,
    centre: box.getCenter(new THREE.Vector3()),
    radius: box.getSize(new THREE.Vector3()).length() / 2,
  };
}

// --- finding the surface

/**
 * Finds the surface by ray, so everything rests on what is really there: the given meshes, as they
 * are now.
 */
function surfaceProbe(meshes: THREE.Mesh[]) {
  const ray = new THREE.Raycaster();
  ray.layers.enableAll();

  /** Median height and mean slope over a small patch: one ray would fall into a pore. */
  const ground = (x: number, z: number, spread = 0.012) => {
    const points: THREE.Vector3[] = [];
    const normal = new THREE.Vector3();
    // One ray in the middle, eight in a ring round it.
    for (let i = 0; i < 9; i++) {
      const radius = i ? spread : 0;
      const angle = (i * Math.PI) / 4;
      ray.set(
        new THREE.Vector3(x + Math.cos(angle) * radius, TANK.water, z + Math.sin(angle) * radius),
        new THREE.Vector3(0, -1, 0),
      );
      const hit = ray.intersectObjects(meshes, false)[0];
      if (hit) {
        points.push(hit.point);
        normal.add(hit.face!.normal.clone().transformDirection(hit.object.matrixWorld));
      }
    }
    if (!points.length) return { y: TANK.sand, normal: new THREE.Vector3(0, 1, 0) };
    const heights = points.map((point) => point.y).sort((a, b) => a - b);
    return { y: heights[heights.length >> 1], normal: normal.normalize() };
  };

  /**
   * Rock height at a point for something lying on the ledge at height `y`: looks down from just
   * above, so an arch overhead does not count.
   */
  const under = (y: number) => (x: number, z: number) => {
    ray.set(new THREE.Vector3(x, y + 0.022, z), new THREE.Vector3(0, -1, 0));
    return ray.intersectObjects(meshes, false)[0]?.point.y ?? y - 0.05;
  };

  /** Pose for a colony: seated on the ground, leaning partly with it. */
  const seat = (x: number, z: number, turn: number, lean: number, sink: number) => {
    const floor = ground(x, z);
    const up = new THREE.Vector3(0, 1, 0);
    const axis = up.clone().lerp(floor.normal, lean).normalize();
    const rotation = new THREE.Quaternion()
      .setFromUnitVectors(up, axis)
      .multiply(new THREE.Quaternion().setFromAxisAngle(up, turn));
    return {
      at: new THREE.Vector3(x, floor.y, z).addScaledVector(axis, -sink),
      turn: new THREE.Euler().setFromQuaternion(rotation),
    };
  };

  return { ground, under, seat };
}

// --- drifts: where rock meets sand

/** Where the balls stand in the sand; those that only just touch it are left out. */
const findFeet = (balls: Ball[]): Foot[] =>
  balls
    .map(([x, y, z, radius]) => ({
      x,
      z,
      radius: Math.sqrt(Math.max(radius * radius - (y - TANK.sand) ** 2, 0)),
    }))
    .filter((foot) => foot.radius > 0.004);

/** Distance to the nearest foot in metres, at most 1; negative inside one. */
const distanceToFeet = (feet: Foot[], x: number, z: number) => {
  let distance = 1;
  for (const foot of feet) {
    distance = Math.min(distance, Math.hypot(x - foot.x, z - foot.z) - foot.radius);
  }
  return distance;
};

/** Raises the sand surface by `heap(x, z)` metres and tilts its normals to match. */
const raiseSand = (geometry: THREE.BufferGeometry, heap: (x: number, z: number) => number) => {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const deep = geometry.getAttribute('deep');
  const step = 0.002; // metres either side, for the slope
  const tilted = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    if (deep.getX(i) >= 0) continue; // a cut face against the glass
    const x = position.getX(i);
    const z = position.getZ(i);
    const raise = heap(x, z);
    if (raise < 1e-4) continue;
    position.setY(i, position.getY(i) + raise);
    tilted
      .set(
        normal.getX(i) - (heap(x + step, z) - heap(x - step, z)) / (2 * step),
        normal.getY(i),
        normal.getZ(i) - (heap(x, z + step) - heap(x, z - step)) / (2 * step),
      )
      .normalize();
    normal.setXYZ(i, tilted.x, tilted.y, tilted.z);
  }
  position.needsUpdate = normal.needsUpdate = true;
};

/**
 * Poses for chips of rock gathered round the feet, one list per chip model. `surface(x, z)` is the
 * height of the heaped sand. The random draws come from a fixed seed, so their order decides the
 * picture.
 */
const scatterChips = (feet: Foot[], kinds: number, surface: (x: number, z: number) => number) => {
  const pose = new THREE.Object3D();
  const places: THREE.Matrix4[][] = Array.from({ length: kinds }, () => []);
  let seed = 9;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 6000 && feet.length; i++) {
    const foot = feet[Math.floor(random() * feet.length)];
    const angle = random() * Math.PI * 2;
    const offset = -Math.log(1 - random() * 0.98) * 0.0085;
    const x = foot.x + Math.cos(angle) * (foot.radius + offset);
    const z = foot.z + Math.sin(angle) * (foot.radius + offset);
    const big = random() ** 5;
    // Gathered in drifts, not a tidy ring. Chips inside another foot or at the glass are dropped
    // too.
    if (
      Math.abs(distanceToFeet(feet, x, z) - offset) > 0.0015 ||
      z > -0.004 ||
      Math.sin(x * 47 + 1) * Math.sin(z * 59) < random() * 1.6 - 1.1
    )
      continue;
    pose.position.set(x, surface(x, z) + 0.0001, z);
    pose.rotation.set(random() * 6, random() * 6, random() * 6);
    pose.scale.setScalar(0.8 + big * 2.1);
    pose.updateMatrix();
    places[Math.floor(random() * kinds)].push(pose.matrix.clone());
  }
  return places;
};

/** Sand grains, each with its own shade between dark rock and pale sand. */
const chipMaterial = (chip: Piece, kind: number) => {
  const material: any = sandMaterial(chip);
  const own = varying(hash(instanceIndex.add(kind * 131))) as Tsl;
  material.colorNode = material.colorNode.mul(
    mix(vec3(0.42, 0.35, 0.31), vec3(1.0, 0.98, 0.95), own.pow(0.7)),
  );
  return material;
};

// --- the whole

/**
 * Builds rock and sand. In the result, `ground(x, z)`, `seat` and `under` find the surface for
 * whatever is placed next, `solids` are the rocks as balls for the fish to steer round, and
 * `missing` names assets not yet built.
 */
export async function buildReef(scene: THREE.Scene, lights: ReefLights, renderer: THREE.WebGPURenderer) {
  const root = new THREE.Group();
  scene.add(root);
  const ground: THREE.Mesh[] = [];
  const surface = surfaceProbe(ground);
  const solids: Ball[] = [];
  const missing: string[] = [];

  // The bed is two pieces: the top, and the cut faces against the glass with their own layered
  // texture.
  let sand: Piece[] = [];
  if (await exists('assets/sand/sand.glb')) sand = await loadPieces('assets/sand/sand.glb');
  else missing.push('sand');
  const sandInfo: SandInfo | null = sand.length
    ? await fetch('assets/sand/sand.json').then((response) => response.json())
    : null;
  if (sandInfo) for (const piece of sand) measureDepth(piece.geometry, sandInfo.height);
  for (const piece of sand.length ? sand : [null]) {
    const bed = sandBed(piece);
    root.add(bed);
    bed.updateMatrixWorld(true);
    ground.push(bed);
  }
  if (sandInfo?.lipGrains && (await exists('assets/sand/sand-grains.glb')))
    await addLipGrains(root, sandInfo.lipGrains.rows);

  const grain = await loadGrain();
  const rockInfo: { pieces: { id: string; spheres: Ball[] }[] } | null = (await exists(
    'assets/rock/rock.json',
  ))
    ? await (await fetch('assets/rock/rock.json')).json()
    : null;
  const models = await Promise.all(
    ROCKS.map(async ({ id, x, z }) =>
      (await exists(`assets/rock/rock-${id}.glb`))
        ? loadPair(`assets/rock/rock-${id}`, renderer, new THREE.Vector3(x, 0.15, z))
        : null,
    ),
  );
  const rocks: Rock[] = [];
  ROCKS.forEach((place, i) => {
    const name = `rock-${place.id}`;
    const model = models[i];
    if (!model) {
      missing.push(name);
      return;
    }
    const rock = placeRock(root, place, model, lights, grain, surface);
    rocks.push(rock);
    ground.push(rock.far);
    const balls = rockInfo?.pieces.find((piece) => piece.id === name)?.spheres ?? [];
    for (const [x, y, z, radius] of balls) {
      const centre = rock.far.parent!.localToWorld(new THREE.Vector3(x, y, z));
      solids.push([centre.x, centre.y, centre.z, radius]);
    }
  });

  /**
   * Where rock meets sand: current heaps the sand a few millimetres against the foot (`high`, in
   * metres), and chips off the rock collect there. A clean cut line looks like a model set down on
   * a table.
   */
  const bank = async (balls: Ball[], high = 0.0062, chipped = true) => {
    if (!sandInfo) return;
    const feet = findFeet(balls);
    // Falls off over 13 mm; the sines make some stretches higher than others.
    const heap = (x: number, z: number) =>
      Math.exp(-Math.max(distanceToFeet(feet, x, z), 0) / 0.013) *
      high *
      (0.62 + 0.38 * Math.sin(x * 71 + Math.sin(z * 53) * 1.7) * Math.cos(z * 64));
    for (const piece of sand) raiseSand(piece.geometry, heap);
    if (!chipped || !(await exists('assets/sand/sand-grains.glb'))) return;
    const chips = await loadPieces('assets/sand/sand-grains.glb');
    const heaped = (x: number, z: number) => sandHeight(sandInfo.height, x, z) + heap(x, z);
    const places = scatterChips(feet, chips.length, heaped);
    chips.forEach((chip, kind) => {
      if (places[kind].length) root.add(grainMesh(chip.geometry, chipMaterial(chip, kind), places[kind]));
    });
  };
  await bank(solids);

  return {
    root,
    solids,
    ground: surface.ground,
    seat: surface.seat,
    under: surface.under,
    bank,
    missing,
    rocks: rocks.map((rock) => rock.near.parent!),
    /** Everything made of sand: the bed and the loose grains. */
    get bed() {
      return root.children.filter((child) => (child as any).isMesh);
    },
    /**
     * Shows the full model of a rock when the camera is near it, and hands the light one to the
     * mirrors.
     */
    update(camera: THREE.Camera) {
      for (const { near, far, centre, radius } of rocks) {
        const close = !tune.light && camera.position.distanceTo(centre) < radius + FULL_MODEL_WITHIN;
        near.visible = close;
        far.layers.set(close ? MIRRORS : EVERYONE);
      }
    },
  };
}
