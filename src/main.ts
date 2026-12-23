// Start of the page: builds the tank step by step, prepares its graphics programs, and keeps it
// running.
//
// The address bar takes these options, mostly for screenshots and measurements:
//   light=day|evening|moon   lamp setting to start with
//   view=<name>              a fixed camera from VIEWS in tank.ts; no buttons, no sway
//   t=<seconds>              a still moment: time stands at this value
//   off=<a,b,...>            leave parts out: mirrors, veil, fish, or a step of render/pipeline.ts
//   lineup                   five stony corals side by side in open water, instead of the planted ones
//   clay                     the torch coral in plain clay
//   tone=agx|neutral|aces, ev=<exposure>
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

type Options = ReturnType<typeof readOptions>;
type Reef = Awaited<ReturnType<typeof buildReef>>;
type Torch = Awaited<ReturnType<typeof loadTorch>>;
type Tank = Awaited<ReturnType<typeof buildTank>>;
type Post = ReturnType<typeof buildPipeline>;
type Views = ReturnType<typeof buildViews>;
type Loop = ReturnType<typeof buildLoop>;
type Backstage = ReturnType<typeof buildBackstage>;

/** Rock and corals: they choose between their full and light models by the camera's distance. */
interface Updatable {
  update(camera: THREE.Camera): void;
}

/**
 * The time of day. The polyps do not open at once: `night` glides towards `nightTarget` (0 day, 1
 * night).
 */
interface Mood {
  hour: Hour;
  nightTarget: number;
}

const TONE_MAPPINGS: Record<string, THREE.ToneMapping> = {
  agx: THREE.AgXToneMapping,
  neutral: THREE.NeutralToneMapping,
  aces: THREE.ACESFilmicToneMapping,
};

const message = document.getElementById('msg')!;

const showProgress = () => {
  THREE.DefaultLoadingManager.onProgress = (_url, done) => {
    message.textContent = `Filling the tank… ${done} pieces in`;
  };
};
const hideProgress = () => {
  THREE.DefaultLoadingManager.onProgress = () => {};
};

function readOptions() {
  const params = new URLSearchParams(location.search);
  return {
    clay: params.has('clay'),
    off: new Set((params.get('off') ?? '').split(',')),
    tone: params.get('tone') ?? 'agx',
    exposure: Number(params.get('ev') ?? 1.35),
    mode: (params.get('light') ?? 'day') as Hour,
    lineup: params.has('lineup'),
    /** The moment at which time stands still, in seconds, or null when it runs. */
    fixed: params.has('t') ? Number(params.get('t')) : null,
    view: params.get('view') as ViewName,
    /**
     * A picture for a tool rather than a visit: the camera keeps still and there are no buttons.
     */
    still: params.has('t') || params.has('view'),
  };
}

async function createRenderer({ tone, exposure }: Options) {
  const renderer = new THREE.WebGPURenderer({ antialias: false, powerPreference: 'high-performance' });
  await renderer.init();
  if (!(renderer.backend as any).isWebGPUBackend)
    throw new Error('WebGPU did not start; the fallback renderer is not supported.');
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = TONE_MAPPINGS[tone];
  renderer.toneMappingExposure = exposure;
  document.body.appendChild(renderer.domElement);
  return renderer;
}

/** Loads the corals of the floor plan and seats them on the finished rock. */
async function plantCorals(
  scene: THREE.Scene,
  lights: ReefLights,
  renderer: THREE.WebGPURenderer,
  reef: Reef,
) {
  const corals: Updatable[] = [];
  const spots: Spot[] = [];
  const solids: Ball[] = [];
  const models = await Promise.all(
    CORALS.map(async ({ kind }) => {
      if (!(await exists(`assets/${kind}/${kind}.glb`))) {
        console.warn('coral not built yet:', kind);
        return null;
      }
      return kind === 'zoanthid' || kind === 'mushroom'
        ? await loadSoft(kind, lights, renderer)
        : await loadStony(kind, lights, renderer);
    }),
  );
  // One after another, in the order of the list.
  for (const [i, place] of CORALS.entries()) {
    const model = models[i];
    if (!model) continue;
    const { kind, label, x, z, turn, scale, sink, lean, close } = place;
    const seat = reef.seat(x, z, turn, lean, sink * scale);
    // The mat of the zoanthids is laid over the rock, so it needs the rock's height at every point.
    const rockHeight = kind === 'zoanthid' ? reef.under(seat.at.y) : undefined;
    const coral = await model.place(seat.at, seat.turn, scale, rockHeight);
    scene.add(coral.object);
    corals.push(coral);
    solids.push(...coral.solids);
    spots.push({ name: label, at: coral.centre, radius: coral.radius, close });
    // Meat coral lives on the sand, which drifts against it.
    if (kind === 'mussa') await reef.bank(coral.solids, 0.004, false);
  }
  return { corals, spots, solids };
}

