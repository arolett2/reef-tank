/**
 * Fleshy corals with no skeleton, such as zoanthids and mushroom corals: how they move and close at
 * night. The colours of each species are in src/coral/species.
 */
import * as THREE from 'three/webgpu';
import {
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
import { Fn, type ShaderNode } from '../render/tsl';
import type { ReefLights } from '../render/water';
import type { HeightAt, Seat } from '../scene/aquascape';
import type { Frame, TankContext } from '../scene/part';
import type { Piece } from '../util/glb';
import { loadColonyFiles, standColony } from './colony';
import { drape } from './drape';
import { night } from './polyps';
import type { Colony, CoralModel } from './species/species';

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
  colours(
    lights: ReefLights,
    inputs: SkinInputs,
  ): { color: ShaderNode; glow: ShaderNode; tissue: ShaderNode };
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
  own: ShaderNode;
  /** Random number of the polyp. */
  who: ShaderNode;
  /** 0 at the mouth, 1 at the rim. */
  r: ShaderNode;
  /** Detail picture, centred on 0. */
  detail: ShaderNode;
}

/**
 * Vertex shader. Slow, heavy flesh: rims lift and settle, lashes tremble. At night discs draw
 * in.
 */
function softPosition({ sway, shutsAtNight }: SoftLook, previousTime: ShaderNode) {
  const { least, varies } = shutsAtNight;
  return Fn(() => {
    const soft = attribute('color_1', 'vec4') as ShaderNode;
    const looseness = soft.b.pow(1.6);
    const world = (modelWorldMatrix as ShaderNode).mul(vec4(positionGeometry, 1)).xyz;
    /** Position of the vertex at a moment in time. */
    const at = (t: ShaderNode) => {
      const water = (waterVelocity as ShaderNode)(world, t.sub(soft.r.mul(0.7)));
      const breathe = sin(t.mul(0.35).add(soft.r.mul(40))).mul(0.0004);
      const tremble = sin(t.mul(7).add(world.x.mul(900)).add(world.z.mul(700))).mul(0.00012);
      // Closing at night: the skirt folds up and in over the mouth, and the column shortens a
      // little. Polyps do not all keep the same hours.
      const home = attribute('home', 'vec4') as ShaderNode;
      const shut = home.w.mul(night).mul(varies ? soft.r.mul(varies).add(least) : float(least));
      const fold = smoothstep(0.3, 0.95, soft.g).mul(shut);
      const arm = positionGeometry.xz.sub(home.xz);
      const shape: ShaderNode = (vec3 as ShaderNode)(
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
function softMaterial(look: SoftLook, piece: Piece, lights: ReefLights, previousTime: ShaderNode) {
  // r = thickness in cm, a = open to the light
  const mask = varying(attribute('mask', 'vec4')) as ShaderNode;
  const own = varying(attribute('color_1', 'vec4')) as ShaderNode;
  const thickness = mask.r.mul(10); // mm
  const who = own.r;
  const r = own.g;
  const detail = piece.map ? (texture(piece.map).r as ShaderNode).sub(0.5) : float(0);
  const { color, glow, tissue } = look.colours(lights, { own, who, r, detail });
  const blotch = detail.mul(0.9).add(1);
  const material: ShaderNode = living({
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

/**
 * A fleshy coral, as the `load` of its species. Its files are in assets/<folder>. The model carries
 * `color_1`: r = per-polyp random, g = centre 0 to rim and lashes 1, b = how freely it moves, a = 1
 * on the side facing the light (disc and lashes), 0 on columns.
 */
export const soft =
  (folder: string, look: SoftLook) =>
  async ({ lights, renderer }: TankContext): Promise<CoralModel> => {
    const files = await loadColonyFiles(folder, renderer);
    const { close, mid, whenFull } = files.model;
    findHomes(mid.geometry);
    whenFull(findHomes); // asked for before any colony is planted, so it is also done before
    /** Water time of the frame before, for motion vectors. */
    const previousTime = uniform(0);
    const materials = {
      near: softMaterial(look, close, lights, previousTime),
      far: softMaterial(look, mid, lights, previousTime),
    };

    // The colonies share the materials and so this clock: the first one called moves it on for all.
    let last = 0;
    const update = ({ time }: Frame) => {
      if (time === last) return;
      previousTime.value = last;
      last = time;
    };
    const plant = async (seat: Seat, scale: number, rockHeight: HeightAt): Promise<Colony> => {
      const lay = look.drape ? drape(mid.geometry, seat, scale, rockHeight) : undefined;
      return { ...standColony(files, materials, seat, scale, lay), update };
    };
    return { plant };
  };
