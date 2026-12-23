// The small interface that everything in the tank shares, and what a part is given to build itself.
import type * as THREE from 'three/webgpu';
import type { ReefLights } from '../render/water';
import type { TankSize } from '../tank';

/** Centre x, y, z and radius, in metres. */
export type Ball = [number, number, number, number];

/** Something a visitor can lean in on. */
export interface Spot {
  /** Key of the species in its list, such as 'torch' or 'tang'. The tour finds spots by it. */
  kind: string;
  /** Shown on screen. */
  name: string;
  at: THREE.Vector3;
  radius: number;
  /** How near the eye comes: metres in front of the glass. */
  close: number;
  /** How narrow to look, in degrees. */
  fov?: number;
  /** For fish: where it is now. */
  moving?: () => THREE.Vector3;
}

/** What a part may use while it is built. */
export interface TankContext {
  size: TankSize;
  renderer: THREE.WebGPURenderer;
  lights: ReefLights;
  /** Tank time of the first picture, in seconds. */
  startTime: number;
}

/** One moment, the same for every part. */
export interface Frame {
  renderer: THREE.WebGPURenderer;
  /** Tank time in seconds. */
  time: number;
  /**
   * By how much life moves on in this frame, in seconds; 0 in a still. After a long pause it is less than
   * the time that has passed, so nothing leaps.
   */
  dt: number;
}

export interface ScenePart {
  object: THREE.Object3D;
  /** What fish must steer round. */
  solids?: readonly Ball[];
  spots?: readonly Spot[];
  /** Time has passed. */
  update?(frame: Frame): void;
  /** The eye may have moved: choose the full or the light model. Also called while time stands still. */
  seenFrom?(camera: THREE.PerspectiveCamera): void;
}

/** A coral with tentacles, which fish push aside. One in each tank is the home of the clownfish. */
export interface Host {
  at: THREE.Vector3;
  radius: number;
  /** Height of the tentacle tips. */
  top: number;
  /** Makes room for these balls, given in tank position. */
  part(bodies: readonly Ball[]): void;
}
