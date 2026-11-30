# Project Aether mimari kararları

## M11 şirket maliki ve inşaat sözleşmesi

Kişisel ve şirket stokları aynı `inventories`/hareket/rezervasyon günlüğünde, tam bir malik koşuluyla ayrılır. Üretim işinde kuruluş gerçek mal sahibidir; karakter gerçek çalışan ve beceri kaynağı olarak kalır. Ortak tarif, sonlu kaynak ve çalışma kapasitesi yeniden kullanılır. `enterprise-context` şirket yetki/merkez/depo denetimini; `enterprise` depo, pazar ve üretim komutlarını paylaşır. Satışta satıcı/alıcı kuruluş FK'leri banka ve stok yararlanıcısını belirler; aynı ledger/vergileme atomik kullanılır.

`construction` kabul edilmiş yerel karardan proje açar. Şirket malzemesi mevcut stok rezervasyonlarıyla ayrılır. Kamu parası ayrı proje ledger hesabında emanet edilir; tamamlamada malzeme tüketimi, şirkete ödeme ve kamusal kapasite aynı commit'tedir. İptal/başarısızlıkta malzeme serbest ve kamu parası iade olur. Gerçek çalışan üretim/seyahat kilitlerini paylaşır; emeklilik sözleşmeyi kapatır. Kamu kapasitesi tamamlanmış, aynı transaction'daki proje olmadan değiştirilemez. [Kurallar](ENTERPRISE.md).

## M10 vatandaşlığa kabul ve kampanya etkisi

`citizenship` yerinde kalma denetimiyle başvuru/kabulü, `campaign` süreli toplantı ve kişi/kuruluş desteğini, `political-context` ortak devlet kilidi/vatandaşlık/siyasi olayı içerir. Başvuru kabulü ve vatandaşlık tek transaction'dadır. İlk vatandaşlığa izin veren başlangıç şablonu korunurken DB, diğer vatandaşlık yazmalarında aynı transaction'da kabul edilmiş başvuru ister. Tek vatandaşlık ve tek bekleyen başvuru unique indekslerle korunur. Emeklilik bekleyen başvuru/toplantıyı kapatır.

Kuruluş desteği beyan anındaki aktif açılış seçmeni üyelerin değişmez snapshot'ıdır. Tercih hesabı bu listeleri kişiye göre birleştirir, adayı ve emekli kişileri çıkarır, destek etkisini üçte sınırlar. Yerel toplantı ve rol önceliğiyle oluşan puan, NPC'nin aynı oy doğrulayıcısından geçen oyuna `m10-campaign-v1` gerekçesi olarak yazılır. Oy verme açılmadan önce zamanı gelmiş toplantılar aynı seçim transaction'ında çözülür. Eski oy ve seçim sonuçları yeniden hesaplanmaz.

Kampanya eylem fonksiyonları oyuncu komutları ve NPC aktörleri için ortak doğrulamayı kullanır; NPC'nin otomatik toplantı/destek planlama politikası henüz eklenmedi. İşçiler checkpoint'ten bağımsız sınırlı tarama, atomik geri alma ve beş deneme kuralına uyar. [Sözleşme ve sınırlar](PARTICIPATION.md).

## M9 vatandaşlık, seçim ve kamu bütçesi

`packages/domain/politics` sekiz değişmez kurum kaydını, açılışta sabit vatandaş seçmen listesini, adaylık/oy fazlarını ve süreli görevleri uygular. Halk temsilciliği devlet yönetim biçiminden ayrı bir kamu bütçesi yetkisidir. `authorization` modülü emeklilik ve `state.manage` denetimini paylaşır; yetki bağlamını yalnız güncel DB vatandaşlığı ve seçimden doğmuş görev kurar. Karakter emekliliği görevleri aynı transaction'da kapatır.

