/**
 * The shape of one torch coral tentacle: its outline, and the tube mesh that every tentacle is
 * an instance of.
 */
import * as THREE from 'three/webgpu';

// The outline: radius in mm at stations along the tentacle, 0 at the root to 1 at the end, for one that is
// 45 mm long. It is a finger that narrows towards a neck and ends in a rounded tip hardly wider than the
// neck, as in the reference photos (docs/m0/REFERENCES.md, V1).
const STATIONS = [0, 0.05, 0.2, 0.4, 0.65, 0.84, 0.9, 0.945, 0.98, 1];
const RADII_MM = [1.9, 1.75, 1.85, 1.9, 1.64, 1.36, 1.48, 1.78, 1.34, 0];

/**
 * The widest station of the knob. From here to the end the outline is an ellipse, not the
 * curve.
 */
const CAP_STATION = 7;
const CAP_FROM = 0.945;
const CAP_LENGTH = 0.055;

/**
 * The rounded tip. `from`: where it starts, 0-1 along the tentacle; `length` in metres;
 * `belly`: widest shaft radius in mm.
 */
export const KNOB = { from: 0.84, length: 0.0072, belly: 1.9 };

/**
 * Radius in mm at `s`, 0 at the root to 1 at the end. Monotone cubic (Fritsch-Carlson): smooth,
 * and never overshoots into a pinch the profile does not have.
 */
export function profileRadius(s: number) {
  const count = STATIONS.length;
  const widths = STATIONS.slice(1).map((station, i) => station - STATIONS[i]);
  const slopes = widths.map((width, i) => (RADII_MM[i + 1] - RADII_MM[i]) / width);
  const tangents = STATIONS.map((_, i) => {
    if (i === 0) return slopes[0];
    if (i === count - 1) return slopes[count - 2];
    const before = slopes[i - 1];
    const after = slopes[i];
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  });
  // a round end, not a cone
  if (s > CAP_FROM) {
    return RADII_MM[CAP_STATION] * Math.sqrt(Math.max(1 - ((s - CAP_FROM) / CAP_LENGTH) ** 2, 0));
  }
  let i = 0;
  while (i < count - 2 && s > STATIONS[i + 1]) i++;
  const t = Math.min(Math.max((s - STATIONS[i]) / widths[i], 0), 1);
  const t2 = t * t;
  const t3 = t2 * t;
  // cubic Hermite: two end values and two end slopes
  return Math.max(
    0,
    (2 * t3 - 3 * t2 + 1) * RADII_MM[i] +
      (t3 - 2 * t2 + t) * widths[i] * tangents[i] +
      (3 * t2 - 2 * t3) * RADII_MM[i + 1] +
      (t3 - t2) * widths[i] * tangents[i + 1],
  );
}

/**
 * A unit tube along the tentacle, bent and scaled in the vertex shader (see torch.ts).
 * profile = (shaft fraction, metres back from the end, radius, normal tilt towards the tip).
 * The second number is -1 on the shaft. The knob keeps its size on any length.
 */
export function tentacleGeometry(shaftRings = 18, knobRings = 14, sides = 20) {
  const positions: number[] = [];
  const profile: number[] = [];
  const index: number[] = [];

  // Where each ring sits, 0-1. The knob's rings crowd towards the end, where the outline turns
  // fastest.
  const rings: number[] = [];
  for (let i = 0; i < shaftRings; i++) rings.push((KNOB.from * i) / shaftRings);
  for (let i = 0; i <= knobRings; i++)
    rings.push(KNOB.from + (1 - KNOB.from) * Math.sin((i / knobRings) * Math.PI * 0.5));

  /** Length in metres of a whole tentacle on which the knob has its true size. */
  const fullLength = KNOB.length / (1 - KNOB.from);
  const mm = 1e-3;
  const halfStep = 5e-4; // for the slope of the outline, as a fraction of the length
  for (const s of rings) {
    const radiusBefore = profileRadius(Math.max(s - halfStep, 0));
    const radiusAfter = profileRadius(Math.min(s + halfStep, 1));
    const ds = Math.min(s + halfStep, 1) - Math.max(s - halfStep, 0);
    const tilt = s >= 1 ? Math.PI / 2 : Math.atan2(-(radiusAfter - radiusBefore) * mm, ds * fullLength);
    for (let side = 0; side <= sides; side++) {
      const angle = (side / sides) * Math.PI * 2;
      positions.push(Math.cos(angle), Math.sin(angle), 0);
      profile.push(
        Math.min(s / KNOB.from, 1),
        s > KNOB.from ? (1 - s) * fullLength : -1,
        profileRadius(s) * mm,
        tilt,
      );
    }
  }

  const perRing = sides + 1;
  for (let ring = 0; ring < rings.length - 1; ring++)
    for (let side = 0; side < sides; side++) {
      const a = ring * perRing + side;
      const b = a + perRing;
      index.push(a, a + 1, b, b, a + 1, b + 1);
    }

  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('profile', new THREE.Float32BufferAttribute(profile, 4));
  geometry.setIndex(index);
  return geometry;
}
