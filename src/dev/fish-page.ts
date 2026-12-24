// Test page for the fish: the home reef's glass and fish with plain round rocks, and plots of where
// the fish went and how fast. Not part of the app.
//   fish.html?close=0  follow fish 0 closely   &reach=0.13  metres from the glass
//             &flat=1  no post-processing      &off=a,b     leave out steps of the post-processing
//             &night=1                         &light=name  lamp setting
//             &nomirror                        &still       do not run; tools step the clock
import * as THREE from 'three/webgpu';
import { LeanIn } from '../controls';
import { CORALS } from '../coral/species';
import { buildFish, loadFishModels, type FishPart } from '../fish/drawing/load-fish';
import { stockFor } from '../fish/species';
import { moveFlowTo } from '../life-flow';
import { InTank, WATER_N } from '../render/glass';
import { VIEWER } from '../render/layers';
import { LIGHTS, type LightId } from '../render/lights';
import { buildPipeline } from '../render/pipeline';
import { setGlassOutline } from '../render/stage';
import { newFrame } from '../render/three-private';
import { ReefLights } from '../render/water';
import type { Ball, Frame, TankContext } from '../scene/part';
import { buildShell } from '../scene/shell';
import { waterVeil } from '../scene/water-veil';
import { roomIn, SAND_DEPTH } from '../tank';
import { homeReef } from '../tanks/home-reef';
import { plotTracks, STEPS_PER_SECOND, type Sample } from './plot-tracks';

const { size, lamp, views } = homeReef;
const room = roomIn(size);

/** The rocks. The last two are the torch coral's foot. */
const ROCKS: Ball[] = [
  [-0.3, 0.12, -0.28, 0.12],
  [-0.12, 0.1, -0.33, 0.1],
  [0.36, 0.11, -0.3, 0.11],
  [-0.36, 0.24, -0.33, 0.07],
  [0.42, 0.21, -0.36, 0.06],
  [0.06, 0.08, -0.22, 0.05],
  [0.06, 0.12, -0.22, 0.04],
];
/** Where the torch coral stands, home of the clownfish. */
const TORCH_AT = new THREE.Vector3(0.06, 0.105, -0.22);
/** Longest step of the clock, in seconds, when the page stalls. */
const LONGEST_STEP = 0.1;

type Aquarium = Awaited<ReturnType<typeof buildAquarium>>;

async function createRenderer() {
  const renderer = new THREE.WebGPURenderer({ antialias: false });
  await renderer.init();
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.AgXToneMapping;
  document.body.appendChild(renderer.domElement);
  return renderer;
}

/** Plain sand and round grey rocks. */
function plainGround() {
  const Material = InTank(THREE.MeshStandardNodeMaterial);
  const ground = new THREE.Group();
  const add = (
    shape: THREE.BufferGeometry,
    [x, y, z]: [number, number, number],
    material: THREE.Material,
  ) => {
    const mesh = new THREE.Mesh(shape, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    ground.add(mesh);
  };
  const sand = new THREE.BoxGeometry(size.width, SAND_DEPTH, size.depth, 48, 1, 32);
  add(sand, [0, SAND_DEPTH / 2, -size.depth / 2], new Material({ color: 0xcfc7b8, roughness: 1 }));
  const grey = new Material({ color: 0x8d857a, roughness: 0.9 });
  for (const [x, y, z, radius] of ROCKS) add(new THREE.IcosahedronGeometry(radius, 5), [x, y, z], grey);
  return ground;
}

/** Light, glass, ground, a torch coral and the fish. */
async function buildAquarium(renderer: THREE.WebGPURenderer, params: URLSearchParams) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x01030a);
  const lights = new ReefLights(size, lamp);
  lights.setMix(LIGHTS[(params.get('light') ?? homeReef.start) as LightId].setting);
  const context: TankContext = { size, renderer, lights, startTime: 0 };
  scene.fogNode = waterVeil(context);
  setGlassOutline(size);
  const shell = buildShell(context, lamp, { mirrors: !params.has('nomirror') });
  const torchModel = await CORALS.torch.load(context);
  const torch = await torchModel.plant({ at: TORCH_AT, turn: new THREE.Euler() }, 1, () => 0);
  if (!torch.host) throw new Error('Fish cannot live in this coral.');
  const stock = stockFor(homeReef.fish);
  const fish = buildFish(context, {
    models: await loadFishModels(stock),
    current: homeReef.current,
    stock,
    solids: ROCKS,
    hosts: [torch.host],
  });
  if (params.has('night')) fish.setNight(1);
  scene.add(lights.group, shell.object, plainGround(), torch.object, fish.object);
  return { renderer, scene, lights, torch, fish };
}

