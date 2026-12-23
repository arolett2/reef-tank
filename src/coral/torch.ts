/**
 * Torch coral: hundreds of long tentacles, and the flesh and skeleton they grow from. Each tentacle is
 * drawn along a chain of points; tentacle-motion.ts moves the chains.
 */
import * as THREE from 'three/webgpu';
import {
  attribute,
  clamp,
  cos,
  cross,
  float,
  instanceIndex,
  int,
  mx_noise_float,
  mx_noise_vec3,
  min,
  mix,
  normalize,
  normalView,
  positionLocal,
  positionViewDirection,
  positionPrevious,
  smoothstep,
  sin,
  normalMap,
  texture,
  vec2,
  transformNormalToView,
  varying,
  vec3,
} from 'three/tsl';
import { living, pigment } from '../render/living-material';
import { stage, swap } from '../render/stage';
import { Fn, select, type ShaderNode } from '../render/tsl';
import type { ReefLights } from '../render/water';
import type { Seat } from '../scene/aquascape';
import type { Frame, TankContext } from '../scene/part';
import { loadBlob } from '../util/blob';
import { loadPieces, type Piece } from '../util/glb';
import type { Colony, CoralModel } from './species/species';
import { KNOB, tentacleGeometry } from './tentacle';
import { moveTentacles, type DrawnChains } from './tentacle-motion';

/** Drawn thinner than settled: photos show fingers about ten times longer than wide. */
const SLIM = 0.8;

/** What the tentacles' vertex shader hands to their colours. */
interface TentacleVaryings {
  /** x: along the tentacle 0-1, y: along the knob 0-1, z: a random number per tentacle. */
  vAlong: ShaderNode;
  vNormal: ShaderNode;
  /** Place on the skin in millimetres, different for every tentacle. */
  vSkin: ShaderNode;
}

/** Colours of the tentacles. `uneven` is the noise that also ruffles the normal. */
function tentacleSkin(lights: ReefLights, { vAlong, vSkin }: TentacleVaryings) {
  // Pale lavender-cream fingers with green tips (docs/m0/REFERENCES.md, V1). Colour turns over
  // about 3 mm, never at a line.
  const along = vAlong.x;
  const knob = vAlong.y;
  const own = vAlong.z;
  const tip = smoothstep(own.mul(0.5).add(0.05), 0.98, knob)
    .mul(own.mul(7).fract().mul(0.35).add(0.6))
    .add(smoothstep(0.66, 1, along).mul(0.1));
  const base = smoothstep(0.55, 0.0, along);
  const vary = own.sub(0.5);
  // Living skin: faint streaks along the finger, fine brown specks of algae in it, and a surface
  // that is never quite even. vSkin is in millimetres.
  const streak = (mx_noise_float as ShaderNode)(vSkin.mul(vec3(1.5, 1.5, 0.1)));
  const speck = smoothstep(0.18, 0.55, (mx_noise_float as ShaderNode)(vSkin.mul(2.6))).mul(tip.oneMinus());
  const uneven = (mx_noise_vec3 as ShaderNode)(vSkin.mul(vec3(0.9, 0.9, 0.45)));
  const skin = mix(vec3(0.34, 0.265, 0.21), vec3(0.17, 0.1, 0.055), base.mul(0.9)).mul(vary.mul(0.22).add(1));
  const tipSkin = vec3(0.17, 0.46, 0.29);
  // Deep in the crown the fingers shade each other; at the outline light comes round through the
  // flesh.
  const depthShade = smoothstep(-0.05, 0.72, along).mul(0.8).add(0.2);
  const rim = float(1).sub(normalView.dot(positionViewDirection).abs()).pow(2.2) as ShaderNode;
  const thickness = mix(float(3.0), float(3.6), tip);
  const material: ShaderNode = living({
    color: mix(skin, tipSkin, tip)
      .mul(streak.mul(0.28).add(1))
      .mul(mix(vec3(1), vec3(0.58, 0.46, 0.36), speck.mul(0.55)))
      .mul(depthShade)
      .mul(rim.mul(-0.3).add(1)),
    tissue: mix(mix(vec3(0.66, 0.46, 0.33), vec3(0.5, 0.28, 0.12), base), vec3(0.2, 0.72, 0.4), tip).mul(
      depthShade,
    ),
    scatter: mix(float(0.05), float(0.16), smoothstep(0.0, 0.8, along)).add(rim.mul(0.42)),
    softShadowMM: float(9),
    seep: vec3(0.36, 0.25, 0.17),
    wrap: 0.6,
    thicknessMM: thickness,
    roughness: streak.mul(0.1).add(uneven.x.mul(0.12)).add(0.36),
    glow: pigment(lights, 'green')
      .mul(tip.mul(1.5).add(along.mul(0.05)))
      .add(pigment(lights, 'gold').mul(0.1)),
    ao: mix(float(0.12), float(1), smoothstep(0.0, 0.8, along)),
  });
  return { material, uneven };
}

