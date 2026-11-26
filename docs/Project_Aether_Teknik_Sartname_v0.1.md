# PROJECT AETHER
## Teknik Mimari ve MVP Uygulama Şartnamesi — v0.1

**Tarih:** 23 Kasım 2026  
**Durum:** Tasarım + uygulanabilir mimari; Codex istemi değildir  
**İlgili tasarım belgesi:** `Project_Aether_GDD_v0.1.md`  
**Öncelik:** 0 TL kapalı beta hedefi, veri tutarlılığı, tek kalıcı dünya, taşıması kolay modüler yapı.

> Hizmetlerin ücretsiz plan ve API koşulları değişebilir. Neon/Cloudflare bağlantıları 23 Kasım 2026'da resmî yayınlardan kontrol edilmiştir; kurulum günü yeniden doğrulanmalıdır.

## 1. Mimari karar kaydı

| Kimlik | Tercih | Durum ve not |
|---|---|---|
| ADR-001 | React + Vite + TypeScript, Tailwind CSS | MVP önerisi |
| ADR-002 | SVG/GeoJSON etkileşimli harita | MVP önerisi; ileride MapLibre veya eşdeğeri |
| ADR-003 | Neon PostgreSQL | Öncelikli veri platformu; taşınabilir SQL şeması |
| ADR-004 | Neon Managed Better Auth | MVP kimlik doğrulama adayı; API uyumu kurulumda test edilir |
| ADR-005 | Neon Functions + schedule triggers | Ana API ve zamanlanmış simülasyon adayı; kota performansı test edilir |
| ADR-006 | Cloudflare Pages statik frontend | Önerilen ücretsiz barındırma |
| ADR-007 | Hono, Zod, Drizzle ORM, Vitest | Hafif TypeScript mimarisi |
| ADR-008 | Modüler monolit + bağımsız oyun kuralları modülleri | Mikroservis ve Redis yok |
| ADR-009 | Yerel Docker PostgreSQL ile tests/dev | Üretime bağımlılığı azaltır |
| ADR-010 | Supabase veya kendi VPS'ine taşınabilir backend sözleşmesi | Ücretsiz kota veya SLA sorunu için çıkış planı |

### 1.1. Temel sistem diyagramı

```text
[Browser: React/Vite]
       | HTTPS (session/cookie + CSRF ilkeleri)
       v
[Hono API: Neon Functions] -----> [Auth/session doğrulama]
       |                                 |
       | yetki + Zod + rate limit        v
       +----------------------------> [PostgreSQL]
       |                                 ^
       v                                 |
[Game command service] ------> [Transaction/ledger + event outbox]
                                         ^
[Neon cron trigger] ---> [Simulation dispatcher]
                            | economy / npc / military / research / population
                            +------> [Idempotent DB transactions]
```

API handler hiçbir zaman `character.balance = ...` gibi istemcinin değerini doğrudan kaydetmez. Komutlar yetki, önkoşul, kaynak ve idempotency kontrolünden geçer. Üretim ve simülasyon işçisi aynı domain eylemlerini çağırır.

## 2. Ücretsiz kapasite ve seçim gerekçesi

**Neon Free (23.11.2026 resmî fiyatlandırma):** proje başına 1 GB depolama, aylık 100 CU-saat, Managed Better Auth, 5 GB Object Storage, Functions. Resmî ücretsiz plan yazısı 1 milyon Functions çağrısı ve 10 aktif / 400 bekleme kapasite-saat bilgisi yayımlıyor. Bu sayılar garanti performans ölçütü veya 7/24 çalışma taahhüdü değildir.

**Cloudflare Pages:** Statik varlık istekleri ücretsiz; ücretsiz planda aylık 500 deployment/build limiti resmî dokümanda yer alır. Dinamik API işlemleri Cloudflare üzerinde değil Neon Functions tarafında tutulacak.

**Alternatif:** Supabase ücretsiz planında 500 MB veritabanı ve düşük etkinlikte duraklatma riski bulunur. Neon sınırlamaları MMO zamanlayıcısına yetmezse sağlayıcıya bağımlı domain kodu yerine Node tabanlı API ve PostgreSQL, kendi VPS'imize veya başka hosta taşınacak.