/** Five stony corals side by side in open water, for judging them. */
async function lineUpCorals(scene: THREE.Scene, lights: ReefLights, renderer: THREE.WebGPURenderer) {
  const corals: Updatable[] = [];
  for (const [i, name] of ['secale', 'seriatopora', 'pavona', 'goniastrea', 'mussa'].entries()) {
    const model = await loadStony(name, lights, renderer);
    const coral = await model.place(new THREE.Vector3(-0.44 + 0.22 * i, 0.25, -0.12));
    scene.add(coral.object);
    corals.push(coral);
  }
  return { corals, spots: [] as Spot[], solids: [] as Ball[] };
}

/** Fish, and the link between them and the torch coral that hosts the clownfish. */
async function addFish(scene: THREE.Scene, lights: ReefLights, solids: Ball[], torch: Torch, moon: boolean) {
  const origin = torch.mesh.position;
  const host = {
    at: origin.clone().add(new THREE.Vector3(0, 0.075, 0)),
    radius: 0.07,
    top: origin.y + 0.1,
  };
  const fish = await loadFish({ lights, solids, host });
  scene.add(fish.group);
  if (moon) fish.setNight(1);
  /** Tells the torch where the nearest fish are, in its own space, so its tentacles make room. */
  const partTentacles = () => {
    fish.bodiesNear(host.at, torch.bodies);
    for (const body of torch.bodies) {
      if (!body.w) continue;
      body.x -= origin.x;
      body.y -= origin.y;
      body.z -= origin.z;
    }
  };
  return { fish, partTentacles };
}

/**
 * Everything in the scene, in the order it is built: light, glass, rock and sand, corals, fish,
 * equipment.
 */
async function buildTank(renderer: THREE.WebGPURenderer, { off, mode, clay, lineup }: Options) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x01030a);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.02, 4);
  camera.layers.enable(VIEWER_ONLY);
  const lights = new ReefLights();
  scene.add(lights.group);
  lights.setMix(MIXES[mode]);
  night.value = mode === 'moon' ? 1 : 0;
  if (!off.has('veil')) (scene as any).fogNode = waterVeil(lights);
  const shell = buildShell(scene, lights, { mirrors: !off.has('mirrors') });

  const reef = await buildReef(scene, lights, renderer);
  if (reef.missing.length) console.warn('reef parts not built yet:', reef.missing.join(', '));
  const torch = await loadTorch(lights, clay);
  const torchSeat = reef.seat(TORCH.x, TORCH.z, 0, 0, -TORCH.rise);
  torch.mesh.position.copy(torchSeat.at);
  scene.add(torch.mesh);
  const planted = lineup
    ? await lineUpCorals(scene, lights, renderer)
    : await plantCorals(scene, lights, renderer, reef);
  const corals: Updatable[] = [reef, ...planted.corals];

  // Fish steer round rock and coral. The torch's soft crown is left out: its clownfish must be able
  // to push in.
  const solids: Ball[] = [...reef.solids, ...planted.solids];
  const { fish, partTentacles } = off.has('fish')
    ? { fish: null, partTentacles: () => {} }
    : await addFish(scene, lights, solids, torch, mode === 'moon');
  const hardware = await buildHardware(scene);

  const crown = torch.mesh.position.clone().add(new THREE.Vector3(0, 0.085, 0));
  const spots: Spot[] = [
    { name: 'Torch coral', at: crown, radius: 0.12, close: 0.2 },
    ...planted.spots,
    ...(fish?.spots ?? []),
  ];
  return {
    renderer,
    scene,
    camera,
    lights,
    shell,
    reef,
    torch,
    corals,
    solids,
    fish,
    partTentacles,
    hardware,
    spots,
  };
}

/**
 * The camera: led by the visitor, or held still by `setView` and `setSpot` until the visitor
 * touches it.
 */
