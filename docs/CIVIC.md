# M8 — yerel çalışma meclisi ve gerçek kamu bütçesi

**M11 güncellemesi:** Basit açık alan büyütmesinin yanında `workshop-building` kararıyla malzemeli kapalı atölye yapılabilir. Meclis kabulü proje açar; şirket sözleşmesi, emanet bütçe, gerçek malzeme ve süre sonrası kapasite artar. [Güncel inşaat kuralları](ENTERPRISE.md). M9–M10 vatandaşlık ve seçimleri ayrıca çalışır; aşağıdaki metin M8 çekirdeğinin kaydıdır.

Bu sürüm, oyuncunun ekonomik bir konuda öneri sunması, sakinlerin açık oy vermesi ve kabul edilen kararın gerçek pazara/altyapıya uygulanması döngüsünü açar. **36 yerleşimin her birinde bir çalışma meclisi** vardır. Merkezî devlet anayasası, egemenlik, krallık/veraset veya vatandaşlık değiştirilmez. Yerel meclislerin bu iki ekonomik konudaki yetkisi, test edilmek üzere eklenen açık bir MVP varsayımıdır; devletlerin bütün siyasi sistemi tamamlanmış değildir.

## Kararlar ve haklar

| Konu | Uygulanan etki |
| --- | --- |
| Pazar vergisi | %0–10 arası, tam yüzde adımlarıyla yerel satış payı. Gelecekte tamamlanan gerçek satışın bedelinden kesilir ve yerel kamu hesabına gider. |
| Ortak çalışma alanını büyütme | Kapasite 2 → 3 → 4 olur. İlk artış 80, ikinci artış 160 birim gerçek işçilik ödemesi ister; yeni yer aynı anda bir ek üretim işi sağlar. |

Öneri hakkı ilk ikamete (`home_settlement_id`) bağlıdır; yalnız oraya tıklamak, ziyaret etmek veya oraya seyahat etmek oy hakkı vermez. Vatandaşlık ayrı kalır. Aktif oyuncu karakteri, seyahat dışında, kendi ikamet meclisinde öneri sunabilir. Aynı mecliste tek açık öneri bulunur. Vergi oranını mevcut oranla aynı belirlemek veya kapasite sınırını aşmak reddedilir. Bu sürümde ikamet devri bulunmadığından siyasi haklar da seyahatle taşınmaz.

Oylama açılırken o anda aktif olan ikamet sakinleri sabit seçmen listesine yazılır. Hesap/öneri tekilliği ve karakter/öneri tekilliği ikinci oyu engeller. Açılıştan sonra katılan veya eski karakter emekli edilerek açılan yeni karakter aynı oylamaya oy veremez. Emekli karakterin önceden verdiği oy tarih olarak korunur; emeklilikten sonra yeni oy kullanamaz.

**720 oyun saniyesi / 4× hız = 3 gerçek dakika** oylama süresi vardır. Açık oy `kabul`, `ret` veya `çekimser` olabilir; sonradan değiştirilemez. Seçmenlerin en az yarısının, yukarı yuvarlanarak, oy vermesi gerekir. Kabul sayısı ret sayısından büyük olmalıdır. Eşitlikte veya yetersiz katılımda ret oluşur. Çekimser oy katılıma dahildir. Süre dolmadan sonuçlandırma, süre dolunca yeni oy reddedilir. Kullanıcı saati, seçmen sayısı, maliyet ve sonuç HTTP'den alınmaz.

NPC'ler açıkça NPC olarak gösterilir ve aynı `castVote` yordamıyla birer oy verir. Büyütmede araştırmacı ve komutan çekimser; diğer roller kabul oyu verir. Vergide tüccar en fazla %2, yerel yönetici/siyasetçi %8, diğer roller %5 oranına kadar kabul eder. Üzerinde ret verir. Bunlar sürümün basit, deterministik tercih modelidir; kampanya, siyasi nüfus kohortları veya gizli/akıllı müzakere tamamlanmış değildir. Otomatik NPC oyları öneri açılışında kaydedilir; insan oyuncu adına oy verilmez.

## Ekonomiyle bağlantı

Meclis hesabı **sıfır** bakiyeyle açılır. Dünyaya veya yeni hesaba ek para verilmez. Başlangıçtaki sonlu tedarik bütçeleri de yenilenmez. Kamu hesabına fiziksel olarak o yerleşimde bulunan oyuncu kendi parasından katkı yapabilir; bu aktarım bağıştır, geri çekme/sahiplenme düğmesi yoktur. Adı ve katkı tutarı kamuya açık gösterilir.

Vergi alıcıya ilave edilmez: alıcı ilan edilen toplam bedeli öder, satıcının payından `floor(toplam × oran / 10000)` kesilir. Örneğin 40 birim satış ve %5 vergi: alıcı −40, satıcı net +38, kamu hesabı +2. Tam sayı alt biriminden küçük vergi sıfıra yuvarlanır; işlem başına yuvarlama bu sürümün bilinen denge sınırıdır. Bu yüzden küçük siparişlere bölmek toplam vergiyi etkileyebilir. Ayrı minimum vergi veya sonradan borçlandırma yoktur.

