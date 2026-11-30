# Project Aether HTTP API

## M11 şirket varlıkları ve kamu inşaatı

Sağlık sürümü **11**. Mutasyonlar oturum/aktif karakter, Origin/CSRF, hız sınırı ve UUID `Idempotency-Key` ister. Şirket stoku ve üretimi özeldir. Aktör, şirket merkezi, süre, hak, malzeme listesi ve kamu ödeme tutarı sunucuda belirlenir.

| Yöntem / rota | Sözleşme |
| --- | --- |
| GET `/companies/:id` | Aktif üyeye şirket deposu, kasa, üretim tarifleri/işleri, şirket ve yerel pazar emirleri, son 30 depo hareketi. |
| POST `/companies/:id/stock` | `{itemId,quantity,direction:'deposit'\|'withdraw'}`; merkezde gerçek kişisel/şirket stok aktarımı. |
| POST `/companies/:id/orders` | `{itemId,quantity,unitPrice}` şirket satış emri. |
| POST `/companies/:id/orders/:orderId/buy` | `{}` şirket kasasıyla yerel emrin tamamını alır. |
| POST `/companies/:id/orders/:orderId/cancel` | `{}` kendi şirket emrini iptal eder. |
| POST `/companies/:id/production` | `{siteId,recipeId,batches}` ortak alan/gerçek çalışanla şirket üretimi. |
| POST `/companies/:id/production/:jobId/cancel` | `{}` şirket işi ve rezervasyonlarını kapatır. |
| GET `/councils/:id/construction` | Yerleşimin genel proje/sonuç listesi; özel şirket stok/kasa yok. |
| GET `/me/councils/:id/construction` | Aynı veri + oturum sahibinin sözleşme yetkili yerel şirketleri. |
| POST `/construction/:id/start` | `{organizationId}` onaylı projeye tek şirket sözleşmesi. |
| POST `/construction/:id/cancel` | `{}` yüklenici şirket yetkilisinden iptal/iade. |

Şirket kimliği kuruluş UUID'sidir. Meclis URL'si yerleşim UUID'sini kullanmaya devam eder. Tutar/adetler pozitif tam sayı metnidir. Yeni öneri `{kind:'workshop-building',title}` olup 160 birim/10 odun/8 taş/720 oyun saniyesi şablonu ve iki ek çalışma yeri sunucudan gelir. Mevcut `workshop-expansion` açık alan büyütmesi korunur; bekleyen inşaatla çakışamaz. Kişisel üretim iş DTO'su isteğe bağlı `organizationId` taşıyabilir; şirket işi kişisel iptal endpoint'inden yönetilemez.

Yazmalar 200 döner. Hak 403, kaynak yokluğu 404, kapalı/meşgul iş veya yetersiz varlık 409, geçersiz gövde 400. `construction` batch raporu dünya işçisine eklendi. Ayrıntılar [ENTERPRISE.md](ENTERPRISE.md).

## M10 vatandaşlık başvurusu ve seçim kampanyası

Güncel sağlık yanıtı milestone **11**. Bütün yollar `/api/v1` altında; mutasyonlar oturum, aktif karakter, Origin/CSRF, rate limit ve UUID `Idempotency-Key` ister. Süre, aktör, puan, destekçi listesi ve sonuç istemciden alınmaz. Başvuru kişiseldir; kampanya gözlemi geneldir.

| Yöntem / rota | Gövde veya yanıt |
| --- | --- |
| GET `/me/states/:id/citizenship` | Kendi vatandaşlığı, başvuru uygunluğu ve son 20 kişisel başvuru; başka hesapların başvuruları yok. |
| POST `/states/:id/citizenship-applications` | `{}` → `{characterId,applicationId}`; devletin yerleşiminde vatandaşlığı olmayan aktif karakter. |
| POST `/citizenship-applications/:id/cancel` | `{}` → kendi bekleyen başvurusunu kapatır. |
| GET `/elections/:id/campaign` | Genel toplantı/destek geçmişi, adayların farklı aktif destekçi sayısı; özel üyelik snapshot'ı dönmez. |
| GET `/me/elections/:id/campaign` | Aynı veri + kişisel destek/aday toplantı uygunluğu, sahibinin kuruluşları ve uygun seçmen üye sayıları. |
| POST `/elections/:id/meetings` | `{}` → `{characterId,meetingId}`; kendi adaylığı ve fiziksel konumundan süreli toplantı. |
| POST `/campaign-meetings/:id/cancel` | `{}` → kendi devam eden toplantısını kapatır. |
| POST `/elections/:id/endorsements` | `{candidateId,organizationId?}` → `{characterId,endorsementId}`; kişisel veya sahibi olduğu kuruluş adına açık destek. |