**Kota hesap notu:** 15 dakika frekans 30 günlük ayda 2.880 tetiklemedir. Neon veritabanının her tetiklemede örneğin 5 dakika 0,25 CU açık kalması ~60 CU-saat/ay eder; kullanıcı trafiği ve daha uzun işlemler eklenince 100 CU-saat aşılabilir. Bu yalnızca kapasite senaryosudur, sağlayıcı çalışma biçiminin kesin ölçümü değildir. Geliştirme sırasında 7 ve 30 günlük kullanım ölçülmeli; ücretsiz sınırın %70'inde uyarı, %85'inde isteğe bağlı simülasyon frekansı düşürme/kapalı beta kapasitesi sınırlandırma değerlendirilmelidir.

**Doğrulama yükümlülüğü:** Neon Function Triggers, Managed Better Auth ve Functions SDK/CLI yapısının kurulum anındaki dokümantasyonu örnek uygulamayla sınanacak. Bu özelliklere kör bağımlı şema kurulmayacak.

## 3. Monorepo ve modül sınırları

```text
project-aether/
  apps/web/                 # React/Vite/SVG harita ve ekranlar
  services/api/             # Hono rota tanımları; Functions adaptörü
  packages/domain/          # Oyuncu eylemleri, iş kuralları, result/error tipleri
  packages/simulation/      # scheduler bağımsız tick, NPC ve dünya döngüsü
  packages/db/              # Drizzle şemaları, repo katmanı, SQL transaction
  packages/shared/          # Zod payloadları, DTO ve event sözleşmeleri
  infra/neon/               # Neon IaC ve trigger konfigürasyonu
  infra/cloudflare/         # Statik deploy konfigürasyonu
  db/migrations/            # Geri alınabilir migration ve indeksler
  db/seeds/                 # Deterministik 36 bölge, devlet ve 50 NPC seed
  tests/unit/
  tests/integration/
  tests/simulation/
  docs/                     # GDD, ADR, API, operasyon belgeleri
```

Bağımlılık kuralı: `web -> API DTO`; `api -> domain -> db`; `simulation -> domain -> db`. Domain kuralları ne Neon SDK'sını ne React'i import eder. Kimlik doğrulama, e-posta ve zamanlayıcı platform adaptörlerinde yer alır.

## 4. Veri modeli (başlangıç şeması)

Aşağıdaki tablo adları ilişkilerin mantıksal karşılığıdır. Fiziksel tabloların bazıları gömülü yapı veya bağlama tablosu olabilir; ilk migration öncesi veri bütünlüğüne göre nihai şema çıkarılmalıdır.

| Alan | Tablolar / amaç |
|---|---|
| Hesap | `player_profiles`, `characters`, `character_skills`, `character_lifecycle` |
| Dünya | `worlds`, `provinces`, `province_edges`, `settlements`, `resource_deposits` |
| Devlet | `states`, `state_territories`, `citizenships`, `state_institutions`, `office_holders` |
| Yetki/hukuk | `permissions`, `role_grants`, `law_versions`, `law_clauses`, `legal_cases` |
| Nüfus | `population_cohorts`, `population_movements` |
| Organizasyon | `organizations`, `organization_memberships`, `organization_assets` |
| Ekonomi | `items`, `inventories`, `production_sites`, `production_jobs`, `market_orders` |
| Muhasebe | `ledger_accounts`, `ledger_transactions`, `ledger_entries` |
| Teknoloji | `technologies`, `research_projects`, `research_unlocks` |
| Savaş | `armies`, `army_units`, `army_orders`, `battles`, `battle_results` |
| NPC | `npc_profiles`, `npc_goals`, `npc_relationships`, `npc_memories` |
| Zaman/olay | `world_ticks`, `scheduled_actions`, `domain_events`, `outbox_events` |
| Bildirim | `notifications`, `player_audit_logs` |

### 4.1. Kritik ilişkiler ve bütünlük kısıtları

