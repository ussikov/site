/* Access API for the statement PWA — Cloudflare Workers port of railway/server.js.
   Zero dependencies. State lives in a KV namespace bound as STATE:
     'db'         -> { activated: {h: {...}}, revoked: [], extra: [] }
     'statement'  -> the statement JSON served to activated devices
   Env (Worker settings): ADMIN_TOKEN (secret), SITE (optional).
   Same endpoint contract as the Railway version. */

const SITE_DEFAULT = 'https://ussikov.github.io/site/';
const CODES_TTL_MS = 60 * 1000;

let codesCache = { at: 0, data: null };

function json(obj, status) {
  return new Response(JSON.stringify(obj), { status: status, headers: {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store'
  } });
}

function corsPreflight() {
  return new Response(null, { status: 204, headers: {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  } });
}

function todayIso() { return new Date().toISOString().slice(0, 10); }

async function getDb(env) {
  try {
    const d = await env.STATE.get('db', 'json');
    if (d && typeof d === 'object') {
      d.activated = d.activated || {};
      d.revoked = d.revoked || [];
      d.extra = d.extra || [];
      return d;
    }
  } catch (e) { /* fall through to a fresh db */ }
  return { activated: {}, revoked: [], extra: [] };
}

async function putDb(env, db) {
  await env.STATE.put('db', JSON.stringify(db));
}

async function remoteCodes(env) {
  if (codesCache.data && Date.now() - codesCache.at < CODES_TTL_MS) {
    return codesCache.data;
  }
  const site = (env.SITE || SITE_DEFAULT).replace(/\/+$/, '');
  const res = await fetch(site + '/codes.json?ts=' + Date.now());
  if (!res.ok) throw new Error('codes http ' + res.status);
  const d = await res.json();
  codesCache = { at: Date.now(), data: d };
  return d;
}

function isRevoked(db, h) { return db.revoked.indexOf(h) !== -1; }

async function findCode(env, db, h) {
  const list = await remoteCodes(env);
  let c = null;
  ((list && list.codes) || []).forEach(x => {
    if (x.h === h) c = { h: h, label: x.label || '', exp: x.exp || '' };
  });
  db.extra.forEach(x => {
    if (x.h === h) c = { h: h, label: x.label || '', exp: x.exp || '' };
  });
  return c;
}

function newToken() {
  return crypto.randomUUID().replace(/-/g, '');
}

async function activate(env, h, device, name) {
  const db = await getDb(env);
  if (isRevoked(db, h)) return { status: 410, body: { error: 'Code revoked by owner' } };
  let code;
  try { code = await findCode(env, db, h); }
  catch (e) { return { status: 502, body: { error: 'codes source unreachable' } }; }
  if (!code) return { status: 404, body: { error: 'Unknown code' } };
  if (code.exp && code.exp < todayIso()) return { status: 410, body: { error: 'Code expired' } };
  let act = db.activated[h];
  if (act && act.device !== device) {
    return { status: 409, body: { error: 'Code already activated on another device', label: code.label } };
  }
  if (!act) act = db.activated[h] = {};
  if (!act.token) act.token = newToken();
  act.device = device;
  act.at = new Date().toISOString();
  act.name = String(name || '').slice(0, 80);
  act.label = code.label || '';
  await putDb(env, db);
  return { status: 200, body: { ok: true, label: code.label, reused: !!act.reused, token: act.token } };
}


async function statementFor(env, h, device, token) {
  const db = await getDb(env);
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
  try { code = await findCode(env, db, h); }
  catch (e) { return { status: 502, body: { error: 'codes source unreachable' } }; }
  if (!code) return { status: 404, body: { error: 'Unknown code' } };
  if (code.exp && code.exp < todayIso()) return { status: 410, body: { error: 'Code expired' } };
  const data = await env.STATE.get('statement', 'json');
  if (!data) return { status: 503, body: { error: 'Statement data is not loaded yet' } };
  return { status: 200, body: data };
}

async function check(env, h) {
  const db = await getDb(env);
  if (isRevoked(db, h)) return { active: false, reason: 'revoked' };
  let code;
  try { code = await findCode(env, db, h); }
  catch (e) { return { active: false, reason: 'unreachable', detail: String((e && e.message) || e) }; }
  if (!code) return { active: false, reason: 'unknown' };
  if (code.exp && code.exp < todayIso()) return { active: false, reason: 'expired' };
  return { active: true, label: code.label };
}

