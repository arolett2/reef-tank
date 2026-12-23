// The behind-the-scenes tour: nine steps that take the live tank apart, layer by layer.
// It works on the real scene. Each step sets how much of every layer to show (render/stage.ts), where to
// look from, and which extra drawings to add; everything glides there and back.
import * as THREE from 'three/webgpu';
import type { Hour } from '../render/reef-light';
import { kit, split, stage, tune, type Layer } from '../render/stage';
import { ripple } from '../render/water';
import { Orbit } from './orbit';
import { buildChains, buildEdges, buildFishMinds, buildLampLid, buildSeat } from './overlays';
import { buildCover, buildPanel } from './panel';
import { css } from './style';
import { buildTags, labelMoods, labelSet } from './tags';
import { buildTakeApart } from './take-apart';
import { buildControl, type ControlHost } from './widgets';
import { buildWipe } from './wipe';
import { BUILD, STEPS, buildAt, type Step } from './words';
import type { World } from './world';

/** Every layer as it is in the finished tank. */
const FINISHED: Record<Layer, number> = {
  paint: 1,
  bump: 1,
  shadow: 1,
  ripples: 1,
  glow: 1,
  flesh: 1,
  shade: 1,
  haze: 1,
  bend: 1,
  cups: 1,
  polyps: 1,
  tentacles: 1,
  smooth: 1,
  lens: 1,
  grade: 1,
  facets: 0,
  hint: 0,
};
const LAYERS = Object.keys(FINISHED) as Layer[];

/** Windows at least this many pixels wide have the panel at the side, narrower ones at the bottom. */
const SIDE_PANEL_WIDTH = 760;
/** The before/after line starts here when the visitor goes back to the detailed coral. */
const COPY_WIPE = 0.42;
/** Milliseconds each stop of the last step stays when it plays by itself. */
const PLAY_INTERVAL = 1900;
/** Seconds the layers get to glide back to the finished tank after the tour closes. */
const LEAVE_TIME = 1.2;
/** Seconds between two updates of the numbers under the text. */
const STATS_INTERVAL = 0.5;
/** Which working picture `post.view` shows. */
const FINAL_PICTURE = 0;
const RIPPLE_PICTURE = 5;
/** Eye distance from the glass in metres and angle of view in degrees that make single polyps visible. */
const POLYP_CLOSE_UP: [number, number] = [0.06, 9];

/** Glide a value towards its target, and land on it once the rest is too small to see. */
const glide = (now: number, target: number, ease: number) =>
  Math.abs(target - now) < 0.002 ? target : now + (target - now) * ease;

/** Give the keyboard focus back to what had it, or else to the button that opens the tour. */
function restoreFocus(before: Element | null) {
  const usable = before instanceof HTMLElement && before !== document.body && before.isConnected;
  const target = usable
    ? before
    : [...document.querySelectorAll<HTMLElement>('#ui button')].find(
        (b) => b.textContent === 'Behind the scenes',
      );
  target?.focus({ preventScroll: true });
}

/** Counts frames, and now and then writes how much is drawn and how often. */
function buildStats(renderer: THREE.WebGPURenderer, element: HTMLElement) {
  const batchFormat = new Intl.NumberFormat('en');
  let time = 0;
  let frames = 0;
  return (dt: number) => {
    time += dt;
    frames++;
    if (time < STATS_INTERVAL) return;
    const { triangles, drawCalls } = (renderer.info as any).render;
    const millions = (triangles / 1e6).toFixed(1);
    const batches = batchFormat.format(drawCalls);
    const rate = Math.round(frames / time);
    const drawn = `Drawing ${millions} million triangles in ${batches} batches`;
    element.textContent = `${drawn}, ${rate} times a second`;
    time = 0;
    frames = 0;
  };
}

