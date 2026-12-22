"""Shared shapes for the torch coral's base: where the heads are, how the stalks run, noise, baking and GLB writing.
Everything is in metres, y up (glTF space). Blender objects get the same numbers unrotated; the GLB is written here directly."""
import bpy, json, math, pathlib, struct
import numpy as np
ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC, OUT, BUILD, ART = ROOT/'assets/src-cache', ROOT/'public/assets/torch', ROOT/'assets/torch/build', ROOT/'assets/torch'
BUILD.mkdir(exist_ok=True)
MM = 1e-3
unit = lambda v: v/np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)
def smooth(a, b, x): t = np.clip((x-a)/(b-a), 0, 1); return t*t*(3-2*t)

def load():
    meta = json.loads((OUT/'torch.json').read_text()); blob = (OUT/'torch.bin').read_bytes()
    return {k: np.frombuffer(blob, '<f4', int(np.prod(l['shape'])), l['offset']).reshape(l['shape']).astype(np.float64) for k, l in meta['layout'].items()}
D = load(); HEADS = D['heads']; NH = len(HEADS)
ROOTS = D['chains'][:, 0, :3]; OWNER = D['tentacles'][:, 3].astype(int)

def frame(h):
    a = HEADS[h, 4:7]; u = unit(np.cross(a, [0.3, 0.1, 1.0])); return a, u, np.cross(a, u)     # same frame as settle.py
def outline(h, th): return HEADS[h, 3]*(1+0.13*np.cos(2*th+h))                                  # same oval as settle.py

# ---------- noise ----------
def _hash(i, seed):
    n = (i[..., 0].astype(np.uint32)*np.uint32(374761393)+i[..., 1].astype(np.uint32)*np.uint32(668265263)+i[..., 2].astype(np.uint32)*np.uint32(2246822519)+np.uint32(seed*3266489917 & 0xffffffff))
    n = (n ^ (n >> np.uint32(13)))*np.uint32(1274126177); n = (n ^ (n >> np.uint32(16)))*np.uint32(2654435769); return ((n ^ (n >> np.uint32(15)))/4294967295.0).astype(np.float32)
def noise(p, size, seed=0):
    """Smooth value noise, -1..1, feature size in metres."""
    q = p/size+1000.0; i = np.floor(q).astype(np.int64); f = (q-i).astype(np.float32); f = f*f*f*(f*(f*6-15)+10); r = 0
    for c in np.ndindex(2, 2, 2):
        w = 1
        for a in range(3): w = w*(f[..., a] if c[a] else 1-f[..., a])
        r = r+w*_hash(i+np.array(c), seed)
    return r*2-1
def fbm(p, size, octaves=4, seed=0, gain=0.5):
    r, a, t = 0, 1.0, 0
    for o in range(octaves): r = r+a*noise(p+o*0.137, size/2**o, seed+o); t += a; a *= gain
    return r/t
def ring_noise(th, n, seed):
    """Irregular periodic noise around a head: about n waves per turn."""
    c = np.stack([np.cos(th), np.sin(th), np.full_like(th, seed*7.7)], -1); return noise(c, 2*math.pi/n/2, seed)

# ---------- stalks ----------
# Heads share stems the way a phaceloid colony buds: neighbours meet low down, at different heights.
_groups = [dict(heads=(0, 7), node=(-4, -46, -21), base=(-9, -118, -15)),
           dict(heads=(2, 4, 5), node=(-15, -60, 12), base=(-12, -118, 12)),
           dict(heads=(1, 3, 6), node=(20, -38, 7), base=(13, -118, 4))]