Yazmalar 200 döner. Yanlış gövde 400, hak/kuruluş sahibi/yerel başvuru ihlali 403, olmayan kaynak 404, süre/yinelenen işlem/tek vatandaşlık ihlali 409. Aynı anahtar ve gövde eski sonucu döndürür. Mevcut seçim API'sindeki NPC oyları isteğe bağlı `reason` alanıyla kullanılan puanı taşır; eski oylar null kalır. İşçi raporuna `admissions` ve `campaigns` sınırlı batch sayaçları eklenmiştir. Ayrıntılar: [PARTICIPATION.md](PARTICIPATION.md).

## M9 devlet seçimi ve bütçesi

Sağlık yanıtı milestone **11**. Tüm yollar `/api/v1` altındadır. Kamu gözlemi dışındaki rotalar oturum, mutasyonlar CSRF/Origin, hız sınırı, aktif karakter ve UUID `Idempotency-Key` gerektirir. Bilinmeyen alanlar reddedilir; aktör, seçmen sayısı, faz süreleri ve görev yetkisi istemciden alınmaz.

| Yöntem / rota | Gövde veya yanıt |
| --- | --- |
| GET `/states/:id/politics` | Kamu bütçesi, aktif vatandaş sayısı, görevde temsilci, son 20 seçim/aday/açık oy, yerel bütçeler ve son 20 para hareketi; kişisel haklar false. |
| GET `/me/states/:id/politics` | Aynı veri + vatandaşlık, başlatma/adaylık/oy/katkı/harcama uygunluğu ve kendi oyu. |
| POST `/states/:id/elections` | `{}` → 200 `{characterId,electionId}`; boş makam için vatandaş seçim açar. |
| POST `/elections/:id/candidates` | `{priority:'infrastructure'\|'low-tax'\|'balanced',manifesto}` → adaylık; bildiri 12–400 karakter. |
| POST `/elections/:id/withdraw` | `{}` → adaylık süresinde kendi adaylığından çekilme. |
| POST `/elections/:id/votes` | `{candidateId}` UUID → tek değişmez açık oy. |
| POST `/states/:id/contributions` | `{amount}` pozitif tam sayı metni → kendi cüzdanından kalıcı katkı. |
| POST `/states/:id/grants` | `{councilId,amount}` → görevde temsilciden devlet egemenliğindeki yerel meclise gerçek para. |
| POST `/states/:id/resign` | `{}` → kendi güncel görevinden ayrılma. |

`/world` devletlerinde güncel temsilci adı, NPC işareti ve görev sonu genel alan olarak bulunur. `/councils/:id` para geçmişi gelen devlet aktarımını `state-grant` olarak gösterir. Özel hesap kimlikleri paylaşılmaz. Worker raporu `elections:{scanned,voting,resolved,void,failed,retried,skipped,hasMore}` içerir; genel zaman ilerletme/sonuç seçme endpoint'i yoktur.

Hak eksikliği 403; mevcut seçim/görev, kapanmış süre, yinelenen oy ve yetersiz para 409; kaynak yokluğu 404; geçersiz gövde 400. Fazlar, NPC tercihleri, kesinti davranışı ve kapsam [POLITICS.md](POLITICS.md) içindedir.

## M8 yerel siyaset ve dünya faaliyeti

Güncel sağlık yanıtı milestone **11**'dir. Meclis URL'sindeki `:id` **yerleşim kimliğidir**; oy URL'sindeki kimlik öneriye aittir. Mutasyonlar aktif karakter, Origin/CSRF, rate limit ve UUID `Idempotency-Key` gerektirir. İstemci aktör, maliyet, katılım sayısı, süre veya sonuç belirleyemez.

