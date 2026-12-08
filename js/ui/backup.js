/* ============================================================
   YEDEK (JSON) VE EXCEL RAPORU
   ============================================================ */
function downloadBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}

function exportData() {
  const bundle = Store.makeBackup(db, {
    config: globalConfig, settings, seller: readSeller(),
    invoiceNo: localStorage.getItem(Store.KEYS.invNo) || '0'
  });
  downloadBlob(new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' }), 'sey3d-yedek-' + todayStr() + '.json');
  toast('Yedek indirildi (veri + ayarlar).');
}

function importData(e) {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  const reader = new FileReader();
  reader.onload = async ev => {
    let parsed;
    try { parsed = Store.parseBackup(JSON.parse(ev.target.result)); }
    catch (err) { toast('Dosya okunamadı: ' + err.message, 'err'); return; }
    const d = parsed.db;
    const ok = await confirmDialog('Yedeği Yükle',
      `Yedekte <b>${d.products.length}</b> ürün, <b>${d.sales.length}</b> satış, <b>${d.receivables.length}</b> vadeli kayıt var.` +
      '<br><br>Mevcut veriler <b>silinip</b> yedekteki veriler yüklenecek. Emin misin?' +
      (parsed.config ? '<br>Yedekteki maliyet ayarları da yüklenecek.' : ''), 'Yükle', 'warn');
    if (!ok) return;
    cancelEdit();
    db = d;
    persist();
    if (parsed.config) { globalConfig = Object.assign({}, globalConfig, parsed.config); Store.writeJSON(Store.KEYS.config, globalConfig); writeConfigToForm(globalConfig); }
    if (parsed.settings) { settings = Object.assign({}, Store.DEFAULT_SETTINGS, parsed.settings); Store.saveSettings(settings); }
    if (parsed.seller) { Store.writeJSON(Store.KEYS.seller, parsed.seller); loadSeller(); }
    if (parsed.invoiceNo != null) { localStorage.setItem(Store.KEYS.invNo, parsed.invoiceNo); el('f_no').value = nextInvoiceNo(); }
    recalc(); renderAll(); updateSalePreview();
    toast('Yedek başarıyla yüklendi.');
  };
  reader.readAsText(f);
}

function downloadPreV2() {
  const raw = localStorage.getItem(Store.KEYS.db + '_pre_v2');
  if (!raw) { toast('Güncelleme öncesi kopya yok.', 'err'); return; }
  downloadBlob(new Blob([raw], { type: 'application/json' }), 'sey3d-guncelleme-oncesi.json');
}

function exportXlsx() {
  const sheets = [];
  const R = v => Calc.round2(v);

  // Ürünler
  const prod = [xRow(1, ['Ürün', 'Kanal', 'Maliyet', 'Fiyat (KDV hariç)', 'Elle fiyat?', 'KDV\'li Fiyat', 'Brüt Kâr', 'Net Kâr',
    'Kâr Oranı %', 'Marj %', 'Tampon', 'Filament alış ₺/kg', 'Fiyatlama ₺/kg', 'Son Güncelleme']
    .map((t, i) => xCell(String.fromCharCode(65 + i) + '1', t, 20)))];
  db.products.slice().sort((a, b) => a.name.localeCompare(b.name, 'tr')).forEach((p, i) => {
    const r = i + 2, ch = channelById(p.inputs.kanalId);
    const v = [[p.name, 5], [ch ? ch.name : '(silinmiş)', 5], [R(p.cost), 6], [R(p.price), 6], [p.manualPrice != null ? 'Evet' : 'Hayır', 5],
      [R(p.priceWithVat), 6], [R(p.grossProfit), 6], [R(p.netProfit), 6], [R(p.karOrani), 8], [R(p.marj), 8],
      [R(p.reservePerUnit), 6], [p.inputs.filamentFiyat, 6], [p.inputs.filamentYenileme || '', 6], [dt(p.updatedAt), 5]];
    prod.push(xRow(r, v.map(([val, st], j) => xCell(String.fromCharCode(65 + j) + r, val, st))));
  });
  sheets.push({ name: 'Ürünler', cols: [{ min: 1, max: 2, width: 24 }, { min: 3, max: 13, width: 14 }, { min: 14, max: 14, width: 14 }], rows: prod });

  // Satışlar
  const heads = ['Tarih', 'Ürün', 'Kanal', 'Adet', 'Girilen Fiyat', 'KDV Dahil mi?', 'KDV Hariç Fiyat', 'Ciro (KDV hariç)',
    'Tahsilat (KDV\'li)', 'Maliyet', 'Komisyon', 'Tampon', 'Brüt Kâr', 'Net Kâr', 'Vadeli?', 'Vade', 'Durum', 'Müşteri', 'Not'];
  const col = i => String.fromCharCode(65 + i);
  const sale = [xRow(1, heads.map((t, i) => xCell(col(i) + '1', t, 20)))];
  db.sales.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '')).forEach((s, i) => {
    const r = i + 2, sp = Calc.saleProfit(s);
    const st = s.isCredit ? (s.creditPaid ? 'Ödendi' : (s.dueDate < todayStr() ? 'VADESİ GEÇTİ' : 'Bekliyor')) : '';
    const v = [[dt(s.date), 5], [s.productName, 5], [s.channelName || '', 5], [s.qty, 8], [s.unitPrice, 6],
      [s.priceIncludesVat ? 'Evet' : 'Hayır', 5], [R(sp.priceExVat), 6], [R(sp.revenue), 6], [R(sp.grossCollect), 6],
      [R(sp.cost), 6], [R(sp.commission), 6], [R(sp.reserve), 6], [R(sp.brut), 6], [R(sp.net), 6],
      [s.isCredit ? 'Evet' : 'Hayır', 5], [s.isCredit ? dt(s.dueDate) : '', 5], [st, 5], [s.destination || '', 5], [s.note || '', 5]];
    sale.push(xRow(r, v.map(([val, stl], j) => xCell(col(j) + r, val, stl))));
  });
  sheets.push({ name: 'Satışlar', cols: [{ min: 1, max: 3, width: 18 }, { min: 4, max: 17, width: 14 }, { min: 18, max: 19, width: 22 }], rows: sale });

  // Vadeli
  const rcv = [xRow(1, ['Tür', 'Açıklama', 'Taraf', 'Tutar (₺)', 'Vade Tarihi', 'Kalan Gün', 'Durum', 'Ödeme Tarihi', 'Kaynak', 'Not']
    .map((t, i) => xCell(col(i) + '1', t, 20)))];
  db.receivables.slice().sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || '')).forEach((r, i) => {
    const rn = i + 2, st = rcvStatus(r);
    const stTxt = { overdue: 'VADESİ GEÇTİ', today: 'BUGÜN', upcoming: 'Yaklaşan', paid: 'Ödendi' }[st];
    const v = [[r.type === 'sale' ? 'Alacak' : 'Borç', 5], [r.title, 5], [r.party || '', 5], [r.amount, 6], [dt(r.dueDate), 5],
      [r.status === 'paid' ? '' : daysDiff(r.dueDate), 8], [stTxt, 5], [r.paidDate ? dt(r.paidDate) : '', 5],
      [r.linkedSaleId ? 'Satıştan' : 'Manuel', 5], [r.note || '', 5]];
    rcv.push(xRow(rn, v.map(([val, stl], j) => xCell(col(j) + rn, val, stl))));
  });
  sheets.push({ name: 'Vadeli', cols: [{ min: 1, max: 3, width: 20 }, { min: 4, max: 9, width: 14 }, { min: 10, max: 10, width: 26 }], rows: rcv });

  // Fiyat geçmişi
  const hist = [xRow(1, ['Tarih', 'Ürün', 'Eski Fiyat', 'Yeni Fiyat', 'Fark', 'Maliyet', 'Not'].map((t, i) => xCell(col(i) + '1', t, 20)))];
  db.priceHistory.slice().sort((a, b) => new Date(b.date) - new Date(a.date)).forEach((x, i) => {
    const r = i + 2;
    const v = [[dt(x.date), 5], [x.productName, 5], [x.oldPrice != null ? R(x.oldPrice) : '', 6], [R(x.newPrice), 6],
      [x.oldPrice != null ? R(x.newPrice - x.oldPrice) : 0, 6], [R(x.cost), 6], [x.note || '', 5]];
    hist.push(xRow(r, v.map(([val, stl], j) => xCell(col(j) + r, val, stl))));
  });
  sheets.push({ name: 'Fiyat Geçmişi', cols: [{ min: 1, max: 2, width: 20 }, { min: 3, max: 6, width: 14 }, { min: 7, max: 7, width: 36 }], rows: hist });

  // Özet
  const T = { adet: 0, ciro: 0, mal: 0, kom: 0, rez: 0, kar: 0, bekleyen: 0 };
  db.sales.forEach(s => {
    const sp = Calc.saleProfit(s);
    T.adet += sp.qty; T.ciro += sp.revenue; T.mal += sp.cost; T.kom += sp.commission; T.rez += sp.reserve;
    if (saleRealized(s)) T.kar += shownProfit(sp); else T.bekleyen += shownProfit(sp);
  });
  let alacak = 0, borc = 0, gecik = 0;
  const t = todayStr();
  db.receivables.forEach(r => {
    if (r.status === 'paid') return;
    if (r.type === 'sale') alacak += r.amount; else borc += r.amount;
    if (r.dueDate < t) gecik += r.amount;
  });
  const sumRows = [
    ['Kayıtlı Ürün', db.products.length, 5], ['Toplam Satılan Adet', T.adet, 5],
    ['Toplam Ciro (KDV hariç)', R(T.ciro), 6], ['Toplam Maliyet', R(T.mal), 6], ['Toplam Komisyon', R(T.kom), 6],
    ['Biriken Filament Tamponu', R(T.rez), 6],
    ['Tahsil Edilen ' + profitWord() + ' Kâr', R(T.kar), 9], ['Vadeli Bekleyen ' + profitWord() + ' Kâr', R(T.bekleyen), 6],
    ['Bekleyen Alacak', R(alacak), 6], ['Bekleyen Borç', R(borc), 6], ['Vadesi Geçen Toplam', R(gecik), 6],
    ['Net Pozisyon (alacak − borç)', R(alacak - borc), 9]
  ];
  const sum = [xRow(1, [xCell('A1', 'GENEL ÖZET', 2), xCell('B1', '', 2), xCell('C1', '', 2), xCell('D1', '', 2)])];
  sumRows.forEach(([l, v, st], i) => { const r = i + 2; sum.push(xRow(r, [xCell('A' + r, l, 7), xCell('B' + r, v, st)])); });
  sheets.push({ name: 'Özet', cols: [{ min: 1, max: 1, width: 32 }, { min: 2, max: 4, width: 18 }], rows: sum, merges: ['A1:D1'] });

  downloadXlsx(sheets, 'sey3d-rapor-' + todayStr() + '.xlsx');
  toast('Excel (.xlsx) indirildi.');
}
