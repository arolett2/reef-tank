import { describe, expect, test } from 'vitest';
import { CH, LIMITS, Mind, STEP, type MindWorld, type Pose, type V3 } from '../src/fish/mind';
import { insideTank } from '../src/tank';
import reef from './reef-solids.json';

const world = (): MindWorld => {
  const solids: any[] = [
    [-0.3, 0.12, -0.28, 0.12],
    [-0.12, 0.1, -0.33, 0.1],
    [0.36, 0.11, -0.3, 0.11],
    [0.06, 0.105, -0.22, 0.045],
  ];
  for (let i = 0; i < 60; i++) {
    const a = i * 2.4,
      r = 0.1 + 0.05 * Math.sin(i * 5.1);
    solids.push([-0.28 + Math.cos(a) * r, 0.1 + 0.14 * (i / 60), -0.3 + Math.sin(a) * r * 0.7, 0.022]);
  }
  return { solids, host: { at: [0.06, 0.17, -0.22], radius: 0.07, top: 0.2 } };
};
const d3 = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const blank = () => Object.fromEntries(CH.map((c) => [c, 0])) as Pose;

describe.each([30, 60, 120])('ten minutes at %i fps', (fps) => {
  const W = world(),
    m = new Mind(W, 5);
  let near = 0,
    n = 0,
    wet = 0,
    nan = 0,
    solid = 0,
    turn = 0,
    acc = 0,
    slip = 0;
  const spread: number[] = [],
    P = blank();
  const last = m.fish.map((f) => ({ u: f.u, p: [...f.p] as V3 }));
  for (let i = 0; i < 600 * fps; i++) {
    const t0 = m.time;
    m.advance(1 / fps);
    const k = Math.round((m.time - t0) / STEP);
    for (const f of m.fish) {
      m.pose(f.id, P);
      if (!CH.every((c) => Number.isFinite(P[c]))) nan++;
      if (!insideTank(P.x, P.y, P.z, 0.005)) wet++;
      for (const b of W.solids) if (d3([P.x, P.y, P.z], [b[0], b[1], b[2]]) < b[3]) solid++;
      turn = Math.max(turn, Math.abs(f.yawRate));
      if (k) {
        acc = Math.max(acc, Math.abs(f.u - last[f.id].u) / (k * STEP));
        slip = Math.max(slip, d3(f.p, last[f.id].p) / (k * STEP) / f.TL);
        last[f.id] = { u: f.u, p: [...f.p] };
      }
      if (f.kind === 'clownfish') {
        n++;
        if (d3(f.p, W.host.at) < W.host.radius + 0.15) near++;
      }
    }
    if (i % fps === 0) {
      const c = m.fish.filter((f) => f.kind === 'chromis'),
        mid = [0, 1, 2].map((a) => c.reduce((s, f) => s + f.p[a], 0) / 7) as V3;
      spread.push(Math.sqrt(c.reduce((s, f) => s + d3(f.p, mid) ** 2, 0) / 7));
    }
  }
  test('stays in the water, out of the rock, finite', () => {
    expect({ nan, wet, solid }).toEqual({ nan: 0, wet: 0, solid: 0 });
  });
  test('turns and accelerates within the calm limits', () => {
    expect(turn).toBeLessThanOrEqual(LIMITS.turn[1]);
    expect(acc).toBeLessThanOrEqual(LIMITS.accel[1]);
    expect(slip).toBeLessThan(4.5);
  });
  test('clownfish stay near the torch', () => {
    expect(near / n).toBeGreaterThan(0.8);
  });
  test('the chromis neither collapse nor scatter', () => {
    spread.sort((a, b) => a - b);
    expect(spread[Math.floor(spread.length * 0.02)]).toBeGreaterThan(0.045);
    expect(spread[Math.floor(spread.length * 0.98)]).toBeLessThan(0.2);
  });
});