async function readJson(request) {
  try { return await request.json(); }
  catch (e) { return null; }
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return corsPreflight();
    const u = new URL(request.url);
    const p = u.pathname;

    if (p === '/api/health') {
      return json({ ok: true, now: new Date().toISOString() }, 200);
    }

    if (p === '/api/activate' && request.method === 'POST') {
      const b = await readJson(request);
      if (!b) return json({ error: 'bad json' }, 400);
      const h = String(b.h || ''), device = String(b.device || '');
      if (!/^[0-9a-f]{64}$/.test(h)) return json({ error: 'bad code hash' }, 400);
      if (!device) return json({ error: 'missing device' }, 400);
      const r = await activate(env, h, device, b.name);
      return json(r.body, r.status);
    }

    if (p === '/api/check') {
      const h = u.searchParams.get('h') || '';
      if (!/^[0-9a-f]{64}$/.test(h)) return json({ error: 'bad code hash' }, 400);
      return json(await check(env, h), 200);
    }

    if (p === '/api/data' && request.method === 'POST') {
      const b = await readJson(request);
      if (!b) return json({ error: 'bad json' }, 400);
      const h = String(b.h || ''), device = String(b.device || '');
      if (!/^[0-9a-f]{64}$/.test(h)) return json({ error: 'bad code hash' }, 400);
      const r = await statementFor(env, h, device, b.token);
      return json(r.body, r.status);
    }

    if (p === '/api/admin/data' && request.method === 'POST') {
      const b = await readJson(request);
      if (!b) return json({ error: 'bad json' }, 400);
      if (!env.ADMIN_TOKEN) return json({ error: 'ADMIN_TOKEN not configured' }, 501);
      if (String(b.token || '') !== env.ADMIN_TOKEN) return json({ error: 'bad token' }, 403);
      const d = b.data;
      if (!d || !d.period || !Array.isArray(d.transactions)) {
        return json({ error: 'data must look like statement.json' }, 400);
      }
      await env.STATE.put('statement', JSON.stringify(d));
      return json({ ok: true, generatedOn: d.generatedOn || '', transactions: d.transactions.length }, 200);
    }

    if (p === '/api/admin' && request.method === 'POST') {
      const b = await readJson(request);
      if (!b) return json({ error: 'bad json' }, 400);
      if (!env.ADMIN_TOKEN) return json({ error: 'ADMIN_TOKEN not configured' }, 501);
      if (String(b.token || '') !== env.ADMIN_TOKEN) return json({ error: 'bad token' }, 403);
      const db = await getDb(env);
      if (b.action === 'add') {
        if (!/^[0-9a-f]{64}$/.test(String(b.h || ''))) return json({ error: 'bad code hash' }, 400);
        db.extra = db.extra.filter(x => x.h !== b.h);
        db.extra.push({ h: b.h, label: b.label || '', exp: b.exp || '' });
        await putDb(env, db);
        return json({ ok: true, extra: db.extra.length }, 200);
      }
      if (b.action === 'revoke') {
        if (db.revoked.indexOf(b.h) === -1) db.revoked.push(b.h);
        await putDb(env, db);
        return json({ ok: true, revoked: db.revoked.length }, 200);
      }
      if (b.action === 'unrevoke') {
        db.revoked = db.revoked.filter(x => x !== b.h);
        await putDb(env, db);
        return json({ ok: true }, 200);
      }
      if (b.action === 'reset') {
        if (!/^[0-9a-f]{64}$/.test(String(b.h || ''))) return json({ error: 'bad code hash' }, 400);
        const had = !!db.activated[b.h];
        delete db.activated[b.h];
        await putDb(env, db);
        return json({ ok: true, reset: had }, 200);
      }
      if (b.action === 'list') {
        const clients = Object.keys(db.activated).map(function (k) {
          const a = db.activated[k];
          return { name: a.name || '', at: a.at || '', device: String(a.device || '').slice(0, 12), label: a.label || '', h: k };
        }).sort(function (x, y) { return (x.at < y.at ? -1 : 1); });
        return json({
          activated: Object.keys(db.activated).length,
          revoked: db.revoked.length,
          extra: db.extra.length,
          clients: clients
        }, 200);
      }
      return json({ error: 'unknown action' }, 400);
    }

    return json({ error: 'not found' }, 404);
  }
};
