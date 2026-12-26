"""Zekeriyaköy 3D sahnesinin verisini hazırlar.

Kullanım: python3 tools/prep3d.py <ham veri klasörü> 3d/data
Ham veri: tools/ov.py ile seg/bld/lu/lc/land/inf/pl.parquet, Copernicus DEM (cop.tif),
Terrarium karoları (tiles/14_x_y.png, sadece uzak arazi) ve Sentinel-2 kırpıntısı (s2.npz, tools/s2crop.py).

Koordinatlar: x doğu, z güney, metre; dosyada santimetre tamsayı.
"""
import sys, json, math, collections, glob, os, random
import numpy as np, pyarrow.parquet as pq, rasterio, shapely, mapbox_earcut as earcut
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
import shapely.affinity
from shapely import wkb
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union, substring, transform, linemerge
from shapely.strtree import STRtree

D, OUT = sys.argv[1], sys.argv[2]
LON0, LAT0 = 29.0178, 41.2060
KX, KY = 111320 * math.cos(math.radians(LAT0)), 111050
HALF, CELL = 1160, 8
N = 2 * HALF // CELL                         # hücre sayısı (kenar başına)
rnd = random.Random(7)
P = lambda lon, lat, *_: ((lon - LON0) * KX, (LAT0 - lat) * KY)
AREA = box(-HALF + 2, -HALF + 2, HALF - 2, HALF - 2)
def rows(name):
    for r in pq.read_table(f'{D}/{name}.parquet').to_pylist():
        g = transform(lambda x, y, z=None: ((np.asarray(x) - LON0) * KX, (LAT0 - np.asarray(y)) * KY), wkb.loads(r['geometry']))
        if g.intersects(AREA): yield r, g
polys = lambda g: [] if g.is_empty else [g] if g.geom_type == 'Polygon' else [p for q in getattr(g, 'geoms', []) for p in polys(q)]
lines = lambda g: [] if g.is_empty else [g] if g.geom_type in ('LineString', 'LinearRing') else [p for q in getattr(g, 'geoms', []) for p in lines(q)]
cm = lambda a: [int(round(v * 100)) for v in np.asarray(a, float)[..., :2].ravel()]
prim = lambda r: (r['names'] or {}).get('primary')

# ---------------------------------------------------------------- arazi
dem = rasterio.open(f'{D}/cop.tif'); demA = dem.read(1).astype(float)
def demz(x, z):
    c, r = ~dem.transform * (LON0 + np.asarray(x) / KX, LAT0 - np.asarray(z) / KY)
    return map_coordinates(demA, [r - .5, c - .5], order=3, mode='nearest')
ax = np.arange(-HALF - 80, HALF + 81, CELL)
gx, gz = np.meshgrid(ax, ax)
base = gaussian_filter(demz(gx, gz), 36 / CELL)          # yüzey modelindeki ev/ağaç gürültüsünü bastır
def bz(x, z):
    return map_coordinates(base, [(np.asarray(z) + HALF + 80) / CELL, (np.asarray(x) + HALF + 80) / CELL], order=1, mode='nearest')

# ---------------------------------------------------------------- yollar
W = dict(primary=8, secondary=7.4, tertiary=7, residential=6.4, unclassified=6, living_street=5.6, service=4.4, track=3, path=1.8, footway=2, steps=2, cycleway=2.4, pedestrian=5)
CLS = dict(primary=1, secondary=2, tertiary=3, residential=4, unclassified=4, living_street=4, service=5, track=6)
edges, nodes, nidx, names, names_i = [], [], {}, [], {}
raw = collections.defaultdict(list)
def nm(s):
    if not s: return -1
    if s not in names_i: names_i[s] = len(names); names.append(s)
    return names_i[s]
def node(k, p):
    if k not in nidx: nidx[k] = len(nodes); nodes.append(p)
    return nidx[k]