test('nobody travels sideways: calm motion follows the nose', () => {
  const m = new Mind(world(), 8),
    before = m.fish.map((f) => [...f.p] as V3);
  let bad = 0,
    n = 0;
  for (let i = 0; i < 180 * 60; i++) {
    m.step();
    for (const f of m.fish) {
      const v = f.p.map((x, a) => (x - before[f.id][a]) / STEP) as V3,
        d = f.dir,
        a = v[0] * d[0] + v[1] * d[1] + v[2] * d[2],
        s = Math.sqrt(Math.max(v[0] ** 2 + v[2] ** 2 - a * a, 0));
      n++;
      if (s > Math.max(0.045, Math.abs(a))) bad++;
      before[f.id] = [...f.p];
    }
  }
  expect(bad / n).toBeLessThan(0.01);
});

test('speed is never constant: every fish varies and rests', () => {
  const m = new Mind(world(), 3),
    u = m.fish.map(() => [] as number[]);
  for (let i = 0; i < 120 * 60; i++) {
    m.step();
    if (i % 6 === 0) m.fish.forEach((f, k) => u[k].push(f.u));
  }
  for (const s of u) {
    const a = s.reduce((x, y) => x + y, 0) / s.length,
      sd = Math.sqrt(s.reduce((x, y) => x + (y - a) ** 2, 0) / s.length);
    expect(sd / a).toBeGreaterThan(0.25);
  }
});

test('one seed gives one life at any draw rate', () => {
  const run = (fps: number, seed: number) => {
    const m = new Mind(world(), seed);
    for (let i = 0; i < 90 * fps; i++) {
      if (i === 20 * fps) m.feed(0.2, -0.2);
      m.advance(1 / fps);
    }
    return m.fish.map((_, i) => {
      const p = m.pose(i, blank());
      return [p.x, p.y, p.z] as V3;
    });
  };
  const a = run(60, 11),
    b = run(30, 11),
    c = run(144, 11),
    other = run(60, 12);
  a.forEach((p, i) => {
    expect(d3(p, b[i])).toBeLessThan(0.004);
    expect(d3(p, c[i])).toBeLessThan(0.004);
  });
  expect(a.some((p, i) => d3(p, other[i]) > 0.02)).toBe(true);
});

test.each([
  [0.3, -0.2, 1],
  [-0.45, -0.1, 2],
  [0.1, -0.4, 3],
])('food at %f, %f brings everybody, and ends', (x, z, seed) => {
  const m = new Mind(world(), seed);
  for (let i = 0; i < 1200; i++) m.step();
  const start = m.time;
  m.feed(x, z);
  const came = m.fish.map(() => 1e9),
    began = m.fish.map(() => 1e9);
  let over = 0;
  for (let i = 0; i < 90 * 60; i++) {
    m.step();
    for (const f of m.fish) {
      if (f.state === 'feed') began[f.id] = Math.min(began[f.id], m.time - start);
      if ((f.state === 'feed' && m.flakes.some((l) => l.alive && d3(l.p, f.p) < f.TL + 0.03)) || f.bites > 0)
        came[f.id] = Math.min(came[f.id], m.time - start);
    }
    if (!m.feeding && !over && i > 300) over = m.time - start;
  }
  expect(Math.max(...came)).toBeLessThan(25);
  expect(new Set(began.map((v) => v.toFixed(2))).size).toBeGreaterThan(5);
  expect(over).toBeGreaterThan(5);
  expect(over).toBeLessThan(80);
  expect(m.flakes.every((l) => !l.alive)).toBe(true);
  expect(m.fish.filter((f) => f.bites > 0).length).toBeGreaterThanOrEqual(8);
});

