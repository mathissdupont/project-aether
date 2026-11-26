# Milestone 4 — NPC ekonomik döngüsü ve yerel hareketlilik

**Tarih:** 24 Kasım 2026. **Durum:** Tamamlandı. M3 üretim ve harita v2 üzerine gerçek, sınırlı NPC üretim/pazar davranışı eklenmiştir. Araştırma/siyaset/savaş veya seyahat sistemi bu turda başlatılmamıştır.

## Çalışan kapsam

- Mevcut 50 NPC korunur; 12 çiftçi/zanaatkâr ve 6 tüccar ekonomik karar alır. Diğer 32 rol için uygulanmamış davranış taklit edilmez.
- NPC üretim, satış ve satın alma işlemleri oyuncuyla aynı doğrulanmış domain eylemlerini kullanır. Gerçek girdi, sonlu kaynak, stok, bakiye, beceri, teknoloji ve çalışma yeri gerekir.
- Saf deterministik karar; dünya/tick/NPC/sıra/sürüm tohumu, gözlem özeti, sonuç ve değişmez audit/özel olay.
- Sonlu stok hedefleri, iki açık emir hedefi, üç birimlik emirler ve en fazla kasanın dörtte biri/20 birim satın alma bütçesi.
- NPC başına kilitli transaction, savepoint, kalıcı sonraki karar saati, çift işçiye karşı tek sonuç ve hata halinde atomik geri alma.
- Döngü önce en fazla 25 üretim, sonra en fazla 10 NPC işler. Uzun kesintide geçmiş her turdan yeniden mal çıkarılmaz.
- Harita bölge panelinde gerçek genel olaylardan “Yerel hareketlilik”; 15 saniyelik okuma, elle yenileme, boş/hata durumları ve eski bölge yanıtlarına karşı koruma.
- Dünya kroniğinde NPC etiketleri ve pazarda mevcut NPC rozetleri. Mat tasarım, özel fontlar ve harita v2 korunur.
- Mutabakat, stok/para yanında NPC karar sırasını ve uygulanmış kararların gerçek üretim/pazar referanslarını da denetler.

Yerel işçi etkinleştirildi. Kontrol anında 50 NPC'nin tamamı değerlendirilmiş, 18 ekonomik eylem uygulanmış, 14 üretim normal süre sonunda tamamlanmış ve karar hatası sayısı 0 bulunmuştur. Bunlar test verisi veya saati ileri alınmış sonuçlar değildir; normal yerel dünyanın gerçek kayıtlarıdır. Sayılar sunucu açık kaldıkça değişir.

## Doğrulama

| Kontrol | Sonuç |
| --- | --- |
| Typecheck | Geçti |
| ESLint | Geçti, sıfır uyarı |
| Birim/React DOM | 110 test, 12 dosya geçti |
| Gerçek PostgreSQL | 103 test, 4 dosya geçti |
| Web/API build | Geçti |
| Derlenmiş API HTTP smoke | Geçti |
| Mutabakat | Dört fark sayacı da 0 |
| `npm audit` | 0 açık |
| Migration checksum | 11 uygulanmış dosya, 0 fark |
| Yerel HTTP | Web/API sağlıklı, milestone 4; genel yerel olaylarda özel audit yok |

**Toplam 213 otomatik test.** Son `npm run check` bütün adımları birlikte başarıyla tamamladı. Ekonomik testler ayrı, silinebilir yerel PostgreSQL DB'lerinde çalışır. Ana dünyaya test hesabı, test tahsisi veya enjekte edilmiş başarısızlık eklenmedi.

Yeni testler: deterministik seed/karar; rol sınırları; sıfır para; gerçek üretim ve satış; bütçeli atomik alış; alan/beceri/teknoloji/kaynak sınırları; sekiz işçinin aynı NPC'ye yarışı; restart ve sonraki karar saati; bounded backlog; eski checkpoint'te NPC çalışması; gerçek oyuncu/inaktif NPC reddi; başka karakterin özel verisinden etkilenmeme; genel olayların audit'i gizlemesi; olay yazımı başarısızlığında ekonomik işlemin geri alınması; uydurma audit ve bağımsız schedule güncellemesinin reddi; owner tarafından bozulan sayacın salt okunur mutabakatla bulunması; append-only tarih; boş/geçmişli fiziksel downgrade güvenliği. UI testleri gerçek API sonucunu gösterme, altı kayıt sınırı, önceki bölgeden geç yanıt ve hata/tekrar akışını doğrular.

M4 boş geçmiş rollback'i geçici M2/M3 geri alma testinde, geçmiş varken durması da ayrı NPC testinde sınandı. Ana dünya geri alınmadı.

## Yerel kullanım ve sınırlar

```powershell
npm run db:up
npm run dev
```

Bu çalışma alanında migration ve roller hazır, geliştirme sunucusu açıktır. `http://localhost:5173` adresini yenileyin. Haritada **Sarnıç** gibi ekonomik NPC bulunan bir bölge seçip **Yerel hareketlilik** bölümünü açın. Üretim normal sürede tamamlanır; satış emri sonraki NPC kararında oluşabilir. Kendi ikametinizin pazarı “Hazine ve pazar → Yerel pazar” altındadır. Tek bir gerçek zamanlı sınırlı döngü için `npm run simulation:run` kullanılabilir.

NPC/yeni karakter parası sıfırdır. Para yaratma/kamu bütçesi politikası hâlâ ayrı bir tasarım kararıdır; satış veya gerçek transfer geliri olmadan NPC alış yapamaz. `dev:grant` açık yerel test aracı olarak kalır; dünyaya otomatik veya gizli para verilmez. Normal başlangıç para akışı tamamlanmış gibi sunulmaz.

Bu turda gerçek tarayıcıda görsel/mobil yerleşim doğrulanmadı; UI testleri jsdom'dur. Canlı Neon bilgileri yoktur, kapalı trigger açılmamıştır. Üretim yükü/p95 ve bulut ücretsiz kota tüketimi ölçülmedi. Dağıtım, ücretli kaynak veya GitHub push yapılmadı. Ofisma dosyaları değiştirilmedi.

Sonraki ayrı geliştirme konusu başlangıç ekonomisinin para kaynağı/dolaşımı ve ardından süreli seyahat/lojistik olabilir. Bu tur burada durur. Ayrıntılar: [NPC sözleşmesi](NPC.md), [API](API.md), [mimari](ARCHITECTURE.md).