function buildViews({ camera, renderer, spots }: Tank, post: Post, { still }: Options) {
  const canvas = renderer.domElement;
  const lean = new LeanIn(camera, canvas);
  let held = still;
  lean.spots.push(...spots);
  /** Sharp where the camera looks; the blur grows as the eye comes near the glass. */
  const focusLens = () => {
    const near = THREE.MathUtils.smoothstep(1.1 - lean.eye.z, 0, 1);
    const distance = lean.focus_;
    post.focus.distance.value = distance;
    post.focus.range.value = distance * 0.55;
    post.focus.blur.value = (near ** 2 * 7 * (innerHeight * density())) / 1440;
  };
  const setSpot = (index: number, distance = 0.42, fov = 26) => {
    const spot = lean.spots[index];
    const at = spot.moving ? spot.moving() : spot.at;
    held = true;
    lean.jump([at.x * 0.96, at.y + 0.05, Math.max(at.z + distance, 0.06)], at.toArray(), fov);
    focusLens();
  };
  const setView = (name: ViewName) => {
    const view = VIEWS[name];
    held = true;
    lean.jump(view.eye, view.target, view.fov);
    focusLens();
  };
  const release = () => {
    held = false;
  };
  canvas.addEventListener('pointerdown', release);
  canvas.addEventListener('wheel', release);
  addEventListener('keydown', release);
  return { lean, focusLens, setSpot, setView, isHeld: () => held };
}

/** Keeps the picture as large as the window, less the room taken by the behind-the-scenes panel. */
function fitWindow({ renderer, camera }: Tank) {
  const dock = { right: 0, bottom: 0 };
  const resize = () => {
    const width = innerWidth - dock.right;
    const height = innerHeight - dock.bottom;
    renderer.setPixelRatio(density());
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();
  /** Leaves room for the panel, in pixels. */
  return (right: number, bottom: number) => {
    dock.right = right;
    dock.bottom = bottom;
    resize();
  };
}

/** The heartbeat: what happens in every frame. */
function buildLoop(tank: Tank, post: Post, views: Views, timer: THREE.Timer, mood: Mood, { fixed }: Options) {
  const { renderer, camera, lights, torch, corals, fish, partTentacles, hardware } = tank;
  const { lean, focusLens } = views;
  let frames = 0;
  let now = 0;
  let backstage: Backstage | null = null;

  /**
   * Draws one frame. `advance` is for tools that draw frames themselves, outside the animation
   * loop.
   */
  const renderFrame = (advance = false) => {
    timer.update();
    const real = Math.min(timer.getDelta(), 0.1);
    const pace = tune.speed;
    const t = fixed ?? (now += timer.getDelta() * pace);
    // Outside the animation loop the pass nodes would otherwise reuse the last image.
    if (advance === true) (renderer as any)._nodes.nodeFrame.update();
    const held = views.isHeld();
    if (!held && !backstage?.camera(real)) {
      lean.update(real, t);
      focusLens();
    }
    night.value +=
      (mood.nightTarget - (night.value as number)) *
      (fixed === null ? 1 - Math.exp(-timer.getDelta() / 5) : 1);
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
      hideProgress();
      message.textContent = '';
    }
  };

  return {
    renderFrame,
    pause: (on: boolean) => renderer.setAnimationLoop(on ? null : () => renderFrame()),
    /** Lets the behind-the-scenes tour take part in every frame. */
    join: (tour: Backstage) => {
      backstage = tour;
    },
    frames: () => frames,
  };
}

/**
 * Shows every close-up once behind the loading screen, so leaning in never stops to prepare
 * anything. Returns a function that does so with `say` on the screen; the tour uses it again when
 * it changes the graphics programs.
 */
