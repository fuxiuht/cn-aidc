const assert = require('assert');
const test = require('node:test');
const { PostgresSessionStore } = require('../lib/session-store');
const { createFakePg } = require('../test-support/fake-pg');

function callStore(store, method, ...args) {
  return new Promise((resolve, reject) => {
    store[method](...args, (err, value) => {
      if (err) reject(err);
      else resolve(value);
    });
  });
}

test('Postgres session store 可以写入、读取并在登出时销毁', async () => {
  const fake = createFakePg();
  const store = new PostgresSessionStore({ query: fake.query, ttlMs: 60 * 1000 });
  const sess = { adminId: 1, adminName: 'admin', cookie: { maxAge: 60 * 1000 } };

  await callStore(store, 'set', 'sid-1', sess);
  const loaded = await callStore(store, 'get', 'sid-1');
  assert.strictEqual(loaded.adminId, 1);
  assert.strictEqual(loaded.adminName, 'admin');

  await callStore(store, 'destroy', 'sid-1');
  const missing = await callStore(store, 'get', 'sid-1');
  assert.strictEqual(missing, null);
});
