import * as THREE from 'three/webgpu';
import { loadTorch } from './coral/torch';
import { flow } from './life-flow';
import { InTank } from './render/glass';
import { buildPipeline } from './render/pipeline';
import { MIXES } from './render/reef-light';
import { ReefLights } from './render/water';
import { TANK, VIEWS, type ViewName } from './tank';

const msg = document.getElementById('msg')!;

async function start() {
  if (!navigator.gpu) throw new Error('This page needs WebGPU. Open it in a current desktop Chrome.');
  const params = new URLSearchParams(location.search), clay = params.has('clay'), off = new Set((params.get('off') ?? '').split(','));
  const renderer = new THREE.WebGPURenderer({ antialias: false, powerPreference: 'high-performance' });
  await renderer.init();
  if (!(renderer.backend as any).isWebGPUBackend) throw new Error('WebGPU did not start; the fallback renderer is not supported.');
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = ({ agx: THREE.AgXToneMapping, neutral: THREE.NeutralToneMapping, aces: THREE.ACESFilmicToneMapping } as Record<string, THREE.ToneMapping>)[params.get('tone') ?? 'agx']; renderer.toneMappingExposure = Number(params.get('ev') ?? 1.0);
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x01030a);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.02, 4);
  const lights = new ReefLights(); scene.add(lights.group);
  const mode = (params.get('light') ?? 'day') as keyof typeof MIXES; lights.setMix(MIXES[mode], MIXES[mode].level);

  // Grey-box stand-ins until the real assets land. None of these is a starting point for a finished asset.
  const Grey = InTank(THREE.MeshStandardNodeMaterial), grey = new Grey({ color: 0x9a938a, roughness: 0.9 } as any);
  const add = (g: THREE.BufferGeometry, x: number, y: number, z: number, m: THREE.Material = grey) => {
    const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; scene.add(o); return o;
  };
  add(new THREE.BoxGeometry(TANK.width, TANK.sand, TANK.depth, 48, 1, 32), 0, TANK.sand / 2, -TANK.depth / 2, new Grey({ color: 0xcfc7b8, roughness: 1 } as any));
  for (const [x, y, z, r] of [[-0.3, 0.12, -0.28, 0.12], [-0.12, 0.1, -0.33, 0.1], [0.36, 0.11, -0.3, 0.11]]) add(new THREE.IcosahedronGeometry(r, 5), x, y, z);
  add(new THREE.PlaneGeometry(TANK.width, TANK.height, 48, 24), 0, TANK.height / 2, -TANK.depth, new Grey({ color: 0x0a1c3a, roughness: 1 } as any));

  const torch = await loadTorch(lights, clay); torch.mesh.position.set(0.06, 0.105, -0.22); scene.add(torch.mesh);
  add(new THREE.CylinderGeometry(0.035, 0.05, 0.13, 40), 0.06, 0.105, -0.22);

  const timer = new THREE.Timer(), fixed = params.has('t') ? Number(params.get('t')) : null;
  torch.warm(renderer, fixed ?? 0);
  const post = buildPipeline(renderer, scene, camera, off);

  const setView = (name: ViewName) => {
    const v = VIEWS[name]; camera.fov = v.fov; camera.position.set(...(v.eye as unknown as [number, number, number]));
    camera.lookAt(...(v.target as unknown as [number, number, number])); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    const d = camera.position.distanceTo(new THREE.Vector3(...(v.target as unknown as [number, number, number])));
    post.focus.distance.value = d * 0.86; post.focus.range.value = d * 0.55; post.focus.blur.value = name === 'wide' ? 0 : (name === 'macro' ? 7 : 3) * (innerHeight * devicePixelRatio) / 1440;
  };
  const resize = () => { renderer.setPixelRatio(devicePixelRatio); renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
  addEventListener('resize', resize); resize();
  setView((params.get('view') as ViewName) in VIEWS ? (params.get('view') as ViewName) : 'wide');

  let frames = 0;
  const renderFrame = (advance = false) => {
    timer.update(); const t = fixed ?? timer.getElapsed();
    if (advance === true) (renderer as any)._nodes.nodeFrame.update(); // outside the animation loop the pass nodes would otherwise reuse the last image
    flow.time.value = t; torch.update(renderer, t); lights.update(renderer, t); post.render();
    if (++frames === 2) msg.textContent = '';
  };
  const pause = (on: boolean) => renderer.setAnimationLoop(on ? null : () => renderFrame());
  pause(false);
  (window as any).__reef = { THREE, torch, flow, lights, post, renderer, scene, camera, setView, renderFrame, pause, get frames() { return frames; } };
}
start().catch((e) => { console.error(e); msg.textContent = e.message; });
