"""Stage 3. Colours the bake source, unwraps, bakes 4096 maps, writes rock-N.glb, rock-N-mid.glb and cache/rock-N.json.
  Blender -b --factory-startup --python-exit-code 1 -P assets/rock/paint.py -- <1..5>"""
import sys, pathlib, json; sys.path.insert(0, str(pathlib.Path(__file__).parent))
from lib import *
CACHE = pathlib.Path(__file__).parent/'cache'; PUB = ROOT/'public/assets/rock'; ID = int(sys.argv[sys.argv.index('--')+1]); QUICK = '--quick' in sys.argv; RES = 2048 if QUICK else 4096; rng = np.random.default_rng(300+ID)
Z = np.load(CACHE/f'rock-{ID}.npz'); P0, F, own, h, fit, off, scale = Z['P'], Z['F'], Z['own'], float(Z['h']), Z['fit'], Z['off'], float(Z['scale']); fin = lambda p: ((p+off)*fit).astype(np.float32)
P = fin(P0); N = normals(P, F); n = len(P); log('verts', n)
# cavity: how much rock lies within a few mm / cm of a point just outside the surface (0.5 = flat)
occ = Z['occ'].astype(np.float32)/255; H = 2*h; fineO = Vol(blur(occ, max(1, round(2.2*scale**.5/H)), 2), Z['occ_lo'], H); O2 = down(occ, 2); wide = Vol(blur(O2, max(1, round(7*scale**.5/(2*H))), 2), Z['occ_lo']/2, 2*H); O4 = down(occ, 4); far = Vol(blur(O4, max(1, round(22*scale**.5/(4*H))), 2), Z['occ_lo']/4, 4*H)
cs, cw, cf = fineO.sample(P0+N*.4), wide.sample(P0+N*1.5), far.sample(P0+N*5)
crev = np.clip(sstep(.52, .74, cs)*.55+sstep(.52, .78, cw)*.6+sstep(.55, .85, cf)*.5, 0, 1); peak = sstep(.47, .3, cs); smN = normals(P, F)
for _ in range(12): smN = np.stack([sum(np.bincount(F[:, k], smN[F[:, (k+1) % 3], i]+smN[F[:, (k+2) % 3], i], n) for k in range(3)) for i in range(3)], 1).astype(np.float32); smN /= np.maximum(np.linalg.norm(smN, axis=1, keepdims=True), 1e-6)
light = sstep(-.25, .8, smN[:, 2])*(1-sstep(.5, .78, cf)); log('cavities')
# scan colour, looked up per brick
col = np.tile(np.float32([.78, .75, .69]), (n, 1)); cache = {}
for i, nm in enumerate(Z['names']):
    s = np.flatnonzero(own == i+1)
    if not len(s): continue
    if nm not in cache: b = np.load(CACHE/f'brick_{nm}.npz'); C = b['C'].astype(np.float32)/255; m = C[b['W']].mean(0); C[~b['W']] = m; cache[nm] = (Vol(C, b['lo'], float(b['h'])), b['R'], b['org'], m)
    V, R, org, m = cache[nm]; g = (P0[s]-Z['t'][i])@np.linalg.inv(Z['M'][i]).T; col[s] = np.clip(V.sample(((g+org)@R).astype(np.float32))/m, .3, 1.45)*np.float32([.78, .75, .69])
