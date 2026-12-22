"""Step 2. The branching skeleton: 8 stalks that join low down, with growth stops, ribs, crusts and worm tubes. Needs donor.py first.
  blender -b --factory-startup --python-exit-code 1 -P assets/torch/skeleton.py     -> public/assets/torch/torch-skeleton.glb, build/skeleton.npz"""
import sys, pathlib, time; sys.path.insert(0, str(pathlib.Path(__file__).parent))
from torchlib import *
import openvdb
np.seterr(all='ignore'); t0 = time.time(); log = lambda *a: print('SKEL', round(time.time()-t0, 1), *a, flush=True)
reset(4); VOX, TRIS, SIZE = 0.0011, 16500, 2048
rng = np.random.default_rng(11); donor = np.load(BUILD/'donor.npz')

# --- 1. smooth body: soft union of the stalks on a grid ---
lo, hi = np.array([-0.085, -0.112, -0.085]), np.array([0.085, 0.085, 0.085]); dim = np.ceil((hi-lo)/VOX).astype(int)
field = np.full(dim, 0.02, np.float32); K = 0.0032
for h in range(NH):
    P = PATHS[h]['P']; a, b = [np.clip(((q-lo)/VOX).astype(int), 0, dim) for q in (P.min(0)-0.03, P.max(0)+0.03)]
    g = np.stack(np.meshgrid(*[np.arange(a[i], b[i]) for i in range(3)], indexing='ij'), -1).reshape(-1, 3)*VOX+lo
    d, th, r = stalk_coords(g, h); f = np.maximum(r-stalk_radius(h, d, th, g[:, 1]), (0.0034-d)+0.0016*smooth(0.013, 0.002, r)).clip(-0.02, 0.02)
    s = np.s_[a[0]:b[0], a[1]:b[1], a[2]:b[2]]; old = field[s]; f = f.reshape(old.shape).astype(np.float32); w = np.maximum(K-np.abs(old-f), 0)/K; field[s] = np.minimum(old, f)-w*w*K*0.25
Y = np.arange(dim[1])*VOX+lo[1]; field = np.maximum(field, (-0.1045-Y)[None, :, None].astype(np.float32))
grid = openvdb.FloatGrid(0.02); grid.copyFromArray(field); pts, quads = grid.convertToQuads(0.0); body = mesh('body', pts*VOX+lo, quads)
m = body.modifiers.new('s', 'SMOOTH'); m.iterations = 3; m = body.modifiers.new('sub', 'SUBSURF'); m.levels = 2
dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(body.evaluated_get(dg)); high = bpy.data.objects.new('high', me); bpy.context.scene.collection.objects.link(high); bpy.data.objects.remove(body)
n = len(me.vertices); p = np.empty(n*3, np.float32); me.vertices.foreach_get('co', p); p = p.reshape(-1, 3).astype(np.float64); nr = np.empty(n*3, np.float32); me.vertices.foreach_get('normal', nr); nr = nr.reshape(-1, 3).astype(np.float64)
log('body verts', n, 'faces', len(me.polygons), 'outward', round(float((nr*(p-p.mean(0))).sum(1).mean()), 4))

# --- 2. relief, laid along each stalk and blended where stalks meet ---
def tile(a, x, y):
    H, W = a.shape; x, y = (x/float(donor['step'])) % W, (y/float(donor['step'])) % H; i, j = np.floor(x).astype(int), np.floor(y).astype(int); u, v = x-i, y-j; i1, j1 = (i+1) % W, (j+1) % H; i, j = i % W, j % H
    return (a[j, i]*(1-u)+a[j, i1]*u)*(1-v)+(a[j1, i]*(1-u)+a[j1, i1]*u)*v
W = np.zeros((n, NH)); Q = {}
for h in range(NH):
    d, th, r = stalk_coords(p, h); Q[h] = (d, th); W[:, h] = np.exp(-np.maximum(r-stalk_radius(h, d, th, p[:, 1]), -0.002)/0.0011)*(d > 0.002)
