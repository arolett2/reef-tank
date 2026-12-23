// Fish behaviour, docs/m0/FISH.md sections 5 and 6. Pure numbers: no three.js, no DOM, no clock of its own.
// World space of tank.ts, metres and seconds. Yaw 0 faces +x, positive yaw turns to the fish's left. Speeds are in body lengths (TL) per second.
import { TANK } from '../tank';

export type V3 = [number, number, number];
export type Ball = [number, number, number, number];
export type Kind = 'clownfish' | 'tang' | 'chromis';
export interface MindWorld {
  solids: Ball[];
  host: { at: V3; radius: number; /** world height of the tentacle tips */ top: number };
}
export const STEP = 1 / 60;
const RAD = Math.PI / 180,
  TAU = Math.PI * 2;

export interface Species {
  idle: number;
  cruise: number;
  hurry: number;
  burst: number;
  pec: [number, number, number];
  sweep: number;
  alternate: boolean; // beats per second = a + b * speed, up to max
  tail: [number, number];
  coast: number;
  glide: number; // speeds where the tail starts and is in full use; glide time constant; share of travel spent gliding
  bend: number;
  bank: number;
  pitch: number;
  surge: number; // radians; surge = share of the water's movement the fish gives in to
  clear: number;
  wall: number;
  girth: number;
  notice: [number, number];
  appetite: [number, number];
}
export const SPECIES: Record<Kind, Species> = {
  clownfish: {
    idle: 0.15,
    cruise: 0.6,
    hurry: 2.5,
    burst: 8,
    pec: [1.6, 1.6, 5],
    sweep: 35 * RAD,
    alternate: true,
    tail: [0.3, 1.5],
    coast: 0.8,
    glide: 0.08,
    bend: 35 * RAD,
    bank: 8 * RAD,
    pitch: 32 * RAD,
    surge: 0.2,
    clear: 0.015,
    wall: 0.03,
    girth: 0.15,
    notice: [0.4, 1.0],
    appetite: [3, 5],
  },
  tang: {
    idle: 0.1,
    cruise: 0.7,
    hurry: 2.5,
    burst: 8,
    pec: [0.9, 1.0, 3],
    sweep: 40 * RAD,
    alternate: false,
    tail: [1.2, 2.2],
    coast: 1.2,
    glide: 0.4,
    bend: 20 * RAD,
    bank: 12 * RAD,
    pitch: 18 * RAD,
    surge: 0.1,
    clear: 0.03,
    wall: 0.06,
    girth: 0.2,
    notice: [1, 2],
    appetite: [4, 7],
  },
  chromis: {
    idle: 0.2,
    cruise: 1.0,
    hurry: 3.5,
    burst: 10,
    pec: [2.0, 1.5, 5.5],
    sweep: 40 * RAD,
    alternate: false,
    tail: [1.5, 2.5],
    coast: 0.8,
    glide: 0.25,
    bend: 32 * RAD,
    bank: 8 * RAD,
    pitch: 34 * RAD,
    surge: 0.22,
    clear: 0.02,
    wall: 0.05,
    girth: 0.17,
    notice: [0.2, 0.5],
    appetite: [3, 5],
  },
};
/** By urgency 0 calm, 1 hurry, 2 escape. Turn rates are FISH.md section 5; accelerations are ours, the document gives none. */
export const LIMITS = {
  turn: [90 * RAD, 300 * RAD, 1500 * RAD],
  pitchRate: [70 * RAD, 200 * RAD, 700 * RAD],
  accel: [4, 14, 90],
} as const;

