/** Depth of field: three's own effect with its second blur pass replaced. */
import * as THREE from 'three/webgpu';
import { convertToTexture, max, mix, uniformArray, uv, vec4 } from 'three/tsl';
import DepthOfFieldNode from 'three/addons/tsl/display/DepthOfFieldNode.js';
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
    const self = this as any; // the parent's private members are not in its types
    const output = super.setup(builder);
    const offsets = uniformArray(self._generateKernels().points16) as ShaderNode;
    self._blur16Material.fragmentNode = Fn(() => {
      const here = uv();
      const centre = self._blur64TextureNode.sample(here).toVar();
      const sum = centre.rgb.toVar();
      const brightest = centre.rgb.toVar();
      const step = self._invSize.mul(self.bokehScaleNode).mul(centre.a).mul(0.8);
      Loop(16, ({ i }: ShaderNode) => {
        const tap = self._blur64TextureNode.sample(here.add(step.mul(offsets.element(i)))).rgb.toVar();
        sum.addAssign(tap);
        brightest.assign(max(brightest, tap));
      });
      // 17 = the centre and 16 taps around it
      return vec4(mix(sum.div(17), brightest, GLINT), centre.a);
    })();
    self._blur16Material.needsUpdate = true;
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
