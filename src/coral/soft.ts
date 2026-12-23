/**
 * Fleshy corals with no skeleton, such as zoanthids and mushroom corals: how they move, close at
 * night and lie over the rock. The colours of each species are in src/coral/species.
 */
import * as THREE from 'three/webgpu';
import {
  Fn as FnTyped,
  attribute,
  float,
  mix,
  modelWorldMatrix,
  normalMap,
  positionGeometry,
  positionPrevious,
  sin,
  smoothstep,
  texture,
  uniform,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { flow, waterVelocity } from '../life-flow';
import { living, pigment } from '../render/living-material';
import { tune } from '../render/stage';
import { EVERYONE, MIRRORS, VIEWER } from '../render/layers';
import type { ReefLights } from '../render/water';
import type { HeightAt, Seat } from '../scene/aquascape';
import type { Ball, Frame, TankContext } from '../scene/part';
import { loadBlob } from '../util/blob';
import { loadPair, type Pair, type Piece } from '../util/glb';
import { night } from './polyps';
import type { Colony, CoralModel } from './species/species';

// three's types for TSL are incomplete, so shader nodes are `any` here; the shader compiler checks
// them.
const Fn = FnTyped as any;

/** Within this many metres of a coral's surface the detailed model is drawn. */
const CLOSE_UP = 0.75;

/**
 * Three passes of a 3 x 3 average over a square grid, the middle counting double. Edges use
 * what is there.
 */
function smoothGrid(heights: Float32Array, n: number) {
  for (let pass = 0; pass < 3; pass++) {
    const source = heights.slice();
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        let sum = 0;
        let total = 0;
        for (let dj = -1; dj <= 1; dj++)
          for (let di = -1; di <= 1; di++) {
            const y = j + dj;
            const x = i + di;
            if (y < 0 || x < 0 || y >= n || x >= n) continue;
            const weight = dj || di ? 1 : 2;
            sum += source[y * n + x] * weight;
            total += weight;
          }
        heights[j * n + i] = sum / total;
      }
  }
}

/**
 * Measures the rock under a geometry's footprint on an n x n grid. Returns its smoothed height
 * above the coral's own origin, in the coral's space.
 */
function rockUnder(
  first: THREE.BufferGeometry,
  object: THREE.Object3D,
  under: HeightAt,
  n: number,
): HeightAt {
  first.computeBoundingBox();
  const box = first.boundingBox!.clone();
  const width = box.max.x - box.min.x;
  const depth = box.max.z - box.min.z;
  const heights = new Float32Array(n * n);
  const point = new THREE.Vector3();
  const scale = object.getWorldScale(new THREE.Vector3()).x;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      point.set(box.min.x + (width * i) / (n - 1), 0, box.min.z + (depth * j) / (n - 1));
      object.localToWorld(point);
      // the mat follows the rock at most 3 cm down and 12 mm up
      heights[j * n + i] = THREE.MathUtils.clamp((under(point.x, point.z) - point.y) / scale, -0.03, 0.012);
    }
  smoothGrid(heights, n);
  // bilinear between the grid points
  return (x, z) => {
    const u = THREE.MathUtils.clamp((x - box.min.x) / width, 0, 0.9999) * (n - 1);
    const v = THREE.MathUtils.clamp((z - box.min.z) / depth, 0, 0.9999) * (n - 1);
    const i = u | 0;
    const j = v | 0;
    const a = u - i;
    const b = v - j;
    return (
      (heights[j * n + i] * (1 - a) + heights[j * n + i + 1] * a) * (1 - b) +
      (heights[(j + 1) * n + i] * (1 - a) + heights[(j + 1) * n + i + 1] * a) * b
    );
  };
}

/**
 * Lays a colony over uneven rock: heights are taken on a grid, smoothed, and added to the mesh.
 * Polyps ride along upright. Returns the same treatment for further versions of the model:
 * measuring the rock takes over a second, so it is done once and used for both.
 */
function drape(first: THREE.BufferGeometry, object: THREE.Object3D, under: HeightAt, n = 29) {
  const height = rockUnder(first, object, under, n);
  const normal = new THREE.Vector3();
  const lay = (geometry: THREE.BufferGeometry) => {
    const positions = geometry.getAttribute('position');
    const normals = geometry.getAttribute('normal');
    const homes = geometry.getAttribute('home');
    const step = 0.001; // for the slope, in metres
    for (let i = 0; i < positions.count; i++) {
      // A polyp is lifted as a whole, by the height at its middle; the mat follows the rock point
      // by point.
      const onPolyp = homes.getW(i) > 0.5;
      const x = onPolyp ? homes.getX(i) : positions.getX(i);
      const z = onPolyp ? homes.getZ(i) : positions.getZ(i);
      const y = height(x, z);
      if (!onPolyp) {
        const slopeX = (height(x + step, z) - height(x - step, z)) / (2 * step);
        const slopeZ = (height(x, z + step) - height(x, z - step)) / (2 * step);
        normal
          .set(
            normals.getX(i) - slopeX * normals.getY(i),
            normals.getY(i),
            normals.getZ(i) - slopeZ * normals.getY(i),
          )
          .normalize();
        normals.setXYZ(i, normal.x, normal.y, normal.z);
      }
      positions.setY(i, positions.getY(i) + y);
      homes.setY(i, homes.getY(i) + y);
    }
    positions.needsUpdate = normals.needsUpdate = homes.needsUpdate = true;
  };
  lay(first);
  return lay;
}