for r, g in rows('seg'):
    c = r['class']
    if r['subtype'] != 'road' or c not in W: continue
    fl = {v for f in r['road_flags'] or [] for v in f['values']}
    if 'is_tunnel' in fl or 'is_under_construction' in fl: continue
    one = any(a['access_type'] == 'denied' and (a['when'] or {}).get('heading') == 'backward' for a in r['access_restrictions'] or [])
    w = W[c]
    if one: w = {'primary': 7, 'secondary': 6.2, 'tertiary': 5.6}.get(c, 4.6)
    if 'is_link' in fl: w = 4.6
    if r['subclass'] == 'driveway': w = 3.4
    for l in lines(g.intersection(AREA)): raw[c].append((l, w, one, r['subclass'], prim(r)))
    if c not in CLS or r['subclass'] in ('driveway', 'parking_aisle'): continue
    con = sorted(r['connectors'], key=lambda q: q['at'])
    for a, b in zip(con, con[1:]):
        if b['at'] - a['at'] < 1e-9: continue
        s = substring(g, a['at'], b['at'], normalized=True)
        if s.length < .2: continue
        parts = lines(s.intersection(AREA))
        for q in parts:
            q = q.simplify(.15); cs = list(q.coords)
            ka = a['connector_id'] if Point(cs[0]).distance(Point(s.coords[0])) < .1 else ('cut', len(edges), 0)
            kb = b['connector_id'] if Point(cs[-1]).distance(Point(s.coords[-1])) < .1 else ('cut', len(edges), 1)
            edges.append(dict(a=node(ka, cs[0]), b=node(kb, cs[-1]), cs=cs, w=w, cls=CLS[c], one=one, name=nm(prim(r))))
# yalnızca en büyük bağlı parça
adj = collections.defaultdict(list)
for i, e in enumerate(edges): adj[e['a']].append(i); adj[e['b']].append(i)
seen, best = set(), set()
for s0 in list(adj):
    if s0 in seen: continue
    comp, st = {s0}, [s0]
    while st:
        for ei in adj[st.pop()]:
            for v in (edges[ei]['a'], edges[ei]['b']):
                if v not in comp: comp.add(v); st.append(v)
    seen |= comp
    if len(comp) > len(best): best = comp
edges = [e for e in edges if e['a'] in best]
used = sorted({n for e in edges for n in (e['a'], e['b'])}); remap = {n: i for i, n in enumerate(used)}
for e in edges: e['a'], e['b'] = remap[e['a']], remap[e['b']]
nodes = [nodes[n] for n in used]
print('kenar', len(edges), 'düğüm', len(nodes), 'km', round(sum(LineString(e['cs']).length for e in edges) / 1000, 1))

def surf(classes, sub=None, extra=0):
    return unary_union([l.buffer(w / 2 + extra, quad_segs=5) for c in classes for l, w, o, s, n in raw[c] if sub is None or s in sub])
MAIN = ('primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street')
road = surf(MAIN).buffer(3.2, quad_segs=5).buffer(-3.2, quad_segs=5).simplify(.05)       # köşe kavisleri
road = unary_union([Polygon(p.exterior, [h for h in p.interiors if Polygon(h).area > 6]) for p in polys(road)]).intersection(AREA)
parking = unary_union([g for r, g in rows('inf') if r['class'] == 'parking' and g.geom_type == 'Polygon'])
serv = unary_union([surf(('service',)), parking]).intersection(AREA).difference(road)
path = surf(('footway', 'path', 'track', 'steps', 'cycleway', 'pedestrian')).intersection(AREA).difference(unary_union([road, serv]))
bld = [(r, g) for r, g0 in rows('bld') for g in polys(g0.buffer(0))]
bldU = unary_union([g for r, g in bld])
walkFull = unary_union([l.buffer(w / 2 + (2.4 if c in ('primary', 'secondary', 'tertiary') else 1.5), quad_segs=5) for c in MAIN for l, w, *_ in raw[c]])
walk = walkFull.intersection(AREA).difference(unary_union([road.buffer(.01), serv, path])).buffer(-.25).buffer(.25)
walk = unary_union([p for p in polys(walk) if p.area > 3]).simplify(.08)
paved = unary_union([road, serv, path, walk])
print('asfalt m²', round(road.area), 'kaldırım', round(walk.area))

