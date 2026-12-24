// Plants the corals of a tank: loads every species once, and seats the colonies on the finished rock.
import * as THREE from 'three/webgpu';
import type { Reef } from '../scene/aquascape';
import type { Frame, Spot, TankContext } from '../scene/part';
import { CORALS, type CoralId, type CoralPlace } from './species';
import type { Colony, CoralModel, CoralSpecies } from './species/species';

/** Plants one colony, and heaps the sand against it if it stands on the sand. */
async function plantOne(model: CoralModel, reef: Reef, place: CoralPlace) {
  const { x, z, turn, scale, sink, lean } = place;
  const seat = reef.seat(x, z, turn, lean, sink * scale);
  const colony = await model.plant(seat, scale, reef.under(seat.at.y));
  const { sandDrift } = CORALS[place.species] as CoralSpecies;
  if (sandDrift) reef.bank([colony.object], sandDrift);
  return colony;
}

const spotOf = ({ species, name, close }: CoralPlace, { centre, radius }: Colony): Spot => ({
  kind: species,
  name: name ?? CORALS[species].name,
  at: centre,
  radius,
  close: close ?? CORALS[species].close,
});

/** The species of a tank, ready to plant. */
type CoralModels = ReadonlyMap<CoralId, CoralModel>;

/** Loads every species that stands in one of `places`. */
export async function loadCorals(context: TankContext, places: readonly CoralPlace[]): Promise<CoralModels> {
  const ids = [...new Set(places.map(({ species }) => species))];
  return new Map(await Promise.all(ids.map(async (id) => [id, await CORALS[id].load(context)] as const)));
}

/**
 * Plants all corals on the reef. `colonies` and `spots` are in the order of `places`; the colonies
 * are planted in that order too, because each one's sand is there for the next.
 */
export async function plantCorals(models: CoralModels, reef: Reef, places: readonly CoralPlace[]) {
  const object = new THREE.Group();
  const colonies: Colony[] = [];
  for (const place of places) {
    const colony = await plantOne(models.get(place.species)!, reef, place);
    object.add(colony.object);
    colonies.push(colony);
  }
  return {
    object,
    colonies,
    solids: colonies.flatMap((colony) => colony.solids),
    spots: places.map((place, i) => spotOf(place, colonies[i])),
    update(frame: Frame) {
      for (const colony of colonies) colony.update?.(frame);
    },
    seenFrom(camera: THREE.PerspectiveCamera) {
      for (const colony of colonies) colony.seenFrom?.(camera);
    },
  };
}