log('scan colour')
mix = lambda a, b, t: a+(np.float32(b)-a)*np.clip(t, 0, 1)[:, None]
lum = col.mean(1, keepdims=True)/.74; chroma = col/np.maximum(col.mean(1, keepdims=True), 1e-3)
n40, n15, n5, n2 = fbm(P, 46*scale, 3, 1), fbm(P, 15, 3, 2), fbm(P, 5, 3, 3), fbm(P, 1.9, 2, 4)
base = mix(np.tile(np.float32([.535, .485, .405]), (n, 1)), [.50, .485, .445], sstep(.4, .62, n40)); base = mix(base, [.63, .575, .48], sstep(.5, .72, n15)*.7); c = base*lum**.75*(1+.45*(chroma-1))
c = c*(1+.10*(n2-.5)[:, None]+.16*(n5-.5)[:, None])
film = np.clip(sstep(.43, .62, fbm(P, 24*scale**.5, 4, 11))*(.35+.65*light)*(.55+.6*sstep(.5, .62, cs)), 0, 1)*sstep(.35, .55, n5+.2*(n2-.5)); c = mix(c, [.30, .285, .17], film*.72); film2 = sstep(.56, .68, fbm(P, 17*scale**.5, 4, 21))*(1-light*.5); c = mix(c, [.33, .235, .16], film2*.6)
c = mix(c, [.70, .645, .55], peak*(1-film)*.4)                                          # worn high points
c = mix(c, c*np.float32([.30, .25, .20]), crev*.92)
# --- coralline algae: colonies with lobed margins that meet in raised seams
cell = 11.; q = np.floor((P-P.min(0))/cell).astype(np.int64); dimc = q.max(0)+1; key = np.ravel_multi_index(q.T, dimc); order = np.argsort(key, kind='stable'); ks = key[order]
def near(p, r):
    a = np.maximum(np.floor((p-r-P.min(0))/cell).astype(int), 0); b = np.minimum(np.floor((p+r-P.min(0))/cell).astype(int), dimc-1); out = []
    for x in range(a[0], b[0]+1):
        for y in range(a[1], b[1]+1):
            k0 = (x*dimc[1]+y)*dimc[2]; i, j = np.searchsorted(ks, [k0+a[2], k0+b[2]+1]); out.append(order[i:j])
    s = np.concatenate(out) if out else np.zeros(0, int); return s
lob = (fbm(P, 7, 2, 31)-.5)*1.5+(fbm(P, 2.6, 2, 32)-.5)*.7; area = float(np.linalg.norm(np.cross(P[F[:, 1]]-P[F[:, 0]], P[F[:, 2]]-P[F[:, 0]]), axis=1).sum()/2); clump = sstep(.44, .60, fbm(P, 60*scale**.6, 3, 41))
prob = (.012+light**1.6)*(.04+clump)*(1-.75*sstep(.55, .8, cw)); e1 = np.full(n, -9, np.float32); e2 = e1.copy(); kind = np.zeros(n, np.int16); prob = prob/prob.sum(); ns = int(area/190); seeds = rng.choice(n, ns, p=prob); rr = np.clip(rng.lognormal(math.log(6.2), .5, ns), 2, 19)*scale**.35
for i, (j, r) in enumerate(zip(seeds, rr)):
    s = near(P[j], r*1.7); d = P[s]-P[j]; e = r-np.sqrt(np.einsum('ij,ij->i', d, d))+lob[s]*r*.55; k = (e > e2[s]) & (smN[s]@smN[j] > -.1); s = s[k]; e = e[k]; w = e > e1[s]; e2[s] = np.where(w, e1[s], e); kind[s[w]] = i; e1[s[w]] = e[w]