- `characters.player_id` -> `player_profiles.id`. Aktif karakter için `UNIQUE(player_id) WHERE status = 'active'` kısmi tekillik indeksi.
- `provinces.world_id` -> `worlds.id`; bütün dünya verileri tek kalıcı dünya ID'sine bağlı ve ileride çoklu test dünyasına elverişli.
- Egemenlik, fiilî kontrol ve hak iddiası ayrı ilişki/alanlarda; tarihsel snapshot gerekli olabilir.
- `state_territories` geçerlilik başlangıç/bitişleriyle yazılır; 'geçmişte sahiplik' kaybolmaz.
- Bütün parasal değerler en küçük tam sayı biriminde `BIGINT` tutulur; FLOAT para bakiyesi için kullanılmaz.
- `ledger_entries` aynı transaction içinde toplam borç ve alacak açısından dengelenir; para basımı/yok etme sistem hesapları üzerinden gerçekleşir.
- Transfer `idempotency_key` benzersizdir; istemci tekrar gönderse bile ikinci ödeme oluşmaz.
- `world_ticks` üzerinde `(world_id, tick_index)` UNIQUE. `scheduled_actions` `status`, `due_at`, `attempts`, `last_error`, `idempotency_key` taşır.
- `domain_events` düzeltilmez/silinmez; gerektiğinde olayı açıklayan `correction_event_id` veya ters işlem kaydedilir.
- `law_versions` ve kurum yetkileri yürürlük tarihiyle versiyonlanır; geçmişte yürürlükte olmayan yasa işleme uygulanmaz.
- `npc_profiles` bot etiketi ve karar zamanı alanı taşır; `npc_memories` sınırlı önemli olay referanslarıyla tutulur.

### 4.2. Güvenlik alanları

`player_profiles` ile kimlik doğrulama şeması bağlanır, ancak kullanıcı e-postası/kritik oturum bilgileri herkese açık dünya sorgularına katılmaz. Gizli ordu emirleri, istihbarat, kapalı anlaşma ve özel mesaj içerikleri yetkili API'lerle döner. Yalnızca kaynak `character_id` alanına sahip olmak işlem yapma izni sayılmaz; aktif karakter ve rol denetlenir.

## 5. Domain API tasarımı

İlk sürüm için HTTP JSON API yeterli. Kaynak adı ve sürümleme: `/api/v1/...`.

| Grup | Örnek uç noktalar | Yetki |
|---|---|---|
| Auth/karakter | `POST /characters`, `GET /me`, `POST /characters/{id}/retire` | Oturum ve aktif karakter |
| Dünya | `GET /world`, `GET /provinces/{id}`, `GET /events` | Genel + bilgi filtreleme |
| Ekonomi | `POST /market/orders`, `POST /production/jobs`, `GET /inventory` | Malik/yetkili actor |
| Organizasyon | `POST /organizations`, `POST /organizations/{id}/members` | İlgili kuruluş rolü |
| Siyaset | `POST /states/{id}/proposals`, `POST /elections/{id}/votes` | Vatandaşlık / hukuki rol |
| Araştırma | `POST /research/projects`, `GET /research/technology-tree` | Araştırma yetkisi |
| Askeriye | `POST /armies/{id}/orders`, `GET /battles/{id}` | Komutan/kurum rolü |
| Simülasyon | `POST /internal/simulation/run-due` | Yalnız iç servis kimliği |

**Komut akışı:** Oturumu doğrula → aktif karakteri bul → isteği Zod ile doğrula → karakter/kurum yetkisini denetle → kaynak kısıtlarını transaction içinde kilitle → domain eylemini uygula → defter/olay/outbox yaz → sonucu döndür.

Dışardan görünen `internal` uç noktalar saklı URL'ye güvenemez; servis kimliği ve imzalı istek doğrulaması gerekir. Tekrar çağrılabilir komutlar bir `Idempotency-Key` taşımalıdır.

## 6. Zaman ve simülasyon motoru

4× takvim: oyun zamanı = başlangıç oyun zamanı + (gerçek zaman farkı × 4). Gösterim hesapları ile ekonomik işlerin gerçekten yazıldığı zamanlar ayrıdır. Tek bir otoriter zaman kaynağı ve UTC saklama kullanılır.

**15 dakikalık dispatcher yaklaşımı (MVP):** Cron her 15 gerçek dakikada çalışır, `world_tick` kilidi/advisory lock edinir ve zamanı gelmiş işleri sınırlı batch'lerle işler. Öncelik: (1) süreli emirler ve savaş, (2) stok/üretim/ekonomi, (3) araştırma ve nüfus, (4) NPC eylemleri, (5) dünya olayları ve bildirimler. İşlerin her biri kendi `due_at` değerine göre işlenir. Bir batch kota nedeniyle yarıda kalırsa cursor/checkpoint kaydedilir.

