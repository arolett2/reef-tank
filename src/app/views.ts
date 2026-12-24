// Where the camera is: led by the visitor, or held still for a picture.
import * as THREE from 'three/webgpu';
import { eyeFor, LeanIn, whereIs } from '../controls';
import { density } from '../render/density';
import type { buildPipeline } from '../render/pipeline';
import type { View } from '../tank';
import type { Tank } from './build-tank';
import type { Options } from './options';

/** The steps that turn the scene into the finished picture. */
export type Post = ReturnType<typeof buildPipeline>;
export type Views = ReturnType<typeof buildViews>;

/** The lens starts to blur when the eye is this near the glass, in metres. */
const BLUR_FROM = 1.1;
/** Radius of the blur right at the glass, in pixels of a picture 1440 pixels high. */
const MOST_BLUR = 7;
/** For a spot right behind the pane, `setSpot` stops the eye this far in front of the glass, in metres. */
const NEAREST_SPOT_EYE = 0.06;

/**
 * Builds the camera's controls and opens the first view. `setView` and `setSpot` hold the camera
 * still until the visitor touches it.
 */
export function buildViews({ definition, camera, renderer, spots }: Tank, post: Post, options: Options) {
  const canvas = renderer.domElement;
  const { views } = definition;
  const lean = new LeanIn(camera, canvas, definition.size, views.wide);
  lean.spots.push(...spots);
  let held = options.posed;

  /** Sharp where the camera looks; the blur grows as the eye comes near the glass. */
  const focusLens = () => {
    const near = THREE.MathUtils.smoothstep(BLUR_FROM - lean.eye.z, 0, 1);
    const distance = lean.focusDistance;
    post.focus.distance.value = distance;
    post.focus.range.value = distance * 0.55;
    post.focus.blur.value = (near ** 2 * MOST_BLUR * innerHeight * density()) / 1440;
  };
  /** Goes to a view at once, and sets the lens for it. */
  const place = ({ eye, target, fov }: View) => {
    lean.jump(eye, target, fov);
    focusLens();
  };

  /** Goes to one of the tank's views, by name. */
  const setView = (name: string) => {
    if (!Object.hasOwn(views, name)) {
      console.warn(`This tank has no view "${name}". Known: ${Object.keys(views).join(', ')}.`);
      return;
    }
    held = true;
    place(views[name]);
  };
  /** Looks at a spot, by its number, from `distance` metres in front of it. */
  const setSpot = (index: number, distance = 0.42, fov = 26) => {
    const spot = lean.spots[index];
    if (!spot) {
      console.warn(`This tank has no spot ${index}. The last one is ${lean.spots.length - 1}.`);
      return;
    }
    held = true;
    const at = whereIs(spot);
    const eye = eyeFor(at, Math.max(at.z + distance, NEAREST_SPOT_EYE));
    place({ eye: eye.toArray(), target: at.toArray(), fov });
  };
  /** Follows the visitor for one frame. `seconds` is real time, `time` the tank's. */
  const follow = (seconds: number, time: number) => {
    lean.update(seconds, time);
    focusLens();
  };

  const release = () => {
    held = false;
  };
  canvas.addEventListener('pointerdown', release);
  canvas.addEventListener('wheel', release);
  addEventListener('keydown', release);

  place(views[options.view ?? 'wide']);
  return { lean, place, setView, setSpot, follow, isHeld: () => held };
}
