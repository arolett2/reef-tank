/**
 * The cups (corallites) of a branching stony coral: small models planted on the scan, drawn
 * near the lens.
 */
import * as THREE from 'three/webgpu';
import {
  Fn as FnTyped,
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
import { loadBlob } from '../util/blob';
import { density } from '../render/density';
import { VIEWER } from '../render/layers';
import { stage, swap } from '../render/stage';
import { loadPieces } from '../util/glb';
import { loadPicture } from '../util/picture';

// three's types for TSL are incomplete, so shader nodes are `any` here; the shader compiler checks
// them.
const Fn = FnTyped as any;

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
const VEC4S_PER_ROW = 5;

/** Most cups drawn at once with the full model, per kind. */
const FULL_CAP = 1600;

/**
 * Cups of a branching coral as baked by assets/corallite/colony.py: every cup placed on the
 * real skin, its foot bent to fit.
 */
export async function loadCups(name: string) {
  const [blob, tex, pieces] = await Promise.all([
    loadBlob<any>(`assets/${name}/cups`),
    loadPicture('assets/corallite/corallite-normal.png'),
    Promise.all(
      [...KINDS, ...KINDS.map((kind) => `${kind}-low`)].map(
        async (kind) => (await loadPieces(`assets/corallite/${kind}.glb`))[0].geometry,
      ),
    ),
  ]);
  tex.flipY = false;
  tex.anisotropy = 4;
  for (const geometry of pieces) geometry.deleteAttribute('tangent');
  return {
    rows: blob.array('cups'),
    polyps: blob.array('polyps'),
    /** Height of the skin in the cup models, in mm. */
    skinY: ((blob.meta as any).skinY * 1e3) as number,
    /** Radius in mm of the branch each sort of cup was modelled on. */
    bend: (blob.meta as any).conform as { radialRadius: number; axialRadius: number },
    tex,
    pieces,
  };
}
export type Cups = Awaited<ReturnType<typeof loadCups>>;

/** What the vertex shader hands to the colours. */
interface CupVaryings {
  /** A random number per cup. */
  seed: any;
  /** 1 where the cup meets the skin, 0 above. */
  foot: any;
  /** Of the skin under the cup: x tip value, y occlusion. */
  under: any;
}

/**
 * Bends the foot of a cup model: near it, the skin the piece was modelled on is swapped for the
 * skin it stands on (corallite.json, "conform"). All in the cup's own millimetres; `D` and `E`
 * are rows 3 and 4 of its data.
 */
function conformFoot(data: Cups, axial: boolean, D: any, E: any) {
  const point = (positionGeometry as any).mul(1e3).toVar();
  const x = point.x;
  const h = point.y;
  const z = point.z;
  // a radial piece was modelled on a cylinder, an axial one on a dome
  const bendsInZ = axial ? 1 : 0;
  const curve = 0.5 / (axial ? data.bend.axialRadius : data.bend.radialRadius);
  const modelledSkin = x.mul(x).add(z.mul(z).mul(bendsInZ)).mul(-curve);
  const above = h.sub(data.skinY).sub(modelledSkin).toVar();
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

  const modelled = normalGeometry as any;
  const bent = normalize(
    vec3(
      modelled.x.sub(modelled.y.mul(weight).mul(slopeX.add(x.mul(2 * curve)))),
      modelled.y,
      modelled.z.sub(modelled.y.mul(weight).mul(slopeZ.add(z.mul(2 * curve * bendsInZ)))),
    ),
  );
  const skinNormal = normalize(vec3(slopeX.negate(), 1, slopeZ.negate()));
  const normal = normalize(mix(bent, skinNormal, smoothstep(0, 0.2, above).oneMinus())) as any;
  return { x, h, z, above, weight, modelledSkin, realSkin, normal };
}

/**
 * Vertex shader of one kind of cup: stands the model on the skin and shrinks it away with
 * distance.
 */
function cupPosition(
  data: Cups,
  axial: boolean,
  row: (k: number) => any,
  near: number,
  { seed, foot, under }: CupVaryings,
) {
  return Fn(() => {
    const A = row(0).toVar();
    const B = row(1).toVar();
    const C = row(2).toVar();
    const D = row(3).toVar();
    const E = row(4).toVar();
    const Y: any = normalize(B.xyz);
    const Z: any = normalize(C.xyz);
    const X: any = cross(Y, Z).mul(E.w.fract().mul(2));
    const { x, h, z, above, weight, modelledSkin, realSkin, normal } = conformFoot(data, axial, D, E);

    const world = (modelWorldMatrix as any).mul(vec4(A.xyz, 1)).xyz;
    const size = A.w.mul(smoothstep(near, near * 0.7, world.sub(cameraPosition).length()));
    const scale = swap('float', size, size.mul(stage.cups)).mul(1e-3);
    under.assign(vec2(E.z.floor().div(255), E.w.floor().div(255)));
    seed.assign(E.z.fract());
    foot.assign(smoothstep(0.05, 0.45, above).oneMinus());
    (normalLocal as any).assign(normalize(X.mul(normal.x).add(Y.mul(normal.y)).add(Z.mul(normal.z))));
    const out = A.xyz.add(
      X.mul(x)
        .add(Y.mul(h.add(weight.mul(realSkin.sub(modelledSkin))).sub(data.skinY)))
        .add(Z.mul(z))
        .mul(scale),
    );
    positionPrevious.assign(out);
    return out;
  })();
}

/**
 * Draws the cups near the lens. The scan is too coarse to hold them: its triangles are wider
 * than a cup. `makeMaterial` colours a cup from its own mask and from the skin it stands on.
 * `near`: how far from the lens cups are drawn, in metres; `cap`: most light models drawn at
 * once, per kind.
 */
export function cupField(
  data: Cups,
  parent: THREE.Object3D,
  makeMaterial: (mask: any, tip: any, seed: any, foot: any, shade: any) => any,
  o = { near: 0.62, cap: 14000 },
) {
  const { rows } = data;
  const count = rows.length / ROW;
  const store = storage(
    new THREE.StorageBufferAttribute(rows, 4),
    'vec4',
    count * VEC4S_PER_ROW,
  ).toReadOnly() as any;

  // one instanced mesh per model: the six full ones, then the six light ones
  const batches = data.pieces.map((piece, id) => {
    const low = id >= KINDS.length;
    const axial = id % KINDS.length >= FIRST_AXIAL;
    const cap = Math.min(low ? o.cap : FULL_CAP, count);
    const geometry = piece.clone();
    /** Which cups to draw, as row numbers. */
    const picks = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
    picks.setUsage(THREE.DynamicDrawUsage);
    const at = int(instancedBufferAttribute(picks) as any).mul(VEC4S_PER_ROW);
    const row = (k: number) => store.element(at.add(k));
    const seed = varying(float(0)) as any;
    const foot = varying(float(0)) as any;
    const under = varying(vec2(0)) as any;
    const mask = varying(attribute('mask', 'vec4')) as any;
    const material = makeMaterial(mask, under.x, seed, foot, under.y);
    material.positionNode = cupPosition(data, axial, row, o.near, { seed, foot, under });
    material.normalNode = normalMap(texture(data.tex), vec2(1, 1).mul(foot.oneMinus()) as any);
    const mesh: any = new THREE.Mesh(geometry, material);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.layers.set(VIEWER);
    parent.add(mesh);
    return { mesh, picks, shown: 0, cap };
  });

  const eye = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const view = new THREE.Vector4();
  const lastView = new THREE.Vector4(1e9, 0, 0, 0);
  const difference = new THREE.Vector4();
  const toLocal = new THREE.Matrix4();
  const parentScale = new THREE.Vector3();

  /** Sorts the cups in view into the batches. `eye` and `direction` are in the coral's space. */
  const cull = (reach: number, cosHalf: number, fullWithin: number) => {
    for (const batch of batches) batch.shown = 0;
    for (let i = 0; i < count; i++) {
      const k = i * ROW;
      const dx = eye.x - rows[k];
      const dy = eye.y - rows[k + 1];
      const dz = eye.z - rows[k + 2];
      const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
      // too far, facing away, or outside the view cone (with 4 mm to spare)
      if (
        distance > reach ||
        dx * rows[k + 4] + dy * rows[k + 5] + dz * rows[k + 6] < -0.45 * distance ||
        -(dx * direction.x + dy * direction.y + dz * direction.z) < cosHalf * distance - 0.004
      )
        continue;
      const kind = rows[k + 7];
      let batch = batches[kind];
      if (distance > fullWithin || batch.shown >= batch.cap) batch = batches[kind + KINDS.length];
      if (batch.shown < batch.cap) (batch.picks.array as Float32Array)[batch.shown++] = i;
    }
    for (const batch of batches) {
      batch.mesh.count = batch.shown;
      batch.mesh.visible = batch.shown > 0;
      batch.picks.needsUpdate = true;
    }
  };

  const update = (cam: THREE.PerspectiveCamera) => {
    toLocal.copy(parent.matrixWorld).invert();
    eye.setFromMatrixPosition(cam.matrixWorld).applyMatrix4(toLocal);
    cam.getWorldDirection(direction).transformDirection(toLocal);
    // The lists are only made again once the camera has moved, turned or zoomed a little.
    view.set(
      eye.x + direction.x * 0.2,
      eye.y + direction.y * 0.2,
      eye.z + direction.z * 0.2,
      cam.fov * 0.002,
    );
    if (difference.copy(lastView).sub(view).length() < 0.003) return;
    lastView.copy(view);

    const reach = o.near / parentScale.setFromMatrixScale(parent.matrixWorld).x;
    // the view cone, widened a little and never past 1.4 radians
    const cosHalf = Math.cos(
      Math.min(Math.atan(Math.tan((cam.fov * Math.PI) / 360) * Math.hypot(1, cam.aspect)) + 0.06, 1.4),
    );
    // full detail only where a cup (1.4 mm) is over 20 pixels
    const fullWithin = (0.0014 * innerHeight * density()) / (2 * Math.tan((cam.fov * Math.PI) / 360) * 20);
    cull(reach, cosHalf, fullWithin);
  };

  return {
    update,
    hide: () => {
      for (const batch of batches) batch.mesh.visible = false;
      lastView.set(1e9, 0, 0, 0); // so that the next update makes the lists again
    },
  };
}
