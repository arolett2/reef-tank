import * as THREE from 'three/webgpu';
import {
  Fn as FnT,
  attribute,
  cameraPosition,
  cameraViewMatrix,
  instanceIndex,
  int,
  modelWorldMatrix,
  positionGeometry,
  positionLocal,
  uniform,
  vec3,
  vec4,
} from 'three/tsl';
import type { Fish, Mind } from '../fish/mind';
import { InTank, apparentWorld } from '../render/glass';
import { onlyHere } from '../render/stage';
import { VIEWER_ONLY } from '../scene/shell';
import { TANK, VIEWS } from '../tank';
const Fn = FnT as any;

const Lines = InTank(THREE.LineBasicNodeMaterial as any) as any,
  Flat = InTank(THREE.MeshBasicNodeMaterial) as any;
/** Drawn a hair nearer the eye than the surface it lies on, which keeps lines from sinking in without moving them on screen. */
class Wire extends (Flat as any) {
  static get type() {
    return 'Wire';
  }
  setupPositionView() {
    return cameraViewMatrix
      .mul(vec4(apparentWorld((modelWorldMatrix as any).mul(positionLocal).xyz, cameraPosition), 1))
      .xyz.mul(0.9994);
  }
}
const quiet = <T extends THREE.Object3D>(o: T): T => {
  o.frustumCulled = false;
  o.layers.set(VIEWER_ONLY);
  o.castShadow = o.receiveShadow = false;
  return o;
};

/** The triangle edges of everything alive or rocky, laid over the real models. Copies are made the first time and follow their originals. */
export function buildEdges(roots: () => THREE.Object3D[]) {
  const pairs: { own: any; line: any }[] = [],
    strength = uniform(0.8);
  let made = false;
  const make = () => {
    made = true;
    const found: any[] = [];
    for (const r of roots())
      r.traverse((o: any) => {
        if (o.isMesh && !o.isInstancedMesh && /^(Living|Fish)Material$/.test(o.material?.type ?? ''))
          found.push(o);
      });
    for (const own of found) {
      const m: any = new (Wire as any)({ wireframe: true, transparent: true, depthWrite: false });
      m.fog = false;
      m.colorNode = vec4(0.02, 0.03, 0.06, onlyHere(strength));
      m.positionNode = own.material.positionNode;
      const line: any = quiet(new THREE.Mesh(own.geometry, m));
      line.renderOrder = 5;
      own.add(line);
      pairs.push({ own, line });
    }
  };
  let shown = false;
  return {
    show(yes: boolean) {
      shown = yes;
      if (yes && !made) make();
      for (const p of pairs) p.line.visible = yes;
    },
    follow() {
      if (shown)
        for (const { own, line } of pairs) {
          line.geometry = own.geometry;
          if (own.count !== undefined) line.count = own.count;
          line.layers.mask = own.layers.mask & 0b11 ? 0b10 : 0;
        }
    },
  };
}

/** The torch coral's hidden skeleton: every tentacle is a short chain of beads, moved by the simulation. */
export function buildChains(torch: { mesh: THREE.Mesh; chain: any; count: number; points: number }) {
  const { count: N, points: K } = torch,
    group = new THREE.Group();
  group.visible = false;
  torch.mesh.add(group);
  const bead: any = new Flat();
  bead.fog = false;
  bead.colorNode = vec3(1.0, 0.36, 0.12);
  bead.positionNode = Fn(() =>
    torch.chain.element(int(instanceIndex)).xyz.add((positionGeometry as any).mul(0.00055)),
  )();
  const beads: any = quiet(new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), bead));
  beads.count = N * K;
  group.add(beads);
  const ids = new Float32Array(N * (K - 1) * 2);
  let k = 0;
  for (let i = 0; i < N; i++)
    for (let j = 0; j < K - 1; j++) {
      ids[k++] = i * K + j;
      ids[k++] = i * K + j + 1;
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('link', new THREE.BufferAttribute(ids, 1));
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ids.length * 3), 3));
  const m: any = new Lines();
  m.fog = false;
  m.colorNode = vec3(1.0, 0.72, 0.45);
  m.positionNode = Fn(() => torch.chain.element(int((attribute as any)('link', 'float').add(0.5))).xyz)();
  group.add(quiet(new THREE.LineSegments(g, m)));
  return {
    show: (yes: boolean) => {
      group.visible = yes;
    },
  };
}

