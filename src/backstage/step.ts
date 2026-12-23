// What a step of the tour is made of: its text, where it looks from, and its controls. words.ts holds the
// steps themselves, widgets.ts turns the controls into buttons and sliders, actions.ts makes them work.
import type { CoralId } from '../coral/species';
import type { WorkingPicture } from '../render/pipeline';
import type { Hour } from '../render/reef-light';
import type { Layer } from '../render/stage';

/** How to lean in on a coral when the usual way is too far off. */
export interface CloseUp {
  /** Eye distance from the glass, in metres. */
  distance: number;
  /** Angle of view, in degrees. */
  fov: number;
}

export interface Step {
  /** Also the end of its address: #behind-the-scenes-<id>. */
  id: string;
  /** Short name for the tab. */
  name: string;
  title: string;
  /** Paragraphs, as HTML. */
  text: string[];
  controls: Control[];
  /** What to try, as HTML. */
  look: string;
  /** Source files to read, each with what is in it. */
  code: [file: string, what: string][];
  /** Where to look from. A tank without this coral is shown whole, as from `front`. */
  seat: 'outside' | 'front' | CoralId;
  /** For a seat at a coral. */
  close?: CloseUp;
  /** Layers that differ from the finished tank. */
  base: Partial<Record<Layer, number>>;
  /** Whether the surface and side panes mirror; yes if left out. */
  mirrors?: boolean;
  /** Where the before/after line starts; none if this step has no use for it. */
  wipe?: number;
}

/** The values each choice offers. */
export interface ChoiceValues {
  surface: 'facets' | 'edges' | 'clay';
  copy: 'full' | 'light';
  hour: Hour;
  where: CoralId;
  view: WorkingPicture;
}
export type ChoiceId = keyof ChoiceValues;
export type SliderId = 'apart' | 'cups' | 'polyps' | 'tentacles' | 'swim' | 'waves' | 'build';
export type SwitchId = 'seat' | 'labels' | 'map' | 'balls' | 'goals' | 'moods' | 'slow';
export type ButtonId = 'feed' | 'startle' | 'play';

/** Every control that needs an action of its own. */
export type ControlId = ChoiceId | SliderId | SwitchId | ButtonId;

/** What each control does. TypeScript complains here when an id has no action. */
export type Actions = Record<SliderId, (amount: number) => void> &
  Record<SwitchId, (on: boolean) => void> &
  Record<ButtonId, () => void> & { [Id in ChoiceId]: (value: ChoiceValues[Id]) => void };

/** Something a switch of kind `layer` can turn off. */
export type LayerSwitch = Layer | 'mirrors';

/** A switch for one layer of the picture. It works without an action. */
export interface LayerControl {
  kind: 'layer';
  layer: LayerSwitch;
  label: string;
  note: string;
}

export interface ChoiceControl<Id extends ChoiceId> {
  kind: 'choice';
  id: Id;
  label: string;
  options: [value: ChoiceValues[Id], label: string, note?: string][];
  start: ChoiceValues[Id];
}

export interface SliderControl {
  kind: 'slider';
  id: SliderId;
  label: string;
  /** What stands at its left and right end. */
  ends: [string, string];
  min: number;
  max: number;
  start: number;
  /** Number of equal steps from end to end; without it the slider moves freely. */
  steps?: number;
  /** The coral to look at while it moves: the one that shows the effect best. */
  coral?: CoralId;
}

export interface SwitchControl {
  kind: 'switch';
  id: SwitchId;
  label: string;
  note?: string;
  start: boolean;
}

export interface ButtonControl {
  kind: 'button';
  id: ButtonId;
  label: string;
}

/** One control in the panel. */
export type Control =
  | LayerControl
  | { [Id in ChoiceId]: ChoiceControl<Id> }[ChoiceId]
  | SliderControl
  | SwitchControl
  | ButtonControl;