# araziyi yolların altında düzle: yakın yol ekseninin kotuna çek
pts = np.array([p for c in list(MAIN) + ['service'] for l, *_ in raw[c] for p in (l.interpolate(t).coords[0] for t in np.arange(0, l.length + 3, 4))])
ptz = bz(pts[:, 0], pts[:, 1]); tree = cKDTree(pts)
g1 = np.arange(-HALF, HALF + 1, CELL); X, Z = np.meshgrid(g1, g1)
q = np.c_[X.ravel(), Z.ravel()]; d, ix = tree.query(q, k=10)
wt = 1 / (d + .8) ** 2; hr = (wt * ptz[ix]).sum(1) / wt.sum(1)
t = np.clip((d[:, 0] - 6) / 18, 0, 1); t = t * t * (3 - 2 * t)
H = (hr * (1 - t) + bz(q[:, 0], q[:, 1]) * t).reshape(N + 1, N + 1)
def hz(x, z):
    fx, fz = (np.asarray(x, float) + HALF) / CELL, (np.asarray(z, float) + HALF) / CELL
    i, j = np.clip(fx.astype(int), 0, N - 1), np.clip(fz.astype(int), 0, N - 1); fx, fz = fx - i, fz - j
    a, b, c, e = H[j, i], H[j, i + 1], H[j + 1, i], H[j + 1, i + 1]
    return np.where(fx >= fz, a + (b - a) * fx + (e - b) * fz, a + (e - c) * fx + (c - a) * fz)

# ---------------------------------------------------------------- arazi üçgenlerine kesilmiş yüzeyler
tri = []
for j in range(N):
    for i in range(N):
        x, z = -HALF + i * CELL, -HALF + j * CELL
        tri.append(((x, z), (x + CELL, z), (x + CELL, z + CELL))); tri.append(((x, z), (x + CELL, z + CELL), (x, z + CELL)))
T = shapely.polygons(np.array(tri, float)); TT = STRtree(T)
def drape(g):
    """Çokgeni arazi ızgarasının üçgenlerine böl: her parça düzlemsel, araziye tam oturur."""
    vi, V, I = {}, [], []
    for p in polys(g):
        for chunk in split(p):
            shapely.prepare(chunk)
            hit = TT.query(chunk, predicate='intersects')
            ins = shapely.contains_properly(chunk, T[hit]); parts = np.where(ins, T[hit], shapely.intersection(chunk, T[hit]))
            for s in parts:
                for q in polys(s):
                    if q.area < 1e-3: continue
                    rings = [np.asarray(r.coords)[:-1] for r in (q.exterior, *q.interiors)]
                    vs = np.vstack(rings); idx = earcut.triangulate_float64(vs, np.cumsum([len(r) for r in rings]).astype(np.uint32))
                    m = []
                    for x, z in vs:
                        k = (round(x * 100), round(z * 100))
                        if k not in vi: vi[k] = len(V) // 2; V.extend(k)
                        m.append(vi[k])
                    for a, b, c in idx.reshape(-1, 3):
                        a, b, c = m[a], m[b], m[c]
                        if a == b or b == c or a == c: continue
                        ar = (V[2*b] - V[2*a]) * (V[2*c+1] - V[2*a+1]) - (V[2*c] - V[2*a]) * (V[2*b+1] - V[2*a+1])
                        if ar: I.extend((a, c, b) if ar > 0 else (a, b, c))          # normal yukarı baksın
    return dict(v=V, i=I)
def split(p, s=160):
    x0, y0, x1, y1 = p.bounds
    if x1 - x0 < s and y1 - y0 < s: return [p]
    return [q for x in np.arange(x0, x1, s) for y in np.arange(y0, y1, s) for q in polys(p.intersection(box(x, y, x + s, y + s)))]
def curbs(g):
    return [cm(l.segmentize(6).coords) for p in polys(g) for l in (p.exterior, *p.interiors)]

# ---------------------------------------------------------------- yol çizgileri
nd = collections.Counter(n for e in edges for n in (e['a'], e['b']))
def ribbon(l, off, w): return l.offset_curve(off).buffer(w / 2, cap_style='flat') if abs(off) > 1e-6 else l.buffer(w / 2, cap_style='flat')
mark = []
byname = collections.defaultdict(list)
for e in edges:
    if e['cls'] <= 3: byname[(e['cls'], e['one'], e['w'])].append(LineString(e['cs']))
