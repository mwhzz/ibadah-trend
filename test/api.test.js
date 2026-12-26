import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp, dhakaToday, addDays } from '../server.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { normalizePhone, openDb } from '../db.js';
import { CHALLENGES } from '../ibadah.js';

let app, base, dir, dbPath;
before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'better-one-'));
  dbPath = join(dir, 'test.db');
  app = createApp({ dbPath });
  await new Promise((r) => app.listen(0, r));
  base = `http://localhost:${app.address().port}`;
});
after(async () => {
  app.closeAllConnections();
  await new Promise((r) => app.close(r));
  rmSync(dir, { recursive: true, force: true });
});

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
  district: 'ঢাকা', address: 'মিরপুর ১০', password: 'secret-pass', gender: 'male', ...extra,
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

test('নাম, জেন্ডার, ফোন আর পাসওয়ার্ড দিলেই যোগ দেওয়া যায়', async () => {
  const c = client();
  assert.equal((await c('POST', '/api/join', person(0, { gender: '' }))).status, 400, 'জেন্ডার লাগবে');
  const joined = await c('POST', '/api/join', { name: 'সহজ', phone: '01812345678', password: 'secret-pass', gender: 'female' });
  assert.equal(joined.status, 200);
  assert.equal(joined.data.user.district, '');
  assert.equal((await c('PUT', '/api/me', { name: 'সহজ', gender: 'female', email: 'ভুল' })).status, 400);
  assert.equal((await c('PUT', '/api/me', { name: 'সহজ', gender: 'female', district: 'নেই' })).status, 400);
  assert.equal((await c('PUT', '/api/me', { name: 'সহজ', gender: 'female', district: 'ঢাকা' })).data.user.district, 'ঢাকা');
});

test('ফাইল সংকুচিত হয়ে যায়, না বদলালে আবার যায় না', async () => {
  const first = await fetch(`${base}/app.js`);
  assert.equal(first.headers.get('content-encoding'), 'gzip');
  assert.match(await first.text(), /points/);
  const again = await fetch(`${base}/app.js`, { headers: { 'if-none-match': first.headers.get('etag') } });
  assert.equal(again.status, 304);
});

