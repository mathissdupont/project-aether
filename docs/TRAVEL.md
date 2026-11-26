# M6 — süreli seyahat ve yük

Haritada bağlantılı bir yerleşim seç → yükünü belirle → **Yola çık** → sunucunun varışı kaydetmesini bekle → hedefte üretim, teslimat veya pazar işlemi yap. Normal karakter sıfır varlıkla da yüksüz seyahat edebilir. Başka bölgeye yalnız tıklamak karakteri taşımaz.

## Konum, ikamet ve stok

`characters.settlement_id` fiziksel işlem konumudur. `home_settlement_id` ilk ikamettir; eski karakterler migration'da mevcut yerleşimlerinden doldurulur. Seyahat ikameti, vatandaşlığı, siyasi egemenliği veya karakterin sahibini değiştirmez. Yerel ekonomi, üretim, tedarik ve ürün aktarımı fiziksel konumu kullanır.

Her karakterin her ziyaret ettiği yerleşimde sekiz ürün için boş stok satırları oluşturulur; varlık verilmez. Gönderilmeyen mallar eski yerleşimde kalır. Ekonomi ekranı mevcut yerleşimin stoklarını, seyahat paneli diğer yerleşimlerdeki kendi mallarını gösterir. İkamet değiştirme, ayrı bina/depo satın alma, ambar kapasitesi ekonomisi ve miras yönetimi uygulanmamıştır.

## Rotalar ve başlangıç dengesi

Güncel ağ **71 kara yolu + 2 tekne bağlantısı** ile 36 yerleşimin tamamını bağlar. Kara bağlantıları gerçek harita komşuluğundan gelir; yol çizgileri ortak kara parçasında kıyı/göl sınırlarını kesmeyen bir grid aramasıyla üretilir. Gerekirse kıyı veya göl etrafından dolaşır. Tekne bağlantıları Kuzeybağ–Tuzkıyı ve Sedefkıyı–Miren arasındadır; deniz üzerinden kara komşuluğu yaratılmaz.

Kara süresi çizgi uzunluğu × 6 × arazi katsayısıdır; 30 oyun saniyesine yuvarlanır, en az 240 oyun saniyesidir. Orman 1,3; dağ 1,6; diğer arazi 1 katsayısını kullanır. Tekne geçişi 1440 oyun saniyesidir. Her yük adedi 15 oyun saniyesi ekler; dünya 4× hızdadır. Örneğin 240 oyun saniyesi yüksüz bir dakika, 20 adetle 2 dakika 15 saniye gerçek süredir. Bunlar mesafeyi kilometre diye gösteren veya kesinleşmiş oyun dengesini değiştiren kurallar değil, bu sürümün açık başlangıç değerleridir.

En fazla **20 adet / 8 ürün türü** taşınır. Yolculuklar birer bağlantı içindir; otomatik çok duraklı rota yoktur. Bu aşamada para ücreti, tekne sahipliği, yakıt, sınır izni, gümrük veya savaş engeli bulunmaz. Tekne rotası çalışan ücretsiz geçiştir; donanma sistemi değildir. NPC seyahat kararları eklenmedi.

## Atomik işlem ve zaman

Başlangıç, hesap ve karakteri kilitler; güncel rota, aktif üretim, gerçek kaynak stok ve hedef stok üst sınırını kontrol eder. Açık satış emirleri kapanır. Kaynak depodaki yük `stock_reservations` ile ayrılır ve normal `hold` günlüğüne yazılır; hedefe henüz mal eklenmez. Süre ve varış zamanı sunucuda kaydedilir. Aynı karakterin tek aktif yolculuğu olabilir.

Yolculuk sırasında üretim, tedarik, pazar, para ve ürün transferi komutları `TRAVELLING` ile reddedilir; aktarımın karşı tarafı da seyahatte olamaz. Çalışan üretim bitmeden/iptal edilmeden yola çıkılamaz. Karakter kilidinden sonra konum yeniden okunur; varışla yarışan eski bir istek eski depoda işlem yapamaz.

Varışta kaynak miktarı ve rezervasyonu düşer, hedef miktarı aynı ölçüde artar. `transport` operasyonu tam olarak iki dengeli stok hareketine ve ilgili `travel_cargo` satırına bağlıdır. Konum değişimi, yük, durum, özel olay/outbox aynı transaction'dadır. Para yaratılmaz. Üretim ve eski tedarik teslimatları, aktör başka yere gittiğinde geçerliliğini korur; yeni teslimat o anda fiziksel olarak yerel olmayı gerektirir.

İptal bu prototipte yolculuğu sonuçlandırmadan kapatır: kayıtlı konum çıkışta kalır ve ayrılmış yük orada serbest bırakılır. Ayrı bir dönüş yolculuğu simüle edilmez. Emeklilik önce aktif seyahati iptal eder; eski servet yeni karaktere verilmez. Sonuçlanmış yolculuk/yük geçmişi silinmez veya yeniden açılmaz.

İşçi checkpoint var olsa da zamanı gelen seyahatleri üretim ve NPC'lerden önce tarar. Varsayılan batch 25, üst sınır 100'dür. Yerel Node her dakika çalışır; API yeniden başlatılınca bekleyen işler yeniden okunur. UI on saniyede bir sunucu durumunu alır. Dolayısıyla sayaç sonundan sonra normalde bir tarama aralığı ve UI yenilemesi kadar bekleme olabilir. Sayaç ve haritadaki konum tahmindir; sunucu onayına kadar varış sayılmaz.

Hata bütün varış transaction'ını geri alır. Deneme sayısı ve 1–4 dakikalık artan bekleme ayrı transaction'da kaydedilir. Beşinci başarısızlıkta yük çıkışta çözülür; konum değişmez. `SKIP LOCKED`, karakter kilidi ve terminal durum denetimi paralel işçilerin yükü iki defa eklemesini engeller.

## Sürümleme ve kurulum

`0014` şema/ikamet göçü, `0015` stok ve konum bütünlüğü, `0016` teslimat anında konum kilidi ekler. Güncelleme: `npm run db:migrate`, `npm run db:roles`, `npm run db:seed`. Bu çalışma alanında uygulandı; var olan dünya sıfırlanmadı.

Rotalar değişmez ve sürümlüdür. Coğrafya testi ilk yerel rota sürümündeki kıyı kesişimini yakaladı; düzeltilmiş sürüm 2 yeni kimliklerle eklendi. Eski sürüm kayıtları korunur; yeni kalkışlar son sürümü kullanır, eskimiş rota isteği 409 alır. Temiz seed 73 güncel rota yazar; bu geliştirme dünyasında önceki 73 tanım da korunmuştur. Başlamış iş kendi rotasının zaman/çizgi snapshot'ıyla devam eder.

`db/rollback/m6_travel.down.sql` seyahat/taşıma geçmişi varsa işlemi reddeder. Fiziksel dönüş yalnız böyle bir geçmiş yokken mümkündür; boş şemada M6 → M5 → M4 → M3 → M2 zinciri test edildi. Canlı kayıtları silerek geri alma yapılmaz; ileri yönlü onarım veya doğrulanmış yedek gerekir.
