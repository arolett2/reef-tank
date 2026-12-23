// Extra drawings the tour lays over the tank: mesh edges, the torch coral's bead chains, what the fish
// steer by, and the visitor's seat. All start hidden, and only the visitor's camera draws them, not the
// mirrors.
import * as THREE from 'three/webgpu';
import {
  Fn as TypedFn,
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

// three's types for shader nodes and node materials are incomplete, hence the "any"s in this file
const Fn = TypedFn as any;

/** Plain colours without lighting, bent by the water like everything else in the tank. */
const LineMaterial = InTank(THREE.LineBasicNodeMaterial as any) as any;
const FlatMaterial = InTank(THREE.MeshBasicNodeMaterial) as any;

/**
 * Drawn a hair nearer the eye than the surface it lies on, which keeps lines from sinking in without
 * moving them on screen.
 */
class Wire extends (FlatMaterial as any) {
  static get type() {
    return 'Wire';
  }
  setupPositionView() {
    return cameraViewMatrix
      .mul(vec4(apparentWorld((modelWorldMatrix as any).mul(positionLocal).xyz, cameraPosition), 1))
      .xyz.mul(0.9994);
  }
}

/** Keep an extra drawing out of shadows and mirrors. */
const viewerOnly = <T extends THREE.Object3D>(object: T): T => {
  object.frustumCulled = false;
  object.layers.set(VIEWER_ONLY);
  object.castShadow = object.receiveShadow = false;
  return object;
};

/**
 * The triangle edges of everything alive or rocky, laid over the real models. Copies are made the first
 * time and follow their originals.
 */
export function buildEdges(roots: () => THREE.Object3D[]) {
  const pairs: { own: any; line: any }[] = [];
  const strength = uniform(0.8);
  let made = false;
  let shown = false;

  const findModels = () => {
    const found: any[] = [];
    for (const root of roots()) {
      root.traverse((o: any) => {
        const isAlive = /^(Living|Fish)Material$/.test(o.material?.type ?? '');
        if (o.isMesh && !o.isInstancedMesh && isAlive) found.push(o);
      });
    }
    return found;
  };
  const make = () => {
    made = true;
    for (const own of findModels()) {
      const material: any = new (Wire as any)({ wireframe: true, transparent: true, depthWrite: false });
      material.fog = false;
      material.colorNode = vec4(0.02, 0.03, 0.06, onlyHere(strength));
      material.positionNode = own.material.positionNode;
      const line: any = viewerOnly(new THREE.Mesh(own.geometry, material));
      line.renderOrder = 5;
      own.add(line);
      pairs.push({ own, line });
    }
  };
  return {
    show(yes: boolean) {
      shown = yes;
      if (yes && !made) make();
      for (const { line } of pairs) line.visible = yes;
    },
    /** Take over the copy, instance count and visibility each original has in this frame. */
    follow() {
      if (!shown) return;
      for (const { own, line } of pairs) {
        line.geometry = own.geometry;
        if (own.count !== undefined) line.count = own.count;
        // layer 1 (VIEWER_ONLY) if the original is on layer 0 or 1, else none
        line.layers.mask = own.layers.mask & 0b11 ? 0b10 : 0;
      }
    },
  };
}

/**
 * The torch coral's hidden skeleton: every tentacle is a short chain of beads, moved by the simulation.
 * `chain` is the simulation's own buffer of bead positions, one tentacle after another.
 */
export function buildChains(torch: { mesh: THREE.Mesh; chain: any; count: number; points: number }) {
  const { count: tentacles, points: beadsEach } = torch;
  const group = new THREE.Group();
  group.visible = false;
  torch.mesh.add(group);

  const beadMaterial: any = new FlatMaterial();
  beadMaterial.fog = false;
  beadMaterial.colorNode = vec3(1.0, 0.36, 0.12);
  beadMaterial.positionNode = Fn(() =>
    torch.chain.element(int(instanceIndex)).xyz.add((positionGeometry as any).mul(0.00055)),
  )();
  const beads: any = viewerOnly(new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), beadMaterial));
  beads.count = tentacles * beadsEach;
  group.add(beads);

  // Each link is a line between two neighbouring beads; its ends carry the beads' numbers.
  const beadIds = new Float32Array(tentacles * (beadsEach - 1) * 2);
  let next = 0;
  for (let i = 0; i < tentacles; i++) {
    for (let j = 0; j < beadsEach - 1; j++) {
      beadIds[next++] = i * beadsEach + j;
      beadIds[next++] = i * beadsEach + j + 1;
    }
  }
  const links = new THREE.BufferGeometry();
  links.setAttribute('link', new THREE.BufferAttribute(beadIds, 1));
  // three needs a position attribute, though the shader takes the real positions from the chain
  links.setAttribute('position', new THREE.BufferAttribute(new Float32Array(beadIds.length * 3), 3));
  const linkMaterial: any = new LineMaterial();
  linkMaterial.fog = false;
  linkMaterial.colorNode = vec3(1.0, 0.72, 0.45);
  linkMaterial.positionNode = Fn(
    () => torch.chain.element(int((attribute as any)('link', 'float').add(0.5))).xyz,
  )();
  group.add(viewerOnly(new THREE.LineSegments(links, linkMaterial)));

  return {
    show: (yes: boolean) => {
      group.visible = yes;
    },
  };
}

/** The colour of each kind of fish's goal, as red, green and blue. */
const GOAL_COLOURS: Record<string, [number, number, number]> = {
  clownfish: [1, 0.35, 0.08],
  tang: [1, 0.82, 0.1],
  chromis: [0.25, 0.95, 0.85],
};

