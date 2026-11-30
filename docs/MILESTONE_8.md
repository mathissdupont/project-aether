# Milestone 8 — siyasi kararın ekonomik sonucu

**Tarih:** 30 Kasım 2026. Hedef: yerel öneri ve açık oyu gerçek pazar vergisi, kamu bütçesi ve ortak üretim kapasitesiyle bağlamak; haritayı gerçek faaliyet ve fırsatlarla okunabilir hale getirmek.

## Teslim edilen kapsam

- 36 yerel çalışma meclisi; ilk ikamete bağlı öneri/oy hakkı ve açılışta sabit seçmen listesi.
- Üç dakikalık açık oylama; NPC'lerin etiketli deterministik oyları, katılım/çoğunluk, ret/kabul/uygulama koşulu ve değişmez geçmiş.
- %0–10 gerçek pazar vergisi; satış anındaki politika, tam sayı kesinti, net satıcı payı ve gerçek kamu hesabı.
- Oyuncu katkıları, açık bütçe hareketleri; bütçeyle 2 → 3 → 4 ortak çalışma yeri, mevcut NPC'ye gerçek işçilik ödemesi.
- Kaynak, yol/tekne, yerleşim binası, siyasi ad, açık oylama ve gerçek üretim/pazar hareketliliği katmanları.
- Seçili bölgenin kalan alım talepleri ve bütçe özeti; çalışmaya/meclise doğrudan erişim, başka yerleşimdeki talebe haritadan yönelme.
- Yeniden deneme, tek uygulama, işlem geri alma, kamu parasını sıradan transferle çekememe, geçmişi koruyan geri alma script'i.

Kurallar, başlangıç değerleri ve sınırlamalar [CIVIC.md](CIVIC.md) içindedir. Köklü devletler ve vatandaşlık değiştirilmedi. Bu aşama devletin tüm siyasi yönetimi, tam ekonomi dengesi veya savaş sistemi değildir.

## Doğrulama

| Kontrol | Sonuç |
| --- | --- |
| Typecheck / ESLint | Geçti; sıfır lint uyarısı |
| Birim / React DOM | 150 test, 19 dosya geçti |
| Gerçek PostgreSQL | 174 test, 8 dosya geçti |
| Toplam | **324 otomatik test geçti** |
| Web / API build | Geçti; ana JS 448,42 kB, meclis ve kuruluş ayrı yüklenir |
| Derlenmiş HTTP smoke | Geçti; dünya faaliyeti 36 bölge / 73 rota, anonim meclis gözlemi ve özel rota 401 |
| Mutabakat | Bakiye, defter, stok ve rezervasyon farklarının dördü de 0 |
| Migration | 22 / 22 uygulandı; checksum farkı 0 |
| `npm audit` / kaynak taraması | 0 bağımlılık açığı; yerel sır veya dışlanmış dosya eşleşmesi yok |

Son `npm run check` paketi bütünüyle başarılıdır. Yerel web HTTP 200, API milestone 8 sağlıklıdır. Ayrı test veritabanında boş şemanın M8 → M7 → M6 → M5 → M4 → M3 → M2 dönüşü de geçti. Ana veritabanında zaten bulunan bir öneri ve bir kamu para hareketi korunmuştur; bu oturumda görsel kontrol amacıyla yeni kullanıcı veya oynanış kaydı oluşturulmadı.

Kontrol paketi `npm run check`: typecheck, lint, bütün birim/DOM ve gerçek PostgreSQL regresyonları, web/API build, derlenmiş HTTP smoke ve ledger/stok/rezervasyon mutabakatı. İlave `npm audit`, kaynak sır taraması ve migration checksum kontrolü yapılır. M8'in 19 PostgreSQL senaryosu gerçek üretim/ilk kazanç → kamu katkısı → oy → büyütme/ödeme, vergi net/brüt paylaşımı, ardışık politika revizyonları, seçmen snapshot'ı ve emeklilikle ikinci oy reddi, eşzamanlı komut/işçi, vergi ve sonuç hatasında atomik geri alma, yeniden bağlantı, beşinci hata, batch/checkpoint ve özel veri sınırlarını kapsar.

DOM testleri oylama komut payload'ı, ağ hatasında aynı anahtar, sunucu bekleme, anonim gözlem, katkı, kaynak/yol katmanı, haritadaki 36 etkileşimli bölge ve ekonomik fırsatlardan gerçek ekranlara yönelmeyi doğrular. Bunlar gerçek tarayıcı görsel kontrolü yerine geçmez.

Bu oturumda CUA, Windows'taki tarayıcı URL'sini güvenilir belirleyemediği için otomasyonu durdurdu. Görsel masaüstü/mobil kontrol tamamlanmadı. Gerçek dünyadaki mevcut öneri ve katkı kayıtları korundu; otomatik testler ayrı silinebilir yerel DB'lerde çalışır. Ana DB test için sıfırlanmadı. Neon/canlı dağıtım, ücretli kaynak ve Ofisma değişikliği yoktur.

## Deneme

Yerelde `http://localhost:5173` adresini yenile. **Yerel siyaset** kendi ikamet meclisini açar; diğer meclisler listeden gözlemlenir. Haritada bir bölge seçip **Meclisi ve bütçeyi aç** ile oranın meclisine geçilebilir.

Bir vergi önerisi açıp oy ver. Süre ve sunucu taraması sonrası kabul edilen oran o yerleşimde tamamlanan satışlara yansır. İlk kazancından veya satışlarından biriktirdiğin parayla kamu katkısı yapıp ortak çalışma alanını büyütme önerisi açabilirsin. Bütçe yoksa alan artmaz. Haritanın **Ekonomi** katmanında kaynak ve faaliyeti, altındaki özette de gerçek kalan talebi görürsün.

En güçlü sonraki eksik; şirket adına üretim/pazar, süreli kamu inşaatı/malzeme zinciri ve vatandaşlığa bağlı devlet temsilciliği seçimidir. Her biri mevcut yetki, para ve olay altyapısına bağlanarak ayrı kapsamda uygulanmalıdır.
