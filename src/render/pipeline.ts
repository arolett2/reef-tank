import * as THREE from 'three/webgpu';
import { builtinAOContext, mrt, normalView, packNormalToRGB, pass, sample, screenUV, uniform, unpackRGBToNormal } from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { TankVelocityNode } from './glass';

/** Shadows -> pre-pass -> AO -> main -> temporal AA -> depth of field -> bloom -> tone map (docs/m0/RENDERING.md section 7). */
export function buildPipeline(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, off: Set<string>) {
  const focus = { distance: uniform(1), range: uniform(0.2), blur: uniform(0) };
  const vel: any = new (TankVelocityNode as any)();
  const pre: any = pass(scene, camera);
  pre.transparent = false; pre.setMRT(mrt({ output: packNormalToRGB(normalView), velocity: vel })); pre.getTexture('output').type = THREE.UnsignedByteType;
  const dark = new (THREE as any).Lighting(); dark.enabled = false; pre.lighting = dark;
  const depth = pre.getTextureNode('depth'), normals = sample((u: any) => unpackRGBToNormal(pre.getTextureNode().sample(u)));
  const main: any = pass(scene, camera);
  if (!off.has('ao')) {
    const g: any = ao(depth, normals as any, camera); g.resolutionScale = 0.5; g.radius.value = 0.035; g.useTemporalFiltering = true;
    main.contextNode = builtinAOContext(g.getTextureNode().sample(screenUV).r);
  }
  let image: any = off.has('aa') ? main : traa(main, depth, pre.getTextureNode('velocity'), camera);
  if (!off.has('dof')) image = dof(image, pre.getViewZNode(), focus.distance, focus.range, focus.blur);
  if (!off.has('bloom')) image = image.add(bloom(image, 0.06, 0.35, 1.2));
  const pipe = new THREE.RenderPipeline(renderer);
  pipe.outputNode = image.context({ velocity: vel });
  return { render: () => pipe.render(), focus };
}
