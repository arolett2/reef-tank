// The behind-the-scenes tour: nine steps that take the live tank apart, layer by layer.
// It works on the real scene. Each step sets how much of every layer to show (render/stage.ts), where to
// look from, and which extra drawings to add; everything glides there and back.
import type * as THREE from 'three/webgpu';
import type { Hour } from '../render/reef-light';
import { kit, split } from '../render/stage';
import { buildControlHost } from './actions';
import type { Panel } from './panel';
import { buildControl, type ControlHost } from './widgets';
import { STEPS, stepAtAddress } from './words';
import { buildWorkshop, type Workshop } from './workshop';
import type { World } from './world';

/** Windows at least this many pixels wide have the panel at the side, narrower ones at the bottom. */
const SIDE_PANEL_WIDTH = 760;
/** Seconds the layers get to glide back to the finished tank after the tour closes. */
const LEAVE_TIME = 1.2;
/** Seconds between two updates of the numbers under the text. */
const STATS_INTERVAL = 0.5;
/** Milliseconds for the cover to appear before the page is busy. */
const COVER_TIME = 60;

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
function buildStats(renderer: THREE.WebGPURenderer, { stats }: Panel) {
  const batchFormat = new Intl.NumberFormat('en');
  let time = 0;
  let frames = 0;
  return (dt: number) => {
    time += dt;
    frames++;
    if (time < STATS_INTERVAL) return;
    const { triangles, drawCalls } = renderer.info.render;
    const millions = (triangles / 1e6).toFixed(1);
    const batches = batchFormat.format(drawCalls);
    const rate = Math.round(frames / time);
    stats.textContent = `Drawing ${millions} million triangles in ${batches} batches, ${rate} times a second`;
    time = 0;
    frames = 0;
  };
}

/** The tour as a visitor walks through it: opening, going from step to step, closing. */
class Tour {
  private isOpen = false;
  /** True while the graphics programs are built for the first visit. */
  private isPreparing = false;
  /** Number of the step on screen. */
  private at = 0;
  /** Seconds left of the glide back to the finished tank. */
  private leaving = 0;
  private hourBefore: Hour = 'day';
  private focusBefore: Element | null = null;
  private readonly workshop: Workshop;
  private readonly controls: ControlHost;
  private readonly countFrame: (dt: number) => void;

  constructor(private readonly world: World) {
    this.workshop = buildWorkshop(world, {
      close: () => this.close(),
      go: (index) => this.go(index),
      previous: () => this.go(this.at - 1),
      next: () => (this.at === STEPS.length - 1 ? this.close() : this.go(this.at + 1)),
    });
    this.controls = buildControlHost(world, this.workshop);
    this.countFrame = buildStats(world.renderer, this.workshop.panel);
    addEventListener('resize', () => this.fit());
    addEventListener('keydown', (e) => {
      if (this.isOpen && e.key === 'Escape') this.close();
    });
    addEventListener('hashchange', () => this.openFromAddress());
    setTimeout(() => this.openFromAddress());
  }

  /** The id of the step on screen, or null while the tour is closed. */
  get step() {
    return this.isOpen ? STEPS[this.at].id : null;
  }

  /** Open the tour at a step, or go there if it is open. A failure is told on the page. */
  async open(index = 0) {
    if (this.isPreparing) return;
    try {
      if (!this.isOpen) await this.enter();
      this.go(index);
    } catch (error) {
      console.error(error);
      const reason = error instanceof Error ? error.message : String(error);
      this.workshop.cover.show(`The workshop did not open: ${reason}. Load the page again to see the tank.`);
    }
  }

  private async enter() {
    const { world, workshop } = this;
    this.focusBefore = document.activeElement;
    if (!kit.in) await this.prepare();
    this.isOpen = true;
    this.leaving = 0;
    this.hourBefore = world.hour();
    workshop.overlays.lid.visible = true;
    world.toggleUI(false);
    world.post.backstage(true);
    workshop.panel.root.hidden = false;
    this.fit();
    workshop.panel.next.focus({ preventScroll: true });
  }

  /** The first time only: build the graphics programs again with the switches in them. */
  private async prepare() {
    const { world, workshop } = this;
    this.isPreparing = true;
    workshop.cover.show('Opening the workshop… (longer the first time)');
    try {
      world.post.backstage(true);
      await new Promise((resolve) => setTimeout(resolve, COVER_TIME));
      await world.rebuild();
    } finally {
      this.isPreparing = false;
      workshop.cover.hide();
    }
  }

  close() {
    if (!this.isOpen) return;
    const { world, workshop } = this;
    this.reset();
    this.isOpen = false;
    this.leaving = LEAVE_TIME;
    workshop.overlays.lid.visible = false;
    workshop.panel.root.hidden = true;
    this.fit();
    world.toggleUI(true);
    workshop.places.leave();
    restoreFocus(this.focusBefore);
  }

  private go(index: number) {
    if (index < 0 || index >= STEPS.length) return;
    const { glide, panel, places, player, showMirrors, wipe } = this.workshop;
    const step = STEPS[index];
    this.at = index;
    this.reset();
    Object.assign(glide.wanted.layers, step.base);
    showMirrors(step.mirrors ?? true);
    const board = panel.showStep(index);
    board.append(...step.controls.map((control) => buildControl(control, this.controls)));
    if (step.id === 'build') player.showStop(0);
    if (step.wipe !== undefined) {
      wipe.line.hidden = false;
      wipe.moveTo(step.wipe);
    }
    places.take(step);
  }

  /** Undo everything a step or its controls may have changed. */
  private reset() {
    this.workshop.reset();
    if (this.world.hour() !== this.hourBefore) this.world.setHour(this.hourBefore);
  }

  /** Make room for the panel, beside the tank or below it. */
  private fit() {
    const { world, workshop } = this;
    if (!this.isOpen) {
      world.dock(0, 0);
      return;
    }
    const { root } = workshop.panel;
    const wide = innerWidth >= SIDE_PANEL_WIDTH;
    root.classList.toggle('low', !wide);
    if (wide) world.dock(root.offsetWidth, 0);
    else world.dock(0, root.offsetHeight);
    workshop.wipe.moveTo(split.value);
  }

  /** An address ending in #behind-the-scenes, or #behind-the-scenes-fish, opens the tour at that step. */
  private openFromAddress() {
    const index = stepAtAddress(location.hash);
    if (index !== null) void this.open(index);
  }

  /** Moves the camera if the tour holds it, and says whether it does. */
  camera(dt: number) {
    const { orbit } = this.workshop;
    if (!orbit.active) return false;
    orbit.update(dt);
    this.world.post.focus.blur.value = 0;
    return true;
  }

  /** Call before the picture is drawn: moves everything a little closer to what is wanted. */
  before(dt: number) {
    const { world, workshop } = this;
    if (!this.isOpen && !this.leaving && !workshop.orbit.active) return;
    workshop.glide.update(dt);
    if (this.leaving) {
      this.leaving = Math.max(this.leaving - dt, 0);
      if (!this.leaving) {
        workshop.glide.finish();
        world.post.backstage(false);
      }
    }
    world.post.eyeZ.value = world.camera.position.z;
    workshop.overlays.edges.follow();
    if (world.fish) workshop.overlays.minds?.update(world.fish.spots);
  }

  /** Call after the picture is drawn: places the name tags and updates the numbers. */
  after(dt: number) {
    if (!this.isOpen) return;
    this.workshop.tags.draw(!this.workshop.orbit.active);
    this.countFrame(dt);
  }
}

export const buildBackstage = (world: World) => new Tour(world);
