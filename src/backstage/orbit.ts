import * as THREE from 'three/webgpu';

/** The camera outside the tank: drag to walk round it, scroll to come closer. It takes over from the visitor's eye and hands back from the same place. */
export class Orbit {
  active = false;
  readonly centre = new THREE.Vector3(0, 0.29, -0.25);
  private now = { turn: 0, tilt: 0, far: 1.37 };
  private want = { ...this.now };
  private pointers = new Map<number, PointerEvent>();
  private pinch = 0;
  private home = true;
  private fov = 38;
  private wantFov = 38;
  private arrive: (() => void) | null = null;
  constructor(
    private cam: THREE.PerspectiveCamera,
    el: HTMLElement,
  ) {
    el.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      el.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, e);
      this.pinch = 0;
    });
    const up = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      this.pinch = 0;
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointermove', (e) => {
      if (this.active) el.style.cursor = 'grab';
      const old = this.pointers.get(e.pointerId);
      if (!this.active || !old || this.arrive) return;
      this.pointers.set(e.pointerId, e);
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()],
          d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        if (this.pinch) this.zoom(this.pinch / d);
        this.pinch = d;
        return;
      }
      this.turn(-(e.clientX - old.clientX) * 0.006, (e.clientY - old.clientY) * 0.005);
    });
    el.addEventListener(
      'wheel',
      (e) => {
        if (this.active && !this.arrive) this.zoom(Math.exp(e.deltaY * (e.ctrlKey ? 0.008 : 0.0011)));
      },
      { passive: true },
    );
    addEventListener('keydown', (e) => {
      const k: Record<string, [number, number]> = {
        ArrowLeft: [-0.15, 0],
        ArrowRight: [0.15, 0],
        ArrowUp: [0, 0.1],
        ArrowDown: [0, -0.1],
      };
      if (
        this.active &&
        !this.arrive &&
        k[e.key] &&
        !/INPUT/.test((e.target as HTMLElement)?.tagName ?? '')
      ) {
        this.turn(...k[e.key]);
        e.preventDefault();
      }
    });
  }
  turn(a: number, b: number) {
    this.want.turn += a;
    this.want.tilt = THREE.MathUtils.clamp(this.want.tilt + b, -0.12, 1.35);
  }
  back(far: number) {
    this.want.far = far;
  }
  zoom(f: number) {
    this.want.far = THREE.MathUtils.clamp(this.want.far * f, 0.7, 3);
  }
  /** Start from where the visitor's eye is now, then swing out. */
  leaveSeat(turn = 0.78, tilt = 0.34, far = 2.15) {
    this.from();
    this.active = true;
    this.home = false;
    this.arrive = null;
    this.fov = this.cam.fov;
    this.wantFov = 38;
    this.want = { turn, tilt, far };
  }
  /** Swing back to the front, then hand the camera over. */
  returnTo(eye: THREE.Vector3, target: THREE.Vector3, fov: number, then: () => void) {
    if (!this.active) {
      then();
      return;
    }
    const v = eye.clone().sub(this.centre),
      far = v.length();
    this.now.turn = Math.atan2(Math.sin(this.now.turn), Math.cos(this.now.turn));
    this.want = { turn: Math.atan2(v.x, v.z), tilt: Math.asin(v.y / far), far };
    this.wantFov = fov;
    this.home = true;
    this.goal = target.clone();
    this.arrive = then;
  }
  private goal = this.centre.clone();
  private look = this.centre.clone();
  private from() {
    const v = this.cam.position.clone().sub(this.centre),
      far = v.length();
    this.now = { turn: Math.atan2(v.x, v.z), tilt: Math.asin(v.y / far), far };
    const d = this.cam.getWorldDirection(new THREE.Vector3());
    this.look.copy(this.cam.position).addScaledVector(d, far);
    this.goal.copy(this.centre);
  }
  update(dt: number) {
    const a = 1 - Math.exp(-dt * (this.arrive ? 5 : 3.2)),
      n = this.now,
      w = this.want;
    n.turn += (w.turn - n.turn) * a;
    n.tilt += (w.tilt - n.tilt) * a;
    n.far += (w.far - n.far) * a;
    this.fov += (this.wantFov - this.fov) * a;
    this.look.lerp(this.goal, a);
    const c = this.cam,
      r = Math.cos(n.tilt) * n.far;
    c.position.set(
      this.centre.x + Math.sin(n.turn) * r,
      this.centre.y + Math.sin(n.tilt) * n.far,
      this.centre.z + Math.cos(n.turn) * r,
    );
    c.fov = this.fov;
    c.lookAt(this.look);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    if (
      this.arrive &&
      Math.abs(w.turn - n.turn) + Math.abs(w.tilt - n.tilt) + Math.abs(w.far - n.far) < 0.02
    ) {
      const f = this.arrive;
      this.arrive = null;
      this.active = false;
      f();
    }
  }
  get atSeat() {
    return this.home;
  }
}
