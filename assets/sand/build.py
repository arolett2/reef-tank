"""Sand: 12 instancing grains, a tiling 2k grain texture, and the bed.
  Blender -b --factory-startup --python-exit-code 1 -P assets/sand/build.py -- <grains|tile|bed|view> ..."""
import sys, pathlib, json, struct; sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]/'rock'))
from lib import *
HERE = pathlib.Path(__file__).parent; CACHE = HERE/'cache'; PUB = ROOT/'public/assets/sand'; steps = sys.argv[sys.argv.index('--')+1:]; TILE = 120.  # mm
LIN = lambda c: np.where(np.asarray(c) <= .04045, np.asarray(c)/12.92, ((np.asarray(c)+.055)/1.055)**2.4)
def scan(f, unit):
    wipe(); bpy.ops.import_scene.gltf(filepath=str(SRC/f)); o = next(o for o in bpy.data.objects if o.type == 'MESH'); P, F = from_mesh(o); M = np.array(o.matrix_world); P = (P.astype(float)@M[:3, :3].T+M[:3, 3])*unit; return P-P.min(0), F
def poly(X, r, rng, n=11, sharp=.4):
    """rounded random convex chunk"""
    d = rng.normal(size=(n, 3)); d /= np.linalg.norm(d, axis=1, keepdims=True); off = r*rng.uniform(.62, 1.05, n); v = X@d.T-off; k = r*(1-sharp)*.35+1e-3; m = v.max(1, keepdims=True); return m[:, 0]+k*np.log(np.exp((v-m)/k).sum(1))
def grid(r, n): a = np.linspace(-r, r, n).astype(np.float32); return np.stack(np.meshgrid(a, a, a, indexing='ij'), -1).reshape(-1, 3), 2*r/(n-1)
def solid(d, r, n): d = d.reshape(n, n, n).astype(np.float32).copy(); h = 2*r/(n-1); d[[0, -1]] = h; d[:, [0, -1]] = h; d[..., [0, -1]] = h; P, F = polys(Vol(d, (0, 0, 0), 1.), 9.) ; P, F = largest(P, F); P = P-(P.max(0)+P.min(0))/2; c = P@np.linalg.svd(P-P.mean(0), full_matrices=False)[2].T; c -= (c.max(0)+c.min(0))/2; c = c[:, [0, 1, 2]]*(1 if np.linalg.det(np.linalg.svd(P-P.mean(0), full_matrices=False)[2]) > 0 else np.array([1, 1, -1])); return c/np.ptp(c, 0).max(), F
def grains(seed, count, tris):
    """list of (name, unit-length verts with flattest axis z, faces)"""
    rng = np.random.default_rng(seed); G = []; b = np.load(HERE.parent/'rock/cache/brick_gon_under.npz'); gv = mesh_sdf(b['P'], b['F'], .3, 8); gn = normals(b['P'], b['F']); P2, F2 = scan('p0-Part-100k-4096.glb', 1); sv = mesh_sdf(P2, F2, .4, 8); P2n = normals(P2, F2); ctr = P2.mean(0); far = np.argsort(-np.linalg.norm(P2-ctr, axis=1))[:4000]
    kinds = ['chip', 'chip', 'shard', 'chip', 'branch', 'worn', 'chip', 'flake', 'shard', 'worn', 'snail', 'branch']
    for i in range(count):
        k = kinds[i % 12] if count == 12 else rng.choice(['chip', 'worn', 'shard', 'branch', 'flake'], p=[.46, .24, .17, .08, .05]); n = 56; r = 1.
        X, _ = grid(1.25, n)
        if k in ('chip', 'worn'):
            j = rng.integers(len(b['P'])); s = rng.uniform(2.6, 5) if k == 'chip' else rng.uniform(5, 8); q = b['P'][j]-gn[j]*s*.5+X*s; d = np.maximum(gv.sample(q.astype(np.float32))/s, poly(X, .95, rng, 12 if k == 'chip' else 9, .75 if k == 'chip' else .25)); d = d+(vnoise(X, .3, i)-.5)*(.06 if k == 'chip' else .03)
            if (d < 0).mean() < .06: d = poly(X, .95, rng, 12, .6)+(fbm(X, .35, 3, i)-.5)*.16
        elif k == 'branch':
            j = far[rng.integers(len(far))]; s = 5.5; c = P2[j]; d = sv.sample((q0 := (c-P2n[j]*1.2+X*s)).astype(np.float32))/s; d = np.maximum(d, np.linalg.norm(X, axis=1)-1.1-(fbm(X, .5, 2, i)-.5)*.4)
        elif k == 'shard':
            R = rng.uniform(1.1, 1.9); C = np.array([0, 0, -R]); v = X-C; rad = np.linalg.norm(v, axis=1); ang = np.arctan2(v[:, 0], v[:, 1]+2.2); d = np.abs(rad-R-.022*np.sin(ang*rng.uniform(26, 40)))-rng.uniform(.045, .075); Y = X*[1, rng.uniform(1.1, 1.6), .4]; d = np.maximum(d, poly(Y, .95, rng, 9, .9)); n = n
        elif k == 'flake':
            a = np.arctan2(X[:, 1], X[:, 0]); rr = np.linalg.norm(X[:, :2]*[1, 1.2], axis=1); d = np.maximum(rr-.95*(1-.10*np.cos(a*3+1)-.05*np.cos(a*5)), np.abs(X[:, 2]-.12*rr**2+.05*np.sin(X[:, 0]*3))-.10-.05*(1-rr)); d = d+(vnoise(X, .2, i)-.5)*.05
        else:   # snail: a tapering coil
            d = np.full(len(X), 9., np.float32)
            for t in np.linspace(0, 1, 60): a = t*4.2*2*math.pi; q = .43*(1-t)**.9+.02; d = np.minimum(d, np.linalg.norm(X-np.array([q*math.cos(a), q*math.sin(a), -.72+1.75*t]), axis=1)-(.40*(1-t)**.95+.045))
        X_, F_ = solid(d, 1.25, n); wipe_o = to_mesh('g', X_, F_); m = wipe_o.modifiers.new('d', 'DECIMATE'); t = tris if isinstance(tris, int) else tris[i % 12]; m.ratio = min(1, t/len(F_)); me = bpy.data.meshes.new_from_object(wipe_o.evaluated_get(bpy.context.evaluated_depsgraph_get())); o = bpy.data.objects.new('t', me); g = from_mesh(o); bpy.data.objects.remove(wipe_o); bpy.data.objects.remove(o); G.append((k, *g))
    return G
