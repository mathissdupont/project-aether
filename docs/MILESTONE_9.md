# Milestone 9 — vatandaşlık, seçim ve yetkili kamu bütçesi

**30 Kasım 2026.** Vatandaş → aday → seçilmiş halk temsilcisi → devlet bütçesi → yerel çalışma alanı döngüsü eklendi. Var olan yönetim biçimleri, dünya, para ve oynanış geçmişi korunur. [Kurallar ve prototip sınırları](POLITICS.md).

## Çalışan kapsam

- Devlet siyaseti ekranı; vatandaşlığa bağlı seçim başlatma, program/bildiriyle adaylık, adaylıktan çekilme, açık oy ve sonuçlar.
- Üçer gerçek dakikalık adaylık/oy verme; açılış seçmen listesi; hesap ve karakter başına tek oy, emeklilikle ikinci oy engeli.
- Mevcut, açık etiketli NPC aday/seçmenler; aynı önkoşullar, önceliklere göre deterministik tercih, ilave oy veya para yok.
- Katılım ve eşitlik kuralları; süreli makam, anlık sunucu yetkisi, istifa/emeklilikte kapanış ve mirasla yetki geçmemesi.
- Sıfırdan başlayan devlet bütçesi, vatandaşın gerçek katkısı, seçilmiş temsilcinin kendi devletinin yerel meclisine gerçek aktarımı.
- Yerel bütçe hareketinde devlet fonu, muhasebe mutabakatı, egemenlik/yetki sınırı, değişmez siyasi ve mali geçmiş.
- Harita bölgesinden devlet siyasetine, devlet ekranından yerel meclise erişim; devlet dizininde güncel temsilci.
- Sınırlı ve tekrar güvenli işçi; hata geri alma/yeniden deneme, beşinci hata ve kaçırılmış oy penceresi davranışı.

## Doğrulama

| Kontrol | Sonuç |
| --- | --- |
| Typecheck / lint | Geçti; sıfır uyarı |
| Birim / React DOM | 157 test, 20 dosya geçti |
| Gerçek PostgreSQL | 184 test, 9 dosya geçti |
| Toplam | **341 otomatik test geçti** |
| Web / API build | Geçti; devlet siyaseti ayrı yüklenen modül |
| Derlenmiş HTTP smoke | Geçti; dünya 36/8/4×, genel devlet gözlemi, kişisel rotalarda 401 |
| Bakiye / defter / stok / rezervasyon mutabakatı | Dört fark da 0 |
| Migration | 24/24 uygulanmış; checksum farkı 0 |
| Kaynak sır taraması / npm audit | Yerel sır eşleşmesi yok; 0 bağımlılık açığı |

M9'un 10 PostgreSQL senaryosu gerçek üretim/teslimat geliri → devlet katkısı → seçim kazanma → yerel fon → kabul edilmiş kapasite büyümesini, eşzamanlı komut/işçi, süre sınırları, yabancı meclis/yetkisiz harcama, yetersiz bakiye, para makbuzu hatasında tam geri alma, eşit oy/yetersiz katılım, emeklilik/ikinci oy/adayın geçersizleşmesi, işçi yeniden bağlantısı ve beşinci hatayı kapsar. Boş şemanın M9 → M8 → M7 → M6 → M5 → M4 → M3 → M2 dönüşü de geçti; siyasi geçmiş varsa downgrade durur.

Yedi yeni React DOM testi gerçek komut payload'ını, ağ hatasında anahtar korumayı, adaylık, oy, sunucunun sonucunu bekleme, anonim gözlem, bütçe aktarımı ve istifa onayını sınar. Bunlar gerçek tarayıcıda görsel doğrulama değildir. CUA'nın tarayıcı erişim sunucusu kullanılamadı; native Chrome girdisi de `coordinate input geometry is unavailable` / `failed to activate captured window` ile başarısız oldu. Görsel masaüstü/mobil kontrol tamamlanmadı.

Ana dünyaya test kullanıcısı, seçim veya devlet para hareketi eklenmedi. Sekiz kurum ve sekiz boş hesap insert-only seed ile eklendi; önceki bir yerel öneri ve bir kamu para hareketi korundu. Testler ayrı silinebilir yerel DB'lerde çalıştı. Yerel web HTTP 200 ve API milestone 9 sağlıklı. GitHub kaynak deposu güncellenir; oyun buluta dağıtılmadı ve ücretli kaynak açılmadı. Ofisma dosyaları değiştirilmedi.

## Yerelde deneme

`http://localhost:5173` adresini yenile. **Devlet siyaseti → Vatandaşı olduğum devlet → Temsilci seçimini aç**. Adaylığını sun; adaylık süresi ve sunucu taraması sonrası oy ver. Sonuçtan sonra seçilirsen kazandığın paradan devlete katkı yapıp bu devletin yerel meclisine aktarabilirsin. Yerel meclisteki büyütme önerisi ayrı oy ve yeterli bütçe ister.

Bu işlem vatandaşlık ister. Mevcut vatandaş başlangıcı dört köklü devlette mümkündür; bağımsız/vatansız karakterler için vatandaşlığa kabul henüz açık değildir. Devlet ekranından herkes kamu durumunu gözlemleyebilir. Görevdeki NPC'ler için otomatik kamu bütçesi harcama politikası henüz yoktur.

Sonraki belirgin ihtiyaç: vatandaşlığa başvuru/kabul ve organizasyon desteğini gerçek seçim desteğine bağlayan kampanya mekanikleri. Şirket adına üretim/pazar, kalıcı talep ve kamu inşaatında malzeme/süre zinciri de ekonomi döngüsünün eksikleridir. Tam devlet yönetimi, diplomasi, savaş ve hukuk tamamlanmış sayılmaz. M9 bu kapsamda durur.
