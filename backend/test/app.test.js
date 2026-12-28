const test = require('node:test');
const assert = require('node:assert');
const { createApp } = require('../app');

async function withServer(fn) {
  const calls = [];
  const db = { query: async (sql, params) => { calls.push({ sql, params }); return { rows: [{ user_id: params && params[0] }] }; } };
  const app = createApp({
    db,
    verifyToken: async (t) => { if (t !== 'good') throw new Error('bad'); return 'user-1'; },
    allowedOrigins: ['https://app.example']
  });
  const server = app.listen(0);
  try {
    await fn('http://127.0.0.1:' + server.address().port, calls);
  } finally {
    server.close();
  }
}

const put = (url, body, token = 'good') => fetch(url, {
  method: 'PUT',
  headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
});

test('user data needs a valid token', () => withServer(async (base, calls) => {
  assert.strictEqual((await fetch(base + '/api/me')).status, 401);
  assert.strictEqual((await put(base + '/api/me/menu', { overrides: {} }, 'forged')).status, 401);
  assert.strictEqual(calls.length, 0);
}));

test('the user id comes from the token and unknown fields are ignored', () => withServer(async (base, calls) => {
  const res = await put(base + '/api/me/profile', { user_id: 'someone-else', age: 30, 'age; DROP TABLE x': 1 });
  assert.strictEqual(res.status, 200);
  assert.deepStrictEqual(calls[0].params, ['user-1', 30]);
  assert.ok(!calls[0].sql.includes('DROP'));
}));

test('profile accepts theme_pref and writes it with parameterized SQL', () => withServer(async (base, calls) => {
  const res = await put(base + '/api/me/profile', { theme_pref: 'dark', bogus_field: 'x' });
  assert.strictEqual(res.status, 200);
  assert.ok(calls[0].sql.includes('theme_pref'));
  assert.ok(!calls[0].sql.includes('bogus_field'));
  assert.deepStrictEqual(calls[0].params, ['user-1', 'dark']);
}));

test('unknown resources and empty bodies are rejected', () => withServer(async (base) => {
  assert.strictEqual((await put(base + '/api/me/constructor', { a: 1 })).status, 404);
  assert.strictEqual((await put(base + '/api/me/menu', {})).status, 400);
}));

test('CORS is granted only to the configured frontend', () => withServer(async (base) => {
  const ok = await fetch(base + '/api/me', { method: 'OPTIONS', headers: { Origin: 'https://app.example' } });
  assert.strictEqual(ok.headers.get('access-control-allow-origin'), 'https://app.example');
  const other = await fetch(base + '/api/me', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } });
  assert.strictEqual(other.headers.get('access-control-allow-origin'), null);
}));

test('household routes need a valid token', () => withServer(async (base, calls) => {
  assert.strictEqual((await fetch(base + '/api/household/members')).status, 401);
  assert.strictEqual((await fetch(base + '/api/household/invites', { method: 'POST' })).status, 401);
  assert.strictEqual(calls.length, 0);
}));

test('household members and disconnect are scoped to the signed-in user', () => withServer(async (base, calls) => {
  const auth = { Authorization: 'Bearer good' };
  assert.strictEqual((await fetch(base + '/api/household/members?user_id=someone-else', { headers: auth })).status, 200);
  assert.deepStrictEqual(calls[0].params, ['user-1']);
  const res = await fetch(base + '/api/household/members/link-9', { method: 'DELETE', headers: auth });
  assert.strictEqual(res.status, 204);
  assert.deepStrictEqual(calls[1].params, ['link-9', 'user-1']);
}));
