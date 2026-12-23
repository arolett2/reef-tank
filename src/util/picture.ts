// Loads one picture that is not part of a model.
import * as THREE from 'three/webgpu';

/** The picture at `url` as a texture. If it cannot be read, the error names the file. */
export async function loadPicture(url: string) {
  try {
    return await new THREE.TextureLoader().loadAsync(url);
  } catch (cause) {
    throw new Error(`${url} is missing or cannot be read`, { cause });
  }
}
