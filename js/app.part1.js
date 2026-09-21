/* ============================================================
   VERİ KATMANI
   ============================================================ */
const KEY = 'yaziciFarm_v1';
const CONFIG_KEY = 'yaziciFarm_config_v2';
const THEME_KEY = 'yaziciFarm_theme';
const SELLER_KEY = 'yaziciFarm_seller_v1';
const INVNO_KEY = 'yaziciFarm_invoice_no';

const CONFIG_FIELDS = ['c_filamentFiyat','c_elektrik','c_watt','c_makine','c_iscilikSaat',
                       'c_fire','c_ekstra','c_paket','c_kar','c_gelirVergi','c_kdv'];

let db = { products: [], priceHistory: [], sales: [], receivables: [], customers: [] };
let editingId = null;
let editingReceivableId = null;
let rcvFilter = 'all';
let modalMode = null;
let dialogResolve = null;
let invoiceItems = [];

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw);
      db.products = p.products || [];
      db.priceHistory = p.priceHistory || [];
      db.sales = p.sales || [];
      db.receivables = p.receivables || [];
      db.customers = p.customers || [];
    }
  } catch (e) { console.error('Yükleme hatası', e); }
}
function save() { localStorage.setItem(KEY, JSON.stringify(db)); }
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function el(id) { return document.getElementById(id); }
function num(id) { const v = parseFloat(el(id).value); return isNaN(v) ? 0 : v; }

function tl(n) {
  if (!isFinite(n)) n = 0;
  return n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₺';
}
function dt(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  return d.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, m =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}
function xmlEsc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
}
function todayStr() { return new Date().toISOString().slice(0, 10); }
function daysDiff(dateStr) {
  if (!dateStr) return 0;
  const t = new Date(); t.setHours(0,0,0,0);
  const d = new Date(dateStr); d.setHours(0,0,0,0);
  return Math.round((d - t) / 86400000);
}
function saleRealized(s) { return !s.isCredit || s.creditPaid; }

/* ============================================================
   KÂR HESABI — Tek doğru kaynak
   ------------------------------------------------------------
   Satış kaydında saklananlar:
     unitPrice            : kullanıcının girdiği birim fiyat
     priceIncludesVat     : girilen fiyat KDV dahil mi?
     profitAfterTax       : kâr net mi (gelir vergisi düşülümüş), brüt mü?
     kdvRate              : satış anındaki KDV oranı (snapshot)
     gvRate               : satış anındaki gelir vergisi oranı (snapshot)
   Böylece config sonradan değişse geçmiş kayıtların kârı bozulmaz.
   ============================================================ */
