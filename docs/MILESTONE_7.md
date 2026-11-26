# Milestone 7 — kuruluşlar ve kaynak deposu

**Tarih:** 26 Kasım 2026. Kapsam: gerçek şirket/lonca/dernek üyeliği ve ortak kasa; kaynak kodunu kişisel verilerden ayırıp public GitHub deposuna hazırlama.

## Çalışan davranış

- Ana gezinmede **Kuruluşlar**: açılış, kendi kuruluşların, aramalı rehber, gelen davetler, üyeler, kasa ve işlem geçmişi.
- Oyuncu arayıp yedi günlük davet gönderme; kabul/ret/geri çekme; sahip, yönetici ve üye yetkileri.
- Kişisel paradan ortak kasaya katkı; yetkili rolün aktif üyeye gerçek ödeme yapması; kişisel para geçmişinde kuruluş adı.
- Onay ekranıyla sahiplik devri ve üyelik sonlandırma; kendi üyeliğinden ayrılma; boş kasalı kuruluşu kapatma.
- Emeklilikte sahip kuruluşu çözme zorunluluğu; normal üyeliklerin kapanması; yeni karaktere otomatik üyelik/varlık verilmemesi.
- Sunucu auth/Origin/CSRF/rate limit/Zod/yetki/idempotency; sıralı kilitler ve dengeli, değişmez para/eylem geçmişi.
- Güncel 19 migration, ayrı runtime izinleri ve kuruluşları kapsayan mutabakat; geçmiş varsa fiziksel geri almanın reddi.
- Public kaynak kontrolü, dışlanan yerel/sır dosyaları, migration byte bütünlüğü için Git attribute ve CI'da salt okuma izni.

Kuruluşlar şirketler için ortak para ve üyelik temelidir. Ortak ürün stoku, kuruluş üretimi/hisseleri, seçim ve hukuk ekranı eklenmedi. Ayrıntılı UI tasarımı bu aşamanın dışında tutuldu. Tam sözleşme [ORGANIZATIONS.md](ORGANIZATIONS.md).

## Doğrulama kapsamı

Sonuç: **293 test** — 138 birim/DOM (16 dosya), 155 PostgreSQL (7 dosya) geçti. `npm run check` bütün backend/regresyon, build, smoke ve mutabakatı geçti. Sonraki yalnız frontend yükleme ayrıştırması sonrası typecheck, lint, tüm birim testleri, build ve derlenmiş smoke tekrar geçti. Kuruluş modülü ayrı yüklenir; ana JS 453,39 kB, kuruluş parçası 94,76 kB'dir; 500 kB build uyarısı giderildi.

19 / 19 migration uygulandı; checksum farkı 0. Mutabakatta dört fark sayacı da 0. `npm audit`: 0 açık. Yerel web HTTP 200, API milestone 7 sağlıklı; kuruluş rotası anonim isteğe 401 veriyor. Public kaynak taraması geçti. Boş şemada M7 → M6 → M5 → M4 → M3 → M2 geri dönüş zinciri de sınandı. Tarayıcı erişim host'u kullanılamadığı için gerçek masaüstü/mobil görsel kontrolü tamamlanmadı; DOM sonuçları görsel test sayılmaz.

M7'nin 17 gerçek PostgreSQL senaryosu; sıfırdan açılışta para basılmaması, davet rızası ve tek kabul, gerçek üretim/teslimattan kazanılan parayla ortak kasa/ödeme, rol reddi ve anında yetki kaybı, sahiplik devri, paralel son bakiye yarışı, makbuz tekrarı, üyelik dönemleri, davet ret/geri çekme/süre sınırı, emeklilik/yeni karakter, kapanış, giriş/CSRF/strict alan/miktar/ad doğrulaması, özel veri filtresi, seyahat engeli, son olayda hata sonrası rollback, sahte kasa transferinin reddi ve değişmez geçmişi kontrol eder.

Yeni 7 React DOM senaryosu; ziyaretçi kapısı, gerçek açılış/katkı/ödeme payload'ları, ağ hatasında aynı anahtar, role göre kontroller, sahiplik devri onayı, davet kabulü ve sahte kasa göstermeyen okunabilir hata durumunu doğrular. Eski bütün harita, seyahat, ekonomi, üretim, NPC, auth ve karakter testleri korunur.

Ana dünyada test kuruluşu/üyelik/para oluşturulmadı. PostgreSQL testleri silinebilir ayrı yerel veritabanlarında çalışır. Kullanıcı `.env` veya veritabanı verisi GitHub'a kaynak koduyla birlikte gönderilmez. `npm run repo:check` aday dosyaları yerel kimlik bilgileriyle ve belirli anahtar kalıplarıyla karşılaştırır; bu sınırlı kaynak taraması bütün olası sır türleri için garanti değildir.

## Kullanım ve devam

`http://localhost:5173` → giriş/karakter → **Kuruluşlar**. Kuruluş açıp gerçek ilk kazancından kasaya katkı yapabilir, başka oyuncuyu arayıp davet edebilir ve kabulden sonra yetki/ödeme paylaşabilirsin. Yeni kurulum README komutlarını kullanır; mevcut yerel kurulumda migration/izinler uygulandı.

Public GitHub deposu yalnız kaynak ve CI içindir; oyun sunucusu veya Neon veritabanını otomatik yayımlamaz. UI'ın görsel detayları ile şirket adına üretim/pazar/ortak ürün sahipliği sonraki geliştirme adımlarıdır. Savaş, devlet hukuku ve diplomasi hâlâ ayrı kapsamdır.

İlk GitHub Linux koşusunda 291 testin doğrulamaları geçti, fakat `pg.Pool.end()` sonrası soket kapanışı tamamlanmadan `DROP DATABASE ... WITH (FORCE)` çağrısı bir 57P01 hatasına neden oldu. Ortak test temizliği artık yalnız doğrulanmış yerel test DB adlarında sunucunun sıfır bağlantı görmesini bekler; zorla bağlantı sonlandırmaz. Gerçek açık soketle gecikmeli kapanış regresyonu eklendi. Ayrıca yeni davette diğer oyunculara ait süresi dolmuş davetler sonuçlandırılır; eski davetler kapasiteyi kilitlemez.
