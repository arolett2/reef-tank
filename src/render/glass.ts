import * as THREE from 'three/webgpu';
import {
  float,
  Fn as FnT,
  cameraPosition,
  cameraViewMatrix,
  mix,
  modelWorldMatrix,
  positionLocal,
  positionPrevious,
  positionWorld,
  renderGroup,
  select,
  sub,
  uniform,
  varying,
  vec3,
  vec4,
} from 'three/tsl';
import { stage, swap } from './stage';
const Fn = FnT as any;

export const WATER_N = 1.339;

/** Where a point P under water appears to be, seen by an eye E in air through the flat front pane at z = 0.
 *  Solves Snell's law by Newton steps; derivation and error table in docs/m0/RENDERING.md section 5. */
const seen: any = Fn(
  ([P, E]: any) => {
    const n2 = WATER_N * WATER_N,
      k = n2 - 1;
    const d = P.z.negate().max(0).toVar(),
      e = E.z.max(1e-3).toVar(),
      r = P.xy.sub(E.xy).length().toVar();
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
export const apparentWorld = (P: any, E: any): any => {
  const at = seen(P, E);
  return swap('vec3', at, mix(P, at, stage.bend));
};

/** The same solve on the CPU, for tests and picking. */
export function apparentDepth(d: number, r: number, e: number) {
  const n2 = WATER_N ** 2,
    k = n2 - 1;
  let t = r / (e + d / WATER_N);
  for (let i = 0; i < 3; i++) {
    const g = 1 / Math.sqrt(n2 + k * t * t);
    t -= (e * t + d * t * g - r) / (e + d * n2 * g ** 3);
  }
  return { t, z: d / Math.sqrt(n2 + k * t * t) };
}

/** Mixin: draws a material as seen through the front pane, while lights, shadows and caustics keep the true position. */
export const InTank = <T extends new (...a: any[]) => THREE.NodeMaterial>(Base: T) =>
  class extends (Base as any) {
    static get type() {
      return 'InTank' + (Base as any).type;
    }
    get isInTank() {
      return true;
    }
    /** Any node on a material tells three.js to refresh its uniforms every frame. Without one, the mirrors keep the light and haze of the first frame. */
    liveNode = float(1);
    setupPositionView() {
      return cameraViewMatrix.mul(
        vec4(apparentWorld((modelWorldMatrix as any).mul(positionLocal).xyz, cameraPosition), 1),
      ).xyz;
    }
    setup(builder: any) {
      builder.context.positionView = cameraViewMatrix.mul(vec4(positionWorld, 1)).xyz;
      (super.setup as any)(builder);
    }
  } as unknown as T;

/** Screen motion including the bend at the glass; the stock node would smear everything behind it. */
export class TankVelocityNode extends (THREE as any).VelocityNode {
  static get type() {
    return 'TankVelocityNode';
  }
  eye: any;
  previousEye: any;
  view: any;
  private m = new THREE.Matrix4();
  constructor() {
    super();
    const u = (v: any) => (uniform(v) as any).setGroup(renderGroup);
    this.eye = u(new THREE.Vector3());
    this.previousEye = u(new THREE.Vector3());
    this.view = u(new THREE.Matrix4());
  }
  update(frame: any) {
    super.update(frame);
    const s = this as any;
    this.view.value.copy(frame.camera.matrixWorldInverse);
    this.eye.value.setFromMatrixPosition(frame.camera.matrixWorld);
    this.previousEye.value.setFromMatrixPosition(this.m.copy(s.previousCameraViewMatrix.value).invert());
  }
  setup(builder: any) {
    const s = this as any,
      see = builder.material.isInTank ? apparentWorld : (P: any) => P;
    const now = (modelWorldMatrix as any).mul(positionLocal).xyz,
      was = s.previousModelWorldMatrix.mul(vec4(positionPrevious as any, 1)).xyz;
    const a = varying(s.currentProjectionMatrix.mul(this.view).mul(vec4(see(now, this.eye), 1))) as any;
    const b = varying(
      s.previousProjectionMatrix.mul(s.previousCameraViewMatrix).mul(vec4(see(was, this.previousEye), 1)),
    ) as any;
    return sub(a.xy.div(a.w), b.xy.div(b.w));
  }
}
