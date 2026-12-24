// The size of a tank, and helpers for "this far from the glass".
//
// Metres. The origin is the middle of the front pane's inner face, at the floor of the tank: x to
// the right, y up, z towards the viewer. So the water has negative z, and the viewer stands in the
// air at positive z.

/** Inner size, height of the water, thickness of the glass. Metres. */
export interface TankSize {
  width: number;
  depth: number;
  height: number;
  water: number;
  glass: number;
}

/** x, y, z: a place in metres, a direction, or a colour. */
export type Vec3 = [number, number, number];

/** A camera position: where the eye is, what it looks at, and the vertical angle in degrees. */
export interface View {
  eye: Vec3;
  target: Vec3;
  fov: number;
}

/** Mean depth of the sand model. Not a choice: the model is built with it. */
export const SAND_DEPTH = 0.045;

/** Height of the lamps above the water. */
export const LAMP_HEIGHT = 0.2;

/** Rounds to a thousandth of a millimetre, so that 0.55 - 0.22 is 0.33 and not 0.33000000000000007. */
export const tidy = (metres: number) => Math.round(metres * 1e6) / 1e6;

/** Limits written as a distance from the glass or the surface. */
export interface Room {
  /** Largest x that stays `gap` from a side pane; the smallest is minus this. Never below 0. */
  side(gap: number): number;
  /** Smallest z that stays `gap` from the back pane. Never in front of the middle. */
  back(gap: number): number;
  /** Height `gap` below the surface. Never lower than 3 cm above the sand. */
  below(gap: number): number;
}

export function roomIn({ width, depth, water }: TankSize): Room {
  return {
    side: (gap) => tidy(Math.max(width / 2 - gap, 0)),
    back: (gap) => tidy(-Math.max(depth - gap, depth / 2)),
    below: (gap) => tidy(Math.max(water - gap, SAND_DEPTH + 0.03)),
  };
}

/** Whether a point is in the water, at least `margin` metres from glass, sand and surface. */
export function insideTank(size: TankSize, x: number, y: number, z: number, margin = 0) {
  return (
    Math.abs(x) <= size.width / 2 - margin &&
    y >= SAND_DEPTH + margin &&
    y <= size.water - margin &&
    z <= -margin &&
    z >= -size.depth + margin
  );
}