_pre = {3: (17, -14, 24), 5: (-3, -8, 2), 2: (-21, -20, 3), 6: (27, -13, 12)}                     # extra way points, mm
STALK_R = np.array([8.3, 7.7, 8.0, 7.4, 8.4, 8.8, 7.6, 8.1])*MM
STRAIGHT = 0.016
def _path(h):
    a, u, v = frame(h); c = HEADS[h, :3]; g = next(g for g in _groups if h in g['heads'])
    pts = [c-a*STRAIGHT]+([np.array(_pre[h])*MM] if h in _pre else [])+[np.array(g['node'])*MM, np.array(g['base'])*MM]
    tan = [-a]+[unit(unit(pts[i+1]-pts[i])+unit(pts[i]-pts[i-1])) for i in range(1, len(pts)-1)]+[np.array([0, -1.0, 0])]
    line = [c-a*STRAIGHT*t for t in np.linspace(0, 1, 9)[:-1]]
    for i in range(len(pts)-1):
        L = np.linalg.norm(pts[i+1]-pts[i]); t = np.linspace(0, 1, 60)[:-1, None]
        line += list((2*t**3-3*t**2+1)*pts[i]+(t**3-2*t**2+t)*L*tan[i]+(3*t**2-2*t**3)*pts[i+1]+(t**3-t**2)*L*tan[i+1])
    line = np.array(line+[pts[-1]]); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    q = np.arange(0, s[-1], 0.002); P = np.stack([np.interp(q, s, line[:, i]) for i in range(3)], 1)
    wob = smooth(0.018, 0.045, q)[:, None]*np.stack([noise(np.c_[q, q*0+h, q*0+k], 0.022, 40+k) for k in range(3)], 1)*0.0016; P = P+wob   # no stalk is a clean curve
    T = unit(np.gradient(P, axis=0)); U = np.zeros_like(P); w = u
    for i in range(len(P)): w = unit(w-T[i]*(w@T[i])); U[i] = w
    return dict(s=q, P=P, T=T, U=U, V=np.cross(U, T)*1.0)                                          # at the head V equals the head's v
PATHS = [_path(h) for h in range(NH)]

def stalk_radius(h, d, th, y=None):
    """Skeleton radius d metres below the head centre."""
    r = STALK_R[h]; rim = outline(h, th)*0.95
    oval = r*(1+0.09*np.cos(2*th+h*1.7)+0.05*np.cos(3*th+h))
    grow = np.interp(d/MM, [30, 60, 110, 160], [0, 0.6, 1.8, 3.2])*MM                              # older skeleton is thicker
    q = d/MM+3*np.cos(th+h)*0.35; collar = 0
    for k, (at, amp) in enumerate(zip(np.array([27, 38, 46, 59, 67, 81, 95, 104])+(h*37 % 11)-5, [0.55, 0.35, 0.6, 0.4, 0.5, 0.35, 0.5, 0.4])):
        x = q-at-1.3*np.cos(2*th+k*1.9+h); collar = collar+amp*np.exp(-np.where(x < 0, (x/0.9)**2, (x/4.2)**2))    # growth stops: a sharp upper lip, then a slow taper
    out = oval+grow+collar*MM*0.8+(rim-oval)*np.exp(-(np.maximum(d-0.003, 0)/0.0085)**1.25)
    return out if y is None else out+0.010*np.exp(-np.maximum(y+0.105, 0)/0.008)

def stalk_coords(p, h):
    """Distance below the head, angle round the stalk and distance from its axis, for points p."""
    S = PATHS[h]; P = S['P'].astype(np.float32); j = np.empty(len(p), int); pf = p.astype(np.float32)
    P2 = (P**2).sum(1)
    for a in range(0, len(p), 200000): j[a:a+200000] = np.argmin(P2[None]-2*pf[a:a+200000]@P.T, axis=1)
    rel = p-S['P'][j]; al = (rel*S['T'][j]).sum(1); rv = rel-al[:, None]*S['T'][j]
    return S['s'][j]+al, np.arctan2((rv*S['V'][j]).sum(1), (rv*S['U'][j]).sum(1)), np.linalg.norm(rv, axis=1)

# ---------- fleshy disc ----------
RINGS = 27
def _lip(h, th):
    wave = 0.55*ring_noise(th, 5, 60+h)+0.45*ring_noise(th, 13, 80+h); return np.clip(8.6+3.6*wave, 5.0, 12.0)*MM, ring_noise(th, 13, 80+h)
