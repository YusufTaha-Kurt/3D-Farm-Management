const test = require('node:test');
const assert = require('node:assert/strict');
const Calc = require('../js/core/calc.js');
const Store = require('../js/core/store.js');

const near = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

// v1 uygulamasının ürettiği tipik veri
const v1Inputs = {
  adet: 1, agirlik: 50, sure: 3, iscilikDk: 5, filamentFiyat: 800, elektrik: 2.5, watt: 150,
  makine: 1, iscilikSaat: 100, fire: 5, ekstra: 0, paket: 0, kar: 60, gelirVergi: 15, kdv: 20
};
const v1 = {
  products: [
    { id: 'p1', name: 'Vazo', inputs: v1Inputs, cost: 54.665, price: 87.464, createdAt: '2026-11-01T10:00:00Z' },
    { id: 'p2', name: 'Elle fiyatlı', inputs: { ...v1Inputs, kar: 60 }, cost: 54.665, price: 99.9 }
  ],
  priceHistory: [{ id: 'h1', productId: 'p1', productName: 'Vazo', oldPrice: null, newPrice: 87.46, cost: 54.66, date: '2026-11-01' }],
  sales: [
    { id: 's1', productId: 'p1', productName: 'Vazo', qty: 2, unitPrice: 87.46, unitCost: 54.665,
      priceIncludesVat: false, profitAfterTax: true, kdvRate: 20, gvRate: 15,
      destination: 'Ahmet', date: '2026-11-05', isCredit: true, dueDate: '2026-12-05',
      creditPaid: false, receivableId: 'r1' },
    { id: 's2', productId: 'p1', productName: 'Vazo', qty: 1, unitPrice: 100, unitCost: 54.665,
      destination: 'X', date: '2026-11-06', isCredit: true, dueDate: '2026-12-06', creditPaid: true, receivableId: 'yok' }
  ],
  receivables: [
    { id: 'r1', type: 'sale', title: 'Vazo × 2', party: 'Ahmet', amount: 174.92, dueDate: '2026-12-05', status: 'pending', linkedSaleId: 's1' },
    { id: 'r2', type: 'purchase', title: 'PLA', amount: 900, dueDate: '2026-12-10', status: 'pending', linkedSaleId: 'silinmis' }
  ],
  customers: []
};

test('v1 → v2: fiyatlar korunur', () => {
  const db = Store.migrate(JSON.parse(JSON.stringify(v1)));
  assert.equal(db.schemaVersion, 2);
  const p1 = db.products.find(p => p.id === 'p1');
  const p2 = db.products.find(p => p.id === 'p2');
  assert.equal(p1.manualPrice, null);       // formül aynı sonucu veriyor
  near(p1.price, 87.464);
  assert.equal(p2.manualPrice, 99.9);       // elle verilmiş fiyat korunuyor
  near(p2.price, 99.9);
  assert.ok(db.channels.some(c => c.id === 'direct'));
});

test('v1 → v2: eski alacak tutarına dokunulmaz, kopuk bağlantılar onarılır', () => {
  const db = Store.migrate(JSON.parse(JSON.stringify(v1)));
  const r1 = db.receivables.find(r => r.id === 'r1');
  assert.equal(r1.amount, 174.92);
  const r2 = db.receivables.find(r => r.id === 'r2');
  assert.equal(r2.linkedSaleId, null);
  const s2 = db.sales.find(s => s.id === 's2');
  const r2s = db.receivables.find(r => r.id === s2.receivableId);
  assert.ok(r2s, 'eksik alacak yeniden oluşturuldu');
  assert.equal(r2s.status, 'paid');
  near(r2s.amount, 120);                    // KDV'li tutar
  assert.equal('profitAfterTax' in db.sales[0], false);
});

test('v1 satışının kârı göç sonrası değişmez', () => {
  const db = Store.migrate(JSON.parse(JSON.stringify(v1)));
  const s1 = db.sales.find(s => s.id === 's1');
  near(Calc.saleProfit(s1).brut, (87.46 - 54.665) * 2);
});

test('zararlı kimlikler temizlenir, referanslar birlikte değişir', () => {
  const bad = "x');alert(1);//";
  const db = Store.migrate({
    products: [{ id: bad, name: 'A', inputs: v1Inputs, price: 87.464 }],
    sales: [{ id: 's', productId: bad, productName: 'A', qty: 1, unitPrice: 10 }]
  });
  const pid = db.products[0].id;
  assert.match(pid, /^[A-Za-z0-9_-]+$/);
  assert.equal(db.sales[0].productId, pid);
});

test('v2 → v2 göç idempotent', () => {
  const a = Store.migrate(JSON.parse(JSON.stringify(v1)));
  const b = Store.migrate(JSON.parse(JSON.stringify(a)));
  assert.deepEqual(
    b.products.map(p => [p.id, p.manualPrice, Calc.round2(p.price)]),
    a.products.map(p => [p.id, p.manualPrice, Calc.round2(p.price)])
  );
  assert.equal(b.receivables.length, a.receivables.length);
});

test('yedek: eski ve yeni biçim okunur, tanınmayan reddedilir', () => {
  assert.equal(Store.parseBackup(v1).db.products.length, 2);
  const bundle = Store.makeBackup(Store.migrate(v1), { config: { c_kar: '70' } });
  const back = Store.parseBackup(JSON.parse(JSON.stringify(bundle)));
  assert.equal(back.db.products.length, 2);
  assert.equal(back.config.c_kar, '70');
  assert.throws(() => Store.parseBackup({ foo: 1 }));
});

test('satıştan alacak: tutar KDV dahil', () => {
  const s = { id: 's', productName: 'A', qty: 3, unitPrice: 100, priceIncludesVat: false, kdvRate: 20,
              destination: 'B', dueDate: '2026-12-31', creditPaid: false };
  const r = Store.receivableFromSale(s);
  assert.equal(r.amount, 360);
  assert.equal(r.linkedSaleId, 's');
});
