# M2 ekonomi çekirdeği

## Oynanış kapsamı

Tek ortak hesap birimi kullanılır; değerler bu aşamada bölünmeyen tam birimlerdir. Teknik kodda değiştirilebilir ürün kataloğu, M1'in sekiz malzeme türünü taşır. Para/stok karakterindir; yeni karaktere otomatik geçmez. Normal başlangıç ve NPC seed'i sıfır bakiyelidir. M3 üretimi [PRODUCTION.md](PRODUCTION.md), M5'in açık tek seferlik yerel alım finansmanı ve gelir döngüsü [WORK.md](WORK.md) içindedir. Maaş, vergi, ganimet, uzun vadeli emisyon/yok etme ve ölüm/miras usulleri henüz uygulanmamıştır.

Yerel pazar emri gerçek stoktan karşılanır. Miktar emrin tamamıdır; kısmi dolum, alış emri, fiyat eşleştirme, vergi/komisyon ve yerleşimler arası lojistik bu aşamada yoktur. Emir iptal edilene, satın alınana veya satıcı emekli olana kadar açık kalır. Fiyatı satıcı belirler; sistem sabit fiyat dayatmaz ve otomatik NPC alıcısı yaratmaz. Ürünler aynı yerleşimde teslim edilir. Para transferi aynı dünyadaki aktif karakterler arasında yapılır.

## Para defteri

`ledger_accounts` karakter ve sistem ihraç hesaplarını; `ledger_transactions` işlem başlıklarını; `ledger_entries` işaretli hareketleri tutar. Bütün değerler PostgreSQL BIGINT ve TypeScript bigint'tir. Pozitif hareket hesaba giriş, negatif hareket çıkıştır; her işlemde en az iki farklı hesap ve sıfır toplam gerekir. Normal hesap negatif olamaz. API'de değerler ondalık tam sayı metni olarak taşınır; 2^53 üzerindeki sayılar da test edilmiştir.

Günlük INSERT trigger'ı bakiyeyi aynı transaction'da günceller. Runtime rolü balance sütununa UPDATE yapamaz, yeni hesaba başlangıç bakiyesi yazamaz. Ertelenmiş constraint trigger'ları transaction sonunda tüm işlemin dengeli olmasını zorunlu tutar; boş/tek taraflı bir işlem commit edilemez. Sonradan mevcut işleme hareket ekleme `created_in_xid = txid_current()` şartıyla reddedilir. Defter başlıkları ve hareketleri UPDATE/DELETE/TRUNCATE'e kapalıdır; düzeltme gelecekte ters işlemle yapılmalıdır.

Yerel geliştirme tahsisi owner bağlantısıyla açıkça başlatılır; karaktere verilen tutarın negatifi sistem hesabına yazılır. M5'in 4100 birimlik ayrı, tek seferlik dünya tedarik finansmanı da owner seed'iyle dengeli yazılır; karakter yaratma ödülü değildir. Runtime `aether_app` rolü sistem hesabından para çıkaramaz. Geliştirme tahsis referansı hesap kimliğine bağlı benzersizdir; karakter yenileyerek tekrar ödül alınamaz. Geliştirme tahsisinin HTTP rotası yoktur; normal oyun geliri gerçek M5 teslimatından veya ticaretten kazanılır.

## Stok ve rezervasyon

`inventories` karakter/yerleşim/ürün başına tek kayıttır. `quantity` toplam sahip olunan, `reserved` açık satış emirlerinde ve M3 üretim girdilerinde tutulan, farkı kullanılabilir miktardır. `incoming` üretim çıktısı için ayrılan kapasitedir; henüz mal değildir. CHECK koşulları `0 <= reserved <= quantity` ve `quantity + incoming <= BIGINT_MAX` sağlar. Runtime bu önbellek sütunlarını doğrudan değiştiremez.

`inventory_operations` ve `inventory_movements` salt eklemeli stok günlüğüdür; trigger miktarları günceller. Aktarımda bir üründen eşit eksi/artı hareket gerekir. Pazar alımında satıcıdaki miktar ve rezervasyon birlikte azalır; alıcının miktarı artar. Tutma/çözme işlemleri toplam mülkiyeti değiştirmez. M3 üretim çıktısı yalnız sürümlü tarifin, girdilerin ve sonlu kaynak rezervasyonlarının doğrulandığı kapanış operasyonuyla yazılır. Bunun dışındaki geliştirme tahsisi yalnız owner erişimiyle açıkça yapılabilir.