test('a fright sends fish off quickly, within the escape limits, and they calm down', () => {
  const m = new Mind(world(), 4);
  for (let i = 0; i < 900; i++) m.step();
  m.startle([...m.school.c]);
  let top = 0,
    turn = 0,
    acc = 0,
    at: number[] = [];
  const was = m.fish.map((f) => f.u),
    t0 = m.time;
  const flee = new Set<number>();
  for (let i = 0; i < 120; i++) {
    m.step();
    for (const f of m.fish) {
      if (f.state === 'escape' && !flee.has(f.id)) {
        flee.add(f.id);
        at.push(m.time - t0);
      }
      top = Math.max(top, f.u);
      turn = Math.max(turn, Math.abs(f.yawRate));
      acc = Math.max(acc, Math.abs(f.u - was[f.id]) / STEP);
      was[f.id] = f.u;
    }
  }
  expect(flee.size).toBeGreaterThan(4);
  expect(new Set(at.map((v) => v.toFixed(3))).size).toBeGreaterThan(2);
  expect(top).toBeGreaterThan(3.5);
  expect(turn).toBeLessThanOrEqual(LIMITS.turn[2]);
  expect(acc).toBeLessThanOrEqual(LIMITS.accel[2]);
  for (let i = 0; i < 20 * 60; i++) m.step();
  const c = m.fish.filter((f) => f.kind === 'chromis');
  for (const f of c) expect(d3(f.p, m.school.c)).toBeLessThan(0.35);
});

test('at night they settle, and wake again', () => {
  const m = new Mind(world(), 6);
  m.setNight(1);
  for (let i = 0; i < 120 * 60; i++) m.step();
  expect(m.fish.every((f) => f.asleep)).toBe(true);
  expect(Math.max(...m.fish.map((f) => Math.abs(f.u)))).toBeLessThan(0.8);
  m.feed(0, -0.2);
  for (let i = 0; i < 600; i++) m.step();
  expect(m.fish.every((f) => f.state !== 'feed')).toBe(true);
  m.setNight(0);
  for (let i = 0; i < 40 * 60; i++) m.step();
  expect(m.fish.some((f) => f.asleep)).toBe(false);
});

test.each([1, 2, 3, 4, 5, 6, 7, 8])(
  'every fish finds a bed it can get into (seed %i)',
  (seed) => {
    const m = new Mind(world(), seed),
      slept = new Set<number>();
    m.setNight(1);
    for (let i = 0; i < 200 * 60; i++) {
      m.step();
      for (const f of m.fish) if (f.asleep) slept.add(f.id);
    }
    expect(slept.size).toBe(m.fish.length);
  },
  60000,
);

test('tentacles hear about the clownfish: spheres near the torch, along the body', () => {
  const m = new Mind(world(), 2);
  for (let i = 0; i < 600; i++) m.step();
  const b = m.bodies([0.06, 0.17, -0.22], 0.2);
  expect(b.length).toBeGreaterThanOrEqual(3);
  for (const [x, y, z, r] of b) {
    expect(r).toBeGreaterThan(0.003);
    expect(r).toBeLessThan(0.03);
    expect(Math.min(...m.fish.map((f) => d3(f.p, [x, y, z])))).toBeLessThan(0.05);
  }
});

test.each([1, 2, 3, 7, 9])(
  'in the real reef the tang never gets stuck (seed %i)',
  (seed) => {
    const m = new Mind(reef as unknown as MindWorld, seed),
      f = m.fish.find((q) => q.kind === 'tang')!;
    let from = [...f.p] as V3,
      since = 0,
      longest = 0,
      left = 1,
      right = -1;
    for (let i = 0; i < 900 * 60; i++) {
      m.step();
      if (d3(f.p, from) > 0.5 * f.TL) {
        from = [...f.p];
        since = m.time;
      }
      longest = Math.max(longest, m.time - since);
      left = Math.min(left, f.p[0]);
      right = Math.max(right, f.p[0]);
    }
    expect(longest).toBeLessThan(60);
    expect(left).toBeLessThan(-0.3);
    expect(right).toBeGreaterThan(0.3);
  },
  60000,
);
