"""1. Cadde sokak fotoğrafları → 3d/photos/. Kullanım: python3 tools/photos3d.py <foto klasörü (NNN.jpg, meta.json)> <foe.json> 3d/photos
Kaynak: Panoramax, üretici burakonder, CC BY-SA 4.0. foe.json: ardışık çift başına [i, eşleşme, tutarlı, ufuk x, ufuk y, sapma°] (SIFT + temel matris)."""
import sys, json, os
import numpy as np
from multiprocessing import Pool
from PIL import Image
src, foe, out = sys.argv[1:4]; W, H, N = 1280, 720, 6        # N fotoğraf tek dikey şeritte
def job(j):
    L = [f'{src}/{i:03d}.jpg' for i in range(j * N, j * N + N) if os.path.exists(f'{src}/{i:03d}.jpg')]; S = Image.new('RGB', (W, H * len(L)))
    for k, p in enumerate(L): S.paste(Image.open(p).convert('RGB').resize((W, H), Image.LANCZOS), (0, k * H))
    S.save(f'{out}/s{j:02d}.webp', quality=58, method=5); return os.path.getsize(f'{out}/s{j:02d}.webp')
if __name__ == '__main__':
    os.makedirs(out, exist_ok=True); m = json.load(open(f'{src}/meta.json')); s = [1] if len(sys.argv) > 4 else Pool(4).map(job, range(-(-len(m) // N))); print('MB', sum(s) / 1e6, 'en büyük', max(s) / 1e3)
    LON0, LAT0 = 29.0178, 41.2060; kx, ky = 111320 * np.cos(np.radians(LAT0)), 111050
    p = np.array([[(a['lon'] - LON0) * kx, (LAT0 - a['lat']) * ky] for a in m]); d = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; q = p.copy()
    for k in range(2): q[1:-1] = (q[:-2] + 2 * q[1:-1] + q[2:]) / 4                 # GPS titremesi
    h = np.unwrap(np.arctan2(np.gradient(q[:, 0]), -np.gradient(q[:, 1]))); F = json.load(open(foe)); y = []
    for i in range(len(m) - 1): f = F[i]; f[5] = -f[5]; g = np.degrees(h[i + 1] - h[i]); y.append(round(float(f[5]), 2) if f[2] > 18 and abs(f[5] - g) < 14 else round(float(g), 2))
    print('sapma', np.percentile(np.abs(y), [50, 90, 100]).round(1), 'yön/foto işaret uyumu', np.corrcoef(y, np.degrees(np.diff(h)))[0, 1].round(2), 'uzunluk', d[-1].round())
    json.dump(dict(w=W, h=H, n=N, f=500 / 1024, cx=.51, cy=.707, p=[[round(float(a), 2), round(float(b), 2), round(float(c), 2)] for (a, b), c in zip(q, d)], yaw=y), open(f'{out}/photos.json', 'w'), separators=(',', ':'))