`stock_reservations` held/consumed/released yaşam döngüsünü, `market_orders` open/filled/cancelled durumunu taşır. Commit sırasında tutulan rezervasyonların toplamı stok önbelleğiyle, emir miktarı/sahibi/yerleşimi/ürünü ve durumu da bağlı rezervasyonla karşılaştırılır. Aynı ürünü ikinci kez satışa ayırmak veya ayrılan ürünü doğrudan vermek engellenir.

## Komut transaction'ı ve kilit sırası

1. Oturum doğrulanır, payload ve UUID işlem anahtarı kontrol edilir; hız sınırı uygulanır.
2. Hesap satırı kilitlenir; komut/istek özeti ve makbuz kontrol edilir.
3. İşlemdeki karakter satırları UUID sırasıyla kilitlenir. Para/ürün aktarımında gönderen ve alıcı; satın almada alıcı ve satıcı kilitlenir.
4. Emir ve rezervasyonlar bundan sonra kilitlenir. Aynı karakterin emeklilik işlemi de bu sıraya uyar. Karakter kilidi o karakterin cüzdan/stok işlemlerini serileştirir; dünya çapında tek global ekonomi kilidi kullanılmaz.
5. Bakiye/stok/konum/aktiflik/önkoşullar yeniden denetlenir. Ödeme, teslimat, rezervasyon, emir durumu, özel olay, outbox ve komut makbuzu aynı DB transaction'ında yazılır.
6. Commit başarılıysa cevap verilir. Herhangi bir hata tüm yazımları geri alır. Aynı komut tekrarında ikinci ödeme/teslimat oluşmaz.

İki farklı alıcı son ürüne yarıştığında yalnız bir alışveriş sonuçlanır. İptal/satın alma yarışında tek bir son durum kalır. Emeklilik açık emirleri iptal eder ve rezervasyonu çözer; serveti eski karakterde tutar. Para ve stok günlükleri kalıcıdır.

## Mutabakat ve operasyon

`npm run economy:reconcile` salt okunur tutarlı snapshot üzerinde şunları kontrol eder:

- Hesap bakiyesi ile defter hareketleri toplamı.
- Her işlemin en az iki hareketi ve sıfır toplamı.
- Stok/rezervasyon önbellekleri ile stok günlüğü.
- Ayrılmış stok ile açık rezervasyonlar toplamı.
- M3 gelen çıktı rezervasyonları, sonlu kaynak/alan kapasitesi ve işlerin terminal durum tutarlılığı.

Herhangi bir farkta çıkış kodu 1 olur; kullanıcı bilgileri veya bakiyeler loga dökülmez, yalnız hata sayıları yazılır. Mutation veya otomatik düzeltme yapmaz. Sahiplik ve geçmişi değiştirmek yerine kaynak problem araştırılıp ileri yönlü düzeltme yapılmalıdır.

M1'e yükseltme `db:migrate`, `db:roles`, `db:seed` ile yapılır. Seed mevcut bakiyeleri/stokları doldurmaz veya sıfırlamaz. `0002` şemayı, `0003` günlük ve rezervasyon trigger'larını, `0004` stok doğrulama fonksiyonunun değişken kapsamını tanımlar. Daha önce uygulanmış migration'lar değiştirilmeden ileri yönlü migration kullanılır.

Geri alma `db/rollback/m2_economy.down.sql` ile ekonomi tablolarını kaldırır; M1 kayıtlarını korur. Ekonomi verileri bu işlemde kaldırılır; matching M1 kodu, doğrulanmış yedek ve migration journal düzenlemesi gerekir. Yalnızca silinebilir test DB'sinde otomatik sınanmıştır; ana dünyada çalıştırılmamıştır.

Gerçek yükte p95 veya kullanıcı kapasitesi ölçülmedi. Açık pazar listesi 100, kendi emir/hareket geçmişi 50 kayıttır; tam sayfalama sonraki aşamada genişletilebilir. Canlı Neon bağlantısı ve gerçek tarayıcıdaki görsel doğrulama ayrıca yapılmalıdır.
