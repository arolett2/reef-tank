// All the passes that turn the scene into the finished picture. The first ones feed each other and are
// plain code; the steps after them are a list, `finishing`, which is the place to add one.
import * as THREE from 'three/webgpu';
import {
  builtinAOContext,
  float,
  luminance,
  max,
  min,
  mix,
  renderOutput,
  sRGBTransferOETF,
  smoothstep,
  texture,
  vec2,
  vec3,
  vec4,
  mrt,
  normalView,
  packNormalToRGB,
  pass,
  sample,
  screenUV,
  uniform,
  unpackRGBToNormal,
} from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { TankVelocityNode } from './glass';
import { lensBlur } from './lens-blur';
import { on, onScreen, split, swap, type Layer } from './stage';
import { select, type ShaderNode } from './tsl';

/** One step that finishes the picture, once its edges are steady. */
interface PictureStep {
  /** The tour's switch for it; without one it is always on. */
  layer?: Layer;
  apply(image: ShaderNode): ShaderNode;
  /** What stands in while it is switched off; the image itself if left out. */
  without?(image: ShaderNode): ShaderNode;
}

/** What the tour can show on the screen: the final picture, or one the computer makes on the way. */
const WORKING_PICTURES = ['final', 'distance', 'direction', 'crevices', 'movement', 'ripples'] as const;
export type WorkingPicture = (typeof WORKING_PICTURES)[number];

/** Depth of the water, in metres, over which the `distance` picture fades from white to black. */
const DISTANCE_SHOWN = 0.46;

/** Normals, screen motion and depth, drawn before the lit picture because later steps need them. */
function createPrePass(scene: THREE.Scene, camera: THREE.Camera, velocity: ShaderNode): ShaderNode {
  const prePass: ShaderNode = pass(scene, camera);
  prePass.transparent = false;
  prePass.setMRT(mrt({ output: packNormalToRGB(normalView), velocity }));
  prePass.getTexture('output').type = THREE.UnsignedByteType;
  // Movement has a sign and is often tiny: bytes would drop anything going left, down or slowly.
  prePass.getTexture('velocity').type = THREE.HalfFloatType;
  const noLighting = new (THREE as any).Lighting();
  noLighting.enabled = false;
  prePass.lighting = noLighting;
  return prePass;
}

/**
 * Develops the lit picture like a photograph: eye adaptation, contrast and tone map.
 * AgX flattens colour on purpose; this puts back the saturation and contrast a camera's standard profile
 * would add.
 */
function develop(image: ShaderNode, eye: ShaderNode) {
  const rgb = image.rgb.mul(eye).toVar();
  const grey = luminance(rgb);
  const rich = max(mix(vec3(grey), rgb, 1.28), 0);
  // AgX also turns strong yellow to cream. A camera profile holds it: on the finished picture, take blue
  // out where red and green both exceed it. Greys and blues are untouched.
  const shown = (renderOutput(vec4(rich.mul(1.12).pow(1.12), 1)) as any).toVar();
  const yellow = max(min(shown.r, shown.g).sub(shown.b), 0);
  return vec4(shown.rg, max(shown.b.sub(yellow.mul(0.52)), 0), 1);
}

/** The bare conversion to screen colours, in place of `develop`: bright light is simply cut off. */
const undeveloped = (image: ShaderNode, eye: ShaderNode): ShaderNode =>
  vec4(sRGBTransferOETF(image.rgb.mul(eye).clamp(0, 1)) as ShaderNode, 1);

/** The pictures the computer makes on the way, as colours to look at. `eyeZ` is the eye's distance. */
function workingPictures(
  prePass: ShaderNode,
  crevice: ShaderNode,
  ripples: THREE.Texture,
  eyeZ: ShaderNode,
): Record<Exclude<WorkingPicture, 'final'>, ShaderNode> {
  const grey = vec3 as ShaderNode; // three's types want three numbers, the shader accepts one
  const far = prePass.getViewZNode().negate().sub(eyeZ).div(DISTANCE_SHOWN);
  const motion = prePass.getTextureNode('velocity').xy.mul(260).abs();
  // the ripple picture, with a margin around it
  const sheet = (screenUV as ShaderNode).mul(vec2(1.06, 1.24)).sub(vec2(0.03, 0.12)).toVar();
  const onSheet = sheet.x.min(sheet.y).greaterThan(0).and(sheet.x.max(sheet.y).lessThan(1));
  const light: ShaderNode = texture(ripples, sheet.clamp(0, 1));
  return {
    distance: grey(smoothstep(1, 0, far)),
    direction: prePass.getTextureNode().rgb,
    crevices: grey(crevice),
    movement: (vec3(1, 0.55, 0.25) as ShaderNode)
      .mul(motion.x.max(motion.y).clamp(0, 1))
      .add(vec3(0.02, 0.05, 0.09)),
    ripples: light.rgb.mul(0.28).mul(select(onSheet, 1, 0)),
  };
}

