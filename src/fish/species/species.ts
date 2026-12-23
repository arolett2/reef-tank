// What makes a fish species: how its body moves, how it lives and how it looks. Every species is
// one object of type FishSpecies in a file of its own; index.ts lists them.
import type { ShaderNode } from '../../render/tsl';
import type { Vec3 } from '../../tank';
import type { Fish } from '../fish';
import type { Mind } from '../mind';

export interface FishSpecies {
  /** Shown on screen. */
  name: string;
  /** Files assets/fish/<model>.glb, .json and -cornea.glb. Two species may share a model. */
  model: string;
  /** How near the eye comes when following it: metres in front of the glass. */
  close: number;
  body: Body;
  habits: Habits;
  /** An ordinary moment, when it is not fleeing, sleeping or eating. */
  day(mind: Mind, fish: Fish): void;
  look: Look;
}

/**
 * How the body moves. Speeds are in body lengths per second, angles in radians, distances in
 * metres unless said otherwise.
 */
export interface Body {
  /** Usual speeds: calm, in a hurry, and fleeing. */
  cruise: number;
  hurry: number;
  burst: number;
  /** Speed of the dash for a flake, and while chewing. */
  dash: number;
  chewing: number;
  /** Side fins, in beats per second: at rest, how many more for every unit of speed, and the most. */
  sideFinBeat: { atRest: number; perSpeed: number; max: number };
  /** Half the angle a side fin swings through. */
  sweep: number;
  /** True if the two side fins beat in turn at low speed, not together. */
  alternate: boolean;
  /** Speeds at which the tail starts to work and is in full use. */
  tail: [number, number];
  /** Time constant of slowing down in a glide, in seconds. */
  coast: number;
  /** Share of travel spent gliding. */
  glide: number;
  /** Largest body bend, bank in a turn, and climb or dive angle. */
  bend: number;
  bank: number;
  pitch: number;
  /**
   * How much further it tilts for a goal right above or below, as a share of `pitch`. On its way to
   * bed `pitch` is multiplied by `bedTilt`, and `bedExtra` takes the place of `steepExtra`.
   */
  steepExtra: number;
  bedTilt: number;
  bedExtra: number;
  /** How far it wanders off a straight course. */
  weave: number;
  /** The tail never quite rests, as in clownfish. */
  waddles: boolean;
  /** Share of the water's movement the fish gives in to. */
  surge: number;
  /** Distance it likes to keep from rock and from the glass. */
  clear: number;
  wall: number;
  /** Radius of the body as a share of its length. */
  girth: number;
  /** How wide it pushes tentacles aside, as a multiple of its girth. */
  parts: number;
}

export interface Habits {
  /** Where it belongs: in the host coral, at a nook in the rock, or in a school. */
  home: 'coral' | 'rock' | 'school';
  /** Shortest and longest delay before it notices food, in seconds. */
  notice: [number, number];
  /** Fewest and most flakes eaten at one feeding. */
  appetite: [number, number];
  /** Share of bites it carries home, for fish that live in the coral. */
  carriesHome?: number;
  /** Stays this far below the surface when it can choose a flake, in metres. */
  surfaceShy?: number;
  /** Earliest and latest bedtime, in seconds after the light goes out. */
  bedtime: [number, number];
  /** Room it wants round its bed, in metres, and how it leans there, in radians. */
  bedGap: number;
  bedRoll: number;
  /** Side fins while asleep: a fixed beat per second, or a multiple of the usual one. */
  asleepBeat?: number;
  asleepFanning?: number;
}

/** Colour of the shine by viewing angle, from facing the eye to tilted away. */
interface Sheen {
  facing: string;
  tilted: string;
  strength: number;
  /** Roughness of the narrower of its two lobes. */
  roughness: number;
}

/** How it answers light. */
export interface Look {
  /** Length of the swimming wave, in body lengths. */
  wave: number;
  /** Swing of the tail, as a multiple of the average fish; the nose is left alone. */
  curl: number;
  /** How much light the fins let through, as a multiple of the model's own translucency. */
  translucency: number;
  /** How clear the fin membranes are: 0 leaves them solid. */
  clearness: number;
  sheen: Sheen;
  /** How much the platelets under the skin lean at random, from one patch to the next. */
  plateletTilt: number;
  /** Size of one scale, in body lengths. */
  scalePitch: number;
  normalStrength: number;
  /** How far light creeps round the body past the edge of the lit side. */
  wrap: number;
  /** Light wandering inside the flesh, which lifts the shaded side. */
  fill: number;
  /** How much lamp light reaches a flank that is turned away. */
  flankLight: number;
  /** Tint of the light inside the flesh. */
  fleshTint?: Vec3;
  /** Colour of its goal lines in the tour. */
  mark: Vec3;
  /** Changes the colour from the picture. Without it the fish only gets a little darker at night. */
  skin?(parts: SkinParts): ShaderNode;
}

/** What a species' own skin may be made from, at one point of the fish. */
export interface SkinParts {
  /** Colour from the picture, varied a little from fish to fish and patch to patch. */
  base: ShaderNode;
  /** The picture itself. */
  picture: ShaderNode;
  /** x along the body from snout 0 to tail 1, y height, z fin flex, w sideways; in body lengths. */
  at: ShaderNode;
  /** 0 on the body, 1 on the fins. */
  fin: ShaderNode;
  /** 1 on the eye. */
  eye: ShaderNode;
  /** 0 by day, 1 when asleep at night. */
  night: ShaderNode;
  /** Random, 0 to 1, changing smoothly from patch to patch. */
  random: ShaderNode;
}

/** Fish of one species in a tank, as the simulation is given them. */
export interface StockGroup {
  /** Key of the species in its list. */
  kind: string;
  species: FishSpecies;
  lengths: Lengths;
}

/** Total lengths in metres: one for each fish, or a number of fish between two lengths. */
export type Lengths = number[] | { count: number; from: number; to: number };