/** The visitor's camera. A click that passes through the water's surface drops food there. */
function buildCamera({ renderer, fish }: Aquarium) {
  const camera = new THREE.PerspectiveCamera(38, 1, 0.02, 4);
  camera.layers.enable(VIEWER);
  const lean = new LeanIn(camera, renderer.domElement, size, views.wide);
  lean.spots = [...fish.spots];
  lean.jump(views.wide.eye, views.wide.target, views.wide.fov);
  lean.onClick = (origin, direction) => {
    if (direction.y <= 0) return false;
    const { x, z } = origin.clone().addScaledVector(direction, (size.water - origin.y) / direction.y);
    if (z <= -size.depth) return false;
    fish.feed(x, z);
    return true;
  };
  const resize = () => {
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();
  return { camera, lean };
}

/** Puts the camera `reach` metres in front of the glass and points it at one fish. */
function followClosely(camera: THREE.PerspectiveCamera, fish: FishPart, index: number, reach: number) {
  const at = fish.spots[index].moving!();
  const side = room.side(0.05);
  const apparentDepth = -at.z / WATER_N; // through the glass, things look nearer than they are
  camera.position.set(THREE.MathUtils.clamp(at.x, -side, side), at.y + 0.01, reach);
  camera.fov = 30;
  camera.lookAt(at.x, at.y, -apparentDepth);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

/** Remembers where every fish has been. */
function recordTracks({ mind }: FishPart) {
  const tracks: Sample[][] = mind.fish.map(() => []);
  const record = () => {
    mind.fish.forEach(({ position, speed, activity }, i) =>
      tracks[i].push({ place: [...position], speed, activity: activity.name }),
    );
  };
  return { tracks, record };
}

async function start() {
  const params = new URLSearchParams(location.search);
  const renderer = await createRenderer();
  const aquarium = await buildAquarium(renderer, params);
  const { scene, lights, torch, fish } = aquarium;
  const { camera, lean } = buildCamera(aquarium);
  const off = new Set((params.get('off') ?? '').split(','));
  const picture = params.has('flat')
    ? { render: () => renderer.render(scene, camera) }
    : buildPipeline(renderer, scene, camera, off, lights.eye);
  const { tracks, record } = recordTracks(fish);

  /** Number of the fish to follow, or null; and how far from the glass, in metres. */
  let followed = params.has('close') ? Number(params.get('close')) : null;
  let reach = Number(params.get('reach') ?? 0.13);
  let clock = 0;
  let frames = 0;

  /** Moves on by dt and draws. Tools call this themselves, so their pictures are evenly spaced. */
  const frame = (dt: number, draw = true) => {
    clock += dt;
    const moment: Frame = { renderer, time: clock, dt };
    fish.update(moment);
    record();
    if (!draw) return;
    if (followed === null) lean.update(dt, clock, 0);
    else followClosely(camera, fish, followed, reach);
    moveFlowTo(clock);
    torch.update?.(moment);
    lights.update(renderer, clock);
    newFrame(renderer);
    picture.render();
    frames++;
  };

  /** Starts or stops running in real time. */
  const run = (on: boolean) => {
    let last = performance.now();
    const tick = () => {
      const now = performance.now();
      const dt = Math.min((now - last) / 1000, LONGEST_STEP);
      last = now;
      frame(dt);
    };
    renderer.setAnimationLoop(on ? tick : null);
  };
  if (params.has('still')) frame(1 / STEPS_PER_SECOND);
  else run(true);
  document.getElementById('msg')!.textContent = '';

  /** For tools/fish-shoot.mjs and the browser console. */
  (window as any).__fish = {
    THREE,
    renderer,
    lights,
    camera,
    lean,
    fish,
    frame,
    run,
    tracks,
    plot: (seconds: number, only?: number[]) => plotTracks(tracks, fish.mind, { seconds, only }),
    setClose(index: number, metres = reach) {
      followed = index;
      reach = metres;
    },
    get frames() {
      return frames;
    },
  };
}

start().catch((error) => {
  console.error(error);
  document.getElementById('msg')!.textContent = error.message;
});
