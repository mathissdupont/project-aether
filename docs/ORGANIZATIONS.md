# M7 — kuruluş, üyelik ve ortak kasa

**M11 güncellemesi:** Şirketler artık ayrı stok, ortak tariflerle üretim, gerçek pazar işlemleri ve kamu inşaatı sözleşmesi kullanır. Güncel hak, merkez, kapatma ve mal sahipliği kuralları [ENTERPRISE.md](ENTERPRISE.md) içindedir. Aşağıdaki metin M7 çekirdeğinin kaydıdır.

**Kuruluşlar** ekranında şirket, lonca veya dernek açılır. Üç tür aynı üyelik ve kasa motorunu kullanır; tür seçmek siyasi makam, üretim tesisi, özel meslek veya ek gelir vermez. Merkez kurucunun o an bulunduğu yerleşimdir ve bu sürümde taşınmaz. Yeni kuruluş ücretsiz ve **sıfır kasayla** başlar.

## Üyelik ve yetki

| Rol | Yetki |
| --- | --- |
| Sahip | Davet, rol değiştirme, üyelik sonlandırma, sahiplik devri, kasa katkısı/ödemesi ve boş kasalı kuruluşu kapatma |
| Yönetici | Kasaya katkı, aktif üyelere ödeme ve kendi üyeliğinden ayrılma |
| Üye | Özel kasa/üye/geçmiş görüntüleme, kendi parasından katkı ve kendi üyeliğinden ayrılma |

Sahip oyuncu adı veya karakter kimliğiyle arayıp davet gönderir. NPC'ler bu aşamada davet edilmez; otomatik NPC kuruluş yönetimi yoktur. Davet gerçek zamanda yedi gün geçerlidir. Hedef karakter kabul etmeden üyelik doğmaz; reddedebilir, sahip geri çekebilir. Aynı kuruluş/karakter için yalnız bir bekleyen davet bulunur. Süresi geçen davet kabul edilemez; yeni davet eskisini `expired` olarak sonuçlandırır. Bunlar hesap üyeliği değildir; aynı hesabın yeni karakterine taşınmaz.

Kuruluş başına en fazla 50 aktif üye ve 50 açık davet, karakter başına 20 aktif üyelik ve üç aktif kuruluş sahipliği bu prototipin kapasite sınırlarıdır. API araması en fazla 50 kuruluş ve oyuncu araması mevcut sınırlı alıcı sorgusunu döndürür. Arama başkasının bakiye/oturum/e-posta verisini açmaz.

Sahiplik yalnız mevcut aktif üyeye açık bir devir komutuyla geçer. Eski sahip normal üye olur; kişisel parası, şirket kasası veya vatandaşlığı taşınmaz. Kuruluş aktifken tam bir sahip gerekir. Sahip kendi üyeliğinden ayrılamaz veya emekli olamaz; önce devir yapmalı ya da boş kasalı kuruluşu kapatmalıdır. Üyelikten ayrılma/çıkarma özel erişimi kapatır. Yeniden davet/kabul yeni bir üyelik satırı açar; eski dönem silinmez.

## Gerçek para ve geçmiş

Kuruluşun ayrı `ledger_accounts.kind='organization'` hesabı vardır. Üyeler kendi kişisel cüzdanlarından pozitif tam sayı tutar yatırabilir. Sahip/yönetici yalnız aktif üyelere ödeme yapabilir; kendisine ödeme de gerçek kişisel cüzdana aktarılır. Para ücretsiz üyelik/kuruluş açılışından veya arayüz sayacından oluşmaz. Piyasa alışverişi ve ilk kazanç sistemi değişmez.

`organization` ledger işlemi tam iki dengeli hareket, gerçek yetkili aktör, ilgili kuruluş, hedef kişi ve aynı transaction'daki değişmez kuruluş eylemine bağlıdır. Ortak kasa normal transfer/ihraç gibi gösterilip boşaltılamaz. Bakiye negatif olamaz; `BIGINT` sınırı kontrol edilir. Kasa, eylem, özel olay/outbox ve komut makbuzu atomiktir. İşlem sonrası ağ kesilirse aynı içerikle aynı `Idempotency-Key` kullanılır.

Ekonomik komutlar hesap → UUID sıralı karakterler → kuruluş sırasıyla kilitlenir. Yetki, üyelik ve bakiye kilitler alındıktan sonra yeniden okunur. Aynı son parayı iki yetkili harcayamaz. Bütün kuruluş mutasyonları aktif, seyahatte olmayan karakter ister; ödeme/davet hedefi de aktif olmalıdır. Okuma seyahatte mümkündür. Kasa işlemi için merkeze fiziksel olarak dönme şartı bu aşamada yoktur; mevcut aynı dünya para transferiyle aynı yaklaşımı kullanır.

Kuruluş rehberindeki ad, tür, merkez, sahip ve üye sayısı diğer aktif oyunculara görünür. Bakiye, ayrıntılı üye listesi, davetler ve son 50 işlem yalnız üyelere açıktır; bekleyen davetler kuruluş sahibine gösterilir. Davet alan yalnız kendi davetlerini görür. Kuruluş olayları genel kroniğe aktarılmaz. Kapanan kuruluşun geçmiş üyeleri kayıtlı kimlikle kapanış geçmişini okuyabilir; aktif kuruluştan ayrılan üyeler ayrıntıları okuyamaz.

## Yaşam döngüsü ve şema

Kapatma için kasa sıfır olmalıdır. Paranın üyelerden kime ödeneceğine sahip/yönetici gerçek komutla karar verir; kapanış parayı silmez veya gizlice dağıtmaz. Kapanış üyelikleri bitirir, davetleri geri çeker, geçmişi korur; yeniden açma yoktur. Normal üyenin emekliliği üyeliklerini bitirir ve bekleyen kişisel davetlerini reddeder. Sahip karakterin emekliliği önce açık kuruluşlar çözülene kadar reddedilir. Yeni karakter üyelik/hazineyi miras almaz.

`organizations`, `organization_memberships`, `organization_invitations`, `organization_actions` ve ledger'daki kuruluş FK/kind genişlemesi `0017` migration'ındadır. `0018` tek sahip, kasa bağlantısı, kapanış, emeklilik, para günlüğü ve değişmez tarih korumalarını ekler. Runtime rolü yalnız ihtiyaç duyulan kolonları yazabilir; cüzdan bakiyesini doğrudan güncelleyemez. `m7_organizations.down.sql` herhangi bir kuruluş/para geçmişi varsa durur; geçmişi yok ederek downgrade yapılmaz. Boş şemada önce M7, sonra M6 ve eski modüller geri alınır.

Ortak ürün deposu, kuruluş adına üretim/pazar, hisseler, ücret/maaş sözleşmesi, seçimli yönetim, tüzük DSL'i ve devlet makamları bu sürümde uygulanmamıştır. Kullanılabilir gibi gösteren ekran yoktur. Temel şirket/kuruluş varlığı şu an gerçek ortak para ve üyelik/yetki yapısıdır. UI mevcut font/renk dilini korur; ayrıntılı oyun arayüzü tasarımı sonraki ayrı geçiştir.
