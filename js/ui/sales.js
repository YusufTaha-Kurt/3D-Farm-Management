/* ============================================================
   SATIŞLAR SEKMESİ
   Satış kaydı, satış anındaki maliyet/oran/komisyonu saklar;
   ayarlar sonradan değişse de geçmiş kâr bozulmaz.
   ============================================================ */
function renderProductSelect() {
  const sel = el('s_urun');
  const cur = sel.value;
  sel.innerHTML = '<option value="">— Ürün seçin —</option>' +
    db.products.slice().sort((a, b) => a.name.localeCompare(b.name, 'tr'))
      .map(p => '<option value="' + esc(p.id) + '">' + esc(p.name) + '</option>').join('');
  if (db.products.some(p => p.id === cur)) sel.value = cur;
  el('satis_warn').innerHTML = db.products.length ? '' :
    '<div class="warn">⚠️ Henüz kayıtlı ürün yok. Önce "Hesaplama" sekmesinden bir ürün kaydedin.</div>';
}
function renderSaleChannelSelect(selectId) {
  const sel = el('s_kanal');
  const want = selectId || sel.value || 'direct';
  sel.innerHTML = channelOptionsHTML(channelById(want) ? want : 'direct');
}

/** Ürün + kanal → satışa yazılacak anlık değerler */
function saleSnapshot(p, ch) {
  ch = ch || channelById('direct') || Store.DEFAULT_CHANNEL;
  return {
    productId: p.id, productName: p.name,
    unitCost: p.unitCostExPack, packCost: p.packPerOrder, reservePerUnit: p.reservePerUnit,
    kdvRate: p.inputs.kdv, gvRate: p.inputs.gelirVergi, gvBase: p.inputs.gvTaban,
    channelId: ch.id, channelName: ch.name,
    commissionRate: ch.commission, commissionFixed: ch.fixedFee
  };
}

function onSaleProduct() {
  const p = db.products.find(x => x.id === el('s_urun').value);
  if (p) {
    el('s_fiyat').value = p.price.toFixed(2);
    el('s_priceIncVat').checked = false;
    renderSaleChannelSelect(p.inputs.kanalId);
  } else {
    el('s_fiyat').value = '';
  }
  updateSalePreview();
}
function onCreditToggle() {
  const checked = el('s_isCredit').checked;
  el('s_dueWrap').style.display = checked ? '' : 'none';
  if (checked && !el('s_dueDate').value) el('s_dueDate').value = addDays(todayStr(), 30);
}

function draftSaleFromForm() {
  const p = db.products.find(x => x.id === el('s_urun').value);
  if (!p) return null;
  return Object.assign(saleSnapshot(p, channelById(el('s_kanal').value)), {
    qty: Math.max(1, parseInt(el('s_adet').value, 10) || 1),
    unitPrice: Calc.toNum(el('s_fiyat').value, NaN),
    priceIncludesVat: el('s_priceIncVat').checked
  });
}

function updateSalePreview() {
  const box = el('s_preview');
  const s = draftSaleFromForm();
  if (!s) { box.style.display = 'none'; box.innerHTML = ''; return; }
  const p = db.products.find(x => x.id === s.productId);
  box.style.display = '';
  if (!isFinite(s.unitPrice)) { box.innerHTML = 'Birim fiyat girin.'; return; }
  const sp = Calc.saleProfit(s);
  let warn = '';
  if (s.priceIncludesVat && Math.abs(s.unitPrice - p.price) < 0.05 && Math.abs(p.priceWithVat - p.price) > 0.05) {
    warn = '<br>⚠️ Girilen fiyat ürünün KDV <b>hariç</b> fiyatına eşit; KDV\'li fiyatı ' + tl(p.priceWithVat) + '.';
  } else if (!s.priceIncludesVat && Math.abs(s.unitPrice - p.priceWithVat) < 0.05 && Math.abs(p.priceWithVat - p.price) > 0.05) {
    warn = '<br>⚠️ Girilen fiyat ürünün KDV\'li fiyatına eşit; "KDV Dahil" kutusunu işaretlemen gerekebilir.';
  }
  if (s.channelId !== p.inputs.kanalId) {
    warn += '<br><span class="muted">Not: Ürün fiyatı farklı bir kanala göre hesaplanmıştı; komisyon bu satışta değişiyor.</span>';
  }
  box.innerHTML =
    'Tahsilat (KDV\'li): <b>' + tl(sp.grossCollect) + '</b> • Ciro (KDV hariç): <b>' + tl(sp.revenue) + '</b><br>' +
    'Maliyet: <b>' + tl(sp.cost) + '</b>' +
    (sp.commission ? ' • Komisyon: <b>' + tl(sp.commission) + '</b>' : '') +
    (sp.reserve ? ' • Tampon: <b>' + tl(sp.reserve) + '</b>' : '') +
    (sp.tax ? ' • Gelir vergisi: <b>' + tl(sp.tax) + '</b>' : '') +
    ' • Net kâr: <b>' + tl(sp.net) + '</b>' +
    (sp.cost > 0 ? ' <span class="muted">(kâr oranı ' + pct(sp.net / sp.cost * 100) + ')</span>' : '') + warn;
}

