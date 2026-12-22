import * as THREE from 'three/webgpu';
import { loadTorch } from './coral/torch';
import { flow } from './life-flow';
import { TANK, VIEWS, type ViewName } from './tank';

const msg = document.getElementById('msg')!;

async function start() {
  if (!navigator.gpu) throw new Error('This page needs WebGPU. Open it in a current desktop Chrome.');
  const params = new URLSearchParams(location.search);
  const renderer = new THREE.WebGPURenderer({ antialias: true, trackTimestamp: params.has('gpu') });
  await renderer.init();
  if (!(renderer.backend as any).isWebGPUBackend) throw new Error('WebGPU did not start; the fallback renderer is not supported.');
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.AgXToneMapping;
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05070a);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 10);

  const grey = new THREE.MeshStandardNodeMaterial({ color: 0x8a8a8a, roughness: 0.9 });
  const add = (g: THREE.BufferGeometry, x: number, y: number, z: number, m: THREE.Material = grey) => {
    const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; scene.add(o); return o;
  };
  // Grey-box stand-ins, for scale and light only. None of these is a starting point for a finished asset.
  add(new THREE.BoxGeometry(TANK.width, TANK.sand, TANK.depth), 0, TANK.sand / 2, -TANK.depth / 2);
  for (const [x, y, z, r] of [[-0.3, 0.12, -0.28, 0.12], [-0.12, 0.1, -0.33, 0.1], [0.36, 0.11, -0.3, 0.11]])
    add(new THREE.IcosahedronGeometry(r, 3), x, y, z);
  const pane = new THREE.MeshBasicNodeMaterial({ color: 0x3b5a66, wireframe: true });
  add(new THREE.BoxGeometry(TANK.width, TANK.height, TANK.depth), 0, TANK.height / 2, -TANK.depth / 2, pane).castShadow = false;

  const lamp = new THREE.SpotLight(0xa9c4ff, 12, 3, 0.75, 0.5, 2);
  lamp.position.set(0, 0.95, -0.22); lamp.target.position.set(0, 0, -0.25);
  lamp.castShadow = true; lamp.shadow.mapSize.set(2048, 2048); lamp.shadow.camera.near = 0.2; lamp.shadow.radius = 2;
  scene.add(lamp, lamp.target, new THREE.HemisphereLight(params.has('clay') ? 0xffffff : 0x4a6cff, params.has('clay') ? 0x666666 : 0x10131a, params.has('clay') ? 1.6 : 0.5));

  const torch = await loadTorch(); torch.mesh.position.set(0.06, 0.105, -0.22); scene.add(torch.mesh);
  add(new THREE.CylinderGeometry(0.035, 0.05, 0.13, 40), 0.06, 0.105, -0.22); // stand-in for the skeleton
  const clock = new THREE.Timer(); const fixed = params.has('t') ? Number(params.get('t')) : null;
  torch.warm(renderer, fixed ?? 0);

  const setView = (name: ViewName) => {
    const v = VIEWS[name]; camera.fov = v.fov; camera.position.set(...(v.eye as unknown as [number, number, number]));
    camera.lookAt(...(v.target as unknown as [number, number, number])); camera.updateProjectionMatrix();
  };
  const resize = () => { renderer.setPixelRatio(devicePixelRatio); renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
  addEventListener('resize', resize); resize();
  setView((params.get('view') as ViewName) in VIEWS ? (params.get('view') as ViewName) : 'wide');

  let frames = 0;
  const renderFrame = () => { clock.update(); const t = fixed ?? clock.getElapsed(); flow.time.value = t; torch.update(renderer, t); renderer.render(scene, camera); if (++frames === 2) msg.textContent = ''; };
  const pause = (on: boolean) => renderer.setAnimationLoop(on ? null : renderFrame);
  pause(false);
  (window as any).__reef = { THREE, torch, flow, renderer, scene, camera, setView, renderFrame, pause, get frames() { return frames; } };
}
start().catch((e) => { console.error(e); msg.textContent = e.message; });