Hesap → kimlik sırasıyla karakter → devlet advisory kilidi → seçim/hedef meclis sırası kullanılır. Kurum tabloları UPDATE yetkisi gerektirmez. Oy/elector/candidate foreign key'leri, tek açık seçim/tek görev indeksleri, ertelenmiş sonuç/görev doğrulaması ve append-only geçmiş DB'de de korunur. İşçi aynı dünya checkpoint'inden bağımsız seçim batch'i tarar, atomik hata/yeniden deneme uygular; kaçırılmış tüm oy penceresini sonuçsuz kapatır.

Devlet cüzdanı mevcut çift kayıtlı ledger'ı kullanır. Katkı kişisel cüzdandan, aktarım yalnız yetkili temsilciden güncel egemenlikteki yerel kamu hesabına yapılır. Aynı transaction'ın devlet makbuzu hem devlet hem yerel para tetikleyicilerini doğrular. Yeni para üretilmez; mutabakat ve kamu hesap dökümü gelen fonu içerir. [Kurallar ve sınırlar](POLITICS.md).

## M8 yerel karar ve kamu maliyesi

`packages/domain/civic` sabit seçmen listesiyle öneri/oy/sonucu, `civic-fiscal` ise ortak ledger üzerinden katkı, satış vergisi ve kamu işçiliğini uygular. Yerel çalışma meclisinin pazar vergisi ve ortak alan kapasitesindeki yetkisi bu sürümün açık MVP varsayımıdır; vatandaşlık veya devlet yönetim biçimi yerine geçmez. Sonuç üç gerçek dakika sonrası sunucuda işlenir.

Karakter → meclis → öneri/alan kilit sırası, tek açık öneri, hesap/oy tekilliği, kapalı geçmiş ve deferred denetimler aynı paranın/kararın ikinci kez uygulanmasını engeller. Sonuç işçisi meclis kilidinden sonra güncel politika sürümünü yeniden okur. Geçmiş oy ve satış snapshot'ları sonraki emeklilik/vergi değişikliklerinden bağımsızdır. Başarılı büyütme, kamu parasıyla gerçek yerel NPC hesabına işçilik ödemesini ve çalışma kapasitesini aynı commit'te değiştirir.

`services/api/world-activity` yalnız genel kaynak türleri, gerçek açık satış/üretim sayıları, kamu bütçesi ve sonlu alım talebi gibi harita verileri üretir; özel stok ve hesap bilgileri istemciye gönderilmez. Arayüz bu veriyi kaynak/yol/oylama işaretleri ve bölgenin ekonomi özeti için kullanır. Ayrıntılar: [CIVIC.md](CIVIC.md).

M1 dünya/kimlik kararları aşağıdadır. Para, stok, pazar ve veritabanı bütünlüğü [ECONOMY.md](ECONOMY.md), M3 süreli üretim ve işçi sözleşmesi [PRODUCTION.md](PRODUCTION.md) içinde tanımlıdır.

## Otorite ve modül sınırları

Web yalnızca herkese açık dünya verilerini ve oturum sahibinin karakterini alır. E-posta, parola özeti, oturum anahtarı, NPC hedefleri/kişiliği ve kaynak kapasitesi genel DTO'lara girmez. Gizli veriler CSS ile saklanmaz. Zod bilinmeyen komut alanlarını reddeder; istemci `playerId`, statü veya para değeri atayamaz.

Hono kimliği doğrular ve domain servisini çağırır. Domain, hesap satırını transaction içinde kilitler; koşulları denetler; karakter, beceri, vatandaşlık, yaşam döngüsü, olay, outbox ve işlem makbuzunu atomik yazar. Kısmi `UNIQUE(player_id) WHERE status='active'` indeksi API dışındaki ikinci yazımı da engeller. Makbuz `(player_id,key)` ve komut içerik özetiyle korunur. Aynı anahtar ve aynı içerik önceki sonucu döndürür; farklı içerik 409 verir.

`authorize` aktif aktörü, mülkiyeti ve bağlamsal yetkiyi denetler. Vatandaşlık tek başına devlet yönetme yetkisi değildir. M1'de devlet değiştirme rotası bulunmaz; yetki altyapısı ve olumsuz senaryolar test edilmiştir.

## Kalıcı dünya

