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

/* ---- letter avatars, like Revolut merchant icons ---- */
function avColor(name) {
  var h = 0;
  for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  var p = ['#3f4bb5', '#2f8f6b', '#b5583f', '#8f3f7a', '#3f7ab5', '#7a8f3f', '#b53f56', '#5a5f6b'];
  return p[h % p.length];
}
function avatar(t) {
  var ch = (t.name || '?').trim().charAt(0).toUpperCase();
  return '<div class="ico av" style="background:' + avColor(t.name || '?') + '">' + ch + '</div>';
}

/* ---- local transfer ledger: per user, persisted, merged into statement ---- */
var LEDGER = [];
function ledgerKey(id) { return 'revo_ledger_v1_' + id; }
function loadLedger(id) {
  try {
    var l = JSON.parse(localStorage.getItem(ledgerKey(id)));
    if (Array.isArray(l)) return l;
  } catch (e) {}
  try { // one-time migration from the old shared ledger
    var old = JSON.parse(localStorage.getItem('revo_ledger_v1'));
    if (Array.isArray(old) && old.length) {
      try { localStorage.setItem(ledgerKey(id), JSON.stringify(old)); } catch (e) {}
      try { localStorage.removeItem('revo_ledger_v1'); } catch (e) {}
      return old;
    }
  } catch (e) {}
  return [];
}
function saveLedger() {
  if (!CUR) return;
  try { localStorage.setItem(ledgerKey(CUR.id), JSON.stringify(LEDGER)); } catch (e) {}
}
function todayIso() {
  return (DATA && DATA.period && DATA.period.to) || new Date().toISOString().slice(0, 10);
}
function ledgerEur() {
  var eur = 0;
  LEDGER.forEach(function (t) { eur += (t.eur || 0); });
  return 4120.00 + eur;
}
function derivedBalance() {
  var b = DATA ? DATA.totalBalance : 0;
  LEDGER.forEach(function (t) { b += t.amount; });
  return Math.round(b * 100) / 100;
}
function ledgerRows() {
  var b = DATA ? DATA.totalBalance : 0;
  return LEDGER.map(function (t) {
    b = Math.round((b + t.amount) * 100) / 100;
    return { date: t.date, dateLabel: fmtDate(t.date), name: t.name, desc: t.desc,
             category: t.category, amount: t.amount, balance: b };
  });
}
function mergedTransactions() { return ledgerRows().concat(DATA.transactions); }

function dayHeader(iso) {
  var to = DATA.period.to;
  if (iso === to) return 'Today';
  var y = new Date(new Date(to + 'T00:00:00').getTime() - 86400000).toISOString().slice(0, 10);
  if (iso === y) return 'Yesterday';
  return fmtDate(iso);
}

