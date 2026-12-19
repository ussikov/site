/* Revolut cloud client: Home / Statement / Analytics / More.
   Data comes from cloud-hosted data.json, generated up to TODAY. */
'use strict';

var DATA = null;
var FILTER = '30';
var TAB = 'home';
var MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

function el(id) { return document.getElementById(id); }

function fmtDate(iso) {
  var p = iso.split('-');
  return p[2].replace(/^0/, '') + ' ' + MON[parseInt(p[1], 10) - 1] + ', ' + p[0];
}

function fmtMoney(v) {
  return '$' + Math.abs(v).toLocaleString('en-US',
      { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function money(v) {
  return (v < 0 ? '-' : '+') + fmtMoney(v);
}

function iconFor(cat) {
  return ({ 'Transport': '\u{1F697}', 'Shopping': '\u{1F6D2}',
            'Groceries': '\u{1F6D2}', 'Restaurants': '\u{1F37D}',
            'Subscriptions': '\u{1F4FA}', 'Transfers': '\u{1F4B8}',
            'Top-up': '\u{2795}' })[cat] || '\u{1F4B3}';
}

/* Offline fallback — only used if the cloud endpoint is unreachable. */
function localFallback() {
  var today = new Date(), tx = [], bal = 24150.80;
  var names = ['Grab Transport', 'Central Beach', '7 11 Pattaya Klang',
               'Terminal 21 Shopping', 'King Power Duty Free', 'De Tummour',
               'JD CentralTH 24', 'Netflix', 'Cin7 Ltd'];
  for (var i = 0; i < 84; i++) {
    var d = new Date(today.getTime() - i * 86400000);
    var incoming = i % 7 === 0;
    var amount = Math.round((12 + (i * 37) % 128) * 100) / 100 * (incoming ? 1 : -1);
    bal += amount;
    tx.push({ date: d.toISOString().slice(0, 10), dateLabel: fmtDate(d.toISOString().slice(0, 10)),
      name: names[i % names.length], desc: 'Card: 416598******2390',
      category: 'Shopping', amount: amount, balance: Math.round(bal * 100) / 100 });
  }
  var to = today.toISOString().slice(0, 10);
  var from = new Date(today.getTime() - 195 * 86400000).toISOString().slice(0, 10);
  return { generatedOn: to, generatedOnLabel: 'Generated on the ' + fmtDate(to),
    period: { from: from, to: to, fromLabel: fmtDate(from), toLabel: fmtDate(to),
              label: fmtDate(from) + ' to ' + fmtDate(to) },
    totalBalance: Math.round(bal * 100) / 100, year: today.getFullYear(),
    currentMonth: MON[today.getMonth()] + ' ' + today.getFullYear(),
    transactions: tx, count: tx.length, _offline: true };
}

function inFilter(t) {
  if (FILTER === 'all') return true;
  var to = new Date(DATA.period.to + 'T00:00:00');
  var d = new Date(t.date + 'T00:00:00');
  var days = (to - d) / 86400000;
  if (FILTER === '30') return days >= 0 && days < 30;
  if (FILTER === 'month') return d.getFullYear() === to.getFullYear() && d.getMonth() === to.getMonth();
  if (FILTER === 'year') return d.getFullYear() === to.getFullYear();
  return true;
}

function txRow(t) {
  return '<div class="row">' +
    '<div class="ico">' + iconFor(t.category) + '</div>' +
    '<div class="nm"><b>' + t.name + '</b><span>' + t.desc + ' · ' + t.category + '</span></div>' +
    '<div class="amt ' + (t.amount >= 0 ? 'pos' : 'neg') + '">' + money(t.amount) +
    '<small>bal ' + t.balance.toFixed(2) + '</small></div></div>';
}

/* ---- HOME ---- */
function renderHome() {
  el('balance').textContent = fmtMoney(DATA.totalBalance);
  el('period').textContent = DATA.period.label;
  el('generated').textContent = DATA.generatedOnLabel;
  el('badge').textContent = DATA._offline ? 'offline' : 'cloud';
  el('pockUsd').textContent = fmtMoney(DATA.totalBalance);
  el('recentList').innerHTML = DATA.transactions.slice(0, 5).map(txRow).join('');
}

/* ---- STATEMENT ---- */
function renderStatement() {
  el('genLabel').textContent = DATA.generatedOnLabel;
  el('stPeriod').textContent = DATA.period.label;
  el('yearLabel').textContent = DATA.year;
  el('badge2').textContent = DATA._offline ? 'offline' : 'cloud';
  el('printMeta').textContent =
    DATA.generatedOnLabel + '  •  ' + DATA.period.label + '  •  © ' + DATA.year + ' Revolut Bank UAB';

  var list = DATA.transactions.filter(inFilter);
  if (!list.length) {
    el('list').innerHTML = '<div class="err">No transactions in this period.</div>';
  } else {
    var html = '', last = '';
    list.forEach(function (t) {
      if (t.dateLabel !== last) {
        html += '<div class="sec" style="margin:10px 0 4px">' + t.dateLabel + '</div>';
        last = t.dateLabel;
      }
      html += txRow(t);
    });
    el('list').innerHTML = html;
  }
  el('secTitle').textContent = 'Statement Transactions · ' + list.length;
}
/* ---- ANALYTICS ---- */
function renderAnalytics() {
  el('anLabel').textContent = 'Current Month · ' + DATA.currentMonth;
  var month = DATA.period.to.slice(0, 7);
  var sums = {}, total = 0;
  DATA.transactions.forEach(function (t) {
    if (t.date.slice(0, 7) !== month || t.amount >= 0) return;
    var spent = -t.amount;
    sums[t.category] = (sums[t.category] || 0) + spent;
    total += spent;
  });
  var keys = Object.keys(sums).sort(function (a, b) { return sums[b] - sums[a]; });
  if (!keys.length) {
    el('anList').innerHTML = '<div class="err">No spending this month yet.</div>';
    return;
  }
  var html = '';
  keys.forEach(function (k) {
    var pct = Math.round(sums[k] / total * 100);
    html += '<div class="anrow"><div class="top"><span>' + iconFor(k) + ' ' + k +
      '</span><b>' + fmtMoney(sums[k]) + ' · ' + pct + '%</b></div>' +
      '<div class="anbar"><i style="width:' + pct + '%"></i></div></div>';
  });
  html += '<div class="kv" style="margin-top:12px"><span>Total spent in ' + DATA.currentMonth +
    '</span><b>' + fmtMoney(total) + '</b></div>';
  el('anList').innerHTML = html;
}

function render() {
  renderHome();
  renderStatement();
  renderAnalytics();
  el('morePeriod').textContent = DATA.period.label;
}

/* ---- NAVIGATION ---- */
function show(tab) {
  TAB = tab;
  ['home', 'statement', 'analytics', 'more'].forEach(function (v) {
    el('view-' + v).classList.toggle('on', v === tab);
  });
  Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (t) {
    t.classList.toggle('on', t.dataset.tab === tab);
  });
  window.scrollTo(0, 0);
}

var toastTimer = null;
function toast(msg) {
  var t = el('toast');
  t.textContent = msg;
  t.classList.add('on');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { t.classList.remove('on'); }, 1800);
}

el('tabbar').addEventListener('click', function (e) {
  var b = e.target.closest('.tab');
  if (b) show(b.dataset.tab);
});

Array.prototype.forEach.call(document.querySelectorAll('.qa[data-go]'), function (b) {
  b.addEventListener('click', function () { show(b.dataset.go); });
});

el('seeAll').addEventListener('click', function () { show('statement'); });

el('chips').addEventListener('click', function (e) {
  var b = e.target.closest('.chip');
  if (!b) return;
  FILTER = b.dataset.f;
  Array.prototype.forEach.call(document.querySelectorAll('.chip'), function (c) {
    c.classList.toggle('on', c === b);
  });
  renderStatement();
});

el('pdfBtn').addEventListener('click', function () {
  show('statement');
  setTimeout(function () { window.print(); }, 60);  // iOS Safari: Print -> pinch -> Save as PDF
});

el('qaAdd').addEventListener('click', function () { toast('Add money — demo action'); });
el('qaExch').addEventListener('click', function () { toast('Exchange — demo action'); });

function usable(d) {
  return d && d.period && typeof d.totalBalance === 'number' &&
    Array.isArray(d.transactions) && d.transactions.length > 0;
}

fetch('data.json?ts=' + Date.now(), { cache: 'no-store' })
  .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
  .then(function (d) {
    if (!usable(d)) throw new Error('invalid statement payload');
    DATA = d; render();
  })
  .catch(function (err) {
    console.warn('cloud data unavailable, using offline fallback:', err);
    DATA = localFallback(); render();
  });

// Service workers need HTTPS (or localhost); skip noisy failures on plain LAN HTTP.
var secure = location.protocol === 'https:' || location.hostname === 'localhost' ||
             location.hostname === '127.0.0.1';
if (secure && 'serviceWorker' in navigator) {
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  });
}

document.getElementById('chips').addEventListener('click', function (e) {
  var b = e.target.closest('.chip');
  if (!b) return;
  FILTER = b.dataset.f;
  Array.prototype.forEach.call(document.querySelectorAll('.chip'), function (c) {
    c.classList.toggle('on', c === b);
  });
  render();
});

document.getElementById('pdfBtn').addEventListener('click', function () {
  window.print();  // iOS Safari: Share -> Print -> pinch -> Save as PDF
});

function usable(d) {
  return d && d.period && typeof d.totalBalance === 'number' &&
    Array.isArray(d.transactions) && d.transactions.length > 0;
}

fetch('data.json?ts=' + Date.now(), { cache: 'no-store' })
  .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
  .then(function (d) {
    if (!usable(d)) throw new Error('invalid statement payload');
    DATA = d; render();
  })
  .catch(function (err) {
    console.warn('cloud data unavailable, using offline fallback:', err);
    DATA = localFallback(); render();
  });

// Service workers need HTTPS (or localhost); skip noisy failures on plain LAN HTTP.
var secure = location.protocol === 'https:' || location.hostname === 'localhost' ||
             location.hostname === '127.0.0.1';
if (secure && 'serviceWorker' in navigator) {
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  });
}