function buildPreparation(tank: Tank, post: Post, { lean, focusLens }: Views, timer: THREE.Timer) {
  const { renderer, camera, lights, corals } = tank;
  const draw = () => {
    (renderer as any)._nodes.nodeFrame.update();
    for (const coral of corals) coral.update(camera);
    lights.update(renderer, 0);
    post.render();
  };
  const visitAll = async () => {
    draw();
    for (const { at } of lean.spots) {
      lean.jump([at.x, at.y + 0.02, 0.12], at.toArray(), 30);
      draw();
      await new Promise((resolve) => setTimeout(resolve));
    }
  };
  // A browser's first visit has to build some 170 graphics programs: 20 s one after another. So the
  // first round only collects them (what is not ready is not drawn), and they are built side by
  // side.
  return async (say: string) => {
    const before = [lean.eye.toArray(), lean.target.toArray(), lean.fov] as const;
    const pipelines = (renderer as any)._pipelines;
    const builds: Promise<void>[] = [];
    const getForRender = pipelines.getForRender;
    pipelines.getForRender = function (object: unknown, promises: Promise<void>[] | null = null) {
      return getForRender.call(this, object, promises ?? builds);
    };
    try {
      await visitAll();
      hideProgress();
      message.textContent = say;
      await Promise.all(builds);
    } finally {
      delete pipelines.getForRender; // back to the method of the class
    }
    await visitAll();
    await (renderer.backend as any).device.queue.onSubmittedWorkDone();
    lean.jump(...before);
    focusLens();
    timer.reset?.();
  };
}

/** The buttons and the behind-the-scenes tour. */
function buildPanels(
  tank: Tank,
  post: Post,
  { lean }: Views,
  loop: Loop,
  mood: Mood,
  { still, mode }: Options,
  prepare: (say: string) => Promise<void>,
  dock: (right: number, bottom: number) => void,
) {
  const { scene, camera, renderer, lights, shell, reef, corals, torch, fish, hardware } = tank;
  const setLight = (hour: Hour) => {
    lights.fadeTo(hour);
    mood.nightTarget = hour === 'moon' ? 1 : 0;
  };
  let backstage: Backstage | null = null;
  const ui = still
    ? null
    : buildUI({
        lean,
        start: mode,
        spots: () => lean.spots,
        backstage: () => backstage?.open(),
        feed: () => fish?.feed(THREE.MathUtils.clamp(lean.eye.x, -0.45, 0.45), -0.2),
        setHour: (hour) => {
          mood.hour = hour;
          setLight(hour);
          fish?.setNight(hour === 'moon' ? 1 : 0);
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
    hour: () => mood.hour,
    setHour: (hour) => (ui ? ui.setHour(hour) : setLight(hour)),
    setNight: (target) => {
      mood.nightTarget = target;
    },
    toggleUI: (show) => ui?.show(show),
    /** Builds every graphics program again, now with the tour's switches in it. */
    async rebuild() {
      loop.pause(true);
      kit.in = true;
      for (const object of (renderer as any)._objects._renderObjects) object.material.needsUpdate = true;
      try {
        await prepare('');
      } finally {
        loop.pause(false);
      }
    },
    dock,
  });
  return backstage;
}

async function start() {
  if (!navigator.gpu) throw new Error('This page needs WebGPU. Open it in a current desktop Chrome.');
  const options = readOptions();
  showProgress();
  const renderer = await createRenderer(options);
  const tank = await buildTank(renderer, options);
  const { scene, camera, lights, reef, torch, corals, solids, fish } = tank;

  const timer = new THREE.Timer();
  torch.warm(renderer, options.fixed ?? 0);
  const { off } = options;
  const post = buildPipeline(renderer, scene, camera, off, lights.eye, lights.atlasTexture);
  const views = buildViews(tank, post, options);
  const { lean, setView, setSpot } = views;
  const dock = fitWindow(tank);
  if (options.view in VIEWS) setView(options.view);
  else lean.jump(VIEWS.wide.eye, VIEWS.wide.target, VIEWS.wide.fov);

  const mood: Mood = { hour: options.mode, nightTarget: night.value as number };
  const loop = buildLoop(tank, post, views, timer, mood, options);
  const prepare = buildPreparation(tank, post, views, timer);
  await prepare('Getting the light ready… (longer on the first visit)');
  // After loading, so the hint is on screen when there is something to look at.
  const backstage = buildPanels(tank, post, views, loop, mood, options, prepare, dock);
  loop.join(backstage);

  // Close-up detail follows once the tank is on screen; a still picture waits for it.
  let full = false;
  const bring = async () => {
    await bringDetail(lean.target);
    full = true;
  };
  if (options.still) await bring();
  loop.pause(false);
  if (!full) void bring();

  // For the console and for the scripts in tools/.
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
    renderFrame: loop.renderFrame,
    pause: loop.pause,
    backstage,
    get frames() {
      return loop.frames();
    },
    get full() {
      return full;
    },
  };
}

start().catch((error) => {
  console.error(error);
  hideProgress();
  message.textContent = error.message;
});
