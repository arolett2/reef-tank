// Test page: the tank with stand-in rocks, the fish, and plots of where they went and how fast. Not part of the app.
//   fish.html?close=0  follow fish 0 closely   &flat=1  no post-processing   &night=1
import * as THREE from 'three/webgpu';
import { LeanIn } from '../controls';
import { loadTorch } from '../coral/torch';
import { flow } from '../life-flow';
import { InTank } from '../render/glass';
import { buildPipeline } from '../render/pipeline';
import { MIXES } from '../render/reef-light';
import { ReefLights } from '../render/water';
import { buildShell, VIEWER_ONLY, waterVeil } from '../scene/shell';
import { TANK, VIEWS } from '../tank';
import { loadFish } from './body';
import type { Ball } from './mind';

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
async function start() {
  const params = new URLSearchParams(location.search),
    renderer = new THREE.WebGPURenderer({ antialias: false });
  await renderer.init();
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.AgXToneMapping;
  document.body.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x01030a);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.02, 4);
  camera.layers.enable(VIEWER_ONLY);
  const lights = new ReefLights();
  scene.add(lights.group);
  const mix = MIXES[(params.get('light') ?? 'day') as keyof typeof MIXES];
  lights.setMix(mix);
  (scene as any).fogNode = waterVeil(lights);
  buildShell(scene, lights, { mirrors: !params.has('nomirror') });
  const Grey = InTank(THREE.MeshStandardNodeMaterial),
    grey = new Grey({ color: 0x8d857a, roughness: 0.9 } as any),
    add = (g: THREE.BufferGeometry, x: number, y: number, z: number, m: THREE.Material = grey) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = o.receiveShadow = true;
      o.frustumCulled = false;
      scene.add(o);
    };
  add(
    new THREE.BoxGeometry(TANK.width, TANK.sand, TANK.depth, 48, 1, 32),
    0,
    TANK.sand / 2,
    -TANK.depth / 2,
    new Grey({ color: 0xcfc7b8, roughness: 1 } as any) as any,
  );
  const solids: Ball[] = [
    [-0.3, 0.12, -0.28, 0.12],
    [-0.12, 0.1, -0.33, 0.1],
    [0.36, 0.11, -0.3, 0.11],
    [-0.36, 0.24, -0.33, 0.07],
    [0.42, 0.21, -0.36, 0.06],
    [0.06, 0.08, -0.22, 0.05],
    [0.06, 0.12, -0.22, 0.04],
  ];
  for (const [x, y, z, r] of solids) add(new THREE.IcosahedronGeometry(r, 5), x, y, z);
  const torch = await loadTorch(lights);
  torch.mesh.position.set(0.06, 0.105, -0.22);
  scene.add(torch.mesh);
  torch.warm(renderer, 0);
  const host = { at: new THREE.Vector3(0.06, 0.18, -0.22), radius: 0.07, top: 0.205 },
    fish = await loadFish({ lights, solids, host });
  scene.add(fish.group);
  if (params.has('night')) fish.setNight(1);
  const post = params.has('flat')
    ? {
        render: () => renderer.render(scene, camera),
        focus: { blur: { value: 0 }, distance: { value: 1 }, range: { value: 1 } },
      }
    : buildPipeline(
        renderer,
        scene,
        camera,
        new Set((params.get('off') ?? '').split(',')),
        (lights as any).eye,
      );
  const lean = new LeanIn(camera, renderer.domElement);
  lean.spots = [...fish.spots];
  const v = VIEWS.wide;
  lean.jump(v.eye, v.target, v.fov);
  lean.onClick = (o, d) => {
    const k = (TANK.water - o.y) / d.y;
    if (d.y > 0 && o.z + d.z * k > -TANK.depth) {
      fish.feed(o.x + d.x * k, Math.max(o.z + d.z * k, -0.4));
      return true;
    }
    return false;
  };
  addEventListener('resize', () => size());
  const size = () => {
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  };
  size();
  let close = params.has('close') ? Number(params.get('close')) : -1,
    reach = Number(params.get('reach') ?? 0.13),
    clock = 0,
    frames = 0;
  const centre = new THREE.Vector3(),
    track: { p: number[]; u: number; s: string }[][] = fish.mind.fish.map(() => []);
  const chase = () => {
    const f = fish.spots[close].moving!();
    camera.position.set(THREE.MathUtils.clamp(f.x, -0.55, 0.55), f.y + 0.01, reach);
    camera.fov = 30;
    const d = -f.z / 1.339;
    camera.lookAt(f.x, f.y, -d);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  };
  /** Move on by dt and draw; the capture tool calls this so a strip is evenly spaced in tank time. */
  const frame = (dt: number, draw = true) => {
    clock += dt;
    fish.update(dt, clock);
    fish.mind.fish.forEach((f, i) => track[i].push({ p: [...f.p], u: f.u, s: f.state }));
    if (!draw) return;
    centre.copy(host.at);
    fish.bodiesNear(centre, torch.bodies);
    for (const b of torch.bodies)
      if (b.w) {
        b.x -= torch.mesh.position.x;
        b.y -= torch.mesh.position.y;
        b.z -= torch.mesh.position.z;
      }
    if (close >= 0) chase();
    else lean.update(dt, clock, 0);
    flow.time.value = clock;
    torch.update(renderer, clock);
    lights.update(renderer, clock);
    (renderer as any)._nodes.nodeFrame.update();
    post.render();
    frames++;
  };
  /** Front view, top view, and speed over time. */
  const plot = (seconds: number, only?: number[]) => {
    const c = document.createElement('canvas');
    c.width = 1800;
    c.height = 1500;
    const g = c.getContext('2d')!;
    g.fillStyle = '#0c1116';
    g.fillRect(0, 0, c.width, c.height);
    g.font = '16px system-ui';
    g.lineWidth = 1.4;
    const n = Math.round(seconds * 60),
      S = 700,
      ids = only ?? track.map((_, i) => i);
    const fx = (x: number) => 30 + (x + 0.6) * S,
      fy = (y: number) => 30 + (0.55 - y) * S,
      tz = (z: number) => 460 + (z + 0.5) * S;
    g.strokeStyle = '#38424c';
    g.strokeRect(30, 30, 1.2 * S, 0.55 * S);
    g.strokeRect(30, 460, 1.2 * S, 0.5 * S);
    g.fillStyle = '#232b33';
    for (const [x, y, z, r] of solids) {
      g.beginPath();
      g.arc(fx(x), fy(y), r * S, 0, 7);
      g.arc(fx(x), tz(z), r * S, 0, 7);
      g.fill();
    }
    g.fillStyle = '#5a4634';
    g.beginPath();
    g.arc(fx(host.at.x), tz(host.at.z), host.radius * S, 0, 7);
    g.fill();
    ids.forEach((i, row) => {
      const t = track[i].slice(-n);
      g.strokeStyle = COLOURS[i];
      for (const y of [(p: number[]) => fy(p[1]), (p: number[]) => tz(p[2])]) {
        g.beginPath();
        t.forEach((q, k) => (k ? g.lineTo(fx(q.p[0]), y(q.p)) : g.moveTo(fx(q.p[0]), y(q.p))));
        g.stroke();
      }
      const h = 1400 / ids.length,
        base = 60 + h * (row + 0.9),
        W = 830;
      g.strokeStyle = '#2a333b';
      g.beginPath();
      g.moveTo(930, base);
      g.lineTo(930 + W, base);
      g.stroke();
      g.strokeStyle = COLOURS[i];
      g.beginPath();
      t.forEach((q, k) => {
        const x = 930 + (k / n) * W,
          y = base - Math.min(q.u / 3, 1) * h * 0.8;
        k ? g.lineTo(x, y) : g.moveTo(x, y);
      });
      g.stroke();
      g.fillStyle = '#c7d0d8';
      let was = '';
      t.forEach((q, k) => {
        if (q.s !== was) {
          was = q.s;
          g.globalAlpha = 0.6;
          g.font = '10px system-ui';
          g.fillText(q.s, 930 + (k / n) * W, base + 11);
          g.globalAlpha = 1;
        }
      });
      g.font = '16px system-ui';
      g.fillText(`${i} ${fish.mind.fish[i].kind}`, 930, base - h * 0.72);
    });
    g.fillStyle = '#c7d0d8';
    g.fillText('front view', 40, 24);
    g.fillText('from above', 40, 454);
    g.fillText(`forward speed, body lengths/s, full height 3, last ${seconds} s`, 930, 24);
    return c.toDataURL('image/png');
  };
  let last = performance.now();
  const loop = (on: boolean) => {
    last = performance.now();
    renderer.setAnimationLoop(
      on
        ? () => {
            const n = performance.now(),
              dt = Math.min((n - last) / 1000, 0.1);
            last = n;
            frame(dt);
          }
        : null,
    );
  };
  loop(!params.has('still'));
  if (params.has('still')) frame(1 / 60);
  document.getElementById('msg')!.textContent = '';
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