function addSale() {
  const s = draftSaleFromForm();
  if (!s) { toast('Önce bir ürün seçin.', 'err'); return; }
  if (!isFinite(s.unitPrice) || s.unitPrice < 0) { toast('Geçerli bir birim fiyat girin.', 'err'); return; }
  const isCredit = el('s_isCredit').checked;
  const dueDate = isCredit ? el('s_dueDate').value : null;
  if (isCredit && !dueDate) { toast('Vadeli satış için vade tarihi girin.', 'err'); return; }
  Object.assign(s, {
    id: uid(),
    destination: el('s_musteri').value.trim() || 'Belirtilmedi',
    date: el('s_tarih').value || todayStr(),
    note: el('s_not').value.trim(),
    isCredit, dueDate, creditPaid: false, creditPaidDate: null, receivableId: null,
    createdAt: new Date().toISOString()
  });
  if (isCredit) {
    const rcv = Store.receivableFromSale(s, null);
    s.receivableId = rcv.id;
    db.receivables.push(rcv);
  }
  db.sales.push(s);
  persist();
  el('s_adet').value = 1; el('s_not').value = '';
  el('s_isCredit').checked = false; el('s_dueWrap').style.display = 'none'; el('s_dueDate').value = '';
  renderAll(); updateSalePreview();
  toast('Satış kaydedildi: ' + s.productName + ' × ' + s.qty + (isCredit ? ' (vadeli)' : ''));
}

async function deleteSale(id) {
  const s = db.sales.find(x => x.id === id);
  if (!s) return;
  const ok = await confirmDialog('Satışı Sil',
    `"<b>${esc(s.productName)}</b>" için <b>${dt(s.date)}</b> tarihli <b>${s.qty} adet</b> satış kaydı silinsin mi?` +
    (s.isCredit ? '<br><br>Bağlı vadeli kayıt da silinecek.' : ''), 'Sil', 'danger');
  if (!ok) return;
  removeSale(s);
  persist(); renderAll();
  toast('Satış kaydı silindi.');
}
function removeSale(s) {
  if (s.receivableId) db.receivables = db.receivables.filter(x => x.id !== s.receivableId);
  db.sales = db.sales.filter(x => x.id !== s.id);
}

