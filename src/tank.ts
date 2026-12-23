// Tank geometry in metres. Origin: centre of the front pane's inner face at the tank floor.
// +x right, +y up, -z into the tank. The viewer is at z > 0, in air.

/** Inner size, height of the water surface, thickness of the glass, and mean depth of the sand. */
export const TANK = { width: 1.2, depth: 0.5, height: 0.6, water: 0.55, glass: 0.012, sand: 0.045 } as const;

/**
 * Named camera positions; `fov` is vertical, in degrees. `wide` is the opening view. The others are
 * for screenshots (?view=name): the `line` ones go with ?lineup, which sets the corals side by
 * side.
 */
export const VIEWS = {
  wide: { eye: [0, 0.34, 1.12], target: [0, 0.292, -0.25], fov: 38 },
  corner: { eye: [0.12, 0.26, 0.42], target: [0.1, 0.2, -0.2], fov: 34 },
  acro: { eye: [-0.12, 0.27, 0.1], target: [-0.125, 0.255, -0.24], fov: 24 },
  acroMacro: { eye: [-0.11, 0.3, 0.05], target: [-0.12, 0.262, -0.23], fov: 11 },
  zoa: { eye: [0.36, 0.29, 0.06], target: [0.36, 0.222, -0.24], fov: 16 },
  lineup: { eye: [0, 0.36, 0.75], target: [0, 0.29, -0.12], fov: 40 },
  lineA: { eye: [-0.33, 0.36, 0.22], target: [-0.33, 0.29, -0.12], fov: 40 },
  lineB: { eye: [0.0, 0.36, 0.14], target: [0.0, 0.28, -0.12], fov: 32 },
  lineC: { eye: [0.33, 0.38, 0.2], target: [0.33, 0.28, -0.12], fov: 40 },
  macro: { eye: [0.05, 0.22, 0.14], target: [0.06, 0.19, -0.16], fov: 26 },
} as const;
export type ViewName = keyof typeof VIEWS;

/** Whether a point is in the water, at least `margin` metres from glass, sand and surface. */
export const insideTank = (x: number, y: number, z: number, margin = 0) =>
  Math.abs(x) <= TANK.width / 2 - margin &&
  y >= TANK.sand + margin &&
  y <= TANK.water - margin &&
  z <= -margin &&
  z >= -TANK.depth + margin;