| Yöntem / rota | Gövde veya yanıt |
| --- | --- |
| GET `/world/activity` | 36 bölgenin kaynak türleri, kapasite/doluluk, açık satış sayısı, vergi/kamu bütçesi, açık öneri ve kalan sonlu alım talepleri; 73 güncel bağlantı. Genel, kişisel stok/bakiye/hesap bilgisi içermez. |
| GET `/councils/:id` | Genel meclis, kamu bütçesi/hareketler ve son 20 öneri/açık oy; kişisel oy uygunluğu verilmez. |
| GET `/me/councils/:id` | Oturuma göre `isResident`, `canPropose`, her önerinin `canVote`/`myVote` alanları. |
| POST `/councils/:id/proposals` | `{kind:'market-tax',title,rateBps}` veya `{kind:'workshop-expansion',title}`; oran 0–1000 baz puan ve 100'ün katı; 201 `{characterId,proposalId}`. |
| POST `/civic-proposals/:id/votes` | `{choice:'yes'\|'no'\|'abstain'}`; açılış seçmen listesinde aktif karakter, tek değişmez oy; 200 `{characterId,proposalId}`. |
| POST `/councils/:id/contributions` | `{amount}` pozitif tam sayı metni; fiziksel konumu o yerleşimde olan karakter; 200 `{characterId,transactionId}`. |

Öneri başlığı 8–120 karakterdir. Mecliste tek açık oylama; süre 720 oyun saniyesi, 4× hızda üç gerçek dakikadır. İkamet hakkı olmayan öneri/oy 403; aktif oylama, kapanmış oy, kullanılmış oy, yetersiz bakiye veya seyahat engeli 409; bulunmayan kaynak 404 döner. Genel tamamla/zaman ilerlet endpoint'i yoktur. İşçi `civic:{scanned,enacted,rejected,blocked,failed,retried,skipped,hasMore}` raporu da döndürür. [Yetki, denge ve para sözleşmesi](CIVIC.md).

Pazar DTO'su `taxRateBps` de içerir. Alıcı brüt bedeli öder; satıcının payından satış anındaki oranla kesilir. Eski bitmiş satışa vergi yeniden uygulanmaz. Vergi ve kapasite kararları yalnız yerel çalışma meclisinin iki şablonudur; devlet egemenliği veya genel anayasa yetkisi vermez.

## M7 kuruluş rotaları

Güncel sağlık yanıtı milestone **11**'dir. Aşağıdaki rotalar aktif karakter ve oturum; POST'lar ayrıca Origin/CSRF, rate limit ve `Idempotency-Key` ister. Aktör oturumdan alınır; bilinmeyen alanlar reddedilir. Tutar pozitif tam sayı metnidir. [Üyelik ve kasa sözleşmesi](ORGANIZATIONS.md).

| Yöntem / rota | Gövde veya veri / yetki |
| --- | --- |
| GET `/organizations?q=...` | En fazla 50 genel özet, kendi üyeliklerin ve kendi geçerli davetlerin |
| GET `/organizations/:id` | Üyelere özel kasa, üyeler ve son 50 eylem; bekleyen davetler yalnız sahibine |
| POST `/organizations` | `{name,kind}`; `company`, `guild`, `association`; sıfır kasa; 201 `{characterId,organizationId}` |
| POST `/organizations/:id/invitations` | `{characterId}`; yalnız sahip; 201 `{characterId,organizationId,invitationId}` |
| POST `/organization-invitations/:id/accept` veya `/decline` | `{}`; yalnız davet edilen |
| POST `/organization-invitations/:id/revoke` | `{}`; yalnız kuruluş sahibi |
| POST `/organizations/:id/members/:characterId/role` | `{role}`; `steward` veya `member`; yalnız sahip |
| POST `/organizations/:id/members/:characterId/transfer` | `{}`; sahipliği aktif üyeye devret; eski sahip üye olur |
| POST `/organizations/:id/members/:characterId/remove` | `{}`; yalnız sahip; sahip çıkarılamaz |
| POST `/organizations/:id/members/:characterId/leave` | `{}`; yalnız kendi normal/yönetici üyeliği |
| POST `/organizations/:id/deposit` | `{amount}`; aktif üyenin kendi cüzdanından ortak kasaya |
| POST `/organizations/:id/payment` | `{recipientId,amount}`; sahip/yönetici, yalnız aktif üyeye |
| POST `/organizations/:id/close` | `{}`; yalnız sahip, kasa sıfır olmalı |

Başkasının kimliğini sorguya eklemek veri sahibini değiştirmez. Kuruluş mutasyonları seyahatteyken reddedilir. Yetki 403, bulunamayan kaynak 404; kapanmış kaynak, kapasite sınırı, yinelenen üyelik/davet veya çözülmemiş sahiplik 409'dur. Para komutları `{characterId,organizationId,transactionId}` döndürür. Kuruluş adına ürün/üretim/pazar komutu yoktur. Önceki modüllerin rotaları aşağıdadır.

