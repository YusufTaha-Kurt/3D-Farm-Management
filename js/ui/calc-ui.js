/* ============================================================
   HESAPLAMA SEKMESİ
   Genel ayarlar (maliyet parametreleri + kanal) otomatik kaydedilir.
   Ürün düzenlerken ürünün KENDİ ayarları forma yüklenir ve genel
   ayarlar değiştirilmez; "Güncel ayarları uygula" ile bilinçli güncellenir.
   ============================================================ */
const FIELD_MAP = {
  adet: 'c_adet', agirlik: 'c_agirlik', sure: 'c_sure', iscilikDk: 'c_iscilikDk',
  filamentFiyat: 'c_filamentFiyat', filamentYenileme: 'c_filamentYenileme',
  elektrik: 'c_elektrik', watt: 'c_watt', makine: 'c_makine', iscilikSaat: 'c_iscilikSaat',
  fire: 'c_fire', ekstra: 'c_ekstra', paket: 'c_paket', kar: 'c_kar',
  gelirVergi: 'c_gelirVergi', gvTaban: 'c_gvTaban', kdv: 'c_kdv', alisKdv: 'c_alisKdv'
};
const ORDER_FIELDS = ['c_adet', 'c_agirlik', 'c_sure', 'c_iscilikDk'];
const CONFIG_FIELDS = Object.values(FIELD_MAP).filter(id => !ORDER_FIELDS.includes(id))
  .concat(['c_kdvIndirim', 'c_kanal']);

let editingId = null;
let editSnapshot = null;   // düzenlenen ürünün kayıtlı girdileri
let globalConfig = {};     // kayıtlı genel ayarlar (form id → değer)

/* ---------- Genel ayarlar ---------- */
function readConfigFromForm() {
  const c = {};
  CONFIG_FIELDS.forEach(id => {
    const f = el(id);
    c[id] = f.type === 'checkbox' ? f.checked : f.value;
  });
  return c;
}
function writeConfigToForm(c) {
  CONFIG_FIELDS.forEach(id => {
    if (c[id] == null) return;
    const f = el(id);
    if (f.type === 'checkbox') f.checked = c[id] === true || c[id] === 'true';
    else if (id === 'c_kanal') renderCalcChannelSelect(c[id]);
    else f.value = c[id];
  });
  syncAlisKdv();
}
function saveGlobalConfig() {
  globalConfig = readConfigFromForm();
  Store.writeJSON(Store.KEYS.config, globalConfig);
  const hint = el('cfg_hint');
  hint.textContent = 'kaydedildi ✓';
  clearTimeout(hint._t);
  hint._t = setTimeout(() => { hint.textContent = 'otomatik kaydedilir ✓'; }, 1200);
}
/** Kayıtlı genel ayarları (form yerine) girdi nesnesine çevirir — toplu yeniden fiyatlamada kullanılır. */
function configToInputs(cfg, base) {
  const i = Object.assign({}, base || {});
  Object.entries(FIELD_MAP).forEach(([k, id]) => {
    if (ORDER_FIELDS.includes(id)) return;
    if (cfg[id] != null && cfg[id] !== '') i[k] = cfg[id];
    else if (k === 'filamentYenileme') i[k] = 0;
  });
  i.kdvIndirim = cfg.c_kdvIndirim === true || cfg.c_kdvIndirim === 'true';
  return i;
}

function syncAlisKdv() {
  el('c_alisKdvWrap').style.opacity = el('c_kdvIndirim').checked ? '1' : '.45';
  el('c_alisKdv').disabled = !el('c_kdvIndirim').checked;
}

/* ---------- Kanal seçimi ---------- */
function renderCalcChannelSelect(selectId) {
  const sel = el('c_kanal');
  const want = selectId || sel.value || 'direct';
  const extra = editSnapshot && editSnapshot.kanalId === want && !channelById(want)
    ? { id: want, name: '(silinmiş kanal — %' + editSnapshot.komisyon + ')' } : null;
  sel.innerHTML = channelOptionsHTML(want, extra);
  if (!channelById(want) && !extra) sel.value = 'direct';
}
function currentCalcChannel() {
  const id = el('c_kanal').value || 'direct';
  const ch = channelById(id);
  if (ch) return ch;
  if (editSnapshot && editSnapshot.kanalId === id) {
    return { id, name: '(silinmiş kanal)', commission: editSnapshot.komisyon, fixedFee: editSnapshot.komisyonSabit };
  }
  return channelById('direct') || Store.DEFAULT_CHANNEL;
}

