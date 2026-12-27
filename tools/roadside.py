"""1. Cadde fotoğraflarında görülen yol kenarı bitkisini sahneye taşır. prep3d.py'den SONRA bir kez çalıştırılır.
Kullanım: python3 tools/roadside.py <foto klasörü (NNN.jpg)> 3d/photos/photos.json 3d/data/zekeriyakoy.json
Her fotoğrafın ufuk üstündeki sol ve sağ şeridinde bitki oranı ölçülür; oran yüksekse o yanda (solda refüjde, sağda kaldırımın
ardında) boş yere ağaç dikilir. Tür ve boy tahmindir."""
import sys, json, random
import numpy as np, shapely
from PIL import Image
from shapely.geometry import Point, Polygon
src, ph, dj = sys.argv[1:4]; d = json.load(open(dj)); P = np.array(json.load(open(ph))['p']); rnd = random.Random(12)
if d.get('roadside'): sys.exit('zaten eklenmiş')
def green(i):
    a = np.asarray(Image.open(f'{src}/{i:03d}.jpg').convert('RGB').resize((320, 180))).astype(float)[22:92]; R, G, B = a[..., 0], a[..., 1], a[..., 2]
    v = (G > B * 1.1) & (G > R * .96) | (a.sum(-1) < 190) & (G > B * .92) & (G > R * .92); return v[:, :95].mean(), v[:, 225:].mean()
g = np.array([green(i) for i in range(len(P))]); k = np.array([.25, .5, .25]); g = np.stack([np.convolve(g[:, j], k, 'same') for j in (0, 1)], 1)
def area(*ks):
    t = []
    for q in ks: v = np.array(d[q]['v']).reshape(-1, 2) / 100; t += [Polygon(v[f]) for f in np.array(d[q]['i']).reshape(-1, 3)]
    return shapely.unary_union([p.buffer(.01) for p in t if p.is_valid and p.area > 0])
hard = shapely.unary_union([area('road', 'serv', 'walk', 'path')] + [Polygon(np.array(b['p']).reshape(-1, 2) / 100).buffer(2) for b in d['bld']]); med = area('med').buffer(-.45); shapely.prepare(hard); shapely.prepare(med)
T = [tuple(t) for t in np.array(d['trees']).reshape(-1, 4)[:, :2] / 10]; new = []; n = [0, 0]
def put(x, z, gap, h, kind):
    if max(abs(x), abs(z)) > d['half'] - 4 or any((x - a) ** 2 + (z - b) ** 2 < gap * gap for a, b in T): return 0
    T.append((x, z)); new.extend([round(x * 10), round(z * 10), kind, round(h * 10)]); return 1
for i in range(len(P) - 1):
    a, b = P[i, :2], P[i + 1, :2]; L = np.hypot(*(b - a))
    if L < 1: continue
    t = (b - a) / L; r = np.array([-t[1], t[0]])          # x doğu, z güney: gidiş yönünün sağı
    for s in np.arange(0, L, 3.0):
        c = a + t * s
        if g[i, 1] > .28:                                      # sağ: kaldırımın ardında 3 sıra
            o = next((o for o in np.arange(2, 16, .5) if not hard.contains(Point(c + r * o)) and not med.contains(Point(c + r * o)) and not hard.contains(Point(c + r * (o + 1.2)))), None)
            if o:
                for row in range(3 if g[i, 1] > .5 else 1):
                    q = c + r * (o + 1.6 + row * 4.2 + rnd.uniform(-.8, 1.2)) + t * rnd.uniform(-1.4, 1.4)
                    if not hard.contains(Point(q)) and rnd.random() < .45 + g[i, 1] * .5: n[1] += put(*q, 3.2, rnd.uniform(6, 9) + g[i, 1] * rnd.uniform(1, 6), 2 if rnd.random() < .08 else rnd.randrange(2))
        if g[i, 0] > .16:                                      # sol: orta refüj
            o = [o for o in np.arange(-1.5, -12, -.4) if med.contains(Point(c + r * o))]
            if o and rnd.random() < g[i, 0] * 1.3: n[0] += put(*(c + r * (o[len(o) // 2])), 6.5, rnd.uniform(6, 9.5), rnd.randrange(2))
d['trees'] += new; d['roadside'] = len(new) // 4; print('bitki oranı', g.mean(0).round(2), 'refüj ağacı', n[0], 'sağ', n[1]); json.dump(d, open(dj, 'w'), ensure_ascii=False, separators=(',', ':'))
