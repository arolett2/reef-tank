// Normals and tangents of a packed model.
import * as THREE from 'three/webgpu';

/**
 * tools/pack.mjs sends normals and tangents as whole numbers. This turns them back into plain floats of
 * length 1, as in the original models, so nothing else has to know.
 */
export function unpackDirections(geometry: THREE.BufferGeometry) {
  for (const name of ['normal', 'tangent']) {
    const packed = geometry.attributes[name];
    if (!packed?.normalized) continue;
    const { count, itemSize } = packed;
    const isSpread = packed instanceof THREE.InterleavedBufferAttribute;
    const from = isSpread ? packed.data.array : packed.array;
    const stride = isSpread ? packed.data.stride : itemSize;
    const floats = new Float32Array(count * itemSize);
    for (let i = 0; i < count; i++) {
      const [x, y, z] = [from[i * stride], from[i * stride + 1], from[i * stride + 2]];
      const length = Math.hypot(x, y, z);
      floats[i * itemSize] = x / length;
      floats[i * itemSize + 1] = y / length;
      floats[i * itemSize + 2] = z / length;
      if (itemSize === 4) floats[i * itemSize + 3] = Math.sign(from[i * stride + 3]);
    }
    geometry.setAttribute(name, new THREE.BufferAttribute(floats, itemSize));
  }
}