**Dayanıklılık:** Aynı tick iki kez başlatılırsa ikinci başlangıç kilitleme veya UNIQUE nedeniyle etkin olmamalıdır. İş son durumu ancak DB transaction başarıyla tamamlandığında `done` yapılır. Uzun iş tek transaction içinde binlerce nesneye dokunmaz; parçalar halinde işlenir. Kesintide ekonomi ve savaş için farklı kurtarma politikaları belgelenir: ekonomik işlerde geciken tarih aralığı sınırlı yakalama; oyuncunun çevrimdışılığını cezalandırabilecek muharebelerde güvenli duraklatma/korumalı devam.

**Deterministik test:** Savaş ve NPC kararları `(world_seed, tick_index, entity_id)` bileşiminden türetilen rastgelelik tohumu kullanır; aynı giriş ve aynı sürüm aynı sonucu üretir. Tohum, algoritma sürümü ve sonuç olayda saklanır.

## 7. Ekonomi motoru ve işlem güvenliği

Ürün birimleri tam sayı miktarlarla tutulur; miktar bölünebilir ürünler için en küçük alt birim tanımlanır. Sipariş eşleştirmede stok ve para önceden rezerve edilir veya aynı transaction içinde harcanır. Sipariş iptalinde rezervasyon kaldırılır. Negatif kullanılabilir bakiye, negatif stok ve iki ayrı siparişin aynı ürünü satması engellenir.

Çift taraflı parasal defterde `ledger_transaction` hem gönderici hem alıcı hareketlerini içerir. Gün sonu mutabakatında tüm transactionların dengesi kontrol edilir; defter bakiyeleri ile hızlandırılmış görüntü bakiyeleri karşılaştırılır. Para basımı ve yok etme sadece yetkilendirilmiş sistem hesaplarına bağlı domain olaylarıdır.

Üretimde iş emri → girdi rezervasyonu → süreli üretim → çıktı ve maliyet kaydı → olay. Her adım `production_job.id` ve benzersiz tamamlanma anahtarıyla korunur. NPC pazar talebi, bütçe ve ihtiyaç kapasitesiyle sınırlıdır; 'sonsuz alıcı' yoktur.

## 8. Siyaset, hukuk, yetkilendirme

MVP'de rol tabanlı kontrol (RBAC) + bağlama dayalı koşullar (ABAC) uygulanır. `actor`/`action`/`resource`/`context` modeliyle merkezî `authorize` fonksiyonu bulunur. Devletin yasa ve makam değişiklikleri versiyonlu domain kayıtları olarak saklanır. Kullanıcı tarafından girilen özgür metin SQL veya çalıştırılabilir kod olarak yorumlanmaz.

Yasa editörü uzun vadede şu güvenli JSON/DSL parçalarından oluşur: `jurisdiction`, `subject`, `condition`, `effect`, `sanction`, `effective_at`, `appeal_policy`. MVP'de yalnız sınırlı şablonlar (vergi oranı, vatandaşlık koşulu, görev atama, seçim onayı) etkinleştirilir. Hakimin veya hükümetin oyuncu hesabını kalıcı kapatması oyun hukukuyla mümkün değildir; gerçek platform moderasyonu ayrı süreçtir.

## 9. Askerî simülasyon, teknik yaklaşım

Ordu birimleri `location`, `destination`, `route`, `speed`, `supply`, `morale`, `equipment`, `commander` ve `order` parametreleri taşır. Emir sunulduğunda yetki ve güzergâh doğrulanır; ulaşım süresi hesaplanır. Çatışma başladığında tek bir otoriter battle job yaratılır. Sonuç için temel bileşenler: etkili kuvvet, coğrafya, savunma hazırlığı, moral, lojistik, teknoloji ve kayıp fonksiyonu. Sonuçlar `battle_results` + `domain_events` olarak kaydedilir.