junc = unary_union([Point(nodes[n]).buffer(9) for n, c in nd.items() if c > 2])
minor = unary_union([l.buffer(w / 2 + .3) for c in ('residential', 'unclassified', 'living_street') for l, w, *_ in raw[c]])
for (c, one, w), ls in byname.items():
    m = linemerge(ls)
    for l in lines(m):
        if not one:                                                       # orta çizgi kesikli
            for s in np.arange(2, l.length - 3, 9): mark.append(ribbon(substring(l, s, s + 3), 0, .13))
        elif w > 6.5:
            for s in np.arange(2, l.length - 3, 12): mark.append(ribbon(substring(l, s, s + 3), 0, .12))
        if c <= 2 and l.length > 12:
            for o in (w / 2 - .35, -w / 2 + .35):
                for k in lines(l.offset_curve(o)): mark.append(k.buffer(.06, cap_style='flat').difference(minor))
marks = unary_union(mark).difference(junc)
cross = []
def zebra(p, ang, w):
    for o in np.arange(-w / 2 + .5, w / 2 - .3, 1.05):
        r = shapely.affinity.rotate(box(-1.5, o - .26, 1.5, o + .26), ang, origin=(0, 0), use_radians=True); cross.append(shapely.affinity.translate(r, *p))
seen_z = []
for n, c in nd.items():                                                    # ana cadde kavşaklarında yaya geçidi
    es = [e for e in edges if n in (e['a'], e['b'])]
    if c < 3 or min(e['cls'] for e in es) > 3: continue
    for e in es:
        l = LineString(e['cs'] if e['a'] == n else e['cs'][::-1])
        if e['cls'] > 4 or l.length < 30: continue
        a, b = np.array(l.interpolate(11).coords[0]), np.array(l.interpolate(12).coords[0])
        if any(np.hypot(*(a - s)) < 28 for s in seen_z): continue
        seen_z.append(a); zebra(a, math.atan2(*(b - a)[::-1]), e['w'])
crossU = unary_union(cross)
marks = unary_union([marks.difference(crossU.buffer(1.5)), crossU]).intersection(road)

# ---------------------------------------------------------------- binalar
lu = list(rows('lu'))
pol = lambda f: unary_union([g for r, g in lu if f(r)] or [Polygon()])
comm = pol(lambda r: r['class'] in ('commercial', 'retail')).buffer(4)
resid = pol(lambda r: r['class'] == 'residential')
forest = unary_union([g for r, g in rows('land') if r['subtype'] == 'forest'])
places = [(prim(r), g) for r, g in rows('pl') if (r['confidence'] or 0) > .7 and prim(r) and len(prim(r)) < 26 and not any(k in prim(r).upper() for k in ('ŞUBE', 'CADDE', 'ZEKERIYAKOY 4', 'ATM', 'EVLER', 'KONAK', 'SİTE', 'VİLLA', 'VILLA', 'MEZAR', 'PARK', '05'))]
clear = unary_union([road.buffer(1.2), serv.buffer(.1)])
mains = STRtree([LineString(e['cs']) for e in edges]); B, mosque = [], None
def roof_mesh(p):
    e0 = p.buffer(.55, join_style='mitre', mitre_limit=2.5); ring = e0.exterior; V, I, cur = [], [], e0
    for _ in range(9):
        nx = cur.buffer(-1.25, join_style='mitre', mitre_limit=2.5)
        for q in polys(cur.difference(nx) if not nx.is_empty else cur):
            rs = [np.asarray(r.coords)[:-1] for r in (q.exterior, *q.interiors)]; vs = np.vstack(rs)
            idx = earcut.triangulate_float64(vs, np.cumsum([len(r) for r in rs]).astype(np.uint32)); o = len(V) // 3
            for x, z in vs: V += [round(x * 100), round(z * 100), round(ring.distance(Point(x, z)) * 48)]
            for a, b, c in idx.reshape(-1, 3):
                ar = (vs[b][0] - vs[a][0]) * (vs[c][1] - vs[a][1]) - (vs[c][0] - vs[a][0]) * (vs[b][1] - vs[a][1])
                I += [int(o + k) for k in ((a, c, b) if ar > 0 else (a, b, c))]
        if nx.is_empty: break
        cur = nx
    return [V, I]