/**
 * Adds the attribute `home`. Every vertex learns which polyp it belongs to: xz of the polyp's
 * middle and the height of its disc, w = 1. The mat between them (no "top side", no sway) stays
 * on its own, w = 0.
 */
function findHomes(geometry: THREE.BufferGeometry) {
  const positions = geometry.getAttribute('position');
  const data = geometry.getAttribute('color_1'); // see soft()
  const polypOf = (i: number) => Math.round(data.getX(i) * 65535);
  /** Per polyp: sums of x, y and z over its disc, and how many points were summed. */
  const sums = new Map<number, number[]>();
  for (let i = 0; i < positions.count; i++)
    if (data.getW(i) > 0.5 && data.getY(i) < 0.62) {
      const sum = sums.get(polypOf(i)) ?? [0, 0, 0, 0];
      sum[0] += positions.getX(i);
      sum[1] += positions.getY(i);
      sum[2] += positions.getZ(i);
      sum[3]++;
      sums.set(polypOf(i), sum);
    }
  const home = new Float32Array(positions.count * 4);
  for (let i = 0; i < positions.count; i++) {
    const sum = sums.get(polypOf(i));
    const onPolyp = sum && (data.getZ(i) > 0.002 || data.getW(i) > 0.5);
    home.set(
      onPolyp
        ? [sum[0] / sum[3], sum[1] / sum[3], sum[2] / sum[3], 1]
        : [positions.getX(i), positions.getY(i), positions.getZ(i), 0],
      i * 4,
    );
  }
  geometry.setAttribute('home', new THREE.BufferAttribute(home, 4));
}

/** How one species is coloured and how it moves. */
export interface SoftLook {
  colours(lights: ReefLights, inputs: SkinInputs): { color: any; glow: any; tissue: any };
  /** How far the water carries its loosest parts, in metres per m/s. */
  sway: number;
  /** How far it closes at night, 0-1: at least this much, and up to `varies` more by polyp. */
  shutsAtNight: { least: number; varies?: number };
  /** A mat that is laid over the rock instead of standing on it. */
  drape?: boolean;
}

/** What the colours are made from. */
export interface SkinInputs {
  /** The whole of `color_1`, see soft(). */
  own: any;
  /** Random number of the polyp. */
  who: any;
  /** 0 at the mouth, 1 at the rim. */
  r: any;
  /** Detail picture, centred on 0. */
  detail: any;
}

/**
 * Vertex shader. Slow, heavy flesh: rims lift and settle, lashes tremble. At night discs draw
 * in.
 */
function softPosition({ sway, shutsAtNight }: SoftLook, previousTime: any) {
  const { least, varies } = shutsAtNight;
  return Fn(() => {
    const soft = attribute('color_1', 'vec4') as any;
    const looseness = soft.b.pow(1.6);
    const world = (modelWorldMatrix as any).mul(vec4(positionGeometry, 1)).xyz;
    /** Position of the vertex at a moment in time. */
    const at = (t: any) => {
      const water = (waterVelocity as any)(world, t.sub(soft.r.mul(0.7)));
      const breathe = sin(t.mul(0.35).add(soft.r.mul(40))).mul(0.0004);
      const tremble = sin(t.mul(7).add(world.x.mul(900)).add(world.z.mul(700))).mul(0.00012);
      // Closing at night: the skirt folds up and in over the mouth, and the column shortens a
      // little. Polyps do not all keep the same hours.
      const home = attribute('home', 'vec4') as any;
      const shut = home.w.mul(night).mul(varies ? soft.r.mul(varies).add(least) : float(least));
      const fold = smoothstep(0.3, 0.95, soft.g).mul(shut);
      const arm = positionGeometry.xz.sub(home.xz);
      const shape: any = (vec3 as any)(
        arm.x.mul(fold.mul(0.74).oneMinus()),
        arm.length().mul(fold).mul(0.55).sub(shut.mul(soft.b).mul(0.0022)),
        arm.y.mul(fold.mul(0.74).oneMinus()),
      ).add(vec3(home.x, positionGeometry.y, home.z));
      return shape
        .add(vec3(water.x, water.x.abs().mul(-0.3).add(water.y), water.z).mul(looseness).mul(sway))
        .add(vec3(tremble, breathe, tremble.negate()).mul(looseness));
    };
    positionPrevious.assign(at(previousTime));
    return at(flow.time);
  })();
}

