import { expect, it } from 'vitest';
import { branchAxes } from '../src/coral/branches';
it('finds the axis of a leaning branch from its skin normals', () => {
  const ax = [0.3, 0.9, 0.316], l = Math.hypot(...ax), A = ax.map((v) => v / l), U = [A[1], -A[0], 0].map((v) => v / Math.hypot(A[0], A[1])), V = [A[1] * U[2] - A[2] * U[1], A[2] * U[0] - A[0] * U[2], A[0] * U[1] - A[1] * U[0]];
  const rows: number[] = []; for (let i = 0; i < 300; i++) { const a = i * 2.4, h = i * 6e-5, n = [0, 1, 2].map((k) => U[k] * Math.cos(a) + V[k] * Math.sin(a)); rows.push(...[0, 1, 2].map((k) => A[k] * h + n[k] * 0.0025), 5e-4, ...n, 0); }
  const got = branchAxes(new Float32Array(rows)); let worst = 1; for (let i = 60; i < 240; i++) worst = Math.min(worst, got[i * 3] * A[0] + got[i * 3 + 1] * A[1] + got[i * 3 + 2] * A[2]);
  expect(worst).toBeGreaterThan(0.95);
});