Seed sürümü `aether-m1-v1`, dünya kimliği sabittir. Kimlikler SHA-256'dan deterministik türetilir. Seed tek transaction'da yalnızca eksik kayıtları ekler; mevcut karakterleri, dünya saatini veya değişmiş bölge ilişkilerini sıfırlamaz. Yeni seed sürümüne geçiş gelecekte ayrı veri migration'ı gerektirir.

36 kapalı Voronoi poligonu ortak bir kurgusal kıyıyla kırpılır. 85 tekil kara bağlantısı, ortak sınırdan türetilir; bölge sorgusunda iki yönde sunulur. Harita `packages/shared/src/world-map.json` dosyasında sürümlüdür. Koordinatlar atlasın SVG birimleridir, gerçek dünya enlem/boylamı değildir. Yeniden üretme: `npx tsx scripts/generate-map.ts`. Kimlikler değişmez. Topoloji, bağlantılılık ve devlet topraklarının bitişikliği test edilir.

Egemenlik, fiilî kontrol ve hak iddiası `state_territories.relation` ile ayrı tutulur. Geçerlilik başlangıcı/bitişi kaybolmaz; aynı anda tek egemen ve tek kontrolör olabilir. Yerel topluluklar nüfusludur. Yerleşim türleri şehir, kasaba ve köydür.

## Zaman ve olaylar

Kalıcı gerçek başlangıç `2026-11-23T00:00:00Z`; oyun takvimi 1 Ocak 1'den başlar. Bu başlangıç, isimler ve coğrafya gibi bir M1 varsayımıdır. Gün 24 saat, yıl 365 gündür; artık gün yoktur. Takvim `max(0, serverNow-realEpoch) × 4` ile hesaplanır. Sunucu/DB zamanı UTC'dir; istemci yalnızca görüntüyü yumuşatır ve 30 saniyede yeniden eşitler. Üretim zamanı kontrolü istemciden alınmaz.

15 dakikalık checkpoint, transaction düzeyinde PostgreSQL advisory lock ve `(world_id,tick_index)` anahtarı kullanır. Aynı tur tekrar yazılmaz. M1 geçmiş turları ekonomiye dönüştürmez; gelecek modüller kendi `due_at`, batch, checkpoint ve kesinti politikalarını eklemelidir. 24 saat testi 96 checkpoint'i ve tekrarlarını doğrular; savaş/ekonomi simülasyonu performans testi değildir.

Doğrulanmış olaylar ve yaşam döngüsü kayıtlarında UPDATE/DELETE/TRUNCATE, owner rolünde de trigger ile engellenir. Runtime rolü yalnızca INSERT yapabilir. Hata açıklaması yeni `correction_event_id` referanslı olaydır. Outbox aynı transaction'da yazılır; M1'de bildirim göndericisi/dispatcher tüketicisi yoktur.

## Kimlik ve güvenlik

Yerelde scrypt `N=32768,r=8,p=3` ve rastgele salt kullanılır. Rastgele 256 bit oturum anahtarının yalnızca SHA-256 özeti DB'dedir. Çerez HttpOnly/SameSite=Lax; mutasyonlar tam Origin, JSON ve oturuma bağlı CSRF anahtarı gerektirir. Çıkış DB oturumunu siler. Auth denemeleri global, adres ve normalize e-posta anahtarları üzerinden PostgreSQL'de atomik sınırlandırılır; IP nedeniyle otomatik hesap banı uygulanmaz. Bu adres Node bağlantısından gelir, istemcinin `X-Forwarded-For` başlığına güvenilmez. Body limiti 16 KiB'dir.

Üretimde yerel auth adaptörü kapalıdır. Neon JWT'leri sabit HTTPS JWKS, EdDSA imzası, issuer, subject ve expiration ile doğrulanır; anonim kimlikler reddedilir. Profil yalnızca doğrulanmış subject için açılır. Neon Auth'un e-posta doğrulama politikası konsolda ayrıca yapılandırılır. Yerel adaptörde e-posta gönderimi/doğrulaması veya parola sıfırlama servisi bulunmaz.

