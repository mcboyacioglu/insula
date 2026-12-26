# Insula

Gerçek şehir sokaklarında (şimdilik Kadıköy, Beşiktaş ve Sarıyer) evde bisiklet, koşu ya da yürüyüş yaparken kavşaklarda yön seçip yapı adalarını ele geçirdiğin bir oyun prototipi.

- Canlı: https://insula.bycgl.com (Cloudflare Workers, `.github/workflows/deploy.yml`). Yedek: https://mcboyacioglu.github.io/insula/
- Bluetooth: FTMS trainer (ERG + eğim), güç ölçer, FTMS koşu bandı (eğim), ayak sensörü (RSC), nabız bandı. Android Chrome ya da masaüstü Chrome gerekir (iOS Safari Web Bluetooth desteklemiyor).
- Derleme adımı yok: düz HTML + JS modülleri.

## Harita verisi
`tools/ov.py` Overture Maps verisini S3'ten indirir, `tools/prep.py` sokak grafiğini, yapı adalarını ve mahalleleri ilçe başına bir JSON dosyasına yazar: `python3 tools/prep.py <veri klasörü> sariyer.json Sarıyer eu_`. Yükseklik: AWS Terrain Tiles.

Harita verisi © OpenStreetMap katkıcıları, Overture Maps (ODbL).

## 3D sürüş denemesi (`3d/`)
Zekeriyaköy'de üçüncü boyutlu serbest sürüş: güç ekrandan verilir, kavşakta yön seçilir. Ana uygulamadan bağımsız, yayında `/3d/` adresinde. three.js 0.187.0 jsDelivr'dan gelir, derleme adımı yok.

- `3d/js/graph.js` sokak ağı ve ilerleme, `world.js` sahne, `rider.js` bisikletçi, `textures.js` tarayıcıda çizilen dokular, `main.js` fizik, kamera, arayüz.
- Gerçek veri: sokaklar ve adları, bina planları, yeşil alanlar (Overture/OSM, Microsoft), yükseklik (Copernicus DEM 30 m, yumuşatılmış), ağaç yoğunluğu ve zemin rengi (Sentinel-2, 20.07.2026).
- Tahmin: bina yükseklikleri, cepheler, çatılar, bahçe duvarları, park etmiş arabalar, direkler.
- Veriyi yenileme: `tools/ov.py` ile `seg, bld, lu, lc, land, inf, pl` parquet dosyaları, `tools/s2crop.py`, sonra `python3 tools/prep3d.py <veri klasörü> 3d/data`.
