/* ============================================================
   FATURA SEKMESİ — kalem fiyatları her zaman KDV HARİÇ tutulur.
   ============================================================ */
let invoiceItems = [];
const SELLER_FIELDS = { name: 'f_seller_name', tax: 'f_seller_tax', phone: 'f_seller_phone', email: 'f_seller_email', addr: 'f_seller_addr' };

function loadSeller() {
  const s = Store.readJSON(Store.KEYS.seller, {}) || {};
  Object.entries(SELLER_FIELDS).forEach(([k, id]) => { el(id).value = s[k] || (k === 'name' ? 'SEY3D' : ''); });
}
function readSeller() {
  const o = {};
  Object.entries(SELLER_FIELDS).forEach(([k, id]) => { o[k] = el(id).value; });
  return o;
}
function saveSeller() { Store.writeJSON(Store.KEYS.seller, readSeller()); }

function nextInvoiceNo() {
  const n = parseInt(localStorage.getItem(Store.KEYS.invNo) || '0', 10) + 1;
  return String(n).padStart(3, '0');
}
function bumpInvoiceNo() {
  const cur = parseInt(el('f_no').value || '0', 10);
  if (isFinite(cur)) localStorage.setItem(Store.KEYS.invNo, String(cur));
  el('f_no').value = nextInvoiceNo();
}

function renderInvoiceDatalist() {
  el('inv_dl').innerHTML = db.products.map(p => '<option value="' + esc(p.name) + '"></option>').join('');
}
function renderInvoiceItems() {
  if (!invoiceItems.length) invoiceItems.push({ desc: '', qty: 1, price: 0 });
  el('inv_items').innerHTML = invoiceItems.map((it, i) => `
    <div class="inv-row">
      <input list="inv_dl" placeholder="Ürün açıklaması" value="${esc(it.desc)}"
             onchange="onInvDescChange(${i}, this.value)" oninput="invoiceItems[${i}].desc = this.value">
      <input type="number" min="1" step="1" value="${it.qty}" onchange="onInvQtyChange(${i}, this.value)">
      <input type="number" min="0" step="0.01" value="${it.price}" onchange="onInvPriceChange(${i}, this.value)">
      <div class="inv-total">${tl(it.qty * it.price)}</div>
      <button class="btn btn-d btn-xs inv-del" onclick="removeInvItem(${i})" title="Sil">×</button>
    </div>`).join('');
  renderInvoiceTotals();
}
function onInvDescChange(idx, val) {
  invoiceItems[idx].desc = val;
  const p = db.products.find(x => x.name.toLocaleLowerCase('tr') === val.trim().toLocaleLowerCase('tr'));
  if (p) {
    invoiceItems[idx].price = Calc.round2(p.price);
    el('f_vat').value = p.inputs.kdv;
    renderInvoiceItems();
  }
}
function onInvQtyChange(idx, val) { invoiceItems[idx].qty = Math.max(1, parseInt(val, 10) || 1); renderInvoiceItems(); }
function onInvPriceChange(idx, val) { invoiceItems[idx].price = Math.max(0, Calc.toNum(val, 0)); renderInvoiceItems(); }
function addInvItem() { invoiceItems.push({ desc: '', qty: 1, price: 0 }); renderInvoiceItems(); }
function removeInvItem(idx) { invoiceItems.splice(idx, 1); renderInvoiceItems(); }

