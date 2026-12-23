// The food flakes, all in one draw. src/fish/food.ts decides where they drift; here they tumble.
import * as THREE from 'three/webgpu';
import {
  cos,
  float,
  hash,
  instanceIndex,
  int,
  mix,
  normalGeometry,
  normalLocal,
  normalize,
  positionGeometry,
  positionPrevious,
  sin,
  smoothstep,
  uniformArray,
  varying,
  vec3,
} from 'three/tsl';
import { InTank } from '../../render/glass';
import { Fn, type ShaderNode } from '../../render/tsl';
import { MAX_FLAKES, SETTLED_SECONDS, type Flake } from '../food';
import type { Mind } from '../mind';
import { TAU } from '../vec';
import { turnAbout } from './turning';

/** Seconds a flake takes to shrink away at the end. */
const FADE_SECONDS = 3;
/** Turns per second of the slowest flake while it drifts; the quickest makes twice as many. */
const TUMBLE = 0.07;
/** A flake that is not there waits this far below the tank, in metres. */
const HIDDEN_Y = -9;
/** A flake's size is stored in whole steps of this fraction; see `writeFlake`. */
const SIZE_STEPS = 100;

interface FlakeCloud {
  mesh: THREE.Mesh;
  /** Sends every flake's place of this moment to the graphics card. */
  write(): void;
}

export function buildFlakes(mind: Mind): FlakeCloud {
  // Two vec4 for each flake, this frame's and the last one's: place, and size and turn in one number.
  const data = Array.from({ length: MAX_FLAKES * 2 }, () => new THREE.Vector4(0, HIDDEN_Y, 0, 0));
  const mesh = new THREE.Mesh(flakeGeometry(), flakeMaterial(uniformArray(data, 'vec4')));
  mesh.count = MAX_FLAKES;
  mesh.frustumCulled = false; // the shader moves them, so three.js cannot tell whether they are in view
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.visible = false;
  return {
    mesh,
    write() {
      for (let i = 0; i < MAX_FLAKES; i++) {
        writeFlake(mind.flakes[i], mind.time, data[i * 2], data[i * 2 + 1]);
      }
      mesh.visible = mind.flakes.some((flake) => flake.alive);
    },
  };
}

/** Writes one flake; `w` holds its size in steps, plus its share of a turn after the point. */
function writeFlake(flake: Flake | undefined, time: number, now: THREE.Vector4, before: THREE.Vector4) {
  const wasShown = now.w > 0;
  before.copy(now);
  if (!flake?.alive) {
    now.set(0, HIDDEN_Y, 0, 0);
    return;
  }
  const { position, spin, settled } = flake;
  const tumbled = settled ? 0 : time * TUMBLE * (1 + (spin % 1));
  const turn = (spin + tumbled) % 1;
  const fade = settled ? Math.min((SETTLED_SECONDS - settled) / FADE_SECONDS, 1) : 1;
  const size = Math.max(Math.floor(flake.size * fade * SIZE_STEPS), 1);
  now.set(position[0], position[1], position[2], size + turn);
  if (!wasShown) before.copy(now);
}

function flakeMaterial(rows: ShaderNode) {
  const material: any = new (InTank(THREE.MeshStandardNodeMaterial) as any)({
    roughness: 0.8,
    side: THREE.DoubleSide,
  });
  const id: ShaderNode = varying(float(0), 'vFlake');
  material.positionNode = Fn(() => {
    const now = tumble(rows, 0, positionGeometry);
    const before = tumble(rows, 1, positionGeometry);
    normalLocal.assign(tumble(rows, 0, normalGeometry).turned);
    id.assign(instanceIndex.toFloat());
    positionPrevious.assign(before.place.add(before.turned.mul(before.size)));
    return now.place.add(now.turned.mul(now.size));
  })();

  const random = hash(id.add(0.5).floor().add(11));
  const redBrown = vec3(0.42, 0.13, 0.04);
  const ochre = vec3(0.5, 0.32, 0.07);
  const green = vec3(0.16, 0.2, 0.05);
  material.colorNode = mix(
    mix(redBrown, ochre, smoothstep(0.3, 0.5, random)),
    green,
    smoothstep(0.75, 0.85, random),
  );
  return material;
}

/** Turns `vector` as this flake lies in this frame or the last. */
function tumble(rows: ShaderNode, framesAgo: 0 | 1, vector: ShaderNode) {
  const row = rows.element(int(instanceIndex).mul(2).add(framesAgo));
  const angle = row.w.fract().mul(TAU).toVar();
  const own = instanceIndex.toFloat().mul(2.4).toVar(); // sets each flake's axis and start
  const turned = turnAbout(
    turnAbout(vector, vec3(1, 0, 0), angle.add(own)),
    normalize(vec3(sin(own), 0.6, cos(own))),
    angle.mul(2),
  );
  return { turned, place: row.xyz, size: row.w.floor().div(SIZE_STEPS) };
}

/** A small disc with a wavy outline, slightly crumpled. */
function flakeGeometry() {
  const geometry = new THREE.CircleGeometry(0.0016, 7).toNonIndexed();
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const stretch = 1 + 0.35 * Math.sin(Math.atan2(y, x) * 3 + 1);
    position.setXYZ(i, x * stretch * 1.25, y * stretch * 0.8, Math.sin(x * 2600) * 0.0003);
  }
  geometry.computeVertexNormals();
  return geometry;
}
