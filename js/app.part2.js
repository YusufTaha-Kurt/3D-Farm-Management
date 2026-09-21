function editReceivable(id) {
  const r = db.receivables.find(x => x.id === id);
  if (!r) return;
  editingReceivableId = id;
  el('rv_type').value = r.type;
  el('rv_title').value = r.title;
  el('rv_party').value = r.party || '';
  el('rv_amount').value = r.amount;
  el('rv_due').value = r.dueDate;
  el('rv_note').value = r.note || '';
  el('rv_saveBtn').textContent = '💾 Güncelle';
  el('rv_cancelBtn').style.display = '';
  el('rcv_formTitle').textContent = 'Kaydı Düzenle' + (r.linkedSaleId ? ' (Satışa bağlı)' : '');
  switchTab('vadeli');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
async function togglePaid(id) {
  const r = db.receivables.find(x => x.id === id);
  if (!r) return;
  if (r.status === 'paid') {
    r.status = 'pending'; r.paidDate = null;
    if (r.linkedSaleId) {
      const s = db.sales.find(x => x.id === r.linkedSaleId);
      if (s) { s.creditPaid = false; s.creditPaidDate = null; }
    }
    save(); renderAll();
    toast('Kayıt tekrar bekleyene alındı.');
  } else {
    r.status = 'paid'; r.paidDate = todayStr();
    if (r.linkedSaleId) {
      const s = db.sales.find(x => x.id === r.linkedSaleId);
      if (s) { s.creditPaid = true; s.creditPaidDate = r.paidDate; }
    }
    save(); renderAll();
    toast('Ödendi olarak işaretlendi → kâr bakiyeye eklendi.');
  }
}
async function deleteReceivable(id) {
  const r = db.receivables.find(x => x.id === id);
  if (!r) return;
  const ok = await confirmDialog('Kaydı Sil',
    `"<b>${esc(r.title)}</b>" vadeli kaydı silinsin mi?` +
    (r.linkedSaleId ? '<br><br>Bağlı satışın vadeli işareti kaldırılacak.' : ''),
    'Sil', 'danger');
  if (!ok) return;
  if (r.linkedSaleId) {
    const s = db.sales.find(x => x.id === r.linkedSaleId);
    if (s) { s.isCredit = false; s.dueDate = null; s.creditPaid = false; s.receivableId = null; }
  }
  db.receivables = db.receivables.filter(x => x.id !== id);
  save(); renderAll();
  toast('Kayıt silindi.');
}
function renderReceivables() {
  const t = todayStr();
  let alacak = 0, borc = 0, gecikSay = 0, gecikTutar = 0, bugunSay = 0, bekleyenKar = 0;
  db.receivables.forEach(r => {
    if (r.status === 'paid') return;
    if (r.type === 'sale') alacak += r.amount; else borc += r.amount;
    if (r.dueDate < t) { gecikSay++; gecikTutar += r.amount; }
    if (r.dueDate === t) bugunSay++;
    if (r.linkedSaleId) {
      const s = db.sales.find(x => x.id === r.linkedSaleId);
      if (s) bekleyenKar += saleProfit(s).shown;
    }
  });
  el('rcv_alacak').textContent = tl(alacak);
  el('rcv_borc').textContent = tl(borc);
  el('rcv_gecik').textContent = gecikSay;
  el('rcv_gecikT').textContent = tl(gecikTutar);
  el('rcv_bugun').textContent = bugunSay;
  el('rcv_bekleyenKar').textContent = tl(bekleyenKar);
  el('rcv_sumAlacak').textContent = tl(alacak);
  el('rcv_sumBorc').textContent = tl(borc);
  el('rcv_sumBekleyen').textContent = tl(bekleyenKar);
  const net = alacak - borc;
  el('rcv_net').textContent = tl(net);
  el('rcv_net').style.color = net >= 0 ? 'var(--success)' : 'var(--danger)';
  el('st_gecik').textContent = gecikSay;
  const tab = document.querySelector('.tab[data-tab="vadeli"]');
  if (tab) {
    tab.innerHTML = gecikSay > 0
      ? `📅 Vadeli <span class="badge bg-r" style="margin-left:2px">${gecikSay}</span>`
      : '📅 Vadeli';
  }
  let list = db.receivables.slice();
  if (rcvFilter === 'pending') list = list.filter(r => r.status === 'pending');
  else if (rcvFilter === 'overdue') list = list.filter(r => r.status === 'pending' && r.dueDate < t);
  else if (rcvFilter === 'today') list = list.filter(r => r.status === 'pending' && r.dueDate === t);
  else if (rcvFilter === 'paid') list = list.filter(r => r.status === 'paid');
  const order = { overdue: 0, today: 1, upcoming: 2, paid: 3 };
  list.sort((a, b) => {
    const sa = rcvStatus(a), sb = rcvStatus(b);
    if (order[sa] !== order[sb]) return order[sa] - order[sb];
    return (a.dueDate || '').localeCompare(b.dueDate || '');
  });
  if (!list.length) {
    el('rcv_tablo').innerHTML = '<div class="empty">Bu filtreye uyan kayıt yok.</div>';
    return;
  }
  let h = '<table><thead><tr><th>Durum</th><th>Tür</th><th>Açıklama</th><th>Taraf</th>' +
          '<th class="num">Tutar</th><th>Vade</th><th>Kalan</th><th>Kaynak</th>' +
          '<th style="text-align:right">İşlem</th></tr></thead><tbody>';
  list.forEach(r => {
    const st = rcvStatus(r);
    const diff = daysDiff(r.dueDate);
    let badge = '', kalan = '', rowCls = '';
    if (st === 'overdue') { badge = '<span class="badge bg-r">⚠ Vadesi Geçti</span>'; kalan = Math.abs(diff) + ' gün gecikti'; rowCls = ' class="rcv-overdue"'; }
    else if (st === 'today') { badge = '<span class="badge bg-y">Bugün</span>'; kalan = 'Bugün vadeli'; }
    else if (st === 'upcoming') { badge = '<span class="badge bg-b">Yaklaşan</span>'; kalan = diff + ' gün kaldı'; }
    else { badge = '<span class="badge bg-g">Ödendi</span>'; kalan = r.paidDate ? dt(r.paidDate) : '—'; }
    const typeBadge = r.type === 'sale'
      ? '<span class="badge bg-g">Satış ↑</span>'
      : '<span class="badge bg-r">Alış ↓</span>';
    const source = r.linkedSaleId
      ? '<span class="badge bg-b">📄 Satıştan</span>'
      : '<span class="muted">Manuel</span>';
    h += '<tr' + rowCls + '>' +
      '<td>' + badge + '</td><td>' + typeBadge + '</td>' +
      '<td><b>' + esc(r.title) + '</b></td>' +
      '<td>' + esc(r.party || '—') + '</td>' +
      '<td class="num"><b>' + tl(r.amount) + '</b></td>' +
      '<td>' + dt(r.dueDate) + '</td>' +
      '<td class="muted">' + kalan + '</td>' +
      '<td>' + source + '</td>' +
      '<td style="text-align:right;white-space:nowrap">' +
        (r.status === 'paid'
          ? '<button class="btn btn-s btn-xs" onclick="togglePaid(\'' + r.id + '\')">Geri Al</button> '
          : '<button class="btn btn-p btn-xs" onclick="togglePaid(\'' + r.id + '\')">Ödendi</button> ') +
        '<button class="btn btn-s btn-xs" onclick="editReceivable(\'' + r.id + '\')">Düzenle</button> ' +
        '<button class="btn btn-d btn-xs" onclick="deleteReceivable(\'' + r.id + '\')">Sil</button>' +
      '</td></tr>';
  });
  h += '</tbody></table>';
  el('rcv_tablo').innerHTML = h;
}
function renderCustomerPresets() {
  const sel = el('f_cust_preset');
  if (!sel) return;
  const cur = sel.value;
  sel.innerHTML = '<option value="">— Kayıtlı müşteri seç —</option>' +
    db.customers.slice().sort((a,b) => (a.name||'').localeCompare(b.name||'', 'tr'))
      .map(c => '<option value="' + c.id + '">' + esc(c.name || 'İsimsiz') +
        (c.tax ? ' • ' + esc(c.tax) : '') + '</option>').join('');
  if (db.customers.some(c => c.id === cur)) sel.value = cur;
}
function loadCustomerPreset() {
  const id = el('f_cust_preset').value;
  if (!id) { toast('Önce bir müşteri seçin.', 'err'); return; }
  const c = db.customers.find(x => x.id === id);
  if (!c) return;
  el('f_cust_type').value = c.type || 'Bireysel';
  el('f_cust_name').value = c.name || '';
  el('f_cust_tax').value = c.tax || '';
  el('f_cust_email').value = c.email || '';
  el('f_cust_phone').value = c.phone || '';
  el('f_cust_addr').value = c.addr || '';
  toast('Müşteri bilgileri yüklendi.');
}
async function saveCustomerPreset() {
  const name = el('f_cust_name').value.trim();
  if (!name) { toast('Ünvan / Ad Soyad girin.', 'err'); return; }
  const existing = db.customers.find(c => c.name && c.name.toLowerCase() === name.toLowerCase());
  const data = {
    type: el('f_cust_type').value, name,
    tax: el('f_cust_tax').value.trim(),
    email: el('f_cust_email').value.trim(),
    phone: el('f_cust_phone').value.trim(),
    addr: el('f_cust_addr').value.trim()
  };
  if (existing) {
    const ok = await confirmDialog('Müşteri Kaydını Güncelle',
      `"<b>${esc(name)}</b>" zaten kayıtlı. Bilgileri güncelleyeyim mi?`, 'Güncelle', 'warn');
    if (!ok) return;
    Object.assign(existing, data);
    save(); renderCustomerPresets();
    toast('Müşteri güncellendi.');
  } else {
    db.customers.push({ id: uid(), ...data, createdAt: new Date().toISOString() });
    save(); renderCustomerPresets();
    toast('Müşteri kaydedildi.');
  }
}
async function deleteCustomerPreset() {
  const id = el('f_cust_preset').value;
  if (!id) { toast('Önce bir müşteri seçin.', 'err'); return; }
  const c = db.customers.find(x => x.id === id);
  if (!c) return;
  const ok = await confirmDialog('Müşteriyi Sil',
    `"<b>${esc(c.name)}</b>" kayıtlı müşterilerden silinsin mi?`, 'Sil', 'danger');
  if (!ok) return;
  db.customers = db.customers.filter(x => x.id !== id);
  save(); renderCustomerPresets();
  toast('Müşteri silindi.');
}
function renderAll() {
  renderProducts();
  renderProductSelect();
  renderSales();
  renderReceivables();
  renderReports();
  renderStats();
  renderInvoiceDatalist();
  renderCustomerPresets();
}
function renderStats() {
  el('st_urun').textContent = db.products.length;
  let adet = 0, ciro = 0, kar = 0;
  db.sales.forEach(s => {
    adet += s.qty;
    ciro += s.qty * s.unitPrice;
    if (saleRealized(s)) kar += saleProfit(s).shown;
  });
  el('st_adet').textContent = adet.toLocaleString('tr-TR');
  el('st_ciro').textContent = tl(ciro);
  el('st_kar').textContent = tl(kar);
}
function renderProducts() {
  const q = (el('urun_ara').value || '').toLowerCase();
  const list = db.products
    .filter(p => p.name.toLowerCase().includes(q))
    .sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  if (!db.products.length) {
    el('urun_tablo').innerHTML = '<div class="empty">Henüz ürün kaydedilmedi.</div>';
    return;
  }
  if (!list.length) { el('urun_tablo').innerHTML = '<div class="empty">Aramayla eşleşen ürün yok.</div>'; return; }
  let h = '<table><thead><tr><th>Ürün</th><th class="num">Maliyet</th><th class="num">Fiyat (KDV hariç)</th>' +
          '<th class="num">KDV\'li</th><th class="num">Net Kâr</th><th class="num">Marj</th><th>Güncelleme</th>' +
          '<th style="text-align:right">İşlem</th></tr></thead><tbody>';
  list.forEach(p => {
    const kar = p.price - p.cost;
    const marj = p.cost > 0 ? (kar / p.cost * 100) : 0;
    const netKar = p.netProfit != null ? p.netProfit : kar;
    h += '<tr>' +
      '<td><b>' + esc(p.name) + '</b></td>' +
      '<td class="num">' + tl(p.cost) + '</td>' +
      '<td class="num"><b style="color:var(--primary)">' + tl(p.price) + '</b></td>' +
      '<td class="num">' + tl(p.priceWithVat != null ? p.priceWithVat : p.price) + '</td>' +
      '<td class="num" style="color:var(--success)">' + tl(netKar) + '</td>' +
      '<td class="num"><span class="badge bg-b">%' + marj.toFixed(0) + '</span></td>' +
      '<td class="muted">' + dt(p.updatedAt) + '</td>' +
      '<td style="text-align:right;white-space:nowrap">' +
        '<button class="btn btn-s btn-xs" onclick="editProduct(\'' + p.id + '\')">Düzenle</button> ' +
        '<button class="btn btn-s btn-xs" onclick="quickPrice(\'' + p.id + '\')">Fiyat</button> ' +
        '<button class="btn btn-s btn-xs" onclick="showHistory(\'' + p.id + '\')">Geçmiş</button> ' +
        '<button class="btn btn-d btn-xs" onclick="deleteProduct(\'' + p.id + '\')">Sil</button>' +
      '</td></tr>';
  });
  h += '</tbody></table>';
  el('urun_tablo').innerHTML = h;
}
function renderProductSelect() {
  const sel = el('s_urun');
  const cur = sel.value;
  sel.innerHTML = '<option value="">— Ürün seçin —</option>' +
    db.products.slice().sort((a, b) => a.name.localeCompare(b.name, 'tr'))
      .map(p => '<option value="' + p.id + '">' + esc(p.name) + '</option>').join('');
  if (db.products.some(p => p.id === cur)) sel.value = cur;
  el('satis_warn').innerHTML = db.products.length ? '' :
    '<div class="warn">⚠️ Henüz kayıtlı ürün yok. Önce "Hesaplama" sekmesinden bir ürün kaydedin.</div>';
}
function renderSales() {
  const q = (el('satis_ara').value || '').toLowerCase();
  const list = db.sales
    .filter(s => !q || s.productName.toLowerCase().includes(q) || (s.destination || '').toLowerCase().includes(q))
    .sort((a, b) => new Date(b.date) - new Date(a.date));
  if (!db.sales.length) {
    el('satis_tablo').innerHTML = '<div class="empty">Henüz satış kaydı yok.</div>';
    return;
  }
  if (!list.length) { el('satis_tablo').innerHTML = '<div class="empty">Eşleşen kayıt yok.</div>'; return; }
  const t = todayStr();
  let h = '<table><thead><tr><th>Tarih</th><th>Ürün</th><th class="num">Adet</th>' +
          '<th class="num">Birim Fiyat</th><th class="num">Tutar</th><th class="num">Kâr</th>' +
          '<th>Nereye</th><th>Vade</th><th style="width:50px"></th></tr></thead><tbody>';
  list.forEach(s => {
    const tutar = s.qty * s.unitPrice;
    const sp = saleProfit(s);
    const realized = saleRealized(s);
    const karText = realized ? tl(sp.shown) : '<span class="muted">bekliyor</span>';
    const karTip = sp.afterTax ? 'net' : 'brüt';
    let vadeCell = '<span class="muted">—</span>';
    if (s.isCredit) {
      if (s.creditPaid) {
        vadeCell = '<span class="badge bg-g">✅ Ödendi ' + dt(s.creditPaidDate) + '</span>';
      } else {
        let cls = 'bg-b', txt = s.dueDate ? dt(s.dueDate) : '—';
        if (s.dueDate < t) { cls = 'bg-r'; txt += ' (gecikti)'; }
        else if (s.dueDate === t) { cls = 'bg-y'; txt += ' (bugün)'; }
        vadeCell = '<span class="badge ' + cls + '">' + txt + '</span>';
      }
    }
    const priceBadge = s.priceIncludesVat
      ? ' <span class="badge bg-y sm" title="Girilen birim fiyat KDV dahil">KDV\'li</span>'
      : '';
    const karBadge = '<span class="badge bg-b sm" title="Kâr gösterimi">' + karTip + '</span>';
    h += '<tr>' +
      '<td>' + dt(s.date) + '</td>' +
      '<td><b>' + esc(s.productName) + '</b>' +
        (s.isCredit ? ' <span class="badge bg-y sm">Vadeli</span>' : '') + '</td>' +
      '<td class="num">' + s.qty + '</td>' +
      '<td class="num">' + tl(s.unitPrice) + priceBadge + '</td>' +
      '<td class="num"><b>' + tl(tutar) + '</b></td>' +
      '<td class="num" style="color:' + (realized ? 'var(--success)' : 'var(--muted)') + '">' +
        karText + ' ' + (realized ? karBadge : '') + '</td>' +
      '<td>' + esc(s.destination) + '</td>' +
      '<td>' + vadeCell + '</td>' +
      '<td style="text-align:right">' +
        '<div class="menu-wrap">' +
          '<button class="menu-btn" onclick="toggleMenu(event, \'' + s.id + '\')" title="İşlemler">⋯</button>' +
          '<div class="menu-dropdown" data-for="' + s.id + '">' +
            '<button class="menu-item" onclick="closeMenus();editSale(\'' + s.id + '\')"><span class="mi">✏️</span>Düzenle</button>' +
            '<button class="menu-item" onclick="closeMenus();createInvoiceFromSale(\'' + s.id + '\')"><span class="mi">📄</span>Fatura Oluştur</button>' +
            (s.isCredit && !s.creditPaid
              ? '<button class="menu-item" onclick="closeMenus();markCreditPaid(\'' + s.id + '\')"><span class="mi">✅</span>Vadesi Tamamlandı</button>'
              : '') +
            (s.isCredit && s.creditPaid
              ? '<button class="menu-item" onclick="closeMenus();markCreditUnpaid(\'' + s.id + '\')"><span class="mi">↩️</span>Ödemeyi Geri Al</button>'
              : '') +
            '<button class="menu-item" onclick="closeMenus();repeatSale(\'' + s.id + '\')"><span class="mi">🔁</span>Satışı Tekrarla</button>' +
            '<div class="menu-sep"></div>' +
            '<button class="menu-item danger" onclick="closeMenus();deleteSale(\'' + s.id + '\')"><span class="mi">🗑</span>Sil</button>' +
          '</div>' +
        '</div>' +
      '</td></tr>';
  });
  h += '</tbody></table>';
  el('satis_tablo').innerHTML = h;
}
function renderReports() {
  const byP = {}, byM = {}, byA = {};
  let bekleyenKar = 0;
  db.sales.forEach(s => {
    const sp = saleProfit(s);
    if (!saleRealized(s)) { bekleyenKar += sp.shown; return; }
    if (!byP[s.productName]) byP[s.productName] = { qty: 0, ciro: 0, kar: 0 };
    byP[s.productName].qty += s.qty;
    byP[s.productName].ciro += s.qty * s.unitPrice;
    byP[s.productName].kar += sp.shown;
    const mk = s.destination || 'Belirtilmedi';
    if (!byM[mk]) byM[mk] = { qty: 0, ciro: 0, kar: 0 };
    byM[mk].qty += s.qty;
    byM[mk].ciro += s.qty * s.unitPrice;
    byM[mk].kar += sp.shown;
    const ak = (s.date || '').slice(0, 7) || 'Bilinmiyor';
    if (!byA[ak]) byA[ak] = { qty: 0, ciro: 0, kar: 0 };
    byA[ak].qty += s.qty;
    byA[ak].ciro += s.qty * s.unitPrice;
    byA[ak].kar += sp.shown;
  });
  el('rap_urun').innerHTML = Object.keys(byP).length
    ? tableHTML(Object.entries(byP).sort((a,b)=>b[1].ciro-a[1].ciro), 'Ürün')
    : '<div class="empty">Tahsil edilmiş satış yok.</div>';
  el('rap_musteri').innerHTML = Object.keys(byM).length
    ? tableHTML(Object.entries(byM).sort((a,b)=>b[1].ciro-a[1].ciro), 'Kanal / Müşteri')
    : '<div class="empty">Tahsil edilmiş satış yok.</div>';
  el('rap_ay').innerHTML = Object.keys(byA).length
    ? tableHTML(Object.entries(byA).sort((a,b)=>b[0].localeCompare(a[0])), 'Ay')
    : '<div class="empty">Tahsil edilmiş satış yok.</div>';
  if (bekleyenKar > 0) {
    el('rap_ay').innerHTML += '<p class="muted" style="margin-top:10px">Vadeli satışlardan bekleyen kâr: <b>' + tl(bekleyenKar) + '</b> (ödeme alındığında raporlara eklenir).</p>';
  }
}
function tableHTML(arr, label) {
  let h = '<table><thead><tr><th>' + label + '</th><th class="num">Adet</th>' +
          '<th class="num">Ciro</th><th class="num">Kâr</th></tr></thead><tbody>';
  arr.forEach(([k, v]) => {
    h += '<tr><td><b>' + esc(k) + '</b></td><td class="num">' + v.qty + '</td>' +
         '<td class="num">' + tl(v.ciro) + '</td>' +
         '<td class="num" style="color:var(--success)">' + tl(v.kar) + '</td></tr>';
  });
  h += '</tbody></table>';
  return h;
}
function switchTab(name) {
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.dataset.tab === name));
  document.querySelectorAll('.panel').forEach(p => p.classList.toggle('on', p.id === 'p_' + name));
  renderAll();
}
document.querySelectorAll('.tab').forEach(t => t.onclick = () => switchTab(t.dataset.tab));
function loadSeller() {
  try {
    const s = JSON.parse(localStorage.getItem(SELLER_KEY) || '{}');
    el('f_seller_name').value = s.name || 'SEY3D';
    el('f_seller_tax').value = s.tax || '';
    el('f_seller_phone').value = s.phone || '';
    el('f_seller_email').value = s.email || '';
    el('f_seller_addr').value = s.addr || '';
  } catch (e) {}
}
function saveSeller() {
  localStorage.setItem(SELLER_KEY, JSON.stringify({
    name: el('f_seller_name').value, tax: el('f_seller_tax').value,
    phone: el('f_seller_phone').value, email: el('f_seller_email').value,
    addr: el('f_seller_addr').value
  }));
}
['f_seller_name','f_seller_tax','f_seller_phone','f_seller_email','f_seller_addr']
  .forEach(id => el(id).addEventListener('input', saveSeller));
