# Milestone 10 — vatandaşlık ve seçim kampanyaları

**30 Kasım 2026.** Vatansız/bağımsız karakterden vatandaşlığa, adaylığa, gerçek kampanya desteğine ve oya uzanan döngü tamamlandı. [Kurallar, süreler ve kapsam](PARTICIPATION.md).

## Teslim edilenler

- Sekiz devlette konuma bağlı, ücretsiz ve süreli vatandaşlık başvurusu; sunucuda kabul veya koşul reddi, iptal, kişisel başvuru geçmişi.
- Tek vatandaşlık, tek bekleyen başvuru; yolculuk/iptal edilmiş yolculuk ve emeklilik denetimi. İkamet, başlangıç yolu, para ve stok korunur.
- Şehir devletinin ilk vatandaşını kazanabilmesi; yeni vatandaşın yalnız sonraki seçimlere katılması ve kabul sonrası arayüz haklarının yenilenmesi.
- Adaylık döneminde gerçek süreli yerel toplantı; konum/süre/adaylık koşulları, iptal ve değişmez sonuç.
- Kişisel ve kuruluş sahibi tarafından açıklanan destek; seçmen üyelerin sabit snapshot'ı, kişi başına tek sayım ve sınırlı tercih etkisi.
- Kampanya/rol önceliğiyle hesaplanan NPC oyları; kaydedilmiş puan gerekçesi ve ekranda anlaşılır açıklama. İnsanların oyları doğrudan kendi seçimidir.
- Ortak oyuncu/NPC kampanya eylemleri; sınırlı işçiler, aynı checkpoint'te tekrar tarama, kesinti sonrası devam ve beşinci hata kapanışı.
- Gerçek komutlara bağlı başvuru ve kampanya panelleri; eski seçim ve ekonomik geçmiş korunur.

## Doğrulama

| Kontrol | Sonuç |
| --- | --- |
| Typecheck / lint | Geçti; sıfır lint uyarısı |
| Birim / React DOM | 166 test, 22 dosya |
| Gerçek PostgreSQL | 199 test, 10 dosya |
| Toplam | **365 otomatik test geçti** |
| Web / API build | Geçti; siyasi ekran ayrı yüklenir |
| Derlenmiş HTTP smoke | Geçti; dünya/özel başvuru-kampanya rotaları ve 401/404 sınırları |
| Muhasebe mutabakatı | Bakiye, defter, stok ve rezervasyon farkları 0 |
| Migration | 26/26 uygulanmış; checksum farkı 0 |
| Kaynak sır taraması / npm audit | Yerel sır eşleşmesi yok; 0 bağımlılık açığı |

Tam `npm run check` paketi geçti. Ardından ortak NPC kampanya eylemleri, konum/üye snapshot'ı ve ek testler için typecheck/lint, M10 PostgreSQL senaryoları, build ve smoke yeniden geçti. Güncel toplam üstteki tabloda verilmiştir. Eski modüllerin 184 PostgreSQL senaryosu da yeni şemayla geçti. Boş şemanın M10 → M9 → M8 → M7 → M6 → M5 → M4 → M3 → M2 dönüşü test edildi; yeni siyasi geçmiş varsa downgrade durur.

M10'un 15 PostgreSQL senaryosu; şehirde doğal vatandaşlık ve seçim açma, eşzamanlı tek kabul/başvuru, yerel bulunma ve tek vatandaşlık, yolculuk iptalinin sürekliliği bozması, emeklilik, geç katılan seçmen, kabul/olay hatasında geri alma ve yeniden bağlantı, destekli kampanyanın gerçek NPC oyu ve temsilci sonucunu değiştirmesi, iki kuruluştaki aynı üyelerin tek sayılması, kendi kendine puan üretmeme, yetkisiz kuruluş beyanı, iki tür işte beşinci hata, kayıt değişmezliği, bounded batch/checkpoint, ortak NPC eylemi, sahte üye snapshot'ı ve mahrem veri sınırlarını kapsar.

Dokuz yeni birim/DOM testi komut anahtarını, süre dolunca sunucu sonucunu beklemeyi, kabul sonrası hak yenilemeyi, gerçek toplantı/destek payload'larını, genel gözlemi, puan sınırını ve açıklamasını doğrular. Görsel masaüstü/mobil tarayıcı kontrolü yapılmadı; DOM testleri bu kontrolün yerine sayılmaz.

Ana dünyada yeni deneme hesabı/başvurusu/toplantısı/destek beyanı oluşturulmadı. Önceki bir yerel öneri ve bir kamu para hareketi korundu. Yeni seed; para, vatandaş veya NPC eklemez. Yerel web HTTP 200, API milestone 10 sağlıklı. Harici oyun dağıtımı, ücretli kaynak ve Ofisma değişikliği yoktur.

## Deneme

`http://localhost:5173` adresini yenile. Vatandaşlığın yoksa bulunduğun devletin **Devlet siyaseti → Vatandaşlığa başvur** düğmesini kullan. Başvuru boyunca aynı yerde kal; sayaç sonrası sunucu sonucu uygular. Vatandaş olduktan sonra yeni seçim açıp adaylığını sunabilirsin.

Adaylık döneminde **Yerel toplantı düzenle** veya **Destek açıkla** akışını kullan. Kuruluş sahibiysen **Destek adına** alanından kuruluşunu seçebilirsin. Oylar açıldığında NPC gerekçelerini ve oyları görebilirsin. Görev ve kamu bütçesi M9 kurallarıyla devam eder.

## Kalan sınırlar

Açık kabul ortak bir prototip şablonudur; devletin değiştirebildiği göçmenlik hukuku ve vatandaşlık değiştirme yoktur. Kuruluş desteğini sahibi açıklar; parti tüzüğü veya iç seçim sistemi değildir. NPC ekonomik işçisi henüz otomatik kampanya planlamaz; ortak eylemleri ve kampanyadan etkilenen oyları çalışır. Nüfus kohortları oy kullanmaz. Savaş, diplomasi, araştırma, sürekli talep/para politikası ve şirket adına üretim bu aşamada tamamlanmış sayılmaz.

Sonraki somut ekonomik adım: şirket adına stok/üretim/pazar ve kamu inşaatının gerçek malzeme/süre zinciri. Siyasi devamında devletin değiştirebildiği dar yasa şablonları ve NPC'nin sınırlı kamu bütçesi/kampanya kararları gerekir. M10 bu kapsamda durur.
