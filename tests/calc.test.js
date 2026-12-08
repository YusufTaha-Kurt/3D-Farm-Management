// Çalıştırma: npm test   (Node 18+, ek paket gerekmez)
const test = require('node:test');
const assert = require('node:assert/strict');
const Calc = require('../js/core/calc.js');

const near = (a, b, eps = 0.005) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

const base = {
  adet: 1, agirlik: 100, sure: 2, iscilikDk: 0,
  filamentFiyat: 450, elektrik: 0, watt: 0, makine: 0, iscilikSaat: 0,
  fire: 0, ekstra: 0, paket: 0, kar: 70, gelirVergi: 0, kdv: 20
};

test('kâr oranı maliyet üzerinedir (markup)', () => {
  const r = Calc.compute(base);
  near(r.birimMaliyet, 45);           // 100 g × 450 ₺/kg
  near(r.birimFiyat, 76.5);           // 45 × 1,70
  near(r.brutKar, 31.5);
  near(r.karOrani, 70);
  near(r.marj, 31.5 / 76.5 * 100);    // ≈ %41,2
});

test('fiyatlama fiyatı: satış fiyatı 700 ile, kâr oranı gerçek maliyetle', () => {
  const r = Calc.compute({ ...base, filamentYenileme: 700 });
  near(r.birimMaliyet, 45);           // gerçek maliyet 450 üzerinden
  near(r.birimFiyat, 70 * 1.7);       // 119 — 700 ile fiyatlamakla aynı fiyat
  near(r.yenilemePayi, 42.5);         // (70-45) × 1,7
  near(r.karOrani, 70);               // kâr hâlâ %70
  near(r.brutKar, 31.5);
  assert.equal(r.tamponBitti, false);
});

test('alış fiyatı yükselince satış fiyatı değişmez, tampon erir', () => {
  const a = Calc.compute({ ...base, filamentYenileme: 700 });
  const b = Calc.compute({ ...base, filamentFiyat: 500, filamentYenileme: 700 });
  const c = Calc.compute({ ...base, filamentFiyat: 700, filamentYenileme: 700 });
  near(b.birimFiyat, a.birimFiyat);
  near(c.birimFiyat, a.birimFiyat);
  near(b.yenilemePayi, 34);
  near(c.yenilemePayi, 0);
  near(b.karOrani, 70); near(c.karOrani, 70);
  assert.equal(c.tamponBitti, true);
});

test('tampon fireyi de kapsar, düşük fiyatlama fiyatı negatif olmaz', () => {
  near(Calc.compute({ ...base, filamentYenileme: 700, fire: 10 }).tamponMaliyet, 27.5);
  near(Calc.compute({ ...base, filamentYenileme: 300 }).yenilemePayi, 0);
  assert.equal(Calc.compute({ ...base, filamentYenileme: 300 }).tamponBitti, true);
});

test('KDV mükellefi: KDV dahil girdi maliyetten indirilir', () => {
  const r = Calc.compute({ ...base, filamentFiyat: 540, kdvIndirim: true, alisKdv: 20 });
  near(r.filament, 45);               // 540 / 1,2 = 450 ₺/kg
  const r2 = Calc.compute({ ...base, filamentFiyat: 540, kdvIndirim: false });
  near(r2.filament, 54);
});

test('komisyon sonrası hedef kâr korunur', () => {
  const r = Calc.compute({ ...base, komisyon: 20, komisyonSabit: 10 });
  near(r.karOrani, 70);
  near(r.brutKar, 31.5);
  near(r.komisyonTutar, r.kdvliFiyat * 0.2 + 10);
});

test('imkânsız komisyon geçersiz sonuç verir', () => {
  assert.equal(Calc.compute({ ...base, komisyon: 90, kdv: 20 }).gecersiz, true);
});

test('paket sipariş başınadır ve adete bölünür', () => {
  const r = Calc.compute({ ...base, adet: 4, paket: 20 });
  near(r.paketBirim, 5);
  near(r.uretimMaliyeti, 45);
  near(r.birimMaliyet, 50);
});

test('manuel fiyat: kârdan vergide zararda vergi düşülmez', () => {
  const r = Calc.compute({ ...base, gelirVergi: 15, gvTaban: 'kar' }, 40);
  near(r.brutKar, -5);
  near(r.gelirV, 0);
  near(r.netKar, -5);
});

test('girdiler temizlenir: negatif, boş, virgüllü', () => {
  const x = Calc.normalizeInputs({ agirlik: -5, adet: 0, filamentFiyat: '450,5', kar: '' });
  assert.equal(x.agirlik, 0);
  assert.equal(x.adet, 1);
  assert.equal(x.filamentFiyat, 450.5);
  assert.equal(x.kar, Calc.DEFAULT_INPUTS.kar);
});

test('satış kârı: KDV dahil fiyat ayrıştırılır, alacak KDV dahildir', () => {
  const p = Calc.saleProfit({ qty: 2, unitPrice: 120, priceIncludesVat: true, kdvRate: 20, gvRate: 15, unitCost: 50 });
  near(p.revenue, 200);
  near(p.grossCollect, 240);
  near(p.brut, 100);
  near(p.net, 85);
});

test('satış kârı: komisyon, paket ve rezerv düşülür', () => {
  const p = Calc.saleProfit({
    qty: 2, unitPrice: 100, priceIncludesVat: false, kdvRate: 20, gvRate: 0,
    unitCost: 40, packCost: 10, reservePerUnit: 5, commissionRate: 10, commissionFixed: 4
  });
  // gelir 200, maliyet 90, komisyon 240×0,1+4 = 28, rezerv 10
  near(p.brut, 72);
  near(p.reserve, 10);
});

test('eski satış kaydı (yeni alanlar yok) eskisi gibi hesaplanır', () => {
  const p = Calc.saleProfit({ qty: 1, unitPrice: 87.46, unitCost: 54.66, kdvRate: 20, gvRate: 15 });
  near(p.brut, 32.8);
});

test('vergi KDV dahil tutardan: fiyata eklenir, hedef kâr korunur', () => {
  const r = Calc.compute({ ...base, gelirVergi: 15, gvTaban: 'kdvli' });
  near(r.birimFiyat, 76.5 / (1 - 0.15 * 1.2));   // ≈ 93,29
  near(r.gelirV, r.kdvliFiyat * 0.15);
  near(r.netKar, 31.5);
  near(r.karOrani, 70);
});

test('vergi KDV hariç tutardan', () => {
  const r = Calc.compute({ ...base, gelirVergi: 15, gvTaban: 'kdvsiz' });
  near(r.birimFiyat, 90);
  near(r.gelirV, 13.5);
  near(r.netKar, 31.5);
});

test('vergi kârdan (eski yöntem): fiyata eklenmez', () => {
  const r = Calc.compute({ ...base, gelirVergi: 15, gvTaban: 'kar' });
  near(r.birimFiyat, 76.5);
  near(r.netKar, 31.5 * 0.85);
});

test('vergi + komisyon + tampon birlikte', () => {
  const r = Calc.compute({ ...base, gelirVergi: 15, gvTaban: 'kdvli', komisyon: 10, filamentYenileme: 700 });
  near(r.netKar, 31.5);
  near(r.birimFiyat - r.birimMaliyet - r.komisyonTutar - r.yenilemePayi - r.gelirV, 31.5);
});

test('satış: KDV dahil tabanlı vergi tahsilattan kesilir', () => {
  const p = Calc.saleProfit({ qty: 1, unitPrice: 100, kdvRate: 20, gvRate: 15, gvBase: 'kdvli', unitCost: 50 });
  near(p.tax, 18);
  near(p.net, 32);
});