function editSale(id) {
  const s = db.sales.find(x => x.id === id);
  if (!s) return;
  const extra = s.channelId && !channelById(s.channelId)
    ? { id: s.channelId, name: (s.channelName || 'Silinmiş kanal') + ' (kayıtlı oran)' } : null;
  openModal(`
    <h3><span class="icon info">✏️</span>Satışı Düzenle</h3>
    <div class="grid">
      <div class="fld"><label>Ürün</label><input type="text" value="${esc(s.productName)}" disabled></div>
      <div class="fld"><label>Adet</label><input type="number" id="es_qty" min="1" value="${s.qty}"></div>
      <div class="fld"><label>Birim Fiyat (₺)</label><input type="number" id="es_price" min="0" step="0.01" value="${s.unitPrice}"></div>
      <div class="fld"><label>Satış kanalı</label><select id="es_ch">${s.channelId ? '' : '<option value="">(belirtilmemiş)</option>'}${channelOptionsHTML(s.channelId, extra)}</select></div>
      <div class="fld"><label>Müşteri</label><input type="text" id="es_dest" value="${esc(s.destination || '')}"></div>
      <div class="fld"><label>Tarih</label><input type="date" id="es_date" value="${esc(s.date || '')}"></div>
      <div class="fld" style="grid-column:1/-1"><label>Not</label><input type="text" id="es_note" value="${esc(s.note || '')}"></div>
    </div>
    <div class="chk-inline" style="margin-top:8px">
      <label class="chk-row"><input type="checkbox" id="es_incVat" ${s.priceIncludesVat ? 'checked' : ''}><span>Girilen fiyat <b>KDV Dahil</b></span></label>
      <label class="chk-row"><input type="checkbox" id="es_isCredit" ${s.isCredit ? 'checked' : ''}
        onchange="document.getElementById('es_dueWrap').style.display=this.checked?'':'none';"><span>📅 Vadeli satış</span></label>
    </div>
    <div class="fld" id="es_dueWrap" style="display:${s.isCredit ? '' : 'none'};max-width:220px;margin-top:8px">
      <label>Vade Tarihi</label><input type="date" id="es_dueDate" value="${esc(s.dueDate || '')}">
    </div>
    <p class="muted" style="margin:10px 0 0">Maliyet satış anındaki değerle kalır: ${tl(s.unitCost)}/birim${s.packCost ? ' + ' + tl(s.packCost) + ' paket' : ''}.</p>
    <div class="modal-actions">
      <button class="btn btn-s" onclick="closeModal()">Vazgeç</button>
      <button class="btn btn-p" onclick="saveSaleEdit('${esc(id)}')">Kaydet</button>
    </div>`, 'editSale');
}
function saveSaleEdit(id) {
  const s = db.sales.find(x => x.id === id);
  if (!s) { closeModal(); return; }
  const newPrice = Calc.toNum(el('es_price').value, NaN);
  if (!isFinite(newPrice) || newPrice < 0) { toast('Geçersiz fiyat.', 'err'); return; }
  const newIsCredit = el('es_isCredit').checked;
  const newDueDate = el('es_dueDate').value || null;
  if (newIsCredit && !newDueDate) { toast('Vadeli satış için vade tarihi girin.', 'err'); return; }
  s.qty = Math.max(1, parseInt(el('es_qty').value, 10) || 1);
  s.unitPrice = newPrice;
  s.priceIncludesVat = el('es_incVat').checked;
  const chId = el('es_ch').value;
  const ch = channelById(chId);
  if (ch && ch.id !== s.channelId) {
    s.channelId = ch.id; s.channelName = ch.name;
    s.commissionRate = ch.commission; s.commissionFixed = ch.fixedFee;
  }
  s.destination = el('es_dest').value.trim() || 'Belirtilmedi';
  s.date = el('es_date').value || todayStr();
  s.note = el('es_note').value.trim();
  if (newIsCredit) {
    if (!s.isCredit) { s.creditPaid = false; s.creditPaidDate = null; }
    s.isCredit = true; s.dueDate = newDueDate;
    const existing = s.receivableId ? db.receivables.find(x => x.id === s.receivableId) : null;
    const r = Store.receivableFromSale(s, existing);
    if (!existing) { db.receivables.push(r); s.receivableId = r.id; }
  } else {
    if (s.receivableId) db.receivables = db.receivables.filter(x => x.id !== s.receivableId);
    s.isCredit = false; s.dueDate = null; s.receivableId = null;
    s.creditPaid = false; s.creditPaidDate = null;
  }
  persist(); closeModal(); renderAll();
  toast('Satış güncellendi.');
}

function setCreditPaid(s, paid) {
  s.creditPaid = paid;
  s.creditPaidDate = paid ? todayStr() : null;
  const r = s.receivableId && db.receivables.find(x => x.id === s.receivableId);
  if (r) { r.status = paid ? 'paid' : 'pending'; r.paidDate = s.creditPaidDate; r.updatedAt = new Date().toISOString(); }
}
function markCreditPaid(id) {
  const s = db.sales.find(x => x.id === id);
  if (!s || !s.isCredit) return;
  setCreditPaid(s, true); persist(); renderAll();
  toast('Tahsil edildi → kâr bakiyeye eklendi.');
}
function markCreditUnpaid(id) {
  const s = db.sales.find(x => x.id === id);
  if (!s || !s.isCredit) return;
  setCreditPaid(s, false); persist(); renderAll();
  toast('Ödeme geri alındı — kâr bekleyene döndü.');
}

/** Satışı bugünün tarihiyle tekrarlar. Ürün hâlâ kayıtlıysa GÜNCEL maliyet ve oranlar kullanılır. */
function repeatSale(id) {
  const s = db.sales.find(x => x.id === id);
  if (!s) return;
  const p = db.products.find(x => x.id === s.productId);
  const ns = Object.assign({}, s, {
    id: uid(), date: todayStr(), creditPaid: false, creditPaidDate: null, receivableId: null,
    createdAt: new Date().toISOString()
  });
  if (p) Object.assign(ns, saleSnapshot(p, channelById(s.channelId) || channelById(p.inputs.kanalId)));
  if (ns.isCredit) {
    const termDays = s.dueDate ? Math.max(1, Math.round((parseLocalDate(s.dueDate) - parseLocalDate(s.date)) / 86400000)) : 30;
    ns.dueDate = addDays(todayStr(), termDays);
    const rcv = Store.receivableFromSale(ns, null);
    rcv.note = 'Tekrarlanan satıştan otomatik oluşturuldu';
    ns.receivableId = rcv.id;
    db.receivables.push(rcv);
  }
  db.sales.push(ns);
  persist(); renderAll();
  toast('Satış tekrarlandı: ' + s.productName + ' × ' + s.qty + (p ? '' : ' (ürün silinmiş, eski maliyetle)'));
}