/** Satıştan fatura kalemi: fiyat KDV dahil girildiyse ayrıştırılır (çift KDV hatası düzeltildi). */
function saleToInvoiceItem(s) {
  return { desc: s.productName, qty: s.qty, price: Calc.round2(Calc.saleProfit(s).priceExVat) };
}
function createInvoiceFromSale(id) {
  const s = db.sales.find(x => x.id === id);
  if (!s) return;
  el('f_cust_name').value = s.destination === 'Belirtilmedi' ? '' : (s.destination || '');
  el('f_cust_type').value = 'Bireysel';
  ['f_cust_tax', 'f_cust_email', 'f_cust_phone', 'f_cust_addr'].forEach(i => { el(i).value = ''; });
  const cust = db.customers.find(c => c.name && s.destination &&
    c.name.toLocaleLowerCase('tr') === s.destination.toLocaleLowerCase('tr'));
  if (cust) fillCustomer(cust);
  invoiceItems = [saleToInvoiceItem(s)];
  el('f_vat').value = s.kdvRate;
  renderInvoiceItems();
  switchTab('fatura');
  toast('Fatura formu satıştan dolduruldu.');
}
function fillFromSales() {
  const today = todayStr();
  const todaySales = db.sales.filter(s => s.date === today);
  if (!todaySales.length) { toast('Bugün için satış kaydı bulunamadı.', 'err'); return; }
  invoiceItems = todaySales.map(saleToInvoiceItem);
  const rates = [...new Set(todaySales.map(s => s.kdvRate))];
  el('f_vat').value = rates[0];
  renderInvoiceItems();
  toast(todaySales.length + ' kalem bugünkü satışlardan çekildi.' +
    (rates.length > 1 ? ' ⚠️ Farklı KDV oranları var, KDV %' + rates[0] + ' alındı.' : ''), rates.length > 1 ? 'err' : 'ok');
}
function invoiceTotals() {
  const sub = invoiceItems.reduce((a, it) => a + it.qty * it.price, 0);
  const vat = Math.max(0, Calc.toNum(el('f_vat').value, 0));
  const vatT = sub * (vat / 100);
  return { sub, vat, vatT, total: sub + vatT };
}
function renderInvoiceTotals() {
  const t = invoiceTotals();
  el('inv_sub').textContent = tl(t.sub);
  el('inv_vatLbl').textContent = 'KDV (%' + t.vat + ')';
  el('inv_vat').textContent = tl(t.vatT);
  el('inv_total').textContent = tl(t.total);
}