W /= W.sum(1, keepdims=True)+1e-9
rib = z1 = g1 = z2 = g2 = depth = 0
for h in range(NH):
    d, th = Q[h]; w = W[:, h]; arc = th*9.0; dm = d/MM                                              # mm round and down
    # 24 irregular ribs twist a little on the way down; a second set comes in between them where the stalk is wide
    t2 = th+0.10*np.sin(dm/19+h)+0.035*noise(p, 0.007, 70+h); c1, c2 = np.cos(24*t2), np.cos(48*t2); R = 0.62*np.sign(c1)*np.abs(c1)**0.8+0.38*c2*smooth(46, 12, dm)
    rib = rib+w*R*(0.75+0.45*noise(np.c_[np.cos(th)*9*MM, np.sin(th)*9*MM, d*0.15], 0.0024, 90+h))
    # periodic round the stalk: the donor is wrapped a whole number of times
    Wd = donor['ribbed_z'].shape[1]*float(donor['step']); per = 2*Wd/(2*math.pi); x, y = th*per+h*7.3, dm+h*5.1
    z1 = z1+w*tile(donor['ribbed_z'], x, y); g1 = g1+w*tile(donor['ribbed_g'], x, y)
    Wd = donor['worn_z'].shape[1]*float(donor['step']); per = 2*Wd/(2*math.pi); x, y = th*per+h*4.1+3*noise(p, 0.02, 33), dm*1.1+h*8.7
    z2 = z2+w*tile(donor['worn_z'], x, y); g2 = g2+w*tile(donor['worn_g'], x, y); depth = depth+w*dm
low = smooth(18, 95, depth+16*fbm(p, 0.022, 3, 3)); fresh = smooth(30, 14, depth+5*fbm(p, 0.008, 2, 4))          # old at the base, clean just under the flesh
wear = smooth(0.0, 0.55, fbm(p, 0.013, 4, 21)+low*0.75-0.18); under = smooth(9, 14, depth)
h_ = rib*0.23*(1-0.72*wear)+(g1-1)*0.42*(1-0.5*wear)*(0.5+0.5*under)+z1*0.20*under*(1-0.4*fresh)+(z2*0.42+(g2-1)*0.3)*wear*under+fbm(p, 0.0032, 4, 8)*0.22*(0.35+0.65*under)+low*fbm(p, 0.014, 2, 9)*1.0
pit = smooth(0.52, 0.70, fbm(p, 0.0019, 2, 14))*wear; h_ = h_-pit*0.42                                          # bore holes in the worn parts

# --- 3. what has grown on it ---
wp = p+0.0022*np.stack([fbm(p, 0.006, 3, 100+i) for i in range(3)], 1)
cf = fbm(wp, 0.017, 4, 25, 0.55)+low*0.62-0.40-0.5*fresh; crust = smooth(0.0, 0.035, cf); rimc = np.exp(-((cf-0.03)/0.035)**2)         # coralline: thin plates with a pale raised margin
cf2 = fbm(wp+0.05, 0.010, 4, 27, 0.5)+low*0.45-0.52-0.4*fresh; crust2 = smooth(0.0, 0.03, cf2)*(1-crust)
turf = smooth(-0.10, 0.30, fbm(wp, 0.011, 4, 29)+0.55*low-0.10-0.35*h_-0.9*fresh)*(1-crust*0.92)*(1-crust2*0.9)
knob = np.maximum(fbm(p, 0.0021, 2, 31), 0)**1.3                                                               # coralline is knobbly
h_ = h_*(1-0.62*crust-0.4*crust2)+crust*(0.34+0.42*knob+0.05*np.sin(cf*95))+rimc*0.16+crust2*(0.20+0.12*knob)+turf*(0.10+0.30*np.maximum(fbm(p, 0.0009, 2, 37), 0))
h_ = h_*(0.35+0.65*smooth(4, 13, depth)); q = p+nr*(h_*MM)[:, None]; q[:, 1] = np.maximum(q[:, 1], -0.105); log('relief', np.percentile(h_, [1, 50, 99]).round(2), 'crust', round(float(crust.mean()), 2), 'turf', round(float(turf.mean()), 2))
mix = lambda a, b, t: a*(1-t[:, None])+np.array(b)*t[:, None]; tone = np.clip(0.55*g1+0.45*g2, 0.4, 1.5)      # colours are linear albedo
c = mix(np.tile([0.62, 0.55, 0.44], (n, 1)), [0.40, 0.33, 0.235], np.clip(1-fresh, 0, 1)*(0.55+0.4*smooth(-0.4, 0.5, fbm(p, 0.009, 3, 41))))
c = mix(c, [0.24, 0.225, 0.125], smooth(0.05, -0.35, h_)*(1-fresh)*0.75)                                       # film gathers between the ribs
c = mix(c, [0.105, 0.088, 0.047], turf*0.86); c = mix(c, [0.055, 0.075, 0.028], turf*smooth(0.1, 0.5, fbm(p, 0.005, 3, 43))*0.6)
c = mix(c, [0.33, 0.135, 0.215], crust*0.93); c = mix(c, [0.215, 0.070, 0.135], crust*smooth(0.0, 0.5, fbm(p, 0.006, 3, 45))*0.75); c = mix(c, [0.56, 0.36, 0.42], np.clip(rimc*1.0+crust*knob*0.55, 0, 1)*crust)
c = mix(c, [0.36, 0.105, 0.085], crust2*0.85); c = mix(c, [0.03, 0.026, 0.02], pit*0.7)
c = c*(tone**(1.25-0.6*crust))[:, None]*(1+0.10*fbm(p, 0.0012, 2, 47))[:, None]; c = np.clip(c, 0.012, 0.80)
me.vertices.foreach_set('co', q.astype(np.float32).ravel()); me.update()
def set_col(o, name, c): o.data.color_attributes.new(name, 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[c, np.ones(len(c))].astype(np.float32).ravel())
set_col(high, 'albedo', c)

