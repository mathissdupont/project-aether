# Şirket deposu, üretim/pazar ve kamu inşaatı

30 Kasım 2026 — M11. Şirketin stokları, üretimi ve ticareti gerçek ortak varlıktır. Kamu inşaatı ise kabul edilmiş meclis kararını malzeme, çalışan, süre, emanet bütçe ve şirkete ödeme zincirine bağlar. Yeni para veya kaynak basılmaz.

## Şirket işletme

**Kuruluşlar → şirket kaydı → Şirket üretimi ve pazarını aç**. Şirket merkezi kurucunun açılış konumudur. Sekiz ürün için ayrı, sıfır başlayan depo kullanılır. Üyeler kendi gerçek mallarını merkeze yatırabilir; sahip/yönetici şirketten kişisel stoğa alabilir, üretim/satış/alış yapabilir ve şirket işlerini iptal edebilir. Sıradan üye depo ve geçmişi görür, şirket adına varlık harcayamaz. Bütün mal işlemleri merkezde ve seyahat dışında yapılır. Lonca/dernek için üretim açılmadı.

Şirket üretimi kişisel üretimle aynı yedi sürümlü tarifi, sonlu kaynak havuzunu, beceri/teknoloji kontrolünü, ortak çalışma alanını ve stok günlüğünü kullanır. İşi başlatan gerçek karakter iş gücüdür; kişisel ve şirket üretiminde toplam bir aktif işi olabilir. Girdiler şirketten ayrılır, çıktılar şirkete gider. Şirket açmak yeni işçi veya ücretsiz üretim alanı yaratmaz. İş başladıktan sonra rol/üyelik değişimi mal sahipliğini değiştirmez. Yönetici işi şirket ekranından iptal edebilir. Çalışan emekli olursa devam eden üretim iptal edilir; ayrılanlar şirkete döner. Eski çalışanın kişisel ekranından şirket işini iptal etmesine izin verilmez.

Şirket malı pazara konulunca gerçek stok ayrılır. Bir kişi veya başka bir şirket emrin tamamını alabilir. Ödeme gerçek alıcı cüzdanından/şirket kasasından, teslimat karşılık gelen stoğa yapılır. Satıcı şirketin bütün brüt geliri önce şirket kasasına geçer, mevcut yerel satış vergisi buradan kamuya aktarılır. Örnek: 40 birim brüt ve %5 vergi → 38 şirket, 2 kamu. Şirket alıcıya gizli ilave vergi eklenmez. Şirket kendi emrini satın alamaz; aynı başlatıcı karakterden kendi alışverişi de mevcut self-trade kuralıyla reddedilir.

Satış emri açan kişinin seyahati, üyelikten ayrılması veya emekliliği şirketin emrini silmez. Şirketin güncel sahibi/yöneticisi bunu yönetir. Şirket adına satıcı adı genel pazarda görünür; özel depo, kasa ve üye listeleri yalnız yetkili üyeye açıktır. Şirket adına NPC otomatik işletme politikası eklenmedi.

Kapatmak için kasa, mallar, ayrılmış/gelen stoklar, açık satış, üretim ve inşaat sözleşmesi çözülmelidir. Kapatma veya yeni karakter, varlıkları gizlice başka yere taşımaz. Hisseler, maaş sözleşmeleri, çok merkezli depolar ve şirket adına doğrudan yük taşıma bu aşamada yoktur. Bölgeler arası mal, mevcut kişisel taşımacılıkla taşınıp merkeze yatırılabilir.

## Malzemeli kamu inşaatı

**Yerel siyaset → Öneri sun → Kapalı atölye inşa et**. Mevcut basit açık alan büyütmesine ek, tek kapalı atölye yapılabilir. Kapasiteye iki yer ekler: başlangıç 2 ise 4, önceden büyütülmüş 3/4 ise 5/6. Bunlar prototip denge değerleridir. Mevcut ikamet, sabit seçmen listesi, NPC oyu ve üç dakikalık meclis çoğunluğu kuralları aynıdır.

