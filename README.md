# Project Aether · Milestone 11

Kaynak deposu: [mathissdupont/project-aether](https://github.com/mathissdupont/project-aether). [Otomatik kontroller](https://github.com/mathissdupont/project-aether/actions). Repo public'tir; oyun sunucusu ve kullanıcı veritabanı bu adres üzerinden yayımlanmaz.

React, Vite, TypeScript, Tailwind, Hono, PostgreSQL ve Drizzle üzerinde çalışan tarayıcı oyunu. Tek kalıcı dünya, 4× takvim, gerçek hesap/oturum kayıtları, tek aktif karakter, dengeli muhasebe defteri, yerel pazar, süreli üretim ve bölgeler arası yük taşımalı seyahat içerir.

## Yerel çalıştırma

Node.js 20.19+ (önerilen: 22 LTS), npm ve çalışan Docker Desktop gerekir. Bulut hesabı veya ücretli hizmet gerekmez.

```powershell
npm ci
npm run setup:local
npm run db:up
npm run db:migrate
npm run db:roles
npm run db:seed
npm run dev
```

Oyun: **http://localhost:5173**. API: http://127.0.0.1:3001/api/v1/health. Tarayıcıda `localhost` adresini kullanın; geliştirme ortamının Origin kontrolü bu adrese ayarlıdır.

Bu çalışma alanında `.env`, M11 dahil 31 migration, roller ve seed zaten uygulanmıştır. Başlatmak için `npm run db:up` ve `npm run dev` yeterlidir. Eski kurulum güncelleniyorsa önce `db:migrate`, `db:roles`, `db:seed` çalıştırılır; mevcut dünya sıfırlanmaz. `setup:local` var olan `.env` dosyasının üzerine yazmaz. Parolalar rastgele üretilir; kaynak koduna veya tarayıcı paketine girmez. Hazır yönetici hesabı yoktur; arayüzden kayıt olun.

## Çalışan kapsam

- Kayıt, giriş, oturumun yeniden yüklemede korunması ve sunucuda oturum iptali.
- Eşzamanlı isteklerde de tek aktif karakter; emeklilik, yeni karakter ve hesap geçmişi.
- Devlet vatandaşı, bağımsız yerleşim sakini ve vatansız başlangıç. İkamet ile vatandaşlık ayrıdır; temel beceriler eşittir.
- 36 SVG/GeoJSON bölgesi; seçim, klavye erişimi, arama, yakınlaştırma, sürükleme, siyasi/arazi/ekonomi katmanları ve devlet filtresi.
- Üç ayrı kara parçası; girintili kıyılar, boğaz, üç gerçek göl boşluğu, yedi akarsu ve dağ/tepe/orman/ova işaretleri. Adları gizleme ve geniş harita görünümü. [Harita v2](docs/MAP.md).
- 4 köklü devlette 20 bölge, 4 şehir devletinde 4 bölge, 12 nüfuslu yerel topluluk. 36 yerleşim, 50 açık etiketli NPC, 108 nüfus kohortu ve 8 tür başlangıç kaynağı.
- Sunucu saatinden hesaplanan 4×, 365 günlük takvim; yeniden başlatmada sıfırlanmaz.
- Salt eklemeli dünya olayları, düzeltme referansları, sayfalama ve transaction içi outbox.
- Aynı zaman dilimini iki kez yazmayan 15 dakikalık dispatcher checkpoint'i; yerelde her dakika zamanı gelen üretimleri tarayan sınırlı işçi.
- Yerel, PostgreSQL destekli kimlik adaptörü ve Neon Managed Better Auth için ayrı JWT adaptörü.
- Karaktere bağlı hazine, sekiz ürünün stokları, kullanılabilir/ayrılmış miktarlar ve özel para hareketleri.
- Pozitif tam sayı tutarlarla güvenli para ve yerel ürün transferi. Büyük sayılar `BIGINT`/`bigint` ile hesaplanır, JSON'da metin taşınır.
- Satış emri, stok rezervasyonu, emrin bütünüyle satın alınması ve iptal. Para ile teslimat tek transaction'da sonuçlanır.
- Emeklilikte açık emirlerin ve devam eden üretimlerin iptali. Eski karakterin serveti yeni karaktere kendiliğinden geçmez.
- Veritabanında dengeli ve salt eklemeli defter; stok günlüğü, rezervasyon tutarlılığı ve mutabakat komutu.
- 36 ortak üretim alanı, yedi sürümlü tarif, sonlu yerel hammaddeler, girdi/çıktı kapasitesi rezervasyonu ve 4× saate bağlı iş süreleri.
- Tek seferlik çıktı, iptal, kesinti sonrası devam, sınırlı yeniden deneme ve başarısız işte rezervasyonların çözülmesi.
- Gerçek üretim/pazar eylemlerini kullanan deterministik NPC ekonomisi; sonlu stok ve bütçe, değişmez karar audit'i ve bölgeye bağlı yerel hareketlilik. [NPC sözleşmesi](docs/NPC.md).
- Haritada görünür oynanış düğmeleri ve karakter sonrası doğrudan “Çalış ve kazan”: üretim, gerçek teslimat, sonlu yerel bütçeden gelir ve pazar alışverişi. [İlk kazanç](docs/WORK.md).
- 71 kara yolu, 2 tekne bağlantısı; yük seçimi, kalıcı süreli yolculuk, iptal ve haritada rota/ilerleme. İkamet/vatandaşlıktan ayrı fiziksel konum, yerleşime bağlı gerçek stok ve varışta yerel ticaret. [Seyahat sözleşmesi](docs/TRAVEL.md).
- Şirket, lonca ve dernek açma; davet/kabul, sahip/yönetici/üye, gerçek ortak kasa ve üyelere ödeme, sahiplik devri, ayrılma ve kapanış. Üyelik ve kasa yeni karaktere otomatik aktarılmaz. [Kuruluş sözleşmesi](docs/ORGANIZATIONS.md).
- 36 yerel çalışma meclisinde öneri ve açık oy; sabit seçmen listesi, NPC oyları, gerçek pazar vergisi, kamu katkısı ve bütçeyle ortak üretim kapasitesini büyütme. [Yerel siyaset](docs/CIVIC.md).
- Ekonomi harita katmanı: kaynak sembolleri, yollar ve tekne bağlantıları, yerleşim binaları, açık satış/üretim/oylama işaretleri. Bölge özeti kalan gerçek alım talebini ve bütçeyi gösterir; çalışma veya meclis ekranına bağlar.

- Vatandaşlığa bağlı halk temsilciliği seçimi; süreli adaylık/oy, NPC tercihleri, gerçek görev yetkisi, kamu katkısı ve temsilcinin yerel meclise bütçe aktarımı. [Devlet siyaseti](docs/POLITICS.md).

- Sekiz devlet için süreli vatandaşlık başvurusu/kabul; yerel seçim toplantıları, kişi/kuruluş desteği ve gerekçesi görülen NPC kampanya tercihleri. [Siyasi katılım](docs/PARTICIPATION.md).

- Şirketin ayrı deposu, ortak tariflerle gerçek üretim, şirket kasasına bağlı pazar ve malzemeli/süreli kamu inşaatı; emanet bütçe, tamamlama ve iptal iadesi. [Şirket ve inşaat](docs/ENTERPRISE.md).

Gradyan, yanıp sönen işaret veya gelecek özellikler için sahte ekran yoktur. Alegreya ve Ysabeau Office fontları npm paketlerinden yerelde sunulur; Google Fonts isteği yapılmaz. Harita ve panel bileşenleri, oyun kurallarına dokunmadan yeniden tasarlanabilir.

## Doğrulama

```powershell
npm run typecheck
npm run lint
npm test
npm run test:integration
npm run build
npm run test:smoke
npm run economy:reconcile
npm run repo:check
npm audit
```

Entegrasyon testleri `aether_test_<uuid>` isimli **ayrı bir yerel PostgreSQL veritabanı** oluşturur, migration ve seed'i uygular, uygulama rolünü kullanır ve sonunda yalnızca o veritabanını kaldırır. `db:roles` önceden çalışmış olmalıdır. Neon adreslerinde bu testler çalışmayı reddeder. Gerçek dünyada test hesabı/olayı oluşturulmaz.

`npm run check` typecheck, lint, birim/DOM testleri, PostgreSQL testleri, build, smoke ve mutabakat kontrollerini sırayla çalıştırır. DB'nin hazır olması gerekir. React testleri jsdom ile DOM davranışını doğrular; gerçek tarayıcıda görsel kalite veya mobil yerleşim doğrulaması sayılmaz. Güncel kapsam ve sınırlar: [M11 raporu](docs/MILESTONE_11.md); [M10](docs/MILESTONE_10.md); [M9](docs/MILESTONE_9.md); [M8](docs/MILESTONE_8.md); önceki aşamalar: [M5](docs/MILESTONE_5.md), [M4](docs/MILESTONE_4.md), [M3](docs/MILESTONE_3.md), [M2](docs/MILESTONE_2.md), [M1](docs/MILESTONE_1.md).

Build çıktıları `apps/web/dist` ve `services/api/dist` altındadır. API build'i `node services/api/dist/node.js` ile çalıştırılabilir; `.env` proje kökünden okunur. Web build'i `/api` için aynı origin üzerinde bir reverse proxy veya `VITE_API_URL` gerektirir.

## Mimari ve kapsam sınırı

```text
apps/web              React arayüzü, yalnızca DTO ve HTTP
services/api          Hono rotaları, auth adaptörleri ve sorgular
packages/domain       Yetki, karakter, ekonomi/üretim/seyahat komutları, olay/outbox, mutabakat
packages/db           Drizzle şeması ve PostgreSQL bağlantısı
packages/shared       Zod sözleşmeleri, DTO, bağımsız takvim, statik harita
packages/simulation   Sağlayıcıdan bağımsız checkpoint, sınırlı meclis/seyahat/üretim/NPC işçisi
db                    SQL migration, rol izinleri, deterministik seed
infra/neon            Neon Function adaptörü
infra/cloudflare      Hazırlık başlıkları; dağıtım yapılmadı
```

Domain kodu React veya Neon SDK'sı kullanmaz. Para ve stoklar yalnızca sunucudaki komutlar ve DB günlükleriyle değişir. Sınırlı NPC ekonomik kararları çalışır; savaş, diplomasi, araştırma ve hukuk henüz uygulanmamıştır. Pazar fiyatları aktörlerin emirleriyle belirlenir; sonsuz bütçeli NPC alıcı veya otomatik satış garantisi yoktur.

## Ekonomiyi yerelde deneme

Normal yeni karakter **0 para / 0 stok** ile başlar. Haritadaki **Gelir kazan** düğmesi veya **Hazine ve pazar → Çalış ve kazan** üzerinden bir ürünü toplayıp **1 adet teslim et** ile 5 birim kazanabilir; geliştirme tahsisi gerekmez. Bir parti toplama 4× hızda 2 dakika 30 saniye sürer; sunucu sonraki taramada çıktıyı ekler. Aldığı parayla yerel pazarda gerçek emir satın alabilir. Alım bütçesi ve kalan talep sonludur, ekranda gösterilir. [Başlangıç finansmanı](docs/WORK.md), [tarifler](docs/PRODUCTION.md). Yerel geliştirici ayrıca pazar/para testleri için kendi karakterine açıkça test varlığı tahsis edebilir:

```powershell
npm run dev:grant -- --character=<karakter-uuid> --money=1000 --grain=20
```

Karakter kimliği “Hazine ve pazar → Varlıklarım” altında görünür; aynı kimlikle alıcı aranabilir. Bu komut yalnız localhost DB + yerel auth + owner bağlantısıyla çalışır. Hesap başına bir tahsis; aynı parametrelerle tekrar çağrı aynı sonucu döndürür. Yeni karakter açarak tekrar alınamaz. Para, negatif sistem hesabıyla dengelenir; tahıl da stok günlüğüne yazılır. Üretim ortamında veya HTTP üzerinden tahsis rotası yoktur. Birbirine satış yapacak iki hesap aynı yerleşimde başlamalıdır.

Bu sayılar oyun dengesi veya kalıcı başlangıç ödülü değildir; yalnızca elle verilen geliştirme verileridir. NPC'lerin de başlangıç cüzdanları ve stokları sıfırdır. [Ekonomi kuralları ve teknik sözleşme](docs/ECONOMY.md).

Tasarım kaynakları: [GDD](docs/Project_Aether_GDD_v0.1.md), [teknik şartname](docs/Project_Aether_Teknik_Sartname_v0.1.md). Özgün Word ve teknik şartname dosyaları korunmuştur. İsim, coğrafya, nüfus ve kaynak dağılımları sürümlenmiş başlangıç varsayımlarıdır; nihai oyun dengesi değildir.

## Neon ve operasyon

[Neon kurulumu ve doğrulanan API'ler](docs/NEON.md), [API sözleşmesi](docs/API.md), [mimari kararlar](docs/ARCHITECTURE.md).

Oyun sunucusu buluta dağıtılmadı ve ücretli kaynak açılmadı. Kullanıcının isteğiyle kaynakların public GitHub deposu oluşturuldu; yerel kimlik bilgileri ve Ofisma dosyaları hariç tutuldu. Neon hesabına bağlanmadan SDK uyumluluğu derleme ve yerel kriptografik testlerle sınandı; canlı hizmet entegrasyonu ayrıca doğrulanmalıdır.

PostgreSQL volume'u Docker yeniden başlatıldığında korunur. Yedekleme örneği: `docker compose exec -T postgres pg_dump -U aether_owner -d aether -Fc -f /tmp/aether.dump`; ardından `docker compose cp postgres:/tmp/aether.dump ./artifacts/aether.dump` (önce `artifacts` klasörünü oluşturun). Geri yüklemeyi ayrı bir test veritabanında `pg_restore` ile sınayın. Yedek kişisel hesap verileri içerir; repoya eklenmez. Dış depolama ve otomatik günlük yedek M1'de kurulmamıştır.

Geri alma SQL'leri `db/rollback` altındadır; otomatik çalışmaz. Seyahat geçmişi varsa `m6_travel.down.sql`, finansman varsa `m5_work.down.sql` geçmişi korumak için durur; ileri yönlü onarım veya doğrulanmış yedek gerekir. Boş, finansmansız şemada M11 → M10 → M9 → M8 → M7 → M6 → M5 → M4 → M3 → M2 fiziksel dönüşü geçici test DB'sinde sınanmıştır. Eski geri alma script'leri yeni modüllerin üzerinden doğrudan çalıştırılmaz. Ana dünyada rollback veya sıfırlama yapılmadı.

Haritada bir bölge seçince “Yerel hareketlilik” gerçek kamuya açık NPC faaliyetlerini gösterir. Bulunulan yerleşimdeki NPC emirleri “Hazine ve pazar → Yerel pazar” ekranındadır. Seyahat için atlasın “Seyahat ve yük” panelinde hedef seçip yola çıkın; yük en fazla 20 adettir. Varıştan sonra yerel üretim ve ticaret yeni konumu kullanır. Götürülmeyen mallar çıkış deposunda kalır. Dakikalık sunucu taraması nedeniyle sayaç bitince kısa bekleme olabilir. M5'in tek seferlik 4100 birim bütçesi korunur; seyahat yeni para üretmez. Uzun vadeli bütçe/para politikası, kuruluş adına üretim ve ileri lojistik sonraki ayrı geliştirmelerdir. M11 burada durur.

Git yayını öncesi `npm run repo:check` yerel sırlar ve hariç tutulan dosyalar için sınırlı tarama yapar. Migration SQL dosyaları `.gitattributes` ile satır sonu dönüşümünden korunur; uygulanmış migration checksum'ları Windows/Linux arasında değişmez. Ortak kasa ve üyelikler **Kuruluşlar** ekranındadır; şirket adına ürün/üretim ve ayrıntılı UI tasarımı sonraki aşamalardır.
