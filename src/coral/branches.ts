/** Which way the branch runs at each polyp. Around a branch the skin normals fan out in a plane; the axis is what they all avoid. */
export function branchAxes(rows: Float32Array, radius = 0.0045): Float32Array {
  const n = rows.length / 8, out = new Float32Array(n * 3), cells = new Map<string, number[]>(), key = (x: number, y: number, z: number) => `${Math.floor(x / radius)},${Math.floor(y / radius)},${Math.floor(z / radius)}`;
  for (let i = 0; i < n; i++) { const k = key(rows[i * 8], rows[i * 8 + 1], rows[i * 8 + 2]); (cells.get(k) ?? cells.set(k, []).get(k)!).push(i); }
  for (let i = 0; i < n; i++) {
    const o = i * 8, x = rows[o], y = rows[o + 1], z = rows[o + 2]; let a = 1e-3, b = 1e-3, c = 1e-3, d = 0, e = 0, f = 0;
    for (let X = -1; X <= 1; X++) for (let Y = -1; Y <= 1; Y++) for (let Z = -1; Z <= 1; Z++) for (const j of cells.get(key(x + X * radius, y + Y * radius, z + Z * radius)) ?? []) {
      const q = j * 8, r2 = (rows[q] - x) ** 2 + (rows[q + 1] - y) ** 2 + (rows[q + 2] - z) ** 2; if (r2 > radius * radius) continue;
      const w = 1 - r2 / (radius * radius), nx = rows[q + 4], ny = rows[q + 5], nz = rows[q + 6]; a += w * nx * nx; b += w * ny * ny; c += w * nz * nz; d += w * nx * ny; e += w * nx * nz; f += w * ny * nz;
    }
    // Direction of least spread: repeated multiplication by (trace - M) grows it fastest. Starts from "up and out", which also settles its sign.
    const t = a + b + c; let vx = x * 4, vy = 1, vz = z * 4;
    for (let k = 0; k < 14; k++) { const X = (t - a) * vx - d * vy - e * vz, Y = -d * vx + (t - b) * vy - f * vz, Z = -e * vx - f * vy + (t - c) * vz, l = Math.hypot(X, Y, Z) || 1; vx = X / l; vy = Y / l; vz = Z / l; }
    if (vy + 3 * (vx * x + vz * z) < 0) { vx = -vx; vy = -vy; vz = -vz; }
    out.set([vx, vy, vz], i * 3);
  }
  return out;
}