Satışın tamamlandığı anda yürürlükte olan oran kullanılır; daha önce açılmış açık emir de alışveriş anındaki orana tabidir. Oran, brüt ve kesinti satış başına değişmez snapshot'a yazılır; sonraki politika eski satışı yeniden vergilendirmez. Mal, ödeme, vergi, olay ve komut makbuzu tek transaction'dır. Pazar ekranı bu kuralı ve mevcut oranı, alışveriş onayı da tahmini kamu/net paylarını gösterir. Satın alma anında sunucu yeniden denetler.

Büyütme kabul edilince bütçe yeniden kontrol edilir. Para yetmiyorsa karar `blocked` olur; kapasite artmaz, para yaratılmaz ve gizli borç oluşmaz. Bütçe sonra dolduğunda aynı karar kendiliğinden çalışmaz; yeni öneri gerekir. Yeterliyse işçilik bedeli mevcut yerel NPC tedarik temsilcisinin **gerçek kişisel hesabına** geçer; kamu hesabından düşer ve çalışma kapasitesi atomik artar. Haritada üretim doluluğu yeni kapasiteyi gösterir. Bu erken prototip kapasite genişletmesidir; bina inşa süresi, malzeme zinciri veya inşaat ihalesi simüle edilmez.

## Veri, işlem ve işçi

- `local_councils`: merkez, mevcut oran, sürüm ve yerel işçilik alıcısı.
- `civic_proposals`, `civic_electors`, `civic_votes`: sabit öneri/katılım listesi ve değişmez oylar.
- `civic_cash_movements`: katkı, vergi veya kamu işi; ortak dengeli ledger'a bağlı makbuz.
- `civic_market_levies`: her tamamlanan yeni pazar satışı için o anki vergi snapshot'ı; %0 satış da kayıtlıdır.
- `ledger_accounts.kind='civic'`: ayrı, negatif olamayan yerel bütçe. Normal transfer gibi gösterilen kamu parası çekimi reddedilir.

Kilit sırası ilgili karakterler → meclis → öneri/üretim alanıdır. Ekonomik komutlar önce kendi hesap ve sıralı karakter kilitlerini alır. Oy/karar işçisi bu sırayı bozmaz; işçi yerel yükleniciyi `SKIP LOCKED` ile alır, meclis kilidinden sonra güncel sürümü yeniden okur. Tek aktif öneri indeksi, değişmez oylar, deferred sonuç/ödeme denetimi ve aynı transaction sürümü tekrar uygulamayı engeller.

İşçi meclis → seyahat → üretim → NPC sırasında sınırlı işler. Yerel Node taraması dakikada birdir; meclis arayüzü on saniyede bir yenilenir. Sayaç dolması sunucu sonucu yerine geçmez; bekleme açıkça görünür. Hata tüm sonucu geri alır. Sonraki denemeler 1–4 dakika gecikir; beşinci hatada `failed` olur ve politika/kapasite/para değişmeden kapanır. Aynı dünya checkpoint'i önceden yazılmış olsa bile bekleyen meclis işleri tekrar taranır.

Oylar ve teklif başlıkları yerel açık siyaset kaydıdır; kabul/ret/katkı genel kroniğe girer. Hesap UUID'si, e-posta, özel envanter ve kişisel bakiyeler kamu DTO'suna girmez. Vergi hareketinin kamu listesinde bireysel alıcı adı gösterilmez. Açık oy isimleri ve oyuncunun kendi oy uygunluğu farklı alanlardır; anonim DTO oy hakkı vermez.

## Haritada oynanış

Arazi, siyasi ve **ekonomi** katmanları; 73 güncel kara/tekne bağlantısı, kaynak sembolleri, yerleşim binaları, devlet adları, gerçek açık satış/üretim sayıları ve açık meclis oylaması işareti gösterilir. Yollar ve adlar kapatılabilir. İşaretler yanıp sönmez; gradyan eklenmedi.

Bölge altındaki ekonomi özeti seçili yerleşimin gerçek çalışma kapasitesini, pazarını, vergi/bütçesini ve kalan sonlu alım taleplerini gösterir. Kendi konumunda doğrudan çalışma ekranına; her bölgede meclis ekranına geçilir. Diğer yerleşimlerdeki gerçek taleplerden bölge seçilebilir. Sırf bölgeyi seçmek karakteri taşımaz veya uzaktan teslimat sağlamaz.

## Göç ve sınırlar

`0019` şema, `0020` bütünlük, `0021` yazma anındaki aktör/politika/alan korumalarıdır. Mevcut iki migration uygulanmıştı; sonraki düzeltme yeni dosyayla yapıldı. Yükseltme: `db:migrate`, `db:roles`, `db:seed`. Seed insert-only'dir; eski bütçe, oy, saat ve karakterleri sıfırlamaz. Mevcut çalışma alanına 22 migration uygulandı; sırlar ve kullanıcı verisi repoya girmez.

`m8_civic.down.sql` oy, öneri, vergi veya kamu para geçmişi varsa durur. Fiziksel dönüş yalnız geçmiş yokken mümkündür; ileri onarım tercih edilir. Vergili satış geçmişi eski günlükten silinmez. Devlet başkanı/temsilci seçimi, siyasi partiler, meclis üyeliği seçimleri, anayasa/yargı, savaş, vergi sonrası NPC refah tepkisi ve şirket üretimi ayrı geliştirme kapsamıdır. Bu modül tam oyunun veya bütün ekonomi dengesinin bitmiş olduğu anlamına gelmez.
