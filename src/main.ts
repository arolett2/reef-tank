// Start of the page: builds the tank step by step, prepares its graphics programs, and keeps it
// running.
//
// The address bar takes these options, mostly for screenshots and measurements:
//   tank=home|nano           which tank of src/tanks/index.ts to show
//   light=day|evening|moon   lamp setting to start with
//   view=<name>              a fixed camera from the tank's `views`; no buttons, no sway
//   t=<seconds>              a still moment: time stands at this value
//   sharp                    draw every pixel, also in a very large window; t= does so too
//   off=<a,b,...>            leave parts out: mirrors, veil, fish, or a step of render/pipeline.ts
//   tone=agx|neutral|aces, ev=<exposure>
import * as THREE from 'three/webgpu';
import { buildUI } from './app/ui';
import { buildBackstage } from './backstage';
import { LeanIn } from './controls';
import { plantCorals } from './coral/plant';
import { night } from './coral/polyps';
import { loadFish } from './fish/drawing/load-fish';
import { stockFor } from './fish/species';
import { flow } from './life-flow';
import { density, drawEveryPixel } from './render/density';
import { VIEWER } from './render/layers';
import { buildPipeline } from './render/pipeline';
import { MIXES, type Hour } from './render/reef-light';
import { kit, setGlassOutline, tune } from './render/stage';
import { collectPrograms, newFrame, rebuildAll } from './render/three-private';
import { ReefLights } from './render/water';
import { buildReef } from './scene/aquascape';
import { buildHardware } from './scene/hardware';
import type { Ball, Frame, ScenePart, Spot, TankContext } from './scene/part';
import { buildShell, waterVeil } from './scene/shell';
import { roomIn } from './tank';
import { defaultTank, TANKS } from './tanks';
import type { TankDefinition } from './tanks/definition';
import { bringDetail } from './util/detail';

type Options = ReturnType<typeof readOptions>;
type Tank = Awaited<ReturnType<typeof buildTank>>;
type Post = ReturnType<typeof buildPipeline>;
type Views = ReturnType<typeof buildViews>;
type Loop = ReturnType<typeof buildLoop>;
type Backstage = ReturnType<typeof buildBackstage>;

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

/** The tank with this name, or the default one. */
function chooseTank(name: string | null): TankDefinition {
  if (name === null) return TANKS[defaultTank];
  const tanks: Record<string, TankDefinition> = TANKS;
  if (Object.hasOwn(tanks, name)) return tanks[name];
  console.warn(`There is no tank "${name}". Known: ${Object.keys(tanks).join(', ')}.`);
  return TANKS[defaultTank];
}

function readOptions() {
  const params = new URLSearchParams(location.search);
  const tank = chooseTank(params.get('tank'));
  return {
    tank,
    off: new Set((params.get('off') ?? '').split(',')),
    tone: params.get('tone') ?? 'agx',
    exposure: Number(params.get('ev') ?? 1.35),
    mode: (params.get('light') ?? tank.start) as Hour,
    /** The moment at which time stands still, in seconds, or null when it runs. */
    fixed: params.has('t') ? Number(params.get('t')) : null,
    view: params.get('view') ?? '',
    everyPixel: params.has('sharp') || params.has('t'),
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

/**
 * Everything in the scene, in the order it is built: light, glass, sand and rock, corals, fish,
 * equipment.
 */
async function buildTank(renderer: THREE.WebGPURenderer, { tank, off, mode, fixed }: Options) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x01030a);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.02, 4);
  camera.layers.enable(VIEWER);
  const lights = new ReefLights(tank.size, tank.lamp);
  scene.add(lights.group);
  lights.setMix(MIXES[mode]);
  night.value = mode === 'moon' ? 1 : 0;
  const context: TankContext = { size: tank.size, renderer, lights, startTime: fixed ?? 0 };
  if (!off.has('veil')) (scene as any).fogNode = waterVeil(context);
  setGlassOutline(tank.size);

  const shell = buildShell(context, tank.lamp, { mirrors: !off.has('mirrors') });
  scene.add(shell.object);
  const reef = await buildReef(context, tank.rocks);
  scene.add(reef.object);
  const planted = await plantCorals(context, reef, [tank.host, ...tank.corals]);
  scene.add(planted.object);
  const [host, ...corals] = planted.colonies;
  if (!host.host) throw new Error(`Fish cannot live in the host coral of this tank: ${tank.host.species}.`);

  const solids: Ball[] = [...reef.solids, ...planted.solids];
  const fish = off.has('fish')
    ? null
    : await loadFish(context, { stock: stockFor(tank.fish), solids, host: host.host });
  if (fish) scene.add(fish.object);
  if (mode === 'moon') fish?.setNight(1);
  const hardware = await buildHardware(context, tank.equipment);
  scene.add(hardware.object);

  // Fish come before corals: they push the host's tentacles aside in the same frame.
  const parts: ScenePart[] = [shell, ...(fish ? [fish] : []), planted, reef, hardware];
  const spots: Spot[] = [...planted.spots, ...(fish?.spots ?? [])];
  return {
    definition: tank,
    renderer,
    scene,
    camera,
    lights,
    shell,
    reef,
    host,
    corals,
    solids,
    fish,
    hardware,
    parts,
    spots,
  };
}

