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
import { loadPair } from '../util/glb';
import { cupField, loadCups } from './cups';
import { polypField, type PolypLook } from './polyps';

type RGB = [number, number, number];
export interface Skin {
  body: RGB;
  edge: RGB;
  valley: RGB;
  tissue: RGB;
  glowBody?: [Parameters<typeof pigment>[1], number];
  glowEdge?: [Parameters<typeof pigment>[1], number];
  glowValley?: [Parameters<typeof pigment>[1], number];
  polyp?: {
    color: RGB;
    glow?: [Parameters<typeof pigment>[1], number];
    reach?: number;
    thick?: number;
    open?: number;
    lift?: number;
  };
  cups?: boolean;
  pit?: [number, number];
  detail?: number;
  rough?: number;
  scatter?: number;
}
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

/** A stony coral from a scan: colour comes from where flesh is (tips, valleys, thin edges), never from the museum photograph. */
export async function loadStony(
  name: string,
  lights: ReefLights,
  renderer: THREE.WebGPURenderer,
  over: Partial<Skin> = {},
) {
  const base = `assets/${name}/${name}`,
    skin = { ...SKINS[name], ...over };
  const where = new THREE.Vector3(),
    [{ close, mid, whenFull }, blob] = await Promise.all([
      loadPair(base, renderer, where),
      loadBlob<any>(base),
    ]);
  mid.geometry.computeBoundingBox();
  const high = mid.geometry.boundingBox!.max.y;
  const spheres = (blob.meta as any).spheres as [number, number, number, number][];
  const make = (p: { map: THREE.Texture | null; normalMap: THREE.Texture | null }, given?: any) => {
    const mask = given ?? (varying(attribute('mask', 'vec4')) as any),
      mm = mask.r.mul(10),
      tip = smoothstep(0.08, 0.85, mask.g),
      pit = smoothstep(...(skin.pit ?? ([0.15, 0.8] as const)), mask.b),
      c = (v: RGB) => vec3(...v);
    const d = p.map ? (texture(p.map).r.sub(0.5) as any) : float(0),
      blotch = d.mul(skin.detail ?? 1.1).add(1);
    const hollow = smoothstep(0.05, 0.75, mask.a).mul(0.72).add(0.28);
    // The foot of a colony is old skeleton under crust, not flesh.
    const foot = given
      ? float(0)
      : (smoothstep(high * 0.3, high * 0.1, positionGeometry.y.add(d.mul(high * 0.18))) as any)
          .mul(smoothstep(0.75, 0.45, mask.a))
          .max(smoothstep(0.22, 0.02, mask.r.add(d.mul(0.12))));
    // Bird's nest and cactus coral carry the reef rock's own stone pattern on their feet, so foot and rock read as one piece.
    const rooted = name === 'seriatopora' || name === 'pavona',
      crust = rooted
        ? mix(
            vec3(0.65, 0.49, 0.355).mul(d.add(0.47).mul(2.45).clamp(0.05, 1.05)),
            vec3(0.32, 0.106, 0.176).mul(float(0.47).sub(d).mul(2.6).clamp(0.05, 1.05)),
            smoothstep(-0.04, 0.1, d),
          )
        : mix(vec3(0.2, 0.17, 0.13), vec3(0.2, 0.075, 0.12), smoothstep(-0.05, 0.1, d)).mul(blotch);
    // Meat coral: every polyp its own shade, some down to deep wine.
    const wine: any = name === 'mussa' ? smoothstep(0.0, -0.46, d).mul(0.85) : float(0),
      edge = tip.mul(wine.oneMinus());
    const thin = smoothstep(2.5, 0.4, mm),
      glow = [
        skin.glowBody && pigment(lights, ...skin.glowBody),
        skin.glowEdge && pigment(lights, ...skin.glowEdge).mul(tip.mul(0.85).add(thin.mul(0.15))),
        skin.glowValley && pigment(lights, ...skin.glowValley).mul(pit),
      ]
        .filter(Boolean)
        .reduce((a: any, b: any) => (a ? a.add(b) : b), null as any);
    return living({
      color: mix(
        mix(
          mix(mix(c(skin.body), vec3(0.15, 0.012, 0.016), wine), c(skin.valley), pit),
          c(skin.edge),
          edge,
        ).mul(blotch),
        crust,
        foot,
      ).mul(hollow),
      glow: glow?.mul(blotch).mul(foot.oneMinus()).mul(hollow),
      tissue: mix(mix(c(skin.tissue), vec3(0.22, 0.022, 0.024), wine), c(skin.edge), edge)
        .mul(foot.oneMinus())
        .mul(hollow),
      thicknessMM: mm.mul(0.55).add(0.25),
      ao: mask.a.pow(1.2),
      scatter: float(skin.scatter ?? 0.16).mul(mask.a.mul(0.8).add(0.2)),
      seep: vec3(0.1, 0.075, 0.05),
      softShadowMM: given
        ? float(2.6)
        : undefined /* a cup is thin, but the finger it stands on lets light in as far as its own skin does */,
      roughness: float(skin.rough ?? 0.5),
      normal: p.normalMap ? normalMap(texture(p.normalMap), vec2(1, 1)) : undefined,
      wrap: 0.4,
      hint: vec3(mask.r, tip, pit),
    });
  };
  /** One colony. `at` in tank metres; polyps only where asked, because they matter within arm's length. */
  const place = async (
    at: THREE.Vector3,
    turn = new THREE.Euler(),
    scale = 1,
    _under?: (x: number, z: number) => number,
  ) => {
    const o = new THREE.Group();
    o.position.copy(at);
    o.rotation.copy(turn);
    o.scale.setScalar(scale);
    const near = new THREE.Mesh(close.geometry, mats[0]),
      far = new THREE.Mesh(mid.geometry, mats[1]);
    for (const m of [near, far]) {
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      o.add(m);
    }
    near.layers.set(1);
    o.updateMatrixWorld(true);
    where.copy(at);
    whenFull((g) => {
      near.geometry = g;
    });
    let field: ReturnType<typeof polypField> | null = null;
    if (skin.polyp && (blob.meta as any).layout.polyps.shape[0]) {
      const p = skin.polyp,
        look: PolypLook = {
          color: vec3(...p.color),
          tissue: vec3(...p.color)
            .mul(1.3)
            .min(1),
          glow: p.glow ? pigment(lights, ...p.glow) : vec3(0),
          reach: p.reach,
          thick: p.thick,
          open: p.open,
          lift: p.lift,
        };
      field = polypField(baked ? baked.polyps : blob.array('polyps'), o, look);
    }
    // Cups take their tip colour and shade from the skin under them (baked by colony.py); only their lips pale a little.
    const cups = baked
      ? cupField(baked, o, (m, tip, seed, foot, shade) =>
          make(
            { map: null, normalMap: null },
            vec4(
              m.r.mul(foot.oneMinus()).add(foot.mul(0.25)),
              tip.add(m.g.mul(seed.mul(0.1).add(0.06))),
              m.b.mul(0.8),
              m.a.pow(0.7).mul(foot.mul(-0.3).add(1)).mul(shade.mul(0.65).add(0.35)),
            ),
          ),
        )
      : null;
    const c = new THREE.Vector3();
    const box = new THREE.Box3().setFromObject(far);
    box.getCenter(c);
    const R = box.getSize(new THREE.Vector3()).length() / 2;
    return {
      object: o,
      centre: c,
      radius: R,
      solids: spheres.map(([x, y, z, r]) => {
        const v = o.localToWorld(new THREE.Vector3(x, y, z));
        return [v.x, v.y, v.z, r * scale] as [number, number, number, number];
      }),
      update: (cam: THREE.Camera) => {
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
  const mats = [make(close), make(mid)];
  const baked = skin.cups ? await loadCups(name) : null;
  return { place };
}
