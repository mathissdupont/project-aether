# Milestone 11 — şirket işletmesi ve malzemeli kamu inşaatı

**30 Kasım 2026.** Şirketin gerçek ortak deposu, üretimi, pazar işlemleri ve meclis onaylı kamu inşaatı çalışır. [Kurallar ve sınırlar](ENTERPRISE.md).

## Teslim edilenler

- Tam bir malikle kişi/şirket ayrımı; gerçek stok yatırma/çekme, üye/yönetici yetkileri ve özel depo günlüğü.
- Ortak tarif, kaynak, beceri ve alan kapasitesiyle şirket üretimi; gerçek karakter iş gücü, şirket girdileri/çıktıları, iptal ve emeklilik.
- Şirket kasasından alım, şirket deposundan satış; gerçek mal/para teslimatı, stok rezervasyonu, mevcut kamu satış vergisi.
- Şirket emirlerinin çalışan seyahati/emekliliğinden bağımsız kalması; şirket varlıkları ve açık işler çözülmeden kapanışın reddi.
- Mecliste kapalı atölye kararı; tek yerel şirket sözleşmesi, 10 odun/8 taş, 160 birim emanet bütçe ve üç gerçek dakika iş.
- Tamamlamada malzeme tüketimi, şirkete ödeme ve iki ek kamusal çalışma yeri; iptal/başarısızlıkta tam para/rezervasyon iadesi.
- Kişisel ödeme yapılamayan proje hesabı; gerçek çalışan için üretim/seyahat çakışma engeli, sonlandırma ve yeniden deneme.
- Kuruluşlar ve Yerel siyaset ekranlarında gerçek komutlara bağlı paneller; ortak muhasebe mutabakatında şirket/proje/kamu bağlantısı.

## Kontroller

| Kontrol | Sonuç |
| --- | --- |
| Typecheck / lint | Geçti; sıfır lint uyarısı |
| Birim / React DOM | 171 test, 23 dosya |
| Gerçek PostgreSQL | 210 test, 11 dosya |
| Toplam | **381 otomatik test geçti** |
| Web / API build ve derlenmiş HTTP smoke | Geçti |
| Bakiye / defter / stok / rezervasyon mutabakatı | Dört fark da 0 |
| Migration | 31/31 uygulanmış; checksum farkı 0 |
| Kaynak sır taraması / npm audit | Yerel sır eşleşmesi yok; 0 bağımlılık açığı |

Tam kontrol paketi `npm run check` ve ilave M11 kontrolleri çalıştırıldı. M11'in 11 PostgreSQL senaryosu şirket üretim/satış geliri, şirket kasasıyla alış, gerçek stok aktarımı, yetkisiz erişim, şirket satışında brüt/net/vergi, eşzamanlı son mal alımı, varlıklı kuruluş kapanışının reddi, gerçek toplama/taşıma/teslimatla kamu inşaatı, tek sözleşme/tek sonuç, emanet hesabının kötüye kullanılamaması, iptal iadesi, beşinci hata, atomik geri alma/yeniden bağlantı, çalışan emekliliği, HTTP oturum/CSRF/sıkı gövde ve geçmiş/downgrade korumasını kapsar.

Beş yeni DOM testi gerçek şirket depo/satış payload'larını, belirsiz ağ yanıtında aynı işlem anahtarını, üyenin harcama yetkisini, proje üstlenmeyi ve sayaç sonrası sunucuyu beklemeyi doğrular. Görsel masaüstü/mobil tarayıcı kontrolü yapılmadı; DOM testleri bunun yerine sayılmaz.

Eski 365 test yeni şemayla korunur. Boş şemanın M11 → M10 → M9 → M8 → M7 → M6 → M5 → M4 → M3 → M2 fiziksel dönüşü test edildi. Ana dünyada rollback, sıfırlama veya test şirketi/projesi açılmadı. Önceki bir yerel öneri ve bir kamu para hareketi korunmuştur. Seed mevcut şirketler için yalnız eksik sıfır stok satırlarını ekler; para, NPC veya kaynak eklemez.

Yerel oyun HTTP 200, API milestone 11 sağlıklı. Harici oyun dağıtımı, ücretli kaynak ve Ofisma değişikliği yoktur. Kaynak mevcut GitHub deposuna güncellenir; oyun sunucusu yayımlanmaz.

## Deneme

`http://localhost:5173` adresini yenile. **Kuruluşlar → şirket kaydı → Şirket üretimi ve pazarını aç**. Merkez yerleşiminde şirket adına toplayıp satışa koyabilir, şirket kasasına katkıyla pazardan şirket için alım yapabilirsin. Şirket üretimi için ayrıca yapay geliştirme tahsisi gerekmez.

**Yerel siyaset → Öneri sun → Kapalı atölye inşa et** ile öneri açıp oy ver. Kabulden sonra **Kamu inşaatlarını aç** üzerinden şirketin işi üstlensin. Şirket deposunda malzemeler, mecliste gerçek 160 birim olmalıdır. İnşaat tamamlanana kadar çalışanı seyahate veya başka üretime gönderemezsin. Süre sonunda sunucu malzemeyi tüketir, şirketi öder ve kapasiteyi artırır.

## Sınırlar

Tek şirket merkezi, tek kapalı atölye ve sabit sözleşme şablonu vardır. Hisse, maaş sözleşmesi, tesis mülkiyeti, şirket adına doğrudan kervan, ihale pazarlığı ve NPC'nin otomatik şirket/inşaat yönetimi eklenmedi. Basit açık alan büyütmesi eski ayrı seçenek olarak korunur. Pazar talebi ve kamu geliri sonsuz değildir; tam ekonomi dengesi veya beta tamamlanmış sayılmaz. Savaş, diplomasi, araştırma ve genel hukuk motoru sonraki aşamalardır.
