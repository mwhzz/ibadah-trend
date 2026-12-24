import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHash, randomBytes } from 'node:crypto';
import { extname, join, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openDb, hashPassword, checkPassword, normalizePhone } from './db.js';
import { IBADAH, BACKFILL_DAYS } from './ibadah.js';
import { DISTRICTS } from './districts.js';

const PUBLIC = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
};
const SESSION_DAYS = 60;
const DAY = 86_400_000;
const byKey = new Map(IBADAH.map((i) => [i.key, i]));

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => {
  throw new HttpError(status, message);
};

// সব তারিখ ঢাকার সময় ধরে
export const dhakaToday = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
export const addDays = (date, n) => new Date(Date.parse(date) + n * DAY).toISOString().slice(0, 10);

function periodStart(period) {
  const today = dhakaToday();
  if (period === 'week') return addDays(today, -((new Date(today).getUTCDay() + 1) % 7)); // শনিবার থেকে
  if (period === 'month') return today.slice(0, 8) + '01';
  if (period === 'all') return '0000-00-00';
  return fail(400, 'সময়সীমা ঠিক নেই।');
}

function text(value, label, min, max) {
  const v = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (v.length < min) fail(400, `${label} লিখুন।`);
  if (v.length > max) fail(400, `${label} একটু ছোট করে লিখুন।`);
  return v;
}

function readProfile(b) {
  const name = text(b.name, 'আপনার নাম', 2, 60);
  const email = text(b.email, 'ইমেইল', 1, 120).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'ইমেইলটি ঠিক নেই। যেমন: name@gmail.com');
  if (!DISTRICTS.includes(b.district)) fail(400, 'তালিকা থেকে জেলা বেছে নিন।');
  const address = text(b.address, 'ঠিকানা', 2, 200);
  return { name, email, district: b.district, address, hidden: b.hidden ? 1 : 0 };
}

const readPhone = (raw) => normalizePhone(raw) ?? fail(400, 'ফোন নম্বরটি ঠিক নেই। যেমন: 01712345678');

function readPassword(raw) {
  if (typeof raw !== 'string' || raw.length < 8) fail(400, 'পাসওয়ার্ড অন্তত ৮ অক্ষরের দিন।');
  if (raw.length > 200) fail(400, 'পাসওয়ার্ড একটু ছোট করুন।');
  return raw;
}

async function readBody(req) {
  // JSON ছাড়া কিছু না নেওয়ায় অন্য সাইটের ফর্ম থেকে অনুরোধ আসতে পারে না
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) fail(415, 'JSON পাঠাতে হবে।');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 10_000) fail(413, 'অনুরোধটি অনেক বড়।');
    chunks.push(chunk);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    fail(400, 'অনুরোধটি পড়া যায়নি।');
  }
  if (!body || typeof body !== 'object') fail(400, 'অনুরোধটি পড়া যায়নি।');
  return body;
}

