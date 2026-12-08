# SEY3D Farm Yönetimi

3D baskı farmının maliyetlerini anlık hesaplamak, ürün fiyatlarını, satışları, vadeli alacak/borçları ve faturaları takip etmek için web tabanlı yönetim paneli.

Tüm veriler cihazın yerel depolamasında (localStorage) tutulur. **⬇ Yedek** düğmesi veriyi, maliyet ayarlarını, satış kanallarını ve satıcı bilgilerini tek bir JSON dosyasına indirir.

## 🚀 Durum

Vercel yayını kapatıldı. Bu depo statik (tarayıcıda localStorage kullanan) son sürümü arşivler; geliştirme yerelde SQLite veritabanlı sürümle devam ediyor.

## 🧮 Fiyat Modeli

| Kavram | Anlamı |
|---|---|
| **Kâr oranı** | Maliyetin üzerine eklenen yüzde. Maliyet 100 ₺, kâr oranı %70 → fiyat 170 ₺. |
| **Marj** | Kârın satış fiyatı içindeki payı. Aynı örnekte 70 / 170 = %41. Sadece bilgi amaçlı gösterilir. |
| **Fiyatlama için filament fiyatı** | Fiyatlar sık değişmesin diye filament bu fiyattan fiyatlanır (örn. alış 450, fiyatlama 700). Satış fiyatı alış fiyatı bu değere ulaşana kadar değişmez. Aradaki fark **tampon** olarak kârdan ayrı gösterilir; kâr oranı gerçek maliyete göre hedefte kalır. |
| **KDV mükellefi** | Maliyet girdileri KDV dahil girilir; işaretlenirse alış KDV'si maliyetten düşülür. |
| **Satış kanalı** | Komisyon (KDV'li fiyat üzerinden %) ve sipariş başı sabit kesinti. Fiyat, komisyon sonrası hedef kâr kalacak şekilde hesaplanır. |
| **Gelir vergisi kesintisi** | Aracı firma kesintisi. Taban KDV dahil / KDV hariç tutar seçilirse fiyata eklenir ve kesinti sonrası hedef kâr korunur; "kâr" seçilirse fiyata eklenmez (eski yöntem). |
| **Paketleme** | Sipariş başınadır; satışta sipariş başına bir kez maliyete yazılır. |

Satış kayıtları, satış anındaki maliyeti, oranları ve komisyonu saklar. Ayarlar sonradan değişse de geçmiş kâr bozulmaz.

## 🛠 Mimari

```
index.html
js/core/   util.js · calc.js · store.js   ← DOM'dan bağımsız; Node'da da çalışır
js/ui/     sekme başına bir dosya (calc-ui, products, sales, receivables, invoice, reports, settings, backup)
js/main.js başlatma
js/xlsx.js bağımlılıksız Excel üretici
tests/     node:test birim testleri
```

- Hesaplama formülü tek yerde durur: `js/core/calc.js`. İleride yerel sunucu / MCP bağlantısı aynı modülü kullanacak.
- `js/core/store.js` eski (v1) veriyi otomatik olarak v2 şemasına çevirir. Göç öncesi verinin bir kopyası saklanır ve Ayarlar sekmesinden indirilebilir.
- Testler: `npm test` (Node 18+, ek paket gerekmez).

Google Ads kodları `js/ads.js` dosyasına eklenecek. Bu dosya `.gitignore` ile git dışında tutulur; yoksa uygulama sessizce atlar.
