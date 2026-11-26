# M5 — ilk kazanç ve sonlu yerel tedarik

Yeni karakter artık geliştirme komutu kullanmadan **hammadde üret → teslim et → para kazan → pazarda alışveriş yap** döngüsünü tamamlayabilir. Haritada görünen “Oynamaya başla”/“Gelir kazan”, “Üret” ve “Pazara git” düğmeleri gerçek ekranlara gider. Karakter oluşturulunca ve mevcut karakterle giriş yapılınca “Çalış ve kazan” açılır.

## Oynanış

1. Giriş/kayıt ve karakter oluşturma tamamlanır. Yeni karakter yine **0 para / 0 stok** ile başlar.
2. “Çalış ve kazan”, bulunulan yerleşimin sonlu alım siparişlerini gösterir. İstenen ürün için “Toplamaya başla” bir partilik gerçek üretim işi açar; ayrıca tüm tariflere erişim vardır.
3. Toplama, mevcut M3 tarifinde 2 dakika 30 saniye gerçek zaman sürer. Sunucu sonraki taramada tamamlar. Sayaç dolması stok yaratmaz; kayıt beklenirken açıkça gösterilir.
4. Kullanılabilir stok varsa “1 adet teslim et” etkinleşir. Ürün gerçek alıcı envanterine gider, ayrılmış yerel bütçeden karaktere **5 birim** ödenir.
5. Karakter parasıyla yerel pazardaki gerçek emirleri satın alabilir veya malını kendi fiyatıyla satışa koyabilir. İşlem, stok ve para hareketleri kalıcıdır.

Arayüz birer adetlik hızlı teslimat sunar; API bir komutta 1–20 adet kabul eder. Rezerve edilmiş ürün veya beklenen üretim çıktısı teslim edilemez. Çalışma alanı dolu, beceri/teknoloji eksik veya kaynak tükenmişse üretim kuralları aynen geçerlidir. Başka bir bölgeyi haritada seçmek konumu değiştirmez. M6 ile gerçek seyahat varışından sonra tedarik ve pazar bulunulan yerleşimde çalışır; seyahat sırasında işlem yapılmaz. [Seyahat sözleşmesi](TRAVEL.md).

## Açık para kaynağı ve sonlu talep

Bu bir **M5 başlangıç dengesi varsayımıdır**; GDD'nin kesin ekonomi kararlarını değiştirmez. Yerel tedarik programı, o bölgede toplanabilen her temel hammadde için **20 adetlik, adedi 5 birimden** sınırlı bir alım teklifi verir. Bu, tüm pazara dayatılan fiyat veya sonsuz NPC alıcısı değildir. Özel pazar emirlerinin fiyatı aktörlerce belirlenir.

36 yerleşimde 41 başlangıç siparişi vardır: beş yerleşimde iki, diğerlerinde bir temel hammadde teklifi. Program başına başlangıç bütçesi 100 veya 200; dünya genelindeki tek seferlik toplam **4100 birimdir**. Başlangıç bütçesi, owner seed transaction'ında ihraç hesabına -4100 ve 36 ayrı alım bütçesine toplam +4100 hareketle dengeli deftere yazılır. Genel `procurement.funded` olayları kaynağı açıklar.

Hesap veya karakter yaratılması yeni bütçe açmaz. Yeni karakter, emeklilik veya seed tekrarı talebi/bütçeyi yenilemez. Her programın ilk finansmanı benzersiz referanslıdır. Runtime ihraç hesabından para çıkaramaz; yalnız teslimatla ilişkili, önceden ayrılmış bütçeden ödeme yapar. Bütçe ve talep bütün yerleşim tarafından paylaşılır. Bittiğinde program kapanmış talebi gösterir; gizli refill, günlük ödül veya otomatik sübvansiyon yoktur.

Her programın mevcut 50 NPC içinden o yerleşimde yaşayan bir alım temsilcisi vardır; yeni NPC yaratılmaz. Teslim edilen mallar temsilcinin **normal, gerçek envanterine** gider. Temsilci ekonomik bir role sahipse mevcut kurallarla bunları kullanabilir veya satabilir; soyut bir stok silme mekanizması yoktur. Ayrı bir kamu ambarı/bina, vergi, devlet hazinesi yönetimi veya maaş sistemi uygulanmış gibi gösterilmez. Alım bütçesi temsilcinin kişisel cüzdanından ayrıdır; NPC karar kodu onu harcayamaz.

Bu başlangıç finansmanı, ilk paranın dünyaya girişini çözer. Uzun vadeli emisyon/yok etme, bütçe yenileme, vergi, ücret ve nüfus talebi hâlâ ayrı tasarım/geliştirme konularıdır. Yeni program otomatik açılmaz.

