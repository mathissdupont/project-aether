# PROJECT AETHER

## Game Design Document (GDD) — v0.1

**Tarih:** 23 Kasım 2026  
**Durum:** Ön üretim tasarımı / Codex geliştirme istemi değildir  
**Tür:** Tarayıcı tabanlı, kalıcı dünyalı, siyasi-ekonomik-stratejik rol yapma MMO  
**Hedef platform:** Masaüstü öncelikli duyarlı web uygulaması  
**Belge amacı:** Kesin kararları, v0.1 MVP varsayımlarını, sonraki sürümleri ve açık riskleri aynı kayıtta toplamak.

> **Karar etiketleri:** **KESİN** = kullanıcı tarafından kabul edilen oyun ilkesi. **MVP ÖNERİSİ** = üretim öncesi test edilip değiştirilebilecek başlangıç sayısı/uygulama tercihi. **ERTELENDİ** = gelecekte desteklenecek, ilk oynanabilir sürümde zorunlu değil.

## 1. Vizyon ve oyun vaatleri

Project Aether, oyuncuların kurgusal bir dünyada devletler, şirketler, partiler, toplumsal hareketler ve kişisel kariyerler üzerinden kendi tarihlerini oluşturduğu çok oyunculu bir strateji oyunudur. Temel farkı, önceden yazılmış senaryolar yerine kurallarla çalışan bir dünyada insan oyuncular ile açıkça etiketlenmiş NPC'lerin aynı ekonomik, siyasi ve askerî sistemlere katılmasıdır.

**Beş tasarım ilkesi:**

1.  **Oyuncu iradesi:** Tek doğru kariyer, devlet tipi veya oynanış yolu yoktur.
2.  **Sistemsel sonuçlar:** Siyasi sözler ile sunucunun uygulayabileceği kurallar açık biçimde ayrılır.
3.  **Dünya sürekliliği:** Devletler ve karakterler değişebilir, ana dünya ve doğrulanmış tarih korunur.
4.  **Oyuncu–NPC eşitliği:** NPC'ler kuralları çiğneyen sınırsız para, bilgi veya asker avantajına sahip değildir.
5.  **Erişilebilir strateji:** Savaşlar ve ekonomik faaliyetler çevrimdışıyken de kural dahilinde ilerler; sürekli ekran başında olma zorunluluğu yoktur.

### 1.1. Oyunun dışarıda bıraktıkları

- Gerçek dünya haritası, gerçek ülke veya güncel ideolojilere zorunlu bağlılık yoktur.
- Sonsuz tıklamayla güç toplanan veya savaş sırasında refleks gerektiren bir oynanış hedeflenmez.
- Oyuncuların oyunun kaynak kodunu, gerçek kullanıcı verisini veya güvenlik sınırlarını değiştirebilmesi 'özgürlük' değildir.
- Oyuncu özgürlüğünü yalnızca serbest metin alanlarına indirgemeyiz; sonuç doğuran eylemler makine tarafından uygulanabilir tanımlara dayanır.

## 2. Kesinleşmiş dünya kararları

| **Alan** | **Kesin karar** |
|:---|:---|
| Harita | Tamamen kurgusal; hazır devletler + bağımsız yerleşimler + yeni devlet kurma olanağı |
| Ana dünya | Tek ve kalıcı ana dünya; planlı sezon sıfırlaması yok |
| Başlangıç çağı | Erken uygarlık: tarım, şehirleşme, temel metal işçiliği, ticaret, siyasi kurumlar |
| Dünya zamanı | 4×: 1 gerçek gün = 4 oyun günü; 365 günlük oyun yılı ≈ 91,25 gerçek gün |
| Teknoloji | Yerel araştırma/altyapı/iş gücüyle dallanarak gelişir; ilk sanayi teknolojileri için 18–36 gerçek aylık denge hedefi |
| NPC | Hedefli, kimliği açık NPC karakterleri + toplulaştırılmış nüfus |
| Savaş | Stratejik ve zamanlanmış; emir, ikmal, seyahat ve sunucu çözümlemesi |
| Devletlerin ömrü | Kurulabilir, dönüşebilir, birleşebilir, bölünebilir veya yıkılabilir |
| Hukuk | Devletin tasarlayabildiği kanun ve kurumlar; değiştirilemez platform güvenceleri |
| Karakter | Yaşlanma, emeklilik, olası ölüm ve miras; hesap-karakter ayrımı |
| Tarih | Doğrulanmış oyun olaylarının kalıcı dünya arşivi |
| Bütçe | İlk prototipte ücretsiz altyapı hedefi; üretim hizmeti garantisi değil |

