// Everything round the reef: water surface, mirrors, painted back, glass, lamp, the room behind,
// and the veil of water between the glass and what you look at.
import * as THREE from 'three/webgpu';
import {
  Fn as FnT,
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
  time,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { InTank, apparentWorld } from '../render/glass';
import { kit, layer, on } from '../render/stage';
import { surface, type ReefLights } from '../render/water';
import { TANK } from '../tank';

/** three's TSL types do not cover everything used here, so shader expressions are untyped. */
type Tsl = any;
const Fn = FnT as Tsl;

/**
 * Render layers. Layer 0 is seen by everyone. Layer 1 is seen by the viewer but not by the mirrors:
 * the mirrors themselves, polyps and particles. Layer 2 is seen by the mirrors only.
 */
export const VIEWER_ONLY = 1;
const MIRRORS_ONLY = 2;
/** What a mirror's camera sees: layers 0 and 2. */
const MIRROR_LAYERS = 0b101;

const { width: WIDTH, depth: DEPTH, height: HEIGHT, water: WATER, glass: GLASS } = TANK;
const SIDES = [-1, 1];

/** Height of the lamp's emitters, in metres above the tank floor. */
const LAMP_Y = WATER + 0.2;
/** Drifting specks. */
const SPECKS = 1500;

const TankBasicMaterial = InTank(THREE.MeshBasicNodeMaterial);
const TankStandardMaterial = InTank(THREE.MeshStandardNodeMaterial);

/**
 * Water between the glass and what you look at: red goes first, and fine particles add a faint blue
 * veil.
 */
export function waterVeil(lights: ReefLights) {
  const seen = varying(apparentWorld(positionWorld, cameraPosition), 'vSeen') as Tsl;
  // How far along the line of sight the front pane (z = 0) lies, and the point where it is crossed.
  const share = cameraPosition.z.div(cameraPosition.z.sub(seen.z).max(1e-3));
  const entry = mix(cameraPosition, seen, share);
  const path = layer('float', length(positionWorld.sub(entry)), 'haze').toVar();
  const lampPath = layer('float', float(WATER).sub(positionWorld.y).max(0), 'haze');
  // Absorption of red, green and blue per metre.
  const keep = exp(vec3(0.264, 0.05, 0.01).negate().mul(path.add(lampPath)));
  const veil = exp(path.mul(-0.1)).oneMinus();
  const glow = (lights.rgb as Tsl)
    .mul(vec3(0.045, 0.085, 0.12))
    .mul(smoothstep(0, WATER, positionWorld.y).mul(0.6).add(0.4));
  return vec4(output.rgb.mul(keep).mul(veil.oneMinus()).add(glow.mul(veil)), output.a);
}

/** Adds a mesh at the given position and returns it. */
const put = (parent: THREE.Group, geometry: THREE.BufferGeometry, material: any, x = 0, y = 0, z = 0) => {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.frustumCulled = false;
  parent.add(mesh);
  return mesh;
};

/** A material outside the water: no lighting, no water veil. */
const dryMaterial = (options?: any): any => {
  const material: any = new THREE.MeshBasicNodeMaterial(options);
  material.fog = false;
  return material;
};

/**
 * A flat mirror. `place` moves its target to where the mirror stands and turns it to face the
 * water.
 */
const flatMirror = (scene: THREE.Scene, place: (target: THREE.Object3D) => void) => {
  const mirror: any = reflector({ resolutionScale: 0.5, bounces: false, samples: 4 });
  place(mirror.target);
  scene.add(mirror.target);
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
function buildMirrors(scene: THREE.Scene, group: THREE.Group) {
  const panes: THREE.Mesh[] = [];
  const top = flatMirror(scene, (target) => {
    target.position.set(0, WATER, -DEPTH / 2);
    target.rotation.x = Math.PI / 2;
  });
  const wave = varying(surface(positionWorld.xz)) as Tsl; // height and the two slopes
  top.uvNode = top.uvNode.add(vec2(wave.y, wave.z.negate()).mul(0.55));
  const topMaterial: any = new TankBasicMaterial({ side: THREE.DoubleSide } as any);
  // The mirrored picture already holds the whole path through the water.
  topMaterial.fog = false;
  topMaterial.colorNode = top.rgb.mul(0.96);
  const water = put(
    group,
    new THREE.PlaneGeometry(WIDTH, DEPTH, 160, 72).rotateX(Math.PI / 2),
    topMaterial,
    0,
    WATER,
    -DEPTH / 2,
  );
  water.layers.set(VIEWER_ONLY);
  panes.push(water);

  for (const side of SIDES) {
    const mirror = flatMirror(scene, (target) => {
      target.position.set((side * WIDTH) / 2, 0, -DEPTH / 2);
      target.rotation.y = (-side * Math.PI) / 2;
    });
    const material: any = new TankBasicMaterial({ side: THREE.DoubleSide } as any);
    material.fog = false;
    material.colorNode = mirror.rgb.mul(vec3(0.88, 0.91, 0.9));
    const pane = put(
      group,
      new THREE.PlaneGeometry(DEPTH, WATER, 40, 24).rotateY((-side * Math.PI) / 2),
      material,
      (side * WIDTH) / 2,
      WATER / 2,
      -DEPTH / 2,
    );
    pane.layers.set(VIEWER_ONLY);
    panes.push(pane);
  }
  return panes;
}

/** Plain panes that only the mirrors see, in place of the mirrors they cannot see themselves. */
function buildMirrorStandIns(group: THREE.Group, lights: ReefLights) {
  // The side mirrors cannot see the mirrored surface; without this they would look out through it
  // at the room wall.
  const lid: any = new TankBasicMaterial();
  lid.colorNode = (lights.rgb as Tsl)
    .mul(vec3(0.007, 0.012, 0.021))
    .mul((varying(surface(positionWorld.xz)) as Tsl).y.mul(6).add(1).max(0.2));
  put(
    group,
    new THREE.PlaneGeometry(WIDTH, DEPTH, 40, 20).rotateX(Math.PI / 2),
    lid,
    0,
    WATER - 0.0005,
    -DEPTH / 2,
  ).layers.set(MIRRORS_ONLY);

  // Nor can the mirrors see each other: a plain blue pane stands in at each side, or the rippled
  // surface would mirror the brown room beyond.
  const blue: any = new TankBasicMaterial();
  blue.colorNode = (lights.rgb as Tsl)
    .mul(vec3(0.006, 0.011, 0.02))
    .mul(smoothstep(0, WATER, positionWorld.y).mul(0.8).add(0.5));
  for (const side of SIDES)
    put(
      group,
      new THREE.PlaneGeometry(DEPTH, WATER, 20, 12).rotateY((-side * Math.PI) / 2),
      blue,
      side * (WIDTH / 2 + 0.0005),
      WATER / 2,
      -DEPTH / 2,
    ).layers.set(MIRRORS_ONLY);
}

/** Painted back pane. */
function buildBack(group: THREE.Group) {
  const paint: any = new TankStandardMaterial({ color: 0x060b14, roughness: 1 } as any);
  // Two wide lamps and a tank full of scattered light leave only faint shadows back there.
  paint.receivedShadowNode = (shadow: Tsl) => {
    const faint = mix(float(0.62), float(1), shadow) as Tsl;
    return kit.in ? faint.sub(1).mul(on('shadow')).add(1) : faint;
  };
  const back = put(group, new THREE.PlaneGeometry(WIDTH, WATER, 64, 32), paint, 0, WATER / 2, -DEPTH);
  back.receiveShadow = true;
  return back;
}

/** The wall behind the tank and the cabinet under it. */
function buildRoom(group: THREE.Group, lights: ReefLights) {
  const spill = (lights.rgb as Tsl).mul(uniform(1));
  const wallMaterial = dryMaterial();
  // Light leaking from the lamp and the tank onto the wall behind, with a little grain.
  wallMaterial.colorNode = Fn(() => {
    const fromLamp = length(positionWorld.xy.sub(vec2(0, 0.8)).mul(vec2(0.62, 1)));
    const glow = exp(fromLamp.mul(-3.1)).mul(0.1).add(0.0035);
    return spill
      .mul(vec3(0.82, 0.78, 0.74))
      .mul(glow)
      .mul(
        hash(uv().mul(4096).floor().dot(vec2(1, 4096)))
          .mul(0.03)
          .add(0.985),
      );
  })();
  const wall = put(group, new THREE.PlaneGeometry(7, 4), wallMaterial, 0, 0.8, -DEPTH - 0.12);

  const cabinetMaterial = dryMaterial();
  cabinetMaterial.colorNode = spill
    .mul(vec3(0.6, 0.5, 0.42))
    .mul(exp(positionWorld.y.mul(5)).mul(0.016).add(0.0025));
  const cabinet = put(
    group,
    new THREE.BoxGeometry(WIDTH + 0.05, 0.8, DEPTH + 0.06),
    cabinetMaterial,
    0,
    -0.4 - GLASS,
    -DEPTH / 2,
  );
  return { wall, cabinet };
}

/** Rimless glass: only its polished edges and the water line are visible. */
function buildGlass(group: THREE.Group, lights: ReefLights) {
  const first = group.children.length;

  // Looking into the cut edge: dark green through 12 mm of glass, a bright hairline where each
  // corner is ground, uneven along its length. `across` runs 0 to 1 over the thickness, `along` is
  // in metres.
  const edgeMaterial = dryMaterial();
  const hairline = (across: Tsl) => smoothstep(0.1, 0, across).add(smoothstep(0.93, 1, across).mul(0.7));
  const cutGlass = (across: Tsl, along: Tsl) =>
    (lights.rgb as Tsl).mul(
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
      .sub(WIDTH / 2)
      .div(GLASS),
    positionWorld.y,
  );
  put(group, new THREE.BoxGeometry(WIDTH + 2 * GLASS, 0.0016, GLASS), edgeMaterial, 0, HEIGHT, GLASS / 2);
  for (const side of SIDES)
    put(
      group,
      new THREE.BoxGeometry(GLASS, HEIGHT, 0.002),
      uprightMaterial,
      side * (WIDTH / 2 + GLASS / 2),
      HEIGHT / 2,
      GLASS,
    );
  put(group, new THREE.BoxGeometry(WIDTH + 2 * GLASS, GLASS, 0.002), edgeMaterial, 0, -GLASS / 2, GLASS);

  // The meniscus: water climbs the glass by 2-3 mm and catches the lamp here and there.
  const lineMaterial = dryMaterial({ transparent: true, depthWrite: false });
  const lap = sin(positionWorld.x.mul(31).add(time.mul(0.9)))
    .add(sin(positionWorld.x.mul(83).sub(time.mul(1.7))))
    .add(sin(positionWorld.x.mul(14).sub(time.mul(0.5))))
    .mul(0.16)
    .add(0.42)
    .clamp(0.08, 1);
  lineMaterial.colorNode = (lights.rgb as Tsl).mul(0.5);
  lineMaterial.opacityNode = smoothstep(0, 0.5, uv().y)
    .mul(smoothstep(1, 0.5, uv().y))
    .mul(lap);
  put(group, new THREE.PlaneGeometry(WIDTH, 0.0032), lineMaterial, 0, WATER + 0.001, 0.0004).layers.set(
    VIEWER_ONLY,
  );

  // Above the water line you look through dry glass at the inside of the back pane.
  const aboveMaterial = dryMaterial();
  aboveMaterial.colorNode = (lights.rgb as Tsl).mul(vec3(0.008, 0.012, 0.018));
  put(group, new THREE.PlaneGeometry(WIDTH, HEIGHT - WATER), aboveMaterial, 0, (HEIGHT + WATER) / 2, -0.0005);

  return group.children.slice(first) as THREE.Mesh[];
}

/** Lamp: a slim aluminium bar with its emitters, hung on two thin rods. */
function buildLamp(group: THREE.Group, lights: ReefLights) {
  const first = group.children.length;
  const metal: any = new THREE.MeshStandardNodeMaterial({ color: 0x32363b, roughness: 0.42, metalness: 0.0 });
  metal.fog = false;
  put(group, new THREE.BoxGeometry(0.98, 0.022, 0.17), metal, 0, LAMP_Y + 0.014, -DEPTH / 2);
  const emitter = dryMaterial();
  emitter.colorNode = (lights.rgb as Tsl).mul(5);
  for (const x of lights.xs)
    put(group, new THREE.CylinderGeometry(0.035, 0.035, 0.003, 32), emitter, x, LAMP_Y + 0.002, -DEPTH / 2);
  for (const x of [-0.42, 0.42])
    put(group, new THREE.CylinderGeometry(0.0018, 0.0018, 1.2, 8), metal, x, LAMP_Y + 0.62, -DEPTH / 2);
  return group.children.slice(first) as THREE.Mesh[];
}

/**
 * Marine snow: specks and pump microbubbles, plainly there even from across the room in photos of
 * real tanks.
 */
function buildSnow(group: THREE.Group, lights: ReefLights) {
  const material: any = new (InTank(THREE.SpriteNodeMaterial as any) as any)({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  /** One of several independent random numbers, 0 to 1, that belong to each speck. */
  const random = (which: number) => hash(instanceIndex.add(which * 977));
  const position = Fn(() => {
    const drift = time.mul(0.012);
    const home = vec3(random(1), random(2), random(3)).toVar();
    return vec3(
      fract(home.x.add(drift.mul(random(4).sub(0.35))))
        .sub(0.5)
        .mul(WIDTH * 0.97),
      fract(home.y.sub(drift.mul(random(5).mul(0.5))))
        .mul(WATER * 0.96)
        .add(0.01),
      fract(home.z.add(sin(time.mul(0.13).add(random(6).mul(6.28))).mul(0.012)))
        .mul(-DEPTH * 0.96)
        .sub(0.005),
    );
  })();
  const spot = varying(position) as Tsl;
  material.fog = false;
  material.positionNode = position;
  material.scaleNode = random(7).pow(5).mul(0.0011).add(0.0003);
  material.colorNode = Fn(() => {
    const radius = length(uv().sub(0.5)).mul(2);
    return vec4(
      (lights.rgb as Tsl).mul(1.3).mul((lights.caustic(spot, 0) as Tsl).x.pow(1.5)),
      smoothstep(1, 0.2, radius),
    );
  })();
  const snow: any = new THREE.Sprite(material);
  snow.count = SPECKS;
  snow.frustumCulled = false;
  snow.layers.set(VIEWER_ONLY);
  group.add(snow);
}

/**
 * Builds it all into the scene. `parts` are the pieces that the behind-the-scenes tour moves and
 * hides.
 */
export function buildShell(scene: THREE.Scene, lights: ReefLights, opts: { mirrors?: boolean } = {}) {
  const group = new THREE.Group();
  scene.add(group);
  const panes = opts.mirrors !== false ? buildMirrors(scene, group) : [];
  buildMirrorStandIns(group, lights);
  const back = buildBack(group);
  const { wall, cabinet } = buildRoom(group, lights);
  const glass = buildGlass(group, lights);
  const lamp = buildLamp(group, lights);
  buildSnow(group, lights);
  return { parts: { panes, back, wall, cabinet, glass, lamp } };
}