# --- 4. low mesh ---
bpy.context.view_layer.objects.active = high; lowo = high.copy(); lowo.data = high.data.copy(); lowo.name = 'low'; bpy.context.scene.collection.objects.link(lowo)
lowo.data.color_attributes.remove(lowo.data.color_attributes['albedo']); m = lowo.modifiers.new('d', 'DECIMATE'); m.ratio = TRIS/(2*len(me.polygons)); m.use_collapse_triangulate = True
bpy.ops.object.select_all(action='DESELECT'); lowo.select_set(True); bpy.context.view_layer.objects.active = lowo; bpy.ops.object.modifier_apply(modifier='d'); bpy.ops.object.shade_smooth()
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.0025, area_weight=0.3); bpy.ops.object.mode_set(mode='OBJECT'); log('low', len(lowo.data.polygons))

# --- 5. worm tubes: small white coils and a few wandering tubes, only in the high mesh ---
def tube(line, r, nn, sides=8):
    T = unit(np.gradient(line, axis=0)); B = unit(np.cross(T, nn)); N = np.cross(B, T); a = np.linspace(0, 2*np.pi, sides, endpoint=False); rr = np.asarray(r)[:, None, None]
    v = (line[:, None]+rr*(np.cos(a)[None, :, None]*N[:, None]+np.sin(a)[None, :, None]*B[:, None])).reshape(-1, 3); i, j = np.meshgrid(np.arange(len(line)-1), np.arange(sides), indexing='ij')
    return v, np.stack([i*sides+j, i*sides+(j+1) % sides, (i+1)*sides+(j+1) % sides, (i+1)*sides+j], -1).reshape(-1, 4)
from mathutils.bvhtree import BVHTree; from mathutils import Vector
lv, lf = arrays(lowo); hv, hf = arrays(high); tree = BVHTree.FromPolygons(hv.tolist(), hf.tolist()); V, F, k = [], [], 0
ok = np.flatnonzero((depth > 24) & (p[:, 1] > -0.098) & (turf < 0.6)); pick = rng.choice(ok, 46, replace=False)
for e, i in enumerate(pick):
    nn = nr[i]; X = unit(np.cross(nn, rng.normal(0, 1, 3))); Yv = np.cross(nn, X)
    if e < 32: s = np.linspace(0, 1, 46); a = s*2*np.pi*2.3*(1 if e % 2 else -1); R = (0.16+0.62*s**1.2)*rng.uniform(0.7, 1.25); line = q[i]+(R*np.cos(a))[:, None]*X*MM+(R*np.sin(a))[:, None]*Yv*MM; r = (0.07+0.13*s)*MM*rng.uniform(0.8, 1.2)
    else:
        s = np.linspace(0, 1, 60); L = rng.uniform(6, 13); a = np.cumsum(noise(np.c_[s*L*MM, s*0+e, s*0], 0.0025, 7)*0.33); line = q[i]+np.cumsum(np.cos(a)[:, None]*X+np.sin(a)[:, None]*Yv, 0)*L/60*MM; r = (0.20+0.22*s)*MM
    line = np.array([(lambda t: np.array(t[0])+np.array(t[1])*rad*0.45)(tree.find_nearest(Vector(x))) for x, rad in zip(line, r)]); line[1:-1] = (line[:-2]+line[1:-1]*2+line[2:])/4
    v_, f_ = tube(line, r*(1+0.10*np.sin(np.arange(len(r))*2.1)), nn); V.append(v_); F.append(f_+k); k += len(v_)
worms = mesh('worms', np.concatenate(V), np.concatenate(F)); set_col(worms, 'albedo', np.tile([0.60, 0.545, 0.47], (k, 1))*(1+0.2*fbm(np.concatenate(V), 0.0015, 2, 5))[:, None])
bpy.ops.object.select_all(action='DESELECT'); worms.select_set(True); high.select_set(True); bpy.context.view_layer.objects.active = high; bpy.ops.object.join()