## 3. MVP dünya kapsamı ve başlangıç durumu

**MVP ÖNERİSİ:** Harita 36 etkileşimli bölgeden oluşur: 20 bölge dört köklü devletin kontrolünde, dört bölge dört bağımsız şehir devletinde, 12 bölge yerel topluluklarda veya siyasi boşlukta. Bunun bir toprak sahipliği şablonu olduğu; gerçek coğrafya, devlet adları ve bölge bağlantılarının üretim aşamasında ayrıca belirleneceği kabul edilir. İlk büyük ekranda etkileşimli SVG harita ve GeoJSON kaynak dosyası bulunur. MVP'de tüm dünya coğrafyası görülebilir; askerî ve ekonomik ayrıntılar istihbarat düzeyine göre sınırlandırılır.

**Başlangıç aktörleri (MVP önerisi):** 50 önemli NPC; toplulaştırılmış nüfus grupları; dört köklü devlet; dört şehir devleti; başlangıçta oyuncuya açık en az üç tür yerleşim. İlk kaynak havuzu 6–8 malzemeyle sınırlı kalır (örnek: tahıl, odun, taş, demir cevheri, işlenmiş metal, yakıt, araç, hayvan). Bunlar kesin sayılar veya nihai denge parametreleri değildir.

### 3.1. Bölge veri modeli ve coğrafya

Her bölgenin kimliği, komşuları, arazi tipi, yerleşimleri, nüfus grupları, kaynak kapasiteleri, ulaşım bağlantıları, egemenlik sahibi, fiilî kontrolörü ve hak iddia edenleri bulunur. Egemenlik, işgal ve iddia ayrı alanlardır. 'Sahipsiz' bölge mutlaka 'boş' veya 'nüfussuz' anlamına gelmez. Taşımacılık maliyeti ve stratejik güzergâhlar coğrafyadan türetilir.

### 3.2. Devletlerin ortaya çıkışı

Devlet kurma, yalnızca tek bir butonla kaynak üretme yöntemi değildir. Yerleşim ve siyasi destek, kuruluş bildirgesi, geçici kurumlar ve fiilî egemenlik şartları bulunur. Halk desteği NPC nüfus gruplarından veya oyunculardan gelebilir. Diplomatik tanınma, fiilî egemenlikten ayrı kaydedilir. Ayrılık, birleşme ve barışçıl dönüşüm yolları desteklenecek; mekaniklerin tüm ayrıntısı sonraki sürümlerde genişleyebilir.

## 4. Temel oynanış döngüleri

**Bireysel döngü:** Karakter oluştur → yerleşime katıl → iş, üretim veya ticaret yap → gelir ve ilişkiler geliştir → organizasyona katıl → kariyer hedefini belirle → etkisini artır.

**Siyasi döngü:** Vatandaşlık/hak kazan → destek ve kampanya oluştur → seçim, atama veya anayasal süreçle yetki edin → bütçe/yasa/kurum kararı ver → halkın ve diğer aktörlerin tepkisini yönet.

**Ekonomik döngü:** Hammadde edin → üret → stokta tut veya pazara koy → gelir/maliyet/vergiyi işle → yeni tesis, çalışan veya araştırmaya yatırım yap.

**Askerî döngü:** Hedef ve yetki belirle → birlik seferber et → güzergâh/ikmal emri ver → zamanlı muharebeyi çöz → işgal, çekilme veya barış sürecine geç.

**Dünya döngüsü:** NPC eylemleri + toplulaştırılmış nüfus + oyuncu kararları → kalıcı durum değişikliği → olay arşivi → yeni ekonomik ve siyasi fırsatlar.

## 5. Karakter, hesap ve yaşam döngüsü

**KESİN:** Oyuncu hesabı kalıcıdır; aktif karakter ayrı varlıktır. Karakter yaşlanabilir, emekli olabilir ve ileride ölebilir. Oyuncunun geçmiş başarıları, kroniği ve hesap kimliği kalıcı kalır. Kişisel servet, şirket hisseleri ve mülkler otomatik hesap bakiyesine taşınmaz: devirler mülkiyet ve miras hükümleriyle gerçekleşir. Siyasi makamların devri anayasa ve veraset kurallarına tabidir.

**MVP ÖNERİSİ:** Bir hesabın aynı anda yalnızca bir aktif karakteri olur. Karakter isimlendirme, başlangıç yerleşimi ve varsayılan temel beceriler bulunur. Emeklilik/ölüm olaylarının veri modeli kurulur; karmaşık rastlantısal ölüm ve hanedan mekaniği ilk sürümde zorunlu değildir. Yeni karakter güç puanlarını otomatik miras almaz. Yeni hesap ödülleri tekrar tekrar toplanamaz.