/**
 * Vertex shader of the tentacles: sweeps the tube of tentacle.ts along a smooth curve through
 * the chain's points.
 */
function tentaclePosition(
  { points: K, chain, older, blend, frameSteps }: DrawnChains,
  { vAlong, vNormal, vSkin }: TentacleVaryings,
) {
  return Fn(() => {
    const shape = attribute('shape', 'vec4') as ShaderNode; // base radius, bulb radius, phase, head
    const plane = attribute('bendPlane', 'vec4') as ShaderNode; // normal of the bending plane, length
    const profile = attribute('profile', 'vec4') as ShaderNode; // see tentacleGeometry
    const size = shape.x.mul(SLIM).div(KNOB.belly * 1e-3);
    const len = plane.w;
    const knob = size.mul(KNOB.length);
    const isKnob = profile.y.greaterThanEqual(0);
    /** Metres from the root. */
    const z = select(isKnob, len.sub(profile.y.mul(size)), profile.x.mul(len.sub(knob)));
    const s = clamp(z.div(len), 0, 1).toVar();

    // Catmull-Rom curve through the four points around this vertex: b + c1 t + c2 t^2 + c3 t^3.
    const place = s.mul(K - 1).toVar();
    const cell = min(place.floor(), K - 2).toVar();
    const t = place.sub(cell).toVar();
    const t2 = t.mul(t);
    const id = (offset: number) =>
      int(instanceIndex)
        .mul(K)
        .add(int(clamp(cell.add(offset), 0, K - 1)));
    const at = (offset: number): ShaderNode =>
      mix(older.element(id(offset)).xyz, chain.element(id(offset)).xyz, blend);
    const a = at(-1).toVar();
    const b = at(0).toVar();
    const c = at(1).toVar();
    const d = at(2).toVar();
    const c1 = c.sub(a).mul(0.5);
    const c2 = a.sub(b.mul(2.5)).add(c.mul(2)).sub(d.mul(0.5));
    const c3 = d.sub(a).mul(0.5).add(b.sub(c).mul(1.5));
    const centre = b.add(c1.mul(t)).add(c2.mul(t2)).add(c3.mul(t2).mul(t));

    // A frame around the curve, held steady by the plane the tentacle bends in.
    const tangent: ShaderNode = normalize(c1.add(c2.mul(t.mul(2))).add(c3.mul(t2.mul(3)))).toVar();
    const sideways: ShaderNode = normalize(plane.xyz.sub(tangent.mul(plane.xyz.dot(tangent)))).toVar();
    const across: ShaderNode = cross(tangent as ShaderNode, sideways as ShaderNode);
    const radial = sideways.mul(positionLocal.x).add(across.mul(positionLocal.y)).toVar();
    vNormal.assign(normalize(radial.mul(cos(profile.w)).add(tangent.mul(sin(profile.w)))));
    vSkin.assign(vec3(positionLocal.x.mul(1.6), positionLocal.y.mul(1.6), z.mul(1000)).add(shape.z.mul(311)));
    vAlong.assign(vec3(s, select(isKnob, profile.y.div(KNOB.length).oneMinus(), 0), shape.z));

    // Slightly uneven thickness, different on every finger.
    const swell = sin(z.mul(210).add(shape.z.mul(97)))
      .mul(0.055)
      .add(sin(z.mul(95).add(shape.z.mul(41))).mul(0.06))
      .add(1);
    const position = centre
      .add(
        radial.mul(
          swap('float', profile.z.mul(size).mul(swell), profile.z.mul(size).mul(swell).mul(stage.tentacles)),
        ),
      )
      .toVar();
    /** How far a point moved in the last step. */
    const move = (offset: number): ShaderNode =>
      chain.element(id(offset)).xyz.sub(older.element(id(offset)).xyz);
    positionPrevious.assign(position.sub(mix(move(0), move(1), t).mul(frameSteps)));
    return position;
  })();
}

/**
 * Colours of the flesh the tentacles grow from, or of the bare skeleton stalks under it.
 */
function baseMaterial(piece: Piece, flesh: boolean, mask: ShaderNode, lights: ReefLights): ShaderNode {
  const detail = piece.map ? (texture(piece.map).r as ShaderNode).sub(0.5) : float(0);
  const normal = piece.normalMap ? normalMap(texture(piece.normalMap), vec2(1, 1)) : undefined;
  if (flesh)
    return living({
      color: mix(vec3(0.15, 0.095, 0.075), vec3(0.17, 0.15, 0.1), mask.b).mul(detail.mul(0.8).add(1)),
      tissue: vec3(0.34, 0.2, 0.13),
      thicknessMM: float(2.2),
      glow: pigment(lights, 'gold').mul(0.12),
      scatter: float(0.12),
      seep: vec3(0.26, 0.17, 0.1),
      normal,
      ao: mask.a,
      roughness: float(0.38),
    });
  return living({
    color: mix(
      vec3(0.17, 0.14, 0.115),
      vec3(0.15, 0.07, 0.09),
      smoothstep(0.45, 0.62, detail.mul(0.7).add(0.5)),
    ).mul(detail.mul(1.2).add(1)),
    normal,
    ao: mask.a,
    roughness: float(0.85),
    wrap: 0.15,
  });
}

