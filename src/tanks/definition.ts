// What a tank is made of: one object of type TankDefinition says how big the glass is and what
// stands and swims in it. Every part of the tank defines its own share of it.
import type { CoralPlace } from '../coral/species';
import type { FishGroup } from '../fish/species';
import type { LightId } from '../render/lights';
import type { LampSetup } from '../render/water';
import type { RockPlace } from '../scene/aquascape';
import type { EquipmentPlace } from '../scene/hardware';
import type { TankSize, View } from '../tank';

export interface TankDefinition {
  size: TankSize;
  /** The light to start with, by its key in render/lights.ts. */
  start: LightId;
  lamp: LampSetup;
  /**
   * Which way the water drifts along the tank: 1 to the right, -1 to the left. Tentacles and soft corals
   * lean with it, and a school faces it. A pump that hangs alone on a side pane pushes the water away
   * from it.
   */
  current: 1 | -1;
  /** Order matters: a later rock may lie on an earlier one. */
  rocks: RockPlace[];
  /** The coral the clownfish live in. Every tank needs one. */
  host: CoralPlace;
  corals: CoralPlace[];
  /** Order matters: it decides the random numbers each fish gets. */
  fish: FishGroup[];
  equipment: EquipmentPlace[];
  /**
   * `wide` is the opening view; the others are for screenshots (?view=name). One that shows a coral
   * is named after its species, such as `torch` or `torch-close`.
   */
  views: { wide: View; [name: string]: View };
}