**Başlangıç yolları:** Köklü devlet vatandaşı, bağımsız yerleşim sakini veya vatansız başlangıç. Üçü de eşit temel oyun kapasitesine sahip olur; altyapı ve siyasi koşullar farklılaşabilir. Oyuncular ilk 10–15 dakikada harita, pazar, ekonomik faaliyet ve organizasyon girişini deneyebilmelidir.

## 6. Vatandaşlık, siyasi haklar ve devlet yönetimi

Vatandaşlık ile ikamet farklıdır. Oy kullanma, adaylık, kamu makamı, çalışma izni ve diplomatik statü birbirinden ayrı yetkiler olabilir. Devletler vatandaşlığa kabul, ikamet ve bazı seçmen koşullarını hukuk motorunun izin verdiği sınırlar içinde belirler. Çifte vatandaşlık ve gelişmiş göçmenlik hukukunun geniş kapsamı ertelenmiştir.

Devletlerin modüler anayasası; kurumlar, makamlar, yetkiler, oy oranları ve prosedürlerden oluşur. Örneğin vergi oranı değiştirme yetkisi mecliste; savaş ilanı ise başkanda ve meclis onayına bağlı olabilir. Yetkisiz işlemler oyun motorunca reddedilir. Oyuncular ve uygun NPC'ler devlet kurumlarında görev alabilir.

Seçimlerde toplulaştırılmış nüfusun tercihleri ekonomi, güvenlik, ilişkiler ve kampanyalara göre hesaplanabilir. İnsan oyuncular yalnızca tek oyla etkisizleştirilmemeli; aktif kampanya ve organizasyon çalışması siyasi destek yaratmalıdır. NPC'ler insanmış gibi gösterilmez.

## 7. Ekonomi, üretim, pazar ve para

İlk sürüm tek ortak hesap birimi kullanır. Çoklu para birimi, merkez bankası ve döviz piyasası ertelenmiştir. Üretim zinciri stok, hammadde, iş gücü, tesis kapasitesi ve teknoloji önkoşullarına bağlıdır. Satın alma/satış emirleri yalnızca gerçek stok ve bakiye üzerinden sonuçlanır. Vergi, maaş ve transferler ayrı işleme kaydedilir. Şirketler kendi varlık ve üyelik yapısına sahip organizasyonlardır.

Fiyatlar önceden konmuş sabit değerlerle değil; mevcut alış/satış emirleri, arz/talep ve lojistikle oluşur. Talep boşluğunu sürekli sonsuz parayla kapatan NPC alıcıları tasarlanmaz. Dünyada para yaratımı ve para yok edimi açık tanımlı kaynak/gider mekaniklerine bağlıdır.

**Ekonomik özgürlük:** Stokçuluk, kartel arayışı ve siyasi lobi gibi oyun içi stratejiler mümkün olabilir; otomatik hile sayılmaz. Teknik açıkla para çoğaltma, çoklu hesapla pazar/oy manipülasyonu, sunucu dışından stok değiştirme kesin platform ihlalidir. Platform hukuku ile devlet ekonomik hukuku ayrılır.

## 8. NPC davranışı ve toplulaştırılmış nüfus

Üç katman: (1) önemli NPC'ler, (2) ekonomik aktörler/organizasyon yönetimi, (3) ayrı karakterlere dönüşmeyen nüfus kohortları. Önemli NPC'lerin hedefleri, kaynak kısıtları, kişilik özellikleri, ilişki kayıtları ve sınırlı olay hafızaları olur. Aksiyon skorlaması, önkoşul denetimi ve deterministik rastgelelik tohumu tercih edilir; ücretli LLM zorunlu değildir.

NPC rolleri örnekleri: lider, yerel yönetici, tüccar, işletme yöneticisi, araştırmacı, siyasetçi ve komutan. NPC'ler oyuncularla aynı doğrulanmış eylem API'sini çağırır. Bilgileri erişim yetkileriyle sınırlıdır; gizli düşman birliklerini kendiliğinden bilemez. Oyuncu sayısı arttıkça NPC etkisi, karakterleri silerek değil doğal siyasi ve ekonomik süreçlerle dengelenir.

Nüfus kohortları yaş, ekonomik faaliyet, refah, eğitim, siyasi eğilim ve kültürel bağlar gibi göstergelere sahip olur. Tüketim, memnuniyet, göç ve iş gücü dönemsel toplu hesaplanır. Doğum, ölüm ve uzun vadeli demografik değişimler denge testleriyle eklenir.

## 9. Savaş, askerî düzen ve diplomasi

