/**
 * The cups (corallites) of a branching stony coral: small models planted on the scan, drawn
 * near the lens.
 */
import * as THREE from 'three/webgpu';
import {
  attribute,
  cameraPosition,
  cross,
  float,
  instancedBufferAttribute,
  int,
  mix,
  modelWorldMatrix,
  normalGeometry,
  normalLocal,
  normalMap,
  normalize,
  positionGeometry,
  positionPrevious,
  smoothstep,
  storage,
  texture,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { VIEWER } from '../render/layers';
import { stage, swap } from '../render/stage';
import { Fn, type ShaderNode } from '../render/tsl';
import { loadBlobLater } from '../util/blob';
import { loadPieces } from '../util/glb';
import { oncePerName } from '../util/once-per-name';
import { loadPicture } from '../util/picture';
import { placesOf } from './colony';
import { distanceAtPixels, NearView } from './near-view';

/**
 * Cup models: four that sit on the side of a branch, two that end one. Each also has a "-low"
 * version.
 */
const KINDS = ['radial-a', 'radial-b', 'radial-c', 'radial-d', 'axial-a', 'axial-b'];
const FIRST_AXIAL = 4;

/**
 * Numbers per cup in the baked data, read by the shader as five vec4. Layout, from
 * assets/corallite/colony.py:
 *   0-2   point on the skin, metres
 *   3     size
 *   4-6   y axis, out of the branch
 *   7     which of KINDS
 *   8-10  z axis, towards the branch tip
 *   11    mm below the tip
 *   12-17 the skin under the cup, as a quadric in x and z, in the cup's own mm
 *   18    tip value of the skin x 255 (whole part) + random (fraction)
 *   19    occlusion of the skin x 255 (whole part) + half the cup's width factor (fraction)
 */
const ROW = 20;
/** The colour of a normal map where it changes nothing. */
const FLAT = [128, 128, 255] as const;
const VEC4S_PER_ROW = 5;

/** How far from the lens cups are drawn, in metres. */
const DRAWN_WITHIN = 0.62;
/** Most cups drawn at once for each kind, with the full and with the light model. */
const FULL_CAP = 1600;
const LIGHT_CAP = 14000;
/**
 * Width of a cup in metres, in the coral's own space. The full model is only worth it where that is over
 * so many pixels.
 */
const CUP_WIDTH = 0.0014;
const FULL_PIXELS = 20;
/** Cups stand out from the skin, so they show a little beyond the coral's outline (see NearView). */
const TURNED_AWAY = -0.45;

/** The part of a coral's cups.json used here. */
interface CupsMeta {
  /** Height of the skin in the cup models, in metres. */
  skinY: number;
  /** Radius in mm of the branch each sort of cup was modelled on. */
  conform: { radialRadius: number; axialRadius: number };
}

/** The six cup models, then the six light ones, and the normal map they share. */
async function loadCupModels() {
  const files = [...KINDS, ...KINDS.map((kind) => `${kind}-low`)];
  const [normals, ...pieces] = await Promise.all([
    loadPicture('assets/corallite/corallite-normal.png', FLAT),
    ...files.map((file) => loadPieces(`assets/corallite/${file}.glb`)),
  ]);
  normals.flipY = false;
  normals.anisotropy = 4;
  const models = pieces.map(([{ geometry }]) => {
    geometry.deleteAttribute('tangent');
    return geometry;
  });
  return { models, normals };
}

/** All branching corals wear the same cups, so the first one to ask loads them for all. */
let cupModels: ReturnType<typeof loadCupModels> | null = null;

/**
 * Cups of a branching coral as baked by assets/corallite/colony.py: every cup placed on the
 * real skin, its foot bent to fit. Where they stand arrives later: until then all numbers are 0.
 */
export const loadCups = oncePerName(async (folder: string) => {
  cupModels ??= loadCupModels();
  const [{ meta, rowsIn, tables }, { models, normals }] = await Promise.all([
    loadBlobLater<CupsMeta>(`assets/${folder}/cups`, placesOf(folder)),
    cupModels,
  ]);
  const count = rowsIn('cups');
  const rows = new Float32Array(count * ROW);
  const store = new THREE.StorageBufferAttribute(rows, 4);
  const arriving = tables();
  arriving.whenHere((table) => {
    rows.set(table('cups'));
    store.needsUpdate = true;
  });
  return {
    rows,
    count,
    /** The same rows on the graphics card. */
    store: storage(store, 'vec4', count * VEC4S_PER_ROW).toReadOnly() as ShaderNode,
    /** Fills the rows, and has the table `polyps` for those that sit in the cups, see polyps.ts. */
    tables: arriving,
    /** Height of the skin in the cup models, in mm. */
    skinY: meta.skinY * 1e3,
    bend: meta.conform,
    normals,
    models,
  };
});
export type Cups = Awaited<ReturnType<typeof loadCups>>;

/** What the vertex shader hands to the colours. */
interface CupVaryings {
  /** A random number per cup. */
  seed: ShaderNode;
  /** 1 where the cup meets the skin, 0 above. */
  foot: ShaderNode;
  /** Of the skin under the cup: x tip value, y occlusion. */
  under: ShaderNode;
}

/**
 * Bends the foot of a cup model: near it, the skin the piece was modelled on is swapped for the
 * skin it stands on (corallite.json, "conform"). All in the cup's own millimetres; `D` and `E`
 * are rows 3 and 4 of its data.
 */
function conformFoot({ bend, skinY }: Cups, axial: boolean, D: ShaderNode, E: ShaderNode) {
  const point = (positionGeometry as ShaderNode).mul(1e3).toVar();
  const x = point.x;
  const h = point.y;
  const z = point.z;
  // a radial piece was modelled on a cylinder, an axial one on a dome
  const bendsInZ = axial ? 1 : 0;
  const curve = 0.5 / (axial ? bend.axialRadius : bend.radialRadius);
  const modelledSkin = x.mul(x).add(z.mul(z).mul(bendsInZ)).mul(-curve);
  const above = h.sub(skinY).sub(modelledSkin).toVar();
  const weight = smoothstep(0, 0.5, above).oneMinus().toVar();
  const realSkin = D.x
    .mul(x)
    .add(D.y.mul(z))
    .add(D.z.mul(x).mul(x))
    .add(D.w.mul(x).mul(z))
    .add(E.x.mul(z).mul(z))
    .add(E.y);
  const slopeX = D.x.add(D.z.mul(x).mul(2)).add(D.w.mul(z)).toVar();
  const slopeZ = D.y.add(D.w.mul(x)).add(E.x.mul(z).mul(2)).toVar();

  const modelled = normalGeometry as ShaderNode;
  const bent = normalize(
    vec3(
      modelled.x.sub(modelled.y.mul(weight).mul(slopeX.add(x.mul(2 * curve)))),
      modelled.y,
      modelled.z.sub(modelled.y.mul(weight).mul(slopeZ.add(z.mul(2 * curve * bendsInZ)))),
    ),
  );
  const skinNormal = normalize(vec3(slopeX.negate(), 1, slopeZ.negate()));
  const normal = normalize(mix(bent, skinNormal, smoothstep(0, 0.2, above).oneMinus())) as ShaderNode;
  return { x, h, z, above, weight, modelledSkin, realSkin, normal };
}

/**
 * Vertex shader of one kind of cup: stands the model on the skin and shrinks it away with
 * distance.
 */
function cupPosition(
  cups: Cups,
  axial: boolean,
  row: (k: number) => ShaderNode,
  { seed, foot, under }: CupVaryings,
) {
  return Fn(() => {
    const A = row(0).toVar();
    const B = row(1).toVar();
    const C = row(2).toVar();
    const D = row(3).toVar();
    const E = row(4).toVar();
    const Y: ShaderNode = normalize(B.xyz);
    const Z: ShaderNode = normalize(C.xyz);
    const X: ShaderNode = cross(Y, Z).mul(E.w.fract().mul(2));
    const { x, h, z, above, weight, modelledSkin, realSkin, normal } = conformFoot(cups, axial, D, E);

    const world = (modelWorldMatrix as ShaderNode).mul(vec4(A.xyz, 1)).xyz;
    const size = A.w.mul(smoothstep(DRAWN_WITHIN, DRAWN_WITHIN * 0.7, world.sub(cameraPosition).length()));
    const scale = swap('float', size, size.mul(stage.cups)).mul(1e-3);
    under.assign(vec2(E.z.floor().div(255), E.w.floor().div(255)));
    seed.assign(E.z.fract());
    foot.assign(smoothstep(0.05, 0.45, above).oneMinus());
    (normalLocal as ShaderNode).assign(normalize(X.mul(normal.x).add(Y.mul(normal.y)).add(Z.mul(normal.z))));
    const out = A.xyz.add(
      X.mul(x)
        .add(Y.mul(h.add(weight.mul(realSkin.sub(modelledSkin))).sub(cups.skinY)))
        .add(Z.mul(z))
        .mul(scale),
    );
    positionPrevious.assign(out);
    return out;
  })();
}

/** What the colours of a cup are made from. */
export interface CupSkin {
  /** The cup's own mask, as in stony.ts. */
  mask: ShaderNode;
  /** Tip value and occlusion of the skin under it. */
  tip: ShaderNode;
  shade: ShaderNode;
  seed: ShaderNode;
  foot: ShaderNode;
}

/** Colours a cup from its own mask and from the skin it stands on. */
type CupMaterial = (cup: CupSkin) => THREE.NodeMaterial;

/** All cups of one kind that are drawn with the same model: one instanced mesh. */
interface Batch {
  mesh: THREE.Mesh & { count?: number };
  /** Which cups to draw, as row numbers. */
  picks: THREE.InstancedBufferAttribute;
  shown: number;
  cap: number;
}

/** The batch for one of `cups.models`. */
function cupBatch(cups: Cups, model: number, makeMaterial: CupMaterial): Batch {
  const light = model >= KINDS.length;
  const axial = model % KINDS.length >= FIRST_AXIAL;
  const cap = Math.min(light ? LIGHT_CAP : FULL_CAP, cups.count);
  const picks = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
  picks.setUsage(THREE.DynamicDrawUsage);
  const first = int(instancedBufferAttribute(picks) as ShaderNode).mul(VEC4S_PER_ROW);
  const row = (k: number) => cups.store.element(first.add(k));

  const seed = varying(float(0)) as ShaderNode;
  const foot = varying(float(0)) as ShaderNode;
  const under = varying(vec2(0)) as ShaderNode;
  const mask = varying(attribute('mask', 'vec4')) as ShaderNode;
  const material = makeMaterial({ mask, tip: under.x, shade: under.y, seed, foot });
  material.positionNode = cupPosition(cups, axial, row, { seed, foot, under });
  material.normalNode = normalMap(texture(cups.normals), vec2(1, 1).mul(foot.oneMinus()) as ShaderNode);

  const mesh: Batch['mesh'] = new THREE.Mesh(cups.models[model].clone(), material);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.layers.set(VIEWER);
  return { mesh, picks, shown: 0, cap };
}

/**
 * Draws the cups of one colony near the lens. The scan is too coarse to hold them: its triangles are
 * wider than a cup.
 */
export function cupField(cups: Cups, colony: THREE.Object3D, makeMaterial: CupMaterial) {
  const { rows, count } = cups;
  const batches = cups.models.map((_, model) => cupBatch(cups, model, makeMaterial));
  for (const { mesh } of batches) colony.add(mesh);
  const nearView = new NearView(colony);
  let isHere = false;
  cups.tables.whenHere(() => {
    isHere = true;
    nearView.forget();
  });

  /** One cup without size in every batch. Drawing it has the graphics programs built in time. */
  const standIn = () => {
    for (const batch of batches) batch.picks.array[batch.shown++] = 0;
  };

  /** Sorts the cups in view into the batches. Distances are in the coral's space. */
  const sort = (reach: number, fullWithin: number) => {
    for (const batch of batches) batch.shown = 0;
    if (!isHere) standIn();
    for (let i = 0; isHere && i < count; i++) {
      const at = i * ROW;
      const distance = nearView.distanceTo(rows, at, TURNED_AWAY);
      if (distance > reach) continue;
      const kind = rows[at + 7];
      let batch = batches[kind];
      if (distance > fullWithin || batch.shown >= batch.cap) batch = batches[kind + KINDS.length];
      if (batch.shown < batch.cap) batch.picks.array[batch.shown++] = i;
    }
    for (const { mesh, picks, shown } of batches) {
      mesh.count = shown;
      mesh.visible = shown > 0;
      picks.needsUpdate = true;
    }
  };

  return {
    update(camera: THREE.PerspectiveCamera) {
      if (!nearView.follow(camera)) return;
      // Cups shrink with their coral, so a width in its space gives a distance in its space.
      const fullWithin = distanceAtPixels(camera, CUP_WIDTH, FULL_PIXELS);
      sort(nearView.inCoral(DRAWN_WITHIN), fullWithin);
    },
    /** Forgets the view as well, so that `update` brings them back even if the eye has not moved. */
    hide() {
      for (const { mesh } of batches) mesh.visible = false;
      nearView.forget();
    },
  };
}
