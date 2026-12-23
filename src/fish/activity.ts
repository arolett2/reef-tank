// What a fish can be doing. Each activity carries the numbers that only it needs. What nearly all of them
// share is on the fish itself: the `place` it is about, and the `secondsLeft` of it.
import type { Flake } from './food';

/** Which way round, or to which side. */
export type Side = 1 | -1;

export type Activity =
  // Between two activities: new in the tank, or after a meal, a fright or a night.
  | { name: 'start' }

  // Any fish: fright.ts, food.ts and night.ts. Angles are in radians throughout.
  | { name: 'escape' }
  | { name: 'refuge' }
  | {
      name: 'feed';
      /** The flake it is after. */
      target: Flake | null;
      /** Seconds until it has chewed the last one, and for how long it has seen no food at all. */
      chewSeconds: number;
      searchSeconds: number;
    }
  | { name: 'sleep'; yaw: number; roll: number }

  // In the host coral: lives/coral.ts. Speeds are in body lengths per second throughout.
  /** `angle` says where round the coral it hangs. */
  | { name: 'hover'; angle: number; side: Side }
  | { name: 'nestle'; yaw: number; roll: number }
  | { name: 'wiggle'; yaw: number; roll: number }
  | { name: 'pass' }
  | { name: 'trip'; speed: number }
  | { name: 'greet'; side: Side }

  // Grazing: lives/grazing.ts.
  | { name: 'cruise' }
  | { name: 'graze' }
  | { name: 'pause'; yaw: number }

  // In a school: lives/school.ts.
  | { name: 'hold' }
  | { name: 'pick'; speed: number; hasSnapped: boolean }
  /** `size` of the loop it swims, in metres. */
  | { name: 'amble'; size: number }
  | { name: 'dash' };

export type ActivityName = Activity['name'];

/** The activity of this name, with its numbers. */
export type Doing<Name extends ActivityName> = Extract<Activity, { name: Name }>;
