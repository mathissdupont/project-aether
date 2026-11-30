# M3 süreli üretim sözleşmesi

**M11 güncellemesi:** Aynı tarif, sonlu kaynak ve alan sınırları şirket malikiyle de çalışır. Çalışan tek aktif iş sınırını korur; malzemeler ve çıktı şirkete aittir. [Şirket üretimi ve kamu inşaatı](ENTERPRISE.md).

Üretim, GDD'nin stok, hammadde, iş gücü, tesis kapasitesi ve teknoloji önkoşullarını küçük bir başlangıç zinciriyle uygular. Tarif miktarları, süreleri ve ortak alan kapasiteleri **M3 prototip varsayımlarıdır**; kesinleşmiş oyun dengesi değildir. Araştırma, tesis satın alma/yükseltme, ücretli işçi, lojistik ve NPC karar motoru bu aşamanın kapsamında değildir.

## Yerel kullanım ve tarifler

Giriş yapıp karakter oluşturduktan sonra **Hazine ve pazar → Üretim** açılır. Sıfır stokla, ikamet edilen bölgede bulunan bir hammadde toplanabilir; geliştirme tahsisi gerekmez. Her yerleşimde iki kişilik ortak çalışma alanı vardır. Bir karakter aynı anda bir üretim işinde çalışabilir; karakterin çalışma yeri iş gücü sınırını temsil eder. Bütün başlangıç tarifleri ilgili temel beceride en az 1 seviye ve `early-civilization-v1` altyapısı ister. Üretim para yaratmaz ve otomatik satış yapmaz.

| Tarif | Bir parti girdisi | Bir parti çıktısı | Oyun süresi | 4× hızda gerçek süre |
| --- | --- | --- | --- | --- |
| Tahıl toplama | Yerel tahıl havuzundan 1 | 1 tahıl | 10 dakika | 2 dakika 30 saniye |
| Odun toplama | Yerel odun havuzundan 1 | 1 odun | 10 dakika | 2 dakika 30 saniye |
| Taş toplama | Yerel taş havuzundan 1 | 1 taş | 10 dakika | 2 dakika 30 saniye |
| Cevher çıkarma | Yerel demir cevheri havuzundan 1 | 1 demir cevheri | 10 dakika | 2 dakika 30 saniye |
| Yakıt hazırlama | 2 odun | 1 yakıt | 30 dakika | 7 dakika 30 saniye |
| Metal işleme | 2 demir cevheri + 1 yakıt | 1 işlenmiş metal | 2 saat | 30 dakika |
| Araç yapımı | 2 odun + 1 işlenmiş metal | 1 araç | 4 saat | 1 saat |

Bir iş 1–100 parti içerir; bütün miktarlar ve süre parti sayısıyla doğrusal artar. Tahıl toplama Tarım, diğer tarifler Zanaat becerisini kullanır. Beceriler bu aşamada üretimle otomatik artmaz. Hayvan üretimi henüz tanımlı değildir; katalogda bulunması üretilebilir olduğu anlamına gelmez. Her bölgede bütün hammaddeler bulunmaz. İşlenmiş ürünler için girdiler yerel pazardan veya aynı yerleşimdeki başka bir karakterden de edinilebilir.

M1'de yalnız işlenmiş ürün yer tutucuları olan dört bölgeye, ilk ham madde erişimi için birer **sonlu 1000 odun** havuzu eklenmiştir. Mevcut kaynakların kapasitesi değiştirilmez. Bu ekleme sürümlenmiş başlangıç verisidir; seed tekrarları havuzları doldurmaz. Tüketilen kaynak kalıcıdır; yenilenme veya sonsuz toplama yoktur. Arayüz yalnız kendi yerleşiminin üretime ayrılabilir miktarını gösterir; tüm dünyanın gizli kapasitesi genel harita DTO'suna eklenmez.

## Atomik yaşam döngüsü

1. Sunucu oturumun aktif karakterini bulur; ikamet, tarif sürümü, beceri, teknoloji, boş çalışma yeri ve bir aktif iş koşulunu kontrol eder.
2. Hesap/karakter ve alan kilitleri altında kullanılabilir girdiler, sonlu kaynak havuzu ve çıktı kapasitesi ayrılır. İş, rezervasyonlar, stok günlüğü, özel olay, outbox ve idempotency makbuzu aynı transaction'da yazılır.
3. `due_at`, sunucu başlangıç saati + `(oyun süresi × parti / dünya hızı)` olarak kaydedilir. Tarifin sürümü ve tam tanımı iş üzerinde saklanır. Yeni tarif sürümü açık işi değiştirmez.
4. Güvenilir işçi zamanı gelince girdileri tüketir, sonlu kaynak payını tüketilmiş sayar ve çıktıyı stoğa ekler. Sonuç operasyonu ve kapanış tek transaction'dır. İş tekrar işlense de ikinci çıktı yazılmaz.
5. İptal veya emeklilik, devam eden işi kapatıp girdi/kaynak/çıktı rezervasyonlarını serbest bırakır. Girdiler daha önce tüketilmediği için ayrıca ürün iadesi basılmaz. Tamamlanmış iş geri açılamaz.

