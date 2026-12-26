"""Sentinel-2 L2A sahnesinden (AWS açık verisi) Zekeriyaköy çevresini kırpar: renk + bitki örtüsü (NDVI).
Kullanım: python3 tools/s2crop.py <çıktı.npz>"""
import os, sys, numpy as np, rasterio
from rasterio.warp import transform_bounds
os.environ.setdefault('GDAL_DISABLE_READDIR_ON_OPEN', 'EMPTY_DIR')
if os.path.exists(os.path.expanduser('~/.ccr/ca-bundle.crt')): os.environ.setdefault('CURL_CA_BUNDLE', os.path.expanduser('~/.ccr/ca-bundle.crt'))
U = 'https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/35/T/PF/2026/7/S2B_35TPF_20260720_0_L2A/'
B = (28.945, 41.15, 29.09, 41.262)
def rd(f):
    with rasterio.open(U + f) as r:
        w = rasterio.windows.from_bounds(*transform_bounds('EPSG:4326', r.crs, *B), r.transform).round_offsets().round_lengths()
        return r.read(window=w), rasterio.windows.transform(w, r.transform), r.crs
rgb, tr, crs = rd('TCI.tif'); red = rd('B04.tif')[0][0].astype(float); nir = rd('B08.tif')[0][0].astype(float)
np.savez(sys.argv[1], rgb=rgb, ndvi=(nir - red) / np.maximum(nir + red, 1), tr=np.array(tr)[:6], crs=str(crs)); print(rgb.shape, crs)
