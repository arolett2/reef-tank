// The visitor's camera: how mouse, touch and keys move someone who stands in front of a tank.
import * as THREE from 'three/webgpu';
import { WATER_N } from './render/glass';
import type { Spot } from './scene/part';
import { roomIn, type TankSize, type View } from './tank';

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

/** How near and how far the eye may be from the glass, in metres, and how low. */
const NEAREST = 0.05;
const FARTHEST = 1.9;
const LOWEST = 0.06;
/**
 * Leaning scales the distance to a plane this far behind the glass, so it slows down before the
 * glass.
 */
const LEAN_DEPTH = 0.12;
/** Pixels a pointer may wander and still count as a click. */
const CLICK_SLOP = 5;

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
  private drag: { x: number; y: number; moved: number } | null = null;
  /** Distance between two fingers in pixels; 0 when not pinching. */
  private pinch = 0;
  private pointers = new Map<number, PointerEvent>();
  /** False while something else holds the camera. */
  enabled = true;
  /** Seconds since the visitor last did something. */
  idle = 0;
  /** The moving thing the camera follows, if any. */
  following: Spot | null = null;
  spots: Spot[] = [];
  /** Called with the name of what is leaned in on, or null when stepping back. */
  onFocus: (name: string | null) => void = () => {};
  /**
   * Called with the ray of a click, in the water. Return true to keep the click from choosing a
   * spot.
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
    this.listenToPointers();
    this.listenToWheel();
    this.listenToKeys();
  }

  private listenToPointers() {
    const { element } = this;
    element.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      element.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, e);
      this.drag = { x: e.clientX, y: e.clientY, moved: 0 };
      this.pinch = 0;
      this.idle = 0;
    });
    element.addEventListener('pointermove', (e) => this.move(e));
    const up = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      const still = this.drag && this.drag.moved < CLICK_SLOP;
      if (still && e.type === 'pointerup' && !this.pointers.size) this.click(e);
      this.drag = null;
    };
    element.addEventListener('pointerup', up);
    element.addEventListener('pointercancel', up);
  }

  private listenToWheel() {
    this.element.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (!this.enabled) return;
        // A pinch on a trackpad arrives as a wheel event with ctrlKey set, in much smaller steps.
        this.lean(Math.exp(e.deltaY * (e.ctrlKey ? 0.008 : 0.0011)), e.clientX, e.clientY);
      },
      { passive: false },
    );
  }

  private listenToKeys() {
    addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      // Other keys belong to the panel and its sliders while one of those has the focus.
      if (e.key !== 'Escape' && (e.target as HTMLElement)?.closest?.('input, #back')) return;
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

  private click(e: PointerEvent) {
    const { origin, dir } = this.ray(e.clientX, e.clientY);
    if (this.onClick(origin, dir)) return;
    const spot = this.pick(e.clientX, e.clientY);
    if (spot) this.focus(spot);
  }

  /** Lean in on a spot, and follow it if it moves. */
  focus(spot: Spot) {
    const at = whereIs(spot);
    this.following = spot.moving ? spot : null;
    this.wantTarget.copy(at);
    this.wantFov = spot.fov ?? 30;
    this.wantEye.set(at.x * 0.96, at.y + 0.035, spot.close);
    this.clamp();
    this.idle = 0;
    this.onFocus(spot.name);
  }

  /** Step back to the opening view. */
  home() {
    this.following = null;
    this.wantEye.copy(this.homeEye);
    this.wantTarget.copy(this.homeTarget);
    this.wantFov = this.homeFov;
    this.onFocus(null);
  }

  private move(e: PointerEvent) {
    if (!this.enabled) return;
    if (!this.pointers.has(e.pointerId)) {
      this.element.style.cursor = this.pick(e.clientX, e.clientY) ? 'pointer' : 'grab';
      return;
    }
    this.pointers.set(e.pointerId, e);
    this.idle = 0;
    if (this.pointers.size === 2) {
      this.movePinch();
      return;
    }
    if (!this.drag) return;
    const dx = e.clientX - this.drag.x;
    const dy = e.clientY - this.drag.y;
    this.drag.moved += Math.abs(dx) + Math.abs(dy);
    this.drag.x = e.clientX;
    this.drag.y = e.clientY;
    if (this.drag.moved < CLICK_SLOP) return;
    // Metres per pixel at a plane 20 cm behind the glass, so what is there stays under the pointer.
    const scale =
      (2 * Math.tan((this.fov * Math.PI) / 360) * (this.wantEye.z + 0.2)) / this.element.clientHeight;
    this.pan(-dx * scale, dy * scale);
  }

  private movePinch() {
    const [a, b] = [...this.pointers.values()];
    const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    if (this.pinch)
      this.lean(this.pinch / distance, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
    this.pinch = distance;
    if (this.drag) this.drag.moved = CLICK_SLOP; // a pinch never ends in a click
  }

  /**
   * Slide along the glass, in metres. Where the eye is stopped by its limits, the look still turns
   * a little.
   */
  private pan(dx: number, dy: number) {
    this.following = null;
    const { x, y } = this.wantEye;
    this.wantEye.x += dx;
    this.wantEye.y += dy;
    this.clamp();
    this.wantTarget.x += (this.wantEye.x - x) * 0.92 + (dx - (this.wantEye.x - x)) * 0.35;
    this.wantTarget.y += (this.wantEye.y - y) * 0.92 + (dy - (this.wantEye.y - y)) * 0.35;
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
    this.wantFov = lerp(30, this.homeFov, smoothstep(to, 0.2, this.homeEye.z));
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
    if (this.following) {
      const at = whereIs(this.following);
      this.wantTarget.copy(at);
      this.wantEye.x = at.x * 0.96;
      this.wantEye.y = at.y + 0.02;
      this.clamp();
    }
    const ease = 1 - Math.exp(-dt * (this.following ? 2.2 : 4.2));
    this.eye.lerp(this.wantEye, ease);
    this.target.lerp(this.wantTarget, ease);
    this.fov += (this.wantFov - this.fov) * ease;
    this.apply(t, sway * Math.min(this.idle / 6, 1));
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

  /** Apparent distance to the focus point: water makes things look nearer. */
  get focusDistance() {
    return Math.max(this.camera.position.z + Math.abs(this.target.z) * 0.72, 0.06);
  }
}