/* ---------- Kayıtlı müşteriler ---------- */
function renderCustomerPresets() {
  const sel = el('f_cust_preset');
  const cur = sel.value;
  sel.innerHTML = '<option value="">— Kayıtlı müşteri seç —</option>' +
    db.customers.slice().sort((a, b) => (a.name || '').localeCompare(b.name || '', 'tr'))
      .map(c => '<option value="' + esc(c.id) + '">' + esc(c.name || 'İsimsiz') +
        (c.tax ? ' • ' + esc(c.tax) : '') + '</option>').join('');
  if (db.customers.some(c => c.id === cur)) sel.value = cur;
}
function fillCustomer(c) {
  el('f_cust_type').value = c.type || 'Bireysel';
  el('f_cust_name').value = c.name || '';
  el('f_cust_tax').value = c.tax || '';
  el('f_cust_email').value = c.email || '';
  el('f_cust_phone').value = c.phone || '';
  el('f_cust_addr').value = c.addr || '';
}
function loadCustomerPreset() {
  const c = db.customers.find(x => x.id === el('f_cust_preset').value);
  if (!c) { toast('Önce bir müşteri seçin.', 'err'); return; }
  fillCustomer(c);
  toast('Müşteri bilgileri yüklendi.');
}
async function saveCustomerPreset() {
  const name = el('f_cust_name').value.trim();
  if (!name) { toast('Ünvan / Ad Soyad girin.', 'err'); return; }
  const existing = db.customers.find(c => c.name && c.name.toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr'));
  const data = {
    type: el('f_cust_type').value, name,
    tax: el('f_cust_tax').value.trim(), email: el('f_cust_email').value.trim(),
    phone: el('f_cust_phone').value.trim(), addr: el('f_cust_addr').value.trim()
  };
  if (existing) {
    const ok = await confirmDialog('Müşteri Kaydını Güncelle',
      `"<b>${esc(name)}</b>" zaten kayıtlı. Bilgileri güncelleyeyim mi?`, 'Güncelle', 'warn');
    if (!ok) return;
    Object.assign(existing, data);
  } else {
    db.customers.push(Object.assign({ id: uid(), createdAt: new Date().toISOString() }, data));
  }
  persist(); renderCustomerPresets();
  toast(existing ? 'Müşteri güncellendi.' : 'Müşteri kaydedildi.');
}
async function deleteCustomerPreset() {
  const c = db.customers.find(x => x.id === el('f_cust_preset').value);
  if (!c) { toast('Önce bir müşteri seçin.', 'err'); return; }
  const ok = await confirmDialog('Müşteriyi Sil', `"<b>${esc(c.name)}</b>" kayıtlı müşterilerden silinsin mi?`, 'Sil', 'danger');
  if (!ok) return;
  db.customers = db.customers.filter(x => x.id !== c.id);
  persist(); renderCustomerPresets();
  toast('Müşteri silindi.');
}

/* ---------- Fatura Excel çıktısı ---------- */
function exportInvoiceXlsx() {
  const seller = readSeller();
  const sellerName = seller.name || 'SEY3D';
  const invNo = el('f_no').value || '001';
  const invDate = el('f_date').value || todayStr();
  const cust = {
    type: el('f_cust_type').value, name: el('f_cust_name').value, tax: el('f_cust_tax').value,
    email: el('f_cust_email').value, phone: el('f_cust_phone').value, addr: el('f_cust_addr').value
  };
  const items = invoiceItems.filter(it => it.desc && it.qty > 0);
  if (!items.length) { toast('En az bir kalem girin.', 'err'); return; }
  const t = invoiceTotals();
  const merges = [], rows = [];
  const blank6 = (r, st) => ['B', 'C', 'D', 'E', 'F'].map(c => xCell(c + r, '', st));
  rows.push(xRow(1, [xCell('A1', sellerName.toUpperCase() + ' — E-FATURA BİLGİ FORMU', 2), ...blank6(1, 2)]));
  merges.push('A1:F1');
  rows.push(xRow(2, [xCell('A2', sellerName, 7), xCell('B2', 'Fatura No:', 18), xCell('C2', invNo, 5), xCell('D2', 'Tarih:', 18), xCell('E2', dt(invDate), 5)]));
  const infoLine = [seller.tax && 'VKN/TCKN: ' + seller.tax, seller.phone && 'Tel: ' + seller.phone, seller.email, seller.addr].filter(Boolean).join('  •  ');
  if (infoLine) { rows.push(xRow(3, [xCell('A3', infoLine, 11)])); merges.push('A3:F3'); }
  rows.push(xRow(5, [xCell('A5', 'MÜŞTERİ BİLGİLERİ', 13), ...blank6(5, 13)]));
  merges.push('A5:F5');
  [['Fatura Tipi:', cust.type], ['Ünvan/Ad Soyad:', cust.name], ['TCKN/VKN:', cust.tax],
   ['E-Posta:', cust.email], ['Telefon:', cust.phone], ['Adres:', cust.addr]].forEach(([l, v], i) => {
    const r = 6 + i;
    rows.push(xRow(r, [xCell('A' + r, l, 18), xCell('B' + r, v, 5)]));
    merges.push('B' + r + ':F' + r);
  });
  rows.push(xRow(13, [xCell('A13', 'SİPARİŞ KALEMLERİ', 13), ...blank6(13, 13)]));
  merges.push('A13:F13');
  rows.push(xRow(14, [xCell('A14', 'Sıra', 20), xCell('B14', 'Açıklama', 20), xCell('C14', '', 20), xCell('D14', 'Adet', 20), xCell('E14', 'Birim Fiyat (KDV hariç)', 20), xCell('F14', 'Toplam', 20)]));
  merges.push('B14:C14');
  let r = 15;
  items.forEach((it, i) => {
    rows.push(xRow(r, [xCell('A' + r, i + 1, 8), xCell('B' + r, it.desc, 5), xCell('C' + r, '', 5), xCell('D' + r, it.qty, 8),
      xCell('E' + r, Calc.round2(it.price), 6), xCell('F' + r, Calc.round2(it.qty * it.price), 6)]));
    merges.push('B' + r + ':C' + r);
    r++;
  });
  r++;
  rows.push(xRow(r, [xCell('E' + r, 'Ara Toplam', 19), xCell('F' + r, Calc.round2(t.sub), 14)])); r++;
  rows.push(xRow(r, [xCell('E' + r, 'KDV (%' + t.vat + ')', 19), xCell('F' + r, Calc.round2(t.vatT), 14)])); r++;
  rows.push(xRow(r, [xCell('E' + r, 'GENEL TOPLAM', 19), xCell('F' + r, Calc.round2(t.total), 9)])); r += 2;
  rows.push(xRow(r, [xCell('A' + r, 'Sipariş Numarası:', 18), xCell('B' + r, invNo, 5)])); r++;
  rows.push(xRow(r, [xCell('A' + r, 'Düzenleme Tarihi:', 18), xCell('B' + r, dt(invDate), 5)]));
  const sheets = [{ name: 'Fatura Detayları',
    cols: [{ min: 1, max: 1, width: 22 }, { min: 2, max: 2, width: 32 }, { min: 3, max: 4, width: 10 }, { min: 5, max: 6, width: 20 }],
    rows, merges }];
  const safeName = (cust.name || 'musteri').replace(/[^\p{L}\p{N}_-]+/gu, '_');
  downloadXlsx(sheets, 'fatura_' + safeName + '_' + invNo + '.xlsx');
  bumpInvoiceNo();
  toast('Fatura (.xlsx) indirildi.');
}
