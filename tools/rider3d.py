"""Sürücünün yumuşak gövde ağını üretir (uzaklık alanı + marching cubes). Kullanım: python3 tools/rider3d.py 3d/assets/rider.json"""
import sys, json, base64
import numpy as np
from skimage.measure import marching_cubes
V = lambda *a: np.array(a, 'f4')
def cone(P, a, b, r1, r2, sq=None):               # iki yarıçaplı kapsül; sq: (x, z) ezme
    if sq is not None: P = (P - a) / sq + a; b = (b - a) / sq + a
    ba = b - a; pa = P - a; h = np.clip((pa @ ba) / (ba @ ba), 0, 1); return (np.linalg.norm(pa - h[..., None] * ba, axis=-1) - (r1 + (r2 - r1) * h)) * (min(sq) if sq is not None else 1)
def smin(a, b, k): h = np.maximum(k - np.abs(a - b), 0) / k; return np.minimum(a, b) - h * h * k * .25
def mesh(f, lo, hi, st, colour):
    ax = [np.arange(l, h, st, 'f4') for l, h in zip(lo, hi)]; P = np.stack(np.meshgrid(*ax, indexing='ij'), -1); d, _ = f(P); v, t, _, _ = marching_cubes(d, 0, spacing=(st,) * 3); v = (v + np.array(lo)).astype('f4')
    e = .002; g = np.stack([f(v + e * np.eye(3, dtype='f4')[i])[0] - f(v - e * np.eye(3, dtype='f4')[i])[0] for i in range(3)], -1); g /= np.linalg.norm(g, axis=1, keepdims=True) + 1e-9
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); t = t[:, ::-1] if (fn * g[t[:, 0]]).sum() < 0 else t
    c = colour(v, f(v)[1]); b = lambda a: base64.b64encode(a.tobytes()).decode(); return dict(p=b(np.round(v * 16384).astype('<i2')), n=b(np.round(g * 127).astype('i1')), c=b(c.astype('u1')), i=b(t.astype('<u2')), t=len(t), v=len(v))
S = lambda c: np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)])
SKIN, JER, BIB, GLOVE, SOCK, SHOE = map(S, ('#c58a67', '#ffffff', '#17191e', '#1b1d22', '#f2f2f2', '#f4f4f4'))
hip, sh = V(0, .985, .15), V(0, 1.375, -.225)
def body(P):
    Q = P.copy(); Q[..., 0] = np.abs(Q[..., 0]); parts = []
    mid = hip * .5 + sh * .5 + V(0, .045, .03); t = smin(cone(Q, hip + V(0, .0, -.01), mid, .125, .122, V(1.12, 1, 1)), cone(Q, mid, sh + V(0, -.035, .03), .125, .128, V(1.2, 1, .98)), .08)
    t = smin(t, cone(Q, sh + V(.05, .0, .02), sh + V(.150, -.005, .0), .075, .062), .09)                      # omuz kuşağı
    t = smin(t, cone(Q, sh + V(.04, .01, .06), hip + V(.06, .11, .02), .075, .06), .07)                         # sırt kasları
    s0, el, ha = V(.170, 1.352, -.225), V(.243, 1.130, -.315), V(.214, .985, -.560)
    ua = cone(Q, s0, s0 * .45 + el * .55, .056, .049); fa = smin(cone(Q, s0 * .5 + el * .5, el, .042, .036), cone(Q, el, ha, .041, .026), .03); ja = smin(t, ua, .06)
    butt = smin(cone(Q, hip + V(.05, -.015, .055), hip + V(.075, -.03, -.02), .098, .092), cone(Q, hip + V(0, .03, 0), hip + V(0, -.02, .0), .11, .1), .06)
    neck = cone(Q, sh + V(0, .02, .01), V(0, 1.50, -.315), .058, .05)
    hand = smin(cone(Q, ha, V(.216, .990, -.612), .032, .030), cone(Q, V(.216, .985, -.6), V(.212, .955, -.632), .024, .018), .02)
    L = np.stack([ja, butt, np.minimum(fa, neck), hand]); d = smin(smin(smin(ja, butt, .05), fa, .012), neck, .035); d = smin(d, hand, .012); return d, L.argmin(0)
