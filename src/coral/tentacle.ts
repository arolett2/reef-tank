import * as THREE from 'three/webgpu';

// Radius in mm along a 45 mm torch tentacle, revolved. Shape follows reference photos V1 (docs/m0/REFERENCES.md): a tapering
// finger whose rounded tip is barely wider than its neck. The 5-6 mm ball estimated in CORAL.md 7.1 looked like a matchstick.
const S = [0, 0.05, 0.2, 0.4, 0.65, 0.84, 0.9, 0.945, 0.98, 1],
  R = [1.9, 1.75, 1.85, 1.9, 1.64, 1.36, 1.48, 1.78, 1.34, 0];
export const KNOB = { from: 0.84, length: 0.0072, radius: 1.78, belly: 1.9 };

/** Monotone cubic (Fritsch-Carlson): smooth, and never overshoots into a pinch the profile does not have. */
export function profileRadius(s: number) {
  const n = S.length,
    h = S.slice(1).map((v, i) => v - S[i]),
    d = h.map((v, i) => (R[i + 1] - R[i]) / v);
  const m = S.map((_, i) =>
    i === 0
      ? d[0]
      : i === n - 1
        ? d[n - 2]
        : d[i - 1] * d[i] <= 0
          ? 0
          : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]),
  );
  if (s > 0.945) return R[7] * Math.sqrt(Math.max(1 - ((s - 0.945) / 0.055) ** 2, 0)); // a round end, not a cone
  let i = 0;
  while (i < n - 2 && s > S[i + 1]) i++;
  const t = Math.min(Math.max((s - S[i]) / h[i], 0), 1),
    t2 = t * t,
    t3 = t2 * t;
  return Math.max(
    0,
    (2 * t3 - 3 * t2 + 1) * R[i] +
      (t3 - 2 * t2 + t) * h[i] * m[i] +
      (3 * t2 - 2 * t3) * R[i + 1] +
      (t3 - t2) * h[i] * m[i + 1],
  );
}

/** profile = (shaft fraction, metres back from the end, radius, normal tilt towards the tip). The knob keeps its size on any length. */
export function tentacleGeometry(shaftRings = 18, knobRings = 14, sides = 20) {
  const pos: number[] = [],
    prof: number[] = [],
    index: number[] = [],
    rings: number[] = [];
  for (let i = 0; i < shaftRings; i++) rings.push((KNOB.from * i) / shaftRings);
  for (let i = 0; i <= knobRings; i++)
    rings.push(KNOB.from + (1 - KNOB.from) * Math.sin((i / knobRings) * Math.PI * 0.5));
  const L = KNOB.length / (1 - KNOB.from),
    mm = 1e-3;
  for (const s of rings) {
    const e = 5e-4,
      r0 = profileRadius(Math.max(s - e, 0)),
      r1 = profileRadius(Math.min(s + e, 1)),
      ds = Math.min(s + e, 1) - Math.max(s - e, 0);
    const tilt = s >= 1 ? Math.PI / 2 : Math.atan2(-(r1 - r0) * mm, ds * L);
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      pos.push(Math.cos(a), Math.sin(a), 0);
      prof.push(Math.min(s / KNOB.from, 1), s > KNOB.from ? (1 - s) * L : -1, profileRadius(s) * mm, tilt);
    }
  }
  const w = sides + 1;
  for (let r = 0; r < rings.length - 1; r++)
    for (let k = 0; k < sides; k++) {
      const a = r * w + k,
        b = a + w;
      index.push(a, a + 1, b, b, a + 1, b + 1);
    }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('profile', new THREE.Float32BufferAttribute(prof, 4));
  g.setIndex(index);
  return g;
}