`quantity` sahip olunan stoktur. `reserved` pazar ve üretimin ayırdığı girdilerin toplamıdır. `available = quantity - reserved`. `incoming` gelecekteki üretim çıktısı için ayrılan sayısal kapasitedir; sahip olunan veya satılabilir ürün değildir. `quantity + incoming <= BIGINT_MAX` koşulu, iş sürerken transfer veya pazar alımıyla çıktı alanının doldurulmasını da engeller. Bu bir fiziksel depo/bina kapasitesi sistemi değildir.

İptal, henüz sunucuda sonuçlanmamış süre aşımı işlerinde de mümkündür. İptal ve tamamlanma yarışında aynı karakter/alan/iş kilit sırası tek son durum bırakır. Başarılı komut tekrarları aynı UUID işlem anahtarıyla önceki makbuzdan döner.

## Veritabanı koruması

`production_recipes`, `production_sites`, `production_jobs`, `production_inputs`, `production_outputs` ve `production_sources` Drizzle şemasındadır. İş başına girdi rezervasyonları mevcut `stock_reservations` mekanizmasını kullanır. Kısmi benzersiz indeks bir aktif işi; `(job, operation kind)` benzersizliği tek tutma/tamamlama/iptal kaydını korur.

Ertelenmiş PostgreSQL trigger'ları commit sırasında tarifin sürümünü ve snapshot'ını, tam girdi/çıktı/kaynak miktarlarını, malik/yerleşim ilişkisini, durumları, alan kapasitesini, sonlu kaynak toplamını ve sonuç operasyonunu doğrular. Her stok hareketi ilgili rezervasyonun tam miktarıyla eşleşmelidir. Runtime rolü `quantity`, `reserved`, `incoming` önbelleklerini doğrudan değiştiremez. Tarifler, işin değişmez alanları, kapanmış işler ve stok geçmişi sonradan yazılamaz/silinemez.

`npm run economy:reconcile` mevcut dört sayaç altında günlük miktarlarını, gelen çıktı rezervasyonlarını, kaynak/alan sınırlarını ve kapanmış işlerin rezervasyon durumlarını da kontrol eder. Bu komut salt okunurdur; otomatik onarım yapmaz.

## İşçi, kesinti ve hata

Yerel Node sunucusu başlangıçta ve her 60 gerçek saniyede `runWorldCycle` çağırır. Aynı süreçte üst üste döngü başlatılmaz. Dünya checkpoint'i 15 dakikalık kalır; checkpoint daha önce yazılmış olsa da zamanı gelen üretimler taranır. Her çağrıda en fazla 25 iş, iş başına ayrı transaction ile işlenir. Liste kalıcı `next_attempt_at,id` sırasını kullanır; yeniden başlatmada tamamlanan işler seçilmez, bekleyenler sonraki sınırlı taramaya kalır. İkinci işçi aynı işi ikinci kez sonuçlandıramaz.

İşlem hatası bütün stok/kapanış yazımlarını geri alır. Ayrı transaction yalnız hata kodunu ve deneme sayısını kaydeder; 1, 2, 3, 4 dakika sonra yeniden denenir. Beşinci başarısızlıkta iş `failed` kapanır, bütün rezervasyonlar çözülür ve özel olay yazılır. Ham SQL/kişisel veri kullanıcıya veya loga aktarılmaz. İstemci saati işi tamamlayamaz; sayaç dolunca sunucu sonucunu beklediğini gösterir. Panel görünürken 15 saniyede bir okur; ayrıca elle yenilenebilir.

```powershell
npm run simulation:run
```

Bu komut gerçek sunucu saatiyle tek sınırlı döngü çalıştırır; saat atlama parametresi yoktur. Normal geliştirmede `npm run dev` işçiyi zaten çalıştırır. Neon'un hazırlanan 15 dakikalık trigger'ı aynı domain döngüsünü çağırır ancak **kapalıdır**; kaynak/dağıtım açılmamıştır. Trigger etkinleştirilirse tamamlanma, `due_at` sonrasındaki taramada gerçekleşir; kesin saniyesinde sonuç garantisi verilmez. Sunucu kapalıyken yeni işler kendiliğinden üretilmez; önceden ayrılmış sonlu işler açılışta sınırlı batch'lerle toparlanır.

## Yükseltme ve geri alma

Mevcut kurulum için `npm run db:migrate`, `npm run db:roles`, `npm run db:seed` çalıştırılır. `0005` şemayı, `0006` stok/üretim invariant'larını, `0007` operasyon benzersizliğini ekler. Eski migration'lar değiştirilmemiştir. Seed mevcut para/stok ve tüketilmiş kaynakları sıfırlamaz.

`db/rollback/m3_production.down.sql` yalnız **hiç üretim işi geçmişi yoksa** fiziksel olarak M2'ye dönebilir; bu durumda M2 stok fonksiyonlarını da geri kurar. Herhangi bir iş varsa başta hata vererek durur. Stok günlüğüne bağlı üretim geçmişi silinmez; böyle bir dünyada ileri yönlü düzeltme veya doğrulanmış yedekten ayrı ortama dönüş gerekir. Geri alma otomatik değildir; uygun M2 kodu ve Drizzle migration journal düzenlemesi gerekir. Ana dünya geri alınmamıştır.
