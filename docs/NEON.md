# Neon hazırlığı ve doğrulama

24 Kasım 2026'da resmî dokümantasyon ve kurulu paketlerin TypeScript bildirimleri kontrol edildi. Canlı Neon hesabına bağlanılmadı; proje, kaynak, trigger veya dağıtım oluşturulmadı.

## Doğrulanan sözleşmeler

- `@neon/config@1.14.6`: `defineConfig` gerçek import yolu `@neon/config/v1`; `functions.<slug>.source` ve `triggers` alanları. [Başlangıç](https://neon.com/docs/compute/functions/get-started)
- `@neon/functions@0.11.0`: modül düzeyindeki `pg.Pool` için `attachDatabasePool(pool)`; Hono uygulaması doğrudan default export. Functions uzun ömürlü Node compute kullanır; burada edge odaklı `@neondatabase/serverless` yerine `pg` seçildi. [Functions rehberi](https://neon.com/docs/compute/functions/get-started)
- `@neon/auth@0.8.2`: `createAuthClient(url)`, `signUp.email`, `signIn.email`, `getSession`, `signOut`. Oyun istekleri için JWT, Better Auth `/token` endpoint'inden alınır. Herhangi bir uydurma `auth.getJWTToken()` çağrısı yapılmaz. [SDK](https://neon.com/docs/reference/javascript-sdk), [JWT plugin](https://www.better-auth.com/docs/plugins/jwt)
- Doğrulama `jose` ile JWKS, EdDSA, issuer/subject/iat/exp üzerinden yapılır; yanlış imza, süre sonu, yanlış issuer ve anonim JWT yerelde kriptografik olarak test edilmiştir. [Function auth](https://neon.com/docs/compute/functions/authentication)
- `schedule` UTC cron, `functionPath` ve edge tarafından korunan `X-Neon-Trigger-Invocation-Id`. Normal Node adaptörü bu başlığa güvenmez. [Trigger sözleşmesi](https://neon.com/docs/compute/functions/triggers/overview)
- Drizzle `node-postgres` sürücüsü gerçek PostgreSQL transaction'larını kullanır. [Drizzle bağlantısı](https://orm.drizzle.team/docs/connect-neon)

## Daha sonra kullanıcı onayıyla yapılacak kurulum

1. Uygun ücretsiz Neon projesi/bölgesi seçilir; güncel ücretsiz plan ve bölgesel erişim tekrar kontrol edilir. M1 kota veya SLA garantisi vermez.
2. Owner/direct bağlantı yalnız migration ve seed için `DATABASE_URL_UNPOOLED` olarak saklanır. Runtime için ayrı `aether_app` rolü oluşturulur; `db/runtime-grants.sql` uygulanır. Neon rol oluşturma yöntemi/izinleri hesaba göre doğrulanır; yerel `db:roles` bulut bağlantısını reddeder.
3. Runtime havuzlu bağlantısı `AETHER_DATABASE_URL` olarak, `sslmode=require` ile Function ortamına konur. Sertifika doğrulaması kapatılmaz. `DATABASE_URL` platform tarafından enjekte edilir; uygulama üretimde ayrıca kısıtlı runtime URL'sini zorunlu tutar.
4. Managed Better Auth etkinleştirilir. İzin verilen web origin/callback, e-posta doğrulama ve gerekirse kayıt politikası konsolda ayarlanır. `NEON_AUTH_BASE_URL` ve `NEON_AUTH_JWKS_URL` runtime enjeksiyonu hesaptan doğrulanır.
5. Frontend: `VITE_AUTH_MODE=neon`, `VITE_NEON_AUTH_URL=<auth URL>`, `VITE_API_URL=<function URL>`. Bu üçü herkese açık endpoint/ayar değerleridir; DB URL'si veya servis sırrı değildir.
6. Function: `NODE_ENV=production`, `AUTH_MODE=neon`, `WEB_ORIGIN=<exact HTTPS frontend origin>`, güçlü `INTERNAL_SERVICE_SECRET`, kısıtlı `AETHER_DATABASE_URL`. `neon.ts` gerçek SDK tipleriyle derlenir. Trigger **disabled** hazırlanmıştır; M1 için ücret/kota tüketen sürekli bir iş açılmaz.
7. Onay sonrasında CLI proje bağlantısı, plan incelemesi, migration, seed ve dağıtım yapılır. Bu repo hiçbir script'te otomatik `neon deploy`, kaynak oluşturma veya GitHub push çalıştırmaz.
8. Gerçek tarayıcıda kayıt, giriş, JWT yenileme, CORS, e-posta doğrulama, logout ve karakter akışı denenir. Ağ/CU/invocation maliyeti ölçülür. Trigger kullanılacaksa ancak bu doğrulama ardından açılır.

`infra/cloudflare/_headers` statik yayın için temel başlık hazırlığıdır. Canlı API/Auth origin'leri bilinmeden CSP allowlist'i uydurulmadı. Dağıtım öncesi bunlara göre CSP, en az yetkili rol, bağımsız yedek ve restore denemesi tamamlanmalıdır.
