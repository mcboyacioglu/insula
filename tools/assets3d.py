"""3D sahnenin malzeme ve model dosyalarını hazırlar (3d/assets/).
Kullanım: python3 tools/assets3d.py <Poly Haven doku klasörü> <ez-tree paket klasörü> <trees.json> <cards.png> <gökyüzü .hdr> 3d/assets
Doku başına iki dosya: <ad>_d.webp (renk × ortam örtmesi), <ad>_n.webp (R,G normal; B pürüzlülük)."""
import sys, json, os
import numpy as np
from PIL import Image, ImageFilter
tex, ez, trees, cards, hdr, out = sys.argv[1:7]
os.makedirs(out, exist_ok=True)
T = {'asphalt': ('asphalt_04', 1024), 'walk': ('checkered_pavement_tiles', 1024), 'paver': ('concrete_pavers_02', 1024), 'concrete': ('concrete_wall_008', 512), 'roof': ('clay_roof_tiles_03', 1024),
     'plaster': ('white_stucco_02', 512), 'stone': ('rustic_stone_wall_02', 1024), 'wall': ('stone_wall_04', 1024), 'brick': ('red_brick_03', 1024), 'wood': ('wood_plank_wall', 512),
     'grass': ('leafy_grass', 1024), 'forest': ('forest_leaves_03', 1024), 'dry': ('withered_grass', 1024), 'dirt': ('grass_path_2', 1024)}
for k, (n, s) in T.items():
    d, m, a = [Image.open(f'{tex}/{n}_{t}.jpg').convert('RGB').resize((s, s), Image.LANCZOS) for t in ('Diffuse', 'nor_gl', 'arm')]
    d, m, a = [np.asarray(q) for q in (d, m, a)]
    Image.fromarray((d * (a[..., :1] / 255) ** .6).astype('uint8')).save(f'{out}/{k}_d.webp', quality=80, method=6)
    Image.fromarray(np.dstack([m[..., 0], m[..., 1], a[..., 1]])).resize((min(s, 768),) * 2, Image.LANCZOS).save(f'{out}/{k}_n.webp', quality=84, method=6)
    print(k, d.reshape(-1, 3).mean(0).round(), 'pürüz', a[..., 1].mean().round())
def bleed(im):                                   # saydam kenarlara komşu rengi taşı
    a = np.asarray(im)[..., 3]; o = Image.new('RGBA', im.size, (0, 0, 0, 0)); hard = im.copy(); hard.putalpha(Image.fromarray(((a > 100) * 255).astype('uint8')))
    for r in (48, 16, 6, 2):
        b = hard.filter(ImageFilter.GaussianBlur(r)); q = np.asarray(b).astype('f4'); al = np.maximum(q[..., 3:], 1); q = np.dstack([np.minimum(255, q[..., :3]), (q[..., 3] > 2) * 255.]).astype('uint8'); o.alpha_composite(Image.fromarray(q))
    o.alpha_composite(hard); r = np.asarray(o).copy(); r[..., 3] = a; return Image.fromarray(r)
for k in ('oak', 'ash', 'pine'):
    bleed(Image.open(f'{ez}/leaves/{k}_color.png').convert('RGBA').resize((512, 512), Image.LANCZOS)).save(f'{out}/leaf_{k}.webp', quality=82, method=6, exact=True)
for k in ('oak', 'pine'): Image.open(f'{ez}/bark/{k}_color_1k.jpg').convert('RGB').resize((512, 512), Image.LANCZOS).save(f'{out}/bark_{k}.webp', quality=78, method=6)
bleed(Image.open(cards).convert('RGBA')).save(f'{out}/cards.webp', quality=84, method=6, exact=True)
json.dump(json.load(open(trees)), open(f'{out}/trees.json', 'w'), separators=(',', ':'))
# gökyüzü: ekranda görünen resim + yansımalar için küçük HDR (karekök kodlu)
import cv2
h = cv2.cvtColor(cv2.imread(hdr, cv2.IMREAD_UNCHANGED | cv2.IMREAD_ANYDEPTH), cv2.COLOR_BGR2RGB); H, W = h.shape[:2]; top = h[:H // 2 + H // 24]
lum = np.median(top.max(2)); g = top.mean(2, keepdims=True); x = np.maximum(0, g + (top - g) * 1.35) / lum * .34; x = np.where(x > .45, .45 + .55 * (1 - np.exp(-(x - .45) / .55)), x)
print('ufuk (doğrusal)', x[H // 2 - H // 60:H // 2].mean((0, 1)), 'tepe', x[:H // 20].mean((0, 1))); x = np.clip(x, 0, 1) ** (1 / 2.2)
Image.fromarray((x * 255).astype('uint8')).resize((4096, int(4096 / W * top.shape[0])), Image.LANCZOS).save(f'{out}/sky.webp', quality=80, method=6)
e = cv2.resize(h, (256, 128), interpolation=cv2.INTER_AREA) / lum; Image.fromarray((np.sqrt(np.clip(e, 0, 16) / 16) * 255).round().astype('uint8')).save(f'{out}/env.png'); print('gök medyan', lum, 'env ort', e[:64].mean((0, 1)))
