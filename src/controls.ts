import * as THREE from 'three/webgpu';
import { WATER_N } from './render/glass';
import { TANK, VIEWS } from './tank';

/** Follow a mouse ray from the air through the front pane, so clicks land where things appear. */
export function bendRay(o: THREE.Vector3, d: THREE.Vector3) {
  if (o.z <= 0 || d.z >= 0) return { origin: o, dir: d };
  const origin = o.clone().addScaledVector(d, -o.z / d.z),
    x = d.x / WATER_N,
    y = d.y / WATER_N;
  return { origin, dir: new THREE.Vector3(x, y, -Math.sqrt(1 - x * x - y * y)) };
}

/** What you can lean in on: a sphere in true tank position. */
export interface Spot {
  name: string;
  at: THREE.Vector3;
  radius: number;
  close: number;
  /** how narrow to look, in degrees */ fov?: number;
  moving?: () => THREE.Vector3;
}
/** Stepping back always returns to the opening view. */
const HOME = {
  eye: new THREE.Vector3(...(VIEWS.wide.eye as [number, number, number])),
  target: new THREE.Vector3(...(VIEWS.wide.target as [number, number, number])),
  fov: VIEWS.wide.fov as number,
};
const LIM = { x: TANK.width / 2 - 0.03, y0: 0.06, y1: TANK.water - 0.02, z0: 0.05, z1: 1.9 };

/** Standing in front of a tank: slide along the glass, lean in, look around a little. The eye never leaves the front pane's outline. */
export class LeanIn {
  eye = HOME.eye.clone();
  target = HOME.target.clone();
  fov = HOME.fov;
  private wantEye = HOME.eye.clone();
  private wantTarget = HOME.target.clone();
  private wantFov = HOME.fov;
  private drag: { x: number; y: number; moved: number } | null = null;
  private pinch = 0;
  private pointers = new Map<number, PointerEvent>();
  /** False while something else holds the camera. */
  enabled = true;
  idle = 0;
  following: Spot | null = null;
  spots: Spot[] = [];
  onFocus: (name: string | null) => void = () => {};
  onClick: (origin: THREE.Vector3, dir: THREE.Vector3) => boolean = () => false;

