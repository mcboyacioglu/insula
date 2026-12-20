# Insula

Gerçek şehir sokaklarında (şimdilik Kadıköy) evde bisiklet, koşu ya da yürüyüş yaparken kavşaklarda yön seçip yapı adalarını ele geçirdiğin bir oyun prototipi.

- Canlı: https://insula.bycgl.com (Cloudflare Workers, `.github/workflows/deploy.yml`). Yedek: https://mcboyacioglu.github.io/insula/
- Bluetooth: FTMS trainer (ERG + eğim), güç ölçer, FTMS koşu bandı (eğim), ayak sensörü (RSC), nabız bandı. Android Chrome ya da masaüstü Chrome gerekir (iOS Safari Web Bluetooth desteklemiyor).
- Derleme adımı yok: düz HTML + JS modülleri.

## Harita verisi
`tools/ov.py` Overture Maps verisini S3'ten indirir, `tools/prep.py` sokak grafiğini, yapı adalarını ve mahalleleri `kadikoy.json` dosyasına yazar. Yükseklik: AWS Terrain Tiles.

Harita verisi © OpenStreetMap katkıcıları, Overture Maps (ODbL).
