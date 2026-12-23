/**
 * What the eye is close enough to see. Cups and polyps are drawn by the thousand, but only those in
 * view and near the lens; this finds them. All of it happens in the coral's own space, where the
 * baked positions are.
 */
import * as THREE from 'three/webgpu';
import { density } from '../render/density';

/** Things this far outside the view still count as seen, in metres: they have a width. */
const MARGIN = 0.004;
/** The view cone is this much wider than the picture, in radians, and never wider than WIDEST. */
const WIDENED = 0.06;
const WIDEST = 1.4;
/** How far the view may change, in metres or the like, before the lists are made again. */
const NOTICEABLE = 0.003;

/** Half the height of the picture at a distance of 1. */
const halfHeight = (camera: THREE.PerspectiveCamera) => Math.tan((camera.fov * Math.PI) / 360);

/**
 * Cosine of half the angle of a cone around the whole picture. It is a little wider than the picture,
 * because water magnifies what is near the edge; the glass bends rays inwards, never out.
 */
const cosOfCone = (camera: THREE.PerspectiveCamera) =>
  Math.cos(Math.min(Math.atan(halfHeight(camera) * Math.hypot(1, camera.aspect)) + WIDENED, WIDEST));

/** Distance at which something `size` metres wide covers this many pixels. */
export const distanceAtPixels = (camera: THREE.PerspectiveCamera, size: number, pixels: number) =>
  (size * innerHeight * density()) / (2 * halfHeight(camera) * pixels);

/** Follows the eye for one coral. */
export class NearView {
  /** The eye and where it looks, in the coral's space. */
  private readonly eye = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();
  private cosHalf = 1;
  /** Size of the coral: metres in the tank for each metre in its own space, the same for x, y and z. */
  private readonly scale = new THREE.Vector3(1, 1, 1);
  private readonly toLocal = new THREE.Matrix4();
  private readonly view = new THREE.Vector4();
  private readonly lastView = new THREE.Vector4();
  private readonly difference = new THREE.Vector4();

  constructor(private readonly coral: THREE.Object3D) {
    this.forget();
  }

  /** Makes the next `follow` report a change, however little the camera has moved. */
  forget() {
    this.lastView.set(1e9, 0, 0, 0);
  }

  /** Takes over the camera's place. True once it has moved, turned or zoomed enough to look again. */
  follow(camera: THREE.PerspectiveCamera) {
    const { eye, direction, toLocal, view, lastView, difference } = this;
    toLocal.copy(this.coral.matrixWorld).invert();
    eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(toLocal);
    camera.getWorldDirection(direction).transformDirection(toLocal);
    // One point for all three: 20 cm ahead of the eye, and the lens as a fourth number.
    view.set(
      eye.x + direction.x * 0.2,
      eye.y + direction.y * 0.2,
      eye.z + direction.z * 0.2,
      camera.fov * 0.002,
    );
    if (difference.copy(lastView).sub(view).length() < NOTICEABLE) return false;
    lastView.copy(view);
    this.cosHalf = cosOfCone(camera);
    this.scale.setFromMatrixScale(this.coral.matrixWorld);
    return true;
  }

  /** A distance in the tank as it is in the coral's own space. */
  inCoral(metres: number) {
    return metres / this.scale.x;
  }

  /**
   * Distance from the eye to one thing on the coral, or Infinity if it cannot be seen. `rows` holds
   * its position at `at` and the direction it faces at `at + 4`. `turnedAway` is how far it may face
   * away and still show, as a cosine: 0 is edge-on, -1 is straight away.
   */
  distanceTo(rows: Float32Array, at: number, turnedAway: number) {
    const { eye, direction, cosHalf } = this;
    const x = eye.x - rows[at];
    const y = eye.y - rows[at + 1];
    const z = eye.z - rows[at + 2];
    const distance = Math.sqrt(x * x + y * y + z * z);
    const facing = x * rows[at + 4] + y * rows[at + 5] + z * rows[at + 6];
    const ahead = -(x * direction.x + y * direction.y + z * direction.z);
    if (facing < turnedAway * distance || ahead < cosHalf * distance - MARGIN) return Infinity;
    return distance;
  }
}