export function buildBackstage(w: World) {
  // --- state: `want` is where the layers, the take-apart and the waves are gliding to
  const want: Record<Layer, number> & { apart: number; waves: number } = { ...FINISHED, apart: 0, waves: 1 };
  let open = false;
  let opening = false;
  let at = 0;
  let leaving = 0;
  let hourBefore: Hour = 'day';
  let playing = 0;
  let focusBefore: Element | null = null;

  // --- things added to the scene
  const orbit = new Orbit(w.camera, w.canvas);
  const edges = buildEdges(() => [...w.reef.rocks, ...[...w.corals, w.host].map((colony) => colony.object)]);
  const chains = buildChains(w.host);
  const seat = buildSeat(w.scene, w.tank);
  const minds = w.fish && buildFishMinds(w.scene, w.fish.mind);
  const lid = buildLampLid(w.shell.lamp[0], w.tank.lamp.bar);
  const takeApart = buildTakeApart(w);

  // --- things added to the page
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
  const panel = buildPanel({
    close: () => close(),
    go: (i) => go(i),
    previous: () => go(at - 1),
    next: () => (at === STEPS.length - 1 ? close() : go(at + 1)),
  });
  const wipe = buildWipe(w.canvas);
  const tags = buildTags(w);
  const cover = buildCover();
  document.body.append(panel.root, wipe.line, tags.root, cover);

  // --- what each control does
  const showMirrors = (yes: boolean) => {
    for (const pane of w.shell.panes) pane.visible = yes;
  };
  const lookAt = (name: string, closeUp?: [number, number]) => {
    const spot = w.lean.spots.find((s) => s.name === name);
    if (spot) w.lean.focus(closeUp ? { ...spot, close: closeUp[0], fov: closeUp[1] } : spot);
  };
  /** Press an option of a choice in this step, unless it is missing or already pressed. */
  const press = (id: string, value: string) =>
    panel.body
      .querySelector<HTMLButtonElement>(`[data-id="${id}"] [data-v="${value}"][aria-pressed=false]`)
      ?.click();

  /** The last step: show the tank with the first layers, up to this stop. */
  const buildStop = (stop: number) => {
    const { look, mirrors } = buildAt(stop);
    Object.assign(want, FINISHED, look);
    showMirrors(mirrors);
    const label = panel.body.querySelector('.stop');
    if (label) label.textContent = BUILD[stop].name;
  };
  const play = () => {
    clearInterval(playing);
    const bar = panel.body.querySelector<HTMLInputElement>('[data-id=build] input')!;
    let stop = 0;
    const show = () => {
      bar.value = String(stop);
      buildStop(stop);
    };
    show();
    playing = window.setInterval(() => {
      if (++stop >= BUILD.length) return clearInterval(playing);
      show();
    }, PLAY_INTERVAL);
  };

  /** By the ids of the controls in words.ts. */
  const actions: Record<string, (value: any) => void> = {
    apart: (amount) => {
      want.apart = amount;
      orbit.back(2.15 + 0.5 * amount); // further away, so the pieces stay in view
    },
    seat: (on) => seat.show(on),
    labels: (on) => (on ? labelSet(tags, w, seat.at, () => takeApart.amount) : tags.clear()),
    surface: (look) => {
      want.facets = look === 'facets' ? 1 : 0;
      edges.show(look === 'edges');
    },
    copy: (which) => {
      const light = which === 'light';
      if (light !== tune.light) {
        // the simple copy is on both sides of the line, so there is nothing to compare
        wipe.line.hidden = light;
        wipe.moveTo(light ? 0 : COPY_WIPE);
      }
      tune.light = light;
    },
    map: (on) => {
      w.post.view.value = on ? RIPPLE_PICTURE : FINAL_PICTURE;
      if (on) wipe.moveTo(0);
    },
    hour: (hour) => w.setHour(hour),
    cups: (amount) => {
      want.cups = amount;
      press('where', 'Table Acropora');
    },
    polyps: (amount) => {
      want.polyps = amount;
      press('where', "Bird's nest coral");
    },
    tentacles: (amount) => {
      want.tentacles = amount;
      chains.show(amount < 0.95);
      press('where', 'Torch coral');
    },
    where: (name) => lookAt(name, name === "Bird's nest coral" ? POLYP_CLOSE_UP : undefined),
    balls: (on) => minds?.balls(on),
    goals: (on) => minds?.goals(on),
    moods: (on) => (on ? labelMoods(tags, w.fish) : tags.clear()),
    swim: (amount) => {
      tune.swim = amount;
    },
    slow: (on) => {
      tune.speed = on ? 0.2 : 1;
    },
    feed: () => w.fish?.feed(0, -0.2),
    startle: () => w.fish?.startle(new THREE.Vector3(0, 0.34, -0.2)),
    waves: (amount) => {
      want.waves = amount;
    },
    view: (picture) => {
      w.post.view.value = Number(picture);
      // the Movement picture needs the fish in view; the others are clearest close to a coral
      if (picture === '4') w.lean.home();
      else if (w.lean.following === null) lookAt('Zoanthids');
    },
    build: (stop) => {
      clearInterval(playing);
      buildStop(stop);
    },
    play,
  };
  const host: ControlHost = {
    run: (id, value) => actions[id](value),
    layerIsOn: (layer) => (layer === 'mirrors' ? (w.shell.panes[0]?.visible ?? false) : want[layer] > 0.5),
    setLayer: (layer, on) => {
      if (layer === 'mirrors') {
        showMirrors(on);
        return;
      }
      want[layer] = on ? 1 : 0;
      press('view', '0'); // a working picture would hide what the switch does
    },
    hour: () => w.hour(),
  };

  // --- moving between steps
  /** Undo everything a step or its controls may have changed. */
  const reset = () => {
    clearInterval(playing);
    Object.assign(want, FINISHED, { apart: 0, waves: 1 });
    Object.assign(tune, { speed: 1, swim: 1, light: false });
    w.post.view.value = FINAL_PICTURE;
    showMirrors(true);
    edges.show(false);
    chains.show(false);
    seat.show(false);
    minds?.balls(false);
    minds?.goals(false);
    tags.clear();
    wipe.moveTo(0);
    wipe.line.hidden = true;
    if (w.hour() !== hourBefore) w.setHour(hourBefore);
  };

  /** Swing the outside camera back to the front of the tank and hand over to the visitor's own. */
  const swingToFront = (then: () => void) => {
    const { eye, target, fov } = w.tank.views.wide;
    orbit.returnTo(new THREE.Vector3(...eye), new THREE.Vector3(...target), fov, () => {
      w.lean.jump(eye, target, fov);
      then();
    });
  };
  const takeSeat = (step: Step) => {
    if (step.seat === 'outside') {
      w.lean.enabled = false;
      orbit.leaveSeat();
      return;
    }
    const sit = () => {
      w.lean.enabled = true;
      if (step.seat === 'front') w.lean.home();
      else lookAt(step.seat, step.close);
    };
    if (orbit.active) swingToFront(sit);
    else sit();
  };

  const go = (index: number) => {
    if (index < 0 || index >= STEPS.length) return;
    at = index;
    const step = STEPS[index];
    reset();
    Object.assign(want, step.base);
    showMirrors(step.mirrors ?? true);
    const board = panel.showStep(index);
    board.append(...step.controls.map((control) => buildControl(control, host)));
    if (step.id === 'build') buildStop(0);
    if (step.wipe !== undefined) {
      wipe.line.hidden = false;
      wipe.moveTo(step.wipe);
    }
    takeSeat(step);
  };

  // --- opening and closing
  /** Make room for the panel, beside the tank or below it. */
  const fit = () => {
    if (!open) {
      w.dock(0, 0);
      return;
    }
    const wide = innerWidth >= SIDE_PANEL_WIDTH;
    panel.root.classList.toggle('low', !wide);
    if (wide) w.dock(panel.root.offsetWidth, 0);
    else w.dock(0, panel.root.offsetHeight);
    wipe.moveTo(split.value);
  };

  /** The first time only: build the graphics programs again with the switches in them. */
  const prepare = async () => {
    opening = true;
    cover.hidden = false;
    w.post.backstage(true);
    await new Promise((resolve) => setTimeout(resolve, 60)); // lets the cover appear first
    try {
      await w.rebuild();
    } finally {
      opening = false;
      cover.hidden = true;
    }
  };

  const show = async (index = 0) => {
    if (open) return go(index);
    if (opening) return;
    focusBefore = document.activeElement;
    if (!kit.in) await prepare();
    open = true;
    leaving = 0;
    hourBefore = w.hour();
    lid.visible = true;
    w.toggleUI(false);
    w.post.backstage(true);
    panel.root.hidden = false;
    fit();
    go(index);
    panel.next.focus({ preventScroll: true });
  };

  const close = () => {
    if (!open) return;
    reset();
    open = false;
    panel.root.hidden = true;
    fit();
    w.toggleUI(true);
    leaving = LEAVE_TIME;
    lid.visible = false;
    w.lean.home();
    restoreFocus(focusBefore);
    if (orbit.active) {
      swingToFront(() => {
        w.lean.enabled = true;
      });
    }
  };

  /** An address ending in #behind-the-scenes, or #behind-the-scenes-fish, opens the tour at that step. */
  const openFromAddress = () => {
    const match = location.hash.match(/^#behind-the-scenes(?:-([a-z]+))?$/);
    if (!match) return;
    const index = STEPS.findIndex((step) => step.id === match[1]);
    show(Math.max(index, 0));
  };

  addEventListener('resize', fit);
  addEventListener('keydown', (e) => {
    if (open && e.key === 'Escape') close();
  });
  addEventListener('hashchange', openFromAddress);
  setTimeout(openFromAddress);

  // --- every frame
  const countFrame = buildStats(w.renderer, panel.stats);
  return {
    open: (i?: number) => show(i),
    close,
    go,
    /** The id of the step on screen, or null while the tour is closed. */
    get step() {
      return open ? STEPS[at].id : null;
    },
    orbit,
    want,
    /** Moves the camera if this view holds it. */
    camera(dt: number) {
      if (!orbit.active) return false;
      orbit.update(dt);
      w.post.focus.blur.value = 0;
      return true;
    },
    /** Call before the picture is drawn: moves everything a little closer to what is wanted. */
    before(dt: number) {
      if (!open && !leaving && !orbit.active) return;
      if (leaving) {
        leaving = Math.max(leaving - dt, 0);
        if (!leaving) {
          for (const layer of LAYERS) stage[layer].value = FINISHED[layer];
          w.post.backstage(false);
        }
      }
      const ease = 1 - Math.exp(-dt * 6);
      for (const layer of LAYERS) stage[layer].value = glide(stage[layer].value, want[layer], ease);
      ripple.value += (want.waves - ripple.value) * ease;
      if (Math.abs(want.waves - ripple.value) < 0.002) ripple.value = want.waves;
      takeApart.update(want.apart, ease);
      w.post.eyeZ.value = w.camera.position.z;
      edges.follow();
      if (w.fish) minds?.update(w.fish.spots);
    },
    /** Call after the picture is drawn: places the name tags and updates the numbers. */
    after(dt: number) {
      if (!open) return;
      tags.draw(!orbit.active);
      countFrame(dt);
    },
  };
}
