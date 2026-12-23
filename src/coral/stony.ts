/**
 * Stony corals made from scans: how a species' colours become skin, and the switch between the light
 * and the detailed model. The colours themselves are in src/coral/species.
 */
import * as THREE from 'three/webgpu';
import {
  attribute,
  float,
  mix,
  normalMap,
  positionGeometry,
  smoothstep,
  texture,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { living, pigment } from '../render/living-material';
import { tune } from '../render/stage';
import { EVERYONE, MIRRORS, VIEWER } from '../render/layers';
import type { ReefLights } from '../render/water';
import type { Seat } from '../scene/aquascape';
import type { Ball, TankContext } from '../scene/part';
import { loadBlob } from '../util/blob';
import { loadPair, type Pair, type Piece } from '../util/glb';
import { cupField, loadCups, type Cups } from './cups';
import { polypField, type PolypLook } from './polyps';
import type { Colony, CoralModel } from './species/species';

type RGB = [number, number, number];
/** Name of a fluorescent pigment and how strongly it shines. */
type Glow = [Parameters<typeof pigment>[1], number];

/** How one species is coloured. Colours are linear red, green, blue. */
export interface Skin {
  body: RGB;
  /** Growing tips and thin edges. */
  edge: RGB;
  /** Pits and the valleys between ridges. */
  valley: RGB;
  /** Colour of light that has passed through the flesh. */
  tissue: RGB;
  glowBody?: Glow;
  glowEdge?: Glow;
  glowValley?: Glow;
  /** Small polyps drawn close up; the numbers are explained at PolypLook. */
  polyp?: {
    color: RGB;
    glow?: Glow;
    reach?: number;
    thick?: number;
    open?: number;
    lift?: number;
  };
  /** Whether separate cup models are planted on the skin (see cups.ts). */
  cups?: boolean;
  /** Valley depth at which the valley colour starts and is complete, 0-1. */
  pit?: [number, number];
  /**
   * What grows on its dead foot: 'rock' carries on the reef rock's own stone pattern, so that foot
   * and rock read as one piece; 'algae', the usual one, is a plain crust.
   */
  crust?: 'rock' | 'algae';
  /** Every polyp has its own shade; the darkest are this far towards deep wine red, 0-1. */
  wine?: number;
  /** Strength of the detail picture. */
  detail?: number;
  rough?: number;
  scatter?: number;
}

/** Within this many metres of a coral's surface the detailed model is drawn. */
const CLOSE_UP = 0.75;

/** The parts of a coral's .json file used here. */
interface StonyInfo {
  layout: Record<string, { offset: number; shape: number[] }>;
  /** Balls that stand in for the coral, in its own space. */
  spheres: Ball[];
}

/** What the skin of one coral is made from. */
interface SkinSource {
  skin: Skin;
  lights: ReefLights;
  /** Height of the colony in its own metres. */
  high: number;
}

const rgb = (v: RGB) => vec3(...v);

/** 1 on the foot of a colony, which is old skeleton under crust, not flesh. */
const deadFoot = (high: number, mask: any, detail: any) =>
  (smoothstep(high * 0.3, high * 0.1, positionGeometry.y.add(detail.mul(high * 0.18))) as any)
    .mul(smoothstep(0.75, 0.45, mask.a))
    .max(smoothstep(0.22, 0.02, mask.r.add(detail.mul(0.12))));

/** Colour of the crust on dead skeleton. */
function crustColour(crust: Skin['crust'], detail: any, blotch: any) {
  if (crust === 'rock')
    return mix(
      vec3(0.65, 0.49, 0.355).mul(detail.add(0.47).mul(2.45).clamp(0.05, 1.05)),
      vec3(0.32, 0.106, 0.176).mul(float(0.47).sub(detail).mul(2.6).clamp(0.05, 1.05)),
      smoothstep(-0.04, 0.1, detail),
    );
  return mix(vec3(0.2, 0.17, 0.13), vec3(0.2, 0.075, 0.12), smoothstep(-0.05, 0.1, detail)).mul(blotch);
}

/** Sum of the pigments a skin has, or null. */
const skinGlow = (skin: Skin, lights: ReefLights, tip: any, thin: any, pit: any) =>
  [
    skin.glowBody && pigment(lights, ...skin.glowBody),
    skin.glowEdge && pigment(lights, ...skin.glowEdge).mul(tip.mul(0.85).add(thin.mul(0.15))),
    skin.glowValley && pigment(lights, ...skin.glowValley).mul(pit),
  ]
    .filter(Boolean)
    .reduce((sum: any, part: any) => (sum ? sum.add(part) : part), null as any);

/**
 * Skin of one version of the model, or of its cups, which bring their own mask (`given`) and
 * have no pictures. mask: r = thickness in cm, 0 on dead skeleton; g = growing tip; b = valley;
 * a = open to the light.
 */
function stonyMaterial(
  { skin, lights, high }: SkinSource,
  pictures: Pick<Piece, 'map' | 'normalMap'>,
  given?: any,
) {
  const mask = given ?? (varying(attribute('mask', 'vec4')) as any);
  const thickness = mask.r.mul(10); // mm
  const tip = smoothstep(0.08, 0.85, mask.g);
  const pit = smoothstep(...(skin.pit ?? ([0.15, 0.8] as const)), mask.b);
  const detail = pictures.map ? (texture(pictures.map).r.sub(0.5) as any) : float(0);
  const blotch = detail.mul(skin.detail ?? 1.1).add(1);
  const hollow = smoothstep(0.05, 0.75, mask.a).mul(0.72).add(0.28);
  const foot = given ? float(0) : deadFoot(high, mask, detail);
  const crust = crustColour(skin.crust, detail, blotch);
  const wine: any = skin.wine ? smoothstep(0.0, -0.46, detail).mul(skin.wine) : float(0);
  const edge = tip.mul(wine.oneMinus());
  const thin = smoothstep(2.5, 0.4, thickness);
  const glow = skinGlow(skin, lights, tip, thin, pit);
  return living({
    color: mix(
      mix(
        mix(mix(rgb(skin.body), vec3(0.15, 0.012, 0.016), wine), rgb(skin.valley), pit),
        rgb(skin.edge),
        edge,
      ).mul(blotch),
      crust,
      foot,
    ).mul(hollow),
    glow: glow?.mul(blotch).mul(foot.oneMinus()).mul(hollow),
    tissue: mix(mix(rgb(skin.tissue), vec3(0.22, 0.022, 0.024), wine), rgb(skin.edge), edge)
      .mul(foot.oneMinus())
      .mul(hollow),
    thicknessMM: thickness.mul(0.55).add(0.25),
    ao: mask.a.pow(1.2),
    scatter: float(skin.scatter ?? 0.16).mul(mask.a.mul(0.8).add(0.2)),
    seep: vec3(0.1, 0.075, 0.05),
    // a cup is thin, but the finger it stands on lets light in as far as its own skin does
    softShadowMM: given ? float(2.6) : undefined,
    roughness: float(skin.rough ?? 0.5),
    normal: pictures.normalMap ? normalMap(texture(pictures.normalMap), vec2(1, 1)) : undefined,
    wrap: 0.4,
    hint: vec3(mask.r, tip, pit),
  });
}

/**
 * Cups take their tip colour and shade from the skin under them (baked by colony.py); only
 * their lips pale a little.
 */
const cupMask = (mask: any, tip: any, seed: any, foot: any, shade: any) =>
  vec4(
    mask.r.mul(foot.oneMinus()).add(foot.mul(0.25)),
    tip.add(mask.g.mul(seed.mul(0.1).add(0.06))),
    mask.b.mul(0.8),
    mask.a.pow(0.7).mul(foot.mul(-0.3).add(1)).mul(shade.mul(0.65).add(0.35)),
  );

const polypLook = (polyp: NonNullable<Skin['polyp']>, lights: ReefLights): PolypLook => ({
  color: rgb(polyp.color),
  tissue: rgb(polyp.color).mul(1.3).min(1),
  glow: polyp.glow ? pigment(lights, ...polyp.glow) : vec3(0),
  reach: polyp.reach,
  thick: polyp.thick,
  open: polyp.open,
  lift: polyp.lift,
});

/** The files of one species and what is made from them once, for all its colonies. */
interface Loaded {
  skin: Skin;
  lights: ReefLights;
  source: SkinSource;
  model: Pair;
  nearMaterial: any;
  farMaterial: any;
  spheres: Ball[];
  /** Eight numbers for each polyp, see polyps.ts. */
  polyps: Float32Array;
  cups: Cups | null;
  /** Where its colonies stand: tells the loader how near the camera is to them. */
  places: THREE.Vector3[];
}

/** The small things that only the near eye sees: polyps, and cups on branching corals. */
function plantDetail({ skin, lights, source, polyps, cups }: Loaded, object: THREE.Object3D) {
  const points = cups ? cups.polyps : polyps;
  const field =
    skin.polyp && points.length ? polypField(points, object, polypLook(skin.polyp, lights)) : null;
  const grown = cups
    ? cupField(cups, object, (mask, tip, seed, foot, shade) =>
        stonyMaterial(source, { map: null, normalMap: null }, cupMask(mask, tip, seed, foot, shade)),
      )
    : null;
  return {
    update(camera: THREE.PerspectiveCamera) {
      field?.update(camera);
      grown?.update(camera);
    },
    hide() {
      if (field) field.mesh.visible = false;
      grown?.hide();
    },
  };
}

/** Puts one colony in its seat. */
function plant(loaded: Loaded, seat: Seat, scale: number): Colony {
  const { model, nearMaterial, farMaterial, spheres, places } = loaded;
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
  places.push(object.position);
  model.whenFull((geometry) => {
    near.geometry = geometry;
  });
  const detail = plantDetail(loaded, object);

  const box = new THREE.Box3().setFromObject(far);
  const centre = box.getCenter(new THREE.Vector3());
  const radius = box.getSize(new THREE.Vector3()).length() / 2;
  return {
    object,
    centre,
    radius,
    solids: spheres.map(([x, y, z, r]) => {
      const middle = object.localToWorld(new THREE.Vector3(x, y, z));
      return [middle.x, middle.y, middle.z, r * scale];
    }),
    seenFrom(camera) {
      const close = !tune.light && camera.position.distanceTo(centre) < radius + CLOSE_UP;
      near.visible = close;
      far.layers.set(close ? MIRRORS : EVERYONE);
      if (close) detail.update(camera);
      else detail.hide();
    },
  };
}

/**
 * A stony coral from a scan, as the `load` of its species. Its files are in assets/<folder>. Colour
 * comes from where flesh is (tips, valleys, thin edges), never from the museum photograph.
 */
export const stony =
  (folder: string, skin: Skin) =>
  async ({ lights, renderer }: TankContext): Promise<CoralModel> => {
    const base = `assets/${folder}/${folder}`;
    const places: THREE.Vector3[] = [];
    const [model, { meta, array }] = await Promise.all([
      loadPair(base, renderer, places),
      loadBlob<StonyInfo>(base),
    ]);
    model.mid.geometry.computeBoundingBox();
    const source: SkinSource = { skin, lights, high: model.mid.geometry.boundingBox!.max.y };
    const loaded: Loaded = {
      skin,
      lights,
      source,
      model,
      nearMaterial: stonyMaterial(source, model.close),
      farMaterial: stonyMaterial(source, model.mid),
      spheres: meta.spheres,
      polyps: array('polyps'),
      cups: skin.cups ? await loadCups(folder) : null,
      places,
    };
    return { plant: async (seat, scale) => plant(loaded, seat, scale) };
  };