JSON, `/api/v1` öneki. Hatalar `{ "error": { "code": "...", "message": "..." } }` biçimindedir. 400 doğrulama, 401 oturum/servis kimliği, 403 yetki/CSRF/Origin, 404 kaynak, 409 aktif karakter/işlem çakışması, 413 gövde limiti, 429 hız sınırıdır. SQL hata ayrıntıları dönmez. Yanıtlar `Cache-Control: no-store` taşır.

| Yöntem / rota | Amaç | Kimlik |
| --- | --- | --- |
| GET `/health` | DB erişimini de kontrol eden sağlık | Genel |
| GET `/world` | Dünya, saat, devlet, bölge, yerleşim DTO'ları | Genel |
| GET `/provinces/:id` | Komşular, yerleşim, kaynak türleri ve açık NPC kimlikleri | Genel |
| GET `/events?cursor=<uuid>&provinceId=<uuid>` | Yalnız genel olaylar, 20 kayıt ve `nextCursor` | Genel |
| POST `/auth/register` | `{name,email,password}` | Yalnız yerel adaptör |
| POST `/auth/login` | `{email,password}` | Yalnız yerel adaptör |
| GET `/auth/session` | Oturuma bağlı CSRF anahtarı | Oturum |
| POST `/auth/logout` | `{}`; yerel oturum iptali | Oturum + CSRF |
| GET `/me` | Hesap sahibinin profil ve aktif karakteri | Oturum |
| GET `/me/history` | Hesap sahibinin karakter geçmişi | Oturum |
| POST `/characters` | `{name,settlementId,startPath}` | Oturum + CSRF + işlem anahtarı |
| POST `/characters/:id/retire` | `{}`; malik + aktif karakter denetimi | Oturum + CSRF + işlem anahtarı |
| POST `/internal/simulation/run-due` | Checkpoint + sınırlı seyahat/üretim/NPC döngüsü | HMAC servis kimliği |
| POST `/internal/simulation/neon-trigger` | Checkpoint + sınırlı seyahat/üretim/NPC döngüsü | Yalnız Neon adaptöründeki doğrulanmış edge başlığı |

Yerel mutasyonlarda `Origin: http://localhost:5173`, `Content-Type: application/json`, `Cookie: aether_session=...` ve `X-CSRF-Token` gerekir. Karakter komutları `Idempotency-Key: <uuid>` taşır; aynı istek tekrarında aynı anahtar kullanılmalıdır. `startPath`: `citizen`, `independent`, `stateless`. İsim 3–40 Unicode harf/boşluk/kesme karakteridir. Parola 12–128 karakterdir. Bilinmeyen komut alanları reddedilir.

Neon modunda tarayıcı auth SDK'sı ile oturum açar; Better Auth JWT plugin'inin `/token` yanıtını `Authorization: Bearer <jwt>` olarak API'ye ekler. Oyun API'si Neon Auth çerezini doğrudan kabul etmez. Üretimde CORS tek `WEB_ORIGIN` ile sınırlandırılır.

Olay sayfalaması `(occurred_at,id)` sırasını kullanır; payload ve private olaylar dönmez. DB zamanları ISO UTC metinleridir. Oyun zamanı başlangıçtan geçen tam saniyedir; takvim yardımcıları bunu 365 günlük takvime çevirir.

Servis imzası: `hex(HMAC_SHA256(INTERNAL_SERVICE_SECRET, timestamp + "\n" + rawBody))`; başlıklar `X-Aether-Timestamp` (Unix milisaniye) ve `X-Aether-Signature`. Gövde veya zaman damgasındaki herhangi bir değişiklik imzayı geçersiz kılar. Sunucu zamanı kullanılır; istemci tur indeksi ya da oyun saati atayamaz.

## M2 ekonomi rotaları

Tüm rotalar oturum ve aktif karakter gerektirir. POST'lar ayrıca Origin/JSON, yerelde CSRF ve `Idempotency-Key` ister. Gönderen kimliği oturumun aktif karakterinden bulunur; istemci `senderId`, `balance` veya `playerId` atayamaz. Miktar/fiyat/tutar JSON'da pozitif, başında sıfır bulunmayan **metinlerdir**. Örnek: `"9007199254740993"`. Üst sınır 9223372036854775807'dir; emir toplamı da bu sınırı aşamaz. Kesir ve bilimsel gösterim reddedilir.