if 'grains' in steps:
    G = grains(5, 12, [120, 140, 90, 110, 130, 80, 100, 70, 80, 60, 148, 120]); wipe(); rng = np.random.default_rng(3); size = [2.6, 1.8, 3.6, 1.3, 3.8, 1.6, 2.2, 3.2, 2.4, 1.1, 2.8, 2.9]; col = [(.86, .83, .76), (.80, .74, .63), (.90, .86, .81), (.88, .86, .82), (.89, .87, .82), (.78, .71, .60), (.72, .66, .57), (.90, .89, .84), (.83, .68, .64), (.55, .50, .44), (.84, .76, .66), (.87, .84, .78)]; info = []
    m = bpy.data.materials.new('grain'); m.use_nodes = True; bs = m.node_tree.nodes['Principled BSDF']; bs.inputs['Roughness'].default_value = .7; a = m.node_tree.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Color'; m.node_tree.links.new(a.outputs[0], bs.inputs[0])
    for i, ((k, P, F), s, c) in enumerate(zip(G, size, col)):
        P = P*s/1000; o = to_mesh(f'grain-{i+1:02d}-{k}', P, F); v = LIN(np.clip(np.array(c)*(.86+.28*fbm(P*1000, .5, 2, i))[:, None], 0, 1)); ca = o.data.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', np.c_[v, np.ones(len(v))].astype(np.float32).ravel()); o.data.materials.append(m); info.append(dict(name=o.name, kind=k, mm=s, triangles=len(F)))
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.export_scene.gltf(filepath=str(PUB/'sand-grains.glb'), export_format='GLB', use_selection=True, export_vertex_color='ACTIVE', export_yup=True, export_animations=False, export_tangents=False); json.dump(info, open(CACHE/'grains.json', 'w')); log('grains', [(d['kind'], d['triangles']) for d in info])
if 'tile' in steps:
    G = grains(11, 46, 260); rng = np.random.default_rng(8); log('tile grains ready')
    # drop grains one at a time onto a periodic height map; each settles on what is under it
    n = 1200; px = TILE/n; H = np.zeros((n, n), np.float32); N = 78000; sz = np.clip(rng.lognormal(math.log(.70), .46, N), .34, 2.6); sz[rng.random(N) < .0035] *= 1.7; order = np.argsort(-sz+rng.normal(0, .8, N)); sz = sz[order]; pos = np.empty((N, 3)); pick = rng.integers(len(G), size=N); xy = rng.random((N, 2))*TILE
    bl = None
    for i in range(N):
        r = sz[i]*.42; best = None
        for t in range(3):   # roll to the lowest of a few nearby spots
            p = xy[i]+(rng.normal(0, sz[i]*.7, 2) if t else 0); c = (p/px).astype(int); w = max(1, int(r/px)); ix = np.arange(c[0]-w, c[0]+w+1) % n; iy = np.arange(c[1]-w, c[1]+w+1) % n; z = float(H[iy][:, ix].mean())
            if best is None or z < best[0]: best = (z, p, ix, iy, w)
        z, p, ix, iy, w = best; g = np.arange(-w, w+1)*px; dome = np.sqrt(np.maximum(r*r-g[:, None]**2-g[None]**2, 0))*.75; pos[i] = (p[0] % TILE, p[1] % TILE, z+sz[i]*.18); sub = H[np.ix_(iy, ix)]; H[np.ix_(iy, ix)] = np.where(dome > 0, np.maximum(sub, z+sz[i]*.12+dome), sub)
    log('dropped', N, 'depth', H.mean().round(2), H.std().round(2))
    vis = pos[:, 2] > np.percentile(H, 1)-3.2; diff = read_img(SRC/'coral_gravel_diff_4k.jpg'); lum = diff[..., :3].mean(-1); g01 = lum[rng.integers(0, 4096, N), rng.integers(0, 4096, N)]; g01 = np.argsort(np.argsort(g01))/N   # each grain takes its tone rank from a random gravel pixel
    ramp = np.float32([[.66, .59, .49], [.77, .71, .61], [.84, .795, .71], [.88, .85, .78], [.91, .89, .84], [.94, .93, .89]]); t = np.clip(g01*.86+.12+rng.normal(0, .05, N), 0, .999)*5; i0 = t.astype(int); gc = ramp[i0]*(1-(t-i0))[:, None]+ramp[i0+1]*(t-i0)[:, None]; u = rng.random(N); gc[(u < .010) & (sz < .8)] = [.24, .21, .19]; gc[(u > .010) & (u < .02) & (sz < 1.2)] = [.66, .47, .42]; gc[(u > .02) & (u < .06)] = [.70, .69, .66]
    PP, FF, CC, UU = [], [], [], []; base = 0
    for i in np.flatnonzero(vis):
        k, P, F = G[pick[i]]; a = rng.normal(size=4)*[1, .55, .55, 1]; a /= np.linalg.norm(a); w, x, y, z = a; R = np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]]); Q = (P*sz[i]*1.12)@R.T+pos[i]
        for dx in (-TILE, 0, TILE):
            if not -4 < pos[i, 0]+dx < TILE+4: continue
            for dy in (-TILE, 0, TILE):
                if not -4 < pos[i, 1]+dy < TILE+4: continue
                PP.append(Q+[dx, dy, 0]); FF.append(F+base); base += len(Q); CC.append(np.repeat(gc[i:i+1], len(Q), 0)); UU.append((P@R.T)[:, :2]*sz[i]*.012+rng.random(2) if False else np.repeat(rng.random((1, 2)), len(Q), 0))
    PP.append(np.array([[-9, -9, .0], [TILE+9, -9, .0], [TILE+9, TILE+9, .0], [-9, TILE+9, .0]])); FF.append(np.array([[0, 1, 2], [0, 2, 3]])+base); CC.append(np.tile([.60, .54, .45], (4, 1))); UU.append(np.zeros((4, 2)))   # silt floor under the pile
    P = np.concatenate(PP).astype(np.float32); F = np.concatenate(FF); C = np.concatenate(CC); log('pile tris', len(F)); wipe(); sc = cycles(8, 512); sc.cycles.use_denoising = False
    z0 = float(np.median(P[:, 2][P[:, 2] > H.mean()-1])); hi = to_mesh('hi', P, F, dict(col=LIN(C).astype(np.float32), off=np.c_[np.concatenate(UU), np.zeros(len(P))].astype(np.float32), hgt=P[:, 2]))
    m = bpy.data.materials.new('hi'); m.use_nodes = True; nt = m.node_tree; [nt.nodes.remove(x) for x in list(nt.nodes)]; new = nt.nodes.new; lk = nt.links.new; out = new('ShaderNodeOutputMaterial'); em = new('ShaderNodeEmission'); pb = new('ShaderNodeBsdfPrincipled'); hi.data.materials.append(m); at = {k: new('ShaderNodeAttribute') for k in ('col', 'off', 'hgt')}; [setattr(v, 'attribute_name', k) for k, v in at.items()]
    # surface of each grain: gravel photo detail, magnified, shifted per grain
    l2 = read_img(SRC/'coral_gravel_diff_4k.jpg', None, 2048)[..., :3].mean(-1); hp = l2-blur(l2[None], 10, 2)[0]; hp = np.clip(hp/(hp.std()*6)+.5, 0, 1); im = np_img('hp', hp, 'Non-Color'); im.pack(); tc = new('ShaderNodeTexCoord'); mp = new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1/60.,)*3; lk(tc.outputs['Object'], mp.inputs[0]); lk(at['off'].outputs['Vector'], mp.inputs['Location']); tx = new('ShaderNodeTexImage'); tx.projection = 'BOX'; tx.projection_blend = .2; tx.image = im; lk(mp.outputs[0], tx.inputs[0])
    mr = new('ShaderNodeMapRange'); lk(tx.outputs[0], mr.inputs[0]); mr.inputs[3].default_value = .8; mr.inputs[4].default_value = 1.24; vm = new('ShaderNodeVectorMath'); vm.operation = 'SCALE'; lk(at['col'].outputs[0], vm.inputs[0]); lk(mr.outputs[0], vm.inputs['Scale']); bp = new('ShaderNodeBump'); bp.inputs['Distance'].default_value = .09; lk(tx.outputs[0], bp.inputs['Height']); lk(bp.outputs[0], pb.inputs['Normal']); hr = new('ShaderNodeMapRange'); lk(at['hgt'].outputs['Fac'], hr.inputs[0]); hr.inputs[1].default_value = z0-2; hr.inputs[2].default_value = z0+2
    top = float(P[:, 2].max())+1; pl = to_mesh('pl', np.float32([[0, 0, top], [TILE, 0, top], [TILE, TILE, top], [0, TILE, top]]), np.array([[0, 1, 2, 3]]), smooth=False); uv = pl.data.uv_layers.new(name='UVMap'); uv.data.foreach_set('uv', np.float32([0, 0, 1, 0, 1, 1, 0, 1])); pm = bpy.data.materials.new('pl'); pm.use_nodes = True; tn = pm.node_tree.nodes.new('ShaderNodeTexImage'); pm.node_tree.nodes.active = tn; pl.data.materials.append(pm)
    sc.world = bpy.data.worlds.new('w'); sc.world.light_settings.distance = 3.; b = sc.render.bake; b.use_selected_to_active = True; b.cage_extrusion = .01; b.margin = 0; bpy.ops.object.select_all(action='DESELECT'); hi.select_set(True); pl.select_set(True); bpy.context.view_layer.objects.active = pl; I = {}
    for k, typ, spp, cs in (('col', 'EMIT', 8, 'sRGB'), ('hgt', 'EMIT', 8, 'Non-Color'), ('nor', 'NORMAL', 8, 'Non-Color'), ('ao', 'AO', 64, 'Non-Color')):
        i = bpy.data.images.new(k, 2048, 2048, float_buffer=(k == 'hgt')); i.colorspace_settings.name = cs; tn.image = i; [nt.links.remove(l) for l in list(out.inputs[0].links)]
        if typ == 'EMIT': [nt.links.remove(l) for l in list(em.inputs[0].links)]; lk({'col': vm, 'hgt': hr}[k].outputs[0], em.inputs[0]); lk(em.outputs[0], out.inputs[0])
        else: lk(pb.outputs[0], out.inputs[0])
        sc.cycles.samples = spp; bpy.ops.object.bake(type=typ, normal_space='TANGENT'); I[k] = img_np(i)[..., :3]; log('baked', k, I[k].mean((0, 1)).round(3), I[k].min((0, 1)).round(2))
    ao = I['ao'][..., 0]; c = I['col']; c = c*(1-.15*(1-ao)[..., None]*[.8, 1, 1.2]); hole = I['nor'][..., 2] < .02; nor = np.where(hole[..., None], [.5, .5, 1], I['nor'])
    np_img('a', c, 'sRGB', PUB/'sand-basecolor.jpg', 92); np_img('n', nor, 'Non-Color', PUB/'sand-normal.jpg', 93); hg = I['hgt'][..., 0]; np_img('o', np.stack([ao, np.clip(.72+.2*(1-ao), 0, 1), 0*ao], -1), 'Non-Color', PUB/'sand-orm.jpg', 90); np_img('h', hg, 'Non-Color', PUB/'sand-height.jpg', 92); json.dump(dict(tile=TILE/1000, heightRange=.004), open(CACHE/'tile.json', 'w')); log('tile done, holes', float(hole.mean()))