**KESİN:** Stratejik ve zamanlanmış savaş vardır. Oyuncular birliklere hareket, savunma, taarruz, geri çekilme, ikmal ve takviye emirleri verebilir. Muharebeler birlik kalitesi, moral, ekipman, sayısal güç, coğrafya, komuta ve lojistikle çözülür. Tek başına asker sayısı kesin zafer yaratmaz.

**MVP ÖNERİSİ:** İlkel/erken uygarlığa uygun sınırlı birlik tipleri (milis, mızraklı, okçu). İşgal, egemenliği otomatik değiştirmez. Kuşatma ve zorunlu ön bildirim süreleri çevrimdışı oyuncunun anında tüm varlıklarını yitirmesini engeller. Diplomatik ilişkiler, saldırmazlık ve ticaret anlaşmaları ilk sürümde basit hükümlerle başlar; gizli protokoller ve ileri ittifak kurumları ertelenmiştir.

**Antlaşma ilkesi:** Makinece uygulanabilir hükümler (ör. düzenli ödeme, geçiş izni) ile serbest roleplay açıklamaları ayrıdır. Gizli bilgiler yalnızca yetkili taraflara gösterilir.

## 10. Esnek hukuk, organizasyonlar ve toplumsal hareketler

**KESİN hukuk modeli:** Devletler kanunları, mahkemeleri, yetkileri, cezaları ve prosedürleri desteklenen oyun kuralları içinde tasarlayabilir. Platform güvenliği, hesap bütünlüğü, temel oyun erişimi ve teknik işletim koşulları değiştirilemez. Geriye dönük keyfî cezalandırma ve oyuncunun oyun erişiminin süresiz engellenmesi platform sınırlarına takılır.

Üç katman: (A) değiştirilemez platform kuralları, (B) devletin uygulanabilir yasaları, (C) organizasyon tüzükleri ve roleplay beyanları. Yasa tanımı; yetkili aktör, kapsam, tetikleyici olay, koşul, sonuç, yürürlük zamanı ve itiraz sürecinden oluşur. Suç–yargılama–yaptırım süreci gerçek oyun olaylarına dayanır.

**Organizasyon motoru:** Ortak bir model üzerinden parti, şirket, lonca, gazete, dernek, araştırma kurumu veya askerî birlik oluşturulabilir. Üyeler, alt birimler, roller, oy yetkileri, hazine, varlıklar ve iç tüzük yönetilebilir. İstihbarat (oyun içi bilgi toplama, karşı istihbarat, soyut sabotaj) ve toplumsal hareketler (protesto, grev, bağımsızlık kampanyası, propaganda) genişletilmiş tasarıma dahil; ilk MVP'de sınırlıdır.

Oyun içi casusluk yalnızca kurgusal oyun nesnelerine yöneliktir; gerçek kişisel veri veya hesap ele geçirme mekaniği yoktur.

## 11. Teknoloji, araştırma ve alternatif tarih

**KESİN:** Erken uygarlıktan teknoloji dallarına göre gelişen tek dünyada ilk sanayi teknolojilerinin ortaya çıkması için aktif oyunculu bir dünyada yaklaşık 18–36 gerçek ay hedeflenir. Bu garanti süre değildir; araştırma kapasitesi ve dengeye göre değişir. 4× takvim nedeniyle gelişim tarihsel gerçek dünyadan daha hızlıdır: oyun alternatif, hızlandırılmış uygarlık tarihi olarak konumlandırılır.

Araştırma; ön bilgi, eğitimli nüfus, altyapı, finansman, malzeme ve zaman gerektirir. Teknoloji keşfi ile teknolojiyi fiilen uygulamak farklı şeylerdir. Bilgi ticaret, lisans, göç ve diplomasiyle yayılabilir. İlk sürüm tarım, metalürji ve temel mühendislik dallarının çekirdeğini içerir; elektrifikasyon ve dijitalleşme ertelenmiştir.

## 12. Dünya zamanlaması, olaylar ve tarih

4× oyun takvimi esas alınır. **MVP ÖNERİSİ:** Sunucu 15 gerçek dakikada bir zamanlanmış iş kontrolü yapar; bu bir oyun saatine karşılık gelir. Oyuncu komutları anlık doğrulanır; üretim, ticaret, NPC eylemleri ve nüfus değişimleri her kontrol turunda değil, kendi zamanlarında işlenir. Sunucu kesintisinde kontrolsüz toplu savaş kaybı yerine duraklama/korumalı toparlanma tercih edilir.

