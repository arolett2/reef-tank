// The visitor's camera: how mouse, touch and keys move someone who stands in front of a tank.
import * as THREE from 'three/webgpu';
import { WATER_N } from './render/glass';
import type { Spot } from './scene/part';
import { roomIn, type TankSize, type View } from './tank';
import { isShortcut, trackGestures } from './util/gestures';

const { clamp, lerp, smoothstep } = THREE.MathUtils;

/** Follow a mouse ray from the air through the front pane, so clicks land where things appear. */
export function bendRay(from: THREE.Vector3, towards: THREE.Vector3) {
  if (from.z <= 0 || towards.z >= 0) return { origin: from, dir: towards };
  const origin = from.clone().addScaledVector(towards, -from.z / towards.z);
  const x = towards.x / WATER_N;
  const y = towards.y / WATER_N;
  return { origin, dir: new THREE.Vector3(x, y, -Math.sqrt(1 - x * x - y * y)) };
}

/** Where a spot is at this moment. For a fish the vector is its own: copy it to keep it. */
export const whereIs = (spot: Spot) => spot.moving?.() ?? spot.at;

/** A little nearer the middle of the tank than the spot itself, so that it is seen slightly from the side. */
const TOWARDS_MIDDLE = 0.96;
/** Metres above the spot, to look down on it a little, as one does at a tank. */
const EYE_ABOVE = 0.035;
/** Where the eye goes to look at a spot. `z` is its distance from the glass, in metres. */
export const eyeFor = (spot: THREE.Vector3, z: number) =>
  new THREE.Vector3(spot.x * TOWARDS_MIDDLE, spot.y + EYE_ABOVE, z);

/** Angle of view for looking at one spot, in degrees. */
export const CLOSE_FOV = 30;

/** How near and how far the eye may be from the glass, in metres, and how low. */
const NEAREST = 0.05;
const FARTHEST = 1.9;
const LOWEST = 0.06;
/** Seconds without a hand on the controls until the sway has its full size. */
const SWAY_AFTER = 6;
/**
 * Leaning scales the distance to a plane this far behind the glass, so it slows down before the
 * glass.
 */
const LEAN_DEPTH = 0.12;
/** The look moves with the eye, a little less far, so that the view turns while it slides. */
const LOOK_ALONG = 0.92;
/** Where the eye is stopped by its limits, the look still goes on by this share of the way. */
const LOOK_BEYOND = 0.35;

/**
 * Standing in front of a tank: slide along the glass, lean in, look around a little. The eye never
 * leaves the front pane's outline.
 */
export class LeanIn {
  /** Where the camera is now, without the sway. The `want` values are where it is heading. */
  eye: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
  private wantEye: THREE.Vector3;
  private wantTarget: THREE.Vector3;
  private wantFov: number;
  /** Stepping back always returns to the opening view. */
  private readonly homeEye: THREE.Vector3;
  private readonly homeTarget: THREE.Vector3;
  private readonly homeFov: number;
  /** Where the eye may go sideways (either way) and up, and the look sideways, up and back. */
  private readonly limits: { eyeX: number; eyeTop: number; lookX: number; lookTop: number; lookBack: number };
  /** False while something else holds the camera. */
  enabled = true;
  /** Seconds since the visitor last did something. */
  private idle = 0;
  /** How much of the sway there is now: 0 none, 1 all of it. */
  private swaying = 0;
  /** The moving thing the camera follows, if any. */
  following: Spot | null = null;
  spots: Spot[] = [];
  /** Called with the name of what is leaned in on, or null when stepping back. */
  onFocus: (name: string | null) => void = () => {};
  /**
   * Called with the ray of a click, in the water. Return true to keep the click from choosing a
   * spot. Only the fish's test page (src/dev) sets it, to drop food where one clicks.
   */
  onClick: (origin: THREE.Vector3, dir: THREE.Vector3) => boolean = () => false;