function renderSales() {
  const q = (el('satis_ara').value || '').toLocaleLowerCase('tr');
  if (!db.sales.length) { el('satis_tablo').innerHTML = '<div class="empty">Henüz satış kaydı yok.</div>'; return; }
  const list = db.sales
    .filter(s => !q || [s.productName, s.destination, s.channelName].some(v => (v || '').toLocaleLowerCase('tr').includes(q)))
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
  if (!list.length) { el('satis_tablo').innerHTML = '<div class="empty">Eşleşen kayıt yok.</div>'; return; }
  const t = todayStr();
  let h = '<table><thead><tr><th>Tarih</th><th>Ürün</th><th>Kanal</th><th class="num">Adet</th>' +
          '<th class="num">Birim Fiyat</th><th class="num">Ciro (KDV hariç)</th><th class="num">' + profitWord() + ' Kâr</th>' +
          '<th>Müşteri</th><th>Vade</th><th style="width:50px"></th></tr></thead><tbody>';
  list.forEach(s => {
    const sp = Calc.saleProfit(s);
    const realized = saleRealized(s);
    const kar = shownProfit(sp);
    const karText = realized ? tl(kar) : '<span class="muted">bekliyor</span>';
    let vadeCell = '<span class="muted">—</span>';
    if (s.isCredit) {
      if (s.creditPaid) vadeCell = '<span class="badge bg-g">✅ Ödendi ' + dt(s.creditPaidDate) + '</span>';
      else {
        let cls = 'bg-b', txt = dt(s.dueDate);
        if (s.dueDate < t) { cls = 'bg-r'; txt += ' (gecikti)'; }
        else if (s.dueDate === t) { cls = 'bg-y'; txt += ' (bugün)'; }
        vadeCell = '<span class="badge ' + cls + '">' + txt + '</span>';
      }
    }
    const priceBadge = s.priceIncludesVat ? ' <span class="badge bg-y sm" title="Girilen birim fiyat KDV dahil">KDV\'li</span>' : '';
    const id = esc(s.id);
    h += '<tr>' +
      '<td>' + dt(s.date) + '</td>' +
      '<td><b>' + esc(s.productName) + '</b>' + (s.isCredit ? ' <span class="badge bg-y sm">Vadeli</span>' : '') + '</td>' +
      '<td class="muted">' + esc(s.channelName || '—') + '</td>' +
      '<td class="num">' + s.qty + '</td>' +
      '<td class="num">' + tl(s.unitPrice) + priceBadge + '</td>' +
      '<td class="num"><b>' + tl(sp.revenue) + '</b></td>' +
      '<td class="num" style="color:' + (!realized ? 'var(--muted)' : kar < 0 ? 'var(--danger)' : 'var(--success)') + '">' + karText + '</td>' +
      '<td>' + esc(s.destination) + '</td>' +
      '<td>' + vadeCell + '</td>' +
      '<td style="text-align:right"><div class="menu-wrap">' +
        '<button class="menu-btn" onclick="toggleMenu(event, \'' + id + '\')" title="İşlemler">⋯</button>' +
        '<div class="menu-dropdown" data-for="' + id + '">' +
          '<button class="menu-item" onclick="closeMenus();editSale(\'' + id + '\')"><span class="mi">✏️</span>Düzenle</button>' +
          '<button class="menu-item" onclick="closeMenus();createInvoiceFromSale(\'' + id + '\')"><span class="mi">📄</span>Fatura Oluştur</button>' +
          (s.isCredit && !s.creditPaid ? '<button class="menu-item" onclick="closeMenus();markCreditPaid(\'' + id + '\')"><span class="mi">✅</span>Tahsil Edildi</button>' : '') +
          (s.isCredit && s.creditPaid ? '<button class="menu-item" onclick="closeMenus();markCreditUnpaid(\'' + id + '\')"><span class="mi">↩️</span>Ödemeyi Geri Al</button>' : '') +
          '<button class="menu-item" onclick="closeMenus();repeatSale(\'' + id + '\')"><span class="mi">🔁</span>Satışı Tekrarla</button>' +
          '<div class="menu-sep"></div>' +
          '<button class="menu-item danger" onclick="closeMenus();deleteSale(\'' + id + '\')"><span class="mi">🗑</span>Sil</button>' +
        '</div></div></td></tr>';
  });
  el('satis_tablo').innerHTML = h + '</tbody></table>';
}

function saleRealized(s) { return !s.isCredit || s.creditPaid; }
