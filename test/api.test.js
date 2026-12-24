import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp, dhakaToday, addDays } from '../server.js';
import { normalizePhone } from '../db.js';

let app, base;
before(async () => {
  app = createApp();
  await new Promise((r) => app.listen(0, r));
  base = `http://localhost:${app.address().port}`;
});
after(() => app.close());

function client() {
  let cookie = '';
  return async (method, path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: { cookie, ...(body && { 'content-type': 'application/json' }) },
      body: body && JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, data: await res.json() };
  };
}
const person = (n, extra) => ({
  name: `সদস্য ${n}`, phone: `0171234567${n}`, email: `u${n}@example.com`,
  district: 'ঢাকা', address: 'মিরপুর ১০', password: 'secret-pass', ...extra,
});

test('ফোন নম্বর এক রূপে আসে', () => {
  for (const p of ['01712345678', '+8801712345678', '8801712-345678', '০১৭১২৩৪৫৬৭৮', '008801712345678'])
    assert.equal(normalizePhone(p), '01712345678');
  assert.equal(normalizePhone('+447911123456'), '+447911123456');
  assert.equal(normalizePhone('12345'), null);
  assert.equal(normalizePhone('+8801112345678'), null);
});

test('যোগ দেওয়া, পয়েন্ট, র‍্যাঙ্কিং ও গোপনীয়তা', async () => {
  const a = client(), b = client(), guest = client();
  const today = dhakaToday();
  assert.equal((await a('GET', '/api/day')).status, 401);
  assert.equal((await a('POST', '/api/join', person(1))).status, 200);
  assert.equal((await b('POST', '/api/join', person(2, { hidden: true, district: 'সিলেট' }))).status, 200);
  assert.equal((await guest('POST', '/api/join', person(1))).status, 409);

  for (const key of ['fajr', 'zuhr', 'asr', 'maghrib', 'isha']) await a('PUT', '/api/day', { date: today, key, count: 1 });
  let r = await a('PUT', '/api/day', { date: today, key: 'fajr', count: 1 });
  assert.equal(r.data.points, 5, 'দুবার চাপলেও একবারই গোনা');
  r = await a('PUT', '/api/day', { date: today, key: 'fajr', count: 0 });
  assert.equal(r.data.points, 4);
  await b('PUT', '/api/day', { date: today, key: 'tahajjud', count: 1 });

  const { data } = await guest('GET', '/api/rank?period=all');
  assert.deepEqual(data.rows.map((x) => [x.place, x.points, x.name]), [[1, 5, null], [2, 4, 'সদস্য 1']]);
  assert.doesNotMatch(JSON.stringify(data), /example\.com|0171|মিরপুর/);
  assert.equal((await guest('GET', '/api/rank?period=all&district=' + encodeURIComponent('ঢাকা'))).data.total, 1);
});

test('সীমার বাইরের হিসাব নেয় না', async () => {
  const c = client();
  await c('POST', '/api/join', person(3));
  const today = dhakaToday();
  const put = async (body) => (await c('PUT', '/api/day', body)).status;
  assert.equal(await put({ date: addDays(today, 1), key: 'fajr', count: 1 }), 400);
  assert.equal(await put({ date: addDays(today, -7), key: 'fajr', count: 1 }), 400);
  assert.equal(await put({ date: today, key: 'sotkaj', count: 6 }), 400);
  assert.equal(await put({ date: today, key: 'nope', count: 1 }), 400);
  assert.equal(await put({ date: today, key: 'hajj', count: 1 }), 200);
  const other = [1, 2, 3, 4, 5, 6].map((i) => addDays(today, -i)).find((d) => d.slice(0, 4) === today.slice(0, 4));
  if (other) assert.equal(await put({ date: other, key: 'hajj', count: 1 }), 409);
});

test('লগইন, লগআউট ও অ্যাকাউন্ট মোছা', async () => {
  const c = client();
  await c('POST', '/api/join', person(4));
  await c('POST', '/api/logout', {});
  assert.equal((await c('GET', '/api/day')).status, 401);
  assert.equal((await c('POST', '/api/login', { phone: '01712345674', password: 'wrong-pass' })).status, 401);
  assert.equal((await c('POST', '/api/login', { phone: '+8801712345674', password: 'secret-pass' })).status, 200);
  assert.equal((await c('DELETE', '/api/me', { password: 'x' })).status, 403);
  assert.equal((await c('DELETE', '/api/me', { password: 'secret-pass' })).status, 200);
  assert.equal((await c('POST', '/api/login', { phone: '01712345674', password: 'secret-pass' })).status, 401);
});

test('public ফোল্ডারের বাইরের ফাইল দেয় না', async () => {
  for (const p of ['/..%2fserver.js', '/%2e%2e/db.js', '/..%5cserver.js'])
    assert.equal((await fetch(base + p)).status, 404);
});
