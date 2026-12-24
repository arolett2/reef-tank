// Finds what lies straight below a point. three.js would test every triangle of every rock for each
// question, and laying the soft corals on the rocks asks thousands of them.
import * as THREE from 'three/webgpu';

/** Width of a cell of the index, in metres. */
const CELL = 0.01;
/** How far a triangle reaches into the cells beside it, against rounding. */
const MARGIN = 1e-6;
const DOWN = new THREE.Vector3(0, -1, 0);

export interface Below {
  point: THREE.Vector3;
  /** Of the triangle that was hit, in the tank. */
  normal: THREE.Vector3;
}

const cellOf = (metres: number) => Math.floor(metres / CELL);
/** One number for a cell. A tank is far less than 40 m wide. */
const keyOf = (column: number, row: number) => (column + 2048) * 4096 + row + 2048;

/**
 * Sorts the triangles of a mesh by the cells they lie over. The heights are read anew for every question,
 * so points may move up and down later, but not sideways.
 */
function indexMesh(mesh: THREE.Mesh) {
  const position = mesh.geometry.getAttribute('position');
  const index = mesh.geometry.getIndex();
  const cornerAt = (i: number) => (index ? index.getX(i) : i);
  const corners = index?.count ?? position.count;
  const cull = (mesh.material as THREE.Material).side === THREE.FrontSide;

  mesh.updateMatrixWorld();
  const toMesh = mesh.matrixWorld.clone().invert();
  const x = new Float64Array(position.count);
  const z = new Float64Array(position.count);
  const corner = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    corner.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
    x[i] = corner.x;
    z[i] = corner.z;
  }

  /** The first corner of every triangle over a cell. */
  const cells = new Map<number, number[]>();
  for (let first = 0; first < corners; first += 3) {
    const [a, b, c] = [cornerAt(first), cornerAt(first + 1), cornerAt(first + 2)];
    const lastColumn = cellOf(Math.max(x[a], x[b], x[c]) + MARGIN);
    const lastRow = cellOf(Math.max(z[a], z[b], z[c]) + MARGIN);
    const firstRow = cellOf(Math.min(z[a], z[b], z[c]) - MARGIN);
    for (let column = cellOf(Math.min(x[a], x[b], x[c]) - MARGIN); column <= lastColumn; column++)
      for (let row = firstRow; row <= lastRow; row++) {
        const key = keyOf(column, row);
        const inCell = cells.get(key);
        if (inCell) inCell.push(first);
        else cells.set(key, [first]);
      }
  }

  const ray = new THREE.Ray();
  const triangle = new THREE.Triangle();
  const hit = new THREE.Vector3();
  return (from: THREE.Vector3): Below | null => {
    ray.set(from, DOWN).applyMatrix4(toMesh);
    let highest: Below | null = null;
    for (const first of cells.get(keyOf(cellOf(from.x), cellOf(from.z))) ?? []) {
      const { a, b, c } = triangle;
      a.fromBufferAttribute(position, cornerAt(first));
      b.fromBufferAttribute(position, cornerAt(first + 1));
      c.fromBufferAttribute(position, cornerAt(first + 2));
      if (!ray.intersectTriangle(a, b, c, cull, hit)) continue;
      hit.applyMatrix4(mesh.matrixWorld);
      if (highest && hit.y <= highest.point.y) continue;
      const normal = triangle.getNormal(new THREE.Vector3()).transformDirection(mesh.matrixWorld);
      highest = { point: hit.clone(), normal };
    }
    return highest;
  };
}

/** Looks straight down on these meshes, which must not move any more. More may be added to the list. */
export function plumbLine(meshes: readonly THREE.Mesh[]) {
  const indexed = new Map<THREE.Mesh, ReturnType<typeof indexMesh>>();
  const below = (mesh: THREE.Mesh, from: THREE.Vector3) => {
    const look = indexed.get(mesh) ?? indexMesh(mesh);
    indexed.set(mesh, look);
    return look(from);
  };
  /** The first surface below this point, or null. */
  return (from: THREE.Vector3) => {
    let highest: Below | null = null;
    for (const mesh of meshes) {
      const found = below(mesh, from);
      if (found && (!highest || found.point.y > highest.point.y)) highest = found;
    }
    return highest;
  };
}