  constructor(
    private cam: THREE.PerspectiveCamera,
    private el: HTMLElement,
  ) {
    el.style.touchAction = 'none';
    el.tabIndex = 0;
    el.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      el.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, e);
      this.drag = { x: e.clientX, y: e.clientY, moved: 0 };
      this.pinch = 0;
      this.idle = 0;
    });
    el.addEventListener('pointermove', (e) => this.move(e));
    const up = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      if (this.drag && this.drag.moved < 5 && e.type === 'pointerup' && !this.pointers.size) this.click(e);
      this.drag = null;
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (this.enabled) this.lean(Math.exp(e.deltaY * (e.ctrlKey ? 0.008 : 0.0011)), e.clientX, e.clientY);
      },
      { passive: false },
    );
    addEventListener('keydown', (e) => {
      if (!this.enabled || (e.key !== 'Escape' && (e.target as HTMLElement)?.closest?.('input, #back')))
        return; // those keys belong to the panel and its sliders
      const step = 0.05 * Math.max(this.wantEye.z, 0.25);
      const k: Record<string, () => void> = {
        Escape: () => this.home(),
        ArrowLeft: () => this.pan(-step, 0),
        ArrowRight: () => this.pan(step, 0),
        ArrowUp: () => this.pan(0, step),
        ArrowDown: () => this.pan(0, -step),
        '+': () => this.lean(0.85),
        '=': () => this.lean(0.85),
        '-': () => this.lean(1.18),
      };
      if (k[e.key]) {
        k[e.key]();
        this.idle = 0;
        e.preventDefault();
      }
    });
  }
  private ray(x: number, y: number) {
    const v = new THREE.Vector3((x / this.el.clientWidth) * 2 - 1, 1 - (y / this.el.clientHeight) * 2, 0.5)
      .unproject(this.cam)
      .sub(this.cam.position)
      .normalize();
    return bendRay(this.cam.position.clone(), v);
  }
  /** The nearest spot under a screen point, or null. */
  pick(x: number, y: number): Spot | null {
    const { origin, dir } = this.ray(x, y);
    let best: Spot | null = null,
      near = Infinity;
    for (const s of this.spots) {
      const c = (s.moving ? s.moving() : s.at).clone().sub(origin),
        along = c.dot(dir),
        off = Math.sqrt(Math.max(c.lengthSq() - along * along, 0));
      if (along > 0 && off < s.radius && along - s.radius < near) {
        near = along - s.radius;
        best = s;
      }
    }
    return best;
  }
  private click(e: PointerEvent) {
    const r = this.ray(e.clientX, e.clientY);
    if (this.onClick(r.origin, r.dir)) return;
    const s = this.pick(e.clientX, e.clientY);
    if (s) this.focus(s);
  }
  focus(s: Spot) {
    const at = s.moving ? s.moving() : s.at;
    this.following = s.moving ? s : null;
    this.wantTarget.copy(at);
    this.wantFov = s.fov ?? 30;
    this.wantEye.set(at.x * 0.96, at.y + 0.035, s.close);
    this.clamp();
    this.idle = 0;
    this.onFocus(s.name);
  }
  home() {
    this.following = null;
    this.wantEye.copy(HOME.eye);
    this.wantTarget.copy(HOME.target);
    this.wantFov = HOME.fov;
    this.onFocus(null);
  }
  private move(e: PointerEvent) {
    if (!this.enabled) return;
    if (!this.pointers.has(e.pointerId)) {
      this.el.style.cursor = this.pick(e.clientX, e.clientY) ? 'pointer' : 'grab';
      return;
    }
    this.pointers.set(e.pointerId, e);
    this.idle = 0;
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()],
        d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      if (this.pinch) this.lean(this.pinch / d, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
      this.pinch = d;
      if (this.drag) this.drag.moved = 99;
      return;
    }
    if (!this.drag) return;
    const dx = e.clientX - this.drag.x,
      dy = e.clientY - this.drag.y;
    this.drag.moved += Math.abs(dx) + Math.abs(dy);
    this.drag.x = e.clientX;
    this.drag.y = e.clientY;
    if (this.drag.moved < 5) return;
    const k = (2 * Math.tan((this.fov * Math.PI) / 360) * (this.wantEye.z + 0.2)) / this.el.clientHeight;
    this.pan(-dx * k, dy * k);
  }
  private pan(dx: number, dy: number) {
    this.following = null;
    const x = this.wantEye.x,
      y = this.wantEye.y;
    this.wantEye.x += dx;
    this.wantEye.y += dy;
    this.clamp();
    this.wantTarget.x += (this.wantEye.x - x) * 0.92 + (dx - (this.wantEye.x - x)) * 0.35;
    this.wantTarget.y += (this.wantEye.y - y) * 0.92 + (dy - (this.wantEye.y - y)) * 0.35;
    this.clamp();
  }
  /** Wheel or pinch: move towards what is under the cursor. */
  lean(f: number, x = this.el.clientWidth / 2, y = this.el.clientHeight / 2) {
    this.idle = 0;
    const from = this.wantEye.z,
      to = THREE.MathUtils.clamp((from + 0.12) * f - 0.12, LIM.z0, LIM.z1),
      g = 1 - (to + 0.12) / (from + 0.12);
    const { origin, dir } = this.ray(x, y),
      hit = origin.clone().addScaledVector(dir, 0.22 / Math.max(-dir.z, 0.2));
    if (g > 0) {
      this.wantEye.x += (hit.x - this.wantEye.x) * g;
      this.wantEye.y += (hit.y + 0.02 - this.wantEye.y) * g;
      this.wantTarget.lerp(hit, g);
    } else {
      const b = Math.min((to - from) / Math.max(HOME.eye.z - from, 0.05), 1);
      this.following = null;
      this.wantEye.x += (HOME.eye.x - this.wantEye.x) * b;
      this.wantEye.y += (HOME.eye.y - this.wantEye.y) * b;
      this.wantTarget.lerp(HOME.target, b);
    }
    this.wantEye.z = to;
    this.wantFov = THREE.MathUtils.lerp(30, HOME.fov, THREE.MathUtils.smoothstep(to, 0.2, HOME.eye.z));
    this.clamp();
    if (to > HOME.eye.z * 0.9) this.onFocus(null);
  }
  private clamp() {
    const e = this.wantEye,
      t = this.wantTarget;
    e.x = THREE.MathUtils.clamp(e.x, -LIM.x, LIM.x);
    e.y = THREE.MathUtils.clamp(e.y, LIM.y0, LIM.y1);
    e.z = THREE.MathUtils.clamp(e.z, LIM.z0, LIM.z1);
    t.x = THREE.MathUtils.clamp(t.x, -0.56, 0.56);
    t.y = THREE.MathUtils.clamp(t.y, 0.05, 0.52);
    t.z = THREE.MathUtils.clamp(t.z, -0.45, -0.05);
  }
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
  /** Critically smooth approach, plus the slow sway of someone standing still. Returns distance to what is in focus. */
  update(dt: number, t: number, sway = 1) {
    this.idle += dt;
    if (this.following?.moving) {
      const p = this.following.moving();
      this.wantTarget.copy(p);
      this.wantEye.x = p.x * 0.96;
      this.wantEye.y = p.y + 0.02;
      this.clamp();
    }
    const a = 1 - Math.exp(-dt * (this.following ? 2.2 : 4.2));
    this.eye.lerp(this.wantEye, a);
    this.target.lerp(this.wantTarget, a);
    this.fov += (this.wantFov - this.fov) * a;
    this.apply(t, sway * Math.min(this.idle / 6, 1));
  }
  private apply(t: number, sway: number) {
    const s = sway * (0.01 + 0.016 * this.eye.z),
      c = this.cam;
    c.position.set(
      THREE.MathUtils.clamp(this.eye.x + Math.sin(t * 0.21) * s, -LIM.x, LIM.x),
      Math.min(this.eye.y + Math.sin(t * 0.17 + 1) * s * 0.4, LIM.y1),
      this.eye.z + Math.sin(t * 0.13 + 2) * s * 0.4,
    );
    c.fov = this.fov;
    c.lookAt(this.target);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }
  /** Apparent distance to the focus point: water makes things look nearer. */
  get focus_() {
    return Math.max(this.cam.position.z + Math.abs(this.target.z) * 0.72, 0.06);
  }
}