/** The part of assets/torch/torch.json used here. */
interface TorchInfo {
  /** Number of tentacles, and points in each one's chain. */
  tentacles: number;
  points: number;
}

/** Heights above the origin and sizes of the crown, in metres. */
export interface Crown {
  /** The ball that a visitor leans in on. */
  middle: number;
  radius: number;
  /** The part of the crown that fish live in, and the height of the tentacle tips. */
  home: { height: number; radius: number; top: number };
}

/** The tube of one tentacle, drawn once for each chain, with what differs between them. */
function crownGeometry(shapes: Float32Array, bendPlanes: Float32Array) {
  const geometry = tentacleGeometry();
  geometry.instanceCount = shapes.length / 4;
  geometry.setAttribute('shape', new THREE.InstancedBufferAttribute(shapes, 4));
  geometry.setAttribute('bendPlane', new THREE.InstancedBufferAttribute(bendPlanes, 4));
  return geometry;
}

/** The tentacles' colours, and their shape along the moving chains. */
function tentacleMaterial(lights: ReefLights, chains: DrawnChains) {
  const varyings: TentacleVaryings = {
    vAlong: varying(vec3(0), 'vAlong'),
    vNormal: varying(vec3(0, 1, 0), 'vTentacleNormal'),
    vSkin: varying(vec3(0), 'vTentacleSkin'),
  };
  const { material, uneven } = tentacleSkin(lights, varyings);
  material.positionNode = tentaclePosition(chains, varyings);
  material.normalNode = transformNormalToView(normalize(normalize(varyings.vNormal).add(uneven.mul(0.1))));
  material.ior = 1.2;
  return material;
}

/** The flesh the tentacles grow from, and the bare skeleton stalks under it. */
async function loadBase(lights: ReefLights) {
  const mask = varying(attribute('mask', 'vec4'), 'vMask') as ShaderNode;
  const load = async (file: string, flesh: boolean) =>
    (await loadPieces(`assets/torch/${file}.glb`)).map(({ geometry, ...piece }) => ({
      geometry,
      material: baseMaterial({ geometry, ...piece }, flesh, mask, lights),
    }));
  return [...(await load('torch-disc', true)), ...(await load('torch-skeleton', false))];
}

/** What a planted torch coral offers beyond any other colony. */
export interface TorchColony extends Colony {
  /** The tentacles; the other parts hang under it. */
  mesh: THREE.Mesh;
  /** What presses on the tentacles: xyz in the coral's own space, w radius, 0 if unused. */
  bodies: THREE.Vector4[];
  /** Runs the tentacles up to a moment, for pictures of it that are taken out of turn. */
  warm(renderer: THREE.WebGPURenderer, time: number, steps?: number): void;
}

/**
 * A torch coral, as the `load` of its species. It always stands upright at its natural size: the
 * simulation of its tentacles knows where the coral is, but not how it is turned or scaled.
 */
export const tentacled =
  (crown: Crown) =>
  async ({ lights, renderer, startTime }: TankContext): Promise<CoralModel> => {
    const [{ meta, array }, base] = await Promise.all([
      loadBlob<TorchInfo>('assets/torch/torch'),
      loadBase(lights),
    ]);
    const { tentacles, points } = meta;
    const geometry = crownGeometry(array('tentacles'), array('refs'));
    const resting = { chains: array('chains'), tentacles, points };

    const plant = async ({ at, turn }: Seat, scale: number): Promise<TorchColony> => {
      if (scale !== 1 || turn.x || turn.y || turn.z)
        console.warn('A torch coral always stands upright at scale 1: its turn, lean and scale are ignored.');
      const mesh = new THREE.Mesh(geometry);
      mesh.position.copy(at);
      const { drawn, bodies, update, warm, part } = moveTentacles(resting, mesh.position);
      mesh.material = tentacleMaterial(lights, drawn);
      for (const { geometry, material } of base) mesh.add(new THREE.Mesh(geometry, material));
      mesh.traverse((object) => {
        object.castShadow = object.receiveShadow = true;
        object.frustumCulled = false;
      });
      warm(renderer, startTime);

      const above = (height: number) => at.clone().add(new THREE.Vector3(0, height, 0));
      const { home } = crown;
      return {
        object: mesh,
        centre: above(crown.middle),
        radius: crown.radius,
        // Soft: fish may push in, so there is nothing to steer round.
        solids: [],
        host: { at: above(home.height), radius: home.radius, top: at.y + home.top, part },
        tentacles: { chain: drawn.chain, points, count: tentacles },
        update: ({ renderer, time }: Frame) => update(renderer, time),
        mesh,
        bodies,
        warm,
      };
    };
    return { plant };
  };