MVP'nin savaş algoritması karmaşık olmamalı: deterministik + küçük kontrollü rastgelelik. İşgal ve egemenlik ayrı alanlarda güncellenir. Çevrimdışı koruma ve kuşatma minimum süreleri ayrı konfigürasyonda tutulur; sonradan geliştirilen kanunlar geçmiş muharebeleri yeniden hesaplamaz.

## 10. Harita ve ön yüz

GeoJSON/SVG topolojisi statik sürümlü dosyada tutulur; `province_id` tek veri kimliğidir. Sunucudan siyasi kontrol, gelir, nüfus ve askerî bilgi gibi filtrelenmiş katmanlar alınır. Zoom/pan, bölge seçme, tooltip, devlet/şehir paneli, arama, olay akışı ve karakter paneli temel arayüzdür. SVG path değişse de veri kimliği değişmez. Mobil tasarımda düşük maliyetli listeler ve paneller tercih edilir.

Kullanıcı erişim seviyesine göre yalnızca yetkili bilgiyi API'den alır; gizli veriyi istemciye gönderip CSS ile saklamayız. Dünya kroniği 'resmî olay' ile 'oyuncu gazetesi'ni ayrı görünümlerde verir.

## 11. Kimlik, güvenlik ve istismar engelleme

- Auth doğrulaması sunucuya aittir; token/session yalnız sağlayıcı resmî SDK önerilerine göre doğrulanır. `HttpOnly`, `Secure`, `SameSite` çerezleri, CSRF koruması ve XSS savunması planlanır.
- Veritabanı yönetici kimlik bilgileri tarayıcıya sızmaz. En az yetkili DB rolü ve ayrılmış iç servis gizli anahtarı kullanılır.
- Her ekonomik komut için rate limit, izin kontrolü, pozitif miktar, tutar ve işlem anahtarı doğrulanır.
- Oy manipülasyonu, aynı kişinin çok sayıda karakterle oy kullanması ve şüpheli kaynak transferleri için davranışsal izleme + insan itirazı kullanılır. Sadece IP adresine göre otomatik hesap kapatma yapılmaz.
- İçerik moderasyonu gerçek kişisel veri, tehdit, taciz ve platform istismarını kapsar; oyun içi siyasi eleştiriyi otomatik olarak suç saymaz.
- Neon's Realtime özellikleri değişebildiğinden başlangıçta gizli savaş/diplomasi verileri için salt yetkili GET + kontrollü polling seçilir.
- Sırlar `.env` içinde tutulur, repoya girmez; bağımlılık taraması ve migrasyon incelemesi CI'da uygulanır.

## 12. Operasyon, yedekleme ve gözlemlenebilirlik

**Günlük izleme:** `DB storage`, `CU-hours`, `function invocations`, `simulation lag`, `failed scheduled jobs`, `ledger imbalance`, `job retries`, HTTP hata oranı. Mesai dışı veya ücretsiz plan sınırında otomatik yavaşlama hedefleri belirlenir. Önemli dünya olayları hata loglarından ayrı saklanır.

**Yedek:** Neon'un kısa geri yükleme penceresi tek yedek değildir. En az günlük dış PostgreSQL mantıksal yedek, ayrı güvenli depolama hedefi, yedek doğrulama ve aylık geri yükleme provası planlanır. Ücretsiz ortamda ayrı saklama ve zamanlanmış yedek sorumluluğu proje ekibindedir. Kişisel kullanıcı verileri için gereksiz log toplama yapılmaz.

**Taşınabilirlik:** Tüm DB şeması SQL migration'larla sürümlenir; sağlayıcıya özgü altyapı `infra` adaptörüne sıkıştırılır. API ve simulation Node/TypeScript olarak yeniden host edilebilir. Veri çıkışı ve taşıma dokümanı sürümle korunur.

## 13. Kalite gereksinimleri ve test planı