Dünya tarihçesi doğrulanmış kayıtları içerir: devlet kuruluşu/dağılması, savaş, önemli seçim, antlaşma, keşif ve büyük toplumsal olay. Gazeteler ve oyuncu anlatıları ayrı tutulur; tarih kaydı gizlice silinmez veya oyuncu propagandasıyla değiştirilmez. Gerekirse düzeltme yeni karşı kayıtla açıklanır.

## 13. Arayüz, erişilebilirlik ve topluluk

Masaüstünde harita ana odaktır; yanında karakter, bölge, ekonomi, devlet, askerî, araştırma, bildirim ve tarih panelleri bulunur. Mobil tarayıcı temel komutları karşılar. Kullanıcıya gizli bilgi sızdırmamak için harita veri katmanları yetkiye göre sunulur. Bildirimler savaş emri, seçim, ticaret, başvuru ve mahkeme gibi önemli olayları özetler. Oyuncu/organizasyon mesajları ile doğrulanmış sistem duyuruları ayrılır.

NPC rozetleri açıkça görünür; kullanıcılar gerçek oyuncuyla konuştuğunu sanmamalı. Gerçek kullanıcılara yönelik taciz, kişisel bilgi ifşası, tehdit ve teknik istismar platform moderasyonunun konusudur.

## 14. MVP kapsamı, sonraya bırakılanlar ve başarı ölçütleri

| **v0.1 için zorunlu** | **Ertelenen veya kısmi** |
|:---|:---|
| Kayıt, giriş, tek aktif karakter | Tam hanedan ve nesiller arası veraset |
| 36 bölge, 4 köklü + 4 şehir devleti | Büyük dünya, yeni kıtalar, gelişmiş keşif |
| 50 NPC + nüfus kohortları | Üretken AI sohbetleri, karmaşık NPC entrikaları |
| Temel kaynak/üretim/pazar/işlem defteri | Banka, kredi, döviz, gelişmiş finans |
| Temel vatandaşlık/devlet yetkileri | Kapsamlı anayasa editörü ve mahkeme ağı |
| Temel araştırma ve 4× zaman | Sanayi, elektrik ve ileri teknoloji |
| Zamanlı ordu/emir/çatışma çekirdeği | Gelişmiş casusluk ve askerî doktrinler |
| Doğrulanmış olay tarihi ve bildirimler | Kapsamlı gazetecilik ve canlı grup sohbeti |

**Kabul senaryoları:** (i) Oyuncu kayıt olup karakter yaratır; (ii) bölge ve devlet verileri tutarlı görünür; (iii) üretim stokları ve para transferi çift yazılmaz; (iv) en az iki tür NPC karar alır ve geçerli eylem yapar; (v) devlet/oyuncu çevrimdışıyken dünya kontrollü ilerler; (vi) ordu emri zamanında çözümlenir; (vii) önemli olaylar tarih arşivine girer; (viii) sunucu durup devam edince eski tur çift çalışmaz.

## 15. Tasarım riskleri ve açık kararlar

| **Risk / açık karar** | **Çözüm veya çalışma notu** |
|:---|:---|
| 4× dünya zamanı ile 18–36 aylık sanayileşme arasındaki tarihsel ölçek | Alternatif tarih olarak kabul; oynanış dengesiyle test |
| Yüzlerce NPC'nin işlem maliyeti | MVP 50; gecikmeli karar kuyruğu, nüfus kohortları |
| Yeni başlayan oyuncunun güçlü devletlerce ezilmesi | Sınırlı koruma, lojistik maliyet, teknoloji yayılımı |
| Nüfus oylarının insan oyuncuları etkisizleştirmesi | Siyasi kampanya ve organizasyon etkisini prototipte ölç |
| Ücretsiz hizmet ve veri kaybı | Kota izleme, güvenli yedek, restore provası; üretim garantisi yok |
| Savaş sıklığı ve çevrimdışı koruma | İlk alfa denge testi, katı kayıp korumaları |
| Yasa motorunun kapsamı | MVP'de az sayıda güvenli işlem şablonu; genişletilebilir veri modeli |
| Harita bağlantıları ve başlangıç dengesinin ayrıntıları | Seed tasarımı ve oynanış testleri sırasında belirlenecek |

## 16. Belge değişiklik yönetimi

Bu belge tasarımın kaynak kaydıdır. Kesin kararlar açık istek olmadan değiştirilemez. MVP varsayımları test sonucuna göre sürümlenebilir. Sonradan çıkarılan her karar için tarih, gerekçe, etkilenen modüller ve gerekiyorsa veri göçü notu tutulur. **Bu belge bir Codex promptu değildir.** Kod yazımı başlamadan önce teknik şartnameyle tutarlılık kontrolü yapılır.
