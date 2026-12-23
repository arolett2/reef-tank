// Test page: the tank with stand-in rocks, the fish, and plots of where they went and how fast. Not part
// of the app.
//   fish.html?close=0  follow fish 0 closely   &reach=0.13  metres from the glass
//             &flat=1  no post-processing      &off=a,b     leave out steps of the post-processing
//             &night=1                         &light=name  lamp setting
//             &nomirror                        &still       do not run; tools step the clock
import * as THREE from 'three/webgpu';
import { LeanIn } from '../controls';
import { loadTorch } from '../coral/torch';
import { flow } from '../life-flow';
import { InTank, WATER_N } from '../render/glass';
import { buildPipeline } from '../render/pipeline';
import { MIXES } from '../render/reef-light';
import { ReefLights } from '../render/water';
import { buildShell, VIEWER_ONLY, waterVeil } from '../scene/shell';
import { TANK, VIEWS } from '../tank';
import { loadFish } from './body';
import type { Ball, Kind } from './mind';

/** Line colour of each fish in the plots. */
const COLOURS = [
  '#ff7a2f',
  '#ffb37a',
  '#ffe14a',
  '#4fe0c0',
  '#58b8f0',
  '#7fd6a0',
  '#9a9cff',
  '#e07fd0',
  '#6fd3ff',
  '#b5f06a',
];

/** Stand-in rocks: centre and radius, metres. The last two are the torch coral's foot. */
const ROCKS: Ball[] = [
  [-0.3, 0.12, -0.28, 0.12],
  [-0.12, 0.1, -0.33, 0.1],
  [0.36, 0.11, -0.3, 0.11],
  [-0.36, 0.24, -0.33, 0.07],
  [0.42, 0.21, -0.36, 0.06],
  [0.06, 0.08, -0.22, 0.05],
  [0.06, 0.12, -0.22, 0.04],
];
/** The torch coral's crown, home of the clownfish. */
const HOST = { at: new THREE.Vector3(0.06, 0.18, -0.22), radius: 0.07, top: 0.205 };

const STEPS_PER_SECOND = 60;

/** One fish at one moment: place, forward speed in body lengths per second, and what it is doing. */
interface Sample {
  p: number[];
  u: number;
  s: string;
}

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
function addGround(scene: THREE.Scene) {
  const Material = InTank(THREE.MeshStandardNodeMaterial);
  const grey = new Material({ color: 0x8d857a, roughness: 0.9 } as any);
  const add = (
    geometry: THREE.BufferGeometry,
    x: number,
    y: number,
    z: number,
    material: THREE.Material = grey,
  ) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
  };
  add(
    new THREE.BoxGeometry(TANK.width, TANK.sand, TANK.depth, 48, 1, 32),
    0,
    TANK.sand / 2,
    -TANK.depth / 2,
    new Material({ color: 0xcfc7b8, roughness: 1 } as any) as any,
  );
  for (const [x, y, z, r] of ROCKS) add(new THREE.IcosahedronGeometry(r, 5), x, y, z);
}

/** Front view, top view, and speed over time, as a PNG data URL. `only` picks fish by number. */
function plotTracks(tracks: Sample[][], kinds: Kind[], seconds: number, only?: number[]) {
  const canvas = document.createElement('canvas');
  canvas.width = 1800;
  canvas.height = 1500;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#0c1116';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.font = '16px system-ui';
  g.lineWidth = 1.4;

  // layout, pixels
  const scale = 700; // per metre
  const left = 30;
  const frontTop = 30;
  const aboveTop = 460;
  const chartLeft = 930;
  const chartWidth = 830;
  const fullSpeed = 3; // body lengths per second at the top of a chart

  const samples = Math.round(seconds * STEPS_PER_SECOND);
  const ids = only ?? tracks.map((_, i) => i);
  const px = (x: number) => left + (x + 0.6) * scale;
  const frontY = (y: number) => frontTop + (0.55 - y) * scale;
  const aboveY = (z: number) => aboveTop + (z + 0.5) * scale;

  g.strokeStyle = '#38424c';
  g.strokeRect(left, frontTop, 1.2 * scale, 0.55 * scale);
  g.strokeRect(left, aboveTop, 1.2 * scale, 0.5 * scale);
  g.fillStyle = '#232b33';
  for (const [x, y, z, r] of ROCKS) {
    g.beginPath();
    g.arc(px(x), frontY(y), r * scale, 0, 7);
    g.arc(px(x), aboveY(z), r * scale, 0, 7);
    g.fill();
  }
  g.fillStyle = '#5a4634';
  g.beginPath();
  g.arc(px(HOST.at.x), aboveY(HOST.at.z), HOST.radius * scale, 0, 7);
  g.fill();

  const line = (track: Sample[], x: (q: Sample, k: number) => number, y: (q: Sample) => number) => {
    g.beginPath();
    track.forEach((q, k) => (k ? g.lineTo(x(q, k), y(q)) : g.moveTo(x(q, k), y(q))));
    g.stroke();
  };
  ids.forEach((id, row) => {
    const track = tracks[id].slice(-samples);
    g.strokeStyle = COLOURS[id];
    line(
      track,
      (q) => px(q.p[0]),
      (q) => frontY(q.p[1]),
    );
    line(
      track,
      (q) => px(q.p[0]),
      (q) => aboveY(q.p[2]),
    );

    const height = 1400 / ids.length;
    const base = 60 + height * (row + 0.9);
    const chartX = (k: number) => chartLeft + (k / samples) * chartWidth;
    g.strokeStyle = '#2a333b';
    g.beginPath();
    g.moveTo(chartLeft, base);
    g.lineTo(chartLeft + chartWidth, base);
    g.stroke();
    g.strokeStyle = COLOURS[id];
    line(
      track,
      (_, k) => chartX(k),
      (q) => base - Math.min(q.u / fullSpeed, 1) * height * 0.8,
    );

    // what it was doing, written where that changes
    g.fillStyle = '#c7d0d8';
    let state = '';
    track.forEach((q, k) => {
      if (q.s === state) return;
      state = q.s;
      g.globalAlpha = 0.6;
      g.font = '10px system-ui';
      g.fillText(q.s, chartX(k), base + 11);
      g.globalAlpha = 1;
    });
    g.font = '16px system-ui';
    g.fillText(`${id} ${kinds[id]}`, chartLeft, base - height * 0.72);
  });

  g.fillStyle = '#c7d0d8';
  g.fillText('front view', 40, 24);
  g.fillText('from above', 40, 454);
  g.fillText(`forward speed, body lengths/s, full height 3, last ${seconds} s`, chartLeft, 24);
  return canvas.toDataURL('image/png');
}