/** What the fish steer by: balls standing in for rock and coral, and where each fish is heading. */
export function buildFishMinds(scene: THREE.Scene, mind: Mind) {
  const balls = new THREE.Group();
  const goals = new THREE.Group();
  balls.visible = goals.visible = false;
  scene.add(balls, goals);
  balls.add(buildBalls(mind));
  const { dots, lines, update } = buildGoals(mind);
  goals.add(dots, lines);
  return {
    balls: (yes: boolean) => {
      balls.visible = yes;
    },
    goals: (yes: boolean) => {
      goals.visible = yes;
    },
    update(spots: { moving?: () => THREE.Vector3 }[]) {
      if (goals.visible) update(spots);
    },
  };
}

/** Every solid as a wire ball, plus one for the torch coral the clownfish live in. */
function buildBalls(mind: Mind) {
  const { host } = mind.world;
  const solids = [
    ...mind.world.solids,
    [host.at[0], host.top - host.radius * 0.5, host.at[2], host.radius + 0.025],
  ];
  const material: any = new FlatMaterial({ wireframe: true, transparent: true, depthWrite: false });
  material.fog = false;
  material.colorNode = vec4(0.35, 0.75, 1, 0.16);
  const balls = viewerOnly(
    new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), material, solids.length),
  );
  const placer = new THREE.Object3D();
  solids.forEach(([x, y, z, radius], i) => {
    placer.position.set(x, y, z);
    placer.scale.setScalar(radius);
    placer.updateMatrix();
    balls.setMatrixAt(i, placer.matrix);
  });
  return balls;
}

/** A dot where each fish is heading, and a line to it from the fish. */
function buildGoals(mind: Mind) {
  const count = mind.fish.length;
  const dotGeometry = new THREE.IcosahedronGeometry(0.0045, 2);
  const dotMaterial: any = new FlatMaterial();
  dotMaterial.fog = false;
  const dots = viewerOnly(new THREE.InstancedMesh(dotGeometry, dotMaterial, count));

  // two ends for each line, three numbers for each end
  const positions = new Float32Array(count * 6);
  const colours = new Float32Array(count * 6);
  mind.fish.forEach((fish, i) => {
    const colour = GOAL_COLOURS[fish.kind];
    colours.set([...colour, ...colour], i * 6);
    dots.setColorAt(i, new THREE.Color(...colour));
  });
  const lineGeometry = new THREE.BufferGeometry();
  lineGeometry.setAttribute(
    'position',
    new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage),
  );
  lineGeometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  const lineMaterial: any = new LineMaterial({ vertexColors: true });
  lineMaterial.fog = false;
  const lines = viewerOnly(new THREE.LineSegments(lineGeometry, lineMaterial));

  const matrix = new THREE.Matrix4();
  const update = (spots: { moving?: () => THREE.Vector3 }[]) => {
    mind.fish.forEach((fish: Fish, i) => {
      const from = spots[i].moving!();
      const to = fish.intent.at;
      positions.set([from.x, from.y, from.z, ...to], i * 6);
      dots.setMatrixAt(i, matrix.makeTranslation(...to));
    });
    lineGeometry.getAttribute('position').needsUpdate = true;
    dots.instanceMatrix.needsUpdate = true;
  };
  return { dots, lines, update };
}

/** Where a visitor's eye is, and the slice of the room it sees. */
export function buildSeat(scene: THREE.Scene) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  const [x, y, z] = VIEWS.wide.eye;
  const eye = [x, y, z];
  const right = TANK.width / 2;
  const top = TANK.height;
  const paneCorners = [
    [-right, 0, 0],
    [right, 0, 0],
    [right, top, 0],
    [-right, top, 0],
  ];
  // the outline of the front pane, and a line from the eye to each of its corners
  const points: number[] = [];
  paneCorners.forEach((corner, i) => {
    points.push(...eye, ...corner);
    points.push(...corner, ...paneCorners[(i + 1) % 4]);
  });
  const lineGeometry = new THREE.BufferGeometry();
  lineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const lineMaterial: any = new THREE.LineBasicNodeMaterial({ transparent: true });
  lineMaterial.fog = false;
  lineMaterial.colorNode = vec4(1, 0.42, 0.14, 0.9);
  const ballMaterial: any = new THREE.MeshBasicNodeMaterial();
  ballMaterial.fog = false;
  ballMaterial.colorNode = vec3(1, 0.42, 0.14);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.022, 20, 14), ballMaterial);
  ball.position.set(x, y, z);
  group.add(viewerOnly(new THREE.LineSegments(lineGeometry, lineMaterial)), viewerOnly(ball));

  return {
    show: (yes: boolean) => {
      group.visible = yes;
    },
    /** Where the seat's label goes: just above the eye. */
    at: new THREE.Vector3(x, y + 0.03, z),
  };
}

/**
 * A dark lid on the lamp bar, for when you look down on it: the lights hang above the bar, to stand in
 * for bending, and would light its top.
 */
export function buildLampLid(lamp: THREE.Mesh) {
  const lid = new THREE.Mesh(
    new THREE.PlaneGeometry(0.98, 0.17).rotateX(-Math.PI / 2),
    new THREE.MeshBasicNodeMaterial({ color: 0x07090d }),
  );
  lid.position.y = 0.0135;
  lid.visible = false;
  lamp.add(lid);
  return lid;
}
