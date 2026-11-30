# Devlet temsilciliği ve kamu bütçesi

30 Kasım 2026 — M9 prototip kuralları. GDD'deki vatandaşlık → yetki edinme → bütçe kararı döngüsünü uygular. Başlangıç krallıklarının, hanlığın ve meclislerin yönetim biçimleri korunur. Bu, devlet başkanlığı veya anayasa editörü değildir.

**M10 güncellemesi:** Aşağıdaki belge M9 seçim çekirdeğinin kaydıdır. Artık sekiz devlete vatandaşlık başvurusu, süreli yerel toplantı ve kişi/kuruluş desteği çalışır. Güncel kabul ve kampanya puanlama kuralları [PARTICIPATION.md](PARTICIPATION.md) içindedir; M9'un eski oyları yeniden hesaplanmaz.

## Oynanış

**Devlet siyaseti** ekranından vatandaşlığın olan devleti seç. Görevde temsilci veya açık seçim yoksa seçim açabilirsin. Adaylık ve oy verme ayrı ayrı 720 oyun saniyesi, 4× hızda üçer gerçek dakika sürer. Seçim başlatmak ücretsizdir; yeni para oluşturmaz.

Açılıştaki aktif vatandaşlar seçmen listesini oluşturur. Sonradan katılanlar bu seçimde oy kullanamaz veya aday olamaz. Her karakter ve hesap için tek oy hakkı vardır. Emeklilik ve yeni karakter oluşturma ikinci oy vermez. Oylar açıktır ve değiştirilemez; NPC'ler açık etiket taşır. Vatandaşlık, fiziksel konum ve ikamet birbirinden ayrıdır; adaylık ve oy verme uzaktan yapılabilir. Para işlemleri yolculuk bitene kadar bekler.

Bir oyuncu program önceliği ve 12–400 karakterlik bildiriyle aday olur. Öncelik, NPC tercihlerine girer; bildirideki serbest vaatler otomatik kanun değildir. Adaylıktan yalnız adaylık süresinde çekilinebilir. Bir seçimde en fazla 20 aday, 2000 açılış seçmeni desteklenir; bunlar prototip sınırlarıdır.

Mevcut vatandaş NPC'lerden kimliğe göre sıralanan ilk uygun karakter aynı adaylık servisiyle aday olur. Oy verme başladığında uygun NPC seçmenleri aynı doğrulayıcı oy servisini kullanır: tüccarlar düşük vergi, zanaatkâr/çiftçi/araştırmacılar altyapı, diğer roller dengeli bütçe önceliğine eğilimlidir. Aynı öncelikte seçim + seçmen + aday kimliğinin SHA-256 özetiyle sabit tercih sırası kurulur. İnsan veya NPC için ilave oy/ağırlık yoktur. Oylar ve aday programları ekranda görünür. Kampanya, parti desteği ve nüfus kohortu oyları henüz yoktur.

Sonuç için açılış seçmenlerinin en az yarısının oy vermesi ve geçerli adaylar arasında tek en yüksek oy gerekir. Eşitlik, yetersiz katılım veya geçerli aday bulunmaması seçimi sonuçsuz bırakır; yeni seçim açılabilir. Emekli aday seçilemez. Önceden kullanılmış oylar geçmişte ve katılım sayısında kalır; emekli adaya yazılan oy başka adaya aktarılmaz.

Temsilcinin süresi 345600 oyun saniyesidir: dört oyun günü, 4× hızda 24 gerçek saat. Yetki sunucu saatine göre biter; işçinin çalışmasına bağlı değildir. İstifa veya emeklilikte görev kapanır; yeni karaktere geçmez. Görevli NPC'nin de yetkisi aynı makam kaydından doğar. NPC'nin otomatik devlet bütçesi yönetme politikası bu aşamada uygulanmamıştır.

## Gerçek para ve yerel sonuç

Sekiz devletin bütçesi sıfır başlar. Yeni vergi, sınırsız gelir veya sistemden para basma eklenmedi. Vatandaş kendi kazanılmış parasından kalıcı katkı yapar. Yalnız görevdeki temsilci, kendi devletinin **güncel egemenliğindeki** yerel çalışma meclislerine aktarım yapabilir. Kişisel cüzdana veya yabancı meclise ödeme yetkisi yoktur. Tutar, katkı yapan ve temsilci adı kamuya açıktır; hesap kimliği ve özel cüzdan bakiyesi yayımlanmaz.