Kabul, inşaatı anında bitirmez veya şirkete para vermez: `awaiting` proje açar. **Kamu inşaatlarını aç** panelinde aynı yerleşimde merkezi bulunan bir şirketin sahibi/yöneticisi işi üstlenebilir. Şirket deposunda **10 odun + 8 taş**, kamu bütçesinde **160 birim** gerekir. Meclis kararından önce şirket seçilmez; ilk geçerli üstlenme tek sözleşmeyi atomik alır. İhale/fiyat pazarlığı eklenmedi.

Üstlenildiğinde iki malzeme ayrılır, 160 birim kamu hesabından ayrı proje emanet hesabına geçer. Şirket henüz para kazanmaz. İşi üstlenen karakter, 720 oyun saniyesi / 4× hızda üç gerçek dakika çalışır. Bu sürede seyahat veya başka üretim başlatamaz. Süre sonunda sunucu malzemeleri tüketir, emanet parayı şirket kasasına öder ve kamusal kapasiteyi iki artırır. Bütün kapanış aynı transaction'dır; bir iş iki kez tamamlanamaz.

Şirket yöneticisi iptal ederse, çalışan emekli olursa veya beş deneme sonrası iş başarısızsa malzeme rezervasyonları serbest kalır; emanet para meclise döner. Yapı ve kapasite eklenmez. Şirket sonraki kabul edilmiş projeyi üstlenebilir. Bütçesiz/malzemesiz başlatma, yabancı merkez, yetkisiz üye veya meşgul çalışan reddedilir. Bekleyen/çalışan kapalı atölye varken aynı alanın basit kapasite büyütmesi engellenir. Vergi oylamaları devam edebilir.

## Kayıt ve güvenlik

`inventories` tek mal günlüğünde kişi veya kuruluş malikine sahiptir; tam bir malik zorunludur. `production_jobs.organization_id` ve satıştaki satıcı/alıcı kuruluş FK'leri gerçek yararlanıcıyı, `character_id` ise komutu veren/çalışan kişiyi belirtir. Kişisel ve şirket stoğu aynı kayda karıştırılmaz. Para ve stok doğrudan runtime UPDATE ile değiştirilemez.

DB; şirket yetkisi, merkez konumu, rezervasyon, tam çift taraflı mal/para teslimatı, şirket satış vergisi, üretim malik eşleşmesi, kapatma ve değişmez geçmişi de denetler. Şirket kasası sıradan transferle boşaltılamaz. İnşaatta aynı commit'e bağlı `fund/pay/refund` makbuzu, tam malzeme rezervasyonu, süreli iş, kabul edilmiş meclis kararı ve kapasite güncellemesi zorunludur. Emanet hesabından kişisel ödeme yapılamaz.

Kilit sırası hesap → UUID sıralı ilgili karakterler → UUID sıralı kuruluşlar → yerel meclis/alan → emir/iştir. Süreli işler checkpoint'ten bağımsız sınırlı batch'lerle taranır; meşgul karakter `SKIP LOCKED` ile sonraki taramaya kalır. İşlem hatası bütünüyle geri alınır. İnşaatta 1/2/3/4 dakika gecikmeyle beşinci denemede başarısız kapanış/iade uygulanır. Üretimin mevcut yeniden deneme kuralı korunur. İstemci saati mal veya para dağıtmaz.

Şirket stok günlüğü özeldir. Kamu paneli şirket/çalışan adını, sözleşmeyi, aşamayı ve sonucu; kamu para hareketleri emanet ayırma/iadesini gösterir. Muhasebe mutabakatı şirket stoklarını, proje emanet bakiyesini ve kamu bütçesiyle bağlantısını kapsar.

0026–0030 migration'ları eklenmiştir; uygulanmış eski SQL değiştirilmedi. Seed mevcut şirketler için yalnız eksik sıfır depo satırlarını ekler. `m11_enterprise.down.sql`, şirket mal/üretim/pazar veya inşaat geçmişi varsa durur. Boş şema dönüşü otomatik testte denenir; ana dünyada rollback veya sıfırlama yapılmaz.