function nextInvoiceNo() {
  let n = parseInt(localStorage.getItem(INVNO_KEY) || '0', 10) + 1;
  return String(n).padStart(3, '0');
}
function bumpInvoiceNo() {
  const cur = parseInt(el('f_no').value || '0', 10);
  localStorage.setItem(INVNO_KEY, String(cur));
  el('f_no').value = nextInvoiceNo();
}
function renderInvoiceDatalist() {
  el('inv_dl').innerHTML = db.products.map(p => '<option value="' + esc(p.name) + '"></option>').join('');
}
function renderInvoiceItems() {
  const wrap = el('inv_items');
  if (!invoiceItems.length) invoiceItems.push({ desc: '', qty: 1, price: 0 });
  wrap.innerHTML = invoiceItems.map((it, i) => `
    <div class="inv-row">
      <input list="inv_dl" placeholder="Ürün açıklaması" value="${esc(it.desc)}"
             onchange="onInvDescChange(${i}, this.value)" oninput="invoiceItems[${i}].desc = this.value">
      <input type="number" min="1" step="1" value="${it.qty}" oninput="onInvQtyChange(${i}, this.value)">
      <input type="number" min="0" step="0.01" value="${it.price}" oninput="onInvPriceChange(${i}, this.value)">
      <div class="inv-total">${tl(it.qty * it.price)}</div>
      <button class="btn btn-d btn-xs inv-del" onclick="removeInvItem(${i})" title="Sil">×</button>
    </div>`).join('');
  renderInvoiceTotals();
}
function onInvDescChange(idx, val) {
  invoiceItems[idx].desc = val;
  const p = db.products.find(x => x.name.toLowerCase() === val.trim().toLowerCase());
  if (p) {
    invoiceItems[idx].price = +p.price.toFixed(2);
    if (p.inputs && p.inputs.kdv != null) el('f_vat').value = p.inputs.kdv;
    renderInvoiceItems();
  }
}
function onInvQtyChange(idx, val) { invoiceItems[idx].qty = Math.max(1, parseInt(val) || 1); renderInvoiceItems(); }
function onInvPriceChange(idx, val) { invoiceItems[idx].price = Math.max(0, parseFloat(String(val).replace(',', '.')) || 0); renderInvoiceItems(); }
function addInvItem() { invoiceItems.push({ desc: '', qty: 1, price: 0 }); renderInvoiceItems(); }
function removeInvItem(idx) {
  invoiceItems.splice(idx, 1);
  if (!invoiceItems.length) invoiceItems.push({ desc: '', qty: 1, price: 0 });
  renderInvoiceItems();
}
function fillFromSales() {
  const today = todayStr();
  const todaySales = db.sales.filter(s => (s.date || '').slice(0,10) === today);
  if (!todaySales.length) { toast('Bugün için satış kaydı bulunamadı.', 'err'); return; }
  invoiceItems = todaySales.map(s => ({ desc: s.productName, qty: s.qty, price: s.unitPrice }));
  renderInvoiceItems();
  toast(todaySales.length + ' kalem bugünkü satışlardan çekildi.');
}
function renderInvoiceTotals() {
  const sub = invoiceItems.reduce((a, it) => a + it.qty * it.price, 0);
  const vat = parseFloat(el('f_vat').value) || 0;
  const vatT = sub * (vat / 100);
  el('inv_sub').textContent = tl(sub);
  el('inv_vatLbl').textContent = 'KDV (%' + vat + ')';
  el('inv_vat').textContent = tl(vatT);
  el('inv_total').textContent = tl(sub + vatT);
}
el('f_vat').addEventListener('input', renderInvoiceTotals);
function exportXlsx() {
  const sheets = [];
  const gv = num('c_gelirVergi');
  const prod = [xRow(1, [
    xCell('A1','Ürün Adı',20), xCell('B1','Maliyet',20), xCell('C1','Fiyat (KDV hariç)',20),
    xCell('D1','KDV\'li Fiyat',20), xCell('E1','Brüt Kâr',20), xCell('F1','Net Kâr',20),
    xCell('G1','Marj %',20), xCell('H1','Son Güncelleme',20)
  ])];
  db.products.slice().sort((a,b)=>a.name.localeCompare(b.name,'tr')).forEach((p, i) => {
    const r = i + 2;
    const marj = p.cost > 0 ? ((p.price - p.cost) / p.cost * 100) : 0;
    const brut = p.grossProfit != null ? p.grossProfit : (p.price - p.cost);
    const net = p.netProfit != null ? p.netProfit : brut * (1 - gv/100);
    prod.push(xRow(r, [
      xCell('A'+r,p.name,5), xCell('B'+r,p.cost,6), xCell('C'+r,p.price,6),
      xCell('D'+r, p.priceWithVat != null ? p.priceWithVat : p.price, 6),
      xCell('E'+r, brut, 6), xCell('F'+r, net, 6),
      xCell('G'+r, +marj.toFixed(2), 8), xCell('H'+r, dt(p.updatedAt), 5)
    ]));
  });
  sheets.push({ name: 'Ürünler', cols: [{min:1,max:1,width:28},{min:2,max:6,width:16},{min:7,max:7,width:10},{min:8,max:8,width:14}], rows: prod });
  const sale = [xRow(1, [
    xCell('A1','Tarih',20), xCell('B1','Ürün',20), xCell('C1','Adet',20),
    xCell('D1','Girilen Fiyat',20), xCell('E1','Fiyat KDV Dahil mi?',20),
    xCell('F1','KDV Hariç Fiyat',20), xCell('G1','Tutar (KDV hariç)',20),
    xCell('H1','Birim Maliyet',20), xCell('I1','Brüt Kâr',20), xCell('J1','Net Kâr',20),
    xCell('K1','Gösterilen',20), xCell('L1','Vadeli?',20), xCell('M1','Vade',20),
    xCell('N1','Durum',20), xCell('O1','Nereye',20), xCell('P1','Not',20)
  ])];
  db.sales.slice().sort((a,b)=>new Date(b.date)-new Date(a.date)).forEach((s, i) => {
    const r = i + 2;
    const sp = saleProfit(s);
    let creditTxt = 'Hayır', dueTxt = '', stTxt = '';
    if (s.isCredit) {
      creditTxt = 'Evet';
      dueTxt = dt(s.dueDate);
      stTxt = s.creditPaid ? 'Ödendi' : (s.dueDate < todayStr() ? 'VADESİ GEÇTİ' : 'Bekliyor');
    }
    sale.push(xRow(r, [
      xCell('A'+r, dt(s.date), 5), xCell('B'+r, s.productName, 5), xCell('C'+r, s.qty, 8),
      xCell('D'+r, s.unitPrice, 6),
      xCell('E'+r, s.priceIncludesVat ? 'Evet' : 'Hayır', 5),
      xCell('F'+r, +sp.priceExVat.toFixed(2), 6),
      xCell('G'+r, +(sp.priceExVat * s.qty).toFixed(2), 6),
      xCell('H'+r, s.unitCost, 6),
      xCell('I'+r, +sp.brut.toFixed(2), 6),
      xCell('J'+r, +sp.net.toFixed(2), 6),
      xCell('K'+r, sp.afterTax ? 'Net' : 'Brüt', 5),
      xCell('L'+r, creditTxt, 5), xCell('M'+r, dueTxt, 5), xCell('N'+r, stTxt, 5),
      xCell('O'+r, s.destination || '', 5), xCell('P'+r, s.note || '', 5)
    ]));
  });
  sheets.push({ name: 'Satışlar', cols: [{min:1,max:2,width:20},{min:3,max:8,width:14},{min:9,max:10,width:14},{min:11,max:13,width:14},{min:14,max:16,width:20}], rows: sale });
  const rcv = [xRow(1, [
    xCell('A1','Tür',20), xCell('B1','Açıklama',20), xCell('C1','Taraf',20),
    xCell('D1','Tutar (₺)',20), xCell('E1','Vade Tarihi',20), xCell('F1','Kalan Gün',20),
    xCell('G1','Durum',20), xCell('H1','Ödeme Tarihi',20), xCell('I1','Kaynak',20), xCell('J1','Not',20)
  ])];
  db.receivables.slice().sort((a,b)=>(a.dueDate||'').localeCompare(b.dueDate||'')).forEach((r, i) => {
    const rn = i + 2;
    const st = rcvStatus(r);
    const stTxt = st === 'overdue' ? 'VADESİ GEÇTİ' : st === 'today' ? 'BUGÜN' : st === 'upcoming' ? 'Yaklaşan' : 'Ödendi';
    const diff = daysDiff(r.dueDate);
    rcv.push(xRow(rn, [
      xCell('A'+rn, r.type === 'sale' ? 'Satış (Alacak)' : 'Alış (Borç)', 5),
      xCell('B'+rn, r.title, 5), xCell('C'+rn, r.party || '', 5),
      xCell('D'+rn, r.amount, 6), xCell('E'+rn, dt(r.dueDate), 5),
      xCell('F'+rn, r.status === 'paid' ? '' : diff, 8),
      xCell('G'+rn, stTxt, 5), xCell('H'+rn, r.paidDate ? dt(r.paidDate) : '', 5),
      xCell('I'+rn, r.linkedSaleId ? 'Satıştan' : 'Manuel', 5),
      xCell('J'+rn, r.note || '', 5)
    ]));
  });
  sheets.push({ name: 'Vadeli', cols: [{min:1,max:3,width:20},{min:4,max:6,width:14},{min:7,max:7,width:14},{min:8,max:10,width:22}], rows: rcv });
  const hist = [xRow(1, [
    xCell('A1','Tarih',20), xCell('B1','Ürün',20), xCell('C1','Eski Fiyat',20),
    xCell('D1','Yeni Fiyat',20), xCell('E1','Fark',20), xCell('F1','Maliyet',20), xCell('G1','Not',20)
  ])];
  db.priceHistory.slice().sort((a,b)=>new Date(b.date)-new Date(a.date)).forEach((x, i) => {
    const r = i + 2;
    const fark = x.oldPrice != null ? x.newPrice - x.oldPrice : 0;
    hist.push(xRow(r, [
      xCell('A'+r, dt(x.date), 5), xCell('B'+r, x.productName, 5),
      xCell('C'+r, x.oldPrice != null ? x.oldPrice : '', 6),
      xCell('D'+r, x.newPrice, 6), xCell('E'+r, fark, 6),
      xCell('F'+r, x.cost, 6), xCell('G'+r, x.note || '', 5)
    ]));
  });
  sheets.push({ name: 'Fiyat Geçmişi', cols: [{min:1,max:2,width:20},{min:3,max:6,width:14},{min:7,max:7,width:32}], rows: hist });
  const sum = [];
  let totalAdet = 0, totalCiro = 0, totalMal = 0, realizedKar = 0, bekleyenKar = 0;
  db.sales.forEach(s => {
    totalAdet += s.qty;
    totalCiro += s.qty * s.unitPrice;
    totalMal += s.qty * s.unitCost;
    const sp = saleProfit(s);
    if (saleRealized(s)) realizedKar += sp.shown; else bekleyenKar += sp.shown;
  });
  let sumAlacak = 0, sumBorc = 0, sumGecik = 0;
  const t = todayStr();
  db.receivables.forEach(r => {
    if (r.status === 'paid') return;
    if (r.type === 'sale') sumAlacak += r.amount; else sumBorc += r.amount;
    if (r.dueDate < t) sumGecik += r.amount;
  });
  sum.push(xRow(1, [xCell('A1', 'GENEL ÖZET', 2), xCell('B1','',2), xCell('C1','',2), xCell('D1','',2)]));
  sum.push(xRow(2, [xCell('A2', 'Kayıtlı Ürün', 7), xCell('B2', db.products.length, 5)]));
  sum.push(xRow(3, [xCell('A3', 'Toplam Satılan Adet', 7), xCell('B3', totalAdet, 5)]));
  sum.push(xRow(4, [xCell('A4', 'Toplam Ciro', 7), xCell('B4', +totalCiro.toFixed(2), 6)]));
  sum.push(xRow(5, [xCell('A5', 'Toplam Maliyet', 7), xCell('B5', +totalMal.toFixed(2), 6)]));
  sum.push(xRow(6, [xCell('A6', 'Tahsil Edilen Kâr', 7), xCell('B6', +realizedKar.toFixed(2), 9)]));
  sum.push(xRow(7, [xCell('A7', 'Vadeli Bekleyen Kâr', 7), xCell('B7', +bekleyenKar.toFixed(2), 6)]));
  sum.push(xRow(8, [xCell('A8', 'Bekleyen Alacak', 7), xCell('B8', +sumAlacak.toFixed(2), 6)]));
  sum.push(xRow(9, [xCell('A9', 'Bekleyen Borç', 7), xCell('B9', +sumBorc.toFixed(2), 6)]));
  sum.push(xRow(10, [xCell('A10', 'Vadesi Geçen Toplam', 7), xCell('B10', +sumGecik.toFixed(2), 6)]));
  sum.push(xRow(11, [xCell('A11', 'Net Nakit Pozisyon', 7), xCell('B11', +(sumAlacak - sumBorc).toFixed(2), 9)]));
  sheets.push({ name: 'Özet', cols: [{min:1,max:1,width:26},{min:2,max:4,width:18}], rows: sum, merges: ['A1:D1'] });
  downloadXlsx(sheets, 'sey3d-rapor-' + todayStr() + '.xlsx');
  toast('Excel (.xlsx) indirildi.');
}
function exportInvoiceXlsx() {
  const sellerName = el('f_seller_name').value || 'SEY3D';
  const sellerTax = el('f_seller_tax').value;
  const sellerPhone = el('f_seller_phone').value;
  const sellerEmail = el('f_seller_email').value;
  const sellerAddr = el('f_seller_addr').value;
  const invNo = el('f_no').value || '001';
  const invDate = el('f_date').value || todayStr();
  const vatOran = parseFloat(el('f_vat').value) || 0;
  const custType = el('f_cust_type').value;
  const custName = el('f_cust_name').value;
  const custTax = el('f_cust_tax').value;
  const custEmail = el('f_cust_email').value;
  const custPhone = el('f_cust_phone').value;
  const custAddr = el('f_cust_addr').value;
  const items = invoiceItems.filter(it => it.desc && it.qty > 0);
  const sub = items.reduce((a, it) => a + it.qty * it.price, 0);
  const vatT = sub * (vatOran / 100);
  const total = sub + vatT;
  const merges = [], rows = [];
  rows.push(xRow(1, [xCell('A1', sellerName.toUpperCase() + ' — E-FATURA BİLGİ FORMU', 2), xCell('B1','',2), xCell('C1','',2), xCell('D1','',2), xCell('E1','',2), xCell('F1','',2)]));
  merges.push('A1:F1');
  rows.push(xRow(2, [xCell('A2', sellerName, 7), xCell('B2', 'Fatura No:', 18), xCell('C2', invNo, 5), xCell('D2', 'Tarih:', 18), xCell('E2', dt(invDate), 5), xCell('F2','',0)]));
  if (sellerTax || sellerPhone || sellerEmail || sellerAddr) {
    const infoLine = [sellerTax && 'VKN/TCKN: ' + sellerTax, sellerPhone && 'Tel: ' + sellerPhone, sellerEmail, sellerAddr].filter(Boolean).join('  •  ');
    rows.push(xRow(3, [xCell('A3', infoLine, 11)]));
    merges.push('A3:F3');
  }
  rows.push(xRow(4, [xCell('A4','',0)]));
  rows.push(xRow(5, [xCell('A5', 'MÜŞTERİ BİLGİLERİ', 13), xCell('B5','',13), xCell('C5','',13), xCell('D5','',13), xCell('E5','',13), xCell('F5','',13)]));
  merges.push('A5:F5');
  rows.push(xRow(6, [xCell('A6', 'Fatura Tipi:', 18), xCell('B6', custType, 5)])); merges.push('B6:F6');
  rows.push(xRow(7, [xCell('A7', 'Ünvan/Ad Soyad:', 18), xCell('B7', custName, 5)])); merges.push('B7:F7');
  rows.push(xRow(8, [xCell('A8', 'TCKN/VKN:', 18), xCell('B8', custTax, 5)])); merges.push('B8:F8');
  rows.push(xRow(9, [xCell('A9', 'E-Posta:', 18), xCell('B9', custEmail, 5)])); merges.push('B9:F9');
  rows.push(xRow(10, [xCell('A10', 'Telefon:', 18), xCell('B10', custPhone, 5)])); merges.push('B10:F10');
  rows.push(xRow(11, [xCell('A11', 'Adres:', 18), xCell('B11', custAddr, 5)])); merges.push('B11:F11');
  rows.push(xRow(12, [xCell('A12','',0)]));
  rows.push(xRow(13, [xCell('A13', 'SİPARİŞ KALEMLERİ', 13), xCell('B13','',13), xCell('C13','',13), xCell('D13','',13), xCell('E13','',13), xCell('F13','',13)]));
  merges.push('A13:F13');
  rows.push(xRow(14, [xCell('A14', 'Sıra', 20), xCell('B14', 'Açıklama', 20), xCell('C14','',20), xCell('D14', 'Adet', 20), xCell('E14', 'Birim Fiyat', 20), xCell('F14', 'Toplam', 20)]));
  merges.push('B14:C14');
  let r = 15;
  items.forEach((it, i) => {
    const lineTotal = it.qty * it.price;
    rows.push(xRow(r, [xCell('A'+r, i+1, 8), xCell('B'+r, it.desc, 5), xCell('C'+r,'',5), xCell('D'+r, it.qty, 8), xCell('E'+r, +it.price.toFixed(2), 6), xCell('F'+r, +lineTotal.toFixed(2), 6)]));
    merges.push('B'+r+':C'+r);
    r++;
  });
  r++;
  rows.push(xRow(r, [xCell('A'+r,'',0), xCell('B'+r,'',0), xCell('C'+r,'',0), xCell('D'+r,'',0), xCell('E'+r, 'Ara Toplam', 19), xCell('F'+r, +sub.toFixed(2), 14)]));
  r++;
  rows.push(xRow(r, [xCell('A'+r,'',0), xCell('B'+r,'',0), xCell('C'+r,'',0), xCell('D'+r,'',0), xCell('E'+r, 'KDV (%' + vatOran + ')', 19), xCell('F'+r, +vatT.toFixed(2), 14)]));
  r++;
  rows.push(xRow(r, [xCell('A'+r,'',0), xCell('B'+r,'',0), xCell('C'+r,'',0), xCell('D'+r,'',0), xCell('E'+r, 'GENEL TOPLAM', 19), xCell('F'+r, +total.toFixed(2), 9)]));
  r += 2;
  rows.push(xRow(r, [xCell('A'+r, 'Sipariş Numarası:', 18), xCell('B'+r, invNo, 5)]));
  r++;
  rows.push(xRow(r, [xCell('A'+r, 'Düzenleme Tarihi:', 18), xCell('B'+r, dt(invDate), 5)]));
  const sheets = [{ name: 'Fatura Detayları',
    cols: [{min:1,max:1,width:22},{min:2,max:2,width:32},{min:3,max:3,width:10},{min:4,max:4,width:10},{min:5,max:5,width:16},{min:6,max:6,width:16}],
    rows: rows, merges: merges }];
  const fileName = 'fatura_' + (custName || 'musteri').replace(/\s+/g, '_') + '_' + invNo + '.xlsx';
  downloadXlsx(sheets, fileName);
  bumpInvoiceNo();
  toast('Fatura (.xlsx) indirildi.');
}
function exportData() {
  const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'sey3d-yedek-' + todayStr() + '.json';
  a.click();
  URL.revokeObjectURL(a.href);
  toast('Yedek indirildi.');
}
async function importData(e) {
  const f = e.target.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = async ev => {
    try {
      const d = JSON.parse(ev.target.result);
      if (!d.products) throw new Error('Geçersiz dosya');
      const ok = await confirmDialog('Yedeği Yükle',
        'Mevcut veriler <b>silinip</b> yedekteki veriler yüklenecek. Emin misiniz?',
        'Yükle', 'warn');
      if (!ok) return;
      db.products = d.products || [];
      db.priceHistory = d.priceHistory || [];
      db.sales = d.sales || [];
      db.receivables = d.receivables || [];
      db.customers = d.customers || [];
      save(); renderAll();
      toast('Yedek başarıyla yüklendi.');
    } catch (err) { toast('Dosya okunamadı: ' + err.message, 'err'); }
  };
  r.readAsText(f);
  e.target.value = '';
}
initTheme();
load();
if (!loadConfig()) saveConfig();
loadSeller();
el('s_tarih').value = todayStr();
el('f_date').value = todayStr();
el('f_no').value = nextInvoiceNo();
el('rv_due').value = todayStr();
addInvItem();
recalc();
renderAll();
updateSalePreview();