# --- 6. bake. Fine grain below the mesh resolution comes from the Poly Haven ground photo, as grey only ---
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'METAL'; pr.get_devices(); [setattr(x, 'use', True) for x in pr.devices]; sc.cycles.device = 'GPU'
m = bpy.data.materials.new('hi'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); N = nt.nodes.new; ln = nt.links.new
at = N('ShaderNodeVertexColor'); at.layer_name = 'albedo'; tc = N('ShaderNodeTexCoord'); mp = N('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (28, 28, 28); ln(tc.outputs['Object'], mp.inputs[0])
def tex(f): t = N('ShaderNodeTexImage'); t.image = bpy.data.images.load(str(SRC/f)); t.image.colorspace_settings.name = 'Non-Color'; t.projection = 'BOX'; t.projection_blend = 0.4; ln(mp.outputs[0], t.inputs[0]); return t
dif, dis = tex('coral_ground_02_diff_4k.jpg'), tex('coral_ground_02_disp_4k.jpg'); bw = N('ShaderNodeRGBToBW'); ln(dif.outputs[0], bw.inputs[0]); mr = N('ShaderNodeMapRange'); [setattr(mr.inputs[i], 'default_value', x) for i, x in ((1, .15), (2, .8), (3, .72), (4, 1.22))]; ln(bw.outputs[0], mr.inputs[0])
mu = N('ShaderNodeVectorMath'); mu.operation = 'SCALE'; ln(at.outputs[0], mu.inputs[0]); ln(mr.outputs[0], mu.inputs['Scale']); em = N('ShaderNodeEmission'); ln(mu.outputs[0], em.inputs[0]); out = N('ShaderNodeOutputMaterial'); ln(em.outputs[0], out.inputs[0])
bp = N('ShaderNodeBump'); bp.inputs['Distance'].default_value = 0.00022; bp.inputs['Strength'].default_value = 0.7; ln(dis.outputs[0], bp.inputs['Height']); bs = N('ShaderNodeBsdfDiffuse'); ln(bp.outputs[0], bs.inputs['Normal'])
high.data.materials.clear(); high.data.materials.append(m); log('baking')
A = bake(high, lowo, 'EMIT', SIZE, SIZE, 0.0012, 0.003); ln(bs.outputs[0], out.inputs[0]); NM = bake(high, lowo, 'NORMAL', SIZE, SIZE, 0.0012, 0.003, 8)
enc = lambda x: np.where(x < 0.0031308, x*12.92, 1.055*np.maximum(x, 0.0031308)**(1/2.4)-0.055)
write_png(BUILD/'torch-skeleton-base.jpg', enc(A)); write_png(BUILD/'torch-skeleton-normal.jpg', NM); log('baked, albedo mean', A[A.sum(-1) > 0].mean(0).round(3))

# --- 7. vertex data and GLB ---
nn = np.empty(len(lv)*3, np.float32); lowo.data.vertices.foreach_get('normal', nn); nn = nn.reshape(-1, 3); TV, TF, k = [lv], [lf], len(lv)
for h in range(NH): d, f, _ = disc_mesh(h, 32, 1, False); TV.append(d['p'].reshape(-1, 3)); f = f+k; TF += [f[:, :3], f[:, [0, 2, 3]]]; k += d['p'].shape[0]*d['p'].shape[1]
ao = occlusion(lv, nn, np.concatenate(TV), np.concatenate(TF), 0.06); bv = BVHTree.FromPolygons(lv.tolist(), lf.tolist()); th = np.ones(len(lv)); dirs = unit(np.random.default_rng(2).normal(0, 1, (10, 3))*0.35+np.array([0, 0, 1.0]))
for i in range(len(lv)):
    x = unit(np.cross(nn[i], [0.31, 0.77, 0.55])); y = np.cross(nn[i], x); hit = [bv.ray_cast(Vector(lv[i]-nn[i]*2e-4), Vector(-(a*x+b_*y+c_*nn[i])))[3] for a, b_, c_ in dirs]; hit = [z for z in hit if z]; th[i] = min(np.mean(hit)/MM/10, 1) if hit else 1
dv = np.min([np.where(np.isfinite(stalk_coords(lv, h)[0]) & (stalk_coords(lv, h)[2] < 0.025), stalk_coords(lv, h)[0], 1) for h in range(NH)], 0)/MM
kd = BVHTree.FromPolygons(p.astype(np.float32).tolist(), hf.tolist()); 
near = np.array([hf[kd.find_nearest(Vector(x))[2]][0] for x in lv]); col = np.c_[th, smooth(22, 12, dv), np.clip(smooth(0.05, -0.55, h_[near]), 0, 1), ao]
write_glb(OUT/'torch-skeleton.glb', lowo, col, BUILD/'torch-skeleton-base.jpg', BUILD/'torch-skeleton-normal.jpg', 0.9)
np.savez(BUILD/'skeleton.npz', v=lv, f=lf); log('done, ao', ao.mean().round(2), 'thickness', th.mean().round(2))
