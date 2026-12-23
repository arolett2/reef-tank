import * as THREE from 'three/webgpu';

/** The camera's place on a sphere round the tank: angles in radians, distance in metres. */
interface Place {
  /** Round the tank: 0 is straight in front. */
  turn: number;
  /** Up and down: 0 is level with the centre. */
  tilt: number;
  far: number;
}

/** Angle of view outside the tank, in degrees. */
const OUTSIDE_FOV = 38;
const TILT_RANGE = [-0.12, 1.35] as const;
const DISTANCE_RANGE = [0.7, 3] as const;
/** How turn and tilt change with one press of an arrow key. */
const KEY_STEPS: Record<string, [turn: number, tilt: number]> = {
  ArrowLeft: [-0.15, 0],
  ArrowRight: [0.15, 0],
  ArrowUp: [0, 0.1],
  ArrowDown: [0, -0.1],
};

/**
 * The camera outside the tank: drag to walk round it, scroll to come closer. It takes over from the
 * visitor's eye and hands back from the same place.
 */
export class Orbit {
  active = false;
  readonly centre = new THREE.Vector3(0, 0.29, -0.25);
  private now: Place = { turn: 0, tilt: 0, far: 1.37 };
  private want: Place = { ...this.now };
  private pointers = new Map<number, PointerEvent>();
  /** Distance between two fingers at the last move, in pixels; 0 when not pinching. */
  private pinch = 0;
  private home = true;
  private fov = OUTSIDE_FOV;
  private wantFov = OUTSIDE_FOV;
  /** Set while swinging back to the front: what to do on arrival. */
  private arrive: (() => void) | null = null;
  /** The point the camera looks at, and the one it is turning towards. */
  private look = this.centre.clone();
  private wantLook = this.centre.clone();

  constructor(
    private camera: THREE.PerspectiveCamera,
    element: HTMLElement,
  ) {
    this.listenToPointers(element);
    element.addEventListener(
      'wheel',
      (e) => {
        // a pinch on a trackpad arrives as a wheel event with ctrlKey set, in smaller steps
        if (this.active && !this.arrive) this.zoom(Math.exp(e.deltaY * (e.ctrlKey ? 0.008 : 0.0011)));
      },
      { passive: true },
    );
    addEventListener('keydown', (e) => {
      const step = KEY_STEPS[e.key];
      const inSlider = /INPUT/.test((e.target as HTMLElement)?.tagName ?? '');
      if (this.active && !this.arrive && step && !inSlider) {
        this.turn(...step);
        e.preventDefault();
      }
    });
  }

  private listenToPointers(element: HTMLElement) {
    element.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      element.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, e);
      this.pinch = 0;
    });
    const release = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      this.pinch = 0;
    };
    element.addEventListener('pointerup', release);
    element.addEventListener('pointercancel', release);
    element.addEventListener('pointermove', (e) => {
      if (this.active) element.style.cursor = 'grab';
      const old = this.pointers.get(e.pointerId);
      if (!this.active || !old || this.arrive) return;
      this.pointers.set(e.pointerId, e);
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        const apart = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        if (this.pinch) this.zoom(this.pinch / apart);
        this.pinch = apart;
        return;
      }
      this.turn(-(e.clientX - old.clientX) * 0.006, (e.clientY - old.clientY) * 0.005);
    });
  }

  turn(turnBy: number, tiltBy: number) {
    this.want.turn += turnBy;
    this.want.tilt = THREE.MathUtils.clamp(this.want.tilt + tiltBy, ...TILT_RANGE);
  }
  /** Go to this distance from the centre. */
  back(far: number) {
    this.want.far = far;
  }
  zoom(factor: number) {
    this.want.far = THREE.MathUtils.clamp(this.want.far * factor, ...DISTANCE_RANGE);
  }

  /** Start from where the visitor's eye is now, then swing out. */
  leaveSeat(turn = 0.78, tilt = 0.34, far = 2.15) {
    this.startFromCamera();
    this.active = true;
    this.home = false;
    this.arrive = null;
    this.fov = this.camera.fov;
    this.wantFov = OUTSIDE_FOV;
    this.want = { turn, tilt, far };
  }
  /** Swing back to the front, then hand the camera over. */
  returnTo(eye: THREE.Vector3, target: THREE.Vector3, fov: number, then: () => void) {
    if (!this.active) {
      then();
      return;
    }
    // drop whole turns, so it takes the short way back
    this.now.turn = Math.atan2(Math.sin(this.now.turn), Math.cos(this.now.turn));
    this.want = this.placeOf(eye);
    this.wantFov = fov;
    this.home = true;
    this.wantLook = target.clone();
    this.arrive = then;
  }

  private placeOf(position: THREE.Vector3): Place {
    const offset = position.clone().sub(this.centre);
    const far = offset.length();
    return { turn: Math.atan2(offset.x, offset.z), tilt: Math.asin(offset.y / far), far };
  }
  private startFromCamera() {
    this.now = this.placeOf(this.camera.position);
    const direction = this.camera.getWorldDirection(new THREE.Vector3());
    this.look.copy(this.camera.position).addScaledVector(direction, this.now.far);
    this.wantLook.copy(this.centre);
  }

  update(dt: number) {
    const { now, want, camera, centre } = this;
    const ease = 1 - Math.exp(-dt * (this.arrive ? 5 : 3.2));
    now.turn += (want.turn - now.turn) * ease;
    now.tilt += (want.tilt - now.tilt) * ease;
    now.far += (want.far - now.far) * ease;
    this.fov += (this.wantFov - this.fov) * ease;
    this.look.lerp(this.wantLook, ease);

    const across = Math.cos(now.tilt) * now.far;
    camera.position.set(
      centre.x + Math.sin(now.turn) * across,
      centre.y + Math.sin(now.tilt) * now.far,
      centre.z + Math.cos(now.turn) * across,
    );
    camera.fov = this.fov;
    camera.lookAt(this.look);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    const left =
      Math.abs(want.turn - now.turn) + Math.abs(want.tilt - now.tilt) + Math.abs(want.far - now.far);
    if (this.arrive && left < 0.02) {
      const then = this.arrive;
      this.arrive = null;
      this.active = false;
      then();
    }
  }
  /** True until the camera leaves the visitor's seat, and again from when it starts back. */
  get atSeat() {
    return this.home;
  }
}
