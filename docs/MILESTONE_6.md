# Milestone 6 — seyahat ve bölgeler arası ticaret

**Tarih:** 25 Kasım 2026. **Durum:** Tamamlandı. Karakter, yanında gerçek yük taşıyarak bağlantılı yerleşimlere süreli seyahat edebilir; varışta hedefin üretimini, sonlu alım programını ve gerçek pazarını kullanabilir.

## Çalışan değişiklikler

- 71 kara yolu ve 2 tekne geçişiyle bütün 36 yerleşime erişim.
- Harita panelinde hedef/yük seçimi, gerçek komutlar, sayaç, iptal, son yolculuklar ve diğer yerleşimlerde kalan kişisel mallar.
- Haritada rota önizlemesi, mevcut yerleşim ve tahmini yolculuk konumu; gradyan veya yanıp sönen işaret yok.
- Kalıcı ikamet ve vatandaşlıktan ayrı fiziksel konum; varışta yerel ekonomi ekranının eski stok ve pazar verilerini bırakması.
- En fazla 20 adetlik gerçek yükün ayrılması; atomik, dengeli stok günlüğüyle varış deposuna aktarılması.
- Açık satışların kalkışta kapanması; seyahatte ekonomik işlem yasağı; çalışan üretimin kalkışı engellemesi.
- Emeklilik/iptal, tek aktif yolculuk, makbuzla tekrar güvenliği, kesinti sonrası devam, sınırlı işçi ve beş denemelik hata çözümü.
- Üretim ve tedarik geçmişinin sonraki konum değişiklikleriyle bozulmaması; konum/taşıma için ilave veritabanı korumaları.

Kod: `packages/domain/src/travel.ts`, `packages/shared/src/travel.ts`, `apps/web/src/TravelPanel.tsx`, `db/seeds/travel.ts`. Şema ve izinler mevcut modüllere eklenmiştir; Neon'a özel domain bağımlılığı eklenmemiştir. Ayrıntılı sözleşme: [TRAVEL.md](TRAVEL.md).

## Doğrulama

Son `npm run check` başarıyla tamamlandı. M6 PostgreSQL dosyası 17 senaryo içerir; eski modüllerin regresyonları da pakete dahildir.

| Kontrol | Sonuç |
| --- | --- |
| Typecheck ve ESLint | Geçti; sıfır lint uyarısı |
| Birim/React DOM | 130 test / 15 dosya geçti |
| Gerçek PostgreSQL | 137 test / 6 dosya geçti |
| Web ve Node build | Geçti |
| Derlenmiş API smoke | Geçti; seyahat dahil özel rotalar 401 |
| Para, stok ve rezervasyon mutabakatı | Dört fark sayacı da 0 |
| Migration bütünlüğü | 17 / 17 uygulandı; checksum farkı 0 |
| Bağımlılık taraması | 0 açık |

**Toplam 267 otomatik test geçti.**

Yeni senaryolar; erken varış reddi, tek seferlik yük aktarımı, varış sonrası üretim/teslimat/pazar alışverişi ve geri dönüş, değişmeyen vatandaşlık/ikamet, paralel makbuzlar, çift kalkış, iptal/varış yarışı, üretim ve ekonomik işlem engelleri, yetki/CSRF/alan enjeksiyonu, özel geçmiş, emeklilik, transaction geri alma, yeniden bağlantı, beşinci hatada yük çözümü, sınırlı batch ve değişmez SQL geçmişini kapsar. Coğrafya testi yol segmentlerinin deniz/göl sınırını geçmediğini; DOM testleri gerçek payload, hata tekrarı, sayaçta sunucu bekleme ve yeni konumdaki pazarın yeniden yüklenmesini kontrol eder.

Yerel kurulumda 17 migration uygulandı; dosya/hash farkı 0, eksik ikamet 0. Güncel rota sürümünde 73 bağlantı var. Ana dünyada test yolculuğu veya test hesabı oluşturulmadı. `npm audit`: 0 açık. Mevcut dünya, sonlu bütçeler ve günlükler korunmuştur.

Gerçek tarayıcı/Windows kontrol bağlantısı `native pipe is unavailable` hatası verdi. Masaüstü/mobil görsel doğrulama tamamlanmadı; DOM testleri ekran görüntüsü yerine sunulmaz. Neon SDK veya auth akışı değiştirilmedi; canlı Neon testi, dağıtım, ücretli kaynak açma ve GitHub push yapılmadı. Ofisma dosyalarına dokunulmadı.

## Deneme ve sınır

**http://localhost:5173** açık. Giriş ve karakterden sonra **Dünya atlası → Seyahat ve yük** panelinde hedef seçin. İsterseniz üretmiş olduğunuz mallardan yük girin; **Yola çık** deyin. Varış sunucuda tamamlanınca konum değişir; **Üret**, **Gelir kazan** ve **Pazara git** hedefte çalışır. Götürülmeyen mallar eski yerde kalır. Bu çalışma alanında ek ayar gerekmez; yeniden başlatmak için `npm run db:up` ve `npm run dev` yeterlidir.

Seyahat ücretsiz başlangıç prototipidir; gemi sahipliği, gümrük, ücret politikası, savaş/sınır engeli, otomatik çok duraklı taşıma, NPC yolculuğu ve bina olarak ambar yönetimi eklenmemiştir. İptal, yükü çıkışta serbest bırakır; ayrı dönüş süresi yoktur. Yerel işçi dakikalık olduğu için sayaç dolduktan sonra sunucu taraması beklenebilir. Uzun vadeli para politikası ve devlet kurumları sonraki ayrı kapsamdır. Önerilen sonraki adım, üretim ve ticaretteki ortak stok/bütçeyi kullanacak şirket/kurum sahipliği ve yetki modelidir. M6 burada durur.
