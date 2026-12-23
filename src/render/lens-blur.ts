/** Depth of field: three's own effect with its second blur pass replaced. */
import * as THREE from 'three/webgpu';
import { convertToTexture, max, mix, uniformArray, uv, vec4 } from 'three/tsl';
import DepthOfFieldNode from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { privatePart } from './three-private';
import { Fn, Loop, type ShaderNode } from './tsl';

/** How much of the brightest tap is mixed into the average. */
const GLINT = 0.12;

/**
 * The stock second pass keeps the brightest of 17 taps, which turns blurred rock and sand into a mosaic
 * of round cells and brightens it. Averaging them, with a little of the brightest left in, blurs
 * smoothly and still lets a glint open into a disc.
 */
class LensBlurNode extends (DepthOfFieldNode as any) {
  static get type() {
    return 'LensBlurNode';
  }
  setup(builder: any) {
    const output = super.setup(builder);
    const kernels = privatePart(this, '_generateKernels').call(this);
    const offsets = uniformArray(kernels.points16) as ShaderNode;
    const blurredOnce = privatePart(this, '_blur64TextureNode');
    const pixel = privatePart(this, '_invSize');
    const discSize = privatePart(this, 'bokehScaleNode');
    const secondPass = privatePart(this, '_blur16Material');
    secondPass.fragmentNode = Fn(() => {
      const here = uv();
      const centre = blurredOnce.sample(here).toVar();
      const sum = centre.rgb.toVar();
      const brightest = centre.rgb.toVar();
      const step = pixel.mul(discSize).mul(centre.a).mul(0.8);
      Loop(16, ({ i }: ShaderNode) => {
        const tap = blurredOnce.sample(here.add(step.mul(offsets.element(i)))).rgb.toVar();
        sum.addAssign(tap);
        brightest.assign(max(brightest, tap));
      });
      // 17 = the centre and 16 taps around it
      return vec4(mix(sum.div(17), brightest, GLINT), centre.a);
    })();
    secondPass.needsUpdate = true;
    return output;
  }
}

/** Blurs `image` away from the focus `distance`; `range` is the depth of the sharp zone, `size` the blur. */
export const lensBlur = (
  image: ShaderNode,
  viewZ: ShaderNode,
  distance: ShaderNode,
  range: ShaderNode,
  size: ShaderNode,
) =>
  new (LensBlurNode as any)(
    (convertToTexture as ShaderNode)(image),
    viewZ,
    distance,
    range,
    size,
  ) as THREE.Node;