/** What the drawing side reads, blended between two steps. */
export const CH = [
  'x',
  'y',
  'z',
  'yaw',
  'pitch',
  'roll',
  'tailPhase',
  'tailGain',
  'pecL',
  'pecR',
  'bendFront',
  'bendRear',
  'bendPitch',
  'spread',
  'sweepL',
  'sweepR',
  'flareL',
  'flareR',
  'ripple',
  'mouth',
  'eyeYaw',
  'shiver',
  'shiverPhase',
  'night',
  'alarm',
] as const;
export type Pose = Record<(typeof CH)[number], number>;

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const wrap = (a: number) => a - TAU * Math.round(a / TAU);
const yawOf = (d: V3) => Math.atan2(-d[2], d[0]);
export const forward = (yaw: number, pitch: number): V3 => {
  const c = Math.cos(pitch);
  return [c * Math.cos(yaw), Math.sin(pitch), -c * Math.sin(yaw)];
};
const random = (seed: number) => {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** The water of src/life-flow.ts on the CPU. Keep the two in step. */
export function water(p: V3, t: number): V3 {
  const x = p[0] * 38,
    y = p[1] * 31,
    z = p[2] * 43,
    S = Math.sin;
  const swell = S(t * 2.1 + p[0] * 5) * 0.055 + S(t * 1.27 + p[2] * 4 + 1.3) * 0.035;
  const a = S(x + t * 1.9 + S(z + t * 0.8) * 1.4),
    b = S(z - t * 1.5 + S(y + t * 1.1) * 1.3),
    c = S(y + x * 0.6 - t * 2.3);
  return [0.03 + swell + a * 0.022, c * 0.014, swell * 0.35 + b * 0.024];
}

/** Distance to the nearest of many balls, from a coarse grid of short lists. */
class Field {
  private cells: Int32Array[] = [];
  private static C = 0.05;
  private static R = 0.13;
  private nx = 26;
  private ny = 14;
  private nz = 12;
  constructor(readonly balls: Ball[]) {
    const { C, R } = Field,
      half = C * 0.8661;
    for (let k = 0; k < this.nz; k++)
      for (let j = 0; j < this.ny; j++)
        for (let i = 0; i < this.nx; i++) {
          const c: V3 = [-0.65 + (i + 0.5) * C, (j + 0.5) * C - 0.05, -0.55 + (k + 0.5) * C],
            list: number[] = [];
          balls.forEach((b, n) => {
            if (Math.hypot(b[0] - c[0], b[1] - c[1], b[2] - c[2]) - b[3] < R + half) list.push(n);
          });
          this.cells.push(Int32Array.from(list));
        }
  }
  /** Clear distance (at most 0.13) and the direction away from the surface. */
  at(p: V3): { d: number; n: V3 } {
    const { C, R } = Field,
      i = clamp(Math.floor((p[0] + 0.65) / C), 0, this.nx - 1),
      j = clamp(Math.floor((p[1] + 0.05) / C), 0, this.ny - 1),
      k = clamp(Math.floor((p[2] + 0.55) / C), 0, this.nz - 1);
    let best = R,
      n: V3 = [0, 1, 0];
    for (const m of this.cells[(k * this.ny + j) * this.nx + i]) {
      const b = this.balls[m],
        x = p[0] - b[0],
        y = p[1] - b[1],
        z = p[2] - b[2],
        q = Math.hypot(x, y, z),
        d = q - b[3];
      if (d < best) {
        best = d;
        n = q > 1e-6 ? [x / q, y / q, z / q] : [0, 1, 0];
      }
    }
    return { d: best, n };
  }
  /** True if a body of this radius can swim straight from a to b. */
  open(a: V3, b: V3, r: number) {
    const v = sub(b, a),
      L = len(v);
    let s = 0;
    for (let i = 0; i < 80 && s < L; i++) {
      const d = this.at(add(a, v, s / L)).d - r;
      if (d < 0 && s > r) return false;
      s += Math.max(d, 0.004);
    } // a tight start is forgiven
    return true;
  }
}

const WALLS: { n: V3; at: number }[] = [
  { n: [1, 0, 0], at: -TANK.width / 2 },
  { n: [-1, 0, 0], at: -TANK.width / 2 },
  { n: [0, 1, 0], at: TANK.sand },
  { n: [0, -1, 0], at: -TANK.water },
  { n: [0, 0, 1], at: -TANK.depth },
  { n: [0, 0, -1], at: 0 },
];

export interface Flake {
  p: V3;
  v: V3;
  spin: number;
  size: number;
  age: number;
  claimed: number;
  until: number;
  alive: boolean;
  settled: number;
}
interface Intent {
  at: V3;
  speed: number;
  urgency: number;
  face: number | null;
  facePitch: number;
  roll: number;
  hold: boolean;
  through: boolean;
  lunge: number;
}

export class Fish {
  p: V3 = [0, 0.3, -0.25];
  yaw = 0;
  pitch = 0;
  roll = 0;
  /** Forward speed in TL/s, and slow whole-body correction in m/s. */
  u = 0;
  drift: V3 = [0, 0, 0];
  private pushed: V3 = [0, 0, 0];
  private accel = 0;
  yawRate = 0;
  private turning = 0;
  pitchRate = 0;
  c = Object.fromEntries(CH.map((k) => [k, 0])) as Pose;
  was = { ...this.c };
  state = 'start';
  left = 0;
  intent: Intent = {
    at: [0, 0.3, -0.25],
    speed: 0,
    urgency: 0,
    face: null,
    facePitch: 0,
    roll: 0,
    hold: false,
    through: false,
    lunge: 0,
  };
  hovering = true;
  private wishYaw = 0;
  private wishPitch = 0;
  private wishSpeed = 0;
  private wishDrift: V3 = [0, 0, 0];
  private via: V3 | null = null;
  private viaUntil = 0;
  private glide = 0;
  private stroke = 1;
  private stuck = 0;
  private pecHz = 2;
  private wave = { gain: 0, hz: 1 };
  urgency = 0;
  rnd: () => number;
  readonly ph: number[];
  readonly pace: number;
  readonly bold: number;
  readonly tint: number;
  // scratch for behaviours
  slot: V3 = [0, 0, 0];
  spot: V3 = [0, 0, 0];
  normal: V3 = [0, 1, 0];
  count = 0;
  phase = 0;
  fright = -1;
  from: V3 = [0, 0, 0];
  calmAt = 0;
  hunger = 0;
  seen = -1;
  food = -1;
  chew = 0;
  bites = 0;
  nook: V3 = [0, 0, 0];
  door: V3 = [0, 0, 0];
  bedAt = -1;
  asleep = false;
  side = 1;
  shiverWant = 0;
  wiggle = 0;
  cover = 0;
  private mark: V3 = [0, 9, 0];
  private markAt = 0;
  private backing = -1;
  readonly S: Species;
  constructor(
    readonly id: number,
    readonly kind: Kind,
    readonly TL: number,
    seed: number,
  ) {
    this.S = SPECIES[kind];
    this.rnd = random(seed * 7919 + id * 104729 + 17);
    for (let i = 0; i < 4; i++) this.rnd();
    this.ph = Array.from({ length: 10 }, () => this.rnd() * TAU);
    this.pace = 0.9 + 0.2 * this.rnd();
    this.bold = this.rnd();
    this.tint = this.rnd() * 2 - 1;
    this.c.pecL = this.rnd();
    this.c.pecR = this.c.pecL + 0.5;
    this.c.tailPhase = this.rnd();
    this.c.ripple = this.rnd() * 9;
  }
  range(a: number, b: number) {
    return a + (b - a) * this.rnd();
  }
  /** Slow wandering value in -1..1, own to this fish; period in seconds. */
  wob(k: number, t: number, period: number) {
    const w = TAU / period;
    return (
      (Math.sin(t * w + this.ph[k % 10]) +
        0.6 * Math.sin(t * w * 1.71 + this.ph[(k + 3) % 10]) +
        0.35 * Math.sin(t * w * 2.93 + this.ph[(k + 7) % 10])) /
      1.6
    );
  }
  /** On the way to bed the tang may tilt as far as it needs to. */
  private bedward() {
    return this.intent.at === this.nook || this.intent.at === this.door;
  }
  get dir() {
    return forward(this.yaw, this.pitch);
  }
  go(at: V3, speed: number, o: Partial<Intent> = {}) {
    this.intent = {
      at,
      speed: speed * this.pace,
      urgency: 0,
      face: null,
      facePitch: 0,
      roll: 0,
      hold: false,
      through: false,
      lunge: 0,
      ...o,
    };
  }

  /** Where to point and how fast to go, 20 times a second. */
  steer(m: Mind) {
    const { S, TL, intent: I } = this,
      t = m.time,
      F = m.fieldFor(this);
    let to = I.at,
      d = sub(to, this.p),
      far = len(d);
    this.hovering = I.hold || (!I.through && far < (this.hovering ? 0.9 : 0.4) * TL);
    this.urgency = I.urgency;
    const away: V3 = [0, 0, 0];
    for (const o of m.fish)
      if (o !== this) {
        // keep clear of others; the small give way sooner
        const v = sub(this.p, o.p),
          q = len(v),
          want = m.spacing(this, o);
        if (q < want) {
          const k = ((want - q) / want) * clamp(o.TL / TL, 0.5, 1.6);
          for (let a = 0; a < 3; a++) away[a] += (v[a] / Math.max(q, 1e-4)) * k;
        }
      }
    if (this.hovering) {
      this.markAt = t;
      this.via = null;
      const f = this.dir,
        ahead = dot(d, f),
        side = add(d, f, -ahead),
        cap = Math.min(0.3 * TL, 0.022);
      this.wishSpeed = I.lunge || clamp((ahead / TL) * 1.1, -0.18, 0.3);
      const s = len(side),
        k = Math.min(1.1, cap / Math.max(s, 1e-5));
      const lost = smooth(0.25, 1.1, s / TL) * (I.hold ? 0 : 1); // far off to one side: turn and swim there instead of sliding
      this.wishDrift = add(
        [side[0] * k * (1 - lost * 0.7), side[1] * k, side[2] * k * (1 - lost * 0.7)],
        away,
        0.03,
      );
      const face = I.face ?? this.yaw + this.wob(0, t, 9) * 0.25;
      this.wishYaw =
        lost > 0.02 ? this.yaw + mix(wrap(face - this.yaw), wrap(yawOf(d) - this.yaw), lost) : face;
      if (lost > 0.3) this.wishSpeed = Math.max(this.wishSpeed, 0.35 * lost);
      this.wishPitch = I.facePitch + this.wob(1, t, 3.7) * 2 * RAD;
      return;
    }
    // Snout in a crevice and no way on: back out on the side fins and turn to open water, as fish do.
    if (
      dist(this.p, this.mark) > 0.3 * TL ||
      I.urgency > 1 ||
      I.at === this.nook /* easing into bed is slow on purpose */
    ) {
      this.mark = [...this.p];
      this.markAt = t;
    }
    if (t - this.markAt > 2.5 && this.kind !== 'clownfish') {
      this.backing = t + this.range(1.2, 2.0);
      this.markAt = t;
      this.via = null;
    }
    if (t < this.backing) {
      const h = F.at(this.p),
        out = unit(add(h.n, this.dir, -0.8));
      this.wishSpeed = -0.35;
      this.wishDrift = add(add([0, 0, 0], out, 0.035), away, 0.02);
      this.wishYaw = yawOf(add(h.n, this.dir, -0.3));
      this.wishPitch = 0;
      return;
    }
    if (far > 1.5 * TL && !(this.S === SPECIES.clownfish && far < 0.1)) {
      // way blocked: go round by a point that sees both ends
      const r = S.girth * TL + S.clear * 0.6;
      if (this.via && (t > this.viaUntil || dist(this.p, this.via) < 0.7 * TL)) this.via = null;
      if (!this.via && to !== this.nook && !F.open(this.p, to, r)) {
        let best = Infinity;
        for (let i = 0; i < 20; i++) {
          const q = m.somewhere(this, S.girth * TL + S.clear),
            L = dist(this.p, q) + dist(q, to);
          if (L < best && F.open(this.p, q, r) && F.open(q, to, r * 0.7)) {
            best = L;
            this.via = q;
          }
        }
        this.viaUntil = t + 4;
        if (!this.via) {
          this.via = m.somewhere(this, S.girth * TL + S.clear);
          this.viaUntil = t + 1.2;
        }
      }
      if (this.via) {
        to = this.via;
        d = sub(to, this.p);
        far = len(d);
      }
    } else this.via = null;
    let v = unit(d);
    const keen = this.state === 'feed' ? 0.25 : 1,
      f = this.dir,
      reach = clamp(this.u * 0.5, 0.45, 2) * TL;
    let room = 1;
    for (const s of [0, 0.6, 1]) {
      const q = add(this.p, f, s * reach + 0.3 * TL * (s ? 1 : 0)),
        h = F.at(q),
        soft = S.clear * 2 + S.girth * TL,
        c = h.d - S.girth * TL * 0.6;
      if (c < soft) {
        const w = clamp(1 - c / soft, 0, 1),
          into = Math.min(dot(v, h.n), 0);
        v = add(v, h.n, -into * w * 1.2 + w * w * 0.9 * keen);
        if (s) room = Math.min(room, clamp(c / soft + 0.25, 0.2, 1));
      }
      for (const W of WALLS) {
        const c2 = dot(q, W.n) - W.at - S.wall * keen,
          soft2 = 0.08 * (W.n[1] ? 0.5 : 1);
        if (c2 < soft2) {
          const w = clamp(1 - c2 / soft2, 0, 1.4),
            into = Math.min(dot(v, W.n), 0);
          v = add(v, W.n, (-into * w + w * w * 0.7) * keen);
        }
      }
    }
    v = unit(add(v, away, 0.9));
    v[1] += this.wob(2, t, 4.3) * 0.05;
    const w = this.wob(3, t, 5.1) * (this.kind === 'tang' ? 0.17 : 0.1);
    this.wishYaw = Math.hypot(v[0], v[2]) > 0.12 ? yawOf(v) + w : this.yaw;
    const up = unit(v)[1],
      lim =
        S.pitch *
        (this.kind === 'tang' && this.bedward() ? 1.6 : 1) *
        (1 +
          (this.kind === 'tang' && !this.bedward() ? 0.5 : 0.8) * smooth(0.65, 0.95, Math.abs(d[1]) / far)); // steep only when the goal is right above or below
    this.wishPitch = clamp(Math.asin(clamp(up, -1, 1)), -lim, lim) * (I.urgency ? 1.25 : 0.85);
    const off = Math.abs(wrap(this.wishYaw - this.yaw)),
      arrive = I.through ? 9 : 0.25 + (far / TL) * (I.urgency ? 2.6 : 1.3);
    this.wishSpeed =
      Math.min(I.speed * (1 + 0.18 * this.wob(4, t, 6)), arrive) *
      mix(1, 0.3, smooth(0.5, 2.0, off)) *
      (I.urgency > 1 ? Math.max(room, 0.5) : room);
    const rise = d[1] - f[1] * far;
    this.wishDrift = add([0, clamp(rise * 0.6, -0.25 * TL, 0.25 * TL), 0], away, 0.015);
  }

  /** One 1/60 s step of the body: bend first, then turn; stroke, glide or brake; give way to the water. */
  move(m: Mind) {
    const { S, TL, c } = this,
      t = m.time,
      dt = STEP,
      U = Math.max(this.u, 0),
      g = this.urgency,
      lerp3 = (a: readonly number[]) => (g <= 1 ? mix(a[0], a[1], Math.max(g, 0)) : mix(a[1], a[2], g - 1));
    // turn
    const err = wrap(this.wishYaw - this.yaw),
      quick = g > 1 ? 0.02 : g > 0.5 ? 0.05 : 0.09,
      cap = lerp3(LIMITS.turn) * (g < 0.5 ? mix(0.62, 0.95, smooth(0.1, 0.8, U)) : 0.97);
    const want = clamp(err * (g > 1 ? 16 : g > 0.5 ? 6.5 : 3.0), -cap, cap);
    this.turning += ((want - this.turning) * dt) / quick;
    this.yawRate += ((this.turning - this.yawRate) * dt) / quick;
    this.yaw += this.yawRate * dt;
    const bend = S.bend * Math.tanh(this.turning / (150 * RAD));
    c.bendFront += (bend - c.bendFront) * Math.min(dt / 0.05, 1);
    c.bendRear += ((c.bendFront - c.bendRear) * dt) / (g > 1 ? 0.05 : 0.12);
    const pcap = lerp3(LIMITS.pitchRate) * 0.97,
      pw = clamp((this.wishPitch - this.pitch) * (g > 0.5 ? 6 : 2.6), -pcap, pcap);
    this.pitchRate += ((pw - this.pitchRate) * dt) / (quick * 1.3);
    this.pitch += this.pitchRate * dt;
    c.bendPitch += ((clamp(this.pitchRate * 0.12, -0.12, 0.12) - c.bendPitch) * dt) / 0.1;
    const bank =
      -S.bank * clamp(this.yawRate / (110 * RAD), -1.6, 1.6) * smooth(0.1, 0.7, U) +
      this.intent.roll * (this.hovering ? 1 : 0) +
      this.wob(5, t, 4.1) * 1.2 * RAD;
    this.roll += ((bank - this.roll) * dt) / 0.22;
    c.eyeYaw +=
      ((clamp(err * 0.4, -6 * RAD, 6 * RAD) + this.wob(6, t, 1.9) * 2 * RAD - c.eyeYaw) * dt) / 0.05;
    // go
    const aMax = lerp3(LIMITS.accel) * 0.95;
    let wish = this.wishSpeed + (this.hovering ? 0.16 * Math.min(Math.abs(this.yawRate) / (60 * RAD), 1) : 0),
      braking = 0,
      a: number;
    const travelling = !this.hovering && wish > 0.3 && g < 1.5;
    if (travelling) {
      if (this.glide > 0) this.glide -= dt;
      else if ((this.stroke -= dt) <= 0) {
        this.glide = this.rnd() < S.glide * 1.7 + 0.1 ? this.range(0.3, 1.2) * (0.4 + S.glide * 1.6) : 0;
        this.stroke = this.range(0.7, 2.0) * (1.25 - S.glide);
        this.hardness = this.range(0.92, 1.42);
      }
    } else this.glide = 0;
    const gliding = this.glide > 0 && U > wish * 0.45;
    if (this.u > wish * 1.35 + 0.12) {
      a = (wish - this.u) / 0.28;
      braking = clamp((this.u - wish) / 0.8, 0, 1);
    } else if (gliding) a = -this.u / S.coast;
    else a = ((travelling ? wish * this.hardness : wish) - this.u) / (g > 1 ? 0.05 : g > 0.5 ? 0.14 : 0.32);
    this.accel += (clamp(a, -aMax, aMax) - this.accel) * Math.min(dt / (g > 1 ? 0.02 : 0.06), 1);
    this.u += this.accel * dt;
    // water moves the fish first; it answers about a third of a second later
    const flow = water(this.p, t + m.waterLead),
      k = S.surge * (this.asleep ? 0.4 : 1) * (1 - this.cover * 0.5);
    for (let i = 0; i < 3; i++) {
      this.drift[i] += ((this.wishDrift[i] - this.drift[i]) * dt) / 0.35;
      this.pushed[i] += (((flow[i] - (i ? 0 : 0.03)) * k - this.pushed[i]) * dt) / 0.15;
    }
    const f = this.dir,
      old = this.p;
    this.p = [0, 1, 2].map((i) => old[i] + (f[i] * this.u * TL + this.drift[i] + this.pushed[i]) * dt) as V3;
    this.p[1] += Math.cos((t * TAU) / 3.3 + this.ph[8]) * 0.0012 * dt;
    m.keepOut(this);
    this.stuck = !this.hovering && dist(old, this.p) < 0.04 * TL * dt * 10 ? this.stuck + dt : 0;
    if (this.stuck > 1.5) {
      this.stuck = 0;
      this.via = null;
      this.left = 0;
    }
    // fins
    const calm = this.hovering || U < 0.35,
      D = 1 + (this.asleep && this.kind === 'chromis' ? 1 : 0),
      hz =
        this.asleep && this.kind === 'tang'
          ? 0.33
          : Math.min(S.pec[0] + S.pec[1] * U, S.pec[2]) * this.pace * D;
    this.pecHz += ((hz - this.pecHz) * dt) / 0.15;
    const inside = clamp(this.turning / (120 * RAD), -1, 1),
      alt = S.alternate ? 0.5 * smooth(1.1, 0.7, U) : 0;
    c.pecL += this.pecHz * dt * (1 - 0.25 * Math.max(inside, 0));
    const gap = wrap((c.pecL + alt + 0.06 * Math.sin(this.ph[9]) - c.pecR) * TAU) / TAU;
    c.pecR += this.pecHz * dt + (gap * dt) / 0.5;
    const rowing = gliding
        ? 0.04
        : braking > 0.2
          ? 0.25
          : calm
            ? 0.5 + 0.12 * this.wob(7, t, 2.7)
            : U > S.tail[1]
              ? 0.12
              : 1,
      rate = dt / 0.12;
    c.sweepL += (S.sweep * rowing * (1 - 0.7 * Math.max(inside, 0)) - c.sweepL) * rate;
    c.sweepR += (S.sweep * rowing * (1 - 0.7 * Math.max(-inside, 0)) - c.sweepR) * rate;
    const base = gliding || (U > S.tail[1] && braking < 0.2) ? -0.5 : calm ? 0.12 : 0.05;
    c.flareL +=
      (mix(base, 0.62, clamp(braking + Math.max(inside, 0) * (calm ? 0.3 : 0.9), 0, 1)) - c.flareL) * rate;
    c.flareR +=
      (mix(base, 0.62, clamp(braking + Math.max(-inside, 0) * (calm ? 0.3 : 0.9), 0, 1)) - c.flareR) * rate;
    let gain =
        gliding || braking > 0.3
          ? 0
          : Math.max(smooth(S.tail[0], S.tail[1], U), smooth(1.5, 6, this.accel) * 0.9),
      beat = Math.max(1, 1.6 * U + Math.max(this.accel, 0) * 0.12);
    if (this.kind === 'clownfish') {
      const w = this.asleep ? 0.06 : 0.27 + 0.1 * this.wob(8, t, 5.3);
      gain = gliding ? 0.12 : Math.max(gain * 1.15, w * (1 + 0.6 * smooth(0.1, 0.6, U)));
      beat = Math.max(1.5 + 0.9 * U, beat);
      if (this.wiggle > 0) {
        gain = 0.55 * this.wiggle;
        beat = 3.5 * this.pace;
      }
    } else gain = Math.max(gain, 0.05 + 0.05 * Math.abs(inside));
    this.wave.gain += ((gain - this.wave.gain) * dt) / (gain > this.wave.gain ? 0.09 : 0.2);
    this.wave.hz += ((Math.min(beat, 14) * mix(1, this.pace, 0.5) - this.wave.hz) * dt) / 0.12;
    c.tailGain = this.wave.gain;
    c.tailPhase += this.wave.hz * dt;
    const up =
      braking > 0.2 || this.wiggle > 0
        ? 1
        : gliding
          ? 0.2
          : this.asleep
            ? 0.25
            : calm
              ? 0.88 + 0.12 * this.wob(9, t, 6)
              : mix(0.75, 0.35, smooth(0.3, 1.5, U)) + 0.4 * Math.abs(inside);
    c.spread += ((clamp(up, 0, 1) - c.spread) * dt) / 0.25;
    c.ripple += dt * (1 + 0.5 * this.pace);
    c.shiver += ((this.shiverWant - c.shiver) * dt) / 0.12;
    c.shiverPhase += 7 * dt * this.pace;
    c.mouth =
      this.chew > 0
        ? this.chew > 0.09
          ? smooth(0.15, 0.09, this.chew)
          : smooth(0, 0.09, this.chew)
        : 0.1 + 0.1 * Math.sin(t * TAU * 0.9 * this.pace + this.ph[4]);
    this.chew -= dt;
    c.night += (((this.asleep ? 1 : 0) - c.night) * dt) / 20;
    c.alarm += (((t < this.calmAt ? 1 : 0) - c.alarm) * dt) / (t < this.calmAt ? 0.15 : 3);
    c.x = this.p[0];
    c.y = this.p[1];
    c.z = this.p[2];
    c.yaw = this.yaw;
    c.pitch = this.pitch;
    c.roll = this.roll;
  }
  private hardness = 1.15;
}

export class Mind {
  time = 0;
  /** added to the clock when asking the water, so fish and coral feel the same surge */ waterLead = 0;
  private rest = 0;
  private tick = 0;
  readonly fish: Fish[] = [];
  readonly flakes: Flake[] = [];
  private rock: Field;
  private rockAndHost: Field;
  private rnd: () => number;
  night = 0;
  private dusk = -1;
  private dropping: { x: number; z: number; n: number; next: number }[] = [];
  private fedAt = -1e9;
  school = {
    c: [0, 0.35, -0.24] as V3,
    goal: [0, 0.35, -0.24] as V3,
    next: 20,
    home: [0, 0.35, -0.24] as V3,
    moving: false,
    alarm: 0,
  };
  constructor(
    readonly world: MindWorld,
    readonly seed = 1,
    start = 0,
  ) {
    this.time = start;
    this.rnd = random(seed * 6151 + 3);
    const h = world.host,
      r = this.rnd;
    this.rock = new Field(world.solids);
    this.rockAndHost = new Field([
      ...world.solids,
      [h.at[0], h.top - h.radius * 0.5, h.at[2], h.radius + 0.025],
    ]);
    const stock: [Kind, number][] = [
      ['clownfish', 0.08],
      ['clownfish', 0.06],
      ['tang', 0.14],
      ...Array.from({ length: 7 }, () => ['chromis', 0.055 + 0.015 * r()] as [Kind, number]),
    ];
    stock.forEach(([k, tl], i) => this.fish.push(new Fish(i, k, tl, seed)));
    // the school's home: open midwater, away from the clownfish
    let best = -1e9;
    for (let i = 0; i < 400; i++) {
      const q: V3 = [mix(-0.38, 0.38, r()), mix(0.33, 0.41, r()), mix(-0.33, -0.17, r())],
        s =
          Math.min(this.rockAndHost.at(q).d, 0.13) * 6 +
          Math.min(Math.abs(q[0] - h.at[0]), 0.4) * 1.2 -
          Math.abs(q[0]) * 0.5;
      if (s > best) {
        best = s;
        this.school.home = q;
      }
    }
    this.school.c = [...this.school.home];
    this.school.goal = [...this.school.home];
    for (const f of this.fish) {
      f.yaw = f.rnd() * TAU;
      if (f.kind === 'chromis') {
        this.newSlot(f);
        f.p = add(this.school.c, f.slot);
        f.yaw = Math.PI + f.range(-0.6, 0.6);
      } else if (f.kind === 'tang') f.p = this.somewhere(f, 0.05);
      else
        f.p = [
          h.at[0] + f.range(-0.5, 0.5) * h.radius,
          h.top + 0.03 + 0.03 * f.id,
          h.at[2] + 0.02 - 0.05 * f.id,
        ];
      f.nook = this.findNook(f);
      this.keepOut(f);
      f.intent.at = [...f.p];
      Object.assign(f.c, { x: f.p[0], y: f.p[1], z: f.p[2], yaw: f.yaw });
      f.was = { ...f.c };
    }
  }
  fieldFor(f: Fish) {
    return f.kind === 'clownfish' ? this.rock : this.rockAndHost;
  }
  spacing(a: Fish, b: Fish) {
    if (a.kind === 'chromis' && b.kind === 'chromis')
      return a.TL * (a.state === 'feed' ? 0.7 : this.school.alarm > 0.3 ? 0.85 : 1.25);
    if (a.kind === 'clownfish' && b.kind === 'clownfish') return a.shiverWant || b.shiverWant ? 0.03 : 0.045;
    if (a.kind === 'clownfish' && a.state !== 'feed') return 0.05;
    return (a.TL + b.TL) * (a.kind === 'chromis' && b.kind === 'tang' && a.state !== 'feed' ? 0.95 : 0.6);
  }

  /** A random open place in this fish's part of the tank, with this much room. */
  somewhere(f: Fish, room: number): V3 {
    const F = this.fieldFor(f),
      m = 0.03 + f.TL * 0.45;
    let q: V3 = [0, 0.4, -0.25];
    for (let i = 0; i < 24; i++) {
      q = [
        f.range(-0.6 + m, 0.6 - m),
        f.range(TANK.sand + 0.05 + f.TL * 0.2, 0.44),
        f.range(-0.5 + m * 0.8, -m * 0.8),
      ];
      if (F.at(q).d > room) return q;
    }
    return [q[0], 0.42, -0.2];
  }
  private free(f: Fish, q: V3, room = f.S.girth * f.TL + 0.004): V3 {
    const F = this.fieldFor(f);
    for (let i = 0; i < 4; i++) {
      const h = F.at(q);
      if (h.d < room) q = add(q, h.n, room - h.d);
    }
    const m = f.S.wall * 0.6 + f.TL * 0.3;
    return [
      clamp(q[0], -0.6 + m, 0.6 - m),
      clamp(q[1], TANK.sand + 0.02 + f.TL * 0.2, TANK.water - 0.03 - f.TL * 0.2),
      clamp(q[2], -0.5 + m, -m),
    ];
  }
  /** A sheltered place to sleep: close to rock, low, not shared. */
  private findNook(f: Fish): V3 {
    if (f.kind === 'clownfish') return this.world.host.at;
    const F = this.rockAndHost,
      h0 = this.world.host.at,
      gap = f.kind === 'tang' ? 0.045 : 0.02;
    let best = -1e9,
      at: V3 = [f.range(-0.4, 0.4), 0.12, -0.42];
    for (let i = 0; i < 900; i++) {
      const q = this.somewhere(f, gap * 0.8),
        h = this.rock.at(q);
      if (dist(q, h0) < this.world.host.radius + 0.06 + f.TL * 0.5) continue;
      let s = -Math.abs(h.d - gap) * 30 - q[1] * 1.5 + f.rnd() * 0.15; // enclosed is better than exposed
      for (const v of [
        [0.05, 0, 0],
        [-0.05, 0, 0],
        [0, 0, 0.05],
        [0, 0, -0.05],
      ] as V3[])
        if (F.at(add(q, v)).d < 0.03) s += 0.25;
      for (const o of this.fish) if (o.id < f.id && o.kind !== 'clownfish' && dist(o.nook, q) < 0.09) s -= 3;
      if (s <= best) continue;
      const r = f.S.girth * f.TL * 0.9;
      let door: V3 | null = null; // and there must be a way in from open water
      for (let k = 0; k < 10 && !door; k++) {
        const e = this.somewhere(f, 0.06);
        if (e[1] > 0.27 && F.open(e, q, r)) door = e;
      }
      if (door) {
        best = s;
        at = q;
        f.door = door;
      }
    }
    return at;
  }
  /** Hard limits for snout, middle and tail; continuous, so it never shows as a jump. */
  keepOut(f: Fish) {
    const F = this.rock,
      d = f.dir,
      probes: [number, number][] = [
        [0.46, 0.035],
        [-0.42, 0.07],
        [0, f.S.girth],
      ];
    for (let pass = 0; pass < 2; pass++)
      for (const [s, r] of probes) {
        const q = add(f.p, d, s * f.TL),
          h = F.at(q);
        if (h.d < r * f.TL) f.p = add(f.p, h.n, r * f.TL - h.d);
        for (const W of WALLS) {
          const c =
            dot(add(f.p, d, s * f.TL), W.n) -
            W.at -
            (s ? 0.05 * f.TL + 0.003 : (W.n[1] ? 0.24 : 0.12) * f.TL);
          if (c < 0) f.p = add(f.p, W.n, -c);
        }
      }
  }

  // ------------------------------------------------------------ outside events
  feed(x: number, z: number) {
    this.dropping.push({ x: clamp(x, -0.5, 0.5), z: clamp(z, -0.42, -0.08), n: 40, next: this.time + 0.4 });
    if (this.dropping.length > 3) this.dropping.shift();
    this.fedAt = this.time;
    for (const f of this.fish) {
      if (f.seen < 0 && !f.asleep) f.seen = this.time + 0.7 + f.range(...f.S.notice);
      f.hunger = Math.round(f.range(...f.S.appetite));
    }
  }
  setNight(k: number) {
    this.night = k;
  }
  startle(at: V3) {
    for (const f of this.fish) {
      const d = dist(f.p, at);
      if (d < 0.32 + 0.25 * (1 - f.bold) && this.time > f.calmAt - 2) {
        f.fright = this.time + f.range(0.05, 0.15) + d * 0.25;
        f.from = [...at];
      }
    }
  }
  /** True while anybody is still busy with food. */
  get feeding() {
    return this.dropping.length > 0 || this.fish.some((f) => f.state === 'feed');
  }

  // ------------------------------------------------------------ clock
  advance(dt: number) {
    this.rest += Math.min(Math.max(dt, 0), 0.25);
    while (this.rest >= STEP - 1e-9) {
      this.rest -= STEP;
      this.step();
    }
  }
  pose(i: number, out: Pose): Pose {
    const f = this.fish[i],
      k = clamp(this.rest / STEP, 0, 1);
    for (const c of CH) out[c] = f.was[c] + (f.c[c] - f.was[c]) * k;
    return out;
  }
  step() {
    this.time += STEP;
    this.tick++;
    this.moveSchool();
    this.moveFood();
    for (const f of this.fish) {
      Object.assign(f.was, f.c);
      if ((this.tick + f.id) % 3 === 0) {
        this.think(f);
        f.steer(this);
      }
    }
    for (const f of this.fish) f.move(this);
  }
  private moveFood() {
    for (const d of this.dropping)
      while (d.n > 0 && this.time >= d.next) {
        const r = this.rnd,
          a = r() * TAU,
          q = 0.075 * Math.sqrt(r());
        d.n--;
        d.next += 0.03 + 0.17 * r();
        const fl: Flake = {
          p: [
            clamp(d.x + Math.cos(a) * q, -0.53, 0.53),
            TANK.water - 0.003,
            clamp(d.z + Math.sin(a) * q * 0.8, -0.45, -0.05),
          ],
          v: [0, 0, 0],
          spin: r() * 99,
          size: 0.6 + 0.8 * r() ** 2,
          age: 0,
          claimed: -1,
          until: 0,
          alive: true,
          settled: 0,
        };
        const i = this.flakes.findIndex((o) => !o.alive);
        if (i >= 0) this.flakes[i] = fl;
        else if (this.flakes.length < 128) this.flakes.push(fl);
      }
    this.dropping = this.dropping.filter((d) => d.n > 0);
    for (const l of this.flakes)
      if (l.alive) {
        l.age += STEP;
        const w = water(l.p, this.time + this.waterLead),
          float = 0.6 + (l.spin % 1) * 3.5,
          sink = l.age < float ? 0 : (0.013 + 0.012 * ((l.spin * 7) % 1)) * smooth(float, float + 1, l.age);
        if (l.settled > 0) {
          if ((l.settled += STEP) > 14) l.alive = false;
          continue;
        }
        const T = this.time * 3.1 + l.spin,
          goal: V3 = [
            w[0] * 0.45 + Math.sin(T) * 0.01,
            (l.age < float ? 0 : w[1] * 0.4) - sink * (1 + 0.5 * Math.sin(T * 2)),
            w[2] * 0.45 + Math.cos(T * 0.83) * 0.01,
          ];
        for (let i = 0; i < 3; i++) {
          l.v[i] += ((goal[i] - l.v[i]) * STEP) / 0.2;
          l.p[i] += l.v[i] * STEP;
        }
        l.p[0] = clamp(l.p[0], -0.56, 0.56);
        l.p[2] = clamp(l.p[2], -0.47, -0.03);
        const h = this.rock.at(l.p);
        if (l.p[1] < TANK.sand + 0.002 || h.d < 0.002) l.settled = STEP;
      }
  }
  private moveSchool() {
    const s = this.school,
      a = this.fish[3];
    s.alarm = Math.max(0, s.alarm - STEP / 9);
    s.next -= STEP;
    if (s.next < 0) {
      // now and then the group shifts to another part of its open water
      s.next = a.range(25, 60);
      const F = this.rockAndHost;
      let best = -1e9;
      for (let i = 0; i < 16; i++) {
        const q: V3 = [
            clamp(s.home[0] + a.range(-0.24, 0.24), -0.36, 0.36),
            a.range(0.29, 0.42),
            a.range(-0.34, -0.16),
          ],
          v = Math.min(F.at(q).d, 0.12) * 8 + dist(q, s.c) - dist(q, this.world.host.at) * -0.4;
        if (v > best) {
          best = v;
          s.goal = q;
        }
      }
    }
    const d = sub(s.goal, s.c),
      L = len(d);
    s.moving = L > 0.03;
    if (L > 1e-4) s.c = add(s.c, d, Math.min(((s.moving ? 0.05 : 0.02) * STEP) / L, 1));
  }
  private newSlot(f: Fish) {
    let best = -1;
    const c = this.school.c;
    for (let i = 0; i < 9; i++) {
      const a = f.rnd() * TAU,
        z = f.rnd() * 2 - 1,
        r = Math.cbrt(f.rnd()),
        k = Math.sqrt(1 - z * z),
        q: V3 = [r * k * Math.cos(a) * 0.17, r * z * 0.085, r * k * Math.sin(a) * 0.1];
      let near = 0.2;
      for (const o of this.fish) if (o !== f && o.kind === 'chromis') near = Math.min(near, dist(o.slot, q));
      near = Math.min(near, this.rockAndHost.at(add(c, q)).d * 1.5);
      if (near > best) {
        best = near;
        f.slot = q;
      }
    }
  }

  // ------------------------------------------------------------ what to do next
  private think(f: Fish) {
    const t = this.time,
      dt = 3 * STEP,
      h = this.world.host;
    f.left -= dt;
    f.shiverWant = 0;
    f.wiggle = 0;
    f.cover = 0;
    if (f.fright > 0 && t >= f.fright) {
      // escape: away from the fright, but along open water
      f.fright = -1;
      f.state = 'escape';
      f.left = f.range(0.22, 0.4);
      f.calmAt = t + f.range(4, 9);
      f.seen = f.asleep ? -1 : f.seen;
      f.asleep = false;
      const away = unit(add(sub(f.p, f.from), [0, 0.01, 0]));
      let best = -1e9;
      const home: V3 =
        f.kind === 'clownfish' ? [h.at[0], h.top, h.at[2]] : f.kind === 'chromis' ? this.school.c : f.nook;
      for (let i = 0; i < 14; i++) {
        const q = this.somewhere(f, f.S.girth * f.TL + 0.01),
          v = sub(q, f.p),
          s =
            dot(unit(v), away) * 1.2 +
            dot(unit(v), unit(sub(home, f.p))) * (f.kind === 'clownfish' ? 1.4 : 0.4) +
            Math.min(len(v), 0.3) * 2 +
            (this.fieldFor(f).open(f.p, q, f.S.girth * f.TL) ? 1 : 0);
        if (s > best) {
          best = s;
          f.spot = q;
        }
      }
      if (f.kind === 'clownfish')
        f.spot = this.free(f, [
          h.at[0] + f.range(-0.3, 0.3) * h.radius,
          h.top,
          h.at[2] + f.range(-0.3, 0.3) * h.radius,
        ]);
      if (f.kind === 'chromis') this.school.alarm = 1;
    }
    if (f.state === 'escape') {
      if (f.left > 0) return f.go(f.spot, f.S.burst, { urgency: 2, through: f.kind !== 'clownfish' });
      f.state = 'refuge';
      f.left = f.range(2.5, 6);
      if (f.kind === 'tang') f.spot = f.nook;
    }
    if (f.state === 'refuge') {
      if (f.left > 0 && f.kind !== 'chromis') {
        f.cover = f.kind === 'clownfish' ? 1 : 0;
        return f.go(f.spot, 1.5, { urgency: dist(f.p, f.spot) > f.TL ? 0.7 : 0, facePitch: 0 });
      }
      f.state = 'start';
      f.left = 0;
    }

    // night: chromis settle first, then the tang; the clownfish stay restless in the coral
    const wantBed = this.night > 0.5;
    if (wantBed && f.bedAt < 0)
      f.bedAt =
        t + (f.kind === 'chromis' ? f.range(3, 25) : f.kind === 'tang' ? f.range(20, 40) : f.range(8, 25));
    if (!wantBed && f.bedAt >= 0) {
      if (f.bedAt < t + 1e6) f.bedAt = -1;
      if (f.asleep) {
        f.asleep = false;
        f.state = 'start';
        f.left = f.range(1, 12);
      }
    }
    if (f.bedAt >= 0 && t > f.bedAt) {
      f.seen = -1;
      f.asleep = dist(f.p, f.nook) < f.TL * 1.2 || f.kind === 'clownfish';
      if (f.state !== 'sleep') {
        f.state = 'sleep';
        f.left = 0;
      }
      if (f.asleep) f.bedAt = t;
      else if (t > f.bedAt + 25) {
        f.nook = this.findNook(f);
        f.bedAt = t;
      } // no way in to this one: look for another bed
      if (f.kind === 'clownfish') {
        f.cover = 1;
        if (f.left <= 0) {
          f.left = f.range(20, 60);
          f.count = f.range(0, TAU);
          f.side = f.rnd() < 0.5 ? -1 : 1;
          f.spot = this.inCoral(f, 0.45);
        }
        return f.go(f.spot, 0.35, { face: f.count, roll: f.side * 16 * RAD, facePitch: 4 * RAD });
      }
      if (f.left <= 0) {
        f.left = f.range(30, 90);
        f.count = f.yaw + f.range(-0.5, 0.5);
      }
      const straight = f.asleep || this.fieldFor(f).open(f.p, f.nook, f.S.girth * f.TL * 0.9);
      if (!straight) return f.go(f.door, f.S.cruise * 0.8, { through: true });
      return f.go(
        f.nook,
        f.S.cruise * 0.8,
        f.asleep ? { face: f.count, roll: f.kind === 'tang' ? 7 * RAD : 0 } : {},
      );
    }

    if (f.seen > 0 && t > f.seen && this.eat(f, dt)) return;
    if (f.kind === 'chromis') this.hang(f, t);
    else if (f.kind === 'tang') this.roam(f, t);
    else this.host(f, t);
  }

  /** Food: pick one flake, dash, brake, snap, choose again; lose interest when full or when nothing is left. */
  private eat(f: Fish, dt: number): boolean {
    const t = this.time;
    if (f.state !== 'feed') {
      f.state = 'feed';
      f.food = -1;
      f.left = 0;
      f.bites = 0;
      f.count = 0;
      f.phase = 0;
    }
    let there: V3 = [0, 0, 0],
      n = 0;
    for (const l of this.flakes)
      if (l.alive && !l.settled) {
        there = add(there, l.p);
        n++;
      }
    const any = n > 0 || this.dropping.length > 0;
    if (f.hunger <= 0 || (!any && f.phase > 1.5) || t - this.fedAt > 75) {
      f.seen = -1;
      f.state = 'start';
      f.left = 0;
      f.food = -1;
      return false;
    }
    if (!any) f.phase += dt;
    const mid: V3 = n
      ? add([0, 0, 0], there, 1 / n)
      : this.dropping.length
        ? [this.dropping[0].x, 0.5, this.dropping[0].z]
        : f.p;
    if (f.count > 0) {
      f.count -= dt;
      f.go(f.spot, f.kind === 'clownfish' ? 1.4 : 0.6, { urgency: 0.4 });
      return true;
    } // chewing, moving off with it
    const mouth = add(f.p, f.dir, 0.46 * f.TL);
    let l: Flake | undefined = this.flakes[f.food];
    if (l && l.alive && !l.settled && l.claimed === f.id) {
      if (dist(mouth, l.p) < 0.1 * f.TL + 0.004) {
        l.alive = false;
        f.chew = 0.15;
        f.hunger--;
        f.bites++;
        f.food = -1;
        f.count = f.range(0.25, 0.9);
        f.spot = this.free(
          f,
          add(add(f.p, f.dir, f.TL * 0.8), [f.range(-0.05, 0.05), f.range(-0.05, 0.0), f.range(-0.05, 0.05)]),
        );
        if (f.kind === 'clownfish' && f.rnd() < 0.45) {
          f.spot = this.hostRing(f, 0.4);
          f.count = f.range(1.5, 3);
        }
        return true;
      }
      if (t > l.until) {
        l.claimed = -1;
        l = undefined;
        f.food = -1;
      }
    } else l = undefined;
    if (!l) {
      let best = 1e9;
      const d = f.dir;
      for (let i = 0; i < this.flakes.length; i++) {
        const q = this.flakes[i];
        if (!q.alive || q.settled || (q.claimed >= 0 && q.claimed !== f.id && t < q.until)) continue;
        const v = sub(q.p, mouth),
          L = len(v),
          s =
            L * (1.5 - (0.6 * dot(d, v)) / (L || 1)) +
            (f.kind === 'tang' ? Math.max(0, q.p[1] - 0.47) : 0) +
            0.03 * Math.abs(Math.sin(i * 12.9 + f.id * 7));
        if (s < best) {
          best = s;
          f.food = i;
          l = q;
        }
      }
      if (!l) {
        f.go(
          this.free(f, add(mid, [Math.cos(f.ph[0]) * 0.06, -0.05, Math.sin(f.ph[0]) * 0.06])),
          f.S.cruise * 1.3,
          { urgency: 0.6 },
        );
        return true;
      }
      l.claimed = f.id;
      l.until = t + 1 + dist(f.p, l.p) / (f.S.hurry * f.TL * 0.6);
    }
    const far = dist(mouth, l.p),
      v = unit(sub(l.p, f.p)),
      lead = Math.min(far / (f.S.hurry * f.TL), 0.8),
      aim = add(add(l.p, l.v, lead), v, -0.3 * f.TL),
      off = Math.acos(clamp(dot(v, f.dir), -1, 1));
    f.go(
      aim,
      (f.kind === 'chromis' ? 3 : f.kind === 'tang' ? 1.7 : 2.4) *
        (far < f.TL ? mix(0.75, 0.3, smooth(0.3, 1.2, off)) : 1),
      { urgency: 1, through: true },
    );
    return true;
  }

  // ---- chromis: a loose group in midwater, facing the flow, everybody picking at something
  private hang(f: Fish, t: number) {
    const s = this.school,
      tight = mix(1, 0.42, s.alarm);
    if (f.left <= 0) {
      const r = f.rnd();
      if (f.rnd() < 0.3) this.newSlot(f);
      const loose = s.moving || s.alarm > 0.25;
      if (f.state === 'pick' || loose || r < 0.42) {
        f.state = 'hold';
        f.left = f.range(1.2, 6.5);
        f.phase = f.range(-0.55, 0.55);
        f.side = f.rnd() < 0.12 ? 1 : 0;
      } else if (r < 0.8) {
        f.state = 'pick';
        f.left = f.range(0.7, 1.7);
        const a = f.yaw + f.range(-1.1, 1.1),
          p = f.range(-0.5, 0.7);
        f.spot = this.free(f, add(f.p, forward(a, p), f.TL * f.range(0.7, 1.9)));
        f.count = f.range(1.3, 2.6);
      } else if (r < 0.95) {
        f.state = 'amble';
        f.left = f.range(3, 8);
        f.phase = f.rnd() * TAU;
        f.side = f.rnd() < 0.5 ? -1 : 1;
        f.count = f.range(0.03, 0.06);
      } else {
        f.state = 'dash';
        f.left = f.range(0.7, 1.3);
        this.newSlot(f);
      }
    }
    const home = this.free(
      f,
      [
        s.c[0] + f.slot[0] * tight + f.wob(0, t, 11) * 0.012,
        s.c[1] + f.slot[1] * tight + f.wob(1, t, 8) * 0.008,
        s.c[2] + f.slot[2] * tight + f.wob(2, t, 13) * 0.012,
      ],
      f.S.girth * f.TL + 0.015,
    );
    if (f.state === 'pick') {
      if (dist(f.p, f.spot) < 0.45 * f.TL && f.count > 0) {
        f.count = 0;
        f.chew = 0.15;
        f.left = Math.min(f.left, 0.25);
      }
      return f.go(f.spot, f.count || 0.4, { urgency: f.count ? 0.7 : 0 });
    }
    if (f.state === 'dash') return f.go(home, 2.6, { urgency: 0.8 });
    if (f.state === 'amble') {
      const a = f.phase + f.side * t * 0.55;
      return f.go(
        this.free(f, [
          home[0] + Math.cos(a) * f.count * 1.6,
          home[1] + Math.sin(a * 0.7) * 0.015,
          home[2] + Math.sin(a) * f.count,
        ]),
        0.6,
        { through: true },
      );
    }
    const d = dist(f.p, home),
      along = s.moving ? yawOf(sub(s.goal, s.c)) : Math.PI + f.side * Math.PI; // upstream is -x; a few look the other way
    f.go(home, s.alarm > 0.3 ? 2.4 : clamp(0.55 + d * 7, 0.55, 1.7), {
      urgency: s.alarm > 0.5 ? 1 : 0,
      face:
        along + f.phase * (1 - s.alarm * 0.7) + 0.18 * Math.sin(t * 0.35 + s.home[0]) + f.wob(6, t, 7) * 0.22,
    });
  }

  // ---- tang: laps of the tank, stops to pick at rock
  private roam(f: Fish, t: number): void {
    const F = this.rockAndHost,
      room = f.S.girth * f.TL + f.S.clear;
    f.phase -= 3 * STEP;
    if (f.phase <= 0 && f.state !== 'graze') {
      const r = f.rnd();
      f.state = r < 0.52 || !this.world.solids.length ? 'cruise' : r < 0.84 ? 'graze' : 'pause';
      f.phase =
        f.state === 'cruise' ? f.range(14, 32) : f.state === 'graze' ? f.range(8, 20) : f.range(2.5, 6);
      f.left = 0;
      f.count = 0;
    }
    if (f.state === 'cruise') {
      const near = dist(f.p, f.spot) < 0.75 * f.TL;
      if (near || f.left <= 0) {
        f.left = 9;
        if (Math.abs(f.p[0]) > 0.3) f.side = f.p[0] > 0 ? -1 : 1;
        let best = -1e9;
        const d = f.dir;
        for (let i = 0; i < 18; i++) {
          const q = this.somewhere(f, room),
            v = sub(q, f.p),
            L = len(v);
          if (L < 0.16) continue;
          const s =
            (F.open(f.p, q, room * 0.9) ? 2 : 0) +
            dot(unit(v), d) * 1.1 +
            f.side * v[0] * 1.6 -
            Math.abs(v[1]) * 1.2 +
            f.rnd() * 0.5;
          if (s > best) {
            best = s;
            f.spot = q;
          }
        }
      }
      return f.go(f.spot, f.S.cruise * (1 + 0.45 * f.wob(8, t, 17)), { through: true });
    }
    if (f.state === 'pause' || (f.state === 'graze' && !this.world.solids.length)) {
      if (f.left <= 0) {
        f.left = 99;
        f.spot = this.free(f, add(f.p, f.dir, f.TL * 0.7), room);
        f.count = f.yaw + f.range(-0.6, 0.6);
      }
      return f.go(f.spot, 0.4, { face: f.count + f.wob(1, t, 6) * 0.3 });
    }
    // graze: hang in front of a patch, snout to the rock, several pecks, move on a little
    if (f.left <= 0) {
      if (f.phase <= 0) {
        f.state = 'start';
        return this.roam(f, t);
      }
      let best = -1e9;
      const S = this.world.solids;
      for (let i = 0; i < 60; i++) {
        const b = S[Math.floor(f.rnd() * S.length)],
          a = f.rnd() * TAU,
          y = f.range(-0.25, 0.8),
          k = Math.sqrt(1 - y * y),
          n: V3 = [Math.cos(a) * k, y, Math.sin(a) * k],
          q = add([b[0], b[1], b[2]], n, b[3]),
          c = add(q, n, 0.55 * f.TL);
        if (
          n[2] < -0.6 ||
          c[1] > 0.45 ||
          c[1] < TANK.sand + 0.05 ||
          Math.abs(c[0]) > 0.5 ||
          c[2] > -0.07 ||
          c[2] < -0.43
        )
          continue;
        if (F.at(q).d < -0.001 || F.at(c).d < 0.42 * f.TL) continue;
        const s =
          -Math.max(dist(c, f.p), 0.06) * 3 +
          f.rnd() * 0.5 +
          Math.abs(n[0]) * 0.6 -
          Math.abs(n[2]) * 0.5 +
          dot(unit(sub(q, f.p)), f.dir) * 0.3;
        if (s > best) {
          best = s;
          f.spot = q;
          f.normal = n;
        }
      }
      if (best < -1e8) {
        f.phase = 0;
        f.state = 'start';
        f.left = 0;
        return;
      }
      f.left = f.range(4, 7.5);
      f.count = f.ph[2] = f.range(0, TAU);
    }
    const stand = add(f.spot, f.normal, 0.56 * f.TL),
      face = yawOf([-f.normal[0], 0, -f.normal[2]]),
      down = clamp(-Math.asin(f.normal[1]), -32 * RAD, 18 * RAD),
      here = dist(f.p, stand) < 0.35 * f.TL,
      beat =
        f.wob(9, t, 3.4) < -0.45
          ? 0
          : Math.sin((t * TAU) / (0.95 + 0.2 * Math.sin(f.count)) + f.count + 1.5 * f.wob(5, t, 4)); // uneven pecks, with looks around in between
    if (!here && f.left < 3) f.left = 3;
    if (!here && f.phase < -6) /* cannot get there, however near it is: something is in the way */ {
      f.left = 0;
      f.phase = 0;
      f.state = 'start';
      return;
    }
    if (here && beat > 0.95 && f.chew < -0.4) f.chew = 0.15;
    f.go(stand, 0.7, {
      face: Math.hypot(f.normal[0], f.normal[2]) > 0.25 ? face : f.yaw,
      facePitch: here ? down : 0,
      lunge: here && Math.abs(beat) > 0.35 ? beat * 0.42 : 0,
    });
  }

  // ---- clownfish: the torch coral is home
  private hostRing(f: Fish, up = 1): V3 {
    const h = this.world.host,
      a = f.range(0.05, 0.95) * Math.PI + (f.rnd() < 0.25 ? Math.PI : 0),
      r = h.radius * f.range(0.35, 1.1);
    f.count = a;
    return this.free(f, [
      h.at[0] + Math.cos(a) * r,
      h.top + (0.008 + f.range(0.004, 0.03)) * up + f.TL * 0.16,
      h.at[2] + Math.sin(a) * r * 0.9,
    ]);
  }
  private inCoral(f: Fish, reach: number): V3 {
    const h = this.world.host,
      a = f.rnd() * TAU,
      r = h.radius * reach * Math.sqrt(f.rnd());
    return this.free(f, [
      h.at[0] + Math.cos(a) * r,
      h.top - f.range(0.006, 0.018),
      h.at[2] + Math.sin(a) * r + h.radius * 0.15,
    ]);
  }
  private host(f: Fish, t: number) {
    const h = this.world.host,
      her = this.fish[0],
      other = this.fish[1 - f.id];
    if (f.left <= 0) {
      const r = f.rnd(),
        out = f.id && her.state === 'trip' && f.state !== 'trip' && f.rnd() < 0.6;
      f.side = f.rnd() < 0.5 ? -1 : 1;
      if (out) {
        f.state = 'trip';
        f.left = her.left + f.range(0, 1.5);
        f.spot = this.free(
          f,
          add(her.spot, [f.range(-0.05, 0.05), f.range(-0.03, 0.03), f.range(-0.05, 0.05)]),
        );
        f.phase = f.range(0.6, 0.95);
      } else if (r < 0.33) {
        f.state = 'hover';
        f.left = f.range(5, 18);
        f.spot = this.hostRing(f);
      } else if (r < 0.58) {
        f.state = 'nestle';
        f.left = f.range(5, 15);
        f.spot = this.inCoral(f, 0.6);
        f.count = f.yaw + f.range(-1, 1);
        f.phase = f.range(10, 24) * RAD * f.side;
      } else if (r < 0.7) {
        f.state = 'wiggle';
        f.left = f.range(3, 7);
        f.spot = this.inCoral(f, 0.7);
        f.count = f.yaw + f.range(-0.7, 0.7);
        f.phase = f.range(8, 18) * RAD * f.side;
      } else if (r < 0.84) {
        f.state = 'pass';
        f.left = f.range(2.2, 4.2);
        const d = unit([h.at[0] - f.p[0] + 1e-4, 0, h.at[2] - f.p[2]]);
        f.spot = this.free(f, [
          h.at[0] + d[0] * h.radius * 1.05,
          h.top + f.range(0.002, 0.012),
          h.at[2] + d[2] * h.radius * 1.05,
        ]);
      } else if (r < 0.95) {
        f.state = 'trip';
        f.left = f.range(3.5, 7.5);
        const a = f.rnd() * Math.PI * 1.3 - 0.15 * Math.PI,
          q = h.radius + f.range(0.07, 0.22);
        f.spot = this.free(f, [
          h.at[0] + Math.cos(a) * q,
          h.top + f.range(-0.01, 0.13),
          h.at[2] + Math.sin(a) * q * 0.7,
        ]);
        f.phase = f.range(0.6, 1.05);
      } else {
        f.state = 'greet';
        f.left = f.range(2.5, 4);
      }
    }
    const inIt = dist(f.p, f.spot) < 0.6 * f.TL;
    if (f.state === 'hover')
      return f.go(f.spot, 0.55, {
        face: Math.atan2(-Math.sin(f.count) * 0.8, Math.cos(f.count)) + f.side * 0.7 + f.wob(1, t, 7) * 0.7,
        facePitch: 5 * RAD,
      });
    if (f.state === 'nestle') {
      f.cover = 1;
      return f.go(f.spot, 0.45, { face: f.count + f.wob(2, t, 9) * 0.5, roll: f.phase, facePitch: 8 * RAD });
    }
    if (f.state === 'wiggle') {
      f.cover = 1;
      f.wiggle = inIt ? smooth(-0.2, 0.3, Math.sin(t * 2.1 + f.ph[3])) : 0;
      return f.go(f.spot, 0.5, { face: f.count + f.wob(2, t, 5) * 0.4, roll: f.phase, facePitch: 6 * RAD });
    }
    if (f.state === 'pass') return f.go(f.spot, 0.65);
    if (f.state === 'trip') {
      if (dist(f.p, f.spot) < f.TL * 0.8 && f.left > 1.2 && f.rnd() < 0.06)
        f.spot = this.free(
          f,
          add(f.spot, [f.range(-0.06, 0.06), f.range(-0.03, 0.03), f.range(-0.06, 0.06)]),
        );
      return f.go(f.spot, f.phase);
    }
    const v = sub(other.p, f.p);
    f.spot = this.free(f, add(other.p, unit([-v[0], -v[1], -v[2]]), 0.055));
    const close = len(v) < 0.09;
    if (f.id && close) f.shiverWant = smooth(-0.1, 0.4, Math.sin(t * 2.6));
    return f.go(f.spot, 0.6, {
      face: close ? yawOf(v) + 0.9 * f.side : null,
      roll: f.id && close ? 20 * RAD * f.side : 0,
    });
  }

  /** Spheres that push tentacles aside: four along the body of the fish nearest to a point. Unused entries get radius 0. */
  bodies(at: V3, reach = 0.2): Ball[] {
    const out: { d: number; b: Ball }[] = [];
    const P = {} as Pose;
    for (const f of this.fish) {
      this.pose(f.id, P);
      const p: V3 = [P.x, P.y, P.z],
        d = dist(p, at);
      if (d > reach) continue;
      const v = forward(P.yaw, P.pitch),
        g = f.S.girth * f.TL * (f.kind === 'clownfish' ? 1.35 : 1);
      for (const [s, r] of [
        [0.22, 0.85],
        [0.03, 1],
        [-0.16, 0.88],
        [-0.34, 0.65],
      ])
        out.push({ d: d + Math.abs(s) * 0.001, b: [...add(p, v, s * f.TL), r * g] as Ball });
    }
    return out.sort((a, b) => a.d - b.d).map((o) => o.b);
  }
}
