/* ============================================================
   ÜRÜNLER SEKMESİ
   ============================================================ */
function renderProducts() {
  const q = (el('urun_ara').value || '').toLocaleLowerCase('tr');
  if (!db.products.length) {
    el('urun_tablo').innerHTML = '<div class="empty">Henüz ürün kaydedilmedi.</div>';
    return;
  }
  const list = db.products
    .filter(p => p.name.toLocaleLowerCase('tr').includes(q))
    .sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  if (!list.length) { el('urun_tablo').innerHTML = '<div class="empty">Aramayla eşleşen ürün yok.</div>'; return; }
  let h = '<table><thead><tr><th>Ürün</th><th>Kanal</th><th class="num">Maliyet</th>' +
          '<th class="num">Fiyat (KDV hariç)</th><th class="num">KDV\'li</th><th class="num">Net Kâr</th>' +
          '<th class="num" title="Kârın maliyete oranı">Kâr Oranı</th><th class="num" title="Kârın satış fiyatı içindeki payı">Marj</th>' +
          '<th class="num" title="Filament fiyat tamponu (birim)">Tampon</th><th>Güncelleme</th>' +
          '<th style="text-align:right">İşlem</th></tr></thead><tbody>';
  list.forEach(p => {
    const ch = channelById(p.inputs.kanalId);
    const manualBadge = p.manualPrice != null
      ? ' <span class="badge bg-y sm" title="Hesaplanan: ' + esc(tl(p.suggestedPrice)) + '">elle</span>' : '';
    const id = esc(p.id);
    h += '<tr>' +
      '<td><b>' + esc(p.name) + '</b></td>' +
      '<td class="muted">' + esc(ch ? ch.name : '(silinmiş)') + '</td>' +
      '<td class="num">' + tl(p.cost) + '</td>' +
      '<td class="num"><b style="color:var(--primary)">' + tl(p.price) + '</b>' + manualBadge + '</td>' +
      '<td class="num">' + tl(p.priceWithVat) + '</td>' +
      '<td class="num" style="color:' + (p.netProfit < 0 ? 'var(--danger)' : 'var(--success)') + '">' + tl(p.netProfit) + '</td>' +
      '<td class="num"><span class="badge bg-b">' + pct(p.karOrani, 0) + '</span></td>' +
      '<td class="num muted">' + pct(p.marj, 0) + '</td>' +
      '<td class="num muted">' + (p.reservePerUnit > 0 ? tl(p.reservePerUnit) : '—') + '</td>' +
      '<td class="muted">' + dt(p.updatedAt) + '</td>' +
      '<td style="text-align:right;white-space:nowrap">' +
        '<button class="btn btn-s btn-xs" onclick="editProduct(\'' + id + '\')">Düzenle</button> ' +
        '<button class="btn btn-s btn-xs" onclick="quickPrice(\'' + id + '\')">Fiyat</button> ' +
        '<button class="btn btn-s btn-xs" onclick="showHistory(\'' + id + '\')">Geçmiş</button> ' +
        '<button class="btn btn-d btn-xs" onclick="deleteProduct(\'' + id + '\')">Sil</button>' +
      '</td></tr>';
  });
  el('urun_tablo').innerHTML = h + '</tbody></table>';
}

async function deleteProduct(id) {
  const p = db.products.find(x => x.id === id);
  if (!p) return;
  const ok = await confirmDialog('Ürünü Sil',
    `"<b>${esc(p.name)}</b>" ürünü silinsin mi? Fiyat geçmişi ve satış kayıtları korunur.`, 'Sil', 'danger');
  if (!ok) return;
  if (editingId === id) cancelEdit();
  db.products = db.products.filter(x => x.id !== id);
  persist(); renderAll();
  toast('Ürün silindi: ' + p.name);
}

