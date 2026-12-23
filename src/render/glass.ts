/**
 * The flat front pane. Water bends light at the glass, so everything in the tank looks closer than it is.
 * Materials made with `InTank` are drawn where they appear to be and lit where they really are.
 */
import * as THREE from 'three/webgpu';
import {
  float,
  cameraPosition,
  cameraViewMatrix,
  mix,
  modelWorldMatrix,
  positionLocal,
  positionPrevious,
  positionWorld,
  renderGroup,
  sub,
  uniform,
  varying,
  vec3,
  vec4,
} from 'three/tsl';
import { stage, swap } from './stage';
import { privatePart } from './three-private';
import { Fn, select, type ShaderNode } from './tsl';

/** Refractive index of sea water. */
export const WATER_N = 1.339;

/**
 * Where a point P under water appears to be, seen by an eye E in air through the flat front pane at
 * z = 0. Solves Snell's law by Newton steps; derivation and error table in docs/m0/RENDERING.md section 5.
 *
 * The letters are those of the derivation: d depth of P behind the pane, e distance of the eye in front
 * of it, r distance between the two along the pane, t tangent of the angle in air, and
 * g = 1 / sqrt(n2 + k t^2), so that t g is the tangent in water.
 */
const seen = Fn(
  ([P, E]: ShaderNode) => {
    const n2 = WATER_N * WATER_N;
    const k = n2 - 1;
    const d = P.z.negate().max(0).toVar();
    const e = E.z.max(1e-3).toVar();
    const r = P.xy.sub(E.xy).length().toVar();
    const t = r.div(e.add(d.div(WATER_N))).toVar();
    for (let i = 0; i < 3; i++) {
      const g = t.mul(t).mul(k).add(n2).inverseSqrt();
      t.subAssign(
        e
          .mul(t)
          .add(d.mul(t).mul(g))
          .sub(r)
          .div(e.add(d.mul(n2).mul(g).mul(g).mul(g))),
      );
    }
    const g = t.mul(t).mul(k).add(n2).inverseSqrt();
    return vec3(P.xy, select(P.z.lessThan(0), d.mul(g).negate(), P.z));
  },
  { P: 'vec3', E: 'vec3', return: 'vec3' },
);
/** Apparent position of the world point P for the eye E. The tour can switch the bending off. */
export const apparentWorld = (P: ShaderNode, E: ShaderNode): ShaderNode => {
  const apparent = seen(P, E);
  return swap('vec3', apparent, mix(P, apparent, stage.bend));
};

/**
 * The same solve on the CPU, for tests and picking: the tangent `t` in air and the apparent depth `z`, from
 * the depth `d`, the distance along the pane `r` and the eye distance `e`.
 */
export function apparentDepth(d: number, r: number, e: number) {
  const n2 = WATER_N ** 2;
  const k = n2 - 1;
  let t = r / (e + d / WATER_N);
  for (let i = 0; i < 3; i++) {
    const g = 1 / Math.sqrt(n2 + k * t * t);
    t -= (e * t + d * t * g - r) / (e + d * n2 * g ** 3);
  }
  return { t, z: d / Math.sqrt(n2 + k * t * t) };
}

/**
 * Mixin: draws a material as seen through the front pane, while lights, shadows and caustics keep the
 * true position. Only for meshes and lines: it replaces the method that gives a sprite its size. A sprite
 * takes a plain material instead, with `apparentWorld` in its `positionNode`.
 */
export const InTank = <T extends new (...a: any[]) => THREE.NodeMaterial>(Base: T) =>
  class extends (Base as any) {
    static get type() {
      return 'InTank' + (Base as any).type;
    }
    get isInTank() {
      return true;
    }
    /**
     * Any node on a material tells three.js to refresh its uniforms every frame. Without one, the mirrors
     * keep the light and haze of the first frame.
     */
    liveNode = float(1);
    setupPositionView() {
      return cameraViewMatrix.mul(
        vec4(apparentWorld((modelWorldMatrix as ShaderNode).mul(positionLocal).xyz, cameraPosition), 1),
      ).xyz;
    }
    setup(builder: any) {
      privatePart(Base.prototype, 'setupPositionView'); // or the method above would replace nothing
      builder.context.positionView = cameraViewMatrix.mul(vec4(positionWorld, 1)).xyz;
      (super.setup as any)(builder);
    }
  } as unknown as T;

/** Screen motion including the bend at the glass; the stock node would smear everything behind it. */
export class TankVelocityNode extends (THREE as any).VelocityNode {
  static get type() {
    return 'TankVelocityNode';
  }
  /** Eye position now and one frame ago, and the present view matrix. */
  eye: ShaderNode;
  previousEye: ShaderNode;
  view: ShaderNode;
  private scratch = new THREE.Matrix4();
  constructor() {
    super();
    const frameUniform = (value: THREE.Vector3 | THREE.Matrix4) =>
      (uniform(value as THREE.Vector3) as ShaderNode).setGroup(renderGroup);
    this.eye = frameUniform(new THREE.Vector3());
    this.previousEye = frameUniform(new THREE.Vector3());
    this.view = frameUniform(new THREE.Matrix4());
  }
  update(frame: any) {
    super.update(frame);
    const self = this as any; // the parent's members are not in its types
    this.view.value.copy(frame.camera.matrixWorldInverse);
    this.eye.value.setFromMatrixPosition(frame.camera.matrixWorld);
    this.previousEye.value.setFromMatrixPosition(
      this.scratch.copy(self.previousCameraViewMatrix.value).invert(),
    );
  }
  setup(builder: any) {
    const self = this as any;
    const appear = builder.material.isInTank ? apparentWorld : (P: ShaderNode) => P;
    const now = (modelWorldMatrix as ShaderNode).mul(positionLocal).xyz;
    const before = self.previousModelWorldMatrix.mul(vec4(positionPrevious as ShaderNode, 1)).xyz;
    const clipNow: ShaderNode = varying(
      self.currentProjectionMatrix.mul(this.view).mul(vec4(appear(now, this.eye), 1)),
    );
    const clipBefore: ShaderNode = varying(
      self.previousProjectionMatrix
        .mul(self.previousCameraViewMatrix)
        .mul(vec4(appear(before, this.previousEye), 1)),
    );
    return sub(clipNow.xy.div(clipNow.w), clipBefore.xy.div(clipBefore.w));
  }
}