  constructor(
    private camera: THREE.PerspectiveCamera,
    private element: HTMLElement,
    size: TankSize,
    home: View,
  ) {
    this.homeEye = new THREE.Vector3(...home.eye);
    this.homeTarget = new THREE.Vector3(...home.target);
    this.homeFov = home.fov;
    this.eye = this.homeEye.clone();
    this.target = this.homeTarget.clone();
    this.fov = home.fov;
    this.wantEye = this.homeEye.clone();
    this.wantTarget = this.homeTarget.clone();
    this.wantFov = home.fov;
    const room = roomIn(size);
    this.limits = {
      eyeX: room.side(0.03),
      eyeTop: room.below(0.02),
      lookX: room.side(0.04),
      lookTop: room.below(0.03),
      lookBack: room.back(0.05),
    };
    element.style.touchAction = 'none';
    element.tabIndex = 0;
    trackGestures(element, {
      isListening: () => this.enabled,
      drag: (dx, dy) => this.drag(dx, dy),
      zoom: (factor, x, y) => this.lean(factor, x, y),
      click: (x, y) => this.click(x, y),
      hover: (x, y) => {
        element.style.cursor = this.pick(x, y) ? 'pointer' : 'grab';
      },
    });
    this.listenToKeys();
  }

  private listenToKeys() {
    addEventListener('keydown', (e) => {
      if (!this.enabled || isShortcut(e)) return;
      // While something with keys of its own has the focus, such as a slider, only Escape is ours.
      if (e.key !== 'Escape' && (e.target as HTMLElement)?.closest?.('[data-own-keys]')) return;
      const step = 0.05 * Math.max(this.wantEye.z, 0.25);
      const actions: Record<string, () => void> = {
        Escape: () => this.home(),
        ArrowLeft: () => this.pan(-step, 0),
        ArrowRight: () => this.pan(step, 0),
        ArrowUp: () => this.pan(0, step),
        ArrowDown: () => this.pan(0, -step),
        '+': () => this.lean(0.85),
        '=': () => this.lean(0.85),
        '-': () => this.lean(1.18),
      };
      if (actions[e.key]) {
        actions[e.key]();
        this.idle = 0;
        e.preventDefault();
      }
    });
  }

  /** The line of sight through a screen point, bent at the glass. */
  private ray(x: number, y: number) {
    const { camera, element } = this;
    const direction = new THREE.Vector3(
      (x / element.clientWidth) * 2 - 1,
      1 - (y / element.clientHeight) * 2,
      0.5,
    )
      .unproject(camera)
      .sub(camera.position)
      .normalize();
    return bendRay(camera.position.clone(), direction);
  }

  /** The nearest spot under a screen point, or null. */
  pick(x: number, y: number): Spot | null {
    const { origin, dir } = this.ray(x, y);
    let best: Spot | null = null;
    let nearest = Infinity;
    for (const spot of this.spots) {
      const centre = whereIs(spot).clone().sub(origin);
      const along = centre.dot(dir);
      const off = Math.sqrt(Math.max(centre.lengthSq() - along * along, 0));
      if (along > 0 && off < spot.radius && along - spot.radius < nearest) {
        nearest = along - spot.radius;
        best = spot;
      }
    }
    return best;
  }

  private click(x: number, y: number) {
    const { origin, dir } = this.ray(x, y);
    if (this.onClick(origin, dir)) return;
    const spot = this.pick(x, y);
    if (spot) this.focus(spot);
  }

  /** Lean in on a spot, and follow it if it moves. */
  focus(spot: Spot) {
    this.following = spot.moving ? spot : null;
    this.wantFov = spot.fov ?? CLOSE_FOV;
    this.lookAt(whereIs(spot), spot.close);
    this.idle = 0;
    this.onFocus(spot.name);
  }

  /** Head for a view of this place, with the eye `z` metres from the glass. */
  private lookAt(place: THREE.Vector3, z: number) {
    this.wantTarget.copy(place);
    this.wantEye.copy(eyeFor(place, z));
    this.clamp();
  }

  /** Step back to the opening view. */
  home() {
    this.following = null;
    this.wantEye.copy(this.homeEye);
    this.wantTarget.copy(this.homeTarget);
    this.wantFov = this.homeFov;
    this.onFocus(null);
  }

  /** Slides along the glass by a move of the pointer, in pixels. */
  private drag(dx: number, dy: number) {
    this.idle = 0;
    // Metres per pixel at a plane 20 cm behind the glass, so what is there stays under the pointer.
    const scale =
      (2 * Math.tan((this.fov * Math.PI) / 360) * (this.wantEye.z + 0.2)) / this.element.clientHeight;
    this.pan(-dx * scale, dy * scale);
  }

  /** Slide along the glass, in metres. */
  private pan(dx: number, dy: number) {
    this.following = null;
    const { x, y } = this.wantEye;
    this.wantEye.x += dx;
    this.wantEye.y += dy;
    this.clamp();
    const movedX = this.wantEye.x - x;
    const movedY = this.wantEye.y - y;
    this.wantTarget.x += movedX * LOOK_ALONG + (dx - movedX) * LOOK_BEYOND;
    this.wantTarget.y += movedY * LOOK_ALONG + (dy - movedY) * LOOK_BEYOND;
    this.clamp();
  }

