# Aether fiziki haritası — v2

Kullanıcı isteğiyle tek dışbükey kara şekli kaldırıldı. Harita artık Batı Anakarası, Sedef Adası ve Miren Adası olarak üç ayrı kara parçasından oluşur. Aynı 36 bölge, 8 devlet, yerleşimler, karakterler, stoklar ve üretim kayıtları korunur. Coğrafya adları ve şekilleri kurgusaldır; GDD'nin kesin kurallarını değiştirmez.

## Gösterilen coğrafya

- Girintili kıyılar, koylar, burunlar, Serev Boğazı ve kıyı sığlığı çizgileri.
- Sarnıç Gölü, Duru Göl ve Saklı Göl. Göller yalnız üstten boyanmış şekiller değildir: GeoJSON bölge geometrilerinden çıkarılmış gerçek deliklerdir. Suyun içi bölge seçmez.
- Yedi akarsu kolu; kaynak, birleşme ve göl çıkışlarını izleyen nehir ağı.
- Var olan bölge arazi sınıflarına göre dağ sıraları, tepeler, orman, ova ve bozkır işaretleri. Yerel arazi bilgisi paneliyle çelişen rastgele arazi dağıtımı yapılmaz.
- Siyasi ve fiziki görünüm, yakınlaştırma, sürükleme, adları gizleme, geniş harita diyaloğu ve klavyeyle bölge seçimi.

Fiziki görünüm başlangıç katmanıdır. Siyasi görünümde de su ve yeryüzü şekilleri görünür. Alegreya ve Ysabeau Office fontları korunur. Gradyan, parıltı, yanıp sönen nokta veya ücretli harita servisi kullanılmaz. Bu, çizgisel bir oyun atlasıdır; uydu görüntüsü, sayısal yükseklik modeli veya fiziksel erozyon simülasyonu değildir. Arazi işaretleri henüz savaş/ulaşım bonusu, balıkçılık veya göl kaynağı oluşturmaz.

## Kaynak ve üretim

`scripts/map-geography.ts` kıyıları, bölge merkezlerini, gölleri ve nehirleri tanımlar. `scripts/generate-map.ts` bunları deterministik olarak işler. Kara parçaları ayrı ayrı Voronoi ile bölünür; hücreler içbükey kıyı ve göl geometrilerine [polygon-clipping](https://github.com/mfogel/polygon-clipping) ile kırpılır. Aynı deformasyon alanı ortak sınırların iki tarafına uygulanır. Sonuç `packages/shared/src/world-map.json` içindeki sürümlü `MultiPolygon` GeoJSON ve coğrafya katmanlarıdır.

```powershell
npm run map:generate
npm run map:preview
```

İlk komut yalnız harita kaynak dosyasını yeniden üretir; veritabanını değiştirmez. İkinci komut çalışan yerel API'den herkese açık dünya verisini okuyup **gerçek React harita SVG'sinden** fiziki/siyasi SVG ve PNG çıktıları oluşturur: `artifacts/aether-map-terrain.png`, `artifacts/aether-map-political.png` ve SVG eşleri. Rasterleme [resvg-js](https://github.com/thx/resvg-js) ile yerelde yapılır. Bunlar tarayıcı ekran görüntüsü değildir; bağımsız rasterlemede font Georgia'ya düşebilir. Oyundaki yerel Alegreya/Ysabeau Office fontları değiştirilmez.

## Topoloji ve yükseltme

Yeni haritada **71 kara komşuluğu** vardır. Her kara parçası kendi içinde bağlıdır; devletlerin bütün bölgeleri kendi kara parçasında bağlantılı kalır. Bütün dünyayı tek kara ağına zorlamak kaldırılmıştır. Ayrı adalar arasında sahte kara bağlantısı veya çalışıyormuş gibi gösterilen gemi rotası eklenmez; deniz lojistiği ayrı bir geliştirmedir.

`0008_map_v2_geography.sql`, yalnız 36 başlangıç bölgesi arasındaki eski komşulukları yenileriyle değiştirir. Yeni boş kurulumda seed aynı 71 bağlantıyı ekler. Mevcut kurulumda `npm run db:migrate` yeterlidir; `seed` tek başına eski bağlantıları silmez. Karakter/hesap, egemenlik, para/stok, geçmiş olay ve üretim tabloları değiştirilmez. Bu çalışma alanındaki migration uygulanmıştır. Uygulanmış `0000`–`0007` dosyaları değiştirilmemiştir.

Testler 36 kimliği, kapalı/sonlu ve pozitif alanlı geometrileri, göllerin bölgelere dahil olmamasını, önemli bölge çakışmalarının yokluğunu, üç kara parçasının iç bağlantısını, deniz üzerinden kara bağlantısı bulunmamasını ve devlet topraklarının bağlantısını kontrol eder. PostgreSQL testi eski bir deniz bağlantısını enjekte edip migration'ın bunu kaldırdığını ve karakter/olay sayılarının korunduğunu doğrular.

Gerçek SVG çıktısı görsel olarak incelendi. Tarayıcı erişim host'u kullanılamadı; yerel Chrome hedefi küçültülmüş pencere hatası verdi. Bu nedenle gerçek tarayıcıdaki masaüstü/mobil yerleşimi görsel olarak doğrulanmış sayılmadı. API, DOM ve build kontrolleri ayrıca yürütülür.

24 Kasım 2026 son kontrolü: `npm run check` başarılı; 95 birim/DOM + 81 gerçek PostgreSQL testi, toplam **176 test** geçti. Typecheck, sıfır uyarıyla lint, web/API build, HTTP smoke ve mutabakat geçti. `npm audit`: 0 açık. Uygulanmış 9 migration'da checksum farkı 0; DB ve GeoJSON arasında 71 bağlantının tamamı eşleşiyor. Yerel web/API HTTP 200 döndürüyor; kullanıcı önizlemesi için mevcut geliştirme sunucusu açık bırakıldı. Harici dağıtım veya push yapılmadı.
