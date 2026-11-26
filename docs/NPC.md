# M4 — sınırlı NPC ekonomik kararları

50 mevcut NPC korunur. Oyuncularla aynı üretim, stok rezervasyonu, satış ve satın alma eylemleri kullanılır. NPC'lere ayrı ürün basma, ücretsiz alışveriş, sonsuz kaynak veya başka aktörün özel verisini görme yolu verilmez. Araştırma, savaş ve siyaset kararları bu modülde taklit edilmez.

## Davranış ve başlangıç varsayımları

`npc-economy-v1` rol tabanlı, deterministik bir başlangıç politikasıdır:

- **Çiftçi / Zanaatkâr:** uygun yerel hammaddenin toplanması; mevcut girdilerle işlenmiş ürün üretimi; eksik girdinin bütçeyle alınması ve uygun stokun satışa konması.
- **Tüccar:** mevcut malını satışa koyma, bütçesi ve kendi fiyat beklentisi uygunsa yerel bir emri bütünüyle satın alma; başlangıç stoku yoksa yerel hammadde toplama.
- **Diğer roller:** bu aşamada ekonomik eylem seçmez. Devlet temsilcisi, araştırmacı veya komutanın başka bir sistemde karar aldığı iddia edilmez.

Başlangıç seed'inde 12 üretici, 6 tüccar ve 32 ekonomik gözlemci vardır. Bu rol eşlemesi ve aşağıdaki sayılar **M4 prototip politikasıdır**, kesinleşmiş oyun dengesi değildir. Saklanan genel hedefler, araştırma veya siyasi davranışın çalıştığı anlamına gelmez.

Her ekonomik NPC bir kararda en fazla bir eylem uygular. Normal karar aralığı 5–8 gerçek dakika; gözlemci rollerde 30 dakika, teknik hatada 15 dakikadır. Toplama bir partiyle yapılır; olağan üretim süresi, iş gücü, alan kapasitesi, beceri ve teknoloji koşulları aynen geçerlidir. Kaynak yetersizse, alan doluysa veya gerekli beceri yoksa eylem yapılmaz.

AI'nin hammadde stok hedefi, sahip olunan ve beklenen çıktının toplamında 8; işlenmiş üründe 4 birimdir. Aynı anda en fazla iki açık satış emri hedeflenir; aynı üründen ikinci bir açık emir oluşturulmaz. Bir emirde en fazla üç birim satılır/alınır. Zanaatkâr, girdilerinin iki birimini elinde tutmayı tercih eder. Bunlar AI'nin kendi karar sınırlarıdır; oyuncunun NPC'ye mal göndermesini reddeden fiziksel depo kuralları değildir.

Satın alma bütçesi `min(20, mevcut bakiye / 4)` tam birimdir. Açık emrin tamamı bu bütçeye ve stok hedefine sığmalıdır. NPC kendinden satın alamaz. Son dört kararındaki aynı ürüne ait alımlar kısa dönem tekrar alımını azaltır. Karar servisi para yaratmaz.

Fiyatlar NPC'nin kendi emirleridir. Kendi deterministik fiyat beklentisi ve yerel pazardaki mevcut teklifler kullanılır; bütün oyunculara dayatılan sabit sistem fiyatı veya garantili alıcı yoktur. Açılmış NPC emirleri bu sürümde otomatik iptal/yeniden fiyatlama yapmaz. Mal satılmıyorsa stok hedefi dolduğunda toplama durur; havuz durmaksızın tüketilmez.

**Para başlangıcı:** NPC ve yeni oyuncu kişisel bakiyeleri sıfırdır. NPC mal toplayıp satabilir; ancak gelir veya gerçek transfer almadan satın alamaz. M5'in açık, ayrı ve sonlu tedarik bütçesi [WORK.md](WORK.md) içindedir; NPC kişisel kasasına gizli para eklemez. `dev:grant` açık yerel test aracı olarak kalır. M4 entegrasyon testlerindeki bütçeli alış senaryosu silinebilir test DB'sinde açık owner tahsisi kullanır; M5 ilk kazanç testi bu tahsisi kullanmadan üretim/teslimat/alışverişi doğrular.

## Bilgi ve deterministik karar

`observeNpc` yalnız şu gözlemi oluşturur: kendi bakiye ve stokları, kendi açık emirleri, kendi becerileri/çalışması, yerel üretim uygunluğu ve kaynak bulunabilirliği, yerel en eski 100 açık pazar emri, kendi son dört kararının daraltılmış belleği. Başka karakterlerin cüzdanı, envanteri, hedefleri, kişiliği veya özel olayları okunmaz.

Saf `decideNpc(observation, seed)` rol, uygulanabilir eylemler, öncelik puanları ve küçük deterministik tercih farkıyla karar verir. Aynı gözlem ve aynı tohum aynı kararı üretir. SHA-256 tohumu dünya tohumu, algoritma sürümü, 15 dakikalık tick, NPC kimliği ve karar sıra numarasından türetilir. Sıralama kararlıdır; `Math.random()` veya ücretli LLM/API kullanılmaz.