/**
 * The camera: led by the visitor, or held still by `setView` and `setSpot` until the visitor
 * touches it.
 */
function buildViews({ definition, camera, renderer, spots }: Tank, post: Post, { still }: Options) {
  const canvas = renderer.domElement;
  const lean = new LeanIn(camera, canvas, definition.size, definition.views.wide);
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
  const setView = (name: string) => {
    const view = definition.views[name];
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
  const { renderer, camera, lights, parts } = tank;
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
    if (advance === true) newFrame(renderer);
    const held = views.isHeld();
    if (!held && !backstage?.camera(real)) {
      lean.update(real, t);
      focusLens();
    }
    night.value +=
      (mood.nightTarget - (night.value as number)) *
      (fixed === null ? 1 - Math.exp(-timer.getDelta() / 5) : 1);
    lights.step(fixed === null ? Math.min(timer.getDelta(), 2) : 0);
    flow.time.value = t;
    const frame: Frame = { renderer, time: t, dt: fixed === null || advance === true ? real * pace : 0 };
    for (const part of parts) part.update?.(frame);
    for (const part of parts) part.seenFrom?.(camera);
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
  const { renderer, camera, lights, parts } = tank;
  const draw = () => {
    newFrame(renderer);
    for (const part of parts) part.seenFrom?.(camera);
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
    const programs = await collectPrograms(renderer, visitAll);
    hideProgress();
    message.textContent = say;
    await Promise.all(programs);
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
  const { definition, scene, camera, renderer, lights, shell, reef, host, corals, fish, hardware } = tank;
  /** Food falls where the visitor stands, but not right at the glass. */
  const feedX = roomIn(definition.size).side(0.15);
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
        feed: () => fish?.feed(THREE.MathUtils.clamp(lean.eye.x, -feedX, feedX), -0.2),
        setHour: (hour) => {
          mood.hour = hour;
          setLight(hour);
          fish?.setNight(hour === 'moon' ? 1 : 0);
        },
      });
  backstage = buildBackstage({
    tank: definition,
    scene,
    camera,
    renderer,
    canvas: renderer.domElement,
    lean,
    post,
    shell: shell.parts,
    reef,
    host,
    corals,
    fish,
    hardware: hardware.object,
    hour: () => mood.hour,
    setHour: (hour) => (ui ? ui.setHour(hour) : setLight(hour)),
    toggleUI: (show) => ui?.show(show),
    /** Builds every graphics program again, now with the tour's switches in it. */
    async rebuild() {
      loop.pause(true);
      kit.in = true;
      rebuildAll(renderer);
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
  drawEveryPixel(options.everyPixel);
  showProgress();
  const renderer = await createRenderer(options);
  const tank = await buildTank(renderer, options);
  const { scene, camera, lights, reef, host, corals, solids, fish } = tank;

  const timer = new THREE.Timer();
  const { off } = options;
  const post = buildPipeline(renderer, scene, camera, off, lights.eye, lights.atlasTexture);
  const views = buildViews(tank, post, options);
  const { lean, setView, setSpot } = views;
  const dock = fitWindow(tank);
  const { views: fixedViews } = options.tank;
  if (Object.hasOwn(fixedViews, options.view)) setView(options.view);
  else lean.jump(fixedViews.wide.eye, fixedViews.wide.target, fixedViews.wide.fov);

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
    tank: options.tank,
    reef,
    fish,
    solids,
    lean,
    corals: [reef, ...corals],
    torch: host,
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
