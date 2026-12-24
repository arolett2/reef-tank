// Loads pictures: those that are not part of a model, and the full versions of those that are.
import * as THREE from 'three/webgpu';
import { later } from './detail';
import { fetchFile } from './fetch-file';

/** A picture as models have theirs: the colours as they are in the file, nothing converted. */
async function fetchBitmap(url: string) {
  const file = await (await fetchFile(url)).blob();
  return createImageBitmap(file, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
}

/** Gives a texture another picture, of any size, in place of its own. Materials that use it need no change. */
export function changePicture(texture: THREE.Texture, { source }: Pick<THREE.Texture, 'source'>) {
  texture.dispose(); // a new size needs a new texture on the graphics card
  texture.source = source;
  texture.needsUpdate = true;
}

/** Fetches the full picture for textures that show a small version of it until then. */
export function sharpenLater(textures: readonly THREE.Texture[], url: string) {
  later(url, null, () => fetchBitmap(url)).whenHere((bitmap) => {
    const source = new THREE.TextureSource(bitmap);
    for (const texture of textures) changePicture(texture, { source });
  });
}

async function fetchPicture(url: string) {
  const address = URL.createObjectURL(await (await fetchFile(url)).blob());
  try {
    return await new THREE.TextureLoader().loadAsync(address);
  } catch (cause) {
    throw new Error(`${url} cannot be read`, { cause });
  } finally {
    URL.revokeObjectURL(address);
  }
}

/**
 * The picture at `url` as a texture, for something that is only seen close up. Until it has arrived the
 * texture is one pixel of the colour `until`: red, green and blue from 0 to 255.
 */
export async function loadPicture(url: string, until: readonly [number, number, number]) {
  const pixel = new ImageData(new Uint8ClampedArray([...until, 255]), 1, 1);
  const texture = new THREE.Texture(await createImageBitmap(pixel));
  texture.needsUpdate = true;
  later(url, null, () => fetchPicture(url)).whenHere((full) => changePicture(texture, full));
  return texture;
}
