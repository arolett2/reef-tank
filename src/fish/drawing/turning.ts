// Turning a vector in a shader.
import { cos, cross, dot, float, sin } from 'three/tsl';
import type { ShaderNode } from '../../render/tsl';

/** Turns `vector` about the unit axis `axis` by `angle` (Rodrigues' formula). */
export const turnAbout = (vector: ShaderNode, axis: ShaderNode, angle: ShaderNode): ShaderNode =>
  vector
    .mul(cos(angle))
    .add(cross(axis, vector).mul(sin(angle)))
    .add(axis.mul(dot(axis, vector)).mul(float(1).sub(cos(angle))));

/** Turns `vector` by a unit quaternion. */
export const turnByQuaternion = (vector: ShaderNode, quaternion: ShaderNode): ShaderNode =>
  vector.add(cross(quaternion.xyz, cross(quaternion.xyz, vector).add(vector.mul(quaternion.w))).mul(2));
