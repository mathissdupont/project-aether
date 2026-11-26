# Milestone 5 — oynanabilir ilk kazanç

**Tarih:** 24 Kasım 2026. **Durum:** Tamamlandı. Hedef, sıfır parayla başlayan karakterin geliştirme komutu olmadan üretim yapıp gelir kazanabilmesi ve yerel pazarda işlem yapabilmesidir.

## Görünen sonuç

- Haritada belirgin “Oynamaya başla”, “Gelir kazan”, “Üret”, “Pazara git” girişleri.
- Karakter oluşturma ve mevcut karakterle giriş sonrasında doğrudan “Çalış ve kazan” ekranı.
- Yerel alım siparişine uygun bir partilik toplamayı tek düğmeyle başlatma.
- Gerçek iş sayacı; çıktı sunucuda kaydedilmeden teslimat açılmaz.
- Hazır, ayrılmamış bir ürün teslim ederek 5 birim kazanma; kişisel teslimat ve para geçmişi.
- Ortak kalan bütçe/talep ve NPC alım temsilcisinin açık gösterimi. Bütçe biterse yeni ödeme/sahte sipariş yoktur.
- Mevcut gerçek yerel pazara geçip NPC/oyuncu emirlerini satın alma veya kendi satış emrini açma.

36 yerleşimdeki 41 başlangıç teklifi için toplam **4100 birimlik tek seferlik** finansman yapılmıştır. Para ihraç hesabıyla dengeli, ayrı program hesaplarında kayıtlıdır. Her yerel temel malzeme için 20 adet, adedi 5 birimlik talep vardır. Bu M5 başlangıç varsayımıdır; bütün pazara sabit fiyat veya sonsuz NPC alıcısı eklenmemiştir. Yeni karakter ve NPC kişisel cüzdanları hâlâ sıfır başlar; hesap/karakter yaratmak programı yenilemez.

Program ve teslimatlar mevcut para/ürün günlüklerini kullanır. Ürün alım temsilcisinin gerçek NPC envanterine geçer; para önceden ayrılmış bütçeden karaktere gider. Ödeme, ürün, talep sayacı, özel olay/outbox ve idempotency makbuzu atomiktir. Ayrıntılı finansman/şema sözleşmesi [WORK.md](WORK.md) içindedir.

## Son doğrulama

| Kontrol | Sonuç |
| --- | --- |
| Typecheck | Geçti |
| ESLint | Geçti, sıfır uyarı |
| Birim/React DOM testleri | 121 test, 13 dosya geçti |
| Gerçek PostgreSQL testleri | 120 test, 5 dosya geçti |
| Web ve Node API build | Geçti |
| Derlenmiş HTTP smoke | Geçti; work dahil özel rotalar 401 |
| Para/stok/bütçe/talep mutabakatı | Dört fark sayacı da 0 |
| `npm audit` | 0 açık |
| Migration bütünlüğü | 14 dosya / 14 uygulanmış migration, 0 checksum farkı |
| Yerel HTTP | Web 200, API milestone 5 sağlıklı |

**Toplam 241 otomatik test.** Son `npm run check` hepsini birlikte başarıyla tamamladı. Eski kayıt, karakter, harita, ekonomi, üretim ve NPC regresyonları kapsamdadır.

Yeni uçtan uca HTTP/PostgreSQL senaryosu: sıfır para/stoklu karakter → gerçek zamanlı iş emri → güvenilir test saatiyle normal due çözümlemesi → gerçek birim teslimi → 5 birim ödeme → 2 birimlik gerçek pazar alışverişi → 3 birim bakiye ve satın alınan stok. **Bu senaryoda `dev:grant` kullanılmadı.** Test saati yalnız silinebilir test DB'sindeki domain çağrısındadır; HTTP'ye saat ilerletme alanı/endpoint'i eklenmedi.

Diğer yeni kontroller: paralel aynı anahtarda tek ödeme; farklı miktarla anahtar tekrarının reddi; son talep birimine iki satıcının yarışı; ayrılmış/beklenen stokun verilememesi; talep/bütçe tükenmesi; reseed ve yeni karakterle yeniden finansman yapılamaması; auth/CSRF/ikamet; fiyat/ödeme/aktör enjeksiyonu; miktar sınırları; özel teslimat geçmişi; son olayda hata sonrası bütün işlemin geri alınması; bütçeyi transfer diye çekme ve karşılıksız ödeme reddi; değişmez sipariş şartları ve tarih; boş şemada fiziksel downgrade, finansmandan sonra geçmişi koruyan ret. DOM testleri haritadan doğrudan gelir ekranına gidişi, karakter sonrası yönlendirmeyi, gerçek komut payload'larını, teslimat kaydını, sunucu bekleme/boş/hata/bütçe tükenme durumlarını doğrular.

İlk seed denemesinde PL/pgSQL parametre/sütun adı çakışması commit'i reddetti; transaction tamamen geri alındı. `0013` ileri yönlü düzeltmesi sonrası finansman bir kez gerçekleşti. Uygulanmış eski migration'lar değiştirilmedi. Ayrı bir ilk UI testi yükleme başlığında bütçeyi çok erken arıyordu; veri yanıtını bekleyecek şekilde düzeltildi. Son kontrol paketinde hata yoktur.

## Kullanım ve sınırlar

`http://localhost:5173` adresini yenileyin. Kayıt/giriş ve karakterden sonra **Çalış ve kazan** açılır. Mevcut karakterle haritada **Gelir kazan** düğmesi de aynı yere gider. “Toplamaya başla” → yaklaşık 2 dakika 30 saniye + sunucu taraması → “1 adet teslim et” → bakiye +5 → “Pazarı aç”. Sipariş başka bir yerleşimde değil, kendi ikamettedir. Daha pahalı pazar emri için birden fazla teslimat gerekebilir.

Bu çalışma alanında migration, roller ve seed uygulanmıştır; mevcut geliştirme sunucusu açıktır. Tekrar başlatmak için `npm run db:up`, `npm run dev`. Başka M4 kurulumu güncellenecekse önce `db:migrate`, `db:roles`, `db:seed` gerekir.

Gerçek tarayıcı erişim host'u kullanılamadığı için masaüstü/mobil yerleşimin görsel kontrolü tamamlanmadı; DOM testleri ekran görüntüsü değildir. Canlı Neon bilgileri olmadan bulut testi/dağıtım yapılmadı. Ücretli kaynak ve GitHub push yoktur. Ofisma dosyaları değiştirilmedi; ilgili olmayan Ticimax JS dosyaları oyunun lint kapsamından çıkarıldı.

Bu aşama ilk gelir ve ticaret döngüsünü açar. Süreli seyahat/lojistik, fiziksel ambar yönetimi, devlet bütçesini oyuncunun yönetmesi, vergi/maaş ve uzun vadeli para politikası uygulanmış değildir. Bir sonraki ayrı oynanış geliştirmesi süreli seyahat ve bölgeler arası ticaret olabilir. M5 burada durur.
