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

- `3d/js/`: `graph.js` sokak ağı ve ilerleme, `world.js` arazi, yol, ağaç, ot ve eşya, `buildings.js` + `facade.js` binalar ve derinlikli pencere gölgelendiricisi, `car.js` dört araba tipi (kod içinde modellenir), `shade.js` ortak ışık, pişmiş gölge ve hava perspektifi, `air.js` hacimsel bulut ve GPU parçacıkları, `post.js` son işlem (ton, göz uyumu; yüksek kalitede temas gölgesi, güneş huzmesi, ışıma, hareket bulanıklığı), `car.js`, `rider.js`, `photo.js` gerçek fotoğraf modu, `main.js` fizik, kamera, arayüz.
- Kalite: dokunmatik cihazda hafif, bilgisayarda yüksek. Başlangıç ekranından ya da `?q=lite` / `?q=high` ile değişir. Bulut, hareket bulanıklığı ve ışıma yalnız yüksekte.
- Gerçek veri: sokaklar ve adları, bina planları, kat sayıları, yükselti, 16 bin ağacın yeri ve boyu, 1. Cadde'nin 264 fotoğrafı.
- Tahmin: cephe düzeni ve renkleri, çatı biçimi, bahçe duvarları, park etmiş arabalar, direk ve baba yerleri.

Kaynaklar ve lisanslar:

| Kaynak | Kullanım | Lisans |
|---|---|---|
| OpenStreetMap, Overture, Microsoft | sokak, bina planı | ODbL |
| GlobalBuildingAtlas (TUM) | bina yüksekliği → kat sayısı | **CC BY-NC 4.0: ücretli sürümden önce değiştirilmeli** |
| Meta ve WRI ağaç yüksekliği v2 (görüntü © 2016 Vantor) | ağaç yeri ve boyu | CC BY 4.0 |
| Copernicus DEM, Sentinel-2 | yükselti, zemin rengi | Copernicus, atıf |
| Panoramax, üretici burakonder | `3d/photos/` | CC BY-SA 4.0 (uyarlamalar aynı lisansla) |
| Poly Haven | `3d/assets/` doku, ot, gökyüzü | CC0 |
| EZ-Tree | ağaç modelleri, yaprak ve kabuk | MIT |

Veriyi yenileme:

1. `tools/ov.py` ile `seg, bld, lu, lc, land, inf, pl` parquet dosyaları; `tools/s2crop.py` (yaz ve kış, kış çıktısı `ndvi_w.npy`); `tools/gba.py`; `tools/chm.py`.
2. `python3 tools/prep3d.py <veri klasörü> 3d/data` (pişmiş gölge ve örtme `light.jpg` dahil).
3. `tools/trees3d.html` tarayıcıda açılır, `window.out` (ağaçlar) ve `window.cards` (ot kartları) kaydedilir; ardından `tools/assets3d.py`, `tools/rider3d.py`, `tools/photos3d.py` (kullanım satırları dosyaların başında).
4. `tools/roadside.py`: 1. Cadde fotoğraflarında görülen yol kenarı ağaçlarını ekler; `prep3d.py` her çalıştığında ardından yeniden çalıştırılır. Güneş yönü `prep3d.py` ile `shade.js` içinde aynı kalmalı (yükseklik 28,3°, gökyüzü: Poly Haven rustig_koppie_puresky).