kept = []
for r, g in bld:
    if not AREA.contains(g): continue
    if r['class'] == 'mosque': mosque = [*cm(g.centroid.coords), round(math.sqrt(g.area), 1), *cm(g.minimum_rotated_rectangle.exterior.coords)[:4]]; kept.append(g); continue
    for p in polys(g.difference(clear).simplify(.7)):
        p = Polygon(p.exterior)
        if p.area < 22 or p.buffer(-1.4).is_empty: continue
        obb = p.minimum_rotated_rectangle; fill = p.area / obb.area
        cs = np.asarray(obb.exterior.coords)[:4]; l1, l2 = np.hypot(*(cs[1] - cs[0])), np.hypot(*(cs[2] - cs[1])); short = min(l1, l2)
        shop = r['class'] == 'commercial' or comm.intersects(p.centroid)
        school = r['subtype'] == 'education'
        fl = 1 if p.area < 45 else 3 if school else (2 if p.area < 900 else 1) if shop else 3 if p.area > 420 else rnd.choice((2, 2, 2, 3))
        flat = school or shop and p.area > 330 or short > 24 or p.area < 30
        rect = fill > .84
        shape = Polygon(cs) if rect else p
        sg = [n for n, q in places if p.distance(q) < 9][:5] if shop else []
        ln = mains.geometries[mains.nearest(p.centroid)]; q = ln.interpolate(ln.project(p.centroid)).coords[0]
        b = dict(p=cm(np.asarray(shapely.geometry.polygon.orient(shape, 1).exterior.coords)[:-1]), f=fl, k=1 if shop else 2 if school else 3 if p.area < 45 else 0, r=0 if flat else 1 if rect else 2, d=cm([q]))
        if b['r'] == 2: b['m'] = roof_mesh(p)
        if sg: b['s'] = sg
        B.append(b); kept.append(shape)
print('bina', len(B), collections.Counter((b['k'], b['r']) for b in B), 'tabela', sum(len(b.get('s', [])) for b in B), 'cami', mosque)
bU = unary_union(kept); bT = STRtree(kept)

# ---------------------------------------------------------------- bahçe duvarları, çitler
open_ = unary_union([serv.buffer(2.2), path.buffer(1), bU.buffer(.6), comm, pol(lambda r: r['class'] in ('park', 'pitch', 'playground')).buffer(1), parking.buffer(4)])
front = unary_union([walkFull, road]).buffer(.35).simplify(.12)
walls = []
for p in polys(front):
    for ring in (p.exterior, *p.interiors):
        for l in lines(LineString(ring).difference(open_)):
            s = 0
            while s < l.length - 3:
                L = rnd.uniform(16, 30); seg = substring(l, s, min(l.length, s + L)); s += L + (rnd.choice((0, 3.6)) if L > 18 else 3.6)
                mid = seg.interpolate(.5, normalized=True)
                if seg.length < 2.5 or len(bT.query(mid, predicate='dwithin', distance=26)) == 0 or not AREA.contains(seg): continue
                walls.append([rnd.choice((0, 0, 1, 1, 2, 2, 2, 3)), rnd.randrange(100), *cm(seg.segmentize(4).coords)])
print('duvar', len(walls), 'km', round(sum(np.hypot(*np.diff(np.array(w[2:]).reshape(-1, 2) / 100, axis=0).T).sum() for w in walls) / 1000, 1))

# ---------------------------------------------------------------- ağaçlar (Sentinel-2 bitki örtüsüne göre)
s2 = np.load(f'{D}/s2.npz'); ndvi, inv = s2['ndvi'], rasterio.Affine(*s2['tr'])
from rasterio.warp import transform as wtr
def veg(x, z):
    X_, Y_ = wtr('EPSG:4326', str(s2['crs']), list(LON0 + np.asarray(x) / KX), list(LAT0 - np.asarray(z) / KY))
    c, r = ~inv * (np.array(X_), np.array(Y_)); return map_coordinates(ndvi, [r - .5, c - .5], order=1, mode='nearest')
block = unary_union([paved.buffer(.7), bU.buffer(1.6), front.buffer(.4), pol(lambda r: r['class'] in ('pitch', 'construction', 'playground')).buffer(1), parking])
shapely.prepare(block); shapely.prepare(forest); shapely.prepare(resid)
trees = []
def scatter(step, seed):
    g = np.random.default_rng(seed); a = np.arange(-HALF + 6, HALF - 6, step); x, z = np.meshgrid(a, a); x = x.ravel() + g.uniform(-.45, .45, x.size) * step; z = z.ravel() + g.uniform(-.45, .45, z.size) * step
    return x, z, veg(x, z), g.random(x.size), shapely.points(x, z)