PAL = np.float32([[.47, .285, .375], [.53, .315, .40], [.57, .36, .425], [.60, .40, .445], [.50, .33, .43], [.42, .28, .39]]); hue = np.clip((fbm(P[seeds], 90*scale**.5, 2, 45)-.28)/.44, 0, 1)*4.99+rng.normal(0, .55, ns); hue = np.clip(hue, 0, 4.99); hi0 = hue.astype(int); ft = (hue-hi0)[:, None]; pal = ((PAL[hi0]*(1-ft)+PAL[hi0+1]*ft)*rng.uniform(.74, 1.2, (ns, 1))*[1.03, 1.0, .93]).astype(np.float32); pal = pal*.82+pal.mean(1, keepdims=True)*.18   # neighbours share a hue; it drifts over the rock
wear = sstep(.56, .72, fbm(P, 6, 3, 51)+.2*peak); m = sstep(-.1, .45, e1)*(1-.8*wear); age = np.clip(e1/7, 0, 1); cc = pal[kind]*(1+.22*(n5-.5)+.26*(n2-.5)+.35*(n15-.5)+.08*np.sin(e1*2.6+n5*5))[:, None]; cc = mix(cc, cc*.86+np.float32([.05, .035, .045]), age*.6); cc = mix(cc, [.74, .60, .62], np.exp(-((e1-.7)/.55)**2)*.75); cc *= (.82+.18*np.clip(lum, .5, 1.3)); cc = mix(cc, cc*np.float32([.36, .30, .33]), crev*.85)
seam = np.exp(-((e1-e2)/.55)**2)*(e2 > 0); cc = mix(cc, [.70, .54, .58], seam*.5); edge = np.clip(e1-3.4*wear, -4, 4); lift = m*(.42*sstep(-.1, 1.1, e1)+.22*np.exp(-((e1-.9)/.6)**2)+.18*seam+.16*(n2-.45))*scale**.3; log('coralline', ns, 'cover', round(float(m.mean()), 3))
# --- small life: spirorbid worm rings, sponge smears in the shade, pink forams
def dabs(count, p, rlo, rhi, colour, up, ring):
    global c, lift
    for j in rng.choice(n, max(count, 1), p=p/p.sum()):
        r = rng.uniform(rlo, rhi); s = near(P[j], r*1.3); d = np.linalg.norm(P[s]-P[j], axis=1)+(n2[s]-.5)*r*.5; a = sstep(r, r*.72, d); 
        if ring: a = a*(1-.75*sstep(r*.42, r*.15, d))
        c[s] = mix(c[s], colour, a*.8); cc[s] = mix(cc[s], colour, a*.8); lift[s] = np.maximum(lift[s], a*up*r)
cl2 = sstep(.52, .66, fbm(P, 30, 2, 61)); dabs(int(area/1500), cl2*(1-crev)+.02, max(.6, h*1.3), max(1.0, h*2.), [.74, .71, .65], .5, True)
dabs(int(area/9000), sstep(.3, .7, crev)*(1-light)+1e-4, 2, 5, [.45, .22, .12], .1, False); dabs(int(area/14000), 1-crev, .6, 1.0, [.48, .13, .16], .6, False)
dust = np.clip(sstep(.35, .95, smN[:, 2])*(1-sstep(.62, .86, cf))*(.45+.55*sstep(.48, .6, cs))*(.5+fbm(P, 12, 3, 71)), 0, 1); dd = dust*sstep(.5, .62, cs)*.45; c = mix(c, [.60, .56, .48], dd); cc = mix(cc, [.60, .56, .48], dd)
rough = np.clip(.9-.22*m+.03*film, 0, 1); linear = lambda c: (lambda c: np.where(c <= .04045, c/12.92, ((c+.055)/1.055)**2.4))(np.clip(c, .02, .92)); lin = linear(c); linc = linear(cc)
P = P+N*lift[:, None]; mask = np.stack([m, dust, crev], 1).astype(np.float32); log('painted')
# --- scene for baking, in mm
wipe(); sc = cycles(1, 512); sc.cycles.use_denoising = False
hi = to_mesh('hi', P, F, dict(col=lin, colc=linc, edge=edge, mask=mask, rough=rough))
def material(name): m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; [nt.nodes.remove(x) for x in list(nt.nodes)]; return m, nt
hm, nt = material('hi'); hi.data.materials.append(hm); new = nt.nodes.new; lk = nt.links.new; out = new('ShaderNodeOutputMaterial'); em = new('ShaderNodeEmission'); pb = new('ShaderNodeBsdfPrincipled'); at = {a: new('ShaderNodeAttribute') for a in ('col', 'colc', 'edge', 'mask', 'rough')}; [setattr(v, 'attribute_name', k) for k, v in at.items()]
def box(img, cs, tile):
    tc = new('ShaderNodeTexCoord'); mp = new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1/tile,)*3; t = new('ShaderNodeTexImage'); t.projection = 'BOX'; t.projection_blend = .3; t.image = img; img.pack(); lk(tc.outputs['Object'], mp.inputs[0]); lk(mp.outputs[0], t.inputs[0]); return t
