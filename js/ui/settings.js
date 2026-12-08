/* ============================================================
   AYARLAR: kâr gösterimi, satış kanalları
   ============================================================ */
function renderSettings() {
  el('btn_preV2').style.display = localStorage.getItem(Store.KEYS.db + '_pre_v2') ? '' : 'none';
  const used = id => db.products.filter(p => p.inputs.kanalId === id).length;
  let h = '<table><thead><tr><th>Kanal</th><th class="num">Komisyon (%)</th><th class="num">Sabit (₺/sipariş)</th>' +
          '<th class="num">Ürün</th><th style="text-align:right">İşlem</th></tr></thead><tbody>';
  db.channels.forEach(c => {
    const id = esc(c.id);
    h += '<tr><td><input class="cell-inp" id="chn_' + id + '" value="' + esc(c.name) + '"></td>' +
      '<td class="num"><input class="cell-inp num" type="number" min="0" max="99" step="0.1" id="chc_' + id + '" value="' + c.commission + '"></td>' +
      '<td class="num"><input class="cell-inp num" type="number" min="0" step="0.5" id="chf_' + id + '" value="' + c.fixedFee + '"></td>' +
      '<td class="num muted">' + used(c.id) + '</td>' +
      '<td style="text-align:right;white-space:nowrap">' +
        '<button class="btn btn-s btn-xs" onclick="saveChannel(\'' + id + '\')">Kaydet</button> ' +
        (c.id === 'direct' ? '' : '<button class="btn btn-d btn-xs" onclick="deleteChannel(\'' + id + '\')">Sil</button>') +
      '</td></tr>';
  });
  el('ch_tablo').innerHTML = h + '</tbody></table>';
}

function readChannelFields(nameId, comId, feeId) {
  const name = el(nameId).value.trim();
  const commission = Math.min(99, Math.max(0, Calc.toNum(el(comId).value, 0)));
  const fixedFee = Math.max(0, Calc.toNum(el(feeId).value, 0));
  return { name, commission, fixedFee };
}
function addChannel() {
  const c = readChannelFields('ch_name', 'ch_com', 'ch_fee');
  if (!c.name) { toast('Kanal adı girin.', 'err'); return; }
  if (db.channels.some(x => x.name.toLocaleLowerCase('tr') === c.name.toLocaleLowerCase('tr'))) { toast('Bu isimde kanal var.', 'err'); return; }
  db.channels.push(Object.assign({ id: uid() }, c));
  persist();
  el('ch_name').value = ''; el('ch_com').value = 0; el('ch_fee').value = 0;
  renderAll();
  toast('Kanal eklendi: ' + c.name);
}
function saveChannel(id) {
  const ch = channelById(id);
  if (!ch) return;
  const c = readChannelFields('chn_' + id, 'chc_' + id, 'chf_' + id);
  if (!c.name) { toast('Kanal adı boş olamaz.', 'err'); return; }
  const rateChanged = c.commission !== ch.commission || c.fixedFee !== ch.fixedFee;
  Object.assign(ch, c);
  persist(); renderAll(); recalc();
  toast('Kanal kaydedildi.' + (rateChanged ? ' Ürün fiyatlarını güncellemek için Ürünler → "Güncel ayarlarla yeniden fiyatla".' : ''));
}
async function deleteChannel(id) {
  const ch = channelById(id);
  if (!ch || id === 'direct') return;
  const n = db.products.filter(p => p.inputs.kanalId === id).length;
  const ok = await confirmDialog('Kanalı Sil',
    `"<b>${esc(ch.name)}</b>" kanalı silinsin mi?` +
    (n ? `<br><br>Bu kanalı kullanan <b>${n}</b> ürün, kayıtlı komisyon oranını korur.` : '') +
    '<br>Geçmiş satışlar etkilenmez.', 'Sil', 'danger');
  if (!ok) return;
  db.channels = db.channels.filter(c => c.id !== id);
  persist(); renderAll(); recalc();
  toast('Kanal silindi.');
}