| Yöntem / rota | İstek veya yanıt |
| --- | --- |
| GET `/economy` | Yalnız kendi karakterinin bakiye, yerel stok ve son 50 para hareketi |
| GET `/economy/recipients?q=...` | İsim veya tam UUID ile en fazla 30 aktif alıcı; para/bakiye bilgisi içermez |
| POST `/economy/transfers` | `{recipientId,amount}`; aynı dünyadaki aktif karaktere para |
| POST `/economy/stock-transfers` | `{recipientId,itemId,quantity}`; aynı yerleşimde ürün |
| GET `/market` | Yerleşimdeki en eski 100 açık emir ve kendi son 50 emrin |
| POST `/market/orders` | `{itemId,quantity,unitPrice}`; gerçek stok rezerve edilir |
| POST `/market/orders/:id/buy` | `{}`; emrin tamamını alır; ödeme ve teslimat atomiktir |
| POST `/market/orders/:id/cancel` | `{}`; yalnız emrin sahibi; rezervasyonu çözer |

Ekonomi DTO'ları tüm tutar ve miktarları metin döndürür; frontend `Number` ile dönüştürmez. NPC alıcı/satıcılar `isNpc` ile etiketlidir. Para transferi yanıtındaki `transactionId` ledger transaction'ına, doğrudan ürün aktarımındaki aynı alan stok operasyonuna referanstır. Satış komutları `orderId` döndürür.

İş kuralları çakışmalarında 409: `INSUFFICIENT_FUNDS`, `INSUFFICIENT_STOCK`, `ORDER_CLOSED`, `LOCAL_DELIVERY_ONLY`, `INACTIVE_CHARACTER`, `AMOUNT_LIMIT`, `IDEMPOTENCY_CONFLICT`. Yabancı emri iptal 403; kendine aktarım/satın alma 400. Sonuç istemciye ulaşmamışsa aynı içerikle aynı işlem anahtarı tekrar kullanılmalıdır. Başarılı komutlar makbuzdan döner; başarısız transaction'ın makbuzu yazılmaz.

## M3 üretim rotaları

Bütün rotalar oturum ve aktif karakter gerektirir; mutasyonlar ekonomiyle aynı Origin/CSRF/idempotency korumasını kullanır. İstemci karakter, süre, sonuç, çıktı veya durum atayamaz. Bilinmeyen alanlar reddedilir.

| Yöntem / rota | İstek veya yanıt |
| --- | --- |
| GET `/production` | Kendi yerleşimindeki alanın doluluğu/kapasitesi; son tarif sürümleri, yerel ayrılabilir kaynak ve bir parti için uygunluk; kendi son 30 işi; `serverNow` ve `speed` |
| POST `/production/jobs` | `{siteId,recipeId,batches}`; `batches` 1–100 arasında kanonik pozitif tam sayı metni; 201 `{characterId,jobId}` |
| POST `/production/jobs/:id/cancel` | `{}`; yalnız kendi devam eden işi; 200 `{characterId,jobId}` |

İş DTO'su başlangıç/bitiş zamanlarını, tarif sürümünü, partiyle ölçeklenmiş girdi/çıktıları, durumu, deneme sayısını ve sonraki deneme zamanını içerir. Genel olay listesi üretimin özel olaylarını döndürmez. URL'ye başka karakter kimliği eklemek veri sahibini değiştirmez. Kaynak miktarı üretime uygun tek havuzda ayrılabilir miktardır; dünyanın tüm gizli kapasitesi açılmaz.

Ekonomi stok DTO'sundaki `reserved` satış, üretim girdileri ve M6 seyahat yükünü kapsar. `incoming` üretim çıktısı için ayrılan kapasitedir; `quantity` ve `available` değerlerine dahil değildir. Bütün stok miktarları JSON'da metindir. Tarif süresi oyun saniyesi, zaman damgaları ISO UTC'dir. Sayaç dolması sunucuda tamamlanma anlamına gelmez.

Önemli hatalar: 409 `PRODUCTION_ACTIVE`, `SITE_BUSY`, `TECHNOLOGY_REQUIRED`, `RESOURCE_DEPLETED`, `INSUFFICIENT_STOCK`, `OUTPUT_CAPACITY`, `PRODUCTION_CLOSED`; 403 `SKILL_REQUIRED` veya yabancı iş iptali; 404 `SITE_NOT_FOUND`, `RECIPE_NOT_FOUND`, `PRODUCTION_NOT_FOUND`. Genel tamamla/zaman ilerlet rotası yoktur. İç servisler gerçek sunucu saatiyle en fazla 25 işi tarar. [İşçi, hata ve rezervasyon sözleşmesi](PRODUCTION.md).