  /**
   * Wheel or pinch: move towards what is under the cursor. `factor` below 1 leans in, above 1 leans
   * out.
   */
  lean(factor: number, x = this.element.clientWidth / 2, y = this.element.clientHeight / 2) {
    this.idle = 0;
    const from = this.wantEye.z;
    const to = clamp((from + LEAN_DEPTH) * factor - LEAN_DEPTH, NEAREST, FARTHEST);
    const gain = 1 - (to + LEAN_DEPTH) / (from + LEAN_DEPTH);
    const { origin, dir } = this.ray(x, y);
    // The point under the cursor, taken 22 cm into the tank.
    const hit = origin.clone().addScaledVector(dir, 0.22 / Math.max(-dir.z, 0.2));
    if (gain > 0) {
      this.wantEye.x += (hit.x - this.wantEye.x) * gain;
      this.wantEye.y += (hit.y + 0.02 - this.wantEye.y) * gain;
      this.wantTarget.lerp(hit, gain);
    } else {
      // Leaning out drifts back towards the opening view.
      const back = Math.min((to - from) / Math.max(this.homeEye.z - from, 0.05), 1);
      this.following = null;
      this.wantEye.x += (this.homeEye.x - this.wantEye.x) * back;
      this.wantEye.y += (this.homeEye.y - this.wantEye.y) * back;
      this.wantTarget.lerp(this.homeTarget, back);
    }
    this.wantEye.z = to;
    this.wantFov = lerp(CLOSE_FOV, this.homeFov, smoothstep(to, 0.2, this.homeEye.z));
    this.clamp();
    if (to > this.homeEye.z * 0.9) this.onFocus(null);
  }

  /** Keeps the eye in front of the pane and the look inside the tank. */
  private clamp() {
    const { wantEye: eye, wantTarget: target, limits } = this;
    eye.x = clamp(eye.x, -limits.eyeX, limits.eyeX);
    eye.y = clamp(eye.y, LOWEST, limits.eyeTop);
    eye.z = clamp(eye.z, NEAREST, FARTHEST);
    target.x = clamp(target.x, -limits.lookX, limits.lookX);
    target.y = clamp(target.y, 0.05, limits.lookTop);
    target.z = clamp(target.z, limits.lookBack, -0.05);
  }

  /** Go somewhere at once, without the glide. */
  jump(eye: readonly number[], target: readonly number[], fov: number) {
    this.following = null;
    this.wantEye.fromArray(eye as number[]);
    this.wantTarget.fromArray(target as number[]);
    this.wantFov = fov;
    this.eye.copy(this.wantEye);
    this.target.copy(this.wantTarget);
    this.fov = fov;
    this.apply(0, 0);
  }

  /** Smooth approach, plus the slow sway of someone standing still. `dt` and `t` in seconds. */
  update(dt: number, t: number, sway = 1) {
    this.idle += dt;
    if (this.following) this.lookAt(whereIs(this.following), this.wantEye.z);
    const ease = 1 - Math.exp(-dt * (this.following ? 2.2 : 4.2));
    this.eye.lerp(this.wantEye, ease);
    this.target.lerp(this.wantTarget, ease);
    this.fov += (this.wantFov - this.fov) * ease;
    const wantSwaying = sway * Math.min(this.idle / SWAY_AFTER, 1);
    this.swaying += (wantSwaying - this.swaying) * ease;
    this.apply(t, this.swaying);
  }

  /** Sets the camera. The sway grows with distance from the glass. */
  private apply(t: number, sway: number) {
    const { camera, limits } = this;
    const reach = sway * (0.01 + 0.016 * this.eye.z);
    camera.position.set(
      clamp(this.eye.x + Math.sin(t * 0.21) * reach, -limits.eyeX, limits.eyeX),
      Math.min(this.eye.y + Math.sin(t * 0.17 + 1) * reach * 0.4, limits.eyeTop),
      this.eye.z + Math.sin(t * 0.13 + 2) * reach * 0.4,
    );
    camera.fov = this.fov;
    camera.lookAt(this.target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  /** Apparent distance to the focus point, in metres: through the glass, things look nearer. */
  get focusDistance() {
    return Math.max(this.camera.position.z + Math.abs(this.target.z) / WATER_N, 0.06);
  }
}
