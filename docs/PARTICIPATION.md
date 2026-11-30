# Vatandaşlığa kabul ve seçim kampanyaları

30 Kasım 2026 — M10. [M9 seçim kuralları](POLITICS.md) üzerine iki çalışan döngü ekler: vatansız karakterin vatandaşlık kazanması ve adayın gerçek destek/toplantıyla NPC tercihlerini etkilemesi. Yönetim biçimleri, mevcut vatandaşlıklar ve eski seçim sonuçları değiştirilmez.

## Vatandaşlık

Devlet siyaseti ekranından hedef devlet seçilir. Aktif, vatandaşlığı olmayan ve yolculukta bulunmayan karakter, o devletin güncel egemenliğindeki bir yerleşimde başvurabilir. Ücretsiz başvuru 720 oyun saniyesi sürer: 4× hızda üç gerçek dakika. Kişisel bilgiler veya gerçek kimlik belgesi istenmez.

Süre sonunda sunucu karakterin hâlâ aktif olduğunu, aynı yerleşimde bulunduğunu, başvurudan sonra hiçbir yolculuk başlatmadığını, yerleşimin hâlâ aynı devletin egemenliğinde olduğunu ve başka vatandaşlık kazanmadığını denetler. Başlatılıp iptal edilmiş yolculuk da sürekliliği bozar. Uygunsa başvuru ve vatandaşlık aynı transaction'da kaydedilir; aksi halde `ineligible` kapanır. Oyuncu başvuruyu iptal edebilir; emeklilik bekleyen başvuruyu kapatır. Başarısız başvuru sonrası koşullar sağlanınca yeniden başvurulabilir.

Bu, sekiz başlangıç devleti için ortak **açık kabul şablonudur**; keyfî temsilci onayı veya vatandaşlık satın alma yoktur. Şehir devletleri de ilk vatandaşını bu yoldan kazanabilir. Hukuk motoruyla devlete göre değişen kabul yasaları, vatandaşlıktan çıkma/değiştirme ve çifte vatandaşlık sonraki kapsamlardır. İlk ikamet, başlangıç yolu, para ve stok başvuruyla değişmez. Yeni vatandaş geçmişte açılmış seçimlere eklenmez. Yeni karakter eski vatandaşlığı miras almaz.

Başvuru listesi yalnız oturum sahibine açıktır. Başvuru ve sonuç dünya kroniğinde karakter adı ve devletle kaydedilir; hesap/e-posta kimlikleri yayımlanmaz.

## Kampanya

Kampanya yalnız adaylık döneminde yürütülür. Oylar açıldıktan sonra yeni destek veya toplantı başlatılamaz. Seçimin açılış listesindeki karakterler kişisel destek açıklayabilir. Kuruluş sahibi, aktif kuruluş adına bir aday destekleyebilir. Kuruluşun o anki aktif üyelerinden yalnız açılış seçmeni olan aktif karakterler destek snapshot'ına alınır. Sonradan katılan üyeler veya vatandaşlar geçmiş beyana eklenmez.

Bir karakter ve bir kuruluş, seçim başına bir kez değişmez destek açıklar. Destek **oy değildir**; kişi oy verirken başka aday seçebilir. Kuruluş sahibi üyeler adına kuruluş beyanı açıklar; bireysel oylarını belirleyemez. Şirket, lonca ve dernek mevcut ortak organizasyon motorunu kullanır; yeni bir parti/üye oylaması/tüzük motoru eklenmedi.

Aday, kendi devletinin bir yerleşiminde 120 oyun saniyesi, 4× hızda 30 gerçek saniyelik toplantı düzenleyebilir. Aynı seçim/aday/yerleşim için tek kayıt ve aynı aday için tek devam eden toplantı vardır. İptal edilen kayıt yeniden yazılmaz. Toplantı adaylık süresinde bitebilmeli; aday aktif kalmalı ve başlamasından sonra yolculuğa çıkmamalıdır. Adaylıktan çekilme, emeklilik veya yer değişimi etkisini geçersiz kılar. Ücret veya ücretsiz para üretimi eklenmedi; toplantının maliyeti sınırlı süre ve fiziksel konumdur.

NPC, geçerli adayları şu puanlarla değerlendirir:

