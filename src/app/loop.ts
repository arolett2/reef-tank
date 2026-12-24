// The heartbeat: what happens in every frame, and in which order.
import * as THREE from 'three/webgpu';
import { moveFlowTo, night } from '../life-flow';
import { LIGHTS, type LightId } from '../render/lights';
import { tune } from '../render/stage';
import { gpuDevice, newFrame } from '../render/three-private';
import type { Frame } from '../scene/part';
import type { Tank } from './build-tank';
import { showLastMessage, showMessage } from './loading-message';
import type { Options } from './options';
import type { Post, Views } from './views';

export type Loop = ReturnType<typeof buildLoop>;

/** The behind-the-scenes tour's share in every frame. Times are real seconds. */
interface FrameGuest {
  /** Moves the camera and returns true, or leaves it to the visitor. */
  camera(seconds: number): boolean;
  /** Just before the picture is drawn. */
  before(seconds: number): void;
  /** Just after it. */
  after(seconds: number): void;
}

/**
 * However long a frame took, camera and life move on by at most this many seconds, so nothing leaps
 * after a pause. The tank's time does not wait: the sway of the water has no past to catch up with.
 */
const LONGEST_STEP = 0.1;
/** The same for the lamps, which follow the clock even when frames are slow. */
const LONGEST_LAMP_STEP = 2;
/** Seconds in which the polyps get about two thirds of the way to opening or closing. */
const POLYP_PACE = 5;

/**
 * Real time and the tank's own time. Slow motion and stills are made here: nothing that is updated with
 * the frame needs to know about them.
 */
function buildClock(renderer: THREE.WebGPURenderer, stillAt: number | null) {
  const timer = new THREE.Timer();
  let time = stillAt ?? 0;
  /** Starts the next frame. `advance` lets life go on in a still, too. */
  const tick = (advance: boolean) => {
    timer.update();
    const passed = timer.getDelta();
    const seconds = Math.min(passed, LONGEST_STEP);
    if (stillAt === null) time += passed * tune.speed;
    const dt = stillAt === null || advance ? seconds * tune.speed : 0;
    const frame: Frame = { renderer, time, dt };
    return { passed, seconds, frame };
  };
  /** Forgets the time since the last frame. */
  const skipPause = () => timer.reset();
  return { tick, skipPause };
}

/**
 * Moves the lamps, and the polyps that answer them, towards the light that was asked for. A still has no
 * time for a fade, so there they arrive at once.
 */
function buildDaylight({ lights }: Tank, still: boolean) {
  let nightTarget: number = night.value;
  return {
    fadeTo(light: LightId) {
      lights.fadeTo(light);
      nightTarget = LIGHTS[light].night;
    },
    /** `passed` is real time in seconds. */
    step(passed: number) {
      const share = still ? 1 : 1 - Math.exp(-passed / POLYP_PACE);
      night.value += (nightTarget - night.value) * share;
      lights.step(still ? Infinity : Math.min(passed, LONGEST_LAMP_STEP));
    },
  };
}

export function buildLoop(tank: Tank, post: Post, views: Views, { stillAt }: Options) {
  const { renderer, camera, lights, parts } = tank;
  const clock = buildClock(renderer, stillAt);
  const daylight = buildDaylight(tank, stillAt !== null);
  let guest: FrameGuest | null = null;
  let frames = 0;
  let isLost = false;

  /**
   * Draws one frame. `advance` is for tools that draw frames themselves, outside the animation
   * loop.
   */
  const renderFrame = (advance = false) => {
    if (advance) newFrame(renderer);
    const { passed, seconds, frame } = clock.tick(advance);

    if (!views.isHeld() && !guest?.camera(seconds)) views.follow(seconds, frame.time);

    daylight.step(passed);
    moveFlowTo(frame.time);
    for (const part of parts) part.update?.(frame);
    for (const part of parts) part.seenFrom?.(camera);

    lights.update(renderer, frame.time);
    guest?.before(seconds);
    post.render();
    guest?.after(seconds);

    frames++;
    if (frames === 2) showMessage('');
  };

  /** Stops the animation loop, or starts it again. */
  const pause = (on: boolean) => {
    if (!on) clock.skipPause();
    renderer.setAnimationLoop(on || isLost ? null : () => renderFrame());
  };

  // The browser may take the graphics card away for good, for example when its driver starts anew. Three.js
  // then writes to the console and draws no more.
  void gpuDevice(renderer).lost.then(() => {
    isLost = true;
    pause(true);
    showLastMessage('The graphics card stopped. Load the page again to see the tank.');
  });

  return {
    renderFrame,
    pause,
    fadeTo: daylight.fadeTo,
    /** Lets the behind-the-scenes tour take part in every frame. */
    join(tour: FrameGuest) {
      guest = tour;
    },
    /** How many frames have been drawn. */
    frames: () => frames,
  };
}