/* ---------- Form ↔ girdiler ---------- */
function readInputs() {
  const i = {};
  Object.entries(FIELD_MAP).forEach(([k, id]) => { i[k] = el(id).value; });
  i.kdvIndirim = el('c_kdvIndirim').checked;
  const ch = currentCalcChannel();
  i.kanalId = ch.id; i.komisyon = ch.commission; i.komisyonSabit = ch.fixedFee;
  return Calc.normalizeInputs(i);
}
function writeInputsToForm(inputs) {
  const x = Calc.normalizeInputs(inputs);
  Object.entries(FIELD_MAP).forEach(([k, id]) => {
    el(id).value = (k === 'filamentYenileme' && !x[k]) ? '' : x[k];
  });
  el('c_kdvIndirim').checked = x.kdvIndirim;
  renderCalcChannelSelect(x.kanalId);
  syncAlisKdv();
}
function manualValue() {
  const v = el('c_manual').value.trim();
  return v === '' ? null : Math.max(0, Calc.toNum(v, 0));
}

/* ---------- Hesap ve gösterim ---------- */
function recalc() {
  const i = readInputs();
  const r = Calc.compute(i, manualValue());
  if (r.gecersiz) {
    el('r_fiyat').textContent = '—';
    el('r_alt').textContent = '⚠️ Komisyon oranı çok yüksek, fiyat hesaplanamıyor.';
    return r;
  }
  el('r_fiyatLbl').textContent = r.manualPrice != null ? 'Elle Verilen Fiyat (KDV hariç)' : 'Birim Satış Fiyatı (KDV hariç)';
  el('r_fiyat').textContent = tl(r.birimFiyat);
  el('r_alt').textContent = r.manualPrice != null
    ? 'Hesaplanan fiyat ' + tl(r.onerilenFiyat) + ' • KDV\'li ' + tl(r.kdvliFiyat)
    : 'KDV\'li ' + tl(r.kdvliFiyat) + ' • ' + r.adet + ' adet toplamı ' + tl(r.toplamKdvli);
  el('r_fil').textContent = tl(r.filament);
  el('r_ele').textContent = tl(r.elektrik);
  el('r_mak').textContent = tl(r.makine);
  el('r_isc').textContent = tl(r.iscilik);
  el('r_eks').textContent = tl(r.ekstra);
  el('r_fir').textContent = tl(r.firePay);
  el('r_pak').textContent = tl(r.paketBirim);
  el('r_mal').textContent = tl(r.birimMaliyet);
  el('r_karLbl').textContent = '+ Kâr (maliyetin ' + pct(i.gvTaban !== 'kar' ? r.karOrani : r.brutKar / r.birimMaliyet * 100) + '\'i)';
  const addTax = i.gvTaban !== 'kar';
  const karShown = addTax ? r.netKar : r.brutKar;
  el('r_brut').textContent = tl(karShown);
  el('r_brut').style.color = karShown < 0 ? 'var(--danger)' : '';
  el('r_gvAddRow').style.display = addTax ? '' : 'none';
  el('r_gvSubRow').style.display = addTax ? 'none' : '';
  el('r_gvAddLbl').textContent = '+ Gelir vergisi kesintisi (%' + i.gelirVergi + ', ' + (i.gvTaban === 'kdvli' ? 'KDV dahil tutardan' : 'KDV hariç tutardan') + ')';
  el('r_gvAdd').textContent = tl(r.gelirV);
  el('r_yen').textContent = tl(r.yenilemePayi);
  const tw = el('tampon_warn');
  if (r.tamponBitti) {
    tw.style.display = '';
    tw.innerHTML = '⚠️ Filament alış fiyatı (' + tl(i.filamentFiyat) + '/kg) fiyatlama fiyatına (' + tl(i.filamentYenileme) +
      '/kg) ulaştı ya da geçti — tampon bitti. Fiyatlama fiyatını yükseltip ürünleri yeniden fiyatlama zamanı.';
  } else tw.style.display = 'none';
  el('r_komLbl').textContent = '+ Kanal komisyonu' + (i.komisyon || i.komisyonSabit ? ' (%' + i.komisyon + (i.komisyonSabit ? ' + ' + tl(i.komisyonSabit) + '/sipariş' : '') + ')' : '');
  el('r_kom').textContent = tl(r.komisyonTutar);
  el('r_fiyat2').textContent = tl(r.birimFiyat);
  el('r_gvLbl').textContent = 'Gelir vergisi (%' + i.gelirVergi + ', kârdan)';
  el('r_gv').textContent = '− ' + tl(r.gelirV);
  el('r_kar').textContent = tl(r.netKar);
  el('r_karOran').textContent = pct(r.karOrani);
  el('r_marj').textContent = pct(r.marj);
  el('r_kdvLbl').textContent = 'KDV (%' + i.kdv + ')';
  el('r_kdvt').textContent = tl(r.kdvTutar);
  el('r_kdvl').textContent = tl(r.kdvliFiyat);
  el('r_tfiy').textContent = tl(r.toplamKdvli);
  return r;
}