Runtime ve migration bağlantıları ayrıdır. Yerel runtime rolü seed tablolarını, geçmişi ve karakter malikini değiştiremez; yetkiler `db/runtime-grants.sql` içindedir. Neon üretiminde ayrı `AETHER_DATABASE_URL` zorunludur; varsayılan enjekte edilmiş owner bağlantısıyla sessizce çalışmaz. Yönetim sırları hiçbir `VITE_` değişkenine konmaz.

İç Node endpoint'i, ham gövde ve zaman damgası üzerinde HMAC-SHA256 imzası ister; 60 saniyelik pencereyi denetler ve sabit zamanlı karşılaştırma yapar. Tekrarlar aynı tick anahtarıyla etkisizdir. Neon tetikleyici başlığına yalnızca Neon giriş adaptörü güvenir; normal Node sunucusu bu başlıkla yetkilendirme yapmaz.

İstek/hata logları request ID, rota ve hata koduyla sınırlıdır; e-posta, parola, SQL parametresi veya bağlantı URL'si loglanmaz. Ücretsiz kota ve üretim kullanıcı kapasitesi ölçülmemiştir; performans garantisi verilmez.

## M3 üretim ve zamanlanmış işler

`packages/domain/production` üretim başlangıcı/iptali, rezervasyonlar ve tek iş sonuçlandırmasını içerir. `packages/simulation` checkpoint'ten bağımsız olarak zamanı gelen işleri sınırlı batch'lerle çağırır. Node adaptörü her dakika, hazırlanmış ancak kapalı Neon cron'u 15 dakikada bir aynı servisi kullanır. İstemci saati hiçbir komuta parametre değildir. Testlerin enjekte ettiği saat yalnız güvenilir domain fonksiyonlarının parametresidir.

Kilit sırası hesap → karakter → alan → iş/kaynak rezervasyonudur. İşçi meşgul karakteri `SKIP LOCKED` ile sonraki taramaya bırakır. Alan ve kaynak için PostgreSQL trigger'ları ayrıca fiziksel satırı kilitleyerek uygulama kontrolünü korur. Bir iş bir transaction'da kapanır; dünya çapında uzun bir üretim transaction'ı açılmaz. Aynı checkpoint'in var olması üretim taramasını durdurmaz.

Tarif sürümleri değişmezdir; iş üzerinde saklanan tanım, başlangıçta ayrılan tam malzemeleri ve süreyi sabitler. İş bitimindeki stok yazımı ve sonuç operasyonu aynı commit'tedir. İşlem hatası geri alınır, deneme/backoff ayrı transaction'da kaydedilir. Beş başarısız denemeden sonra rezervasyonlar çözülür. Kapanmış üretim ve stok geçmişi silinmez.

M3'ün başlangıç konum modeli M6'da ayrılmıştır: ikamet kalıcı, fiziksel konum seyahatle değişir. Aktif üretim kalkışı engeller; tarihî işler eski alan ve stoklarına bağlı kalır. Konum denetimi yeni/çalışan işlere uygulanır; tamamlanmış kaydın geçerliliği karakterin sonraki konumuna bağlanmaz.

## M4 NPC kararları

`packages/domain/npc-policy` saf ve deterministik seçimdir; `packages/domain/npc` sınırlandırılmış kendi/yerel gözlemi kurar ve güvenilir yürütücüdür. İnsan wrapper'larının auth/idempotency kontrolü korunur; NPC ile insan aynı transaction içi üretim/pazar eylemlerini çağırır. Web'e NPC adına komut verecek rota eklenmez.

NPC profil kilidi kararları tekilleştirir; ekonomik eylem savepoint'tedir. Sonuç/audit/sonraki zaman ve genel faaliyet olayı aynı dış transaction'da kalır. Dış commit hatasında bütün ekonomi geri alınır; ayrı bir hata kararı gecikmeli sonraki zamanı kaydeder. Database koruması, uygulanmış kararın aynı transaction'da üretilmiş gerçek işe/emre/alışverişe referansını denetler. Bellek yalnız kendi son dört kararını kullanır; bütün geçmiş ve diğer karakterlerin özel bilgisi planner'a verilmez. Ayrıntılar ve prototip sınırları [NPC.md](NPC.md) içindedir.