x, z, v, u, pp = scatter(7.5, 1)
near = tree.query(np.c_[x, z])[0]; inF = shapely.contains(forest, pp); isB = shapely.intersects(block, pp)
nb = cKDTree(np.array([k.centroid.coords[0] for k in kept])).query(np.c_[x, z])[0]
wild = inF | ((v > .74) & (nb > 32))
pr = np.where(wild, .92, np.clip((v - .30) * 1.25, .03, .6))
for k in np.nonzero(~isB & (u < pr))[0]:
    if wild[k]: ty, s = (rnd.choice((0, 0, 0, 1)), rnd.uniform(.85, 1.35))
    else: ty, s = rnd.choice(((0, .75), (0, .6), (1, .7), (2, .9), (2, .75), (3, 1), (3, .8), (0, .9))); s *= rnd.uniform(.8, 1.2)
    trees.append((x[k], z[k], ty, s))
walkOuter = unary_union([walkFull, road])
for e in edges:                                                              # cadde ağaçları
    if e['cls'] > 4: continue
    l = LineString(e['cs']); step = 11 if e['cls'] <= 3 else 19
    for side in (1, -1):
        for s in np.arange(9 + rnd.random() * 6, l.length - 9, step):
            if rnd.random() < .35: continue
            a, b = np.array(l.interpolate(s).coords[0]), np.array(l.interpolate(s + .5).coords[0]); t_ = (b - a) / .5
            pt = a + side * np.array([-t_[1], t_[0]]) * (e['w'] / 2 + (1.9 if e['cls'] <= 3 else 1.1))
            g = Point(pt)
            if road.distance(g) < .5 or serv.distance(g) < 1.2 or path.distance(g) < .6 or bU.distance(g) < 2: continue
            trees.append((*pt, 0, rnd.uniform(.5, .78)))