/** Material of one version of the model. */
function softMaterial(look: SoftLook, piece: Piece, lights: ReefLights, previousTime: any) {
  // r = thickness in cm, a = open to the light
  const mask = varying(attribute('mask', 'vec4')) as any;
  const own = varying(attribute('color_1', 'vec4')) as any;
  const thickness = mask.r.mul(10); // mm
  const who = own.r;
  const r = own.g;
  const detail = piece.map ? (texture(piece.map).r as any).sub(0.5) : float(0);
  const { color, glow, tissue } = look.colours(lights, { own, who, r, detail });
  const blotch = detail.mul(0.9).add(1);
  const material: any = living({
    color: color.mul(blotch),
    glow: glow.mul(blotch),
    tissue,
    thicknessMM: thickness.mul(0.6).add(0.3),
    ao: mask.a,
    scatter: float(0.24).mul(mask.a),
    seep: vec3(0.16, 0.12, 0.09),
    roughness: float(0.36),
    wrap: 0.5,
    normal: piece.normalMap ? normalMap(texture(piece.normalMap), vec2(1, 1)) : undefined,
  });
  material.positionNode = softPosition(look, previousTime);
  return material;
}

/** The files of one species and what is made from them once, for all its colonies. */
interface Loaded {
  look: SoftLook;
  model: Pair;
  nearMaterial: any;
  farMaterial: any;
  spheres: Ball[];
  /** Where its colonies stand: tells the loader how near the camera is to them. */
  places: THREE.Vector3[];
}

/** Puts one colony in its seat; a mat is also laid over the rock there. */
function plant(loaded: Loaded, seat: Seat, scale: number, rockHeight: HeightAt) {
  const { look, model, nearMaterial, farMaterial, spheres, places } = loaded;
  const object = new THREE.Group();
  object.position.copy(seat.at);
  object.rotation.copy(seat.turn);
  object.scale.setScalar(scale);
  const near = new THREE.Mesh(model.close.geometry, nearMaterial);
  const far = new THREE.Mesh(model.mid.geometry, farMaterial);
  for (const mesh of [near, far]) {
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    object.add(mesh);
  }
  near.layers.set(VIEWER);
  object.updateMatrixWorld(true);
  const lay = look.drape ? drape(model.mid.geometry, object, rockHeight) : null;
  places.push(object.position);
  model.whenFull((geometry) => {
    findHomes(geometry);
    lay?.(geometry);
    near.geometry = geometry;
  });

  const box = new THREE.Box3().setFromObject(far);
  const centre = box.getCenter(new THREE.Vector3());
  const radius = box.getSize(new THREE.Vector3()).length() / 2;
  return {
    object,
    centre,
    radius,
    solids: spheres.map(([x, y, z, r]): Ball => {
      const middle = object.localToWorld(new THREE.Vector3(x, y, z));
      return [middle.x, middle.y, middle.z, r * scale];
    }),
    seenFrom(camera: THREE.PerspectiveCamera) {
      const close = !tune.light && camera.position.distanceTo(centre) < radius + CLOSE_UP;
      near.visible = close;
      far.layers.set(close ? MIRRORS : EVERYONE);
    },
  };
}

/**
 * A fleshy coral, as the `load` of its species. Its files are in assets/<folder>. The model carries
 * `color_1`: r = per-polyp random, g = centre 0 to rim and lashes 1, b = how freely it moves, a = 1
 * on the side facing the light (disc and lashes), 0 on columns.
 */
export const soft =
  (folder: string, look: SoftLook) =>
  async ({ lights, renderer }: TankContext): Promise<CoralModel> => {
    const base = `assets/${folder}/${folder}`;
    const places: THREE.Vector3[] = [];
    const [model, { meta }] = await Promise.all([
      loadPair(base, renderer, places),
      loadBlob<{ layout: Record<string, { offset: number; shape: number[] }>; spheres: Ball[] }>(base),
    ]);
    /** Water time of the frame before, for motion vectors. */
    const previousTime = uniform(0);
    findHomes(model.mid.geometry);
    const loaded: Loaded = {
      look,
      model,
      nearMaterial: softMaterial(look, model.close, lights, previousTime),
      farMaterial: softMaterial(look, model.mid, lights, previousTime),
      spheres: meta.spheres,
      places,
    };

    let last = 0;
    const update = ({ time }: Frame) => {
      if (time === last) return;
      previousTime.value = last;
      last = time;
    };
    return {
      async plant(seat, scale, rockHeight): Promise<Colony> {
        return { ...plant(loaded, seat, scale, rockHeight), update };
      },
    };
  };