/* Offline fallback — only used if the cloud endpoint is unreachable. */
function localFallback() {
  var today = new Date(), tx = [], bal = 24150.80;
  var names = ['7-Eleven Pattaya Klang', 'Central Festival Pattaya', 'Big C Supercenter',
    "Lotus's Pattaya Klang", 'Terminal 21 Asok', 'King Power Duty Free', 'Tops Food Hall',
    'Makro Pattaya', 'ICONSIAM', 'Boots Thailand', 'Netflix', 'YouTube Premium',
    'Google Play', 'Spotify Premium', 'ChatGPT Plus', 'Wise Transfer',
    'PromptPay Transfer', 'SCB EASY Online Transfer', 'Grab Transport',
    'De Tummour', 'JD CentralTH 24', 'Cin7 Ltd', 'Amazon Prime Video'];
  var descs = ['Card: 416598******2390', 'Thai QR Payment · PromptPay',
    'Apple Pay · Contactless', 'Subscription · billed monthly',
    'Online transfer · Wise', 'SWIFT · Reference: 01',
    'Revolut Rate $1.00 = 35.20 THB', 'Mobile banking · K Plus'];
  for (var i = 0; i < 84; i++) {
    var d = new Date(today.getTime() - i * 86400000);
    var incoming = i % 9 === 0;
    var amount = Math.round((12 + (i * 37) % 128) * 100) / 100 * (incoming ? 1 : -1);
    bal += amount;
    tx.push({ date: d.toISOString().slice(0, 10), dateLabel: fmtDate(d.toISOString().slice(0, 10)),
      name: names[i % names.length], desc: descs[i % descs.length],
      category: incoming ? 'Top-up' : 'Shopping', amount: amount,
      balance: Math.round(bal * 100) / 100 });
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
    avatar(t) +
    '<div class="nm"><b>' + t.name + '</b><span>' + t.desc + ' · ' + t.category + '</span></div>' +
    '<div class="amt ' + (t.amount >= 0 ? 'pos' : 'neg') + '">' + money(t.amount) +
    '<small>bal ' + t.balance.toFixed(2) + '</small></div></div>';
}

/* ---- HOME ---- */
function renderHome() {
  el('balance').textContent = fmtMoney(derivedBalance());
  el('period').textContent = DATA.period.label;
  el('generated').textContent = DATA.generatedOnLabel;
  el('badge').textContent = DATA._offline ? 'offline' : 'cloud';
  el('pockUsd').textContent = fmtMoney(derivedBalance());
  el('pockEur').textContent = '€' + ledgerEur().toFixed(2);
  el('recentList').innerHTML = mergedTransactions().slice(0, 5).map(txRow).join('');
}

/* ---- STATEMENT ---- */
function renderStatement() {
  el('genLabel').textContent = DATA.generatedOnLabel;
  el('stPeriod').textContent = DATA.period.label;
  el('yearLabel').textContent = DATA.year;
  el('badge2').textContent = DATA._offline ? 'offline' : 'cloud';
  el('printMeta').textContent =
    DATA.generatedOnLabel + '  •  ' + DATA.period.label + '  •  © ' + DATA.year + ' Revolut Bank UAB';

  var list = mergedTransactions().filter(inFilter);
  if (!list.length) {
    el('list').innerHTML = '<div class="err">No transactions in this period.</div>';
  } else {
    var html = '', last = '';
    list.forEach(function (t) {
      if (t.dateLabel !== last) {
        html += '<div class="sec" style="margin:10px 0 4px">' + dayHeader(t.date) + '</div>';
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
  mergedTransactions().forEach(function (t) {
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

/* ---- PDF statement document (replicates the APK StatementScreen PDF) ---- */
function pdfTotals() {
  var tx = mergedTransactions();
  var fin = 0, fout = 0;
  tx.forEach(function (t) { if (t.amount >= 0) fin += t.amount; else fout += -t.amount; });
  fin = Math.round(fin * 100) / 100;
  fout = Math.round(fout * 100) / 100;
  var closing = derivedBalance();
  var opening = Math.round((closing - (fin - fout)) * 100) / 100;
  return { fin: fin, fout: fout, opening: opening, closing: closing };
}
function buildPdf() {
  var t = pdfTotals();
  var holder = (CUR && CUR.name ? CUR.name : 'Account Holder').toUpperCase();
  var foot = '<div class="foot">The balance on your statement might differ from the balance shown in your app ' +
    'because it may not reflect recent transactions.<br>© ' + DATA.year +
    ' Revolut Bank UAB · ' + esc(DATA.period.label) + '</div>';
  var pages = [];

  /* Page 1: exactly the APK StatementScreen PDF (identity + balance summary). */
  pages.push('<div class="pdfpage">' +
    '<h1>Revolut</h1>' +
    '<h2>' + esc(holder) + '</h2>' +
    '<div class="paddr">Apt 23, Floor 4, 112 Mircea cel Batran Street\n900663\nConstanta\nRomania</div>' +
    '<h2 style="margin-top:24px">USD Statement</h2>' +
    '<div class="meta">' + esc(DATA.generatedOnLabel) + '</div>' +
    '<div class="meta">Revolut Bank UAB</div>' +
    '<div class="meta">IBAN&nbsp; LT24 3250 0134 3427 4306</div>' +
    '<div class="meta">BIC&nbsp; REVOLT21</div>' +
    '<div style="height:10px"></div>' +
    '<h2>Balance summary</h2>' +
    '<table><tr><th>Product</th><th class="num">Opening balance</th><th class="num">Money out</th>' +
    '<th class="num">Money in</th><th class="num">Closing balance</th></tr>' +
    '<tr><td>Account (Current Account)</td><td class="num">' + fmtMoney(t.opening) +
    '</td><td class="num">' + fmtMoney(t.fout) + '</td><td class="num">' + fmtMoney(t.fin) +
    '</td><td class="num">' + fmtMoney(t.closing) + '</td></tr></table>' +
    foot + '</div>');

  /* Pages 2..N: full transaction ledger (a real multi-page bank statement). */
  var tx = mergedTransactions();
  var ROWS = 28, chunks = [];
  for (var i = 0; i < tx.length; i += ROWS) chunks.push(tx.slice(i, i + ROWS));
  if (!chunks.length) chunks.push([]);
  chunks.forEach(function (rows, idx) {
    var body = '';
    rows.forEach(function (r) {
      body += '<tr><td>' + esc(r.dateLabel || fmtDate(r.date)) + '</td>' +
        '<td><b>' + esc(r.name) + '</b><br><span class="txdesc">' + esc(r.desc || '') + '</span></td>' +
        '<td class="num ' + (r.amount >= 0 ? 'pos' : 'neg') + '">' + money(r.amount) + '</td>' +
        '<td class="num">' + fmtMoney(r.balance) + '</td></tr>';
    });
    pages.push('<div class="pdfpage">' +
      '<div class="pdfhead"><h1>Revolut</h1>' +
      '<div class="meta">USD Statement · ' + esc(DATA.generatedOnLabel) + ' · ' + esc(holder) + '</div></div>' +
      '<h2>Statement Transactions <span class="pg">Page ' + (idx + 2) + ' of ' +
        (chunks.length + 1) + '</span></h2>' +
      '<table class="tx"><thead><tr><th>Date</th><th>Description</th>' +
      '<th class="num">Amount</th><th class="num">Balance</th></tr></thead><tbody>' +
      body + '</tbody></table>' +
      (idx === chunks.length - 1 ? foot : '<div class="txfoot">Continued on next page…</div>') +
      '</div>');
  });
  el('pdfDoc').innerHTML = pages.join('');
}

function openPdf() {
  buildPdf();
  el('pdfwrap').hidden = false;
  window.scrollTo(0, 0);
}
el('pdfBtn').addEventListener('click', openPdf);
el('pdfRow').addEventListener('click', openPdf);
el('pdfBack').addEventListener('click', function () { el('pdfwrap').hidden = true; });
el('pdfSave').addEventListener('click', function () {
  // iOS Safari: print sheet -> pinch out on the preview -> "Save as PDF"
  window.print();
});

/* ---- transfer sheets: fake transfers with realistic processing ---- */
var ovl = el('ovl'), sheet = el('sheet');
function openSheet(html) { sheet.innerHTML = '<div class="handle"></div>' + html; ovl.hidden = false; }
function closeSheet() { ovl.hidden = true; sheet.innerHTML = ''; }
ovl.addEventListener('click', function (e) { if (e.target === ovl) closeSheet(); });

function parseAmt(v) {
  var a = parseFloat(String(v).replace(',', '.'));
  return (a > 0 && isFinite(a)) ? Math.round(a * 100) / 100 : 0;
}

function runSteps(steps, done) {
  var i = 0;
  function next() {
    if (i >= steps.length) { done(); return; }
    el('stepTx').textContent = steps[i][0];
    var delay = steps[i][1];
    i++;
    setTimeout(next, delay);
  }
  next();
}
function processingHtml(note) {
  return '<div class="spin"></div><div class="step" id="stepTx">…</div>' +
    '<div class="sub2">' + note + ' · do not close the app</div>';
}
function successHtml(title, line) {
  return '<div class="okwrap"><div class="ok">✓</div><div class="step">' + title + '</div>' +
    '<div class="sub2">' + line + '</div></div>' +
    '<button class="pill" id="okBtn">Done</button>';
}
function showSuccess(title, line) {
  openSheet(successHtml(title, line));
  el('okBtn').addEventListener('click', closeSheet);
}
function amountForm(title, extraRows, btnLabel) {
  openSheet('<div class="stitle">' + title + '</div>' +
    '<input id="fAmt" class="amtIn" inputmode="decimal" value="100.00">' + extraRows +
    '<div class="danger" id="fErr" hidden></div>' +
    '<button class="pill" id="fGo">' + btnLabel + '</button>');
}
function formError(msg) {
  var e = el('fErr');
  e.textContent = msg;
  e.hidden = false;
}

/* Add money: card -> USD Account */
function addForm() {
  amountForm('Add money',
    '<div class="frow"><span>From</span><b>Card 416598******2390</b></div>' +
    '<div class="frow"><span>To</span><b>USD Account</b></div>' +
    '<div class="frow"><span>Speed</span><b>Instant</b></div>',
    'Add money');
  el('fGo').addEventListener('click', function () {
    var a = parseAmt(el('fAmt').value);
    if (!a) { formError('Enter a valid amount above 0.'); return; }
    openSheet(processingHtml('Adding money'));
    runSteps([
      ['Contacting your bank', 900],
      ['Authorizing payment', 1300],
      ['Crediting USD Account', 1000]
    ], function () {
      LEDGER.push({ date: todayIso(), name: 'Top-up',
        desc: 'Card: 416598******2390 · Instant', category: 'Top-up', amount: a });
      saveLedger(); render();
      showSuccess('Money added', fmtMoney(a) + ' added to USD Account');
    });
  });
}

/* ---- contacts book for transfers (like Revolut) ---- */
var CONTACTS = [
  { name: 'Anna Kovalenko', tag: '@anna_ko',    phone: '+370 614 22 418' },
  { name: 'Dmitry Sokolov', tag: '@dsokolov',   phone: '+371 2550 8143' },
  { name: 'Elena Petrova',  tag: '@elena_p',    phone: '+380 67 512 0034' },
  { name: 'Ivan Smirnov',   tag: '@ivan_sm',    phone: '+44 7700 900123' },
  { name: 'Maria Lopez',    tag: '@maria_lz',   phone: '+34 612 345 678' },
  { name: 'Olga Novak',     tag: '@olga_novak', phone: '+420 601 234 567' },
  { name: 'Pavel Orlov',    tag: '@pavel_or',   phone: '+7 916 123 45 67' },
  { name: 'Sofia Ricci',    tag: '@sofia_ricci',phone: '+39 320 555 0199' },
  { name: 'Tomas Vagner',   tag: '@tomas_v',    phone: '+420 733 112 233' },
  { name: 'Viktor Chen',    tag: '@viktor_c',   phone: '+65 8123 4567' }
];
function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function contactRow(c) {
  return '<div class="row cpick" data-tag="' + esc(c.tag) + '">' + avatar(c) +
    '<div class="nm" style="text-align:left"><b>' + esc(c.name) + '</b><span>' +
    esc(c.tag) + ' · ' + esc(c.phone) + '</span></div>' +
    '<div class="chev">›</div></div>';
}

/* Send: pick recipient from the contacts book, then amount, then processing */
function sendForm() {
  openSheet('<div class="stitle">Send money</div>' +
    '<input id="cSearch" class="toIn" placeholder="Search by name or @Revtag">' +
    '<div class="clist" id="cList">' + CONTACTS.map(contactRow).join('') + '</div>');
  el('cSearch').addEventListener('input', function () {
    var q = this.value.trim().toLowerCase();
    var list = CONTACTS.filter(function (c) {
      return !q || c.name.toLowerCase().indexOf(q) !== -1 || c.tag.toLowerCase().indexOf(q) !== -1;
    });
    el('cList').innerHTML = list.length ? list.map(contactRow).join('') :
      '<div class="err">No contacts found.</div>';
  });
  el('cList').addEventListener('click', function (e) {
    var r = e.target.closest('.cpick');
    if (!r) return;
    var tag = r.dataset.tag;
    var c = CONTACTS.filter(function (x) { return x.tag === tag; })[0];
    if (c) openSendAmount(c);
  });
}
function openSendAmount(c) {
  openSheet(
    '<div class="stitle">Send money</div>' +
    '<div class="toChip">' + avatar(c) +
    '<div class="nm" style="text-align:left"><b>' + esc(c.name) + '</b><span>' +
    esc(c.tag) + ' · ' + esc(c.phone) + '</span></div></div>' +
    '<input id="fAmt" class="amtBig" inputmode="decimal" value="100.00">' +
    '<div class="frow"><span>From</span><b>USD Account</b></div>' +
    '<div class="frow"><span>Speed</span><b>Instant · no fee</b></div>' +
    '<div class="danger" id="fErr" hidden></div>' +
    '<button class="pill" id="fGo">Send $100.00</button>');
  el('fAmt').addEventListener('input', function () {
    var a = parseAmt(this.value);
    el('fGo').textContent = 'Send ' + fmtMoney(a || 0);
  });
  el('fGo').addEventListener('click', function () {
    var a = parseAmt(el('fAmt').value);
    if (!a) { formError('Enter a valid amount above 0.'); return; }
    if (a > derivedBalance()) { formError('Insufficient funds in USD Account.'); return; }
    openSheet(processingHtml('Sending to ' + c.name));
    runSteps([
      ['Checking ' + c.tag, 800],
      ['Preparing transfer', 1000],
      ['Sending money', 1200]
    ], function () {
      LEDGER.push({ date: todayIso(), name: c.name,
        desc: 'Transfer · Sent with Revolut · ' + c.tag, category: 'Transfers', amount: -a });
      saveLedger(); render();
      showSuccess('Money sent', fmtMoney(a) + ' sent to ' + c.name + ' (' + c.tag + ')');
    });
  });
}

/* Exchange: USD Account -> EUR Vault at $1.00 = EUR 0.92 */
function exForm() {
  var R = 0.92;
  amountForm('Exchange',
    '<div class="frow"><span>From</span><b>USD Account</b></div>' +
    '<div class="frow"><span>To</span><b>EUR Vault</b></div>' +
    '<div class="frow"><span>Rate</span><b>$1.00 = €' + R.toFixed(2) + '</b></div>' +
    '<div class="frow"><span>Fee</span><b>None</b></div>',
    'Exchange');
  el('fGo').addEventListener('click', function () {
    var a = parseAmt(el('fAmt').value);
    if (!a) { formError('Enter a valid amount above 0.'); return; }
    if (a > derivedBalance()) { formError('Insufficient funds in USD Account.'); return; }
    openSheet(processingHtml('Exchanging USD → EUR'));
    runSteps([
      ['Getting the best quote', 800],
      ['Locking the rate', 900],
      ['Exchanging USD → EUR', 1100]
    ], function () {
      var eur = Math.round(a * R * 100) / 100;
      LEDGER.push({ date: todayIso(), name: 'Exchange',
        desc: 'USD → EUR · $1.00 = €' + R.toFixed(2), category: 'Transfers', amount: -a, eur: eur });
      saveLedger(); render();
      showSuccess('Exchange complete', fmtMoney(a) + ' → €' + eur.toFixed(2) + ' in EUR Vault');
    });
  });
}

el('qaAdd').addEventListener('click', addForm);
el('qaSend').addEventListener('click', sendForm);
el('qaExch').addEventListener('click', exForm);

/* ---- users & passcode: each user enters their own name on first entry ---- */
var USERS_KEY = 'revo_users_v1', SES_KEY = 'revo_session_v1';
var USERS = (function () {
  try { var u = JSON.parse(localStorage.getItem(USERS_KEY)); return Array.isArray(u) ? u : []; }
  catch (e) { return []; }
})();
function saveUsers() {
  try { localStorage.setItem(USERS_KEY, JSON.stringify(USERS)); } catch (e) {}
}
var CUR = null;
var pinBuf = '', pinMode = 'verify', pinFirst = '', pendingName = '';

function initialsOf(name) {
  var p = (name || '?').trim().split(/\s+/);
  return ((p[0] ? p[0][0] : '?') + (p[1] ? p[1][0] : '')).toUpperCase();
}
function sha256Hex(s) {
  if (window.crypto && crypto.subtle && location.protocol === 'https:') {
    return crypto.subtle.digest('SHA-256',
      new TextEncoder().encode(s)).then(function (b) {
      return Array.prototype.map.call(new Uint8Array(b), function (x) {
        return ('0' + x.toString(16)).slice(-2);
      }).join('');
    });
  }
  var h = 5381; // plain-HTTP fallback (LAN demo only)
  for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return Promise.resolve('f' + h.toString(16));
}
function pinHash(s) { return sha256Hex(s + ':revo-statement'); }
function sessGet() { try { return sessionStorage.getItem(SES_KEY); } catch (e) { return null; } }
function sessSet(id) { try { sessionStorage.setItem(SES_KEY, id); } catch (e) {} }

function renderDots() {
  var dots = el('dots').children;
  for (var i = 0; i < 4; i++) dots[i].classList.toggle('on', i < pinBuf.length);
}
function setSub(t) { el('loginSub').textContent = t; }

function updateHeader() {
  el('homeAva').textContent = initialsOf(CUR.name);
  el('homeName').textContent = CUR.name;
}
function showVerify(u) {
  CUR = u;
  el('login').hidden = false;
  el('loginAva').textContent = initialsOf(u.name);
  el('loginName').textContent = u.name;
  el('nameForm').hidden = true;
  el('userList').hidden = true;
  el('dots').hidden = false;
  el('pad').hidden = false;
  pinMode = 'verify'; pinBuf = '';
  el('pinErr').hidden = true;
  setSub('Enter passcode');
  renderDots();
  el('loginLinks').hidden = false;
  el('switchBtn').hidden = USERS.length < 2;
  el('linkSep').hidden = USERS.length < 2;
}
var PRESET_CODE = (function () {
  var m = (location.hash || '').match(/k=([A-Za-z0-9-]+)/) ||
          (location.search || '').match(/k=([A-Za-z0-9-]+)/);
  return m ? m[1].toUpperCase() : null;
})();
function showSignup() {
  CUR = null;
  pinMode = 'signup';
  el('login').hidden = false;
  el('loginAva').textContent = '＋';
  el('loginName').textContent = 'New user';
  setSub('Create your profile');
  el('dots').hidden = true;
  el('pad').hidden = true;
  el('userList').hidden = true;
  el('loginLinks').hidden = true;
  el('pinErr').hidden = true;
  el('nameErr').hidden = true;
  el('nameForm').hidden = false;
  el('fName').value = '';
  if (PRESET_CODE) { el('fCode').value = PRESET_CODE; el('fCode').readOnly = true; }
  else { el('fCode').value = ''; el('fCode').readOnly = false; }
}
function showUserList() {
  pinMode = 'pick';
  el('login').hidden = false;
  el('loginAva').textContent = '👤';
  el('loginName').textContent = 'Choose profile';
  setSub('Saved users on this device');
  el('dots').hidden = true;
  el('pad').hidden = true;
  el('nameForm').hidden = true;
  el('loginLinks').hidden = true;
  var html = '';
  USERS.forEach(function (u) {
    html += '<div class="row upick" data-id="' + u.id + '">' +
      '<div class="ico av" style="background:' + avColor(u.name) + '">' +
      initialsOf(u.name).charAt(0) + '</div>' +
      '<div class="nm"><b>' + u.name + '</b><span>Tap to sign in</span></div>' +
      '<div class="chev">›</div></div>';
  });
  html += '<button class="pill" id="addUser2">Add user</button>';
  el('userList').innerHTML = html;
  el('userList').hidden = false;
}
/* ---- activation server (Railway): one code = one device ---- */
var DEVICE = (function () {
  try {
    var d = localStorage.getItem('revo_device_v1');
    if (d) return d;
  } catch (e) {}
  var id = (window.crypto && crypto.randomUUID)
    ? crypto.randomUUID()
    : 'dev-' + Date.now() + '-' + Math.random().toString(16).slice(2, 10);
  try { localStorage.setItem('revo_device_v1', id); } catch (e) {}
  return id;
})();
var API_BASE = null;
var API_READY = fetch('api.json?ts=' + Date.now(), { cache: 'no-store' })
  .then(function (r) { return r.ok ? r.json() : {}; })
  .then(function (d) { API_BASE = (d.base || '').replace(/\/+$/, ''); })
  .catch(function () { API_BASE = ''; });

function apiActivate(h, name) {
  return fetch(API_BASE + '/api/activate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ h: h, device: DEVICE, name: name })
  }).then(function (r) {
    return r.json().then(function (j) { return { status: r.status, body: j }; });
  });
}
function apiCheck(h) {
  return fetch(API_BASE + '/api/check?h=' + h, { cache: 'no-store' })
    .then(function (r) { return r.json(); });
}

function startLogin() {
  if (!USERS.length) { showSignup(); return; }
  var id = sessGet(), u = null;
  USERS.forEach(function (x) { if (x.id === id) u = x; });
  showVerify(u || USERS[0]);
}
function lockApp() { if (CUR) showVerify(CUR); else startLogin(); }

function checkPin() {
  if (pinMode === 'createPin') {
    pinFirst = pinBuf;
    pinMode = 'confirmPin';
    pinBuf = '';
    el('pinErr').hidden = true;
    setSub('Confirm passcode');
    renderDots();
  } else if (pinMode === 'confirmPin') {
    if (pinBuf === pinFirst) {
      pinHash(pinBuf).then(function (h) {
        CUR.hash = h;
        USERS.push(CUR); saveUsers();
        unlock();
      });
    } else {
      pinMode = 'createPin'; pinBuf = ''; pinFirst = '';
      setSub('Passcodes differ — create again');
      renderDots();
    }
  } else if (pinMode === 'verify') {
    var st = CUR;
    pinHash(pinBuf).then(function (h) {
      if (h === st.hash) { unlock(); }
      else { pinBuf = ''; el('pinErr').hidden = false; renderDots(); }
    });
  }
}
function accessRevoked() {
  pinMode = 'revoked';
  el('login').hidden = false;
  el('dots').hidden = true;
  el('pad').hidden = true;
  el('nameForm').hidden = true;
  el('userList').hidden = true;
  el('loginLinks').hidden = false;
  el('switchBtn').hidden = USERS.length < 2;
  el('linkSep').hidden = USERS.length < 2;
  setSub('Access revoked — ask the owner for a new code');
}
function unlock() {
  if (!CUR.code) { showCodeEntry(); return; } // profile from the pre-code era: bind a code once
  fetch('codes.json?ts=' + Date.now(), { cache: 'no-store' })
    .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('http')); })
    .then(function (cj) {
      var today = new Date().toISOString().slice(0, 10);
      var ok = false;
      ((cj && cj.codes) || []).forEach(function (c) {
        if (c.h === CUR.code.h && (!c.exp || c.exp >= today)) ok = true;
      });
      if (!ok) { accessRevoked(); return; }
      serverCheck();
    })
    .catch(function () { serverCheck(); }); // codes.json unreachable: still check the server
}
function serverCheck() {
  if (!API_BASE || !CUR.code) { finishUnlock(); return; } // not configured / legacy profile
  apiCheck(CUR.code.h).then(function (j) {
    if (j && j.active === false && j.reason !== 'unreachable') { accessRevoked(); return; }
    finishUnlock();
  }).catch(function () { finishUnlock(); }); // offline grace
}

/* ---- one-time migration: a profile created before the code system ---- */
var MIGRATING = false;
function showCodeEntry() {
  MIGRATING = true;
  el('login').hidden = false;
  el('loginAva').textContent = initialsOf(CUR.name);
  el('loginName').textContent = CUR.name;
  setSub('Enter your access code to load the statement');
  el('dots').hidden = true;
  el('pad').hidden = true;
  el('userList').hidden = true;
  el('loginLinks').hidden = false;
  el('switchBtn').hidden = USERS.length < 2;
  el('linkSep').hidden = USERS.length < 2;
  el('pinErr').hidden = true;
  el('nameErr').hidden = true;
  el('nameForm').hidden = false;
  el('fName').value = CUR.name;
  el('fName').readOnly = true;
  el('fCode').value = PRESET_CODE || '';
  el('fCode').readOnly = !!PRESET_CODE;
}
function migrateCode() {
  var code = (el('fCode').value || '').trim().toUpperCase().replace(/\s+/g, '');
  function fail(m) { el('nameErr').textContent = m; el('nameErr').hidden = false; }
  if (!code) { fail('Enter the access code issued by the account owner.'); return; }
  el('nameErr').hidden = true;
  el('fNameGo').disabled = true;
  fetch('codes.json?ts=' + Date.now(), { cache: 'no-store' })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(function (cj) {
      return sha256Hex(code + ':revo-access').then(function (h) {
        var today = new Date().toISOString().slice(0, 10);
        var hit = null;
        ((cj && cj.codes) || []).forEach(function (c) {
          if (c.h === h && (!c.exp || c.exp >= today)) hit = c;
        });
        if (!hit) {
          el('fNameGo').disabled = false;
          fail('Invalid or expired access code.');
          return;
        }
        API_READY.then(function () {
          if (!API_BASE) { applyMigrated(hit, ''); return; }
          apiActivate(hit.h, CUR.name).then(function (r) {
            if (r.status === 200 && r.body && r.body.ok) { applyMigrated(hit, r.body.token || ''); return; }
            el('fNameGo').disabled = false;
            fail((r.body && r.body.error) ? r.body.error : 'Activation failed.');
          }).catch(function () {
            el('fNameGo').disabled = false;
            fail('Activation server unreachable — try again.');
          });
        });
      });
    })
    .catch(function () {
      el('fNameGo').disabled = false;
      fail('Cannot verify the access code — check connection and try again.');
    });
}
function applyMigrated(hit, token) {
  CUR.code = { h: hit.h, label: hit.label || '' };
  CUR.token = token || '';
  saveUsers();
  MIGRATING = false;
  el('fNameGo').disabled = false;
  finishUnlock();
}
function finishUnlock() {
  sessSet(CUR.id);
  LEDGER = loadLedger(CUR.id);
  updateHeader();
  el('login').hidden = true;
  loadStatement();
}

/* Statement data: served by the access API (Railway) only to activated
   devices. Public data.json is no longer published. */
function usable(d) {
  return d && d.period && typeof d.totalBalance === 'number' &&
    Array.isArray(d.transactions) && d.transactions.length > 0;
}
function loadStatement() {
  var done = false;
  var guard = setTimeout(function () {
    if (done) return;
    done = true;
    console.warn('statement load timed out, using offline fallback');
    DATA = localFallback(); render();
  }, 15000);
  var finish = function (d) {
    if (done) return;
    done = true; clearTimeout(guard);
    DATA = d; render();
  };
  var legacy = function () {
    fetch('data.json?ts=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (d) {
        if (!usable(d)) throw new Error('invalid statement payload');
        finish(d);
      })
      .catch(function () {
        console.warn('cloud data unavailable, using offline fallback');
        finish(localFallback());
      });
  };
  if (!API_BASE) { legacy(); return; }
  API_READY.then(function () {
    if (done) return;
    if (!API_BASE) { legacy(); return; }
    var body = {
      h: (CUR.code && CUR.code.h) || '',
      device: DEVICE,
      token: CUR.token || ''
    };
    fetch(API_BASE + '/api/data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.json().then(function (j) { return { status: r.status, body: j }; });
    }).then(function (res) {
      if (res.status === 200 && usable(res.body)) { finish(res.body); return; }
      console.warn('statement API:', res.status, res.body);
      legacy();
    }).catch(legacy);
  });
}
function submitName() {
  var n = (el('fName').value || '').trim().replace(/\s+/g, ' ');
  var code = (el('fCode').value || '').trim().toUpperCase().replace(/\s+/g, '');
  function fail(m) { el('nameErr').textContent = m; el('nameErr').hidden = false; }
  if (n.length < 3 || n.split(' ').length < 2) {
    fail('Enter your full name — First and Last.');
    return;
  }
  if (!code) {
    fail('Enter the access code issued by the account owner.');
    return;
  }
  el('nameErr').hidden = true;
  el('fNameGo').disabled = true;
  fetch('codes.json?ts=' + Date.now(), { cache: 'no-store' })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(function (cj) {
      return sha256Hex(code + ':revo-access').then(function (h) {
        var today = new Date().toISOString().slice(0, 10);
        var hit = null;
        ((cj && cj.codes) || []).forEach(function (c) {
          if (c.h !== h) return;
          if (c.exp && c.exp < today) return;
          hit = c;
        });
        if (!hit) {
          el('fNameGo').disabled = false;
          fail('Invalid or expired access code.');
          return;
        }
        activateOnServer(n, hit);
      });
    })
    .catch(function () {
      el('fNameGo').disabled = false;
      fail('Cannot verify the access code — check connection and try again.');
    });
}
function activateOnServer(n, hit) {
  API_READY.then(function () {
    if (!API_BASE) { proceedSignup(n, hit, ''); return; } // server not configured yet
    apiActivate(hit.h, n).then(function (r) {
      if (r.status === 200 && r.body && r.body.ok) {
        proceedSignup(n, hit, r.body.token || '');
        return;
      }
      el('fNameGo').disabled = false;
      fail((r.body && r.body.error) ? r.body.error : 'Activation failed.');
    }).catch(function () {
      el('fNameGo').disabled = false;
      fail('Activation server unreachable — try again.');
    });
  });
}
function proceedSignup(n, codeObj, token) {
  pendingName = n;
  CUR = { id: 'u' + Date.now(), name: n, hash: null, token: token || '',
          code: { h: codeObj.h, label: codeObj.label || '' } };
  el('loginAva').textContent = initialsOf(n);
  el('loginName').textContent = n;
  el('nameForm').hidden = true;
  el('nameErr').hidden = true;
  el('dots').hidden = false;
  el('pad').hidden = false;
  pinMode = 'createPin'; pinBuf = '';
  setSub('Create passcode · 4 digits');
  renderDots();
}

el('fNameGo').addEventListener('click', function () {
  if (MIGRATING) { migrateCode(); return; }
  submitName();
});
el('fName').addEventListener('keydown', function (e) {
  if (e.key !== 'Enter') return;
  if (MIGRATING) { migrateCode(); return; }
  submitName();
});
el('pad').addEventListener('click', function (e) {
  var b = e.target.closest('.key');
  if (!b || el('login').hidden || el('pad').hidden || pinMode === 'signup' || pinMode === 'pick') return;
  var k = b.dataset.k;
  if (k === 'back') { pinBuf = pinBuf.slice(0, -1); renderDots(); return; }
  if (pinBuf.length >= 4) return;
  pinBuf += k;
  renderDots();
  if (pinBuf.length === 4) setTimeout(checkPin, 160);
});
el('switchBtn').addEventListener('click', showUserList);
el('addUserBtn').addEventListener('click', showSignup);
el('userList').addEventListener('click', function (e) {
  if (e.target.closest('#addUser2')) { showSignup(); return; }
  var r = e.target.closest('.upick');
  if (!r) return;
  USERS.forEach(function (u) { if (u.id === r.dataset.id) showVerify(u); });
});
el('lockRow').addEventListener('click', function () { show('more'); lockApp(); });

startLogin();

/* Show the running version (taken from the script tag ?v=...) on the More tab. */
var APP_VERSION = 'dev';
try {
  var s = document.querySelector('script[src*="app.js"]');
  var vm = s && s.src ? s.src.match(/v=([^&]+)/) : null;
  if (vm) APP_VERSION = decodeURIComponent(vm[1]);
} catch (e) {}
var verEl = el('appVer');
if (verEl) verEl.textContent = APP_VERSION;
var lvEl = el('loginVer');
if (lvEl) lvEl.textContent = 'Версия ' + APP_VERSION;

// Service workers need HTTPS (or localhost); skip noisy failures on plain LAN HTTP.
// On the /launch/ clean path we run with NO service worker at all, so every
// visit is served straight from the network (used to rescue stuck clients).
var secure = location.protocol === 'https:' || location.hostname === 'localhost' ||
             location.hostname === '127.0.0.1';
var onLaunchPath = location.pathname.indexOf('/launch/') !== -1;
if (secure && !onLaunchPath && 'serviceWorker' in navigator) {
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js').catch(function () {});
    // When a new service worker takes over (we ship skipWaiting+claim),
    // reload once so the page immediately runs the fresh app version.
    var swReloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (swReloading) return;
      swReloading = true;
      location.reload();
    });
  });
}