`npc_decisions` sıra, tick, algoritma, tohum, gözlem özeti, eylem girdisi, sonuç, gerekçe ve zamanı değişmez olarak saklar. Özel `npc.decision` olayı aynı bilgiyi outbox ile atomik yazar. Gözlemin tam geçmiş kopyası saklanmadığı için özet tek başına geçmiş dünyanın tamamını yeniden kurmaz; tam tarihî replay garantisi verilmez. Karar belleği son dört kaydı kullanır; kalıcı audit/tarih silinmez, dolayısıyla uzun vadeli depolama büyür.

## Transaction, yetki ve işçi

İnsan oturumları mevcut `economicCommand` sahiplik/idempotency doğrulamasını kullanır. İnsan ve NPC aynı `startProductionAction`, `createSellOrderAction`, `buySellOrderAction` fonksiyonlarına gider. Bu fonksiyonlar HTTP'den karakter kimliği almaz; NPC yürütücüsü güvenilir sunucu modülüdür. Genel NPC yönetme veya NPC adına işlem yapma endpoint'i yoktur.

İşçi `npc_profiles` satırını `FOR UPDATE SKIP LOCKED` ile alır. Aynı NPC için iki karar eşzamanlı yürütülemez. Sonraki zaman ve sıra kalıcıdır. Eylemler kendi mevcut karakter/kaynak kilit sırasını korur; satın almada karakterler UUID sırasıyla kilitlenir. Eylem bir savepoint içinde, audit/schedule/public olay da aynı dış transaction içinde yazılır. SQL constraint veya olay yazımı commit'i bozarsa bütün ekonomik yazımlar geri alınır; ayrı transaction yalnız gecikmeli hata kararını kaydeder. Ham SQL hata metni yayımlanmaz.

DB trigger'ları karar sırasını, runtime schedule güncellemesinin aynı transaction'daki audit'e bağlı olmasını ve uygulanmış kararın gerçekten aynı transaction'da oluşmuş üretim işi/emir/alış işlemine referans vermesini doğrular. Geçmiş UPDATE/DELETE/TRUNCATE'e kapalıdır. Runtime rolü NPC hedefi/kişiliğini değiştiremez ve kararın `created_in_xid` değerini atayamaz.

Salt okunur mutabakat, mevcut `reservationMismatches` bütünlük sayacı altında NPC sayaç/audit sırasını ve uygulanmış kararın kalıcı ekonomik referansını da kontrol eder. Kayıtları düzeltmez veya geçmişi silmez.

`runWorldCycle` önce zamanı gelen üretimleri (varsayılan 25), sonra NPC'leri (varsayılan 10) işler. Her NPC ayrı transaction'dır. Node başlangıçta ve her dakika, kapalı hazırlanmış Neon trigger'ı etkinleştirilirse her 15 dakikada çağırır. Aynı dünya checkpoint'i tekrar bulunması due işlerin taranmasını durdurmaz. Kesintide her kaçırılmış tur tekrar oynanmaz; NPC bir karar alıp yeni zamanını güncel sunucu saatinden planlar. Kuyruk `(next_decision_at,character_id)` sırasındadır ve `hasMore` döndürür.

```powershell
npm run simulation:run
```

Komut gerçek sunucu saatiyle tek sınırlı döngü çalıştırır. Saat, NPC kimliği, fiyat veya karar enjekte eden CLI/HTTP parametresi yoktur. Mevcut geliştirme sunucusu işçiyi zaten çalıştırır.

## Görülebilen gerçek sonuçlar

Başarılı üretim başlangıcı, NPC üretiminin gerçekten tamamlanması, satış emri ve satın alma için sade herkese açık faaliyet olayları vardır. Miktar, bakiye, hedef, tohum ve karar audit'i genel DTO'ya eklenmez. Pazarın izinli yerel ekranında NPC emirleri mevcut NPC rozetleriyle görünür.

Haritada seçilen bölgenin **Yerel hareketlilik** paneli mevcut `/events?provinceId=...` API'sinden son altı genel kaydı okur; görünürken 15 saniyede yeniler ve elle yenilenebilir. Geç gelen önceki bölge yanıtı yeni bölgeyi dolduramaz. Boş/hatalı yanıtta örnek faaliyet üretilmez. Dünya kroniği NPC faaliyetlerini etiketler.

## Yükseltme ve geri alma

`0009_m4_npc_decisions.sql` şemayı, `0010_npc_decision_invariants.sql` indeks ve korumaları ekler. Mevcut kurulumda `db:migrate`, ardından `db:roles` gerekir. Seed yeni NPC/para/stok basmaz veya mevcut karar zamanlarını sıfırlamaz. Bu çalışma alanında migration/roller uygulanmış ve gerçek yerel döngü etkinleştirilmiştir.

`db/rollback/m4_npc.down.sql` yalnız hiçbir karar geçmişi yoksa fiziksel M3'e döner. Geçmiş varsa başlangıçta hata verir. NPC eylemlerinin stok/para/tarih sonuçları silinmez; böyle bir dünyada ileri yönlü onarım veya doğrulanmış yedek kullanılır. Uygun M3 kodu, kapalı NPC işçisi ve migration journal düzenlemesi gerekir. Ana dünya rollback edilmemiştir.

Bu aşama nüfus tüketimi, maaş, araştırma, diplomasi, savaş, uzak pazar bilgisi veya deniz taşımacılığı içermez. Gerçek yük/p95 ve ücretsiz bulut kota tüketimi ölçülmemiştir. Canlı Neon dağıtımı, ücretli kaynak veya GitHub push yapılmadı.