trees.sort(key=lambda t_: (int(t_[1] // 60), int(t_[0] // 60)))
print('ağaç', len(trees), collections.Counter(t_[2] for t_ in trees))

# ---------------------------------------------------------------- park etmiş arabalar, direkler, sokak tabelaları
cars, lamps, signs = [], [], []
for e in edges:
    l = LineString(e['cs'])
    at = lambda s: (np.array(l.interpolate(s).coords[0]), (np.array(l.interpolate(s + .5).coords[0]) - np.array(l.interpolate(s).coords[0])) / .5)
    if e['cls'] == 4:
        for side in (1, -1):
            s = 13 + rnd.random() * 12
            while s < l.length - 13:
                a, t_ = at(s); pt = a + side * np.array([-t_[1], t_[0]]) * (e['w'] / 2 + .6)
                if rnd.random() < .5 and serv.distance(Point(pt)) > 3.5 and bU.distance(Point(pt)) > 2 and all(np.hypot(c[0] - pt[0], c[1] - pt[1]) > 6 for c in cars[-60:]):
                    cars.append((*pt, math.atan2(t_[0], t_[1]) + (math.pi if side < 0 else 0), rnd.randrange(1000)))
                s += rnd.choice((6.5, 14, 22, 34))
    if e['cls'] <= 4:
        for s in np.arange(16, l.length - 6, 34):
            a, t_ = at(s); n_ = np.array([-t_[1], t_[0]]); pt = a + n_ * (e['w'] / 2 + .55)
            if road.distance(Point(pt)) > .25: lamps.append((*pt, math.atan2(-n_[0], -n_[1]), 1 if e['cls'] <= 3 else 0))
sn = []
for n in nd:
    if nd[n] < 3: continue
    es = [e for e in edges if n in (e['a'], e['b'])]
    if len({e['name'] for e in es}) < 2: continue
    done = set()
    for e in sorted(es, key=lambda q: -q['cls']):
        if e['name'] < 0 or e['name'] in done: continue
        l = LineString(e['cs'] if e['a'] == n else e['cs'][::-1])
        if l.length < 14: continue
        done.add(e['name']); a, b = np.array(l.interpolate(9).coords[0]), np.array(l.interpolate(9.5).coords[0]); t_ = (b - a) / .5
        for side in (1, -1):
            pt = a + side * np.array([-t_[1], t_[0]]) * (e['w'] / 2 + .8)
            if road.distance(Point(pt)) > .3 and all(np.hypot(*(pt - o)) > 7 for o in sn):
                sn.append(pt); signs.append((*pt, math.atan2(-t_[0], -t_[1]), e['name'])); break
print('araba', len(cars), 'direk', len(lamps), 'tabela', len(signs))

# ---------------------------------------------------------------- uzak arazi ve zemin renkleri
tiles = {}
for f in glob.glob(f'{D}/tiles/*.png'):
    _, tx, ty = map(int, os.path.basename(f)[:-4].split('_')); a = np.asarray(Image.open(f).convert('RGB')).astype(float); tiles[tx, ty] = a[:, :, 0] * 256 + a[:, :, 1] + a[:, :, 2] / 256 - 32768
x0, y0 = min(k[0] for k in tiles), min(k[1] for k in tiles)
big = np.block([[tiles[tx, ty] for tx in sorted({k[0] for k in tiles})] for ty in sorted({k[1] for k in tiles})])
FAR, FN = 5400, 108
fa = np.linspace(-FAR, FAR, FN + 1); fx, fz = np.meshgrid(fa, fa); n14 = 2 ** 14
lon, lat = LON0 + fx / KX, LAT0 - fz / KY
px = ((lon + 180) / 360 * n14 - x0) * 256; py = ((1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n14 - y0) * 256
far = map_coordinates(gaussian_filter(big, 4), [py - .5, px - .5], order=1, mode='nearest')

rgb = s2['rgb']
def paint(half, size, name, blur):
    a = (np.arange(size) + .5) / size * 2 * half - half; x, z = np.meshgrid(a, a)
    X_, Y_ = wtr('EPSG:4326', str(s2['crs']), list((LON0 + x / KX).ravel()), list((LAT0 - z / KY).ravel()))
    c, r = ~inv * (np.array(X_), np.array(Y_))
    im = np.stack([map_coordinates(gaussian_filter(rgb[k].astype(float), blur), [r - .5, c - .5], order=1, mode='nearest').reshape(size, size) for k in range(3)], -1)
    Image.fromarray(np.clip(im, 0, 255).astype('uint8')).save(f'{OUT}/{name}', quality=88)
paint(HALF, 512, 'ground.jpg', .8); paint(FAR, 512, 'far.jpg', .6)

KIND = {'garden': 1, 'pitch': 2, 'park': 3, 'grass': 3, 'playground': 4, 'construction': 5, 'cemetery': 3, 'parking': 6, 'recreation_ground': 3}
land = [[KIND[r['class']], *cm(p.simplify(.4).exterior.coords)] for r, g in lu if r['class'] in KIND for p in polys(g.intersection(AREA))]
land = [[0, *cm(p.simplify(3).exterior.coords)] for p in polys(forest.intersection(AREA))] + land
out = dict(half=HALF, cell=CELL, n=N, lon0=LON0, lat0=LAT0, kx=KX, ky=KY, h=[int(round(v * 100)) for v in H.ravel()],
    far=dict(half=FAR, n=FN, h=[int(round(v)) for v in far.ravel()]),
    road=drape(road), serv=drape(serv), path=drape(path), walk=drape(walk), mark=drape(marks), curb=curbs(walk),
    names=names, nodes=[cm(p) for p in nodes], edges=[[e['a'], e['b'], round(e['w'] * 10), e['cls'], e['name'], int(e['one']), cm(e['cs'])] for e in edges],
    bld=B, mosque=mosque, walls=walls, land=land,
    trees=[v for t_ in trees for v in (round(t_[0] * 10), round(t_[1] * 10), t_[2], round(t_[3] * 100))],
    cars=[v for c in cars for v in (round(c[0] * 100), round(c[1] * 100), round(c[2] * 1000), c[3])],
    lamps=[v for c in lamps for v in (round(c[0] * 100), round(c[1] * 100), round(c[2] * 1000), c[3])],
    signs=[v for c in signs for v in (round(c[0] * 100), round(c[1] * 100), round(c[2] * 1000), c[3])])
for k in out: print(k, len(json.dumps(out[k])) // 1024, 'KB', end='; ')
json.dump(out, open(f'{OUT}/zekeriyakoy.json', 'w'), ensure_ascii=False, separators=(',', ':'))
g = np.abs(np.diff(hz(pts[:, 0], pts[:, 1]))) ; print('\nkot', H.min().round(), H.max().round())