# coral_ground_02 as micro relief and grain: high-passed so only the grit stays
disp = read_img(SRC/'coral_ground_02_disp_4k.jpg', 'Non-Color', 2048)[..., 0]; hp = disp-blur(disp[None], 24, 2)[0]; hp = np.clip(hp/ (hp.std()*5)+.5, 0, 1); dif = read_img(SRC/'coral_ground_02_diff_4k.jpg', None, 2048)[..., :3].mean(-1); dh = dif-blur(dif[None], 14, 2)[0]; dh = np.clip(dh/(dh.std()*6)+.5, 0, 1)
TILE = {1: 330, 2: 300, 3: 300, 4: 210, 5: 170}[ID]; ti = box(np_img('hp', hp, 'Non-Color'), 'Non-Color', TILE); td = box(np_img('dh', dh, 'Non-Color'), 'Non-Color', TILE*.71)
bp = new('ShaderNodeBump'); bp.inputs['Strength'].default_value = 1; bp.inputs['Distance'].default_value = 1.1*scale**.5; ad = new('ShaderNodeMath'); ad.operation = 'MULTIPLY_ADD'; lk(ti.outputs[0], ad.inputs[0]); ad.inputs[1].default_value = 1.; ml = new('ShaderNodeMath'); ml.operation = 'MULTIPLY'; lk(td.outputs[0], ml.inputs[0]); ml.inputs[1].default_value = .55; lk(ml.outputs[0], ad.inputs[2]); lk(ad.outputs[0], bp.inputs['Height']); lk(bp.outputs[0], pb.inputs['Normal'])
mr = new('ShaderNodeMapRange'); lk(td.outputs[0], mr.inputs[0]); mr.inputs[3].default_value = .55; mr.inputs[4].default_value = 1.45; cm = new('ShaderNodeVectorMath'); cm.operation = 'SCALE'
def mth(op, a, b, c=None):
    x = new('ShaderNodeMath'); x.operation = op
    for i, v in enumerate((a, b, c)):
        if v is None: continue
        if isinstance(v, (int, float)): x.inputs[i].default_value = v
        else: lk(v, x.inputs[i])
    return x.outputs[0]
# margin of the coralline follows the grit, texel by texel; low pores collect dark detritus
jit = mth('ADD', mth('MULTIPLY_ADD', ti.outputs[0], 2.6, -1.3), mth('MULTIPLY_ADD', td.outputs[0], 1.6, -.8)); em_ = new('ShaderNodeMapRange'); em_.interpolation_type = 'SMOOTHSTEP'; lk(mth('ADD', at['edge'].outputs['Fac'], jit), em_.inputs[0]); em_.inputs[1].default_value = -.12; em_.inputs[2].default_value = .28
mx = new('ShaderNodeMix'); mx.data_type = 'RGBA'; lk(em_.outputs[0], mx.inputs['Factor']); lk(at['col'].outputs[0], mx.inputs[6]); lk(at['colc'].outputs[0], mx.inputs[7]); po = new('ShaderNodeMapRange'); po.interpolation_type = 'SMOOTHSTEP'; lk(ti.outputs[0], po.inputs[0]); po.inputs[1].default_value = .22; po.inputs[2].default_value = .5; po.inputs[3].default_value = .38; gm = mth('MULTIPLY', mr.outputs[0], po.outputs[0]); lk(mx.outputs[2], cm.inputs[0]); lk(gm, cm.inputs['Scale'])
def src(which):
    for l in list(out.inputs[0].links): nt.links.remove(l)
    for l in list(em.inputs[0].links): nt.links.remove(l)
    if which in ('col', 'mask', 'rough'): lk(cm.outputs[0] if which == 'col' else at[which].outputs[0 if which == 'mask' else 'Fac'], em.inputs[0]); lk(em.outputs[0], out.inputs[0])
    else: lk(pb.outputs[0], out.inputs[0])
