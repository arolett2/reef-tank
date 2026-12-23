/** All the passes that turn the scene into the finished picture. */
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
  select,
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
import { on, onScreen, split, swap } from './stage';

/** Normals, screen motion and depth, drawn before the lit picture because later steps need them. */
function createPrePass(scene: THREE.Scene, camera: THREE.Camera, velocity: any): any {
  const prePass: any = pass(scene, camera);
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
function develop(image: any, eye: any) {
  const rgb = image.rgb.mul(eye).toVar();
  const grey = luminance(rgb);
  const rich = max(mix(vec3(grey), rgb, 1.28), 0);
  // AgX also turns strong yellow to cream. A camera profile holds it: on the finished picture, take blue
  // out where red and green both exceed it. Greys and blues are untouched.
  const shown = (renderOutput(vec4(rich.mul(1.12).pow(1.12), 1)) as any).toVar();
  const yellow = max(min(shown.r, shown.g).sub(shown.b), 0);
  return vec4(shown.rg, max(shown.b.sub(yellow.mul(0.52)), 0), 1);
}

/** The pictures the computer makes on the way, for the tour: depth, normals, crevices, motion, ripples. */
function intermediateViews(prePass: any, crevice: any, ripples: THREE.Texture, eyeZ: any): any[] {
  const far = (prePass.getViewZNode() as any).negate().sub(eyeZ).div(0.46);
  const motion = (prePass.getTextureNode('velocity') as any).xy.mul(260);
  // the ripple picture, with a margin around it
  const sheet = (screenUV as any).mul(vec2(1.06, 1.24)).sub(vec2(0.03, 0.12)).toVar();
  const onSheet = sheet.x.min(sheet.y).greaterThan(0).and(sheet.x.max(sheet.y).lessThan(1));
  return [
    (vec3 as any)(smoothstep(1, 0, far)),
    prePass.getTextureNode().rgb,
    (vec3 as any)(crevice),
    (vec3(1, 0.55, 0.25) as any)
      .mul(motion.abs().x.max(motion.abs().y).clamp(0, 1))
      .add(vec3(0.02, 0.05, 0.09)),
    (texture(ripples, sheet.clamp(0, 1)) as any).rgb.mul(0.28).mul(select(onSheet, 1, 0)),
  ];
}

/**
 * Shadows -> pre-pass -> AO -> main -> temporal AA -> depth of field -> bloom -> tone map
 * (docs/m0/RENDERING.md section 7).
 *
 * `off` names steps to leave out: ao, aa, dof, bloom. `eye` is the colour adaptation of the lamp setting.
 * `ripples` is the caustics picture, shown only by the tour.
 */
export function buildPipeline(
  renderer: THREE.WebGPURenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  off: Set<string>,
  eye: any,
  ripples = new THREE.Texture(),
) {
  const focus = { distance: uniform(1), range: uniform(0.2), blur: uniform(0) };
  const velocity: any = new (TankVelocityNode as any)();
  const prePass = createPrePass(scene, camera, velocity);
  const depth = prePass.getTextureNode('depth');
  const normals = sample((at: any) => unpackRGBToNormal(prePass.getTextureNode().sample(at)));

  const mainPass: any = pass(scene, camera);
  let crevice: any = float(1); // 1 in the open, darker in corners
  if (!off.has('ao')) {
    const occlusion: any = ao(depth, normals as any, camera);
    occlusion.resolutionScale = 0.5;
    occlusion.radius.value = 0.035; // metres
    occlusion.useTemporalFiltering = true;
    crevice = occlusion.getTextureNode().sample(screenUV).r;
    mainPass.contextNode = builtinAOContext(swap('float', crevice, mix(float(1), crevice, on('shade'))));
  }
  const steady: any = off.has('aa')
    ? mainPass
    : traa(mainPass, depth, prePass.getTextureNode('velocity'), camera);

  /** What a camera lens does: blur away from the focus, and light spilling from bright spots. */
  const throughLens = (sharp: any): any => {
    let image = sharp;
    if (!off.has('dof'))
      image = lensBlur(image, prePass.getViewZNode(), focus.distance, focus.range, focus.blur);
    if (!off.has('bloom')) image = image.add(bloom(image, 0.06, 0.35, 1.2));
    return image;
  };

  const image = throughLens(steady);
  const pipeline = new THREE.RenderPipeline(renderer);
  (pipeline as any).outputColorTransform = false; // `develop` has already done it
  const finished = develop(image, eye).context({ velocity });
  pipeline.outputNode = finished;

  // Behind the scenes: the same steps, but each can be left out, and the pictures the computer makes on
  // the way can be shown.
  const view = uniform(0); // 0 the picture, 1 and up an intermediate view
  const eyeZ = uniform(1);
  const takeApart = () => {
    const base = mix(mainPass, steady, onScreen('smooth')) as any;
    const soft = throughLens(base);
    const lit = mix(base, soft, onScreen('lens')) as any;
    const plain = sRGBTransferOETF(lit.rgb.mul(eye).clamp(0, 1)) as any;
    const picture = mix(plain, develop(lit, eye).rgb, onScreen('grade')) as any;
    const chosen = intermediateViews(prePass, crevice, ripples, eyeZ).reduce(
      (others: any, candidate: any, i) => select(view.equal(i + 1), candidate, others),
      picture,
    );
    return ((vec4 as any)(select((screenUV as any).x.lessThan(split), picture, chosen), 1) as any).context({
      velocity,
    });
  };

  let takenApart: any = null; // built the first time the tour opens
  const backstage = (open: boolean) => {
    pipeline.outputNode = open ? (takenApart ??= takeApart()) : finished;
    pipeline.needsUpdate = true;
  };
  return { render: () => pipeline.render(), focus, view, eyeZ, backstage };
}
