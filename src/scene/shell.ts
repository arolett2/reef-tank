// Everything round the reef: water surface, mirrors, painted back, glass, lamp, the room behind,
// and the veil of water between the glass and what you look at.
import * as THREE from 'three/webgpu';
import {
  cameraPosition,
  exp,
  float,
  fract,
  hash,
  instanceIndex,
  length,
  mix,
  output,
  positionWorld,
  reflector,
  sin,
  smoothstep,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { flow } from '../life-flow';
import { InTank, apparentWorld } from '../render/glass';
import { EVERYONE, MIRRORS, VIEWER } from '../render/layers';
import { kit, layer, on } from '../render/stage';
import { Fn, type ShaderNode } from '../render/tsl';
import { LAMP_HEIGHT, surface, type LampSetup } from '../render/water';
import { tidy, type TankSize } from '../tank';
import type { TankContext } from './part';

/** What a mirror's camera sees, as a set of layers. */
const MIRROR_LAYERS = (1 << EVERYONE) | (1 << MIRRORS);

const SIDES = [-1, 1];

/** The lamp's light on the wall behind the tank is brightest this far above the water, in metres. */
const GLOW_ABOVE_WATER = 0.25;

/** Drifting specks in a litre of water. */
const SPECKS_PER_LITRE = 4.5;

const TankBasicMaterial = InTank(THREE.MeshBasicNodeMaterial);
const TankStandardMaterial = InTank(THREE.MeshStandardNodeMaterial);

/**
 * Water between the glass and what you look at: red goes first, and fine particles add a faint blue
 * veil.
 */
export function waterVeil({ size, lights }: TankContext) {
  const seen: ShaderNode = varying(apparentWorld(positionWorld, cameraPosition), 'vSeen');
  // How far along the line of sight the front pane (z = 0) lies, and the point where it is crossed.
  const share = cameraPosition.z.div(cameraPosition.z.sub(seen.z).max(1e-3));
  const entry = mix(cameraPosition, seen, share);
  const path = layer('float', length(positionWorld.sub(entry)), 'haze').toVar();
  const lampPath = layer('float', float(size.water).sub(positionWorld.y).max(0), 'haze');
  // Absorption of red, green and blue per metre.
  const keep = exp(vec3(0.264, 0.05, 0.01).negate().mul(path.add(lampPath)));
  const veil = exp(path.mul(-0.1)).oneMinus();
  const glow = lights.glowRGB
    .mul(vec3(0.045, 0.085, 0.12))
    .mul(smoothstep(0, size.water, positionWorld.y).mul(0.6).add(0.4));
  return vec4(output.rgb.mul(keep).mul(veil.oneMinus()).add(glow.mul(veil)), output.a);
}

/** Adds a mesh at the given position and returns it. */
const put = (
  parent: THREE.Group,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
) => {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.frustumCulled = false;
  parent.add(mesh);
  return mesh;
};

/** Height at which the lamp's light on the wall behind the tank is brightest. */
const glowHeight = ({ water }: TankSize) => tidy(water + GLOW_ABOVE_WATER);

/** Adds a wall behind the tank, large enough to fill the view, and returns it. */
const putWall = (parent: THREE.Group, size: TankSize, material: THREE.Material) =>
  put(parent, new THREE.PlaneGeometry(7, 4), material, 0, glowHeight(size), -size.depth - 0.12);

/** A material outside the water: no lighting, no water veil. */
const dryMaterial = (options?: THREE.MeshBasicNodeMaterialParameters) => {
  const material = new THREE.MeshBasicNodeMaterial(options);
  material.fog = false;
  return material;
};

/**
 * A flat mirror. `place` moves its target to where the mirror stands and turns it to face the
 * water.
 */
const flatMirror = (parent: THREE.Group, place: (target: THREE.Object3D) => void) => {
  const mirror: any = reflector({ resolutionScale: 0.5, bounces: false, samples: 4 });
  place(mirror.target);
  parent.add(mirror.target);
  // The mirror is drawn from inside the first pass, which has lighting switched off; without this
  // it would be black.
  const inner = mirror.reflector;
  const draw = inner.updateBefore.bind(inner);
  const lit = new (THREE as any).Lighting();
  inner.updateBefore = (frame: any) => {
    const renderer = frame.renderer;
    const before = renderer.lighting;
    renderer.lighting = lit;
    try {
      return draw(frame);
    } finally {
      renderer.lighting = before;
    }
  };
  const makeCamera = inner.getVirtualCamera.bind(inner);
  inner.getVirtualCamera = (viewer: any) => {
    const camera = makeCamera(viewer);
    camera.layers.mask = MIRROR_LAYERS;
    return camera;
  };
  return mirror;
};

/**
 * The water surface from below and the two side panes. Beyond 48 degrees water-to-air is a perfect
 * mirror, and every sight line through the front pane is beyond it. Returns the three panes, the
 * surface first.
 */
function buildMirrors(group: THREE.Group, { size }: TankContext) {
  const { width, depth, water } = size;
  const panes: THREE.Mesh[] = [];
  const top = flatMirror(group, (target) => {
    target.position.set(0, water, -depth / 2);
    target.rotation.x = Math.PI / 2;
  });
  const wave: ShaderNode = varying(surface(positionWorld.xz)); // height and the two slopes
  top.uvNode = top.uvNode.add(vec2(wave.y, wave.z.negate()).mul(0.55));
  const topMaterial = new TankBasicMaterial({ side: THREE.DoubleSide });
  // The mirrored picture already holds the whole path through the water.
  topMaterial.fog = false;
  topMaterial.colorNode = top.rgb.mul(0.96);
  const surfacePane = put(
    group,
    new THREE.PlaneGeometry(width, depth, 160, 72).rotateX(Math.PI / 2),
    topMaterial,
    0,
    water,
    -depth / 2,
  );
  surfacePane.layers.set(VIEWER);
  panes.push(surfacePane);

  for (const side of SIDES) {
    const mirror = flatMirror(group, (target) => {
      target.position.set((side * width) / 2, 0, -depth / 2);
      target.rotation.y = (-side * Math.PI) / 2;
    });
    const material = new TankBasicMaterial({ side: THREE.DoubleSide });
    material.fog = false;
    material.colorNode = mirror.rgb.mul(vec3(0.88, 0.91, 0.9));
    const pane = put(
      group,
      new THREE.PlaneGeometry(depth, water, 40, 24).rotateY((-side * Math.PI) / 2),
      material,
      (side * width) / 2,
      water / 2,
      -depth / 2,
    );
    pane.layers.set(VIEWER);
    panes.push(pane);
  }
  return panes;
}

/** Plain panes that only the mirrors see, in place of what they cannot see or should not show. */
function buildMirrorStandIns(group: THREE.Group, { size, lights }: TankContext) {
  const { width, depth, water } = size;
  // The side mirrors cannot see the mirrored surface; without this they would look out through it
  // at the room wall.
  const lid = new TankBasicMaterial();
  const wave: ShaderNode = varying(surface(positionWorld.xz));
  lid.colorNode = lights.glowRGB.mul(vec3(0.007, 0.012, 0.021)).mul(wave.y.mul(6).add(1).max(0.2));
  put(
    group,
    new THREE.PlaneGeometry(width, depth, 40, 20).rotateX(Math.PI / 2),
    lid,
    0,
    water - 0.0005,
    -depth / 2,
  ).layers.set(MIRRORS);

  // Nor can the mirrors see each other: a plain blue pane stands in at each side, or the rippled
  // surface would mirror the brown room beyond.
  const blue = new TankBasicMaterial();
  blue.colorNode = lights.glowRGB
    .mul(vec3(0.006, 0.011, 0.02))
    .mul(smoothstep(0, water, positionWorld.y).mul(0.8).add(0.5));
  for (const side of SIDES)
    put(
      group,
      new THREE.PlaneGeometry(depth, water, 20, 12).rotateY((-side * Math.PI) / 2),
      blue,
      side * (width / 2 + 0.0005),
      water / 2,
      -depth / 2,
    ).layers.set(MIRRORS);

  // Near the edges the waves bend the view past the top of the panes, onto the wall behind the tank. In
  // the mirrors a wall in the colour of the lit back pane takes its place, or brown flecks would dot the
  // surface. It stands outside the water, so its colour already holds the blue veil.
  const backdrop = dryMaterial();
  backdrop.colorNode = lights.glowRGB.mul(vec3(0.012, 0.018, 0.028));
  putWall(group, size, backdrop).layers.set(MIRRORS);
}

/** Painted back pane. */
function buildBack(group: THREE.Group, { size }: TankContext) {
  const { width, depth, water } = size;
  const paint = new TankStandardMaterial({ color: 0x060b14, roughness: 1 });
  // Two wide lamps and a tank full of scattered light leave only faint shadows back there.
  const receivedShadow = (shadow: ShaderNode): ShaderNode => {
    const faint: ShaderNode = mix(float(0.62), float(1), shadow);
    return kit.in ? faint.sub(1).mul(on('shadow')).add(1) : faint;
  };
  // three's types leave out the argument
  paint.receivedShadowNode = receivedShadow as () => THREE.Node;
  const back = put(group, new THREE.PlaneGeometry(width, water, 64, 32), paint, 0, water / 2, -depth);
  back.receiveShadow = true;
  return back;
}

/** The wall behind the tank and the cabinet under it. */
function buildRoom(group: THREE.Group, { size, lights }: TankContext) {
  const { width, depth, glass } = size;
  const wallMaterial = dryMaterial();
  // Light leaking from the lamp and the tank onto the wall behind, with a little grain.
  wallMaterial.colorNode = Fn(() => {
    const fromLamp = length(positionWorld.xy.sub(vec2(0, glowHeight(size))).mul(vec2(0.62, 1)));
    const glow = exp(fromLamp.mul(-3.1)).mul(0.1).add(0.0035);
    return lights.glowRGB
      .mul(vec3(0.82, 0.78, 0.74))
      .mul(glow)
      .mul(
        hash(uv().mul(4096).floor().dot(vec2(1, 4096)))
          .mul(0.03)
          .add(0.985),
      );
  })();
  const wall = putWall(group, size, wallMaterial);
  wall.layers.set(VIEWER); // the mirrors have a stand-in for it

  const cabinetMaterial = dryMaterial();
  cabinetMaterial.colorNode = lights.glowRGB
    .mul(vec3(0.6, 0.5, 0.42))
    .mul(exp(positionWorld.y.mul(5)).mul(0.016).add(0.0025));
  const cabinet = put(
    group,
    new THREE.BoxGeometry(width + 0.05, 0.8, depth + 0.06),
    cabinetMaterial,
    0,
    -0.4 - glass,
    -depth / 2,
  );
  return { wall, cabinet };
}

/** Rimless glass: only its polished edges and the water line are visible. */
function buildGlass(group: THREE.Group, { size, lights }: TankContext) {
  const { width, height, water, glass } = size;
  const first = group.children.length;

  // Looking into the cut edge: dark green through 12 mm of glass, a bright hairline where each
  // corner is ground, uneven along its length. `across` runs 0 to 1 over the thickness, `along` is
  // in metres.
  const edgeMaterial = dryMaterial();
  const hairline = (across: ShaderNode) =>
    smoothstep(0.1, 0, across).add(smoothstep(0.93, 1, across).mul(0.7));
  const cutGlass = (across: ShaderNode, along: ShaderNode) =>
    lights.glowRGB.mul(
      mix(vec3(0.004, 0.013, 0.013), vec3(0.03, 0.06, 0.056), hairline(across)).mul(
        sin(along.mul(7))
          .mul(0.22)
          .add(sin(along.mul(17.3).add(1)).mul(0.12))
          .add(0.8),
      ),
    );
  edgeMaterial.colorNode = cutGlass(uv().y, positionWorld.x);
  const uprightMaterial = dryMaterial();
  uprightMaterial.colorNode = cutGlass(
    positionWorld.x
      .abs()
      .sub(width / 2)
      .div(glass),
    positionWorld.y,
  );
  put(group, new THREE.BoxGeometry(width + 2 * glass, 0.0016, glass), edgeMaterial, 0, height, glass / 2);
  for (const side of SIDES)
    put(
      group,
      new THREE.BoxGeometry(glass, height, 0.002),
      uprightMaterial,
      side * (width / 2 + glass / 2),
      height / 2,
      glass,
    );
  put(group, new THREE.BoxGeometry(width + 2 * glass, glass, 0.002), edgeMaterial, 0, -glass / 2, glass);

  // The meniscus: water climbs the glass by 2-3 mm and catches the lamp here and there.
  const lineMaterial = dryMaterial({ transparent: true, depthWrite: false });
  const lap = sin(positionWorld.x.mul(31).add(flow.time.mul(0.9)))
    .add(sin(positionWorld.x.mul(83).sub(flow.time.mul(1.7))))
    .add(sin(positionWorld.x.mul(14).sub(flow.time.mul(0.5))))
    .mul(0.16)
    .add(0.42)
    .clamp(0.08, 1);
  lineMaterial.colorNode = lights.glowRGB.mul(0.5);
  lineMaterial.opacityNode = smoothstep(0, 0.5, uv().y)
    .mul(smoothstep(1, 0.5, uv().y))
    .mul(lap);
  put(group, new THREE.PlaneGeometry(width, 0.0032), lineMaterial, 0, water + 0.001, 0.0004).layers.set(
    VIEWER,
  );

  // Above the water line you look through dry glass at the inside of the back pane.
  const aboveMaterial = dryMaterial();
  aboveMaterial.colorNode = lights.glowRGB.mul(vec3(0.008, 0.012, 0.018));
  put(group, new THREE.PlaneGeometry(width, height - water), aboveMaterial, 0, (height + water) / 2, -0.0005);

  return group.children.slice(first) as THREE.Mesh[];
}

/** Lamp: a slim aluminium bar with its emitters, hung on two thin rods. */
function buildLamp(group: THREE.Group, { size, lights }: TankContext, { bar }: LampSetup) {
  const lampY = size.water + LAMP_HEIGHT; // of the emitters, above the tank floor
  const lampZ = -size.depth / 2;
  const first = group.children.length;
  const metal = new THREE.MeshStandardNodeMaterial({ color: 0x32363b, roughness: 0.42, metalness: 0.0 });
  metal.fog = false;
  put(group, new THREE.BoxGeometry(bar, 0.022, 0.17), metal, 0, lampY + 0.014, lampZ);
  const emitter = dryMaterial();
  emitter.colorNode = lights.glowRGB.mul(5);
  for (const x of lights.xs)
    put(group, new THREE.CylinderGeometry(0.035, 0.035, 0.003, 32), emitter, x, lampY + 0.002, lampZ);
  const rodX = tidy(bar / 2 - 0.07);
  for (const x of [-rodX, rodX])
    put(group, new THREE.CylinderGeometry(0.0018, 0.0018, 1.2, 8), metal, x, lampY + 0.62, lampZ);
  return group.children.slice(first) as THREE.Mesh[];
}

/**
 * Marine snow: specks and pump microbubbles. Plain to see from close by, and only a hint of them from
 * across the room.
 */
function buildSnow(group: THREE.Group, { size, lights }: TankContext) {
  const { width, depth, water } = size;
  const material = new THREE.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  /** One of several independent random numbers, 0 to 1, that belong to each speck. */
  const random = (which: number) => hash(instanceIndex.add(which * 977));
  const position = Fn(() => {
    const drift = flow.time.mul(0.012);
    const home = vec3(random(1), random(2), random(3)).toVar();
    return vec3(
      fract(home.x.add(drift.mul(random(4).sub(0.35))))
        .sub(0.5)
        .mul(width * 0.97),
      fract(home.y.sub(drift.mul(random(5).mul(0.5))))
        .mul(water * 0.96)
        .add(0.01),
      fract(home.z.add(sin(flow.time.mul(0.13).add(random(6).mul(6.28))).mul(0.012)))
        .mul(-depth * 0.96)
        .sub(0.005),
    );
  })();
  const spot = varying(position); // where it really is, for the light
  material.fog = false;
  // The glass bends the middle of each speck; three.js then makes a square of it that faces the eye.
  material.positionNode = apparentWorld(position, cameraPosition);
  material.scaleNode = random(7).pow(5).mul(0.0009).add(0.0003);
  material.colorNode = Fn(() => {
    const radius = length(uv().sub(0.5)).mul(2);
    return vec4(lights.glowRGB.mul(0.7).mul(lights.caustic(spot, 0).x.pow(1.5)), smoothstep(1, 0.2, radius));
  })();
  const snow = new THREE.Sprite(material);
  snow.count = Math.round(width * depth * water * 1000 * SPECKS_PER_LITRE);
  snow.frustumCulled = false;
  snow.layers.set(VIEWER);
  group.add(snow);
}

/**
 * Builds it all. `parts` are the pieces that the behind-the-scenes tour moves and hides. Without
 * `mirrors` you look through the side panes and the water surface into the dark room.
 */
export function buildShell(context: TankContext, lamp: LampSetup, { mirrors }: { mirrors: boolean }) {
  const object = new THREE.Group();
  const panes = mirrors ? buildMirrors(object, context) : [];
  buildMirrorStandIns(object, context);
  const back = buildBack(object, context);
  const { wall, cabinet } = buildRoom(object, context);
  const glass = buildGlass(object, context);
  const lampParts = buildLamp(object, context, lamp);
  buildSnow(object, context);
  return { object, parts: { panes, back, wall, cabinet, glass, lamp: lampParts } };
}

/** The pieces that the tour moves and hides. */
export type ShellParts = ReturnType<typeof buildShell>['parts'];
