#!/usr/bin/env node
/* Access API for the Revolut statement PWA. Zero npm dependencies.
   Endpoints:
     GET  /api/health
     POST /api/activate  {h, device, name}  -> binds a code to a device (once)
     GET  /api/check?h=...               -> is the code still active?
     POST /api/admin     {token, action:'add'|'revoke'|'unrevoke'|'list', ...}
   Codes source of truth: codes.json on the Pages site (SITE_ORIGIN), cached 60s.
   State: DATA_DIR/db.json — mount a Railway Volume at /data to survive redeploys.
   Env: PORT, DATA_DIR, SITE_ORIGIN, ADMIN_TOKEN. */
'use strict';
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const STATEMENT_FILE = path.join(DATA_DIR, 'statement.json');
const SITE = (process.env.SITE_ORIGIN || 'https://ussikov.github.io/site/').replace(/\/+$/, '');
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const TTL = 60 * 1000;

let remoteCache = { at: 0, data: null };
let statementCache = { at: 0, data: null };

function todayIso() { return new Date().toISOString().slice(0, 10); }
function loadDb() {
  try {
    const d = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    d.activated = d.activated || {};
    d.revoked = d.revoked || [];
    d.extra = d.extra || [];
    return d;
  } catch (e) { return { activated: {}, revoked: [], extra: [] }; }
}
function saveDb(db) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}
function fetchJson(url, cb) {
  https.get(url, res => {
    let s = '';
    res.on('data', d => s += d);
    res.on('end', () => {
      if (res.statusCode !== 200) {
        console.error('fetchJson http', res.statusCode, url, s.slice(0, 200));
        return cb(new Error('http ' + res.statusCode));
      }
      try { cb(null, JSON.parse(s)); } catch (e) {
        console.error('fetchJson parse failed:', e.message, s.slice(0, 200));
        cb(e);
      }
    });
  }).on('error', e => { console.error('fetchJson error:', url, e.message); cb(e); });
}
function remoteCodes() {
  return new Promise((resolve, reject) => {
    if (remoteCache.data && Date.now() - remoteCache.at < TTL) return resolve(remoteCache.data);
    fetchJson(SITE + '/codes.json?ts=' + Date.now(), (e, d) => {
      if (e) return reject(e);
      remoteCache = { at: Date.now(), data: d };
      resolve(d);
    });
  });
}
function isRevoked(db, h) { return db.revoked.indexOf(h) !== -1; }
function findCode(db, h) {
  return new Promise((resolve, reject) => {
    remoteCodes().then(list => {
      let c = null;
      ((list && list.codes) || []).forEach(x => {
        if (x.h === h) c = { h: h, label: x.label || '', exp: x.exp || '' };
      });
      db.extra.forEach(x => {
        if (x.h === h) c = { h: h, label: x.label || '', exp: x.exp || '' };
      });
      resolve(c);
    }).catch(reject);
  });
}
function send(res, code, obj) {
  res.writeHead(code, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(obj));
}
function readBody(req, cb) {
  let s = '';
  req.on('data', d => { s += d; if (s.length > 1e6) req.destroy(); });
  req.on('end', () => { try { cb(null, s ? JSON.parse(s) : {}); } catch (e) { cb(e); } });
}
async function activate(h, device, name) {
  const db = loadDb();
  if (isRevoked(db, h)) return { status: 410, body: { error: 'Code revoked by owner' } };
  let code;
  try { code = await findCode(db, h); }
  catch (e) { return { status: 502, body: { error: 'codes source unreachable' } }; }
  if (!code) return { status: 404, body: { error: 'Unknown code' } };
  if (code.exp && code.exp < todayIso()) return { status: 410, body: { error: 'Code expired' } };
  let act = db.activated[h];
  if (act && act.device !== device) {
    return { status: 409, body: { error: 'Code already activated on another device', label: code.label } };
  }
  if (!act) act = db.activated[h] = {};
  if (!act.token) act.token = require('crypto').randomBytes(16).toString('hex');
  act.device = device;
  act.at = new Date().toISOString();
  act.name = String(name || '').slice(0, 80);
  act.label = code.label || '';
  saveDb(db);
  return { status: 200, body: { ok: true, label: code.label, reused: !!act.reused, token: act.token } };
}
function saveStatement(data) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(STATEMENT_FILE, JSON.stringify(data));
  statementCache = { at: Date.now(), data: data };
}
function loadStatement() {
  try { return JSON.parse(fs.readFileSync(STATEMENT_FILE, 'utf8')); }
  catch (e) { return null; }
}
async function statementFor(h, device, token) {
  const db = loadDb();
  if (isRevoked(db, h)) return { status: 410, body: { error: 'Code revoked by owner' } };
  const act = db.activated[h];
  if (!act) return { status: 403, body: { error: 'Code is not activated' } };
  if (device && act.device && device !== act.device) {
    return { status: 403, body: { error: 'Code is bound to another device' } };
  }
  if (act.token && String(token || '') !== act.token) {
    return { status: 403, body: { error: 'Bad access token' } };
  }
  let code;
  try { code = await findCode(db, h); }
  catch (e) { return { status: 502, body: { error: 'codes source unreachable' } }; }
  if (!code) return { status: 404, body: { error: 'Unknown code' } };
  if (code.exp && code.exp < todayIso()) return { status: 410, body: { error: 'Code expired' } };
  let data = loadStatement();
  if (!data) {
    // legacy fallback: try the public data.json (kept during transition)
    data = await new Promise(resolve => {
      fetchJson(SITE + '/data.json?ts=' + Date.now(),
        (e, d) => resolve(e ? null : d));
    });
  }
  if (!data) return { status: 503, body: { error: 'Statement data is not loaded yet' } };
  return { status: 200, body: data };
}
async function check(h) {
  const db = loadDb();
  if (isRevoked(db, h)) return { active: false, reason: 'revoked' };
  let code;
  try { code = await findCode(db, h); }
  catch (e) { return { active: false, reason: 'unreachable', detail: String((e && e.message) || e) }; }
  if (!code) return { active: false, reason: 'unknown' };
  if (code.exp && code.exp < todayIso()) return { active: false, reason: 'expired' };
  return { active: true, label: code.label };
}
const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    return res.end();
  }
  const u = new URL(req.url, 'http://localhost');
  const p = u.pathname;

  /* ---- static PWA (the app itself lives on this origin too) ---- */
  const STATIC_ROOT = path.join(__dirname, '..', 'ios_cloud');
  const STATIC_FILES = {
    '/': ['index.html', 'text/html; charset=utf-8', 'no-store'],
    '/index.html': ['index.html', 'text/html; charset=utf-8', 'no-store'],
    '/app.js': ['app.js', 'application/javascript; charset=utf-8', 'no-store'],
    '/sw.js': ['sw.js', 'application/javascript; charset=utf-8', 'no-cache'],
    '/manifest.json': ['manifest.json', 'application/json', 'no-store'],
    '/codes.json': ['codes.json', 'application/json', 'no-store'],
    '/api.json': ['api.json', 'application/json', 'no-store'],
    '/update.html': ['update.html', 'text/html; charset=utf-8', 'no-store'],
    '/diag.html': ['diag.html', 'text/html; charset=utf-8', 'no-store'],
    '/icon.svg': ['icon.svg', 'image/svg+xml', 'public, max-age=604800'],
    '/icon-180.png': ['icon-180.png', 'image/png', 'public, max-age=604800'],
    '/icon-192.png': ['icon-192.png', 'image/png', 'public, max-age=604800'],
    '/icon-512.png': ['icon-512.png', 'image/png', 'public, max-age=604800'],
    '/icon-maskable-512.png': ['icon-maskable-512.png', 'image/png', 'public, max-age=604800']
  };
  /* "/launch/" is the clean-path copy that build_deploy.py publishes on Pages.
     There is no separate directory here: /launch/<asset> maps to the same root
     asset. app.js skips service-worker registration on that path (onLaunchPath),
     so a client stuck on a stale SW still gets a guaranteed-fresh app. */
  function staticEntry(pathname) {
    if (STATIC_FILES[pathname]) return STATIC_FILES[pathname];
    if (pathname !== '/launch' && pathname !== '/launch/' &&
        pathname.indexOf('/launch/') !== 0) return null;
    const rel = (pathname === '/launch' || pathname === '/launch/')
      ? 'index.html' : pathname.slice('/launch/'.length);
    if (!rel || rel.charAt(0) === '/' || rel.indexOf('..') !== -1 ||
        rel.indexOf('\\') !== -1) return null;
    return STATIC_FILES['/' + rel] || null;
  }

  if (req.method === 'GET' || req.method === 'HEAD') {
    const f = staticEntry(p);
    if (f) {
      try {
        const body = fs.readFileSync(path.join(STATIC_ROOT, f[0]));
        const headers = {
          'Content-Type': f[1],
          'Cache-Control': f[2],
          'Access-Control-Allow-Origin': '*'
        };
        // HEAD must answer exactly like GET, but without a body. Uptime checks
        // and link validators use it, so a 404 here looked like a broken site.
        if (req.method === 'HEAD') headers['Content-Length'] = body.length;
        res.writeHead(200, headers);
        return res.end(req.method === 'HEAD' ? undefined : body);
      } catch (e) { /* file missing on this deploy → fall through to 404 */ }
    }
  }

  if (p === '/api/health') {
    return send(res, 200, { ok: true, now: new Date().toISOString() });
  }
  if (p === '/api/activate' && req.method === 'POST') {
    return readBody(req, (e, b) => {
      if (e) return send(res, 400, { error: 'bad json' });
      const h = String(b.h || ''), device = String(b.device || '');
      if (!/^[0-9a-f]{64}$/.test(h)) return send(res, 400, { error: 'bad code hash' });
      if (!device) return send(res, 400, { error: 'missing device' });
      activate(h, device, b.name).then(r => send(res, r.status, r.body));
    });
  }
  if (p === '/api/check') {
    const h = u.searchParams.get('h') || '';
    if (!/^[0-9a-f]{64}$/.test(h)) return send(res, 400, { error: 'bad code hash' });
    return check(h).then(r => send(res, 200, r));
  }
  if (p === '/api/data' && req.method === 'POST') {
    return readBody(req, (e, b) => {
      if (e) return send(res, 400, { error: 'bad json' });
      const h = String(b.h || ''), device = String(b.device || '');
      if (!/^[0-9a-f]{64}$/.test(h)) return send(res, 400, { error: 'bad code hash' });
      statementFor(h, device, b.token).then(r => send(res, r.status, r.body));
    });
  }
  if (p === '/api/admin/data' && req.method === 'POST') {
    return readBody(req, (e, b) => {
      if (e) return send(res, 400, { error: 'bad json' });
      if (!ADMIN_TOKEN) return send(res, 501, { error: 'ADMIN_TOKEN not configured' });
      if (String(b.token || '') !== ADMIN_TOKEN) return send(res, 403, { error: 'bad token' });
      const d = b.data;
      if (!d || !d.period || !Array.isArray(d.transactions)) {
        return send(res, 400, { error: 'data must look like statement.json' });
      }
      saveStatement(d);
      return send(res, 200, {
        ok: true,
        generatedOn: d.generatedOn || '',
        transactions: d.transactions.length
      });
    });
  }
  if (p === '/api/admin' && req.method === 'POST') {
    return readBody(req, (e, b) => {
      if (e) return send(res, 400, { error: 'bad json' });
      if (!ADMIN_TOKEN) return send(res, 501, { error: 'ADMIN_TOKEN not configured' });
      if (String(b.token || '') !== ADMIN_TOKEN) return send(res, 403, { error: 'bad token' });
      const db = loadDb();
      if (b.action === 'add') {
        if (!/^[0-9a-f]{64}$/.test(String(b.h || ''))) return send(res, 400, { error: 'bad code hash' });
        db.extra = db.extra.filter(x => x.h !== b.h);
        db.extra.push({ h: b.h, label: b.label || '', exp: b.exp || '' });
        saveDb(db);
        return send(res, 200, { ok: true, extra: db.extra.length });
      }
      if (b.action === 'revoke') {
        if (db.revoked.indexOf(b.h) === -1) db.revoked.push(b.h);
        saveDb(db);
        return send(res, 200, { ok: true, revoked: db.revoked.length });
      }
      if (b.action === 'unrevoke') {
        db.revoked = db.revoked.filter(x => x !== b.h);
        saveDb(db);
        return send(res, 200, { ok: true });
      }
      if (b.action === 'reset') {
        // Unbind a code from its device (e.g. the client cleared site data
        // and now gets "already activated on another device"). The code
        // itself stays valid and can be activated again.
        if (!/^[0-9a-f]{64}$/.test(String(b.h || ''))) return send(res, 400, { error: 'bad code hash' });
        const had = !!db.activated[b.h];
        delete db.activated[b.h];
        saveDb(db);
        return send(res, 200, { ok: true, reset: had });
      }
      if (b.action === 'list') {
        const clients = Object.keys(db.activated).map(function (k) {
          const a = db.activated[k];
          return { name: a.name || '', at: a.at || '', device: String(a.device || '').slice(0, 12), label: a.label || '', h: k };
        }).sort(function (x, y) { return (x.at < y.at ? -1 : 1); });
        return send(res, 200, {
          activated: Object.keys(db.activated).length,
          revoked: db.revoked.length,
          extra: db.extra.length,
          clients: clients
        });
      }
      send(res, 400, { error: 'unknown action' });
    });
  }
  send(res, 404, { error: 'not found' });
});

server.listen(PORT, () => console.log('access api listening on :' + PORT));


