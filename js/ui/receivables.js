/* ============================================================
   VADELİ (ALACAK / BORÇ) SEKMESİ
   ============================================================ */
let editingReceivableId = null;
let rcvFilter = 'all';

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
  el('rv_type').value = 'purchase'; el('rv_type').disabled = false;
  el('rv_party').value = ''; el('rv_title').value = '';
  el('rv_amount').value = ''; el('rv_amount').disabled = false;
  el('rv_due').value = todayStr(); el('rv_note').value = '';
  el('rv_linkedInfo').textContent = '';
}
function cancelReceivableEdit() {
  editingReceivableId = null;
  clearRcvForm();
  el('rv_saveBtn').textContent = '＋ Kaydet';
  el('rv_cancelBtn').style.display = 'none';
  el('rcv_formTitle').textContent = 'Manuel Vadeli Kayıt (Alış / Borç)';
}
function saveReceivable() {
  const r0 = editingReceivableId ? db.receivables.find(x => x.id === editingReceivableId) : null;
  const linked = r0 && r0.linkedSaleId;
  const type = el('rv_type').value;
  const title = el('rv_title').value.trim();
  const party = el('rv_party').value.trim();
  const amount = Calc.toNum(el('rv_amount').value, NaN);
  const dueDate = el('rv_due').value;
  const note = el('rv_note').value.trim();
  if (!title) { toast('Açıklama girin.', 'err'); return; }
  if (!linked && (!isFinite(amount) || amount <= 0)) { toast('Geçerli bir tutar girin.', 'err'); return; }
  if (!dueDate) { toast('Vade tarihi seçin.', 'err'); return; }
  const now = new Date().toISOString();
  if (editingReceivableId) {
    if (!r0) { cancelReceivableEdit(); return; }
    r0.title = title; r0.party = party; r0.dueDate = dueDate; r0.note = note; r0.updatedAt = now;
    if (linked) {
      // Tutar ve tür satıştan gelir; sadece taraf ve vade satışa yansıtılır
      const s = db.sales.find(x => x.id === r0.linkedSaleId);
      if (s) { s.dueDate = dueDate; if (party) s.destination = party; }
    } else {
      r0.type = type; r0.amount = Calc.round2(amount);
    }
    persist(); cancelReceivableEdit(); renderAll();
    toast('Vadeli kayıt güncellendi.');
  } else {
    db.receivables.push({
      id: uid(), type, title, party, amount: Calc.round2(amount), dueDate,
      status: 'pending', paidDate: null, note, linkedSaleId: null, createdAt: now, updatedAt: now
    });
    persist(); clearRcvForm(); renderAll();
    toast('Vadeli kayıt eklendi.');
  }
}
function editReceivable(id) {
  const r = db.receivables.find(x => x.id === id);
  if (!r) return;
  editingReceivableId = id;
  el('rv_type').value = r.type; el('rv_type').disabled = !!r.linkedSaleId;
  el('rv_title').value = r.title;
  el('rv_party').value = r.party || '';
  el('rv_amount').value = r.amount; el('rv_amount').disabled = !!r.linkedSaleId;
  el('rv_due').value = r.dueDate;
  el('rv_note').value = r.note || '';
  el('rv_linkedInfo').textContent = r.linkedSaleId
    ? 'Bu kayıt bir satışa bağlı: tutar satıştan hesaplanır (KDV dahil). Tutarı değiştirmek için satışı düzenle.' : '';
  el('rv_saveBtn').textContent = '💾 Güncelle';
  el('rv_cancelBtn').style.display = '';
  el('rcv_formTitle').textContent = 'Kaydı Düzenle' + (r.linkedSaleId ? ' (satışa bağlı)' : '');
  switchTab('vadeli');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function togglePaid(id) {
  const r = db.receivables.find(x => x.id === id);
  if (!r) return;
  const paid = r.status !== 'paid';
  const s = r.linkedSaleId && db.sales.find(x => x.id === r.linkedSaleId);
  if (s) setCreditPaid(s, paid);
  else { r.status = paid ? 'paid' : 'pending'; r.paidDate = paid ? todayStr() : null; r.updatedAt = new Date().toISOString(); }
  persist(); renderAll();
  toast(paid ? 'Ödendi olarak işaretlendi.' : 'Kayıt tekrar bekleyene alındı.');
}
/** Satışa bağlı kayıt silinirse satış da silinir; aksi hâlde tahsil edilmemiş satış "peşin" görünürdü. */
async function deleteReceivable(id) {
  const r = db.receivables.find(x => x.id === id);
  if (!r) return;
  const s = r.linkedSaleId && db.sales.find(x => x.id === r.linkedSaleId);
  const ok = await confirmDialog('Kaydı Sil',
    `"<b>${esc(r.title)}</b>" vadeli kaydı silinsin mi?` +
    (s ? `<br><br>Bu kayıt <b>${dt(s.date)}</b> tarihli satışa bağlı; <b>satış kaydı da silinecek</b>. ` +
         'Satışı tutup sadece vadeyi kaldırmak istiyorsan Satışlar sekmesinden "Düzenle" ile vadeli işaretini kaldır.' : ''),
    'Sil', 'danger');
  if (!ok) return;
  if (s) removeSale(s);
  db.receivables = db.receivables.filter(x => x.id !== id);
  if (editingReceivableId === id) cancelReceivableEdit();
  persist(); renderAll();
  toast(s ? 'Kayıt ve bağlı satış silindi.' : 'Kayıt silindi.');
}

function renderReceivables() {
  const t = todayStr();
  let alacak = 0, borc = 0, gecikSay = 0, gecikTutar = 0, bugunSay = 0, bekleyenKar = 0;
  db.receivables.forEach(r => {
    if (r.status === 'paid') return;
    if (r.type === 'sale') alacak += r.amount; else borc += r.amount;
    if (r.dueDate < t) { gecikSay++; gecikTutar += r.amount; }
    if (r.dueDate === t) bugunSay++;
    const s = r.linkedSaleId && db.sales.find(x => x.id === r.linkedSaleId);
    if (s) bekleyenKar += shownProfit(Calc.saleProfit(s));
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
  if (tab) tab.innerHTML = gecikSay > 0 ? `📅 Vadeli <span class="badge bg-r" style="margin-left:2px">${gecikSay}</span>` : '📅 Vadeli';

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
  if (!list.length) { el('rcv_tablo').innerHTML = '<div class="empty">Bu filtreye uyan kayıt yok.</div>'; return; }
  let h = '<table><thead><tr><th>Durum</th><th>Tür</th><th>Açıklama</th><th>Taraf</th>' +
          '<th class="num">Tutar</th><th>Vade</th><th>Kalan</th><th>Kaynak</th>' +
          '<th style="text-align:right">İşlem</th></tr></thead><tbody>';
  list.forEach(r => {
    const st = rcvStatus(r);
    const diff = daysDiff(r.dueDate);
    let badge, kalan, rowCls = '';
    if (st === 'overdue') { badge = '<span class="badge bg-r">⚠ Vadesi Geçti</span>'; kalan = Math.abs(diff) + ' gün gecikti'; rowCls = ' class="rcv-overdue"'; }
    else if (st === 'today') { badge = '<span class="badge bg-y">Bugün</span>'; kalan = 'Bugün vadeli'; }
    else if (st === 'upcoming') { badge = '<span class="badge bg-b">Yaklaşan</span>'; kalan = diff + ' gün kaldı'; }
    else { badge = '<span class="badge bg-g">Ödendi</span>'; kalan = r.paidDate ? dt(r.paidDate) : '—'; }
    const typeBadge = r.type === 'sale' ? '<span class="badge bg-g">Alacak ↑</span>' : '<span class="badge bg-r">Borç ↓</span>';
    const source = r.linkedSaleId ? '<span class="badge bg-b">📄 Satıştan</span>' : '<span class="muted">Manuel</span>';
    const id = esc(r.id);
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
          ? '<button class="btn btn-s btn-xs" onclick="togglePaid(\'' + id + '\')">Geri Al</button> '
          : '<button class="btn btn-p btn-xs" onclick="togglePaid(\'' + id + '\')">Ödendi</button> ') +
        '<button class="btn btn-s btn-xs" onclick="editReceivable(\'' + id + '\')">Düzenle</button> ' +
        '<button class="btn btn-d btn-xs" onclick="deleteReceivable(\'' + id + '\')">Sil</button>' +
      '</td></tr>';
  });
  el('rcv_tablo').innerHTML = h + '</tbody></table>';
}
