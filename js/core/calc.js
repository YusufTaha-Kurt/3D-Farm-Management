/* ============================================================
   HESAPLAMA ÇEKİRDEĞİ — DOM'a bağımlı değildir.
   Tarayıcıda window.Calc, Node'da require('./calc.js') olarak kullanılır.
   İleride MCP sunucusu da aynı dosyayı kullanacak; formül tek yerde durur.

   TEMEL KAVRAMLAR
   ------------------------------------------------------------
   • Kâr oranı (kar)  : MALİYET ÜZERİNE eklenen yüzde (markup).
                        Maliyet 100 ₺, kâr %70 → kâr 70 ₺.
   • Marj             : Kârın SATIŞ FİYATI içindeki payı. Yukarıdaki
                        örnekte 70 / 170 = %41,2. Sadece bilgi amaçlı.
   • Fiyat tamponu    : Fiyatlar sık değişmesin diye filament, gerçek
                        alış fiyatı yerine daha yüksek bir "fiyatlama
                        fiyatı" ile fiyatlanır (örn. alış 450, fiyatlama
                        700). Satış fiyatı fiyatlama fiyatına göre çıkar
                        ve alış fiyatı fiyatlama fiyatına ulaşana kadar
                        DEĞİŞMEZ. Aradaki fark (kâr payıyla birlikte)
                        "tampon" olarak kârdan ayrı gösterilir; kâr
                        oranı gerçek maliyete göre hedefte (%70) kalır.
                        Alış fiyatı yükseldikçe tampon erir, fiyat aynı
                        kalır.
   • KDV indirimi     : Maliyet girdileri (filament, elektrik, ekstra,
                        paket) KDV DAHİL girilir. KDV mükellefiysen
                        alışta ödediğin KDV'yi geri indirdiğin için
                        maliyetten çıkarılır.
   • Kanal komisyonu  : Pazaryeri komisyonu KDV'li satış fiyatı
                        üzerinden (%), sabit kesinti sipariş başına (₺).
                        Fiyat, komisyon düşüldükten sonra hedef kâr
                        kalacak şekilde geriye doğru hesaplanır.
   • Gelir vergisi    : Aracı firma üzerinden faturalandırmada kesilen oran.
                        Taban (gvTaban):
                          'kdvli'  → KDV dahil fatura tutarından kesilir
                          'kdvsiz' → KDV hariç tutardan kesilir
                          'kar'    → kârdan düşülür, fiyata EKLENMEZ
                                     (eski yöntem; eski kayıtlar bununla kalır)
                        İlk ikisinde kesinti fiyata eklenir: fiyat, kesinti
                        sonrası elinde hedef kâr kalacak şekilde hesaplanır.
   ============================================================ */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Calc = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DEFAULT_INPUTS = Object.freeze({
    adet: 1,               // referans sipariş adedi (paket & sabit komisyon buna bölünür)
    agirlik: 50,           // g / birim
    sure: 3,               // saat / birim
    iscilikDk: 5,          // dk / birim
    filamentFiyat: 800,    // ₺/kg, gerçek alış fiyatı (KDV dahil)
    filamentYenileme: 0,   // ₺/kg, fiyatlamada kullanılacak filament fiyatı (0 = alışla aynı)
    elektrik: 2.5,         // ₺/kWh (KDV dahil)
    watt: 150,
    makine: 1,             // ₺/saat
    iscilikSaat: 100,      // ₺/saat
    fire: 5,               // %
    ekstra: 0,             // ₺/birim (KDV dahil)
    paket: 0,              // ₺/sipariş (KDV dahil)
    kar: 60,               // % maliyet üzerine
    gelirVergi: 15,        // %
    gvTaban: 'kdvli',      // 'kdvli' | 'kdvsiz' | 'kar'
    kdv: 20,               // % satış KDV'si
    kdvIndirim: false,     // KDV mükellefi: alış KDV'si maliyetten düşülür
    alisKdv: 20,           // % alışlardaki KDV oranı
    kanalId: 'direct',
    komisyon: 0,           // % (KDV'li fiyat üzerinden)
    komisyonSabit: 0       // ₺/sipariş
  });

  const GV_BASES = ['kdvli', 'kdvsiz', 'kar'];
  const NUM_FIELDS = Object.keys(DEFAULT_INPUTS).filter(k => typeof DEFAULT_INPUTS[k] === 'number');

  function round2(n) {
    if (!isFinite(n)) return 0;
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }
  function toNum(v, def) {
    if (typeof v === 'string') v = v.replace(',', '.');
    const n = parseFloat(v);
    return isFinite(n) ? n : def;
  }

  /** Eksik alanları varsayılanla doldurur, sayıları temizler, negatifleri sıfırlar. */
  function normalizeInputs(i) {
    i = i || {};
    const out = {};
    NUM_FIELDS.forEach(k => { out[k] = Math.max(0, toNum(i[k], DEFAULT_INPUTS[k])); });
    out.adet = Math.max(1, Math.round(out.adet) || 1);
    ['fire', 'gelirVergi', 'kdv', 'alisKdv'].forEach(k => { out[k] = Math.min(100, out[k]); });
    out.komisyon = Math.min(99, out.komisyon);
    out.kdvIndirim = i.kdvIndirim === true || i.kdvIndirim === 'true' || i.kdvIndirim === 1;
    out.kanalId = typeof i.kanalId === 'string' && i.kanalId ? i.kanalId : DEFAULT_INPUTS.kanalId;
    out.gvTaban = GV_BASES.includes(i.gvTaban) ? i.gvTaban : DEFAULT_INPUTS.gvTaban;
    return out;
  }

  /**
   * Birim fiyat ve kâr dökümü.
   * @param {object} rawInputs
   * @param {number|null} manualPrice  Elle verilmiş KDV hariç birim fiyat (opsiyonel)
   */
  function compute(rawInputs, manualPrice) {
    const x = normalizeInputs(rawInputs);
    const adet = x.adet;
    const vatDiv = x.kdvIndirim ? 1 + x.alisKdv / 100 : 1;

    const filKg = x.filamentFiyat / vatDiv;
    const yenKg = (x.filamentYenileme > 0 ? x.filamentYenileme : x.filamentFiyat) / vatDiv;

    const filament = (x.agirlik / 1000) * filKg;
    const elektrik = ((x.sure * x.watt) / 1000) * x.elektrik / vatDiv;
    const makine = x.sure * x.makine;
    const iscilik = (x.iscilikDk / 60) * x.iscilikSaat;
    const ekstra = x.ekstra / vatDiv;
    const baskiMaliyeti = filament + elektrik + makine;
    const firePay = baskiMaliyeti * (x.fire / 100);
    const paketSiparis = x.paket / vatDiv;
    const paketBirim = paketSiparis / adet;

    const uretimMaliyeti = filament + elektrik + makine + iscilik + ekstra + firePay; // birim, paket hariç
    const birimMaliyet = uretimMaliyeti + paketBirim;

    // Fiyat tamponu: fiyatlama fiyatıyla gerçek alış arasındaki maliyet farkı (fire dahil),
    // kâr payıyla birlikte. Böylece satış fiyatı = fiyatlama fiyatına göre maliyet × (1 + kâr).
    const tamponMaliyet = Math.max(0, yenKg - filKg) * (x.agirlik / 1000) * (1 + x.fire / 100);
    const hedefKar = birimMaliyet * (x.kar / 100);
    const yenilemePayi = tamponMaliyet * (1 + x.kar / 100);
    const tamponBitti = x.filamentYenileme > 0 && x.filamentYenileme <= x.filamentFiyat;
    const komisyonSabitBirim = x.komisyonSabit / adet;
    const komisyonCarpani = (x.komisyon / 100) * (1 + x.kdv / 100);
    const gvCarpani = gvPriceFactor(x.gvTaban, x.gelirVergi, x.kdv);
    const hedefNet = birimMaliyet + hedefKar + yenilemePayi + komisyonSabitBirim;
    const payda = 1 - komisyonCarpani - gvCarpani;
    const onerilenFiyat = payda > 0.0001 ? hedefNet / payda : NaN;

    const manual = manualPrice != null && manualPrice !== '' && isFinite(+manualPrice) && +manualPrice >= 0
      ? +manualPrice : null;
    const birimFiyat = manual != null ? manual : onerilenFiyat;

    const ev = evaluateUnit({
      priceExVat: birimFiyat, kdv: x.kdv, gelirVergi: x.gelirVergi, gvTaban: x.gvTaban,
      birimMaliyet, yenilemePayi, komisyon: x.komisyon, komisyonSabitBirim
    });

    return Object.assign({
      inputs: x,
      adet, filament, elektrik, makine, iscilik, ekstra, firePay,
      paketSiparis, paketBirim, uretimMaliyeti, birimMaliyet,
      yenilemePayi, tamponMaliyet, tamponBitti, hedefKar, onerilenFiyat, manualPrice: manual,
      birimFiyat,
      gecersiz: !isFinite(birimFiyat)
    }, ev, {
      toplamMaliyet: birimMaliyet * adet,
      toplamKdvli: ev.kdvliFiyat * adet
    });
  }

  /** Fiyata oransal eklenen vergi kesintisi çarpanı (KDV hariç fiyat başına). */
  function gvPriceFactor(base, rate, kdv) {
    if (base === 'kdvli') return (rate / 100) * (1 + kdv / 100);
    if (base === 'kdvsiz') return rate / 100;
    return 0;
  }
  /** Vergi kesintisi tutarı. kdvli/kdvsiz: tutardan; kar: vergi öncesi kârdan. */
  function taxAmount(base, rate, exVat, incVat, preTaxProfit) {
    if (base === 'kdvli') return incVat * rate / 100;
    if (base === 'kdvsiz') return exVat * rate / 100;
    return Math.max(0, preTaxProfit) * rate / 100;
  }

  /**
   * Verilen fiyatta birim başına kâr kırılımı.
   * brutKar: vergi öncesi kâr, gelirV: vergi kesintisi, netKar: elde kalan kâr.
   */
  function evaluateUnit(o) {
    const kdvTutar = o.priceExVat * (o.kdv / 100);
    const kdvliFiyat = o.priceExVat + kdvTutar;
    const komisyonTutar = kdvliFiyat * (o.komisyon / 100) + (o.komisyonSabitBirim || 0);
    const brutKar = o.priceExVat - o.birimMaliyet - komisyonTutar - (o.yenilemePayi || 0);
    const gelirV = taxAmount(o.gvTaban || 'kar', o.gelirVergi, o.priceExVat, kdvliFiyat, brutKar);
    const netKar = brutKar - gelirV;
    return {
      kdvTutar, kdvliFiyat, komisyonTutar, brutKar, gelirV, netKar,
      karOrani: o.birimMaliyet > 0 ? (netKar / o.birimMaliyet) * 100 : 0,
      marj: o.priceExVat > 0 ? (netKar / o.priceExVat) * 100 : 0
    };
  }

  /**
   * Bir satış kaydının kârı. Satış anındaki değerler kayıtta saklanır
   * (maliyet, oranlar, komisyon) — ayarlar sonradan değişse de geçmiş bozulmaz.
   */
  function saleProfit(s) {
    const kdvRate = s.kdvRate != null ? +s.kdvRate : 20;
    const gvRate = s.gvRate != null ? +s.gvRate : 15;
    const gvBase = GV_BASES.includes(s.gvBase) ? s.gvBase : 'kar'; // eski kayıtlar: kârdan
    const qty = Math.max(1, +s.qty || 1);
    const unitPrice = +s.unitPrice || 0;
    const priceExVat = s.priceIncludesVat ? unitPrice / (1 + kdvRate / 100) : unitPrice;
    const priceIncVat = priceExVat * (1 + kdvRate / 100);
    const revenue = priceExVat * qty;
    const grossCollect = priceIncVat * qty; // müşteriden tahsil edilecek KDV'li tutar
    const commission = grossCollect * ((+s.commissionRate || 0) / 100) + (+s.commissionFixed || 0);
    const cost = (+s.unitCost || 0) * qty + (+s.packCost || 0);
    const reserve = (+s.reservePerUnit || 0) * qty;
    const brut = revenue - cost - commission - reserve;
    const tax = taxAmount(gvBase, gvRate, revenue, grossCollect, brut);
    const net = brut - tax;
    return { qty, priceExVat, priceIncVat, revenue, grossCollect, commission, cost, reserve, brut, tax, net, kdvRate, gvRate, gvBase };
  }

  return { DEFAULT_INPUTS, GV_BASES, normalizeInputs, compute, evaluateUnit, saleProfit, round2, toNum };
});