function onCalcInput(e) {
  if (e.target.id === 'c_kdvIndirim') syncAlisKdv();
  recalc();
  if (!editingId && CONFIG_FIELDS.includes(e.target.id)) saveGlobalConfig();
}

/* ---------- Ürün kaydet / düzenle ---------- */
function saveProduct() {
  const isim = el('c_isim').value.trim();
  if (!isim) { toast('Lütfen ürün adı girin.', 'err'); return; }
  const inputs = readInputs();
  const manual = manualValue();
  const r = Calc.compute(inputs, manual);
  if (r.gecersiz) { toast('Fiyat hesaplanamıyor (komisyon çok yüksek).', 'err'); return; }
  const now = new Date().toISOString();
  if (editingId) {
    const p = db.products.find(x => x.id === editingId);
    if (!p) { cancelEdit(); return; }
    const oldPrice = p.price;
    p.name = isim; p.inputs = inputs; p.manualPrice = manual; p.updatedAt = now;
    Store.refreshProduct(p);
    if (Math.abs(oldPrice - p.price) > 0.005) {
      db.priceHistory.push({
        id: uid(), productId: p.id, productName: p.name, oldPrice, newPrice: p.price,
        cost: p.cost, date: now, note: manual != null ? 'Elle fiyat' : 'Yeniden hesaplandı'
      });
    }
    persist(); cancelEdit(); renderAll();
    toast('Ürün güncellendi: ' + isim);
  } else {
    const p = Store.refreshProduct({ id: uid(), name: isim, inputs, manualPrice: manual, createdAt: now, updatedAt: now });
    db.products.push(p);
    db.priceHistory.push({
      id: uid(), productId: p.id, productName: p.name, oldPrice: null, newPrice: p.price,
      cost: p.cost, date: now, note: 'İlk fiyat'
    });
    persist();
    el('c_isim').value = ''; el('c_manual').value = '';
    recalc(); renderAll();
    toast('Ürün kaydedildi: ' + isim);
  }
}

function editProduct(id) {
  const p = db.products.find(x => x.id === id);
  if (!p) return;
  editingId = id;
  editSnapshot = Object.assign({}, p.inputs);
  writeInputsToForm(p.inputs);
  el('c_isim').value = p.name;
  el('c_manual').value = p.manualPrice != null ? p.manualPrice : '';
  el('btn_save').textContent = '💾 Güncelle';
  el('btn_cancel').style.display = '';
  el('edit_info').textContent = 'Kayıtlı fiyat ' + tl(p.price) + ' • maliyet ' + tl(p.cost);
  el('edit_banner').style.display = '';
  el('edit_banner').innerHTML =
    '✏️ <b>' + esc(p.name) + '</b> düzenleniyor — formda bu ürünün <b>kendi ayarları</b> var; ' +
    'buradaki değişiklikler genel ayarlara kaydedilmez. ' +
    '<button class="btn btn-s btn-xs" onclick="applyCurrentConfig()">Güncel genel ayarları uygula</button>';
  recalc();
  switchTab('calc');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function applyCurrentConfig() {
  writeConfigToForm(globalConfig);
  recalc();
  toast('Güncel maliyet ayarları uygulandı. Kaydetmek için "Güncelle"ye bas.');
}
function cancelEdit() {
  const wasEditing = !!editingId;
  editingId = null; editSnapshot = null;
  el('c_isim').value = ''; el('c_manual').value = '';
  el('btn_save').textContent = '💾 Kaydet';
  el('btn_cancel').style.display = 'none';
  el('edit_info').textContent = '';
  el('edit_banner').style.display = 'none';
  if (wasEditing) { writeConfigToForm(globalConfig); recalc(); }
}
function resetCalc() {
  el('c_adet').value = 1; el('c_agirlik').value = 50;
  el('c_sure').value = 3; el('c_iscilikDk').value = 5;
  el('c_manual').value = '';
  recalc();
}
