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

/** Shadows -> pre-pass -> AO -> main -> temporal AA -> depth of field -> bloom -> tone map (docs/m0/RENDERING.md section 7). */
export function buildPipeline(
  renderer: THREE.WebGPURenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  off: Set<string>,
  eye: any,
  ripples = new THREE.Texture(),
) {
  const focus = { distance: uniform(1), range: uniform(0.2), blur: uniform(0) };
  const vel: any = new (TankVelocityNode as any)();
  const pre: any = pass(scene, camera);
  pre.transparent = false;
  pre.setMRT(mrt({ output: packNormalToRGB(normalView), velocity: vel }));
  pre.getTexture('output').type = THREE.UnsignedByteType;
  pre.getTexture('velocity').type = THREE.HalfFloatType; // movement has a sign and is often tiny: bytes would drop anything going left, down or slowly
  const dark = new (THREE as any).Lighting();
  dark.enabled = false;
  pre.lighting = dark;
  const depth = pre.getTextureNode('depth'),
    normals = sample((u: any) => unpackRGBToNormal(pre.getTextureNode().sample(u)));
  const main: any = pass(scene, camera);
  let crevice: any = float(1);
  if (!off.has('ao')) {
    const g: any = ao(depth, normals as any, camera);
    g.resolutionScale = 0.5;
    g.radius.value = 0.035;
    g.useTemporalFiltering = true;
    crevice = g.getTextureNode().sample(screenUV).r;
    main.contextNode = builtinAOContext(swap('float', crevice, mix(float(1), crevice, on('shade'))));
  }
  const steady: any = off.has('aa') ? main : traa(main, depth, pre.getTextureNode('velocity'), camera);
  let image: any = steady;
  if (!off.has('dof')) image = lensBlur(image, pre.getViewZNode(), focus.distance, focus.range, focus.blur);
  if (!off.has('bloom')) image = image.add(bloom(image, 0.06, 0.35, 1.2));
  // AgX flattens colour on purpose; this puts back the saturation and contrast a camera's standard profile would add.
  const develop = (image: any) => {
    const rgb = image.rgb.mul(eye).toVar(),
      grey = luminance(rgb),
      rich = max(mix(vec3(grey), rgb, 1.28), 0);
    // AgX also turns strong yellow to cream. A camera profile holds it: on the finished picture, take blue out where red and green both exceed it. Greys and blues are untouched.
    const shown = (renderOutput(vec4(rich.mul(1.12).pow(1.12), 1)) as any).toVar(),
      yellow = max(min(shown.r, shown.g).sub(shown.b), 0);
    return vec4(shown.rg, max(shown.b.sub(yellow.mul(0.52)), 0), 1);
  };
  const pipe = new THREE.RenderPipeline(renderer);
  (pipe as any).outputColorTransform = false;
  const finished = develop(image).context({ velocity: vel });
  pipe.outputNode = finished;

  // Behind the scenes: the same steps, but each can be left out, and the pictures the computer makes on the way can be shown.
  const view = uniform(0),
    eyeZ = uniform(1);
  let taken: any = null;
  const takeApart = () => {
    const base = mix(main, steady, onScreen('smooth')) as any;
    let soft = off.has('dof')
      ? base
      : (lensBlur(base, pre.getViewZNode(), focus.distance, focus.range, focus.blur) as any);
    if (!off.has('bloom')) soft = soft.add(bloom(soft, 0.06, 0.35, 1.2));
    const lit = mix(base, soft, onScreen('lens')) as any,
      plain = sRGBTransferOETF(lit.rgb.mul(eye).clamp(0, 1)) as any,
      picture = mix(plain, develop(lit).rgb, onScreen('grade')) as any;
    const far = (pre.getViewZNode() as any).negate().sub(eyeZ).div(0.46),
      move = (pre.getTextureNode('velocity') as any).xy.mul(260),
      strip = (screenUV as any).mul(vec2(1.06, 1.24)).sub(vec2(0.03, 0.12)).toVar(),
      inside = strip.x.min(strip.y).greaterThan(0).and(strip.x.max(strip.y).lessThan(1));
    const views: any[] = [
      picture,
      (vec3 as any)(smoothstep(1, 0, far)),
      pre.getTextureNode().rgb,
      (vec3 as any)(crevice),
      (vec3(1, 0.55, 0.25) as any)
        .mul(move.abs().x.max(move.abs().y).clamp(0, 1))
        .add(vec3(0.02, 0.05, 0.09)),
      (texture(ripples, strip.clamp(0, 1)) as any).rgb.mul(0.28).mul(select(inside, 1, 0)),
    ];
    const chosen = views.slice(1).reduce((a: any, v: any, i) => select(view.equal(i + 1), v, a), picture);
    return ((vec4 as any)(select((screenUV as any).x.lessThan(split), picture, chosen), 1) as any).context({
      velocity: vel,
    });
  };
  const backstage = (open: boolean) => {
    pipe.outputNode = open ? (taken ??= takeApart()) : finished;
    pipe.needsUpdate = true;
  };
  return { render: () => pipe.render(), focus, view, eyeZ, backstage };
}
