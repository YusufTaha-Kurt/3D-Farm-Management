/* ============================================================
   VERİ KATMANI — şema, göç (migration), doğrulama, kalıcılık.
   migrate() saf fonksiyondur (Node'da test edilir). localStorage
   erişimi sadece load/save içindedir; ileride yerel sunucuya
   geçerken yalnızca bu iki fonksiyon değişecek.
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./calc.js'), require('./util.js'));
  } else {
    root.Store = factory(root.Calc, root);
  }
})(typeof self !== 'undefined' ? self : this, function (Calc, U) {
  'use strict';

  const KEYS = {
    db: 'yaziciFarm_v1',
    config: 'yaziciFarm_config_v2',
    settings: 'yaziciFarm_settings_v1',
    theme: 'yaziciFarm_theme',
    seller: 'yaziciFarm_seller_v1',
    invNo: 'yaziciFarm_invoice_no'
  };
  const SCHEMA_VERSION = 2;
  const DEFAULT_CHANNEL = Object.freeze({ id: 'direct', name: 'Doğrudan satış', commission: 0, fixedFee: 0 });
  const DEFAULT_SETTINGS = Object.freeze({ profitView: 'net' });

  function emptyDb() {
    return {
      schemaVersion: SCHEMA_VERSION,
      products: [], priceHistory: [], sales: [], receivables: [], customers: [],
      channels: [Object.assign({}, DEFAULT_CHANNEL)]
    };
  }

  const n0 = (v, def) => Calc.toNum(v, def == null ? 0 : def);
  const pos = (v, def) => Math.max(0, n0(v, def));
  const str = (v, def) => (v == null ? (def || '') : String(v));
  const arr = v => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : []);
  const optNum = v => (v == null || v === '' || !isFinite(+v) ? null : +v);
  function dateOnly(v) {
    if (!v) return null;
    const s = String(v);
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const d = new Date(s);
    return isNaN(d) ? null : U.localDateStr(d);
  }

  /** Ürünün türetilmiş alanlarını (maliyet, fiyat, kâr) girdilerden yeniden hesaplar. */
  function refreshProduct(p) {
    const r = Calc.compute(p.inputs, p.manualPrice);
    p.inputs = r.inputs;
    p.cost = r.birimMaliyet;            // paket payı dahil birim maliyet (referans adette)
    p.unitCostExPack = r.uretimMaliyeti;
    p.packPerOrder = r.paketSiparis;
    p.reservePerUnit = r.yenilemePayi;
    p.suggestedPrice = r.onerilenFiyat;
    p.price = r.birimFiyat;             // KDV hariç geçerli fiyat
    p.priceWithVat = r.kdvliFiyat;
    p.grossProfit = r.brutKar;
    p.netProfit = r.netKar;
    p.karOrani = r.karOrani;
    p.marj = r.marj;
    return p;
  }

  /** Satıştan bağlı alacak kaydı üretir/günceller. Tutar müşterinin ödeyeceği KDV'li tutardır. */
  function receivableFromSale(sale, existing) {
    const sp = Calc.saleProfit(sale);
    const now = new Date().toISOString();
    const r = existing || {
      id: U.uid(), type: 'sale', status: 'pending', paidDate: null,
      note: 'Satış kaydından otomatik oluşturuldu', createdAt: now
    };
    r.type = 'sale';
    r.title = sale.productName + ' × ' + sale.qty;
    r.party = sale.destination;
    r.amount = Calc.round2(sp.grossCollect);
    r.dueDate = sale.dueDate;
    r.linkedSaleId = sale.id;
    r.status = sale.creditPaid ? 'paid' : 'pending';
    r.paidDate = sale.creditPaid ? (sale.creditPaidDate || U.todayStr()) : null;
    r.updatedAt = now;
    return r;
  }

  /**
   * Her sürümden (v1 dahil) veriyi temiz v2 şemasına çevirir.
   * Kimlikler güvenli formata zorlanır (içe aktarılan dosyadan HTML/JS enjeksiyonunu önler),
   * kopuk bağlantılar onarılır, eski ürünlerin fiyatı korunur.
   */
  function migrate(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const idMap = new Map();
    const fixId = id => {
      if (U.isSafeId(id)) return id;
      const k = String(id);
      if (!idMap.has(k)) idMap.set(k, U.uid() + idMap.size.toString(36));
      return idMap.get(k);
    };
    const refId = id => (id == null || id === '' ? null : fixId(id));
    const now = new Date().toISOString();
    const db = emptyDb();

    // Kanallar
    const chans = arr(src.channels).map(c => ({
      id: fixId(c.id || U.uid()),
      name: str(c.name, 'Kanal').trim() || 'Kanal',
      commission: Math.min(99, pos(c.commission)),
      fixedFee: pos(c.fixedFee)
    }));
    if (!chans.some(c => c.id === 'direct')) chans.unshift(Object.assign({}, DEFAULT_CHANNEL));
    db.channels = chans;

    // Ürünler
    db.products = arr(src.products).map(p => {
      const prod = {
        id: fixId(p.id || U.uid()),
        name: str(p.name, 'İsimsiz').trim() || 'İsimsiz',
        // gvTaban'ı olmayan eski ürünler eski yöntemle (kârdan, fiyata eklenmez) kalır
        inputs: Calc.normalizeInputs(Object.assign({ gvTaban: 'kar' }, p.inputs || {})),
        manualPrice: optNum(p.manualPrice),
        createdAt: str(p.createdAt, now),
        updatedAt: str(p.updatedAt, now)
      };
      // v1: elle fiyat verilmiş ya da formül farklıysa kayıtlı fiyatı koru
      if (prod.manualPrice == null && optNum(p.price) != null && p.schemaVersion == null && src.schemaVersion == null) {
        const r = Calc.compute(prod.inputs, null);
        if (!isFinite(r.birimFiyat) || Math.abs(r.birimFiyat - +p.price) > 0.01) prod.manualPrice = +p.price;
      }
      return refreshProduct(prod);
    });

    db.priceHistory = arr(src.priceHistory).map(h => ({
      id: fixId(h.id || U.uid()),
      productId: refId(h.productId),
      productName: str(h.productName),
      oldPrice: optNum(h.oldPrice),
      newPrice: n0(h.newPrice),
      cost: n0(h.cost),
      date: str(h.date, now),
      note: str(h.note)
    }));

    db.customers = arr(src.customers).map(c => ({
      id: fixId(c.id || U.uid()),
      type: c.type === 'Kurumsal' ? 'Kurumsal' : 'Bireysel',
      name: str(c.name).trim(), tax: str(c.tax), email: str(c.email),
      phone: str(c.phone), addr: str(c.addr),
      createdAt: str(c.createdAt, now)
    }));

    db.sales = arr(src.sales).map(s => ({
      id: fixId(s.id || U.uid()),
      productId: refId(s.productId),
      productName: str(s.productName, 'İsimsiz'),
      qty: Math.max(1, Math.round(n0(s.qty, 1)) || 1),
      unitPrice: pos(s.unitPrice),
      priceIncludesVat: !!s.priceIncludesVat,
      kdvRate: pos(s.kdvRate, 20),
      gvRate: pos(s.gvRate, 15),
      gvBase: Calc.GV_BASES.includes(s.gvBase) ? s.gvBase : 'kar',
      unitCost: pos(s.unitCost),          // v1'de paket payı dahildi; packCost 0 kalır
      packCost: pos(s.packCost),
      reservePerUnit: pos(s.reservePerUnit),
      commissionRate: pos(s.commissionRate),
      commissionFixed: pos(s.commissionFixed),
      channelId: s.channelId ? refId(s.channelId) : null,
      channelName: str(s.channelName),
      destination: str(s.destination, 'Belirtilmedi').trim() || 'Belirtilmedi',
      date: dateOnly(s.date) || U.todayStr(),
      note: str(s.note),
      isCredit: !!s.isCredit,
      dueDate: s.isCredit ? dateOnly(s.dueDate) : null,
      creditPaid: !!s.isCredit && !!s.creditPaid,
      creditPaidDate: s.isCredit && s.creditPaid ? dateOnly(s.creditPaidDate) : null,
      receivableId: refId(s.receivableId),
      createdAt: str(s.createdAt, now)
    }));

    db.receivables = arr(src.receivables).map(r => ({
      id: fixId(r.id || U.uid()),
      type: r.type === 'sale' ? 'sale' : 'purchase',
      title: str(r.title, 'Kayıt'),
      party: str(r.party),
      amount: pos(r.amount),
      dueDate: dateOnly(r.dueDate) || U.todayStr(),
      status: r.status === 'paid' ? 'paid' : 'pending',
      paidDate: r.status === 'paid' ? dateOnly(r.paidDate) : null,
      note: str(r.note),
      linkedSaleId: refId(r.linkedSaleId),
      createdAt: str(r.createdAt, now),
      updatedAt: str(r.updatedAt, now)
    }));

    // Satış ↔ alacak bağlantılarını onar
    const saleById = new Map(db.sales.map(s => [s.id, s]));
    const rcvById = new Map(db.receivables.map(r => [r.id, r]));
    db.receivables.forEach(r => {
      const s = r.linkedSaleId && saleById.get(r.linkedSaleId);
      if (!s || !s.isCredit) { r.linkedSaleId = null; return; }
      s.receivableId = r.id;
    });
    db.sales.forEach(s => {
      const r = s.receivableId && rcvById.get(s.receivableId);
      if (!r || r.linkedSaleId !== s.id) s.receivableId = null;
      if (!s.isCredit) { s.receivableId = null; return; }
      if (!s.dueDate) s.dueDate = s.date;
      if (!s.receivableId) {
        const nr = receivableFromSale(s, null);
        db.receivables.push(nr);
        s.receivableId = nr.id;
      } else {
        // Ödeme durumu iki tarafta aynı olsun
        const lr = rcvById.get(s.receivableId);
        s.creditPaid = lr.status === 'paid';
        s.creditPaidDate = s.creditPaid ? (lr.paidDate || s.creditPaidDate || U.todayStr()) : null;
      }
    });
    return db;
  }

  /** Yedek dosyası: yeni paket formatı ya da eski düz db JSON'u kabul edilir. */
  function parseBackup(obj) {
    if (!obj || typeof obj !== 'object') throw new Error('Geçersiz dosya');
    if (obj.app === 'sey3d-farm' && obj.db) {
      return {
        db: migrate(obj.db),
        config: obj.config && typeof obj.config === 'object' ? obj.config : null,
        settings: obj.settings && typeof obj.settings === 'object' ? obj.settings : null,
        seller: obj.seller && typeof obj.seller === 'object' ? obj.seller : null,
        invoiceNo: obj.invoiceNo != null ? String(parseInt(obj.invoiceNo, 10) || 0) : null
      };
    }
    if (Array.isArray(obj.products)) return { db: migrate(obj), config: null, settings: null, seller: null, invoiceNo: null };
    throw new Error('Tanınmayan yedek biçimi');
  }

  function makeBackup(db, extras) {
    return Object.assign({ app: 'sey3d-farm', version: SCHEMA_VERSION, exportedAt: new Date().toISOString(), db }, extras || {});
  }

  /* ---------- Tarayıcı kalıcılığı ---------- */
  function readJSON(key, def) {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : def; }
    catch (e) { console.error('Okuma hatası', key, e); return def; }
  }
  function writeJSON(key, v) { localStorage.setItem(key, JSON.stringify(v)); }

  function load() {
    const raw = readJSON(KEYS.db, null);
    const db = migrate(raw || {});
    if (!raw || raw.schemaVersion !== SCHEMA_VERSION) {
      // Göç öncesi verinin bir kopyası saklanır (geri dönüş için)
      if (raw && !localStorage.getItem(KEYS.db + '_pre_v2')) {
        try { localStorage.setItem(KEYS.db + '_pre_v2', JSON.stringify(raw)); } catch (e) { /* kota */ }
      }
      writeJSON(KEYS.db, db);
    }
    return db;
  }
  function save(db) { db.schemaVersion = SCHEMA_VERSION; writeJSON(KEYS.db, db); }
  function loadSettings() { return Object.assign({}, DEFAULT_SETTINGS, readJSON(KEYS.settings, {}) || {}); }
  function saveSettings(s) { writeJSON(KEYS.settings, s); }

  return {
    KEYS, SCHEMA_VERSION, DEFAULT_CHANNEL, DEFAULT_SETTINGS,
    emptyDb, migrate, refreshProduct, receivableFromSale, parseBackup, makeBackup,
    readJSON, writeJSON, load, save, loadSettings, saveSettings
  };
});