def cbody(v, k):
    c = np.array([JER, BIB, SKIN, GLOVE])[k]; return c
def head(P):                                      # merkez: baş
    f = smin(cone(P, V(0, .012, .012), V(0, -.02, -.012), .083, .070), cone(P, V(0, -.05, -.045), V(0, -.075, -.052), .040, .028), .05); f = smin(f, cone(P, V(0, -.012, -.088), V(0, -.032, -.100), .010, .013), .02); f = smin(f, cone(P, V(0, -.03, .035), V(0, -.13, .06), .056, .054), .04)
    Q = P.copy(); Q[..., 0] = np.abs(Q[..., 0]); f = smin(f, cone(Q, V(.081, -.012, .012), V(.083, -.038, .008), .012, .009, None), .01); return f, np.zeros(P.shape[:-1], int)
def helmet(P):
    q = (P - V(0, .030, .018)) / V(.098, .098, .142); r = np.linalg.norm(q, axis=-1); d = (r - 1) * .1; d = np.maximum(d, -(P[..., 1] - (-.028 + .25 * np.clip(-P[..., 2] - .02, 0, 1) + .10 * np.clip(P[..., 2], 0, 1))))
    for x in (0, .034, -.034, .066, -.066):         # havalandırma kanalları
        w = .0085 if x else .010; cut = np.maximum(np.abs(P[..., 0] - x * (1 - .5 * np.clip(P[..., 2] * 3, 0, 1))) - w, np.maximum(np.abs(P[..., 2] - .015) - (.105 - abs(x) * .5), .072 - np.linalg.norm(P - V(0, .02, .015), axis=-1) * .98)); cut = np.maximum(cut, np.abs(np.sin((P[..., 2] + .02) * 34)) * -.02 + .003); d = np.maximum(d, -cut)
    return d, np.zeros(P.shape[:-1], int)
def thigh(P): d = smin(cone(P, V(0, 0, 0), V(0, -.43, 0), .083, .050), cone(P, V(0, -.06, -.022), V(0, -.30, -.018), .072, .050), .05); d = smin(d, cone(P, V(0, -.40, -.012), V(0, -.445, -.01), .047, .044), .03); return d, (P[..., 1] < -.315).astype(int)
def calf(P): d = smin(cone(P, V(0, 0, 0), V(0, -.44, 0), .046, .030), cone(P, V(0, -.07, .026), V(0, -.21, .018), .042, .032), .05); return d, (P[..., 1] < -.315).astype(int)
def shoe(P): d = smin(cone(P, V(0, .0, .055), V(0, -.012, -.05), .036, .037, V(.9, 1, 1)), cone(P, V(0, -.016, -.06), V(0, -.022, -.125), .037, .026, V(1.05, .8, 1)), .03); d = smin(d, cone(P, V(0, .015, .05), V(0, .05, .052), .034, .033), .02); return np.maximum(d, -(P[..., 1] + .042)), (P[..., 1] < -.034).astype(int)
O = dict(body=mesh(body, (-.31, .80, -.70), (.32, 1.58, .36), .0095, cbody), head=mesh(head, (-.11, -.2, -.13), (.11, .12, .14), .006, lambda v, k: np.tile(SKIN, (len(v), 1))), helmet=mesh(helmet, (-.12, -.06, -.16), (.12, .15, .19), .0045, lambda v, k: np.tile(S('#f5f5f5'), (len(v), 1))),
         thigh=mesh(thigh, (-.11, -.51, -.13), (.11, .11, .11), .010, lambda v, k: np.array([BIB, SKIN])[k]), calf=mesh(calf, (-.08, -.49, -.08), (.08, .07, .09), .0075, lambda v, k: np.array([SKIN, SOCK])[k]), shoe=mesh(shoe, (-.06, -.06, -.17), (.06, .1, .11), .0055, lambda v, k: np.array([SHOE, BIB])[k]))
print({k: (m['t'], m['v']) for k, m in O.items()}); json.dump(O, open(sys.argv[1], 'w'), separators=(',', ':'))