/** Elle fiyat ver ya da kaldır. Ürünün maliyet ayarlarına dokunmaz. */
async function quickPrice(id) {
  const p = db.products.find(x => x.id === id);
  if (!p) return;
  const v = await promptDialog(`"${p.name}" için birim fiyat (KDV hariç, ₺)`,
    p.price.toFixed(2), 'Örn: 149.90',
    'Hesaplanan fiyat: <b>' + tl(p.suggestedPrice) + '</b>. Hesaplanan fiyata dönmek için kutuyu boş bırak.');
  if (v === null) return;
  const s = String(v).trim();
  const yeni = s === '' ? null : Calc.toNum(s, NaN);
  if (yeni !== null && (!isFinite(yeni) || yeni < 0)) { toast('Geçersiz fiyat.', 'err'); return; }
  const oldPrice = p.price;
  p.manualPrice = yeni;
  p.updatedAt = new Date().toISOString();
  Store.refreshProduct(p);
  if (Math.abs(oldPrice - p.price) > 0.005) {
    db.priceHistory.push({
      id: uid(), productId: p.id, productName: p.name, oldPrice, newPrice: p.price, cost: p.cost,
      date: p.updatedAt,
      note: (yeni === null ? 'Hesaplanan fiyata dönüldü' : 'Elle fiyat') + ' → kâr oranı ' + pct(p.karOrani)
    });
  }
  persist(); renderAll();
  toast('Fiyat ' + tl(p.price) + ' • kâr oranı ' + pct(p.karOrani));
}

/** Filament fiyatı vb. değişince: elle fiyatı olmayan tüm ürünleri güncel genel ayarlarla yeniden hesaplar. */
async function repriceAll() {
  const auto = db.products.filter(p => p.manualPrice == null);
  const manual = db.products.length - auto.length;
  if (!auto.length) { toast('Yeniden hesaplanacak ürün yok (hepsi elle fiyatlı).', 'err'); return; }
  const ok = await confirmDialog('Tüm Ürünleri Yeniden Fiyatla',
    `<b>${auto.length}</b> ürünün fiyatı güncel maliyet ayarları ve kanal komisyonlarıyla yeniden hesaplanacak.` +
    ' Ürünlerin adet/gram/süre/işçilik bilgisi ve kanalı korunur.' +
    (manual ? `<br><br>Elle fiyatı olan <b>${manual}</b> ürüne dokunulmayacak.` : '') +
    '<br><br>Geçmiş satışların kârı değişmez.', 'Yeniden Fiyatla', 'warn');
  if (!ok) return;
  const now = new Date().toISOString();
  let changed = 0;
  auto.forEach(p => {
    const base = Object.assign({}, p.inputs);
    const inputs = configToInputs(globalConfig, base);
    const ch = channelById(p.inputs.kanalId);
    if (ch) { inputs.komisyon = ch.commission; inputs.komisyonSabit = ch.fixedFee; }
    const oldPrice = p.price;
    p.inputs = inputs; p.updatedAt = now;
    Store.refreshProduct(p);
    if (Math.abs(oldPrice - p.price) > 0.005) {
      changed++;
      db.priceHistory.push({ id: uid(), productId: p.id, productName: p.name, oldPrice, newPrice: p.price,
        cost: p.cost, date: now, note: 'Toplu yeniden fiyatlama' });
    }
  });
  persist(); renderAll();
  toast(changed + ' ürünün fiyatı değişti.');
}

function showHistory(id) {
  const p = db.products.find(x => x.id === id);
  if (!p) return;
  const h = db.priceHistory.filter(x => x.productId === id)
            .sort((a, b) => new Date(b.date) - new Date(a.date));
  let html = '<h3><span class="icon info">🕘</span>Fiyat Geçmişi — ' + esc(p.name) + '</h3>';
  html += '<p class="muted">Güncel fiyat: <b>' + tl(p.price) + '</b> • Maliyet: ' + tl(p.cost) +
          ' • Kâr oranı ' + pct(p.karOrani) + ' • Marj ' + pct(p.marj) + '</p>';
  if (!h.length) html += '<div class="empty">Kayıt yok.</div>';
  else {
    html += '<table><thead><tr><th>Tarih</th><th class="num">Eski</th><th class="num">Yeni</th><th>Not</th></tr></thead><tbody>';
    h.forEach(x => {
      const diff = x.oldPrice != null ? x.newPrice - x.oldPrice : 0;
      const cls = diff > 0 ? 'bg-g' : (diff < 0 ? 'bg-y' : 'bg-b');
      html += '<tr><td>' + dt(x.date) + '</td>' +
        '<td class="num">' + (x.oldPrice != null ? tl(x.oldPrice) : '—') + '</td>' +
        '<td class="num"><b>' + tl(x.newPrice) + '</b> ' +
        (Math.abs(diff) > 0.005 ? '<span class="badge ' + cls + '">' + (diff > 0 ? '+' : '') + tl(diff) + '</span>' : '') +
        '</td><td class="muted">' + esc(x.note || '') + '</td></tr>';
    });
    html += '</tbody></table>';
  }
  html += '<div class="modal-actions"><button class="btn btn-s" onclick="closeModal()">Kapat</button></div>';
  openModal(html, 'info');
}