| Etki | Puan |
| --- | --- |
| Aday programıyla NPC'nin rol önceliği aynı | 4 |
| NPC'nin ilk ikametinde adayın tamamlanmış toplantısı var | 3 |
| Farklı aktif destekçi sayısı | Kişi başına 1, en fazla 3 |

Aday kendine destek puanı kazandıramaz. Kişisel ve bütün kuruluş snapshot'ları kişi kimliğine göre birleşir: aynı kişi birden çok kuruluşta bulunsa da aynı adayın toplamında bir kez sayılır. Emekli destekçiler güncel puana girmez. Üyelik veya sahiplik devri eski beyanı yeniden yazmaz. Böylece boş kuruluşlar kurmak veya aynı üyeleri farklı kuruluşlardan saydırmak yeni puan oluşturmaz. Farklı adaylara verilen çakışan beyanlar tek oy hakkını artırmaz.

En yüksek puan tercih edilir; eşitlik M9'un seçim/seçmen/aday kimliklerine bağlı SHA-256 sırasıyla çözülür. İnsanların doğrudan oyları otomatik tercih motorundan geçmez. NPC için ek oy, gizli para veya ayrı oy doğrulayıcısı yoktur. Kullanılan NPC oyunda `m10-campaign-v1` ve öncelik/yerel toplantı/destek/toplam puanları değişmez gerekçe olarak saklanır; ekranda anlaşılır açıklama gösterilir. Eski M9 oylarına sonradan gerekçe yazılmaz.

Nüfus kohortu, miting katılımcısı üretme, propaganda bütçesi, ücretli destek veya genel ilişki motoru eklenmedi. Mevcut NPC ekonomik işçisi kampanya başlatmayı otomatik seçmiyor; NPC adayları aynı doğrulanmış kampanya komutlarına uygun veri aktörleridir, oyları yeni puanlamayı kullanır.

## İşçi, güvenlik ve operasyon

`citizenship` başvuru/kabulü, `campaign` toplantı/destek/puan etkisini, `political-context` ortak vatandaşlık, devlet kilidi ve siyasi olay yazımını uygular. HTTP aktörü oturumdan alır; sıkı Zod, CSRF/Origin, hız sınırı ve içerikle eşleşen işlem anahtarı kullanılır. İstemci süre, destekçi listesi, puan, aktör veya sonuç belirleyemez.

Kilit sırası hesap → karakter(ler) → devlet advisory kilidi → seçim → toplantı/kuruluştur. Worker meşgul karakteri `SKIP LOCKED` ile sonraki taramaya bırakır. Bir başvurunun kabulü, vatandaşlık kaydı, olay ve outbox tek commit'tir. Toplantı, sonuç/olayla atomik kapanır. Hatalar geri alınır; 10/20/30/40 saniye gecikmeyle en fazla beş deneme yapılır. Beşinci hata `failed` kapanır; yeni hak veya kampanya etkisi üretmez.

Dünya turu başvuruları, toplantıları, seçimleri ve diğer işleri ayrı sınırlı batch'lerle tarar. Varsayılan limit 25, üst sınır 100'dür. Aynı checkpoint taramayı durdurmaz. Seçim oy vermeye geçerken zamanı gelmiş toplantıları aynı transaction'da tamamlar; ayrı batch'in küçük olması kampanya etkisini atlamaz. Toplantı önce planlanan süresini doldurmuş olmalı ve seçim hâlâ adaylıkta olmalıdır; oylar kaydedildikten sonra geç gelen toplantı bunları değiştirmez. Node'un dakikalık taraması nedeniyle sayaç bittikten sonra kısa bekleme olabilir.

DB; tek vatandaşlık, tek bekleyen başvuru, meşru ilk vatandaşlık veya aynı transaction'daki kabul kaydı, süre/konum şartları, geçerli aday/seçmen/kuruluş sahibi, tam üye snapshot'ı ve salt eklemeli geçmişi de denetler. 0024–0025 migration'ları eklenmiştir. Seed yeni vatandaş, para, NPC veya kampanya verisi üretmez. `m10_participation.down.sql`, yeni geçmiş veya yeni gerekçeli oy varsa durur; ana dünyada rollback çalıştırılmaz.