test('জামাতে বেশি পয়েন্ট, যিকিরে লক্ষ্য পূর্ণ হলে পয়েন্ট', async () => {
  const c = client();
  await c('POST', '/api/join', { name: 'জামাত', phone: '01912345678', password: 'secret-pass', gender: 'female' });
  const date = dhakaToday();
  const put = async (key, count) => (await c('PUT', '/api/day', { date, key, count })).data.points;
  assert.equal(await put('fajr', 1), 1);
  assert.equal(await put('fajr', 2), 2);
  assert.equal(await put('subhanallah', 32), 2);
  assert.equal(await put('subhanallah', 33), 3);
  assert.equal(await put('subhanallah', 500), 3);
  assert.equal(await put('fajr', 3), 1);
  assert.equal(await put('quran', 3), 4);
  assert.equal(await put('quran', 40), 6);
  assert.equal(await put('study', 59), 7);
  const { data } = await c('GET', `/api/history?year=${date.slice(0, 4)}`);
  assert.deepEqual(data.days[date], { points: 7, counts: { fajr: 3, quran: 40, study: 59, subhanallah: 500 } });
  assert.equal((await c('GET', '/api/history?year=20')).status, 400);
  assert.equal((await c('GET', '/api/day?date=2020-01-01')).data.editable, false);
  assert.equal((await c('GET', `/api/day?date=${addDays(date, 1)}`)).status, 400);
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

test('গ্রুপ: কোডে যোগ, গোপনীয়তা, সরানো ও মালিকানা', async () => {
  const [a, b, c] = [client(), client(), client()];
  await a('POST', '/api/join', person(5));
  await b('POST', '/api/join', person(6, { hidden: true }));
  await c('POST', '/api/join', person(7));
  const { id } = (await a('POST', '/api/groups', { name: 'পরিবার' })).data;
  const get = (who) => who('GET', '/api/group?id=' + id);
  const { code } = (await get(a)).data;
  assert.equal((await get(b)).status, 404, 'বাইরের কেউ দেখতে পায় না');
  assert.equal((await b('POST', '/api/groups/join', { code: 'XXXXXX' })).status, 404);
  assert.equal((await b('POST', '/api/groups/join', { code: ` ${code.toLowerCase()} ` })).data.id, id);
  await b('POST', '/api/groups/join', { code });
  await c('POST', '/api/groups/join', { code });
  await b('PUT', '/api/day', { date: dhakaToday(), key: 'tahajjud', count: 1 });

  const seen = (await get(a)).data.rows;
  assert.deepEqual(seen.map((r) => [r.place, r.points, r.name]), [[1, 5, null], [2, 0, 'সদস্য 5'], [2, 0, 'সদস্য 7']]);
  assert.ok((await get(b)).data.rows.every((r) => !('id' in r)), 'শুধু মালিক আইডি পায়');
  const drop = (who, member) => who('DELETE', '/api/group/member', { group: id, member });
  assert.equal((await drop(c, seen[0].id)).status, 403);
  assert.equal((await drop(a, seen[0].id)).status, 200);
  assert.equal((await get(b)).status, 404);
  assert.equal((await a('DELETE', '/api/me', { password: 'secret-pass' })).status, 200);
  assert.equal((await get(c)).data.owner, true, 'মালিক চলে গেলে পরের জন মালিক');
  assert.equal((await drop(c)).status, 200);
  assert.equal((await b('POST', '/api/groups/join', { code })).status, 404, 'খালি গ্রুপ মুছে যায়');
});

test('নোটিশ শুধু অ্যাডমিন লিখতে ও মুছতে পারে', async () => {
  const c = client();
  await c('POST', '/api/join', person(8));
  assert.equal((await client()('GET', '/api/community')).status, 401);
  assert.equal((await c('POST', '/api/notices', { body: 'হ্যালো' })).status, 403);
  assert.equal((await c('POST', '/api/banners', { image: '' })).status, 403);
  assert.equal((await c('DELETE', '/api/banners', { id: 1 })).status, 403);
  assert.equal((await c('PUT', '/api/me', person(8, { admin: true }))).data.user.admin, false);
  const db = new DatabaseSync(dbPath);
  db.exec("UPDATE users SET admin = 1 WHERE phone = '01712345678'");
  db.close();
  assert.equal((await c('POST', '/api/notices', { body: 'হ্যালো' })).status, 200);
  const [n] = (await c('GET', '/api/community')).data.notices;
  assert.equal(n.body, 'হ্যালো');
  await c('DELETE', '/api/notices', { id: n.id });
  assert.equal((await c('GET', '/api/community')).data.notices.length, 0);

  // ব্যানারও শুধু অ্যাডমিনের
  const image = `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(30_000, 7)]).toString('base64')}`;
  assert.equal((await client()('POST', '/api/banners', { image })).status, 401);
  assert.equal((await c('POST', '/api/banners', { image: 'data:image/jpeg;base64,PHN2Zz4=' })).status, 400);
  assert.equal((await c('POST', '/api/banners', {})).status, 400);
  for (let i = 0; i < 5; i++) assert.equal((await c('POST', '/api/banners', { image })).status, 200);
  assert.equal((await c('POST', '/api/banners', { image })).status, 400, 'সর্বোচ্চ ৫টি');
  const { banners } = (await client()('GET', '/api/start')).data;
  assert.equal(banners.length, 5);
  assert.equal((await client()('GET', '/api/banner?id=999')).status, 404);
  for (const { id } of banners) await c('DELETE', '/api/banners', { id });
  assert.equal((await client()('GET', '/api/start')).data.banners.length, 0);
});

test('চ্যালেঞ্জে দিন গোনা হয় সবগুলো আদায় হলে', async () => {
  const c = client();
  await c('POST', '/api/join', person(9));
  const get = async () => (await c('GET', '/api/community')).data.challenge;
  const { title, mine } = await get();
  assert.equal(mine, 0);
  const { keys } = CHALLENGES.find((x) => x.title === title);
  for (const [i, key] of keys.entries()) {
    assert.equal((await get()).mine, 0, `${i}টি আদায়ে দিন পূর্ণ নয়`);
    await c('PUT', '/api/day', { date: dhakaToday(), key, count: 1 });
  }
  assert.equal((await get()).mine, 1);
});

test('পুরোনো ডাটাবেসে admin ও gender কলাম যোগ হয়', () => {
  const path = join(dir, 'old.db');
  const old = openDb(path);
  old.exec('ALTER TABLE users DROP COLUMN admin');
  old.exec('ALTER TABLE users DROP COLUMN gender');
  old.close();
  const db = openDb(path);
  const names = db.prepare('PRAGMA table_info(users)').all().map((x) => x.name);
  assert.ok(names.includes('admin') && names.includes('gender'));
  db.close();
});