async function start() {
  const params = new URLSearchParams(location.search);
  const renderer = await createRenderer();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x01030a);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.02, 4);
  camera.layers.enable(VIEWER_ONLY);
  const lights = new ReefLights();
  scene.add(lights.group);
  lights.setMix(MIXES[(params.get('light') ?? 'day') as keyof typeof MIXES]);
  (scene as any).fogNode = waterVeil(lights);
  buildShell(scene, lights, { mirrors: !params.has('nomirror') });
  addGround(scene);
  const torch = await loadTorch(lights);
  torch.mesh.position.set(0.06, 0.105, -0.22);
  scene.add(torch.mesh);
  torch.warm(renderer, 0);
  const fish = await loadFish({ lights, solids: ROCKS, host: HOST });
  scene.add(fish.group);
  if (params.has('night')) fish.setNight(1);
  const post = params.has('flat')
    ? { render: () => renderer.render(scene, camera) }
    : buildPipeline(renderer, scene, camera, new Set((params.get('off') ?? '').split(',')), lights.eye);

  const lean = new LeanIn(camera, renderer.domElement);
  lean.spots = [...fish.spots];
  const { eye, target, fov } = VIEWS.wide;
  lean.jump(eye, target, fov);
  // A click that passes through the water's surface drops food there.
  lean.onClick = (origin, dir) => {
    const k = (TANK.water - origin.y) / dir.y;
    if (dir.y > 0 && origin.z + dir.z * k > -TANK.depth) {
      fish.feed(origin.x + dir.x * k, Math.max(origin.z + dir.z * k, -0.4));
      return true;
    }
    return false;
  };
  const resize = () => {
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();

  let close = params.has('close') ? Number(params.get('close')) : -1; // fish to follow, or -1
  let reach = Number(params.get('reach') ?? 0.13); // metres from the glass when following
  let clock = 0;
  let frames = 0;
  const centre = new THREE.Vector3();
  const track: Sample[][] = fish.mind.fish.map(() => []);

  const followClosely = () => {
    const at = fish.spots[close].moving!();
    camera.position.set(THREE.MathUtils.clamp(at.x, -0.55, 0.55), at.y + 0.01, reach);
    camera.fov = 30;
    const apparentDepth = -at.z / WATER_N; // through the glass, things look nearer than they are
    camera.lookAt(at.x, at.y, -apparentDepth);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  };

  /** Move on by dt and draw; the capture tool calls this so a strip is evenly spaced in tank time. */
  const frame = (dt: number, draw = true) => {
    clock += dt;
    fish.update(dt, clock);
    fish.mind.fish.forEach((f, i) => track[i].push({ p: [...f.p], u: f.u, s: f.state }));
    if (!draw) return;
    // fish push the torch's tentacles aside; it wants them relative to itself
    centre.copy(HOST.at);
    fish.bodiesNear(centre, torch.bodies);
    for (const body of torch.bodies)
      if (body.w) {
        body.x -= torch.mesh.position.x;
        body.y -= torch.mesh.position.y;
        body.z -= torch.mesh.position.z;
      }
    if (close >= 0) followClosely();
    else lean.update(dt, clock, 0);
    flow.time.value = clock;
    torch.update(renderer, clock);
    lights.update(renderer, clock);
    (renderer as any)._nodes.nodeFrame.update();
    post.render();
    frames++;
  };

  const plot = (seconds: number, only?: number[]) =>
    plotTracks(
      track,
      fish.mind.fish.map((f) => f.kind),
      seconds,
      only,
    );

  let last = performance.now();
  /** Starts or stops running in real time. */
  const loop = (on: boolean) => {
    last = performance.now();
    const tick = () => {
      const now = performance.now();
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      frame(dt);
    };
    renderer.setAnimationLoop(on ? tick : null);
  };
  loop(!params.has('still'));
  if (params.has('still')) frame(1 / STEPS_PER_SECOND);
  document.getElementById('msg')!.textContent = '';

  /** For tools/fish-shoot.mjs and the browser console. */
  (window as any).__fish = {
    fish,
    frame,
    plot,
    track,
    loop,
    camera,
    lean,
    THREE,
    renderer,
    lights,
    setClose: (i: number, r?: number) => {
      close = i;
      if (r) reach = r;
    },
    get frames() {
      return frames;
    },
  };
}
start().catch((e) => {
  console.error(e);
  document.getElementById('msg')!.textContent = e.message;
});
