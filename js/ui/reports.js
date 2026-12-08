/* ============================================================
   ÖZET KARTLARI VE RAPORLAR
   Ciro her yerde KDV HARİÇ; kâr, Ayarlar'daki seçime göre (net/brüt)
   tek tip gösterilir. Vadeli satışlar tahsil edilince rapora girer.
   ============================================================ */
function renderStats() {
  el('st_urun').textContent = db.products.length;
  let adet = 0, ciro = 0, kar = 0;
  db.sales.forEach(s => {
    const sp = Calc.saleProfit(s);
    adet += sp.qty;
    ciro += sp.revenue;
    if (saleRealized(s)) kar += shownProfit(sp);
  });
  el('st_adet').textContent = adet.toLocaleString('tr-TR');
  el('st_ciro').textContent = tl(ciro);
  el('st_karLbl').textContent = 'Tahsil Edilen ' + profitWord() + ' Kâr';
  el('st_kar').textContent = tl(kar);
}

function groupSales(keyFn) {
  const g = {};
  db.sales.forEach(s => {
    if (!saleRealized(s)) return;
    const sp = Calc.saleProfit(s);
    const k = keyFn(s) || 'Belirtilmemiş';
    if (!g[k]) g[k] = { qty: 0, ciro: 0, kom: 0, kar: 0, rez: 0 };
    g[k].qty += sp.qty; g[k].ciro += sp.revenue; g[k].kom += sp.commission;
    g[k].kar += shownProfit(sp); g[k].rez += sp.reserve;
  });
  return g;
}
function reportTable(group, label, sortFn) {
  const entries = Object.entries(group);
  if (!entries.length) return '<div class="empty">Tahsil edilmiş satış yok.</div>';
  entries.sort(sortFn || ((a, b) => b[1].ciro - a[1].ciro));
  const anyRez = entries.some(([, v]) => v.rez > 0);
  const anyKom = entries.some(([, v]) => v.kom > 0);
  const headers = [{ label }, { label: 'Adet', num: true }, { label: 'Ciro', num: true }]
    .concat(anyKom ? [{ label: 'Komisyon', num: true }] : [])
    .concat([{ label: profitWord() + ' Kâr', num: true }])
    .concat(anyRez ? [{ label: 'Tampon', num: true }] : []);
  const tot = { qty: 0, ciro: 0, kom: 0, kar: 0, rez: 0 };
  const rows = entries.map(([k, v]) => {
    Object.keys(tot).forEach(f => { tot[f] += v[f]; });
    return ['<b>' + esc(k) + '</b>', v.qty, tl(v.ciro)]
      .concat(anyKom ? [tl(v.kom)] : [])
      .concat(['<span style="color:' + (v.kar < 0 ? 'var(--danger)' : 'var(--success)') + '">' + tl(v.kar) + '</span>'])
      .concat(anyRez ? [tl(v.rez)] : []);
  });
  const footer = ['Toplam', tot.qty, tl(tot.ciro)].concat(anyKom ? [tl(tot.kom)] : []).concat([tl(tot.kar)]).concat(anyRez ? [tl(tot.rez)] : []);
  return tableHTML(headers, rows, { footer: entries.length > 1 ? footer : null });
}

function renderReports() {
  let bekleyen = 0, bekleyenSay = 0;
  db.sales.forEach(s => { if (!saleRealized(s)) { bekleyen += shownProfit(Calc.saleProfit(s)); bekleyenSay++; } });
  el('rap_info').innerHTML = 'Ciro KDV hariçtir; kâr, maliyet, komisyon, tampon ve gelir vergisi düşüldükten sonra elinde kalandır. ' +
    'Tampon, filament zamlarına karşı biriktirilen tutardır; kâra dahil değildir (gerçek parada kasandadır).' +
    (bekleyenSay ? ' Tahsil edilmemiş ' + bekleyenSay + ' vadeli satışın bekleyen kârı: <b>' + tl(bekleyen) + '</b>.' : '');
  el('rap_urun').innerHTML = reportTable(groupSales(s => s.productName), 'Ürün');
  el('rap_kanal').innerHTML = reportTable(groupSales(s => s.channelName), 'Kanal');
  el('rap_musteri').innerHTML = reportTable(groupSales(s => s.destination), 'Müşteri');
  el('rap_ay').innerHTML = reportTable(groupSales(s => (s.date || '').slice(0, 7)), 'Ay', (a, b) => b[0].localeCompare(a[0]));
}
