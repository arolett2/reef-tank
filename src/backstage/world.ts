// The parts of the running tank that the behind-the-scenes tour is allowed to touch.
import type * as THREE from 'three/webgpu';
import type { LeanIn } from '../controls';
import type { Colony } from '../coral/species/species';
import type { FishPart } from '../fish/drawing/load-fish';
import type { buildPipeline } from '../render/pipeline';
import type { LightId } from '../render/lights';
import type { Reef } from '../scene/aquascape';
import type { ShellParts } from '../scene/shell';
import type { TankDefinition } from '../tanks/definition';

export interface World {
  tank: TankDefinition;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGPURenderer;
  canvas: HTMLElement;
  /** The visitor's own camera control, switched off while the tour's camera is outside the tank. */
  lean: LeanIn;
  post: ReturnType<typeof buildPipeline>;
  shell: ShellParts;
  reef: Reef;
  /** The coral that the clownfish live in; it is not among `corals`. */
  host: Colony;
  corals: readonly Colony[];
  /** Null when the page was opened without fish. */
  fish: FishPart | null;
  hardware: THREE.Object3D;
  light(): LightId;
  /** Fades the lamps to this light and tells everything alive in the tank. */
  setLight(light: LightId): void;
  toggleUI(show: boolean): void;
  /** The button that opens the tour. Null when the page has no buttons. */
  openButton: HTMLElement | null;
  /** Keep this many pixels at the right and bottom of the window free of the tank. */
  dock(right: number, bottom: number): void;
  /** Build every graphics program again, with the tour's switches in it. */
  rebuild(): Promise<void>;
}
