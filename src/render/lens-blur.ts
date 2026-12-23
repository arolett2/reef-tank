import * as THREE from 'three/webgpu';
import { Fn as FnT, Loop as LoopT, convertToTexture, max, mix, uniformArray, uv, vec4 } from 'three/tsl';
import DepthOfFieldNode from 'three/addons/tsl/display/DepthOfFieldNode.js';
const Fn = FnT as any,
  Loop = LoopT as any;

/** The stock second pass keeps the brightest of 17 taps, which turns blurred rock and sand into a mosaic of round cells and brightens it.
 *  Averaging them, with a little of the brightest left in, blurs smoothly and still lets a glint open into a disc. */
class LensBlurNode extends (DepthOfFieldNode as any) {
  static get type() {
    return 'LensBlurNode';
  }
  setup(builder: any) {
    const s = this as any,
      out = super.setup(builder),
      points = uniformArray(s._generateKernels().points16) as any;
    s._blur16Material.fragmentNode = Fn(() => {
      const here = uv(),
        mid = s._blur64TextureNode.sample(here).toVar(),
        sum = mid.rgb.toVar(),
        top = mid.rgb.toVar(),
        step = s._invSize.mul(s.bokehScaleNode).mul(mid.a).mul(0.8);
      Loop(16, ({ i }: any) => {
        const tap = s._blur64TextureNode.sample(here.add(step.mul(points.element(i)))).rgb.toVar();
        sum.addAssign(tap);
        top.assign(max(top, tap));
      });
      return vec4(mix(sum.div(17), top, 0.12), mid.a);
    })();
    s._blur16Material.needsUpdate = true;
    return out;
  }
}
export const lensBlur = (image: any, viewZ: any, distance: any, range: any, size: any) =>
  new (LensBlurNode as any)((convertToTexture as any)(image), viewZ, distance, range, size) as THREE.Node;