if 'bed' in steps:
    wipe(); nx, ny = 217, 91; x = np.linspace(-600, 600, nx); y = np.linspace(0, 500, ny); X, Y = np.meshgrid(x, y); p = np.stack([X.ravel(), Y.ravel(), 0*X.ravel()], 1).astype(np.float32); f = lambda s, o, k: fbm(p, s, o, k).reshape(ny, nx)-.5
    # flow from the left: long low dunes with a steep lee side, ripples in the open, scour hollows, a few pits dug by animals
    warp = f(260, 3, 1)*240; ph = (X+.45*Y+warp)/330; s = ph-np.floor(ph); saw = np.where(s < .72, s/.72, (1-s)/.28); z = 11*(saw**1.3-.45)*(.55+1.1*(f(420, 2, 3)+.5))+26*f(380, 3, 5)+7*f(110, 3, 7)+9*sstep(120, 500, Y)
    rp = (X+.2*Y+70*f(150, 3, 9))/38; z += .75*np.sin(2*math.pi*rp+.6*np.sin(2*math.pi*rp))*sstep(.0, .16, f(230, 2, 11)); rng = np.random.default_rng(4)
    for _ in range(11):   # scour bowl with a spill mound on the lee side
        cx, cy, r, d = rng.uniform(-560, 560), rng.uniform(25, 470), rng.uniform(16, 60), rng.uniform(.12, .22); q = np.hypot(X-cx, (Y-cy)*1.15)/r; z += d*r*(-np.exp(-q**2*1.6)+.45*np.exp(-((q-1.15)/.35)**2)*(1+.8*(X-cx)/r/1.2).clip(0, 2))
    z += 2.2*f(26, 2, 13); dx, dy = x[1]-x[0], y[1]-y[0]
    for _ in range(120):   # nothing stands steeper than sand can
        for ax, d in ((1, dx), (0, dy)): g = np.diff(z, axis=ax); e = np.sign(g)*np.maximum(np.abs(g)-.56*d, 0)*.24; pad = [(0, 0), (0, 0)]; pad[ax] = (0, 1); z += np.pad(e, pad); pad[ax] = (1, 0); z -= np.pad(e, pad)
    z = np.maximum(z-z.mean()+45, 14); z += 45-z.mean(); log('height', z.min().round(1), z.max().round(1), z.mean().round(2)); I = np.arange(nx*ny).reshape(ny, nx); quad = lambda a, b, c, d: np.stack([a, b, c, a, c, d], -1).reshape(-1, 3)
    PP = [np.stack([X, Y, z], -1).reshape(-1, 3)]; FF = [quad(I[:-1, :-1], I[:-1, 1:], I[1:, 1:], I[1:, :-1]).reshape(-1, 3)]; U = [PP[0][:, :2]/TILE]
    def skirt(line, u):   # vertical face down to the glass floor, own vertices for a clean edge
        n = len(line); k = sum(map(len, PP)); t = np.linspace(1, 0, 3); Q = np.concatenate([line*[1, 1, a] for a in t]); PP.append(Q); U.append(np.stack([np.tile(u, 3), Q[:, 2]], 1)/TILE); J = np.arange(3*n).reshape(3, n)+k; FF.append(quad(J[1:, :-1], J[1:, 1:], J[:-1, 1:], J[:-1, :-1]).reshape(-1, 3))
    top = PP[0].reshape(ny, nx, 3); skirt(top[0], x); skirt(top[::-1, 0], -y[::-1]); skirt(top[:, -1], y); P = np.concatenate(PP); F = np.concatenate(FF); o = to_mesh('sand', P/1000, F); uvs = np.concatenate(U)[F.ravel()].astype(np.float32); uv = o.data.uv_layers.new(name='UVMap'); uv.data.foreach_set('uv', uvs.ravel()); o.data.materials.append(bpy.data.materials.new('sand'))
    bpy.ops.object.select_all(action='SELECT'); path = PUB/'sand.glb'; bpy.ops.export_scene.gltf(filepath=str(path), export_format='GLB', use_selection=True, export_yup=True, export_tangents=True, export_animations=False)
    # point the material at the shared texture files instead of embedding copies
    b = path.read_bytes(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20+n]); rest = b[20+n:]; j['samplers'] = [dict(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=10497)]; j['images'] = [dict(uri=u, mimeType='image/jpeg') for u in ('sand-basecolor.jpg', 'sand-normal.jpg', 'sand-orm.jpg')]; j['textures'] = [dict(source=i, sampler=0) for i in range(3)]; j['materials'] = [dict(name='sand', pbrMetallicRoughness=dict(baseColorTexture=dict(index=0), metallicRoughnessTexture=dict(index=2), metallicFactor=0), normalTexture=dict(index=1), occlusionTexture=dict(index=2))]
    s = json.dumps(j, separators=(',', ':')).encode(); s += b' '*(-len(s) % 4); path.write_bytes(struct.pack('<4sIIII', b'glTF', 2, 20+len(s)+len(rest), len(s), 0x4E4F534A)+s+rest)
    # small height grid so the runtime can seat rocks and grains
    json.dump(dict(size=[1.2, .5], meanHeight=round(float(z.mean())/1000, 5), triangles=len(F), tile=TILE/1000, heightTextureRange=.004, height=dict(nx=61, nz=26, x=[-.6, .6], z=[0, -.5], rows='front to back, x ascending', values=[round(float(v)/1000, 4) for v in z[np.round(np.linspace(0, ny-1, 26)).astype(int)][:, np.round(np.linspace(0, nx-1, 61)).astype(int)].ravel()]), grains=json.load(open(CACHE/'grains.json'))), open(PUB/'sand.json', 'w')); log('bed tris', len(F))
