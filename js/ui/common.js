/* ============================================================
   ORTAK ARAYÜZ: durum, diyaloglar, bildirimler, tema, sekmeler
   ============================================================ */
let db = null;          // Store.load() ile main.js'de doldurulur
let settings = null;
let modalMode = null;
let dialogResolve = null;

function el(id) { return document.getElementById(id); }
function num(id) { return Calc.toNum(el(id).value, 0); }
function persist() { Store.save(db); }

/* ---------- Kâr gösterimi ---------- */
/** Gösterilen kâr: komisyon, tampon ve gelir vergisi düşüldükten sonra elde kalan. */
function shownProfit(sp) { return sp.net; }
function profitWord() { return 'Net'; }

/* ---------- Kanallar ---------- */
function channelById(id) { return db.channels.find(c => c.id === id) || null; }
function channelOptionsHTML(selectedId, extra) {
  let h = db.channels.map(c =>
    '<option value="' + esc(c.id) + '"' + (c.id === selectedId ? ' selected' : '') + '>' +
    esc(c.name) + (c.commission || c.fixedFee ? ' (%' + c.commission + (c.fixedFee ? ' + ' + c.fixedFee + ' ₺' : '') + ')' : '') +
    '</option>').join('');
  if (extra && !channelById(extra.id)) {
    h += '<option value="' + esc(extra.id) + '" selected>' + esc(extra.name) + '</option>';
  }
  return h;
}

/* ---------- Bildirim ---------- */
function toast(msg, type = 'ok') {
  const t = document.createElement('div');
  t.className = 'toast ' + type;
  t.textContent = msg;
  el('toasts').appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; }, 2600);
  setTimeout(() => t.remove(), 3000);
}

/* ---------- Modal / diyalog ---------- */
function openModal(html, mode) {
  modalMode = mode || 'info';
  el('modal_box').innerHTML = html;
  el('modal').classList.add('on');
}
function closeModal() { el('modal').classList.remove('on'); modalMode = null; }
function resolveDialog(v) {
  el('modal').classList.remove('on');
  modalMode = null;
  if (dialogResolve) { const r = dialogResolve; dialogResolve = null; r(v); }
}
function confirmDialog(title, messageHtml, confirmText = 'Onayla', kind = 'danger') {
  return new Promise(resolve => {
    dialogResolve = resolve;
    const iconMap = { danger: '⚠️', warn: '❓', info: 'ℹ️' };
    openModal(`
      <h3><span class="icon ${kind}">${iconMap[kind] || '❓'}</span>${esc(title)}</h3>
      <p style="margin:0;color:var(--muted);font-size:13.5px">${messageHtml}</p>
      <div class="modal-actions">
        <button class="btn btn-s" id="dlg_no">Vazgeç</button>
        <button class="btn ${kind === 'danger' ? 'btn-d' : 'btn-p'}" id="dlg_yes">${esc(confirmText)}</button>
      </div>`, 'dialog');
    el('dlg_no').onclick = () => resolveDialog(false);
    el('dlg_yes').onclick = () => resolveDialog(true);
    setTimeout(() => el('dlg_yes').focus(), 40);
  });
}
function promptDialog(title, defVal = '', placeholder = '', helpHtml = '') {
  return new Promise(resolve => {
    dialogResolve = resolve;
    openModal(`
      <h3><span class="icon info">✏️</span>${esc(title)}</h3>
      ${helpHtml ? '<p class="muted" style="margin:0 0 8px">' + helpHtml + '</p>' : ''}
      <div class="fld" style="margin-top:4px">
        <input type="text" id="dlg_inp" value="${esc(defVal)}" placeholder="${esc(placeholder)}">
      </div>
      <div class="modal-actions">
        <button class="btn btn-s" id="dlg_no">Vazgeç</button>
        <button class="btn btn-p" id="dlg_ok">Onayla</button>
      </div>`, 'dialog');
    const inp = el('dlg_inp');
    el('dlg_no').onclick = () => resolveDialog(null);
    el('dlg_ok').onclick = () => resolveDialog(inp.value);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') resolveDialog(inp.value); });
    setTimeout(() => { inp.focus(); inp.select(); }, 40);
  });
}

/* ---------- Tema ---------- */
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  el('themeBtn').textContent = t === 'dark' ? '☀️' : '🌙';
}
function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem(Store.KEYS.theme, next);
  applyTheme(next);
}
function initTheme() {
  const saved = localStorage.getItem(Store.KEYS.theme);
  if (saved === 'dark' || saved === 'light') { applyTheme(saved); return; }
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  applyTheme(prefersDark ? 'dark' : 'light');
}

/* ---------- Açılır menüler ---------- */
function toggleMenu(e, id) {
  e.stopPropagation();
  const target = document.querySelector('.menu-dropdown[data-for="' + id + '"]');
  const isOpen = target && target.classList.contains('on');
  closeMenus();
  if (target && !isOpen) target.classList.add('on');
}
function closeMenus() {
  document.querySelectorAll('.menu-dropdown.on').forEach(d => d.classList.remove('on'));
}

/* ---------- Sekmeler ---------- */
function switchTab(name) {
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.dataset.tab === name));
  document.querySelectorAll('.panel').forEach(p => p.classList.toggle('on', p.id === 'p_' + name));
  renderAll();
}

function renderAll() {
  renderCalcChannelSelect();
  renderProducts();
  renderProductSelect();
  renderSaleChannelSelect();
  renderSales();
  renderReceivables();
  renderReports();
  renderStats();
  renderInvoiceDatalist();
  renderCustomerPresets();
  renderSettings();
}

/** Tablo + toplam satırı üreten küçük yardımcı */
function tableHTML(headers, rows, opts) {
  opts = opts || {};
  let h = '<table><thead><tr>' + headers.map(x =>
    '<th' + (x.num ? ' class="num"' : '') + '>' + x.label + '</th>').join('') + '</tr></thead><tbody>';
  rows.forEach(r => { h += '<tr>' + r.map((c, i) => '<td' + (headers[i].num ? ' class="num"' : '') + '>' + c + '</td>').join('') + '</tr>'; });
  if (opts.footer) {
    h += '<tr class="tfoot">' + opts.footer.map((c, i) => '<td' + (headers[i].num ? ' class="num"' : '') + '><b>' + c + '</b></td>').join('') + '</tr>';
  }
  return h + '</tbody></table>';
}