def disc_surface(h, th, k):
    """Points for angles th (N) and ring positions k (M, 0..RINGS-1): returns [N, M, 3], radius, depth below the head, lip mask, root swelling."""
    R = outline(h, th)/MM; L, wave = _lip(h, th); L = L/MM; rad, dep = [], []
    Rs = lambda d: stalk_radius(h, np.asarray(d)*MM, th)/MM
    def top(r): rho = r/R; return -(2.0*(1-rho**2)+1.7*np.exp(-(r/3.3)**2))
    o = np.ones_like(R)
    pleat = 0.13*np.cos(11*th+2.0*np.cos(th+h))
    crest = top(0.95)
    for r, z in ((0.04, 3.6), (0.16, 2.2), (0.38+0.4*pleat, 0.75)): rad.append(r*o); dep.append(crest+z)
    rad.append((0.95+pleat)*o); dep.append(crest+0.02)
    for r in (1.8, 2.9, 4.3, 5.8): rad.append(r*o); dep.append(top(r))
    for f in np.linspace(0, 1, 8)[1:]: r = 5.8+(R-5.8)*f; rad.append(r); dep.append(top(r))         # 15 rings to here
    for f in (0.36, 0.74, 1.12, 1.5): rad.append(R+1.9*np.sin(f)); dep.append(1.9*(1-np.cos(f))+0.0*o)
    hang = L-1.9
    for f, th_ in ((0.22, 1.75), (0.45, 1.45), (0.68, 1.45)): d = 1.9+hang*f; rad.append(Rs(d)+th_); dep.append(d)
    puff = 1.85+0.75*wave                                                                          # the edge swells where it hangs low, thins between
    d = 1.9+hang*0.88; rad.append(Rs(d)+puff); dep.append(d)
    d = 1.9+hang; rad.append(Rs(d)+puff*0.72); dep.append(d)
    rad.append(Rs(d)+0.15); dep.append(d-0.25); rad.append(Rs(d)-0.9); dep.append(d-1.3); rad.append(Rs(d)-1.4); dep.append(d-2.2)
    rad, dep = np.stack(rad, 1), np.stack(dep, 1); assert rad.shape[1] == RINGS, rad.shape
    i = np.clip(np.floor(k).astype(int), 0, RINGS-2); t = (k-i)[None]
    def cr(a):
        p = [a[:, np.clip(i+o_, 0, RINGS-1)] for o_ in (-1, 0, 1, 2)]
        return p[1]+0.5*t*(p[2]-p[0]+t*(2*p[0]-5*p[1]+4*p[2]-p[3]+t*(3*(p[1]-p[2])+p[3]-p[0])))
    r, z = np.maximum(cr(rad), 0.02), cr(dep); a, u, v = frame(h); c = HEADS[h, :3]
    slit = 1.9*np.exp(-(r/2.6)**2); g = th[:, None]+h/2                                            # rings close on a slit along the disc's long axis, not on a point
    ex = np.cos(th)[:, None]*r+slit*np.cos(g)*math.cos(-h/2); ey = np.sin(th)[:, None]*r+slit*np.cos(g)*math.sin(-h/2)
    p = c+(ex[..., None]*u+ey[..., None]*v-z[..., None]*a)*MM
    lip = smooth(20, 23, k)[None]*smooth(26, 24, k)[None]*np.ones((len(th), 1))
    return p, r, z, lip
def grid_normals(p):
    """Normals of a [theta, ring] sheet closed in theta (first column repeated at the end)."""
    q = p[:-1]; dt = np.roll(q, -1, 0)-np.roll(q, 1, 0); dk = np.gradient(q, axis=1); n = unit(np.cross(dt, dk)); return np.concatenate([n, n[:1]])