function saleProfit(s) {
  const kdvRate = s.kdvRate != null ? s.kdvRate : 20;
  const gvRate  = s.gvRate  != null ? s.gvRate  : 15;
  const priceExVat = s.priceIncludesVat
    ? s.unitPrice / (1 + kdvRate / 100)
    : s.unitPrice;
  const brutPerUnit = priceExVat - s.unitCost;
  const brut = brutPerUnit * s.qty;
  const net  = brut * (1 - gvRate / 100);
  const afterTax = s.profitAfterTax === false ? false : true;
  return {
    brut, net,
    shown: afterTax ? net : brut,
    afterTax,
    priceExVat,
    kdvRate, gvRate
  };
}
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  el('themeBtn').textContent = t === 'dark' ? '☀️' : '🌙';
}
function toggleTheme() {
  const cur = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  const next = cur === 'dark' ? 'light' : 'dark';
  localStorage.setItem(THEME_KEY, next);
  applyTheme(next);
}
function initTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === 'dark' || saved === 'light') { applyTheme(saved); return; }
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  applyTheme(prefersDark ? 'dark' : 'light');
}
function toast(msg, type = 'ok') {
  const t = document.createElement('div');
  t.className = 'toast ' + type;
  t.textContent = msg;
  el('toasts').appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; }, 2400);
  setTimeout(() => t.remove(), 2800);
}
function closeModal() { el('modal').classList.remove('on'); modalMode = null; }
function resolveDialog(v) {
  el('modal').classList.remove('on');
  modalMode = null;
  if (dialogResolve) { const r = dialogResolve; dialogResolve = null; r(v); }
}
el('modal').addEventListener('click', e => {
  if (e.target !== el('modal')) return;
  if (modalMode === 'dialog') resolveDialog(false); else closeModal();
});
function confirmDialog(title, message, confirmText = 'Onayla', kind = 'danger') {
  return new Promise(resolve => {
    dialogResolve = resolve;
    modalMode = 'dialog';
    const iconMap = { danger: '⚠️', warn: '❓', info: 'ℹ️' };
    el('modal_box').innerHTML = `
      <h3><span class="icon ${kind}">${iconMap[kind] || '❓'}</span>${esc(title)}</h3>
      <p style="margin:0;color:var(--muted);font-size:13.5px">${message}</p>
      <div class="modal-actions">
        <button class="btn btn-s" id="dlg_no">Vazgeç</button>
        <button class="btn ${kind === 'danger' ? 'btn-d' : 'btn-p'}" id="dlg_yes">${esc(confirmText)}</button>
      </div>`;
    el('dlg_no').onclick = () => resolveDialog(false);
    el('dlg_yes').onclick = () => resolveDialog(true);
    el('modal').classList.add('on');
    setTimeout(() => el('dlg_yes').focus(), 40);
  });
}
function promptDialog(title, defVal = '', placeholder = '') {
  return new Promise(resolve => {
    dialogResolve = resolve;
    modalMode = 'dialog';
    el('modal_box').innerHTML = `
      <h3><span class="icon info">✏️</span>${esc(title)}</h3>
      <div class="fld" style="margin-top:4px">
        <input type="text" id="dlg_inp" value="${esc(defVal)}" placeholder="${esc(placeholder)}">
      </div>
      <div class="modal-actions">
        <button class="btn btn-s" id="dlg_no">Vazgeç</button>
        <button class="btn btn-p" id="dlg_ok">Onayla</button>
      </div>`;
    const inp = el('dlg_inp');
    el('dlg_no').onclick = () => resolveDialog(null);
    el('dlg_ok').onclick = () => resolveDialog(inp.value);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') resolveDialog(inp.value); });
    el('modal').classList.add('on');
    setTimeout(() => { inp.focus(); inp.select(); }, 40);
  });
}
function loadConfig() {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return false;
    const c = JSON.parse(raw);
    CONFIG_FIELDS.forEach(id => { if (c[id] != null) el(id).value = c[id]; });
    return true;
  } catch (e) { return false; }
}
function saveConfig() {
  const c = {};
  CONFIG_FIELDS.forEach(id => { c[id] = el(id).value; });
  localStorage.setItem(CONFIG_KEY, JSON.stringify(c));
  const hint = el('cfg_hint');
  if (hint) {
    hint.textContent = 'kaydedildi ✓';
    clearTimeout(hint._t);
    hint._t = setTimeout(() => { hint.textContent = 'otomatik kaydedilir ✓'; }, 1200);
  }
}
function readInputs() {
  return {
    adet: num('c_adet'), agirlik: num('c_agirlik'), sure: num('c_sure'), iscilikDk: num('c_iscilikDk'),
    filamentFiyat: num('c_filamentFiyat'), elektrik: num('c_elektrik'), watt: num('c_watt'),
    makine: num('c_makine'), iscilikSaat: num('c_iscilikSaat'),
    fire: num('c_fire'), ekstra: num('c_ekstra'), paket: num('c_paket'), kar: num('c_kar'),
    gelirVergi: num('c_gelirVergi'), kdv: num('c_kdv')
  };
}
function compute(i) {
  const adet = Math.max(1, i.adet || 1);
  const filament = (i.agirlik / 1000) * i.filamentFiyat;
  const elektrik = (i.sure * i.watt / 1000) * i.elektrik;
  const makine = i.sure * i.makine;
  const iscilik = (i.iscilikDk / 60) * i.iscilikSaat;
  const ekstra = i.ekstra;
  const baskiMaliyeti = filament + elektrik + makine;
  const ara = baskiMaliyeti + iscilik + ekstra;
  const firePay = baskiMaliyeti * (i.fire / 100);
  const paketBirim = (i.paket || 0) / adet;
  const birimMaliyet = ara + firePay + paketBirim;
  const birimFiyat = birimMaliyet * (1 + i.kar / 100);
  const kdvTutar = birimFiyat * (i.kdv / 100);
  const kdvliFiyat = birimFiyat + kdvTutar;
  const brutKar = birimFiyat - birimMaliyet;
  const gelirV = brutKar * (i.gelirVergi / 100);
  const netKar = brutKar - gelirV;
  return {
    adet, filament, elektrik, makine, iscilik, ekstra, ara, firePay, paketBirim,
    birimMaliyet, birimFiyat, kdvTutar, kdvliFiyat, brutKar, gelirV, netKar,
    toplamMaliyet: birimMaliyet * adet,
    toplamKdvli: kdvliFiyat * adet
  };
}
function recalc() {
  const i = readInputs();
  const r = compute(i);
  el('r_fiyat').textContent = tl(r.birimFiyat);
  el('r_alt').textContent = r.adet + ' adet • KDV\'li toplam ' + tl(r.toplamKdvli);
  el('r_fil').textContent = tl(r.filament);
  el('r_ele').textContent = tl(r.elektrik);
  el('r_mak').textContent = tl(r.makine);
  el('r_isc').textContent = tl(r.iscilik);
  el('r_eks').textContent = tl(r.ekstra);
  el('r_fir').textContent = tl(r.firePay);
  el('r_pak').textContent = tl(r.paketBirim);
  el('r_mal').textContent = tl(r.birimMaliyet);
  el('r_brut').textContent = tl(r.brutKar);
  el('r_gvLbl').textContent = 'Gelir vergisi (%' + i.gelirVergi + ')';
  el('r_gv').textContent = '− ' + tl(r.gelirV);
  el('r_kar').textContent = tl(r.netKar);
  el('r_kdvt').textContent = tl(r.kdvTutar);
  el('r_kdvl').textContent = tl(r.kdvliFiyat);
  el('r_tfiy').textContent = tl(r.toplamKdvli);
}
el('p_calc').addEventListener('input', e => {
  recalc();
  if (CONFIG_FIELDS.includes(e.target.id)) saveConfig();
});
function saveProduct() {
  const isim = el('c_isim').value.trim();
  if (!isim) { toast('Lütfen ürün adı girin.', 'err'); return; }
  const inp = readInputs();
  const r = compute(inp);
  const now = new Date().toISOString();
  if (editingId) {
    const p = db.products.find(x => x.id === editingId);
    if (!p) { cancelEdit(); return; }
    const oldPrice = p.price;
    p.name = isim; p.inputs = inp; p.cost = r.birimMaliyet;
    p.price = r.birimFiyat; p.priceWithVat = r.kdvliFiyat;
    p.netProfit = r.netKar; p.grossProfit = r.brutKar;
    p.updatedAt = now;
    if (Math.abs(oldPrice - r.birimFiyat) > 0.001) {
      db.priceHistory.push({
        id: uid(), productId: p.id, productName: p.name,
        oldPrice: oldPrice, newPrice: r.birimFiyat,
        cost: r.birimMaliyet, date: now, note: 'Yeniden hesaplandı'
      });
    }
    save(); cancelEdit(); renderAll();
    toast('Ürün güncellendi: ' + isim);
  } else {
    const p = {
      id: uid(), name: isim, inputs: inp,
      cost: r.birimMaliyet, price: r.birimFiyat, priceWithVat: r.kdvliFiyat,
      netProfit: r.netKar, grossProfit: r.brutKar,
      createdAt: now, updatedAt: now
    };
    db.products.push(p);
    db.priceHistory.push({
      id: uid(), productId: p.id, productName: p.name,
      oldPrice: null, newPrice: r.birimFiyat,
      cost: r.birimMaliyet, date: now, note: 'İlk fiyat'
    });
    save(); el('c_isim').value = ''; renderAll();
    toast('Ürün kaydedildi: ' + isim);
  }
}
function editProduct(id) {
  const p = db.products.find(x => x.id === id);
  if (!p) return;
  editingId = id;
  el('c_adet').value = p.inputs.adet;
  el('c_agirlik').value = p.inputs.agirlik;
  el('c_sure').value = p.inputs.sure;
  el('c_iscilikDk').value = p.inputs.iscilikDk;
  el('c_isim').value = p.name;
  el('btn_save').textContent = '💾 Güncelle';
  el('btn_cancel').style.display = '';
  el('edit_info').textContent = '✏️ Düzenleniyor: ' + p.name + ' (kayıtlı fiyat ' + tl(p.price) + ' • maliyet ' + tl(p.cost) + ')';
  recalc();
  switchTab('calc');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function cancelEdit() {
  editingId = null; el('c_isim').value = '';
  el('btn_save').textContent = '💾 Kaydet';
  el('btn_cancel').style.display = 'none';
  el('edit_info').textContent = '';
}
function resetCalc() {
  el('c_adet').value = 1; el('c_agirlik').value = 50;
  el('c_sure').value = 3; el('c_iscilikDk').value = 5;
  recalc();
}
async function deleteProduct(id) {
  const p = db.products.find(x => x.id === id);
  if (!p) return;
  const ok = await confirmDialog('Ürünü Sil',
    `"<b>${esc(p.name)}</b>" ürünü silinsin mi? Fiyat geçmişi ve satış kayıtları korunur.`,
    'Sil', 'danger');
  if (!ok) return;
  db.products = db.products.filter(x => x.id !== id);
  save(); renderAll();
  toast('Ürün silindi: ' + p.name);
}
async function quickPrice(id) {
  const p = db.products.find(x => x.id === id);
  if (!p) return;
  const v = await promptDialog(`"${p.name}" için yeni birim fiyat (KDV hariç, ₺)`,
    p.price.toFixed(2), 'Örn: 149.90');
  if (v === null) return;
  const yeni = parseFloat(String(v).replace(',', '.'));
  if (isNaN(yeni) || yeni < 0) { toast('Geçersiz fiyat.', 'err'); return; }
  const yeniMarj = p.cost > 0 ? ((yeni / p.cost) - 1) * 100 : 0;
  const kdvOran = p.inputs && p.inputs.kdv != null ? p.inputs.kdv : 20;
  const yeniKdvTutar = yeni * (kdvOran / 100);
  db.priceHistory.push({
    id: uid(), productId: p.id, productName: p.name,
    oldPrice: p.price, newPrice: yeni, cost: p.cost,
    date: new Date().toISOString(),
    note: 'Manuel fiyat → kâr marjı %' + yeniMarj.toFixed(1) + ' olarak güncellendi'
  });
  p.price = yeni;
  p.priceWithVat = yeni + yeniKdvTutar;
  p.grossProfit = yeni - p.cost;
  const gv = (p.inputs && p.inputs.gelirVergi) || 0;
  p.netProfit = p.grossProfit * (1 - gv / 100);
  if (p.inputs) p.inputs.kar = yeniMarj;
  p.updatedAt = new Date().toISOString();
  save(); renderAll();
  toast('Fiyat güncellendi → yeni kâr marjı %' + yeniMarj.toFixed(1));
}
function showHistory(id) {
  const p = db.products.find(x => x.id === id);
  if (!p) return;
  modalMode = 'info';
  const h = db.priceHistory.filter(x => x.productId === id)
            .sort((a, b) => new Date(b.date) - new Date(a.date));
  let html = '<h3><span class="icon info">🕘</span>Fiyat Geçmişi — ' + esc(p.name) + '</h3>';
  html += '<p class="muted">Güncel fiyat: <b>' + tl(p.price) + '</b> • Maliyet: ' + tl(p.cost) + '</p>';
  if (!h.length) html += '<div class="empty">Kayıt yok.</div>';
  else {
    html += '<table><thead><tr><th>Tarih</th><th class="num">Eski</th><th class="num">Yeni</th><th>Not</th></tr></thead><tbody>';
    h.forEach(x => {
      const diff = x.oldPrice != null ? x.newPrice - x.oldPrice : 0;
      const cls = diff > 0 ? 'bg-g' : (diff < 0 ? 'bg-y' : 'bg-b');
      html += '<tr><td>' + dt(x.date) + '</td>' +
        '<td class="num">' + (x.oldPrice != null ? tl(x.oldPrice) : '—') + '</td>' +
        '<td class="num"><b>' + tl(x.newPrice) + '</b> ' +
        (diff !== 0 ? '<span class="badge ' + cls + '">' + (diff > 0 ? '+' : '') + tl(diff) + '</span>' : '') +
        '</td><td class="muted">' + esc(x.note || '') + '</td></tr>';
    });
    html += '</tbody></table>';
  }
  html += '<div class="modal-actions"><button class="btn btn-s" onclick="closeModal()">Kapat</button></div>';
  el('modal_box').innerHTML = html;
  el('modal').classList.add('on');
}
function onSaleProduct() {
  const id = el('s_urun').value;
  const p = db.products.find(x => x.id === id);
  if (p) {
    el('s_fiyat').value = p.price.toFixed(2);
    el('s_priceIncVat').checked = false;
  } else {
    el('s_fiyat').value = '';
  }
  updateSalePreview();
}
function onCreditToggle() {
  const checked = el('s_isCredit').checked;
  el('s_dueWrap').style.display = checked ? '' : 'none';
  if (checked && !el('s_dueDate').value) {
    const d = new Date(); d.setDate(d.getDate() + 30);
    el('s_dueDate').value = d.toISOString().slice(0,10);
  }
}
function updateSalePreview() {
  const pid = el('s_urun').value;
  const box = el('s_preview');
  const p = db.products.find(x => x.id === pid);
  if (!p) { box.style.display = 'none'; box.innerHTML = ''; return; }
  box.style.display = '';
  const price = parseFloat(el('s_fiyat').value) || 0;
  const incVat = el('s_priceIncVat').checked;
  const afterTax = el('s_profitAfterTax').checked;
  const kdvRate = num('c_kdv');
  const gvRate = num('c_gelirVergi');
  const priceExVat = incVat ? price / (1 + kdvRate/100) : price;
  const brutPerUnit = priceExVat - p.cost;
  const netPerUnit = brutPerUnit * (1 - gvRate/100);
  let warn = '';
  if (incVat && Math.abs(price - p.priceWithVat) > 0.05 && Math.abs(price - p.price) < 0.05) {
    warn = ' ⚠️ (Ürünün KDV\'li fiyatı ' + tl(p.priceWithVat) + ')';
  } else if (!incVat && Math.abs(price - p.price) > 0.05 && Math.abs(price - p.priceWithVat) < 0.05) {
    warn = ' ⚠️ (Ürünün KDV hariç fiyatı ' + tl(p.price) + ')';
  }
  box.innerHTML =
    'Maliyet: <b>' + tl(p.cost) + '</b> • ' +
    (incVat ? 'KDV hariç: <b>' + tl(priceExVat) + '</b> • ' : '') +
    'Brüt kâr/birim: <b>' + tl(brutPerUnit) + '</b> • ' +
    'Net kâr/birim: <b>' + tl(netPerUnit) + '</b>' +
    '<br><span class="muted">Gösterilecek: <b>' + (afterTax ? 'Net (gelir vergisi sonrası)' : 'Brüt (gelir vergisi öncesi)') + '</b>' +
    ' • KDV %' + kdvRate + ' • Gelir V. %' + gvRate + warn + '</span>';
}
function addSale() {
  const pid = el('s_urun').value;
  const p = db.products.find(x => x.id === pid);
  if (!p) { toast('Önce bir ürün seçin.', 'err'); return; }
  const adet = Math.max(1, parseInt(el('s_adet').value) || 1);
  const fiyat = parseFloat(el('s_fiyat').value);
  if (isNaN(fiyat) || fiyat < 0) { toast('Geçerli bir birim fiyat girin.', 'err'); return; }
  const tarih = el('s_tarih').value || todayStr();
  const isCredit = el('s_isCredit').checked;
  const dueDate = isCredit ? el('s_dueDate').value : null;
  if (isCredit && !dueDate) { toast('Vadeli satış için vade tarihi girin.', 'err'); return; }
  const sid = uid();
  const sale = {
    id: sid, productId: p.id, productName: p.name,
    qty: adet, unitPrice: fiyat, unitCost: p.cost,
    priceIncludesVat: el('s_priceIncVat').checked,
    profitAfterTax: el('s_profitAfterTax').checked,
    kdvRate: num('c_kdv'),
    gvRate: num('c_gelirVergi'),
    destination: el('s_musteri').value.trim() || 'Belirtilmedi',
    date: tarih, note: el('s_not').value.trim(),
    isCredit: isCredit,
    dueDate: dueDate,
    creditPaid: false, creditPaidDate: null,
    receivableId: null,
    createdAt: new Date().toISOString()
  };
  if (isCredit) {
    const rcv = {
      id: uid(), type: 'sale',
      title: p.name + ' × ' + adet,
      party: sale.destination,
      amount: adet * fiyat,
      dueDate: dueDate, status: 'pending', paidDate: null,
      note: 'Satış kaydından otomatik oluşturuldu',
      linkedSaleId: sid,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
    };
    sale.receivableId = rcv.id;
    db.receivables.push(rcv);
  }
  db.sales.push(sale);
  save();
  el('s_adet').value = 1;
  el('s_not').value = '';
  el('s_isCredit').checked = false;
  el('s_dueWrap').style.display = 'none';
  el('s_dueDate').value = '';
  renderAll();
  toast('Satış kaydedildi: ' + p.name + ' × ' + adet + (isCredit ? ' (vadeli)' : ''));
}
async function deleteSale(id) {
  const s = db.sales.find(x => x.id === id);
  if (!s) return;
  const ok = await confirmDialog('Satışı Sil',
    `"<b>${esc(s.productName)}</b>" için <b>${dt(s.date)}</b> tarihli <b>${s.qty} adet</b> satış kaydı silinsin mi?` +
    (s.isCredit ? '<br><br>Bağlı vadeli kayıt da silinecek.' : ''),
    'Sil', 'danger');
  if (!ok) return;
  if (s.receivableId) db.receivables = db.receivables.filter(x => x.id !== s.receivableId);
  db.sales = db.sales.filter(x => x.id !== id);
  save(); renderAll();
  toast('Satış kaydı silindi.');
}
function editSale(id) {
  const s = db.sales.find(x => x.id === id);
  if (!s) return;
  modalMode = 'editSale';
  el('modal_box').innerHTML = `
    <h3><span class="icon info">✏️</span>Satışı Düzenle</h3>
    <div class="grid">
      <div class="fld"><label>Ürün</label><input type="text" value="${esc(s.productName)}" disabled></div>
      <div class="fld"><label>Adet</label><input type="number" id="es_qty" min="1" value="${s.qty}"></div>
      <div class="fld" style="grid-column:1/-1">
        <label>Birim Fiyat (₺)</label>
        <input type="number" id="es_price" step="0.01" value="${s.unitPrice}">
        <div class="chk-inline">
          <label class="chk-row"><input type="checkbox" id="es_incVat" ${s.priceIncludesVat ? 'checked' : ''}><span>Girilen fiyat <b>KDV Dahil</b></span></label>
          <label class="chk-row"><input type="checkbox" id="es_afterTax" ${s.profitAfterTax !== false ? 'checked' : ''}><span>Kâr <b>Gelir Vergisi Sonrası</b></span></label>
        </div>
      </div>
      <div class="fld"><label>Nereye / Müşteri</label><input type="text" id="es_dest" value="${esc(s.destination || '')}"></div>
      <div class="fld"><label>Tarih</label><input type="date" id="es_date" value="${s.date || ''}"></div>
      <div class="fld" style="grid-column:1/-1"><label>Not</label><input type="text" id="es_note" value="${esc(s.note || '')}"></div>
    </div>
    <div class="fld" style="margin-top:8px">
      <label class="chk-row">
        <input type="checkbox" id="es_isCredit" ${s.isCredit ? 'checked' : ''}
               onchange="document.getElementById('es_dueWrap').style.display=this.checked?'':'none';">
        <span>📅 Vadeli satış</span>
      </label>
    </div>
    <div class="fld" id="es_dueWrap" style="display:${s.isCredit ? '' : 'none'}">
      <label>Vade Tarihi</label>
      <input type="date" id="es_dueDate" value="${s.dueDate || ''}">
    </div>
    <div class="modal-actions">
      <button class="btn btn-s" onclick="closeModal()">Vazgeç</button>
      <button class="btn btn-p" onclick="saveSaleEdit('${id}')">Kaydet</button>
    </div>`;
  el('modal').classList.add('on');
}
function saveSaleEdit(id) {
  const s = db.sales.find(x => x.id === id);
  if (!s) { closeModal(); return; }
  const newQty = Math.max(1, parseInt(el('es_qty').value) || 1);
  const newPrice = parseFloat(el('es_price').value);
  if (isNaN(newPrice) || newPrice < 0) { toast('Geçersiz fiyat.', 'err'); return; }
  const newIsCredit = el('es_isCredit').checked;
  const newDueDate = el('es_dueDate').value || null;
  if (newIsCredit && !newDueDate) { toast('Vadeli satış için vade tarihi girin.', 'err'); return; }
  s.qty = newQty; s.unitPrice = newPrice;
  s.priceIncludesVat = el('es_incVat').checked;
  s.profitAfterTax = el('es_afterTax').checked;
  s.destination = el('es_dest').value.trim() || 'Belirtilmedi';
  s.date = el('es_date').value || todayStr();
  s.note = el('es_note').value.trim();
  s.isCredit = newIsCredit;
  s.dueDate = newIsCredit ? newDueDate : null;
  if (newIsCredit && s.receivableId) {
    const r = db.receivables.find(x => x.id === s.receivableId);
    if (r) {
      r.title = s.productName + ' × ' + s.qty;
      r.party = s.destination;
      r.amount = s.qty * s.unitPrice;
      r.dueDate = s.dueDate;
      r.updatedAt = new Date().toISOString();
    }
  } else if (newIsCredit && !s.receivableId) {
    const rcv = {
      id: uid(), type: 'sale',
      title: s.productName + ' × ' + s.qty,
      party: s.destination,
      amount: s.qty * s.unitPrice,
      dueDate: s.dueDate, status: 'pending', paidDate: null,
      note: 'Satış kaydından otomatik oluşturuldu',
      linkedSaleId: s.id,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
    };
    db.receivables.push(rcv);
    s.receivableId = rcv.id;
  } else if (!newIsCredit && s.receivableId) {
    db.receivables = db.receivables.filter(x => x.id !== s.receivableId);
    s.receivableId = null;
    s.creditPaid = false; s.creditPaidDate = null;
  }
  save(); closeModal(); renderAll();
  toast('Satış güncellendi.');
}
function markCreditPaid(id) {
  const s = db.sales.find(x => x.id === id);
  if (!s || !s.isCredit) return;
  s.creditPaid = true; s.creditPaidDate = todayStr();
  if (s.receivableId) {
    const r = db.receivables.find(x => x.id === s.receivableId);
    if (r) { r.status = 'paid'; r.paidDate = s.creditPaidDate; r.updatedAt = new Date().toISOString(); }
  }
  save(); renderAll();
  toast('Vadesi tamamlandı → kâr bakiyeye eklendi.');
}
function markCreditUnpaid(id) {
  const s = db.sales.find(x => x.id === id);
  if (!s || !s.isCredit) return;
  s.creditPaid = false; s.creditPaidDate = null;
  if (s.receivableId) {
    const r = db.receivables.find(x => x.id === s.receivableId);
    if (r) { r.status = 'pending'; r.paidDate = null; r.updatedAt = new Date().toISOString(); }
  }
  save(); renderAll();
  toast('Ödeme geri alındı — kâr bekleyene döndü.');
}
function repeatSale(id) {
  const s = db.sales.find(x => x.id === id);
  if (!s) return;
  const newSale = {
    ...s,
    id: uid(), date: todayStr(),
    creditPaid: false, creditPaidDate: null, receivableId: null,
    createdAt: new Date().toISOString()
  };
  if (newSale.isCredit && s.dueDate) {
    const diffDays = Math.max(1, daysDiff(s.dueDate));
    const d = new Date(); d.setDate(d.getDate() + diffDays);
    newSale.dueDate = d.toISOString().slice(0,10);
  }
  if (newSale.isCredit) {
    const rcv = {
      id: uid(), type: 'sale',
      title: newSale.productName + ' × ' + newSale.qty,
      party: newSale.destination,
      amount: newSale.qty * newSale.unitPrice,
      dueDate: newSale.dueDate, status: 'pending', paidDate: null,
      note: 'Tekrarlanan satıştan otomatik oluşturuldu',
      linkedSaleId: newSale.id,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
    };
    newSale.receivableId = rcv.id;
    db.receivables.push(rcv);
  }
  db.sales.push(newSale);
  save(); renderAll();
  toast('Satış tekrarlandı: ' + s.productName + ' × ' + s.qty);
}
function createInvoiceFromSale(id) {
  const s = db.sales.find(x => x.id === id);
  if (!s) return;
  el('f_cust_name').value = s.destination === 'Belirtilmedi' ? '' : (s.destination || '');
  el('f_cust_type').value = 'Bireysel';
  el('f_cust_tax').value = ''; el('f_cust_email').value = '';
  el('f_cust_phone').value = ''; el('f_cust_addr').value = '';
  const cust = db.customers.find(c =>
    c.name && s.destination && c.name.toLowerCase() === s.destination.toLowerCase());
  if (cust) {
    el('f_cust_type').value = cust.type || 'Bireysel';
    el('f_cust_tax').value = cust.tax || '';
    el('f_cust_email').value = cust.email || '';
    el('f_cust_phone').value = cust.phone || '';
    el('f_cust_addr').value = cust.addr || '';
  }
  invoiceItems = [{ desc: s.productName, qty: s.qty, price: s.unitPrice }];
  renderInvoiceItems();
  switchTab('fatura');
  toast('Fatura formu satıştan dolduruldu.');
}
function toggleMenu(e, id) {
  e.stopPropagation();
  const target = document.querySelector('.menu-dropdown[data-for="' + id + '"]');
  const isOpen = target && target.classList.contains('on');
  document.querySelectorAll('.menu-dropdown.on').forEach(d => d.classList.remove('on'));
  if (target && !isOpen) target.classList.add('on');
}
document.addEventListener('click', () => {
  document.querySelectorAll('.menu-dropdown.on').forEach(d => d.classList.remove('on'));
});
function closeMenus() {
  document.querySelectorAll('.menu-dropdown.on').forEach(d => d.classList.remove('on'));
}
function rcvStatus(r) {
  if (r.status === 'paid') return 'paid';
  const t = todayStr();
  if (r.dueDate < t) return 'overdue';
  if (r.dueDate === t) return 'today';
  return 'upcoming';
}
function setRcvFilter(f) {
  rcvFilter = f;
  document.querySelectorAll('.rv-filter').forEach(b => b.classList.toggle('on', b.dataset.f === f));
  renderReceivables();
}
function clearRcvForm() {
  el('rv_type').value = 'purchase';
  el('rv_party').value = ''; el('rv_title').value = '';
  el('rv_amount').value = ''; el('rv_due').value = todayStr();
  el('rv_note').value = '';
}
function cancelReceivableEdit() {
  editingReceivableId = null;
  clearRcvForm();
  el('rv_saveBtn').textContent = '＋ Kaydet';
  el('rv_cancelBtn').style.display = 'none';
  el('rcv_formTitle').textContent = 'Manuel Vadeli Kayıt (Alış / Borç)';
}
function saveReceivable() {
  const type = el('rv_type').value;
  const title = el('rv_title').value.trim();
  const party = el('rv_party').value.trim();
  const amount = parseFloat(el('rv_amount').value);
  const dueDate = el('rv_due').value;
  const note = el('rv_note').value.trim();
  if (!title) { toast('Açıklama girin.', 'err'); return; }
  if (isNaN(amount) || amount <= 0) { toast('Geçerli bir tutar girin.', 'err'); return; }
  if (!dueDate) { toast('Vade tarihi seçin.', 'err'); return; }
  const now = new Date().toISOString();
  if (editingReceivableId) {
    const r = db.receivables.find(x => x.id === editingReceivableId);
    if (!r) { cancelReceivableEdit(); return; }
    r.type = type; r.title = title; r.party = party;
    r.amount = amount; r.dueDate = dueDate; r.note = note;
    r.updatedAt = now;
    if (r.linkedSaleId) {
      const s = db.sales.find(x => x.id === r.linkedSaleId);
      if (s) { s.dueDate = dueDate; s.destination = party || s.destination; }
    }
    save(); cancelReceivableEdit(); renderAll();
    toast('Vadeli kayıt güncellendi.');
  } else {
    db.receivables.push({
      id: uid(), type, title, party, amount, dueDate,
      status: 'pending', paidDate: null, note,
      linkedSaleId: null,
      createdAt: now, updatedAt: now
    });
    save(); clearRcvForm(); renderAll();
    toast('Vadeli kayıt eklendi.');
  }
}