Aktarım yerel meclisin bütçesine gelir. Çalışma kapasitesini artırmak için hâlâ yerel mecliste ayrı öneri, kabul oyu ve yeterli bütçe gerekir. Örnek: üretim/teslimat geliri → 80 birim devlet katkısı → seçilen temsilci aynı devletteki meclise 80 birim aktarır → yerel alan büyütme kararı → kapasite 2'den 3'e çıkar ve gerçek yükleniciye ödeme yapılır. [Yerel meclis kuralları](CIVIC.md).

## Sunucu ve veritabanı

`packages/domain/politics` seçim, adaylık, oy, sonuç, görev ve bütçe komutlarını içerir. Oturum aktörü sunucudan gelir. Sıkı Zod şemaları, CSRF/Origin, hız sınırı ve içerikle eşleşen idempotency makbuzları kullanılır. DB'den doğrulanan güncel vatandaşlık ve görev kaydı merkezi `authorize` kontrolüne bağlanır.

Kilit sırası hesap → karakterler (kimlik sırası) → devletin transaction advisory kilidi → seçim → hedef yerel meclistir. Değişmez kurum tablolarına UPDATE yetkisi açılmaz. İşçi seçmen karakterlerini `SKIP LOCKED` ile alır; meşgul seçim sonraki taramaya kalır. Tek açık seçim ve tek kapanmamış görev kısmi unique indeksle korunur.

Seçmen/aday ilişkileri, faz süreleri, seçimden görev doğması, dengeli iki kayıtlı para hareketi, güncel görev ve egemenlik DB tetikleyicileriyle de doğrulanır. Kamu cüzdanına sıradan transferle girip çıkılamaz. Her devlet aktarımında aynı transaction'ın devlet makbuzu zorunludur; bu makbuz yerel kamu hesabının doğrulayıcısı tarafından da denetlenir. Yerel hareket listesi ve mutabakat gelen devlet fonunu kapsar. Geçmiş kayıtlar silinmez; görev bitişi ve seçim geçişi dışında değişiklik kabul edilmez.

İşçi checkpoint'ten bağımsız, varsayılan 25/en fazla 100 seçimlik batch tarar. Hata tüm seçim/oy/görev/olayı geri alır; 10/20/30/40 saniye gecikmeyle yeniden denenir, beşinci başarısız denemede `failed` kapanır. Oy verme süresinin tamamı sunucu kesintisinde geçmişse geçmişe oy uydurulmaz: seçim sonuçsuz kapanır. Node işçisi dakikada bir çalıştığı için faz geçişleri kısa gecikebilir. Hazırlanmış 15 dakikalık Neon cron'u bu kısa seçim süreleri için uygun değildir; buluta geçmeden süre/işçi aralığı birlikte ayarlanmalıdır. Canlı dağıtım yapılmadı.

## Kurulum ve sınırlar

`db:migrate`, `db:roles`, `db:seed` sırasıyla çalıştırılır. M9, 0022 ve 0023 migration'larını ekler; eski migration'lar değiştirilmez. Seed yalnız eksik kurum/cüzdan ekler, mevcut para ve seçim geçmişini sıfırlamaz. `m9_politics.down.sql` yalnız siyasi/finansal geçmişi olmayan şemaya izin verir; geçmiş varsa ileri onarım veya doğrulanmış yedek gerekir.

Mevcut vatandaşlık başlangıcı dört köklü devlette açıktır. Bağımsız şehirler ve vatansız karakterler otomatik vatandaşlık kazanmaz; vatandaşlığa kabul henüz uygulanmadığı için bu devletlerde seçim başlatılamaz. Kurum ekranı gözlem için açıktır. Vatansız oyuncuların yerel meclis, ekonomi, seyahat ve kuruluş hakları sürer. Sürekli kamu geliri, siyasi kampanyalar, tam ekonomi dengesi, savaş, diplomasi ve hukuk motoru sonraki kapsamlardır.