## Transaction ve koruma

`procurement_programs` yerel program ve ayrılmış ledger hesabını; `procurement_orders` değişmez miktar/fiyat ve teslim edilen sayacı; `procurement_deliveries` değişmez teslimat/ödeme makbuzunu tutar. `ledger_accounts.kind='procurement'` negatif olamaz. İnsan hesabı auth, aktif karakter, Origin, CSRF, rate limit ve UUID işlem anahtarıyla mevcut `economicCommand` yolundan geçer.

Kilit sırası hesap → UUID sıralı satıcı/alıcı karakterleri → program advisory lock → sipariş satırıdır. Sunucu ikamet, kullanılabilir stok, kalan talep/bütçe ve alıcı kapasitesini yeniden kontrol eder. `postMoney` ve mevcut `transfer` stok günlüğü kullanılır. Para, gerçek ürün aktarımı, teslimat, talep sayacı, özel olay/outbox ve idempotency makbuzu tek transaction'dır. Ağ yanıtı kaybolursa aynı işlem anahtarı tekrar kullanılmalıdır.

Ertelenmiş PostgreSQL korumaları şu eşitlikleri doğrular: ödeme = miktar × sözleşme fiyatı; bütçe çıkışı = karakter girişi; satıcı stok çıkışı = temsilci stok girişi; bütün sonuçlar aynı transaction'a aittir. Uydurma ödeme, mal/teslimat olmadan bütçe çekme, normal transfer diye bütçe boşaltma, desteksiz teslim sayacı ve sözleşme şartlarını değiştirme engellenir. Son bir olay yazımı bile başarısızsa bütün ekonomi geri alınır.

Program bakiyesi = ilk bütçe − tüm teslimat ödemeleri; sipariş teslim sayacı = makbuz miktarları toplamı. Mutabakat bunları mevcut `reservationMismatches` bütünlük sayacı altında kontrol eder. Bakiye ve stok günlükleri mevcut mutabakata dahildir. Bütün sayılar BIGINT; JSON'da miktarlar metindir.

## API ve veri sınırı

| Rota | İstek/yanıt |
| --- | --- |
| GET `/api/v1/work` | Oturum/aktif karakterin yerel siparişleri, açık bütçe, temsilci adı ve kendi son 10 teslimatı |
| POST `/api/v1/work/orders/:id/deliver` | `{ "quantity": "1" }`; CSRF/Origin/idempotency; `{characterId,deliveryId,transactionId}` |

`payment`, `unitPrice`, `sellerId`, `buyerId`, saat ve bakiye alanları istemciden alınmaz; ek alanlar 400'dür. Başka yerleşimin siparişi 404, yetersiz kullanılabilir stok/kalan talep/bütçe 409'dur. URL'ye başka karakter kimliği eklemek sahipliği değiştirmez. Genel olaylarda kişisel teslimat, bakiye ve ödeme makbuzu yayımlanmaz. `work.delivered` özeldir; kişisel para geçmişinde karşı taraf yerleşimin tedarik bütçesi olarak görünür.

## Kurulum, göç ve sınırlar

Mevcut kurulumda `db:migrate`, `db:roles`, `db:seed` uygulanır. Bu çalışma alanında tamamlanmıştır. `0011` şema; `0012` bütçe/teslimat korumaları; `0013` PL/pgSQL program parametresinin sütunla çakışmasını düzelten ileri yönlü migration'dır. Uygulanmış dosyalar değiştirilmez. Seed'deki ilk kapsam hatası bütün transaction'ı geri almıştır; düzeltmeden sonra yalnız bir finansman gerçekleşmiştir.

`m5_work.down.sql` yalnız **finansman yapılmamış boş M5 şemasını** fiziksel geri alır. Program/cash geçmişi varsa başlangıçta durur; ihraç ve teslimat geçmişi silinmez. Sonraki onarım ileri yönlü migration veya doğrulanmış yedekle ayrı ortamda yapılır. Eski M2 fiziksel downgrade senaryosu M5 finansmanından sonra güvenli değildir; test bu durumda geçmişin korunmasını doğrular. Boş şemada M5 → M4 → M3 → M2 dönüşü ayrıca sınanır. Ana dünya rollback/sıfırlama yapılmamıştır.

Gerçek tarayıcı erişim host'u bu turda da kullanılamadı. Onboarding, haritadan gelir ekranına geçiş, karakter sonrası yönlendirme ve komutlar jsdom/HTTP/PostgreSQL testleriyle kontrol edildi; gerçek masaüstü/mobil görsel doğrulama sayılmaz. Eş klasördeki Ofisma kaynaklarına dokunulmadı; oyunun lint kapsamına ait olmayan `Ofisma/**` açıkça hariç tutuldu.