## M4 NPC faaliyetleri

Genel NPC adına komut verme veya karar audit'ini okuma rotası yoktur. NPC eylemleri mevcut domain komutlarıyla güvenilir işçide çalışır. İç döngü yanıtı üretim raporuna ek olarak `npcs: {scanned,applied,blocked,failed,idle,skipped,hasMore}` sayacı döndürür; varsayılan en fazla 10 NPC değerlendirilir. İstemci `npcId`, karar, tohum veya sunucu saati atayamaz.

Mevcut genel `GET /events?provinceId=<uuid>` doğrulanmış `npc.produce`, `npc.sell`, `npc.buy`, `npc.production.completed` faaliyetlerini de içerebilir. Bunlar olayın sade başlığı ve mevcut genel DTO alanlarıdır. Özel `npc.decision`, tohum, gözlem özeti, kişilik/hedef, bakiye ve envanter genel yanıta dahil değildir. Yerel hareketlilik paneli bu rotayı kullanır; ayrı bir gizli bilgi endpoint'i açılmaz. [NPC sözleşmesi](NPC.md).

## M5 ilk kazanç

GET `/work` oturumun aktif karakterinin yerel tedarik programını ve kendi son 10 teslimatını döndürür. POST `/work/orders/:id/deliver` yalnız `{quantity}` ("1"–"20") alır; ekonomiyle aynı Origin/CSRF/idempotency korumasını kullanır. Yanıt `{characterId,deliveryId,transactionId}`. Başka yerleşim 404; stok/talep/bütçe yetersizliği 409. Fiyat, ödeme, taraflar ve saat sunucuda belirlenir. Başka karakterin geçmişi sorgu alanıyla seçilemez. Para hareketinde `kind='procurement'` ve karşı taraf yerel tedarik bütçesidir. [Başlangıç finansmanı ve transaction sözleşmesi](WORK.md).

## M6 seyahat

Tüm rotalar oturum ve aktif karakter gerektirir. Mutasyonlar aynı Origin/CSRF/rate-limit/idempotency korumasını kullanır; saat, konum, aktör ve varış durumu istemciden alınmaz. Güncel sağlık yanıtı milestone 11'dir.

| Yöntem / rota | İstek veya yanıt |
| --- | --- |
| GET `/travel` | Kendi `locationId`, `homeId`, `serverNow`, `speed`, `canDepart`, `unavailableReason`, bağlantılı güncel `routes`, `active`, son 20 terminal `history`, tüm yerleşimlerdeki yalnız kendi pozitif `stores` |
| POST `/travel` | `{routeId,cargo?:[{itemId,quantity}]}`; quantity pozitif kanonik metin; en fazla 8 farklı ürün ve toplam 20 adet; 201 `{characterId,journeyId}` |
| POST `/travel/:id/cancel` | `{}`; yalnız kendi devam eden yolculuğu; 200 `{characterId,journeyId}` |

Rota türü `land`/`sea`; süre oyun saniyesi ve çizgi harita koordinatlarıdır. Yolculuk `travelling`, `arrived`, `cancelled`, `failed` olabilir. Başlangıç/varış/sonuç zamanı ISO UTC, yük ve depo miktarları metindir. `GET /me` karakteri fiziksel `settlementId` ve ilk ikamet `homeSettlementId` döndürür; vatandaşlık aynı kalır. Ekonomi ve çalışma sorguları fiziksel konumu kullanır.

409 `TRAVELLING`, `PRODUCTION_ACTIVE`, `ROUTE_UNAVAILABLE`, `INSUFFICIENT_STOCK`, `AMOUNT_LIMIT`, `JOURNEY_CLOSED`; 404 `JOURNEY_NOT_FOUND`; 403 yabancı yolculuk iptali. Eskimiş rota sürümüyle yeni kalkış reddedilir. Sorguya başka karakter kimliği eklemek veri sahibini değiştirmez. `travel.*` olayları özeldir. Genel tamamla/zaman ilerlet rotası yoktur. İç döngü `travel: {scanned,arrived,retried,failed,skipped,hasMore}` raporu da döndürür. [Tam işlem ve zaman sözleşmesi](TRAVEL.md).
