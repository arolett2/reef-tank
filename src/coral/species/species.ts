// What makes a coral species, and what a planted colony offers to the rest of the tank. Every
// species is one object of type CoralSpecies in a file of its own; index.ts lists them.
import type * as THREE from 'three/webgpu';
import type { ShaderNode } from '../../render/tsl';
import type { HeightAt, Seat } from '../../scene/aquascape';
import type { Ball, ScenePart, TankContext } from '../../scene/part';

export interface CoralSpecies {
  /** Shown on screen. */
  name: string;
  /** How near the eye comes when leaning in: metres in front of the glass. */
  close: number;
  /** For corals that stand on the sand: how high the sand drifts against them, in metres. */
  sandDrift?: number;
  load(context: TankContext): Promise<CoralModel>;
}

export interface CoralModel {
  /**
   * Puts one colony in the tank. May be called many times. `rockHeight` is the height of the rock
   * around the seat, for corals that lie on it like a mat.
   */
  plant(seat: Seat, scale: number, rockHeight: HeightAt): Promise<Colony>;
}

export interface Colony extends ScenePart {
  /** A ball round it: what you lean in on, and what decides between the two models. */
  centre: THREE.Vector3;
  radius: number;
  solids: Ball[];
  /** For corals that fish can live in. */
  host?: Host;
  /** Bead chains that the tour can draw. */
  tentacles?: {
    /** Bead positions in the coral's own space, one tentacle after another. */
    chain: ShaderNode;
    /** Beads in each tentacle. */
    points: number;
    /** Number of tentacles. */
    count: number;
  };
}

/** A coral as a home for fish. */
export interface Host {
  at: THREE.Vector3;
  radius: number;
  /** Height of the tentacle tips. */
  top: number;
  /** Makes room for these balls, given in tank position. */
  part(bodies: readonly Ball[]): void;
}
