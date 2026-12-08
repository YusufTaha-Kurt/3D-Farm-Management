/* ============================================================
   YARDIMCILAR — tarih, para, kaçış. DOM'a bağımlı değildir.
   ============================================================ */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else Object.assign(root, api);
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
  function isSafeId(id) { return typeof id === 'string' && ID_RE.test(id); }

  /** Yerel saate göre YYYY-MM-DD (toISOString UTC kullandığı için gece yarısı kayıyordu). */
  function localDateStr(d) {
    d = d || new Date();
    const p = n => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function todayStr() { return localDateStr(new Date()); }
  /** 'YYYY-MM-DD' → yerel gece yarısı Date */
  function parseLocalDate(s) {
    if (!s) return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s));
    if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
    const d = new Date(s);
    return isNaN(d) ? null : d;
  }
  function addDays(dateStr, n) {
    const d = parseLocalDate(dateStr) || new Date();
    d.setDate(d.getDate() + n);
    return localDateStr(d);
  }
  function daysDiff(dateStr) {
    const d = parseLocalDate(dateStr);
    if (!d) return 0;
    const t = new Date(); t.setHours(0, 0, 0, 0);
    d.setHours(0, 0, 0, 0);
    return Math.round((d - t) / 86400000);
  }
  function dt(s) {
    if (!s) return '—';
    const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? parseLocalDate(s) : new Date(s);
    if (!d || isNaN(d)) return String(s);
    return d.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  function tl(n) {
    if (!isFinite(n)) n = 0;
    return n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₺';
  }
  function pct(n, digits) {
    if (!isFinite(n)) return '—';
    return '%' + n.toLocaleString('tr-TR', { maximumFractionDigits: digits == null ? 1 : digits });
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

  return { uid, isSafeId, localDateStr, todayStr, parseLocalDate, addDays, daysDiff, dt, tl, pct, esc, xmlEsc };
});
