// The parts of the running tank that the behind-the-scenes tour is allowed to touch.
import type * as THREE from 'three/webgpu';
import type { LeanIn, Spot } from '../controls';
import type { Mind } from '../fish/mind';
import type { ReefLights } from '../render/water';
import type { Hour } from '../ui';

export interface World {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGPURenderer;
  canvas: HTMLElement;
  /** The visitor's own camera control, switched off while the tour's camera is outside the tank. */
  lean: LeanIn;
  lights: ReefLights;
  night: { value: any };
  post: {
    /** Which working picture is on screen; 0 is the final one. */
    view: { value: any };
    eyeZ: { value: any };
    focus: { blur: { value: any } };
    backstage(open: boolean): void;
  };
  shell: {
    panes: THREE.Mesh[];
    back: THREE.Mesh;
    wall: THREE.Mesh;
    cabinet: THREE.Mesh;
    glass: THREE.Mesh[];
    lamp: THREE.Mesh[];
  };
  reef: { rocks: THREE.Object3D[]; bed: THREE.Object3D[] };
  /** The first entry is the reef itself; the corals follow. */
  corals: any[];
  torch: { mesh: THREE.Mesh; chain: any; count: number; points: number };
  fish: {
    mind: Mind;
    spots: Spot[];
    feed(x: number, z: number): void;
    startle(at: THREE.Vector3): void;
  } | null;
  hardware: THREE.Object3D;
  hour(): Hour;
  setHour(h: Hour): void;
  setNight(k: number): void;
  toggleUI(show: boolean): void;
  /** Keep this many pixels at the right and bottom of the window free of the tank. */
  dock(right: number, bottom: number): void;
  /** Build every graphics program again, with the tour's switches in it. */
  rebuild(): Promise<void>;
}