def disc_detail(h, th, k, fine):
    p, r, z, lip = disc_surface(h, th, k); n = grid_normals(p); a, u, v = frame(h)
    if (n[:, 12]@a).mean() < 0: n = -n
    R = outline(h, th)[:, None]/MM; top = smooth(18.5, 16.5, k)[None]; mound = np.zeros(p.shape[:2]); T = np.flatnonzero(OWNER == h); W = np.zeros(p.shape[:2])
    for t in T:                                                                                    # flesh climbs each tentacle root
        rad = D['tentacles'][t, 0]; dr = unit(D['chains'][t, 1, :3]-ROOTS[t]); tilt = 1-np.clip(dr@a, 0, 1)
        e = p-(ROOTS[t]+dr*0.0005); d = np.linalg.norm(e, axis=-1); near = d < rad*3
        w = np.zeros_like(d); w[near] = np.exp(-(d[near]/(rad*1.25))**4)*rad*(0.55+0.62*tilt); mound = mound+w**5; W = np.maximum(W, w)
    mound = mound**0.2*smooth(21, 17, k)[None]
    q = p+n*mound[..., None]; g = np.zeros_like(r)
    ph = th[:, None]+0.05*np.sin(5*th[:, None]+h)+0.02*noise(p, 0.004, 5)
    val = lambda m: np.exp(-(np.sin(m*ph/2)/0.30)**2)
    inner = smooth(2.0, 3.6, r)*smooth(0, 0.3, 1-r/(R*1.05))*(k < 18)
    g = np.maximum(val(24), val(48)*0.8*smooth(3.5, 6.0, r))*inner
    side = smooth(16, 19, k)[None]*smooth(25, 23, k)[None]; stripes = val(40)*side
    if fine:
        q = q-n*(g*0.17*(1-0.8*np.clip(W/0.001, 0, 1))+stripes*0.10+0)[..., None]*MM
        q = q+n*((fbm(p, 0.0022, 3, 11)*0.10+noise(p, 0.0005, 17)*0.018)*smooth(1.5, 3, k)[None])[..., None]*MM   # wet flesh: low, soft, uneven
    mouth = np.clip(smooth(4.5, 1.8, k)[None]*np.ones_like(g)+0.75*g*(1-np.clip(W/0.0012, 0, 1))+0.25*stripes, 0, 1)
    return dict(p=q, r=r, z=z, lip=lip, mouth=mouth, mound=np.clip(W/0.0016, 0, 1), groove=g, stripes=stripes, side=side)

