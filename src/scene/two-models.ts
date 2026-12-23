// Switches between the full and the light model of a thing. Close up the visitor sees the full one
// and only the mirrors see the light one; from afar everybody sees the light one.
import * as THREE from 'three/webgpu';
import { EVERYONE, MIRRORS, VIEWER } from '../render/layers';
import { tune } from '../render/stage';
import type { Ball } from './part';

interface Versions {
  /** The full model. Until its own shape has arrived it wears the light one's. */
  near: THREE.Mesh;
  /** The light model. */
  far: THREE.Mesh;
  /** Calls back with the full shape when it has arrived. */
  whenFull(use: (geometry: THREE.BufferGeometry) => void): void;
  /** Metres from the ball round the thing within which the full model is shown. */
  within: number;
}

/**
 * Joins the two versions into one object. Put that object in its place first; `centre` and `radius`,
 * the ball round it, are measured when they are first needed and stay as they are from then on.
 * `seenFrom` picks the version for this camera and says whether it is the full one.
 */
export function twoModels({ near, far, whenFull, within }: Versions) {
  const object = new THREE.Group();
  object.add(near, far);
  for (const mesh of [near, far]) {
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
  }
  near.layers.set(VIEWER);
  whenFull((geometry) => {
    near.geometry = geometry;
  });

  let ball: { centre: THREE.Vector3; radius: number } | null = null;
  const measured = () => {
    if (ball) return ball;
    object.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(far);
    ball = {
      centre: box.getCenter(new THREE.Vector3()),
      radius: box.getSize(new THREE.Vector3()).length() / 2,
    };
    return ball;
  };

  return {
    object,
    get centre() {
      return measured().centre;
    },
    get radius() {
      return measured().radius;
    },
    seenFrom(camera: THREE.PerspectiveCamera): boolean {
      const { centre, radius } = measured();
      const full = !tune.light && camera.position.distanceTo(centre) < radius + within;
      near.visible = full;
      far.layers.set(full ? MIRRORS : EVERYONE);
      return full;
    },
  };
}

/** Balls given in an object's own space, as they lie in the tank. `scale` is the object's size. */
export function toTank(object: THREE.Object3D, balls: readonly Ball[], scale = 1): Ball[] {
  object.updateWorldMatrix(true, false);
  return balls.map(([x, y, z, radius]) => {
    const centre = object.localToWorld(new THREE.Vector3(x, y, z));
    return [centre.x, centre.y, centre.z, radius * scale];
  });
}
