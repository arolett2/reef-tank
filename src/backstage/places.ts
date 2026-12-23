// Where a step looks from: outside the tank, in front of it, or leaning in on a coral.
import * as THREE from 'three/webgpu';
import type { CoralId } from '../coral/species';
import type { Orbit } from './orbit';
import type { CloseUp, Step } from './step';
import type { World } from './world';

type Seat = Pick<Step, 'seat' | 'close'>;

export function buildPlaces({ lean, tank }: World, orbit: Orbit) {
  let present: Seat = { seat: 'front' };

  /** Lean in on the first coral of this species. A tank without one is shown whole. */
  const lookAt = (coral: CoralId, close?: CloseUp) => {
    const spot = lean.spots.find(({ kind }) => kind === coral);
    if (!spot) lean.home();
    else lean.focus(close ? { ...spot, close: close.distance, fov: close.fov } : spot);
  };

  /** Swing the outside camera back to the front of the tank and hand over to the visitor's own. */
  const swingToFront = (then: () => void) => {
    const { eye, target, fov } = tank.views.wide;
    orbit.returnTo(new THREE.Vector3(...eye), new THREE.Vector3(...target), fov, () => {
      lean.jump(eye, target, fov);
      lean.enabled = true;
      then();
    });
  };

  const sitDown = () => {
    const { seat, close } = present;
    if (seat === 'front' || seat === 'outside') lean.home();
    else lookAt(seat, close);
  };

  return {
    lookAt,
    /** Go to where this step looks from. */
    take(place: Seat) {
      present = place;
      if (place.seat === 'outside') {
        lean.enabled = false;
        orbit.leaveSeat();
      } else if (orbit.active) swingToFront(sitDown);
      else sitDown();
    },
    /** Go back there after a look elsewhere. */
    sitDown,
    /** The whole tank from the front, wherever the camera is now. */
    leave() {
      lean.home();
      if (orbit.active) swingToFront(() => {});
    },
  };
}
