"""Meta/WRI 1 m ağaç yüksekliği haritasından (CC BY 4.0) bölgeyi kırpar. Kullanım: python3 tools/chm.py <çıktı.npz>"""
import os, sys, numpy as np, rasterio
from rasterio.warp import transform_bounds
from rasterio.windows import from_bounds
os.environ.setdefault('GDAL_DISABLE_READDIR_ON_OPEN', 'EMPTY_DIR')
if os.path.exists(os.path.expanduser('~/.ccr/ca-bundle.crt')): os.environ.setdefault('CURL_CA_BUNDLE', os.path.expanduser('~/.ccr/ca-bundle.crt'))
B = (29.0025, 41.1945, 29.0335, 41.2175)
with rasterio.open('https://dataforgood-fb-data.s3.amazonaws.com/forests/v2/global/dinov3_global_chm_v2_ml3/chm/1203232232.tif') as r:
    w = from_bounds(*transform_bounds('EPSG:4326', r.crs, *B), r.transform).round_offsets().round_lengths()
    np.savez(sys.argv[1], a=r.read(1, window=w).astype('float32'), tr=np.array(rasterio.windows.transform(w, r.transform))[:6], crs=str(r.crs))