const TINT: Record<string, [number, number, number]> = {
  clownfish: [1, 0.35, 0.08],
  tang: [1, 0.82, 0.1],
  chromis: [0.25, 0.95, 0.85],
};
/** What the fish steer by: balls standing in for rock and coral, and where each fish is heading. */
export function buildFishMinds(scene: THREE.Scene, mind: Mind) {
  const balls = new THREE.Group(),
    goals = new THREE.Group();
  balls.visible = goals.visible = false;
  scene.add(balls, goals);
  const h = mind.world.host,
    solids = [...mind.world.solids, [h.at[0], h.top - h.radius * 0.5, h.at[2], h.radius + 0.025]],
    wire: any = new Flat({ wireframe: true, transparent: true, depthWrite: false });
  wire.fog = false;
  wire.colorNode = vec4(0.35, 0.75, 1, 0.16);
  const at = new THREE.Object3D(),
    set = quiet(new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), wire, solids.length));
  solids.forEach(([x, y, z, r], i) => {
    at.position.set(x, y, z);
    at.scale.setScalar(r);
    at.updateMatrix();
    set.setMatrixAt(i, at.matrix);
  });
  balls.add(set);
  const n = mind.fish.length,
    dots = quiet(
      new THREE.InstancedMesh(
        new THREE.IcosahedronGeometry(0.0045, 2),
        (() => {
          const m: any = new Flat();
          m.fog = false;
          return m;
        })(),
        n,
      ),
    ),
    P = new Float32Array(n * 6),
    C = new Float32Array(n * 6),
    g = new THREE.BufferGeometry();
  mind.fish.forEach((f, i) => {
    const c = TINT[f.kind];
    C.set([...c, ...c], i * 6);
    dots.setColorAt(i, new THREE.Color(...c));
  });
  g.setAttribute('position', new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  const lm: any = new Lines({ vertexColors: true });
  lm.fog = false;
  goals.add(dots, quiet(new THREE.LineSegments(g, lm)));
  const m4 = new THREE.Matrix4();
  return {
    balls: (yes: boolean) => {
      balls.visible = yes;
    },
    goals: (yes: boolean) => {
      goals.visible = yes;
    },
    count: solids.length,
    update(spots: { moving?: () => THREE.Vector3 }[]) {
      if (!goals.visible) return;
      mind.fish.forEach((f: Fish, i) => {
        const p = spots[i].moving!(),
          q = f.intent.at;
        P.set([p.x, p.y, p.z, ...q], i * 6);
        dots.setMatrixAt(i, m4.makeTranslation(...q));
      });
      g.getAttribute('position').needsUpdate = true;
      dots.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Where a visitor's eye is, and the slice of the room it sees. */
export function buildSeat(scene: THREE.Scene) {
  const g = new THREE.Group();
  g.visible = false;
  scene.add(g);
  const [x, y, z] = VIEWS.wide.eye,
    W = TANK.width / 2,
    H = TANK.height;
  const p: number[] = [],
    line = (a: number[], b: number[]) => p.push(...a, ...b),
    eye = [x, y, z],
    corners = [
      [-W, 0, 0],
      [W, 0, 0],
      [W, H, 0],
      [-W, H, 0],
    ];
  corners.forEach((c, i) => {
    line(eye, c);
    line(c, corners[(i + 1) % 4]);
  });
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  const lm: any = new THREE.LineBasicNodeMaterial({ transparent: true });
  lm.fog = false;
  lm.colorNode = vec4(1, 0.42, 0.14, 0.9);
  const bm: any = new THREE.MeshBasicNodeMaterial();
  bm.fog = false;
  bm.colorNode = vec3(1, 0.42, 0.14);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.022, 20, 14), bm);
  ball.position.set(x, y, z);
  g.add(quiet(new THREE.LineSegments(lg, lm)), quiet(ball));
  return {
    show: (yes: boolean) => {
      g.visible = yes;
    },
    at: new THREE.Vector3(x, y + 0.03, z),
  };
}
