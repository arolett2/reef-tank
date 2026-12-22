"""Step 3. The fleshy oral discs, one per head, in one mesh. Needs skeleton.py first (for tissue thickness and shading).
  blender -b --factory-startup --python-exit-code 1 -P assets/torch/disc.py     -> public/assets/torch/torch-disc.glb"""
import sys, pathlib, time; sys.path.insert(0, str(pathlib.Path(__file__).parent))
from torchlib import *
from mathutils.bvhtree import BVHTree; from mathutils import Vector
np.seterr(all='ignore'); t0 = time.time(); reset(4); NTH = 60; W, H = 2048, 1024
def build(nth, sub, fine):
    V, F, U, k, keep = [], [], [], 0, []
    for h in range(NH): d, f, uv = disc_mesh(h, nth, sub, fine); V.append(d['p'].reshape(-1, 3)); F.append(f+k); U.append(uv); keep.append(d); k += len(uv)
    return np.concatenate(V), np.concatenate(F), np.concatenate(U), keep
hv, hf, hu, hd = build(720, 9, True); flat = lambda ds, key: np.concatenate([np.broadcast_to(d[key], d['p'].shape[:2]).ravel() for d in ds])
# Grey pattern only: pale lip and grooves, streaks running out from the mouth, speckle of algae cells in the tissue. Hue is the shader's job.
sp = fbm(hv, 0.0007, 3, 51); streak = np.concatenate([(lambda th: np.repeat(0.5*np.sin(37*th+3*np.sin(3*th+i))[:, None]+0.5*np.sin(61*th+i)[:, None], d['p'].shape[1], 1).ravel())(np.linspace(0, 2*np.pi, d['p'].shape[0])) for i, d in enumerate(hd)])
g = 0.5+0.055*sp+0.035*fbm(hv, 0.004, 3, 52)+0.03*streak-0.10*flat(hd, 'groove')+0.05*flat(hd, 'mound')+0.05*flat(hd, 'stripes')+0.09*flat(hd, 'lip'); g += 0.5-g.mean()
high = mesh('high', hv, hf, hu, dict(albedo=np.repeat(g[:, None], 3, 1))); lv, lf, lu, ld = build(NTH, 1, False); low = mesh('low', lv, lf, lu); print('DISC high', len(hf), 'low quads', len(lf), round(time.time()-t0, 1), flush=True)
m = bpy.data.materials.new('hi'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'albedo'; e = nt.nodes.new('ShaderNodeEmission'); o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(a.outputs[0], e.inputs[0]); nt.links.new(e.outputs[0], o.inputs[0]); high.data.materials.append(m)
A = bake(high, low, 'EMIT', W, H, 0.0010, 0.0022); N = bake(high, low, 'NORMAL', W, H, 0.0010, 0.0022, 8)
A[A.sum(-1) == 0] = 0.5; write_png(BUILD/'torch-disc-detail.jpg', A); write_png(BUILD/'torch-disc-normal.jpg', N)
sk = np.load(BUILD/'skeleton.npz'); nn = np.empty(len(lv)*3, np.float32); low.data.vertices.foreach_get('normal', nn); nn = nn.reshape(-1, 3)
tri = np.concatenate([lf[:, :3], lf[:, [0, 2, 3]]]); ao = occlusion(lv+nn*2e-4, nn, np.concatenate([lv, sk['v']]), np.concatenate([tri, sk['f']+len(lv)]), 0.05)
bs = BVHTree.FromPolygons(sk['v'].tolist(), sk['f'].tolist()); th = np.array([(bs.find_nearest(Vector(x))[3] or 0.004)/MM for x in lv])       # living tissue lies between this surface and the skeleton
K = np.tile(np.arange(RINGS), NH*(NTH+1)); inside = np.array([bs.ray_cast(Vector(x), Vector(n))[0] is not None and (Vector(n)@Vector(1*(np.array(bs.ray_cast(Vector(x), Vector(n))[1])))) > 0 for x, n in zip(lv, nn)])
vis = K < 23; print('DISC tissue mm', np.percentile(th[vis], [1, 25, 50, 75, 99]).round(2), 'visible points under the skeleton', int((inside & vis).sum()), 'of', int(vis.sum()))
col = np.c_[th/10, flat(ld, 'lip'), flat(ld, 'mouth'), ao]
write_glb(OUT/'torch-disc.glb', low, col, BUILD/'torch-disc-detail.jpg', BUILD/'torch-disc-normal.jpg', 0.55); print('DISC seconds', round(time.time()-t0, 1))
