# Milestone 3 — süreli üretim

**Tarih:** 24 Kasım 2026. **Kapsam:** M2 üzerine süreli üretim, girdi/kaynak/çıktı rezervasyonu ve güvenilir sonuçlandırma. Bu aşama tamamlandığında durulur; NPC karar motoru ayrıca geliştirilecektir.

## Çalışan özellikler

- 36 yerleşimde iki çalışma yeri olan ortak üretim alanı; karakter başına tek aktif iş.
- Yedi sürümlü tarif: tahıl/odun/taş/cevher toplama, yakıt hazırlama, metal işleme ve araç yapımı.
- Yerel sonlu hammadde, stok, temel beceri ve teknoloji önkoşulları. Prototip sayı/süreleri [üretim sözleşmesinde](PRODUCTION.md) açıkça işaretlidir.
- 1–100 parti, 4× dünya hızından hesaplanan sunucu bitiş saati ve iş üzerinde saklanan değişmez tarif sürümü.
- İş başlarken gerçek girdilerin ve çıktı kapasitesinin ayrılması; ayrılan malın satılamaması/aktarılamaması.
- Zamanı geldiğinde girdilerden tam tarif çıktısına atomik dönüşüm; olay/outbox ve stok günlüğüyle tek sonuç.
- İptal ve emeklilikte rezervasyonların çözülmesi; para veya ürün çoğaltan iade yoktur.
- Yerelde başlangıçta ve her dakika sınırlı iş taraması; yeniden başlatma, çift işçi ve gecikmiş işlerin kontrollü toparlanması.
- İşlem hatasının geri alınması, sınırlı yeniden deneme ve beşinci başarısızlıkta serbest bırakma.
- Hazine ve pazar içindeki gerçek Üretim sekmesi: tarif/girdi/çıktı, parti, süre, alan doluluğu, yerel kaynak, kendi iş geçmişi ve iptal.
- Sahip olunan stoktan ayrı beklenen çıktı sütunu. Sayaç dolması ürünü tarayıcıda yaratmaz; sunucu sonucu beklenir.

Yeni karakter sıfır para/stokla yerel hammaddesini toplayabilir; `dev:grant` gerekmez. Toplama para yaratmaz, işlenmiş ürünü otomatik satmaz. Mat görünüm ile Alegreya ve Ysabeau Office fontları korunmuştur; gradyan/yanıp sönen işaret veya gelecekteki özelliklere ait sahte ekran eklenmemiştir.

## Kontroller

| Kontrol | Sonuç |
| --- | --- |
| Typecheck | Geçti |
| ESLint | Geçti, sıfır uyarı |
| Birim/React DOM testleri | 91 test, 10 dosya geçti |
| Gerçek PostgreSQL entegrasyon testleri | 80 test, 3 dosya geçti |
| Web ve Node API build | Geçti |
| Derlenmiş API HTTP smoke | Geçti; dünya 36 bölge/8 devlet/4×, üretim dahil özel rotalar 401 |
| Ekonomi/üretim mutabakatı | Dört fark sayacı da 0 |
| `npm audit` | 0 açık |
| Migration bütünlüğü | 8 dosya / 8 uygulanmış migration, 0 checksum farkı |

**Toplam 171 otomatik test.** `npm run check` typecheck, lint, unit, integration, build, HTTP smoke ve mutabakatı birlikte başarıyla tamamladı. Entegrasyon testleri silinebilir ayrı yerel veritabanları kullanır. Ana dünyada 36 üretim alanı ve 7 tarif hazırlanmıştır; test üretim işi oluşturulmamıştır.

Üretim senaryoları: sıfır stoktan gerçek toplama; odun/cevher → yakıt → metal → araç zinciri; aynı anahtarın paralel tekrarı; karakter/alan kapasitesi yarışı; yanlış ikamet/beceri/teknoloji; sonlu havuzun fazla ayrılmaması; iptal sonrası dönüş ve tamamlanma sonrası kalıcı tüketim; reseed'in havuzu doldurmaması; çıktı kapasitesinin transferle çalınamaması; girdinin tekrar satılamaması; erken tamamlama ve doğrudan runtime SQL ile fazla çıktı girişiminin reddi; sekiz işçinin tek sonuç üretmesi; iptal/tamamlama yarışı; işlem ortası hata, backoff ve beşinci hatada kapanış; yeni DB bağlantısından devam; aynı checkpoint'te yeni zamanı gelen iş; sınırlı backlog; emeklilik; yeni tarif sürümü sırasında eski iş; özel verilerin gizliliği ve geçmişin korunması.

Boş üretim geçmişinde M3 → M2 → M1 fiziksel downgrade yalnız geçici test DB'sinde sınandı. Üretim geçmişi varsa M3 downgrade'in hata verip mevcut stok/iş geçmişini koruduğu da test edildi. Ana veritabanında rollback veya sıfırlama yapılmadı.

## Yerel kullanım

Bu çalışma alanında M3 migration, rol izinleri ve seed uygulanmıştır:

```powershell
npm run db:up
npm run dev
```

`http://localhost:5173` adresinde kayıt/giriş → karakter → **Hazine ve pazar → Üretim**. Bölgesinde bulunan bir toplama tarifini bir partiyle başlatın. Süre 2 dakika 30 saniye; Node işçisi sonraki dakika taramasında sonucu yazar, panel 15 saniyelik okumayla veya elle yenilenir. Her yerleşimde bütün hammaddeler bulunmaz.

API sunucusu açık değilken yalnız tek sınırlı döngü için `npm run simulation:run` kullanılabilir. Mevcut başka M1/M2 kurulumunu güncellerken önce `db:migrate`, `db:roles`, `db:seed` çalıştırılmalıdır. Eski stok/para/kaynak tüketimi seed ile sıfırlanmaz.

## Sınırlar ve sonraki adım

- Arayüz davranışı jsdom'da sınandı; bu aşamada gerçek tarayıcıda görsel ve mobil doğrulama tamamlanmadı.
- Canlı Neon bilgileri yoktur; adaptörler derlenir ancak canlı Auth/Functions entegrasyonu denenmedi. Hazırlanan 15 dakikalık cron kapalıdır. Dağıtım, ücretli kaynak ve GitHub push yapılmadı.
- Üretim; bina satın alma/yükseltme, ücret/maaş, fiziksel depo, beceri ilerlemesi veya araştırma sistemi içermez. Temel teknoloji koşulu ortak alanın sürümlenmiş özelliğidir.
- Lojistik/seyahat ve NPC kararları yoktur. Girdi tedariği mevcut yerel pazar/transferle sınırlıdır; sonsuz NPC alıcısı veya otomatik fiyat yoktur.
- Liste kendi son 30 işini gösterir. Gerçek yük/p95 ve bulut kotası ölçülmedi. Sunucu/trigger tarama gecikmesi nedeniyle tam saniyesinde çıktı garantisi verilmez.

Sıradaki ayrı geliştirme, oyuncularla aynı doğrulanmış domain eylemlerini kullanan, sonlu bütçe/stok ve deterministik kararlarla çalışan NPC ekonomik davranışıdır. Bu turda başlatılmadı. [Teknik sözleşme](PRODUCTION.md), [API](API.md), [mimari](ARCHITECTURE.md).
