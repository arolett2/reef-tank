/**
 * Stony corals made from scans: their colours, and the switch between the light and the
 * detailed model.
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
import type { ReefLights } from '../render/water';
import { loadBlob } from '../util/blob';
import { loadPair, type Piece } from '../util/glb';
import { cupField, loadCups } from './cups';
import { polypField, type PolypLook } from './polyps';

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
  /** Strength of the detail picture. */
  detail?: number;
  rough?: number;
  scatter?: number;
}

/** Colours per species, named after their asset folders. */
export const SKINS: Record<string, Skin> = {
  hyacinthus: {
    body: [0.075, 0.115, 0.045],
    edge: [0.195, 0.11, 0.46],
    valley: [0.045, 0.055, 0.02],
    tissue: [0.2, 0.3, 0.09],
    glowBody: ['green', 0.22],
    glowEdge: ['cyan', 0.18],
    cups: true,
    polyp: { color: [0.36, 0.46, 0.2], glow: ['green', 0.9], reach: 1.5, open: 0.75 },
  },
  secale: {
    body: [0.19, 0.075, 0.2],
    edge: [0.46, 0.27, 0.48],
    valley: [0.1, 0.04, 0.1],
    tissue: [0.4, 0.17, 0.36],
    glowBody: ['red', 0.1],
    glowEdge: ['cyan', 0.25],
    cups: true,
    polyp: { color: [0.5, 0.42, 0.34], glow: ['green', 0.5] },
  },
  seriatopora: {
    body: [0.36, 0.115, 0.15],
    edge: [0.66, 0.4, 0.38],
    valley: [0.2, 0.06, 0.08],
    tissue: [0.62, 0.2, 0.21],
    glowBody: ['orange', 0.1],
    glowEdge: ['orange', 0.1],
    polyp: { color: [0.27, 0.13, 0.1], open: 0.8, reach: 1.7, thick: 0.2, lift: 0.45 },
  },
  pavona: {
    body: [0.13, 0.19, 0.09],
    edge: [0.52, 0.6, 0.42],
    valley: [0.1, 0.1, 0.05],
    tissue: [0.3, 0.42, 0.14],
    glowBody: ['green', 0.26],
    glowEdge: ['green', 0.2],
    glowValley: ['gold', 0.2],
  },
  goniastrea: {
    body: [0.2, 0.1, 0.045],
    edge: [0.26, 0.17, 0.09],
    valley: [0.05, 0.3, 0.1],
    tissue: [0.34, 0.2, 0.08],
    glowBody: ['orange', 0.05],
    glowValley: ['green', 1.6],
    pit: [0.02, 0.45],
    rough: 0.42,
    scatter: 0.3,
  },
  mussa: {
    body: [0.24, 0.03, 0.028],
    edge: [0.3, 0.1, 0.09],
    valley: [0.07, 0.2, 0.12],
    tissue: [0.46, 0.075, 0.05],
    glowBody: ['red', 0.2],
    glowValley: ['green', 1.0],
    pit: [0.05, 0.5],
    rough: 0.36,
    scatter: 0.4,
  },
};

/** What the skin of one coral is made from. */
interface SkinSource {
  name: string;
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
function crustColour(name: string, detail: any, blotch: any) {
  // Bird's nest and cactus coral carry the reef rock's own stone pattern on their feet, so foot and
  // rock read as one piece.
  if (name === 'seriatopora' || name === 'pavona')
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
  { name, skin, lights, high }: SkinSource,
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
  const crust = crustColour(name, detail, blotch);
  // Meat coral: every polyp its own shade, some down to deep wine.
  const wine: any = name === 'mussa' ? smoothstep(0.0, -0.46, detail).mul(0.85) : float(0);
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

/**
 * A stony coral from a scan: colour comes from where flesh is (tips, valleys, thin edges),
 * never from the museum photograph. `over` replaces parts of the species' skin. `place` then
 * puts a colony in the tank.
 */
export async function loadStony(
  name: string,
  lights: ReefLights,
  renderer: THREE.WebGPURenderer,
  over: Partial<Skin> = {},
) {
  const base = `assets/${name}/${name}`;
  const skin = { ...SKINS[name], ...over };
  const where = new THREE.Vector3(); // tells the loader how near the camera is to this coral
  const [{ close: full, mid, whenFull }, blob] = await Promise.all([
    loadPair(base, renderer, where),
    loadBlob<any>(base),
  ]);
  mid.geometry.computeBoundingBox();
  const high = mid.geometry.boundingBox!.max.y;
  const spheres = (blob.meta as any).spheres as [number, number, number, number][];
  const source: SkinSource = { name, skin, lights, high };
  const nearMaterial = stonyMaterial(source, full);
  const farMaterial = stonyMaterial(source, mid);
  const baked = skin.cups ? await loadCups(name) : null;

  /**
   * One colony. `at` in tank metres; polyps only where asked, because they matter within arm's
   * length. The last argument is there so that stony and soft corals are placed alike; only
   * soft ones use it.
   */
  const place = async (
    at: THREE.Vector3,
    turn = new THREE.Euler(),
    scale = 1,
    _under?: (x: number, z: number) => number,
  ) => {
    const object = new THREE.Group();
    object.position.copy(at);
    object.rotation.copy(turn);
    object.scale.setScalar(scale);
    const near = new THREE.Mesh(full.geometry, nearMaterial);
    const far = new THREE.Mesh(mid.geometry, farMaterial);
    for (const mesh of [near, far]) {
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      object.add(mesh);
    }
    near.layers.set(1);
    object.updateMatrixWorld(true);
    where.copy(at);
    whenFull((geometry) => {
      near.geometry = geometry;
    });

    let field: ReturnType<typeof polypField> | null = null;
    if (skin.polyp && (blob.meta as any).layout.polyps.shape[0]) {
      const look = polypLook(skin.polyp, lights);
      field = polypField(baked ? baked.polyps : blob.array('polyps'), object, look);
    }
    const cups = baked
      ? cupField(baked, object, (mask, tip, seed, foot, shade) =>
          stonyMaterial(source, { map: null, normalMap: null }, cupMask(mask, tip, seed, foot, shade)),
        )
      : null;

    // c and R: centre and radius of a ball around the colony
    const box = new THREE.Box3().setFromObject(far);
    const c = box.getCenter(new THREE.Vector3());
    const R = box.getSize(new THREE.Vector3()).length() / 2;
    return {
      object,
      centre: c,
      radius: R,
      /** Balls that fish steer round: x, y, z, radius in the tank. */
      solids: spheres.map(([x, y, z, r]) => {
        const v = object.localToWorld(new THREE.Vector3(x, y, z));
        return [v.x, v.y, v.z, r * scale] as [number, number, number, number];
      }),
      update: (cam: THREE.Camera) => {
        // Within 75 cm the viewer sees the detailed model and only mirrors see the light one (layer
        // 2).
        const close = !tune.light && cam.position.distanceTo(c) < R + 0.75;
        near.visible = close;
        far.layers.set(close ? 2 : 0);
        if (close) {
          field?.update(cam);
          cups?.update(cam as THREE.PerspectiveCamera);
        } else {
          if (field) field.mesh.visible = false;
          cups?.hide();
        }
      },
    };
  };
  return { place };
}
