# Milestone 2 — ekonomi çekirdeği

**Tarih:** 24 Kasım 2026. **Kapsam:** M1 üzerine muhasebe, stok rezervasyonu, aktarım ve yerel pazar. Üretim/NPC karar motoru sonraki aşamadadır.

## Çalışan özellikler

- Karakter cüzdanı, sekiz ürünün yerleşime bağlı stokları ve özel para hareketi geçmişi.
- BIGINT para/stok, JSON'da ondalık tam sayı metinleri. 2^53 üzerindeki miktarlarda hassasiyet korunur.
- Dengeli, salt eklemeli para defteri ve stok günlüğü. Runtime rolü önbellek bakiyelerini/miktarlarını doğrudan değiştiremez.
- Aynı dünyada para transferi; aynı yerleşimde ürün aktarımı. Gönderen yalnız oturumun aktif karakteridir.
- Gerçek stoktan satış emri açma, rezervasyon, tam emir satın alma ve iptal.
- Satın almada para, ürün, rezervasyon, emir durumu, özel olay/outbox ve işlem makbuzunun tek transaction'da yazılması.
- Emeklilikte emirlerin kapatılması; servetin eski karakterde kalması ve yeni karaktere otomatik aktarılmaması.
- Hazine ve pazar arayüzü; alıcı arama, tam kimlikle bulma, NPC etiketleri, satış/alış onayı ve hata/tekrar akışı.
- Mutabakat komutu ve yalnız yerel owner erişimiyle çalışan, hesap başına tek seferlik geliştirme tahsisi.

Yeni karakter ve NPC cüzdanları/stokları sıfır başlar. Otomatik para veya kaynak üretimi, sonsuz NPC alıcısı, üretim ekranı veya sahte sipariş bulunmaz. `dev:grant` sayıları yalnızca açık geliştirici test verisidir; nihai başlangıç ödülü/denge kararı değildir. Mat renkler ve Alegreya/Ysabeau Office fontları korunmuştur; gradyan ve yanıp sönen işaret eklenmemiştir.

## Kontroller

| Kontrol | Sonuç |
| --- | --- |
| Typecheck | Geçti |
| ESLint | Geçti; sıfır uyarı |
| Birim/React DOM testleri | 74 test geçti, 8 dosya |
| Gerçek PostgreSQL entegrasyon testleri | 56 test geçti, 2 dosya |
| Web ve Node API build | Geçti |
| Derlenmiş API HTTP smoke | Geçti; dünya verileri, özel rota 401 ve web çıktısı |
| Ekonomi mutabakatı | Bakiye/defter/stok/rezervasyon farklarının tümü 0 |
| Bağımlılık güvenlik taraması | 0 açık |
| Migration dosya bütünlüğü | 5 uygulanmış migration; 0 checksum farkı |

**Toplam: 130 otomatik test.** `npm run check` bu adımları sırayla çalıştırır. M1 regresyon testleri de kapsamdadır; ana dünya test verisiyle doldurulmamıştır. Her PostgreSQL test dosyası ayrı `aether_test_<uuid>` DB'si oluşturup yalnız kendi DB'sini kaldırır.

Önemli senaryolar: aynı son ürüne iki alıcı, iptal/satın alma yarışı, zıt yönlü paralel para transferleri, 100 bakiyeden 10 eşzamanlı 30'luk ödeme, aynı anahtarın paralel tekrarı, yetersiz para/stok, rezerve malın tekrar satılamaması, işlem ortasında teslimat hatası sonrası ödemenin geri alınması, doğrudan runtime para/ürün basma girişimi, dengesiz veya negatif hesap yaratacak SQL hareketi, sonradan geçmişe ekleme/değiştirme, emeklilik ve yeniden karakter açarak tahsis tekrarı.

M2 geri alma SQL'i de yalnız silinebilir test DB'sinde çalıştırılmış; M1 karakterleri ve dünya tablolarının kaldığı doğrulanmıştır. Ana dünya geri alınmamış veya sıfırlanmamıştır.

## Yerel kullanım

Bu çalışma alanında migration, rol izinleri ve seed uygulanmıştır:

```powershell
npm run db:up
npm run dev
```

Oyun: `http://localhost:5173`. Kayıt/girişten sonra “Hazine ve pazar” açılır. Geliştirme denemesi için bir karakter oluşturup kendi kimliğiyle:

```powershell
npm run dev:grant -- --character=<karakter-uuid> --money=1000 --grain=20
```

Aynı yerleşimde iki ayrı hesapla yerel pazarda alım/satım denenebilir. Bu komut HTTP'ye açılmamıştır; production veya uzak DB'de çalışmaz. `npm run economy:reconcile` yalnız okunur mutabakat yapar.

## Doğrulama sınırları

- React testleri jsdom'dur; gerçek tarayıcıda görsel/mobil doğrulama sayılmaz. Browser host'u erişilemedi; yerel Chrome kontrolü kullanıcı etkinliği algılanınca durduruldu. Bu turda görsel kontrol tamamlanmadı.
- Canlı Neon kimlik bilgileri yoktur. Yeni domain kodu Neon'a bağlanmaz; mevcut SDK/adaptör yolu korunmuştur. Canlı bulut testi, dağıtım, ücretli kaynak veya GitHub push yapılmadı.
- Pazar emirleri tam dolumludur; vergi/komisyon, alış emri, kısmi dolum, otomatik eşleştirme ve lojistik yoktur. Liste sınırları: 100 açık emir, kendi son 50 emir/para hareketi.
- Kullanıcı kapasitesi/p95 ve uzun dönem ücretsiz kota ölçümü yapılmadı.

Sıradaki geliştirme: süreli üretim işleri, girdi rezervasyonu ve idempotent çıktı; ardından sınırlı bütçe/stokla aynı ekonomi kurallarını kullanan NPC kararları. M2'nin ayrıntılı sözleşmesi [ECONOMY.md](ECONOMY.md), rotaları [API.md](API.md) içindedir.