def disc_mesh(h, nth, sub, fine):
    """Quad sheet for one head. sub = samples per ring step."""
    th = np.linspace(0, 2*np.pi, nth+1); k = np.linspace(0, RINGS-1, (RINGS-1)*sub+1); d = disc_detail(h, th, k, fine)
    for key in ('p', 'mouth', 'lip', 'mound', 'groove'): d[key][-1] = d[key][0]
    M = len(k); i, j = np.meshgrid(np.arange(nth), np.arange(M-1), indexing='ij'); f = np.stack([i*M+j, (i+1)*M+j, (i+1)*M+j+1, i*M+j+1], -1).reshape(-1, 4)
    a = frame(h)[0]; m = f[(12*sub)::(M-1)][:8]; q = d['p'].reshape(-1, 3); nn = np.cross(q[m[:, 1]]-q[m[:, 0]], q[m[:, 3]]-q[m[:, 0]])
    if (nn@a).mean() < 0: f = f[:, ::-1]
    uv = np.stack(np.broadcast_arrays((th/(2*np.pi))[:, None], (k/(RINGS-1))[None]), -1)
    cell = np.array([h % 2, h//2]); pad = np.array([0.004, 0.014]); uv = (cell+pad+uv*(1-2*pad))*np.array([0.5, 0.25])
    return d, f, uv.reshape(-1, 2)

# ---------- Blender helpers ----------
def reset(samples=16, res=(640, 640)):
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = samples
    p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'METAL'; p.get_devices()
    for d in p.devices: d.use = True
    sc.cycles.device = 'GPU'; sc.render.resolution_x, sc.render.resolution_y = res; sc.cycles.use_denoising = True; return sc
def mesh(name, v, f, uv=None, cols=None, smooth_=True):
    me = bpy.data.meshes.new(name); f = np.asarray(f); k = f.shape[1]
    me.vertices.add(len(v)); me.vertices.foreach_set('co', np.asarray(v, np.float32).ravel()); me.loops.add(f.size); me.loops.foreach_set('vertex_index', f.ravel().astype(np.int32))
    me.polygons.add(len(f)); me.polygons.foreach_set('loop_start', np.arange(0, f.size, k, dtype=np.int32)); me.polygons.foreach_set('loop_total', np.full(len(f), k, np.int32))
    me.update(calc_edges=True)
    if smooth_: me.polygons.foreach_set('use_smooth', np.ones(len(f), bool))
    if uv is not None: me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.asarray(uv, np.float32)[f.ravel()].ravel())
    for n, c in (cols or {}).items(): c = np.asarray(c, np.float32); c = np.c_[c, np.ones(len(c))] if c.shape[1] == 3 else c; me.color_attributes.new(n, 'FLOAT_COLOR', 'POINT').data.foreach_set('color', c.astype(np.float32).ravel())
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o
def arrays(o):
    me = o.data; me.calc_loop_triangles(); v = np.empty(len(me.vertices)*3, np.float32); me.vertices.foreach_get('co', v)
    t = np.empty(len(me.loop_triangles)*3, np.int32); me.loop_triangles.foreach_get('vertices', t); return v.reshape(-1, 3), t.reshape(-1, 3)
def write_png(path, rgb):
    """rgb float 0..1 as shown (no colour conversion), top row first."""
    h, w = rgb.shape[:2]; im = bpy.data.images.new('w', w, h, alpha=False, float_buffer=False); im.colorspace_settings.name = 'sRGB'
    im.pixels.foreach_set(np.concatenate([np.clip(rgb[::-1], 0, 1), np.ones((h, w, 1))], -1).astype(np.float32).ravel()); im.filepath_raw = str(path); im.file_format = 'PNG' if str(path).endswith('png') else 'JPEG'
    bpy.context.scene.render.image_settings.quality = 93; im.save(quality=93) if not str(path).endswith('png') else im.save(); bpy.data.images.remove(im)
def read_image(path, raw=True):
    im = bpy.data.images.load(str(path)); im.colorspace_settings.name = 'Non-Color' if raw else 'sRGB'; w, h = im.size; a = np.empty(w*h*4, np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im); return a.reshape(h, w, 4)[::-1, :, :3]
def occlusion(points, normals, tris_v, tris_f, reach, rays=40, seed=1):
    """Share of open sky over each point, cosine weighted, 0..1."""
    from mathutils.bvhtree import BVHTree
    from mathutils import Vector
    b = BVHTree.FromPolygons(tris_v.tolist(), tris_f.tolist()); rng = np.random.default_rng(seed); out = np.ones(len(points))
    d = unit(rng.normal(0, 1, (rays, 3)))
    for i, (p, n) in enumerate(zip(points, normals)):
        w = unit(d*0.999+n); o = Vector(p+n*2e-4); out[i] = sum(b.ray_cast(o, Vector(x), reach)[0] is None for x in w)/rays
    return out
def bake(high, low, kind, w, h, extrude, reach, samples=4):
    sc = bpy.context.scene; img = bpy.data.images.new(kind, w, h, alpha=False, float_buffer=True); img.colorspace_settings.name = 'Non-Color'
    m = bpy.data.materials.new('bake'); m.use_nodes = True; n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = img; m.node_tree.nodes.active = n; low.data.materials.clear(); low.data.materials.append(m)
    bpy.ops.object.select_all(action='DESELECT'); high.select_set(True); low.select_set(True); bpy.context.view_layer.objects.active = low; sc.cycles.samples = samples
    kw = dict(normal_space='TANGENT') if kind == 'NORMAL' else {}
    bpy.ops.object.bake(type=kind, use_selected_to_active=True, cage_extrusion=extrude, max_ray_distance=reach, margin=12, **kw)
    a = np.empty(w*h*4, np.float32); img.pixels.foreach_get(a); return a.reshape(h, w, 4)[::-1, :, :3]
def write_glb(path, o, col, base_jpg, normal_jpg, rough):
    """One mesh, one material, own writer: keeps COLOR_0 as linear vec4 and MikkTSpace tangents."""
    me = o.data; me.calc_loop_triangles(); me.calc_tangents(); L = len(me.loops)
    g = lambda n, k, t=np.float32: (lambda a: (me.loops.foreach_get(n, a), a.reshape(L, k))[1])(np.empty(L*k, t))
    vi = g('vertex_index', 1, np.int32)[:, 0]; nor, tan, sg = g('normal', 3), g('tangent', 3), g('bitangent_sign', 1); uv = np.empty(L*2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(L, 2)
    v = np.empty(len(me.vertices)*3, np.float32); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3); t = np.empty(len(me.loop_triangles)*3, np.int32); me.loop_triangles.foreach_get('loops', t)
    row = np.c_[v[vi], nor, uv, tan, sg]; key = np.c_[vi, np.round(np.c_[uv*16384, nor*200, tan*20, sg])].astype(np.int64); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); row, c = row[first], col[vi][first]; idx = inv.ravel()[t]
    data = dict(POSITION=row[:, :3], NORMAL=unit(row[:, 3:6]), TEXCOORD_0=np.c_[row[:, 6], 1-row[:, 7]], TANGENT=np.c_[unit(row[:, 8:11]), row[:, 11]], COLOR_0=np.clip(c, 0, 1))
    blob, views, acc, attr = b'', [], [], {}
    def put(b, target=None):
        nonlocal blob
        blob += b'\0'*(-len(blob) % 4); views.append(dict(buffer=0, byteOffset=len(blob), byteLength=len(b), **(dict(target=target) if target else {}))); blob += b; return len(views)-1
    for n, a in data.items():
        a = a.astype('<f4'); d = dict(bufferView=put(a.tobytes(), 34962), componentType=5126, count=len(a), type=f'VEC{a.shape[1]}')
        if n == 'POSITION': d.update(min=a.min(0).tolist(), max=a.max(0).tolist())
        if n == 'COLOR_0': a = np.round(a*65535).astype('<u2'); views[-1]['byteLength'] = a.nbytes; blob = blob[:views[-1]['byteOffset']]+a.tobytes(); d.update(componentType=5123, normalized=True)
        acc.append(d); attr[n] = len(acc)-1
    acc.append(dict(bufferView=put(idx.astype('<u4').tobytes(), 34963), componentType=5125, count=len(idx), type='SCALAR')); ix = len(acc)-1
    imgs = [dict(bufferView=put(pathlib.Path(p).read_bytes()), mimeType='image/jpeg', name=pathlib.Path(p).stem) for p in (base_jpg, normal_jpg)]
    js = dict(asset=dict(version='2.0', generator='reef-tank torchlib'), scene=0, scenes=[dict(nodes=[0])], nodes=[dict(mesh=0, name=path.stem)], meshes=[dict(name=path.stem, primitives=[dict(attributes=attr, indices=ix, material=0)])],
              materials=[dict(name=path.stem, pbrMetallicRoughness=dict(baseColorTexture=dict(index=0), metallicFactor=0, roughnessFactor=rough), normalTexture=dict(index=1))], textures=[dict(source=0, sampler=0), dict(source=1, sampler=0)],
              samplers=[dict(magFilter=9729, minFilter=9987)], images=imgs, accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(blob)+(-len(blob) % 4))])
    j = json.dumps(js, separators=(',', ':')).encode(); j += b' '*(-len(j) % 4); blob += b'\0'*(-len(blob) % 4)
    path.write_bytes(struct.pack('<III', 0x46546C67, 2, 28+len(j)+len(blob))+struct.pack('<II', len(j), 0x4E4F534A)+j+struct.pack('<II', len(blob), 0x004E4942)+blob)
    print('GLB', path.name, 'tris', len(idx)//3, 'verts', len(row), 'MB', round(path.stat().st_size/1e6, 2), 'min', row[:, :3].min(0).round(4).tolist(), 'max', row[:, :3].max(0).round(4).tolist())
