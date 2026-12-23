import * as THREE from 'three/webgpu';
import { LeanIn, type Spot } from './controls';
import { night } from './coral/polyps';
import { loadSoft } from './coral/soft';
import { loadStony } from './coral/stony';
import { loadTorch } from './coral/torch';
import { loadFish } from './fish/body';
import { flow } from './life-flow';
import { buildPipeline } from './render/pipeline';
import { CORALS, TORCH, buildReef, type Ball } from './scene/aquascape';
import { buildHardware } from './scene/hardware';
import { VIEWER_ONLY, buildShell, waterVeil } from './scene/shell';
import { MIXES } from './render/reef-light';
import { ReefLights } from './render/water';
import { buildUI, type Hour } from './ui';
import { bringDetail } from './util/detail';
import { exists } from './util/glb';
import { VIEWS, type ViewName } from './tank';
import { density } from './render/density';
import { kit, tune } from './render/stage';
import { buildBackstage } from './backstage';

const msg = document.getElementById('msg')!;

async function start() {
  if (!navigator.gpu) throw new Error('This page needs WebGPU. Open it in a current desktop Chrome.');
  const params = new URLSearchParams(location.search),
    clay = params.has('clay'),
    off = new Set((params.get('off') ?? '').split(','));
  THREE.DefaultLoadingManager.onProgress = (_url, done) => {
    msg.textContent = `Filling the tank… ${done} pieces in`;
  };
  const renderer = new THREE.WebGPURenderer({ antialias: false, powerPreference: 'high-performance' });
  await renderer.init();
  if (!(renderer.backend as any).isWebGPUBackend)
    throw new Error('WebGPU did not start; the fallback renderer is not supported.');
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = (
    {
      agx: THREE.AgXToneMapping,
      neutral: THREE.NeutralToneMapping,
      aces: THREE.ACESFilmicToneMapping,
    } as Record<string, THREE.ToneMapping>
  )[params.get('tone') ?? 'agx'];
  renderer.toneMappingExposure = Number(params.get('ev') ?? 1.35);
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x01030a);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.02, 4);
  camera.layers.enable(VIEWER_ONLY);
  const lights = new ReefLights();
  scene.add(lights.group);
  const mode = (params.get('light') ?? 'day') as keyof typeof MIXES;
  lights.setMix(MIXES[mode]);
  night.value = mode === 'moon' ? 1 : 0;
  if (!off.has('veil')) (scene as any).fogNode = waterVeil(lights);
  const shell = buildShell(scene, lights, { mirrors: !off.has('mirrors') });

  const reef = await buildReef(scene, lights, renderer);
  if (reef.missing.length) console.warn('reef parts not built yet:', reef.missing.join(', '));
  const torch = await loadTorch(lights, clay),
    torchSeat = reef.seat(TORCH.x, TORCH.z, 0, 0, -TORCH.rise);
  torch.mesh.position.copy(torchSeat.at);
  scene.add(torch.mesh);
  const corals: { update(c: THREE.Camera): void }[] = [reef],
    spots: Spot[] = [],
    solids: Ball[] = [...reef.solids];
  const planned = params.has('lineup')
    ? []
    : await Promise.all(
        CORALS.map(async (c) => {
          if (!(await exists(`assets/${c.kind}/${c.kind}.glb`))) {
            console.warn('coral not built yet:', c.kind);
            return null;
          }
          return {
            c,
            make:
              c.kind === 'zoanthid' || c.kind === 'mushroom'
                ? await loadSoft(c.kind, lights, renderer)
                : await loadStony(c.kind, lights, renderer),
          };
        }),
      );
  for (const p of planned)
    if (p) {
      // seated in order on the finished rock
      const { c } = p,
        s = reef.seat(c.x, c.z, c.turn, c.lean, c.sink * c.scale),
        k = await p.make.place(s.at, s.turn, c.scale, c.kind === 'zoanthid' ? reef.under(s.at.y) : undefined);
      scene.add(k.object);
      corals.push(k);
      solids.push(...k.solids);
      spots.push({ name: c.label, at: k.centre, radius: k.radius, close: c.close });
      if (c.kind === 'mussa') await reef.bank(k.solids, 0.004, false); // it lives on the sand, which drifts against it
    }
  if (params.has('lineup')) {
    // every coral side by side in open water, for judging
    let i = 0;
    for (const name of ['secale', 'seriatopora', 'pavona', 'goniastrea', 'mussa']) {
      const c = await (
        await loadStony(name, lights, renderer)
      ).place(new THREE.Vector3(-0.44 + 0.22 * i++, 0.25, -0.12));
      scene.add(c.object);
      corals.push(c);
    }
  }
  // Fish steer round rock and coral. The torch's soft crown is left out: its clownfish must be able to push in.
  const T = torch.mesh.position,
    host = { at: T.clone().add(new THREE.Vector3(0, 0.075, 0)), radius: 0.07, top: T.y + 0.1 };
  const fish = off.has('fish') ? null : await loadFish({ lights, solids, host });
  if (fish) {
    scene.add(fish.group);
    if (mode === 'moon') fish.setNight(1);
  }
  const partTentacles = () => {
    if (!fish) return;
    fish.bodiesNear(host.at, torch.bodies);
    for (const b of torch.bodies)
      if (b.w) {
        b.x -= T.x;
        b.y -= T.y;
        b.z -= T.z;
      }
  };
  const hardware = await buildHardware(scene);
  const timer = new THREE.Timer(),
    fixed = params.has('t') ? Number(params.get('t')) : null;
  torch.warm(renderer, fixed ?? 0);
  const post = buildPipeline(renderer, scene, camera, off, lights.eye, lights.atlasTexture);

  const lean = new LeanIn(camera, renderer.domElement);
  let held = params.has('t') || params.has('view');
  const crown = torch.mesh.position.clone().add(new THREE.Vector3(0, 0.085, 0));
  lean.spots.push(
    { name: 'Torch coral', at: crown, radius: 0.12, close: 0.2 },
    ...spots,
    ...(fish?.spots ?? []),
  );
  const focusLens = () => {
    const near = THREE.MathUtils.smoothstep(1.1 - lean.eye.z, 0, 1),
      d = lean.focus_;
    post.focus.distance.value = d;
    post.focus.range.value = d * 0.55;
    post.focus.blur.value = (near ** 2 * 7 * (innerHeight * density())) / 1440;
  };
  const setSpot = (i: number, dist = 0.42, fov = 26) => {
    const s = lean.spots[i],
      at = s.moving ? s.moving() : s.at;
    held = true;
    lean.jump([at.x * 0.96, at.y + 0.05, Math.max(at.z + dist, 0.06)], at.toArray(), fov);
    focusLens();
  };
  const setView = (name: ViewName) => {
    const v = VIEWS[name];
    held = true;
    lean.jump(v.eye, v.target, v.fov);
    focusLens();
  };
  renderer.domElement.addEventListener('pointerdown', () => {
    held = false;
  });
  renderer.domElement.addEventListener('wheel', () => {
    held = false;
  });
  addEventListener('keydown', () => {
    held = false;
  });
  const dock = { right: 0, bottom: 0 }; // room taken by the behind-the-scenes panel
  const resize = () => {
    const w = innerWidth - dock.right,
      h = innerHeight - dock.bottom;
    renderer.setPixelRatio(density());
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();
  if ((params.get('view') as ViewName) in VIEWS) setView(params.get('view') as ViewName);
  else {
    const v = VIEWS.wide;
    lean.jump(v.eye, v.target, v.fov);
  }

  let frames = 0,
    now = 0,
    nightTarget = night.value as number;
  let backstage: ReturnType<typeof buildBackstage> | null = null,
    hour = mode as Hour;
  const renderFrame = (advance = false) => {
    timer.update();
    const real = Math.min(timer.getDelta(), 0.1),
      pace = tune.speed,
      t = fixed ?? (now += timer.getDelta() * pace);
    if (advance === true) (renderer as any)._nodes.nodeFrame.update(); // outside the animation loop the pass nodes would otherwise reuse the last image
    if (!held && !backstage?.camera(real)) {
      lean.update(real, t);
      focusLens();
    }
    night.value +=
      (nightTarget - (night.value as number)) * (fixed === null ? 1 - Math.exp(-timer.getDelta() / 5) : 1);
    lights.step(fixed === null ? Math.min(timer.getDelta(), 2) : 0);
    hardware.update(timer.getDelta() * pace);
    flow.time.value = t;
    if (fish) {
      fish.update(fixed === null || advance === true ? real * pace : 0, t);
      partTentacles();
    }
    torch.update(renderer, t);
    for (const c of corals) c.update(camera);
    lights.update(renderer, t);
    backstage?.before(real);
    post.render();
    backstage?.after(real);
    if (++frames === 2) {
      THREE.DefaultLoadingManager.onProgress = () => {};
      msg.textContent = '';
    }
  };
  // Show every close-up once behind the loading screen, so leaning in never stops to prepare anything.
  const draw = () => {
    (renderer as any)._nodes.nodeFrame.update();
    for (const c of corals) c.update(camera);
    lights.update(renderer, 0);
    post.render();
  };
  const tour = async () => {
    draw();
    for (const s of lean.spots) {
      lean.jump([s.at.x, s.at.y + 0.02, 0.12], s.at.toArray(), 30);
      draw();
      await new Promise((r) => setTimeout(r));
    }
  };
  // A browser's first visit has to build some 170 graphics programs: 20 s one after another. So the first tour only collects them (what is not ready is not drawn), and they are built side by side.
  const prepare = async (say: string) => {
    const back = [lean.eye.toArray(), lean.target.toArray(), lean.fov] as const,
      pipelines = (renderer as any)._pipelines,
      build: Promise<void>[] = [],
      one = pipelines.getForRender;
    pipelines.getForRender = function (o: unknown, promises: Promise<void>[] | null = null) {
      return one.call(this, o, promises ?? build);
    };
    try {
      await tour();
      THREE.DefaultLoadingManager.onProgress = () => {};
      msg.textContent = say;
      await Promise.all(build);
    } finally {
      delete pipelines.getForRender;
    }
    await tour();
    await (renderer.backend as any).device.queue.onSubmittedWorkDone();
    lean.jump(...back);
    focusLens();
    timer.reset?.();
  };
  await prepare('Getting the light ready… (longer on the first visit)');
  // After loading, so the hint is on screen when there is something to look at.
  const ui =
    params.has('t') || params.has('view')
      ? null
      : buildUI({
          lean,
          start: mode,
          spots: () => lean.spots,
          backstage: () => backstage?.open(),
          feed: () => fish?.feed(THREE.MathUtils.clamp(lean.eye.x, -0.45, 0.45), -0.2),
          setHour: (h) => {
            hour = h;
            lights.fadeTo(h);
            fish?.setNight(h === 'moon' ? 1 : 0);
            nightTarget = h === 'moon' ? 1 : 0;
          },
        });
  backstage = buildBackstage({
    scene,
    camera,
    renderer,
    canvas: renderer.domElement,
    lean,
    lights,
    post,
    shell: shell.parts,
    reef,
    corals,
    torch,
    fish,
    hardware: hardware.group,
    night,
    hour: () => hour,
    setHour: (h) => {
      if (ui) ui.setHour(h);
      else {
        lights.fadeTo(h);
        nightTarget = h === 'moon' ? 1 : 0;
      }
    },
    setNight: (k) => {
      nightTarget = k;
    },
    toggleUI: (show) => ui?.show(show),
    async rebuild() {
      // every graphics program again, now with the tour's switches in it
      pause(true);
      kit.in = true;
      for (const o of (renderer as any)._objects._renderObjects) o.material.needsUpdate = true;
      try {
        await prepare('');
      } finally {
        pause(false);
      }
    },
    dock: (right, bottom) => {
      dock.right = right;
      dock.bottom = bottom;
      resize();
    },
  });
  // Close-up detail follows once the tank is on screen; a still picture waits for it.
  let full = false;
  const bring = () =>
    bringDetail(lean.target).then(() => {
      full = true;
    });
  if (params.has('t') || params.has('view')) await bring();
  const pause = (on: boolean) => renderer.setAnimationLoop(on ? null : () => renderFrame());
  pause(false);
  if (!full) void bring();
  (window as any).__reef = {
    THREE,
    reef,
    fish,
    solids,
    lean,
    corals,
    torch,
    flow,
    lights,
    post,
    renderer,
    scene,
    camera,
    setView,
    setSpot,
    renderFrame,
    pause,
    backstage,
    get frames() {
      return frames;
    },
    get full() {
      return full;
    },
  };
}
start().catch((e) => {
  console.error(e);
  THREE.DefaultLoadingManager.onProgress = () => {};
  msg.textContent = e.message;
});