if 'view' in steps:
    wipe(); sc = cycles(64, 800); world(.4); T = str(CACHE); bpy.ops.import_scene.gltf(filepath=str(PUB/'sand.glb')); bed = bpy.context.selected_objects[0]; clay = mat_clay(.5); tex = bed.data.materials[0]; tmp = []
    print('[chk', len(bed.data.polygons), [round(v, 3) for v in bed.dimensions], [round(v, 3) for v in bed.matrix_world@mathutils.Vector(bed.bound_box[0])]); bpy.ops.import_scene.gltf(filepath=str(PUB/'sand-grains.glb')); gr = sorted(bpy.context.selected_objects, key=lambda o: o.name); print('[chk grains', [(o.name, len(o.data.polygons), round(max(o.dimensions)*1000, 2)) for o in gr])
    for i, o in enumerate(gr): o.location = ((i % 4)*.0045-.00675, 1.0+(1-i//4)*.0045, 0); o.rotation_euler = (.35, .2, i)
    V = [((0, .25, .04), (.1, -1, .75), 1.35), ((.2, .2, .045), (-.5, -1, .28), .5), ((-.1, .1, .045), (.2, -1, .8), .16), ((0, 0, .035), (.15, -1, .25), .11)]
    for mt in (clay, tex):
        bed.data.materials[0] = mt
        for c, d, r in V: t = f'{T}/v{len(tmp)}.png'; shot(t, c, d, r, light=(-.7, -.3, .8), lens=50); tmp.append(t)
    t = f'{T}/v8.png'; shot(t, (0, 1.0, 0), (.1, -.5, 1), .034, light=(-.7, -.3, .8), lens=50); tmp = tmp[:4]+[t]+tmp[4:]+[t]; montage(tmp, 5, steps[-1])