sc.world = bpy.data.worlds.new('w'); sc.world.light_settings.distance = 42*scale**.5
stats = {}
def charts(o, res):
    """few, large planar charts: faces pick one of 26 directions, neighbours vote, slivers join a neighbour"""
    P, F = from_mesh(o); nf = len(F); fn = np.cross(P[F[:, 1]]-P[F[:, 0]], P[F[:, 2]]-P[F[:, 0]]); fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-9); ed = np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1); k = ed[:, 0]*len(P)+ed[:, 1]; fi = np.tile(np.arange(nf), 3); od = np.argsort(k, kind='stable'); k = k[od]; fi = fi[od]; e = np.flatnonzero(k[1:] == k[:-1]); A, B = fi[e], fi[e+1]
    dirs = np.array([(x, y, z) for x in (-1, 0, 1) for y in (-1, 0, 1) for z in (-1, 0, 1) if x or y or z], float); dirs /= np.linalg.norm(dirs, axis=1, keepdims=True); sc0 = fn@dirs.T; ok = sc0 > .34; soft = fn.copy()
    for _ in range(4): t = soft.copy(); np.add.at(t, A, soft[B]); np.add.at(t, B, soft[A]); soft = t/np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9)
    base = np.where(ok, .5*sc0+.5*(soft@dirs.T), -9); lab = base.argmax(1)
    for it in range(40):
        v = np.zeros((nf, 26)); np.add.at(v, (A, lab[B]), 1.); np.add.at(v, (B, lab[A]), 1.); new = (base+.34*v).argmax(1); upd = rng.random(nf) < .6; lab = np.where(upd, new, lab)
    def comp():
        s = lab[A] == lab[B]; L = np.arange(nf); u, w = A[s], B[s]
        while True:
            a, b = L[u], L[w]; d = a != b
            if not d.any(): return L
            u, w, a, b = u[d], w[d], a[d], b[d]; np.minimum.at(L, np.maximum(a, b), np.minimum(a, b))
            while (L[L] != L).any(): L = L[L]
    for it in range(12):
        C = comp(); size = np.bincount(C, minlength=nf); small = size[C] < 14; v = np.zeros((nf, 26)); np.add.at(v, (A, lab[B]), size[C[B]]*1.); np.add.at(v, (B, lab[A]), size[C[A]]*1.); v[sc0 < .08] = 0; v[np.arange(nf), lab] = 0; m = small & (v.max(1) > 0) & (rng.random(nf) < .8); lab = np.where(m, v.argmax(1), lab)
    C = comp(); D = dirs[lab]; a = np.cross(np.where(np.abs(D[:, 2:3]) < .9, [[0, 0, 1.]], [[0, 1., 0]]), D); a /= np.linalg.norm(a, axis=1, keepdims=True); b = np.cross(D, a); T = P[F]; U = np.stack([np.einsum('ijk,ik->ij', T, a), np.einsum('ijk,ik->ij', T, b)], -1)
    # give each chart its own space on a wide grid so the packer sees separate islands
    u, ci = np.unique(C, return_inverse=True); g = int(np.ceil(np.sqrt(len(u)))); span = 1.2*(P.max(0)-P.min(0)).max(); U = (U-U.reshape(-1, 2).min(0)); U += np.stack([ci % g, ci//g], 1)[:, None]*span; U /= g*span; me = o.data; lay = me.uv_layers.new(name='UVMap'); lay.data.foreach_set('uv', U.astype(np.float32).ravel()); me.update()
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.seams_from_islands(mark_seams=True); bpy.ops.uv.unwrap(method='ANGLE_BASED', fill_holes=True, margin=0); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=3.5/res, margin_method='FRACTION', shape_method='CONCAVE', rotate=True, rotate_method='ANY'); bpy.ops.object.mode_set(mode='OBJECT'); log('charts', len(u))
def make(tag, lP, lF, res, path):
    o = to_mesh(tag, fin(lP), lF); bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    charts(o, res)
    me = o.data; uv = np.empty(len(me.loops)*2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2); U = uv.reshape(-1, 3, 2); d1 = U[:, 1]-U[:, 0]; d2 = U[:, 2]-U[:, 0]; use = np.abs(d1[:, 0]*d2[:, 1]-d1[:, 1]*d2[:, 0]).sum()/2; T3 = fin(lP)[lF]; e1_, e2_ = T3[:, 1]-T3[:, 0], T3[:, 2]-T3[:, 0]; l1 = np.linalg.norm(e1_, axis=1); xx = e1_/np.maximum(l1, 1e-6)[:, None]; e2x = (e2_*xx).sum(1); e2y = np.linalg.norm(e2_-e2x[:, None]*xx, axis=1); J = np.stack([d1/np.maximum(l1, 1e-6)[:, None], (d2-d1*(e2x/np.maximum(l1, 1e-6))[:, None])/np.maximum(e2y, 1e-6)[:, None]], -1); sv = np.linalg.svd(J, compute_uv=False); med = np.median(sv[:, 0]); log(tag, 'uv use', round(float(use), 3), 'texel mm', round(1/med/res, 3), 'smallest-axis scale p1/p5/p50', (np.percentile(sv[:, 1], [1, 5, 50])/med).round(2))
    m2, n2t = material(f'rock-{ID}'); me.materials.append(m2); tn = n2t.nodes.new('ShaderNodeTexImage'); n2t.nodes.active = tn; b = sc.render.bake; b.use_selected_to_active = True; b.cage_extrusion = 2.6*(1 if tag == 'close' else 2)*scale**.5; b.max_ray_distance = 0; b.margin = 10; b.margin_type = 'EXTEND'; hi.select_set(True); im = {}
    for k, typ, spp, cs in (('col', 'EMIT', 4, 'sRGB'), ('mask', 'EMIT', 1, 'Non-Color'), ('rough', 'EMIT', 1, 'Non-Color'), ('nor', 'NORMAL', 4, 'Non-Color'), ('ao', 'AO', 48, 'Non-Color')):
        r = min(1024, res) if k == 'mask' else res; i = bpy.data.images.new(f'{tag}_{k}', r, r); i.colorspace_settings.name = cs; tn.image = i; src(k); sc.cycles.samples = spp; bpy.ops.object.bake(type=typ, normal_space='TANGENT'); im[k] = i; log('  baked', k)
    ao = img_np(im['ao'])[..., 0]; ao = blur(ao[None], 1, 1)[0]; ro = img_np(im['rough'])[..., 0]; orm = np_img(f'{tag}_orm', np.stack([ao, ro, np.zeros_like(ao)], -1), 'Non-Color'); ms = img_np(im['mask'])
    vi = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', vi); L = np.c_[sample_uv(ms, uv)[:, :3], sample_uv(blur(ao[None], 3, 1)[0], uv)]; cnt = np.bincount(vi, minlength=len(lP)); V = np.stack([np.bincount(vi, L[:, k], len(lP))/np.maximum(cnt, 1) for k in range(4)], 1)
    ca = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', V.astype(np.float32).ravel()); me.color_attributes.active_color = ca; me.color_attributes.render_color_index = 0
    # export material
    p = n2t.nodes.new('ShaderNodeBsdfPrincipled'); ou = n2t.nodes.new('ShaderNodeOutputMaterial'); n2t.links.new(p.outputs[0], ou.inputs[0]); tn.image = im['col']; n2t.links.new(tn.outputs[0], p.inputs['Base Color']); p.inputs['Metallic'].default_value = 0
    t2 = n2t.nodes.new('ShaderNodeTexImage'); t2.image = im['nor']; nm = n2t.nodes.new('ShaderNodeNormalMap'); n2t.links.new(t2.outputs[0], nm.inputs['Color']); n2t.links.new(nm.outputs[0], p.inputs['Normal']); t3 = n2t.nodes.new('ShaderNodeTexImage'); t3.image = orm; sp = n2t.nodes.new('ShaderNodeSeparateColor'); n2t.links.new(t3.outputs[0], sp.inputs[0]); n2t.links.new(sp.outputs[1], p.inputs['Roughness'])
    g = bpy.data.node_groups.get('glTF Material Output') or bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
    if not len(g.interface.items_tree): g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    gn = n2t.nodes.new('ShaderNodeGroup'); gn.node_tree = g; n2t.links.new(sp.outputs[0], gn.inputs[0])
    for i in (im['col'], im['nor'], orm): i.pack()
    me.transform(mathutils.Matrix.Scale(.001, 4)); hi.select_set(False); o.select_set(True); bpy.context.view_layer.objects.active = o; o.name = me.name = path.stem
    bpy.ops.export_scene.gltf(filepath=str(path), export_format='GLB', use_selection=True, export_tangents=True, export_normals=True, export_texcoords=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_image_format='JPEG', export_jpeg_quality=88, export_yup=True, export_animations=False, export_apply=False)
    stats[tag] = len(lF); log('wrote', path.name, round(path.stat().st_size/1e6, 1), 'MB'); return o
cP, cF = Z['cP'], Z['cF']; a = make('close', cP, cF, RES, PUB/f'rock-{ID}.glb'); make('mid', Z['mP'], Z['mF'], 1024, PUB/f'rock-{ID}-mid.glb')
# --- collision spheres and attachment points
Q = fin(cP); QN = normals(Q, cF); stepg = max(4., 7*scale); G = np.stack(np.meshgrid(*[np.arange(l, u, stepg) for l, u in zip(Q.min(0), Q.max(0))], indexing='ij'), -1).reshape(-1, 3).astype(np.float32); ins = Vol(O2, Z['occ_lo']/2, 2*H).sample((G/fit-off).astype(np.float32)) > .5; G = G[ins]; sub = Q[rng.choice(len(Q), min(9000, len(Q)), replace=False)]
dd = np.concatenate([np.sqrt(((g[:, None]-sub[None])**2).sum(-1)).min(1) for g in np.array_split(G, max(1, len(G)//400))]); left = np.ones(len(G), bool); sph = []
while left.mean() > .04 and len(sph) < 60:
    cand = rng.choice(len(G), min(1500, len(G)), replace=False, p=(dd+.1)/(dd+.1).sum()); gain = [(left & (((G-G[j])**2).sum(1) < (dd[j]+stepg*.5)**2)).sum() for j in cand]; j = cand[int(np.argmax(gain))]
    if max(gain) == 0: break
    left &= ((G-G[j])**2).sum(1) >= (dd[j]+stepg*.5)**2; sph.append([*G[j], float(dd[j]+stepg*.35)])
rad = 9*scale**.5; A = np.linalg.norm(np.cross(Q[cF[:, 1]]-Q[cF[:, 0]], Q[cF[:, 2]]-Q[cF[:, 0]]), axis=1); vA = sum(np.bincount(cF[:, k], A, len(Q)) for k in range(3)); cand = np.flatnonzero(QN[:, 2] > .55); cand = rng.choice(cand, min(2500, len(cand)), replace=False); S = []
for j in cand:
    d = Q-Q[j]; r2 = (d**2).sum(1); s = r2 < rad**2; nn = (QN[s]*vA[s, None]).sum(0); nn /= np.linalg.norm(nn); flat = np.abs(d[s]@nn).mean()/rad; hd = d@nn; lat = np.sqrt(np.maximum(r2-hd**2, 0)); block = ((hd > 6*scale**.5) & (lat < (14+hd*.7)*scale**.5) & (hd < 80)).sum(); S.append((nn[2]*1.2-flat*3-min(block, 60)/15-(QN[s]@nn < .1).mean()+.25*Q[j, 2]/Q[:, 2].max(), nn))
sco = np.array([x[0] for x in S]); led = []; gap = 26*scale; want = {1: 12, 2: 11, 3: 10, 4: 8, 5: 6}[ID]
while len(led) < want:
    ok = np.array([all(np.linalg.norm(Q[j]-Q[l[0]]) > gap*1.6 for l in led) for j in cand]) & (sco > -9)
    if not ok.any(): gap *= .8; continue
    k = int(np.argmax(np.where(ok, sco, -99))); led.append((cand[k], S[k][1], sco[k]))
yup = lambda v: [round(float(v[0]), 4), round(float(v[2]), 4), round(float(-v[1]), 4)]
json.dump(dict(id=f'rock-{ID}', size=yup((Q.max(0)-Q.min(0))/1000*np.array([1, -1, 1])), triangles=stats['close'], trianglesMid=stats['mid'], spheres=[[*yup(np.array(s[:3])/1000), round(s[3]/1000, 4)] for s in sph], ledges=[[*yup(Q[j]/1000), *yup(nn)] for j, nn, _ in led]), open(CACHE/f'rock-{ID}.json', 'w')); log('spheres', len(sph), 'ledges', len(led), 'scores', [round(float(l[2]), 2) for l in led])
