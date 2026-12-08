/* ============================================================
   BAŞLATMA
   ============================================================ */
(function init() {
  initTheme();
  db = Store.load();
  settings = Store.loadSettings();

  // Genel ayarlar: HTML varsayılanları + kayıtlı değerler (yeni alanlar eski kayıtta yoksa varsayılan kalır)
  renderCalcChannelSelect('direct');
  const formDefaults = readConfigFromForm();
  const stored = Store.readJSON(Store.KEYS.config, null) || {};
  globalConfig = Object.assign({}, formDefaults, stored);
  writeConfigToForm(globalConfig);
  Store.writeJSON(Store.KEYS.config, globalConfig);

  el('p_calc').addEventListener('input', onCalcInput);
  el('p_calc').addEventListener('change', onCalcInput);
  Object.values(SELLER_FIELDS).forEach(id => el(id).addEventListener('input', saveSeller));
  el('f_vat').addEventListener('input', renderInvoiceTotals);
  document.querySelectorAll('.tab').forEach(t => { t.onclick = () => switchTab(t.dataset.tab); });
  document.addEventListener('click', closeMenus);
  el('modal').addEventListener('click', e => {
    if (e.target !== el('modal')) return;
    if (modalMode === 'dialog') resolveDialog(false); else closeModal();
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !el('modal').classList.contains('on')) return;
    if (modalMode === 'dialog') resolveDialog(false); else closeModal();
  });

  loadSeller();
  el('s_tarih').value = todayStr();
  el('f_date').value = todayStr();
  el('f_no').value = nextInvoiceNo();
  el('rv_due').value = todayStr();
  renderInvoiceItems();
  recalc();
  renderAll();
  updateSalePreview();

  // İsteğe bağlı reklam modülü (git'te yok; yoksa sessizce atlanır)
  const ads = document.createElement('script');
  ads.src = 'js/ads.js';
  ads.async = true;
  ads.onerror = () => ads.remove();
  document.head.appendChild(ads);
})();