export function createApp({ dbPath = ':memory:', trustProxy = false } = {}) {
  const db = openDb(dbPath);
  const sql = {
    addUser: db.prepare('INSERT INTO users (name, phone, email, district, address, hidden, pass) VALUES (?,?,?,?,?,?,?)'),
    userByPhone: db.prepare('SELECT * FROM users WHERE phone = ?'),
    updateUser: db.prepare('UPDATE users SET name=?, email=?, district=?, address=?, hidden=? WHERE id=?'),
    deleteUser: db.prepare('DELETE FROM users WHERE id = ?'),
    addSession: db.prepare('INSERT INTO sessions VALUES (?,?,?)'),
    dropSession: db.prepare('DELETE FROM sessions WHERE token = ?'),
    purge: db.prepare('DELETE FROM sessions WHERE expires < ?'),
    session: db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires > ?'),
    day: db.prepare('SELECT key, count, points FROM logs WHERE user_id = ? AND date = ?'),
    days: db.prepare('SELECT date, SUM(points) AS points FROM logs WHERE user_id = ? AND date >= ? GROUP BY date'),
    setLog: db.prepare(`INSERT INTO logs VALUES (?,?,?,?,?)
      ON CONFLICT DO UPDATE SET count = excluded.count, points = excluded.points`),
    dropLog: db.prepare('DELETE FROM logs WHERE user_id = ? AND date = ? AND key = ?'),
    inYear: db.prepare('SELECT date FROM logs WHERE user_id = ? AND key = ? AND substr(date,1,4) = ? AND date <> ?'),
    rank: db.prepare(`WITH t AS (
        SELECT u.id, u.name, u.district, u.hidden, SUM(l.points) AS points
        FROM logs l JOIN users u ON u.id = l.user_id
        WHERE l.date >= ?1 AND (?2 = '' OR u.district = ?2)
        GROUP BY u.id),
      r AS (SELECT *, RANK() OVER (ORDER BY points DESC) AS place,
              ROW_NUMBER() OVER (ORDER BY points DESC, id) AS row, COUNT(*) OVER () AS total FROM t)
      SELECT * FROM r WHERE row <= 50 OR id = ?3 ORDER BY row`),
  };

  // একই ঠিকানা বা নম্বর থেকে বারবার চেষ্টা আটকায়
  const attempts = new Map();
  function limit(id, max) {
    const now = Date.now();
    if (attempts.size > 5000) for (const [k, a] of attempts) if (a.reset < now) attempts.delete(k);
    const a = attempts.get(id);
    if (!a || a.reset < now) return void attempts.set(id, { n: 1, reset: now + 15 * 60_000 });
    if (++a.n > max) fail(429, 'অনেকবার চেষ্টা হয়েছে। ১৫ মিনিট পরে আবার চেষ্টা করুন।');
  }
  const ipOf = (req) =>
    (trustProxy && req.headers['x-forwarded-for']?.split(',').at(-1).trim()) || req.socket.remoteAddress;

  const digest = (token) => createHash('sha256').update(token).digest('hex');
  const tokenOf = (req) => /(?:^|;\s*)sid=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1];
  const userOf = (req) => {
    const token = tokenOf(req);
    return token ? sql.session.get(digest(token), Date.now()) : undefined;
  };
  const needUser = (req) => userOf(req) ?? fail(401, 'আগে লগইন করুন।');
  function setCookie(req, res, value, maxAge) {
    const secure = trustProxy && req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    res.setHeader('Set-Cookie', `sid=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`);
  }
  function startSession(req, res, userId) {
    const token = randomBytes(32).toString('base64url');
    sql.purge.run(Date.now());
    sql.addSession.run(digest(token), userId, Date.now() + SESSION_DAYS * DAY);
    setCookie(req, res, token, SESSION_DAYS * 86_400);
  }

  const publicUser = ({ name, phone, email, district, address, hidden }) => ({ name, phone, email, district, address, hidden: !!hidden });

  function checkDate(date) {
    const today = dhakaToday();
    const allowed = Array.from({ length: BACKFILL_DAYS }, (_, i) => addDays(today, -i));
    return allowed.includes(date) ? date : fail(400, 'শুধু গত ৭ দিনের হিসাব লেখা যায়।');
  }

  function rankFor(user, period, district = '') {
    const rows = sql.rank.all(periodStart(period), district, user?.id ?? -1);
    return {
      total: rows[0]?.total ?? 0,
      rows: rows.map((r) => ({
        place: r.place,
        points: r.points,
        name: r.hidden && r.id !== user?.id ? null : r.name,
        district: r.hidden && r.id !== user?.id ? null : r.district,
        me: r.id === user?.id,
      })),
    };
  }

  function dayState(user, date) {
    const today = dhakaToday();
    const first = addDays(today, 1 - BACKFILL_DAYS);
    const sums = new Map(sql.days.all(user.id, first).map((d) => [d.date, d.points]));
    const rows = sql.day.all(user.id, date);
    const mine = (period) => rankFor(user, period).rows.find((r) => r.me);
    return {
      date,
      today,
      counts: Object.fromEntries(rows.map((r) => [r.key, r.count])),
      points: rows.reduce((s, r) => s + r.points, 0),
      days: Array.from({ length: BACKFILL_DAYS }, (_, i) => {
        const d = addDays(first, i);
        return { date: d, points: sums.get(d) ?? 0 };
      }),
      week: mine('week') ?? null,
      all: mine('all') ?? null,
    };
  }

  const routes = {
    'GET /api/start': (req) => {
      const user = userOf(req);
      return { ibadah: IBADAH, districts: DISTRICTS, user: user ? publicUser(user) : null };
    },
    'POST /api/join': async (req, res) => {
      const b = await readBody(req);
      const p = readProfile(b);
      const phone = readPhone(b.phone);
      const password = readPassword(b.password);
      limit(`join:${ipOf(req)}`, 20);
      const taken = 'এই নম্বরে আগেই অ্যাকাউন্ট আছে। লগইন করুন।';
      if (sql.userByPhone.get(phone)) fail(409, taken);
      const pass = await hashPassword(password);
      let id;
      try {
        id = sql.addUser.run(p.name, phone, p.email, p.district, p.address, p.hidden, pass).lastInsertRowid;
      } catch (e) {
        if (/UNIQUE/.test(e.message)) fail(409, taken);
        throw e;
      }
      startSession(req, res, id);
      return { user: publicUser({ ...p, phone }) };
    },
    'POST /api/login': async (req, res) => {
      const b = await readBody(req);
      const phone = readPhone(b.phone);
      limit(`ip:${ipOf(req)}`, 50);
      limit(`phone:${phone}`, 10);
      const user = sql.userByPhone.get(phone);
      const ok = user && typeof b.password === 'string' && (await checkPassword(b.password, user.pass));
      if (!ok) fail(401, 'ফোন নম্বর বা পাসওয়ার্ড মিলছে না।');
      attempts.delete(`phone:${phone}`);
      startSession(req, res, user.id);
      return { user: publicUser(user) };
    },
    'POST /api/logout': (req, res) => {
      const token = tokenOf(req);
      if (token) sql.dropSession.run(digest(token));
      setCookie(req, res, '', 0);
      return {};
    },
    'PUT /api/me': async (req) => {
      const user = needUser(req);
      const p = readProfile(await readBody(req));
      sql.updateUser.run(p.name, p.email, p.district, p.address, p.hidden, user.id);
      return { user: publicUser({ ...p, phone: user.phone }) };
    },
    'DELETE /api/me': async (req, res) => {
      const user = needUser(req);
      const { password } = await readBody(req);
      limit(`phone:${user.phone}`, 10);
      if (typeof password !== 'string' || !(await checkPassword(password, user.pass))) fail(403, 'পাসওয়ার্ড মিলছে না।');
      sql.deleteUser.run(user.id);
      setCookie(req, res, '', 0);
      return {};
    },
    'GET /api/day': (req, res, q) => dayState(needUser(req), checkDate(q.get('date') || dhakaToday())),
    'PUT /api/day': async (req) => {
      const user = needUser(req);
      const { date, key, count } = await readBody(req);
      checkDate(date);
      const item = byKey.get(key) ?? fail(400, 'এই ইবাদতটি তালিকায় নেই।');
      if (!Number.isInteger(count) || count < 0 || count > item.max) fail(400, 'সংখ্যাটি ঠিক নেই।');
      if (count && item.yearly && sql.inYear.get(user.id, key, date.slice(0, 4), date))
        fail(409, `${item.name} এ বছর একবার যোগ করা হয়েছে।`);
      if (count) sql.setLog.run(user.id, date, key, count, count * item.points);
      else sql.dropLog.run(user.id, date, key);
      return dayState(user, date);
    },
    'GET /api/rank': (req, res, q) => rankFor(userOf(req), q.get('period') || 'week', q.get('district') || ''),
  };

  async function serveStatic(path, res) {
    let name;
    try {
      name = path === '/' ? 'index.html' : decodeURIComponent(path);
    } catch {
      fail(404, 'পাতাটি পাওয়া যায়নি।');
    }
    const file = join(PUBLIC, name);
    if (!file.startsWith(PUBLIC + sep) || !TYPES[extname(file)]) fail(404, 'পাতাটি পাওয়া যায়নি।');
    const data = await readFile(file).catch(() => fail(404, 'পাতাটি পাওয়া যায়নি।'));
    res.setHeader('Content-Type', TYPES[extname(file)]);
    res.setHeader('Cache-Control', 'no-cache');
    res.end(data);
  }

  const server = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    );
    try {
      const url = new URL(req.url, 'http://localhost');
      const handler = routes[`${req.method} ${url.pathname}`];
      if (!handler) {
        if (req.method !== 'GET' || url.pathname.startsWith('/api/')) fail(404, 'পাওয়া যায়নি।');
        return await serveStatic(url.pathname, res);
      }
      const data = await handler(req, res, url.searchParams);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify(data));
    } catch (e) {
      const known = e instanceof HttpError;
      if (!known) console.error(e);
      res.statusCode = known ? e.status : 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: known ? e.message : 'সার্ভারে সমস্যা হয়েছে। একটু পরে আবার চেষ্টা করুন।' }));
    }
  });
  server.on('close', () => db.close());
  return server;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const port = Number(process.env.PORT) || 3000;
  createApp({
    dbPath: process.env.DB_PATH || 'data/ibadah.db',
    trustProxy: process.env.TRUST_PROXY === '1',
  }).listen(port, () => console.log(`ইবাদাহ ট্রেন্ড চালু: http://localhost:${port}`));
}