## M5 ilk para akışı

`packages/domain/work`, değişmez yerel alım koşullarını ve ayrı ledger bütçesini gerçek karakter stoku/ödemesiyle ilişkilendirir. Yeni karakter hâlâ sıfır başlar; para dünya başına bir kez owner seed'iyle açık bütçelere verilir. Runtime sistem hesabından ihraç yapamaz. Teslimat, mevcut `postMoney` ve `transfer` stok günlüğünü kullanır; ayrı bir sahte stok veya tarayıcı ödülü yaratmaz.

Program advisory lock'ı, UUID sıralı karakter kilitlerinden sonra alınır. Sipariş ve bakiye tekrar kontrol edilir; ödeme/ürün/sayaç/olay/makbuz atomiktir. DB, aynı transaction'daki gerçek para ve ürün hareketleri olmadan teslimatı kabul etmez; ayrılmış bütçeden sıradan transfer yapmayı da reddeder. Finansman ve teslimat geçmişi yazıldıktan sonra fiziksel downgrade yerine ileri yönlü onarım gerekir. [WORK.md](WORK.md) tutarları ve sınırları açıklar.

## M7 kuruluş ve kasa yetkisi

`packages/domain/organizations` mevcut `economicCommand` ve ledger altyapısını kullanır. Sahte karakter yaratmak yerine `ledger_accounts.organization_id` ile kuruluş maliki tanımlanır. Kuruluş açılışı kasa, sahip üyeliği ve eylem kaydını aynı transaction'da oluşturur. Yeni üyelik dönemleri eskilerini silmez; kuruluş eylemleri ve para günlüğü salt eklemelidir.

Kilit sırası hesap → UUID sıralı ilgili karakterler → kuruluş → üyelik/davet/hesaptır. Sunucu rol, üyelik ve bakiyeyi kilitlerden sonra yeniden denetler. Finansal eylem ilgili kuruluş, para işlemi ve gerçek kişisel hesaba bağlıdır; DB iki tam dengeli hareket ve aynı transaction'da eylem kaydı ister. Sıradan transfer olarak kasadan para çıkarılamaz. Tek sahip, geçerli aktif karakter üyeliği, kapanış ve emeklilik DB'de de denetlenir.

Sahiplik devri iki rolü ve sahibi atomik değiştirir. Emeklilik önce sahip kuruluşların çözülmesini ister, sonra normal üyelikleri bitirir. Sonraki karaktere üyelik/hazine verilmez. Özel kasa/üyeler/eylemler yalnız yetkili API'den alınır. [ORGANIZATIONS.md](ORGANIZATIONS.md).

## M6 fiziksel konum ve taşıma

`packages/domain/travel` rota/kalkış/iptal/varışı, ortak stok rezervasyonu ve günlüğüyle uygular. Bir karakter kilidi üretim, ekonomi ve seyahat yarışlarını sıralar; komut, kilit sonrası güncel konumu alır. Varış işçisi karakter → yolculuk → rezervasyon/stok sırasını kullanır. Hareket yalnız o transaction'da sonuçlanmış bir varışa bağlı olarak DB'de kabul edilir. `home_settlement_id`, ilk ikamet bilgisini mevcut karakterlerden doldurur ve sabit tutar.

İşçi seyahat → üretim → NPC sırasıyla sınırlı işler. Terminal yolculuk/yük ve taşıma günlüğü değişmezdir; iptal veya son hata kaynak rezervasyonunu çözer. Varış iki depoyu dengeli değiştirir ve yeni konumu aynı commit'te yazar. Tedarik teslimatı yazılırken konum kilitlenir; geçmişteki teslimatların doğruluğu ise o zamanki gerçek stok/para hareketlerinden denetlenir. Route sürümleri korunur; yeni komutlar güncel tanımı, başlamış iş kendi eski tanımını kullanır. [TRAVEL.md](TRAVEL.md).