/** A step as the tour runs it: its switch fades between the image without it and with it. */
function withSwitch({ layer, apply, without }: PictureStep, image: ShaderNode): ShaderNode {
  if (!layer) return apply(image);
  return mix(without ? without(image) : image, apply(image), onScreen(layer));
}

/**
 * The passes that need each other: normals, motion and depth first, then the crevices found from them,
 * then the lit picture, then that picture blended with earlier frames to steady its edges.
 */
function createPasses(
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  off: Set<string>,
  velocity: ShaderNode,
) {
  const prePass = createPrePass(scene, camera, velocity);
  const depth = prePass.getTextureNode('depth');
  const normals = sample((at: ShaderNode) => unpackRGBToNormal(prePass.getTextureNode().sample(at)));

  const mainPass: ShaderNode = pass(scene, camera);
  let crevice: ShaderNode = float(1); // 1 in the open, darker in corners
  if (!off.has('ao')) {
    const occlusion: ShaderNode = ao(depth, normals as ShaderNode, camera);
    occlusion.resolutionScale = 0.5;
    occlusion.radius.value = 0.035; // metres
    occlusion.useTemporalFiltering = true;
    crevice = occlusion.getTextureNode().sample(screenUV).r;
    mainPass.contextNode = builtinAOContext(swap('float', crevice, mix(float(1), crevice, on('shade'))));
  }
  const steady: ShaderNode = off.has('aa')
    ? mainPass
    : traa(mainPass, depth, prePass.getTextureNode('velocity'), camera);
  return { prePass, crevice, mainPass, steady };
}

/**
 * Shadows -> pre-pass -> AO -> main -> temporal AA -> the lens (depth of field, bloom) ->
 * tone map (docs/m0/RENDERING.md section 7).
 *
 * `off` names steps to leave out: ao, aa, dof, bloom. `eye` is the colour adaptation of the lamp setting.
 * `ripples` is the caustics picture, shown only by the tour.
 */
export function buildPipeline(
  renderer: THREE.WebGPURenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  off: Set<string>,
  eye: ShaderNode,
  ripples = new THREE.Texture(),
) {
  const focus = { distance: uniform(1), range: uniform(0.2), blur: uniform(0) };
  const velocity: ShaderNode = new (TankVelocityNode as ShaderNode)();
  const { prePass, crevice, mainPass, steady } = createPasses(scene, camera, off, velocity);

  /** What a camera lens does: blur away from the focus, and light spilling from bright spots. */
  const throughLens = (sharp: ShaderNode): ShaderNode => {
    let image = sharp;
    if (!off.has('dof'))
      image = lensBlur(image, prePass.getViewZNode(), focus.distance, focus.range, focus.blur);
    if (!off.has('bloom')) image = image.add(bloom(image, 0.06, 0.35, 1.2));
    return image;
  };

  /** What happens to the picture from here on, in this order. */
  const finishing: PictureStep[] = [
    { layer: 'lens', apply: throughLens },
    {
      layer: 'grade',
      apply: (image) => develop(image, eye),
      without: (image) => undeveloped(image, eye),
    },
  ];

  const pipeline = new THREE.RenderPipeline(renderer);
  (pipeline as any).outputColorTransform = false; // `develop` has already done it
  const finished = finishing.reduce((image, step) => step.apply(image), steady).context({ velocity });
  pipeline.outputNode = finished;

  // Behind the scenes: the same steps, each with its switch. Right of the before/after line, a picture
  // the computer makes on the way can take the place of the final one.
  const onShow = uniform(0); // which of WORKING_PICTURES
  const eyeZ = uniform(1);
  const takeApart = () => {
    const raw: ShaderNode = mix(mainPass, steady, onScreen('smooth'));
    const picture = finishing.reduce((image, step) => withSwitch(step, image), raw).rgb;
    const others = workingPictures(prePass, crevice, ripples, eyeZ);
    let chosen = picture;
    WORKING_PICTURES.forEach((name, number) => {
      if (name !== 'final') chosen = select(onShow.equal(number), others[name], chosen);
    });
    const isFinishedSide = (screenUV as ShaderNode).x.lessThan(split);
    const output: ShaderNode = vec4(select(isFinishedSide, picture, chosen), 1);
    return output.context({ velocity });
  };

  let takenApart: ShaderNode = null; // built the first time the tour opens
  return {
    render: () => pipeline.render(),
    focus,
    /** Distance of the eye from the glass, for the tour's `distance` picture. */
    eyeZ,
    /** Shows one of the working pictures; only while the tour is open. */
    show(picture: WorkingPicture) {
      onShow.value = WORKING_PICTURES.indexOf(picture);
    },
    /** Changes between the normal picture and the one with the tour's switches. */
    backstage(open: boolean) {
      pipeline.outputNode = open ? (takenApart ??= takeApart()) : finished;
      pipeline.needsUpdate = true;
    },
  };
}
