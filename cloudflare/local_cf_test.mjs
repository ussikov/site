/* Local harness: runs cloudflare/worker.js in Node with a mock KV binding.
   Exercises the full client scenario: health -> activate -> reuse -> conflict
   -> admin/data upload -> data fetch -> check -> reset. Nothing touches prod. */
import worker from './worker.js';

const store = new Map();
const env = {
  STATE: {
    get: async (k, t) => (store.has(k) ? (t === 'json' ? JSON.parse(store.get(k)) : store.get(k)) : null),
    put: async (k, v) => { store.set(k, String(v)); }
  },
  ADMIN_TOKEN: 'test-token-123'
};

const BASE = 'https://api.test';
const out = [];
let failed = 0;

function check(name, cond, detail) {
  if (!cond) failed++;
  out.push((cond ? 'PASS ' : 'FAIL ') + name + (detail ? ' | ' + detail : ''));
}

async function call(method, path, body) {
  const req = new Request(BASE + path, {
    method: method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  const res = await worker.fetch(req, env);
  let j = null;
  try { j = await res.json(); } catch (e) { j = null; }
  return { status: res.status, headers: res.headers, body: j };
}

async function sha(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.prototype.map.call(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');
}

const h1 = await sha('REVO-4EB1-5476' + ':revo-access'); // free code, batch-1

// 1. health
let r = await call('GET', '/api/health');
check('health 200', r.status === 200 && r.body.ok === true);

// 2. preflight
r = await call('OPTIONS', '/api/activate');
check('OPTIONS 204 + CORS', r.status === 204 && r.headers.get('access-control-allow-origin') === '*');

// 3. activate (hits live codes.json on GitHub Pages via remoteCodes)
r = await call('POST', '/api/activate', { h: h1, device: 'test-device-1', name: 'CF Test' });
check('activate 200 + token', r.status === 200 && r.body.ok === true && /^[0-9a-f]{32}$/.test(r.body.token || ''), JSON.stringify(r.body));
const token = r.body && r.body.token;

// 4. same device again -> reused
r = await call('POST', '/api/activate', { h: h1, device: 'test-device-1', name: 'CF Test' });
check('activate same device 200', r.status === 200 && r.body.token === token);

// 5. other device -> 409
r = await call('POST', '/api/activate', { h: h1, device: 'test-device-2', name: 'CF Test2' });
check('activate other device 409', r.status === 409, JSON.stringify(r.body));

// 6. data before statement upload -> 503
r = await call('POST', '/api/data', { h: h1, device: 'test-device-1', token: token });
check('data before upload 503', r.status === 503, JSON.stringify(r.body));

// 7. admin/data upload
const fs = await import('fs');
const statement = JSON.parse(fs.readFileSync('c:/apkwork/ios_cloud/data.json', 'utf8'));
r = await call('POST', '/api/admin/data', { token: env.ADMIN_TOKEN, data: statement });
check('admin/data 200', r.status === 200 && r.body.ok === true, JSON.stringify(r.body));

// 8. data fetch with token
r = await call('POST', '/api/data', { h: h1, device: 'test-device-1', token: token });
check('data 200 + transactions', r.status === 200 && Array.isArray(r.body.transactions) && r.body.transactions.length > 0,
  'generatedOn=' + (r.body && r.body.generatedOn));

// 9. data with wrong token -> 403
r = await call('POST', '/api/data', { h: h1, device: 'test-device-1', token: 'nope' });
check('data bad token 403', r.status === 403);

// 10. check active
r = await call('GET', '/api/check?h=' + h1);
check('check active', r.status === 200 && r.body.active === true, JSON.stringify(r.body));

// 11. admin list shows the client
r = await call('POST', '/api/admin', { token: env.ADMIN_TOKEN, action: 'list' });
check('admin list 1 client', r.status === 200 && r.body.activated === 1 && r.body.clients[0].name === 'CF Test');

// 12. reset -> re-activate works
r = await call('POST', '/api/admin', { token: env.ADMIN_TOKEN, action: 'reset', h: h1 });
check('admin reset', r.status === 200 && r.body.reset === true);
r = await call('POST', '/api/activate', { h: h1, device: 'test-device-2', name: 'CF Test2' });
check('re-activate after reset 200', r.status === 200, JSON.stringify(r.body));

// 13. bad admin token -> 403
r = await call('POST', '/api/admin', { token: 'wrong', action: 'list' });
check('admin bad token 403', r.status === 403);

console.log(out.join('\n'));
console.log(failed ? ('FAILED: ' + failed) : 'ALL PASS');
process.exit(failed ? 1 : 0);