| Test grubu | Olmazsa olmaz senaryo |
|---|---|
| Kimlik | Bir hesap ikinci aktif karakter açamaz |
| Yetki | Vatandaş olmayan, yetkisiz devlet işlemi yapamaz |
| Muhasebe | Paralel transferlerde bakiye eksiye düşmez, para kopyalanmaz |
| Stok | İki alıcı aynı son ürünü satın alamaz |
| Simülasyon | Aynı tick iki kez çalışsa ekonomi yalnız bir kez işler |
| NPC | Sıfır stok veya yetkisiz bilgiyle eylem yapılamaz |
| Askeriye | Muharebe yeniden oynatıldığında iki kez kayıp yazılmaz |
| Tarih | Doğrulanmış olay silinmez, düzeltme karşı olayla işlenir |
| Kesinti | Simülasyon güvenli kaldığı noktadan devam eder |
| Güvenlik | Gizli ordu emirleri yetkisiz API yanıtında bulunmaz |
| Performans | 36 bölge/50 NPC seed'inde 24 saatlik hızlandırılmış yerel simülasyon hata üretmez |

İlk alfa için hedef eşzamanlı kullanıcı sayısı ölçümle seçilecek; varsayılan '200 eşzamanlı kullanıcı garantisi' gibi doğrulanmamış vaat verilmeyecek. Performans hedefi olarak kritik API p95 süresi, simülasyon gecikmesi ve işlem başına DB maliyeti gerçek yükte raporlanacaktır.

## 14. Geliştirme geçitleri (Codex görevlerine dönüştürülmeden önce)

1. **Geçit A — İskelet:** Repo, web, API, Auth bağlantısı, local DB, CI ve temel testler hazır.
2. **Geçit B — Dünya:** 36 bölge, coğrafi komşuluk, 4+4 devlet, tek dünya saati, deterministik seed.
3. **Geçit C — Ekonomi:** Defter, stok, üretim, pazar ve çift işlem testleri geçiyor.
4. **Geçit D — NPC:** 50 NPC'nin sınırlı karar döngüsü; insanla aynı eylem servisi, gizli bilgi testi.
5. **Geçit E — Siyaset:** Vatandaşlık, devlet yetkisi, temel seçim/oylama ve hukuk şablonları.
6. **Geçit F — Savaş/teknoloji:** Zamanlı ordu, deterministik çatışma, ilk araştırma zinciri.
7. **Geçit G — Beta:** 7/30 günlük kota tahmini, yedek geri yükleme, izleme, kapalı beta kabul senaryoları.

Her geçit, test sonucu ve geri dönüş planı olmadan bir sonrakine bağlanmaz. İlk kodlama istemi ancak GDD + teknik şartname tutarlılığı onaylandıktan sonra hazırlanacaktır.

## 15. Açık riskler / doğrulama listesi

- Neon Function Triggers, Functions kapasitesi ve Auth uygulaması için gerçek hesabın bölgesel erişilebilirliğini ve CLI sürümünü doğrula.
- 15 dakikalık tick ve 50 NPC'nin 30 günlük CU-saat ile kapasite-saat tüketimini gerçek metriklerle ölç; ücretsiz kalma garantisi yoktur.
- İlk kaynak değerleri, bölge komşuluk haritası, nüfus dağılımı, başlangıç orduları ve seçim parametreleri henüz denge testinden geçmedi.
- Platform güvenceli yasa motorunun tam DSL kapsamı ve mahkeme usulleri MVP sonrası ayrıntılı tasarlanacak.
- Yedeklerin şifreli ve bağımsız lokasyona alınması sağlanmadan herkese açık kalıcı dünyanın başlatılması önerilmez.
- 4× oyun takvimi ve 18–36 gerçek aylık sanayileşme hedefi tarihsel gerçekçilik iddiası değildir.

## 16. Doğrulama kaynakları (23 Kasım 2026)

1. Neon resmi fiyatlandırma: https://neon.com/pricing
2. Neon Free 1 GB ve Functions duyurusu (2 Ekim 2026): https://neon.com/blog/neon-free-plan-1-gb-per-project
3. Neon zamanlanmış Function Triggers örneği (Kasım 2026): https://neon.com/blog/query-your-workos-users-in-neon-with-the-workos-sync-engine
4. Neon planlar ve kota dökümü: https://neon.com/docs/introduction/plans
5. Cloudflare Pages genel bakış ve Free dağıtım sayısı: https://developers.cloudflare.com/pages/
6. Cloudflare Pages Functions fiyatlandırma: https://developers.cloudflare.com/pages/functions/pricing/
7. Supabase fiyatlandırma ve ücretsiz duraklatma: https://supabase.com/pricing

