# Milestone 1 uygulama ve doğrulama raporu

**Tarih:** 24 Kasım 2026. **Durum:** M1 kodu ve yerel otomatik doğrulaması tamamlandı; gerçek tarayıcıdaki görsel kontrol ve canlı Neon hesabı testi tamamlanmadı.

## Uygulanan kapsam

React/Vite/TypeScript/Tailwind arayüzü, Hono API, PostgreSQL/Drizzle, SQL migration'lar, yerel Docker ortamı, kayıt/giriş/oturum, tek aktif karakter, üç başlangıç yolu, emeklilik ve hesap geçmişi uygulanmıştır. Sunucu doğrulaması ve DB kilidi/indeksi birlikte kullanılır. Aynı komutun tekrarı ikinci karakter veya ikinci olay üretmez.

36 etkileşimli bölge ve 85 kara bağlantısı, 4 köklü devletin 20 bölgesi, 4 şehir devletinin 4 bölgesi, 12 nüfuslu yerel topluluk ve 50 açık etiketli NPC deterministik seed ile kaydedilmiştir. Üç yerleşim türü, nüfus kohortları ve başlangıç kaynak türleri bulunur. Egemenlik/kontrol/iddia ayrı tutulur. Harita arama, klavye seçimi, zoom, sürükleme ve siyasi/arazi görünümü içerir.

4× takvim kalıcı UTC başlangıçtan hesaplanır. 15 dakikalık dispatcher yalnız M1 checkpoint'i yazar; aynı turu tekrar yazmaz. Dünya kroniği private olayları filtreler, sayfalanır ve salt eklemeli geçmiş/outbox altyapısına dayanır. Ekonomi, NPC kararları, savaş ve hukuk ekranları/motorları eklenmemiştir.

Görsel yaklaşım mat atlas renkleri ve sade oyun panelleridir. Gradyan/yanıp sönen nokta yoktur. Fontlar Alegreya ve Ysabeau Office; yerel npm font varlıklarıdır.

## Gerçekleştirilen kontroller

| Kontrol | Sonuç |
| --- | --- |
| `npm run typecheck` | Geçti |
| `npm run lint` | Geçti; sıfır uyarı |
| `npm test` | 47 test geçti; 6 dosya |
| `npm run test:integration` | 28 test geçti; gerçek PostgreSQL, ayrı geçici DB |
| `npm run build` | Web ve Node API build'i geçti |
| `npm run test:smoke` | Derlenmiş API'nin gerçek HTTP, yetki ve web çıktı kontrolü geçti |
| `npm audit --audit-level=moderate` | 0 güvenlik açığı |
| Yerel HTTP | Web 200; derlenmiş API health=ok, 36 bölge/8 devlet/36 yerleşim/4× |
| Neon web derleme yolu | Neon auth açıkken de Vite bundle üretildi; gerçek Auth isteği yapılmadı |
| Neon policy/Functions SDK | Kurulu SDK şema doğrulaması ve gerçek export kontrolü geçti |

75 otomatik test; bunların 6'sı React arayüz davranışını jsdom üzerinde sınar. Kriptografik testler yanlış imza/issuer, süresi dolmuş ve anonim JWT'yi reddeder. PostgreSQL testleri paralel karakter komutları, DB kısmi unique indeksi, idempotency, outbox, CSRF/Origin, logout, başlangıç vatandaşlığı, yetkisiz emeklilik, seed tekrarı, farklı dünyaya yerleşim denemesi, kısıtlı runtime rolü, özel olay filtreleme, gerçek sayfalama, append-only geçmiş ve yeniden bağlantıda kalıcılığı kapsar.

24 saatlik hızlandırılmış test 96 adet 15 dakikalık zaman dilimini ve tekrarlarını doğrular. Bu sonuç, henüz bulunmayan ekonomi/savaş/NPC motorunun yük testi değildir. Eşzamanlı kullanıcı kapasitesi veya ücretsiz bulut kotası için performans garantisi çıkarılmaz.

## Açık doğrulama sınırları

- Tarayıcı erişim host'u kullanılamadı; yerel Chrome üzerinden kontrol denemesinde Windows masaüstü kilitliydi. Bu nedenle gerçek tarayıcıda görsel kalite, mobil kırılımlar, sürükleme ve form etkileşimleri görsel olarak doğrulanamadı. DOM testleri bunların yerine geçmez.
- Neon Functions, trigger ve Managed Better Auth bağlantı bilgileri yoktur. Resmî belgeler, kurulu SDK tipleri, policy doğrulaması, Neon modunda frontend build'i ve yerel JWT testleri kullanıldı. Canlı bulut uçtan uca çalışması iddia edilmez.
- CI dosyası eklendi; GitHub'a push ve GitHub Actions çalıştırması yapılmadı. Aynı kontrol komutları yerelde çalıştırıldı.
- Yerel auth geliştirme içindir; üretimde kapalıdır. E-posta doğrulama/sıfırlama için canlı Neon yapılandırması gerekir.

## Gerekli ayarlar ve sonraki adım

Yerel `.env` rastgele parolalarla oluşturulmuştur; DB yalnız `127.0.0.1:54329` üzerinde açılır. Kurulu çalışma alanını başlatma: `npm run db:up`, ardından `npm run dev`; oyun `http://localhost:5173`. Mevcut kullanıcı hesabı oluşturulmamıştır; arayüzden kayıt olun.

Neon için owner/direct migration bağlantısı, ayrı kısıtlı runtime rolü, `AETHER_DATABASE_URL`, Auth/JWKS adresleri, web origin'i ve frontend Neon değişkenleri gerekir. Ayrıntılar [NEON.md](NEON.md) ve [.env.example](../.env.example) içindedir. Hiçbir harici dağıtım, ücretli kaynak veya GitHub push yapılmadı.

M1 sonunda geliştirme durdurulur. M2 için önerilen sıradaki iş: tam sayı para birimleri ve dengeli muhasebe defteriyle stok/transfer çekirdeği; paralel işlemlerde negatif bakiye ve çift harcama testleri. Bu modüller M1'e eklenmemiştir.
