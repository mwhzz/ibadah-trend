import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createApp, dhakaToday, addDays } from '../server.js';

// ডেমো আর আসল সার্ভার একই হিসাব দেয় কি না
test('demo matches the server for one user', async (t) => {
  execFileSync(process.execPath, ['scripts/build-demo.js']);
  const { createDemo } = await import('../dist/api.js');
  const m = new Map();
  const demo = createDemo({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) });

  const server = createApp();
  await new Promise((r) => server.listen(0, r));
  t.after(() => server.close());
  const headers = { 'Content-Type': 'application/json' };
  const real = async (method, url, body) => {
    const res = await fetch(`http://localhost:${server.address().port}${url}`, { method, headers, body: body && JSON.stringify(body) });
    if (url === '/api/join') headers.Cookie = res.headers.get('set-cookie').split(';')[0];
    const data = await res.json();
    return res.ok ? data : { error: data.error };
  };
  const fake = (method, url, body) => {
    try {
      return demo.handle(method, url, body);
    } catch (e) {
      return { error: e.message };
    }
  };
  const plain = (v) => JSON.parse(JSON.stringify(v, (k, x) => (k === 'name' || k === 'district' ? undefined : x)));

  await real('POST', '/api/join', { name: 'Test', phone: '01712345678', email: 'a@b.co', district: 'ঢাকা', address: 'xx', password: 'password1', gender: 'male' });
  const now = dhakaToday();
  const steps = [
    [now, 'fajr', 1], [now, 'fajr', 2], [now, 'fajr', 3], [now, 'fajr', 4], [now, 'quran', 9], [now, 'study', 45], [now, 'excuse', 1], [now, 'asr_sunnah', 1], [now, 'durud', 99], [now, 'durud', 100], [now, 'sotkaj', 5], [now, 'sotkaj', 6], [now, 'nope', 1], [addDays(now, -3), 'tahajjud', 1],
    [addDays(now, -7), 'fajr', 1], [now, 'hajj', 1], [now, 'hajj', 0], [now, 'fajr', 0], [now, 'roja', 1],
    ...['fajr', 'zuhr', 'asr', 'maghrib', 'isha', 'dan', 'tahajjud'].map((k) => [now, k, 1]),
  ];
  for (const [date, key, count] of steps) {
    const body = { date, key, count };
    assert.deepEqual(plain(fake('PUT', '/api/day', body)), plain(await real('PUT', '/api/day', body)));
  }
  for (const url of ['/api/day?date=', '/api/community', '/api/rank?period=week', '/api/rank?period=month', '/api/rank?period=all', '/api/rank?period=day', '/api/rank?period=year', `/api/history?year=${now.slice(0, 4)}`, `/api/day?date=${addDays(now, -30)}`])
    assert.deepEqual(plain(fake('GET', url)), plain(await real('GET', url)));
});
