import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { extname, join, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { openDb, hashPassword, checkPassword, normalizePhone } from './db.js';
import { IBADAH, BACKFILL_DAYS, CHALLENGES } from './ibadah.js';
import { DISTRICTS } from './districts.js';
import { pointsFor } from './public/points.js';

const PUBLIC = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
};
const gzipAsync = promisify(gzip);
const SESSION_DAYS = 60;
const DAY = 86_400_000;
const MAX_GROUPS = 10;
const MAX_MEMBERS = 200;
const MAX_BANNERS = 5;
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 0/O, 1/I/L বাদ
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
  if (period === 'day') return today;
  if (period === 'year') return today.slice(0, 5) + '01-01';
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

// নাম ও জেন্ডার ছাড়া বাকিগুলো ঐচ্ছিক, পরে প্রোফাইল থেকে দেওয়া যায়
function readProfile(b) {
  const name = text(b.name, 'আপনার নাম', 2, 60);
  const email = text(b.email, 'ইমেইল', 0, 120).toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'ইমেইলটি ঠিক নেই। যেমন: name@gmail.com');
  const district = b.district || '';
  if (district && !DISTRICTS.includes(district)) fail(400, 'তালিকা থেকে জেলা বেছে নিন।');
  const address = text(b.address, 'ঠিকানা', 0, 200);
  if (b.gender !== 'male' && b.gender !== 'female') fail(400, 'পুরুষ না নারী, বেছে নিন।');
  return { name, gender: b.gender, email, district, address, hidden: b.hidden ? 1 : 0 };
}

const readPhone = (raw) => normalizePhone(raw) ?? fail(400, 'ফোন নম্বরটি ঠিক নেই। যেমন: 01712345678');

function readPassword(raw) {
  if (typeof raw !== 'string' || raw.length < 8) fail(400, 'পাসওয়ার্ড অন্তত ৮ অক্ষরের দিন।');
  if (raw.length > 200) fail(400, 'পাসওয়ার্ড একটু ছোট করুন।');
  return raw;
}

async function readBody(req, limit = 10_000) {
  // JSON ছাড়া কিছু না নেওয়ায় অন্য সাইটের ফর্ম থেকে অনুরোধ আসতে পারে না
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) fail(415, 'JSON পাঠাতে হবে।');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) fail(413, 'অনুরোধটি অনেক বড়।');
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
    addUser: db.prepare('INSERT INTO users (name, phone, email, district, address, hidden, gender, pass) VALUES (?,?,?,?,?,?,?,?)'),
    userByPhone: db.prepare('SELECT * FROM users WHERE phone = ?'),
    updateUser: db.prepare('UPDATE users SET name=?, email=?, district=?, address=?, hidden=?, gender=? WHERE id=?'),
    deleteUser: db.prepare('DELETE FROM users WHERE id = ?'),
    addSession: db.prepare('INSERT INTO sessions VALUES (?,?,?)'),
    dropSession: db.prepare('DELETE FROM sessions WHERE token = ?'),
    purge: db.prepare('DELETE FROM sessions WHERE expires < ?'),
    session: db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires > ?'),
    day: db.prepare('SELECT key, count, points FROM logs WHERE user_id = ? AND date = ?'),
    dayPoints: db.prepare('SELECT COALESCE(SUM(points), 0) AS points FROM logs WHERE user_id = ? AND date = ?'),
    history: db.prepare('SELECT date, key, count, points FROM logs WHERE user_id = ? AND substr(date,1,4) = ? ORDER BY date'),
    setLog: db.prepare(`INSERT INTO logs VALUES (?,?,?,?,?)
      ON CONFLICT DO UPDATE SET count = excluded.count, points = excluded.points`),
    dropLog: db.prepare('DELETE FROM logs WHERE user_id = ? AND date = ? AND key = ?'),
    inYear: db.prepare('SELECT date FROM logs WHERE user_id = ? AND key = ? AND substr(date,1,4) = ? AND date <> ?'),
    notices: db.prepare('SELECT id, body, date FROM notices ORDER BY id DESC LIMIT 20'),
    addNotice: db.prepare('INSERT INTO notices (body, date) VALUES (?,?)'),
    dropNotice: db.prepare('DELETE FROM notices WHERE id = ?'),
    banners: db.prepare('SELECT id FROM banners ORDER BY id'),
    banner: db.prepare('SELECT image FROM banners WHERE id = ?'),
    addBanner: db.prepare('INSERT INTO banners (image) VALUES (?)'),
    dropBanner: db.prepare('DELETE FROM banners WHERE id = ?'),
    addGroup: db.prepare('INSERT INTO groups (name, code, owner_id) VALUES (?,?,?)'),
    group: db.prepare('SELECT * FROM groups WHERE id = ?'),
    groupByCode: db.prepare('SELECT * FROM groups WHERE code = ?'),
    setOwner: db.prepare('UPDATE groups SET owner_id = ? WHERE id = ?'),
    dropGroup: db.prepare('DELETE FROM groups WHERE id = ?'),
    myGroups: db.prepare('SELECT g.* FROM members m JOIN groups g ON g.id = m.group_id WHERE m.user_id = ? ORDER BY m.joined, g.id'),
    addMember: db.prepare('INSERT INTO members VALUES (?,?,?)'),
    dropMember: db.prepare('DELETE FROM members WHERE group_id = ? AND user_id = ?'),
    isMember: db.prepare('SELECT 1 FROM members WHERE group_id = ? AND user_id = ?'),
    oldest: db.prepare('SELECT user_id FROM members WHERE group_id = ? ORDER BY joined, user_id LIMIT 1'),
    size: db.prepare('SELECT COUNT(*) AS n FROM members WHERE group_id = ?'),
    // পয়েন্ট শূন্য হলেও গ্রুপের সবাইকে দেখায়
    groupRank: db.prepare(`SELECT u.id, u.name, u.district, u.hidden, COALESCE(SUM(l.points), 0) AS points,
        RANK() OVER (ORDER BY COALESCE(SUM(l.points), 0) DESC) AS place
      FROM members m JOIN users u ON u.id = m.user_id
      LEFT JOIN logs l ON l.user_id = u.id AND l.date >= ?
      WHERE m.group_id = ? GROUP BY u.id ORDER BY place, m.joined, u.id`),
    challenge: db.prepare(`SELECT user_id, COUNT(*) AS days FROM (
        SELECT user_id, date FROM logs WHERE date >= ?1 AND key IN (SELECT value FROM json_each(?2))
        GROUP BY user_id, date HAVING COUNT(*) = json_array_length(?2))
      GROUP BY user_id`),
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

  const publicUser = ({ name, gender, phone, email, district, address, hidden, admin }) => ({ name, gender, phone, email, district, address, hidden: !!hidden, admin: !!admin });

  const canEdit = (date) => Array.from({ length: BACKFILL_DAYS }, (_, i) => addDays(dhakaToday(), -i)).includes(date);
  const checkDate = (date) => (canEdit(date) ? date : fail(400, 'শুধু গত ৭ দিনের হিসাব লেখা যায়।'));
  // পুরোনো দিন শুধু দেখা যায়
  function pastDate(date) {
    const ok = /^\d{4}-\d\d-\d\d$/.test(date) && !Number.isNaN(Date.parse(date)) && date <= dhakaToday();
    return ok ? date : fail(400, 'তারিখটি ঠিক নেই।');
  }

  // গোপন নাম শুধু নিজে দেখতে পায়
  const publicRow = (r, user) => {
    const secret = r.hidden && r.id !== user?.id;
    return {
      place: r.place,
      points: r.points,
      name: secret ? null : r.name,
      district: secret ? null : r.district,
      me: r.id === user?.id,
    };
  };

  const needAdmin = (req) => {
    const user = needUser(req);
    return user.admin ? user : fail(403, 'শুধু অ্যাডমিন এটি করতে পারেন।');
  };

  // সদস্য না হলে গ্রুপটি আছে কি না তাও জানানো হয় না
  function needGroup(user, id) {
    const group = Number.isInteger(id) && sql.isMember.get(id, user.id) && sql.group.get(id);
    return group || fail(404, 'এই গ্রুপে আপনি নেই।');
  }

  function joinGroup(user, groupId) {
    if (sql.myGroups.all(user.id).length >= MAX_GROUPS) fail(409, 'একজন সর্বোচ্চ ১০টি গ্রুপে থাকতে পারেন।');
    if (sql.size.get(groupId).n >= MAX_MEMBERS) fail(409, 'গ্রুপটিতে আর জায়গা নেই।');
    sql.addMember.run(groupId, user.id, Date.now());
  }

  // মালিক চলে গেলে সবচেয়ে পুরোনো সদস্য মালিক হয়; কেউ না থাকলে গ্রুপ মুছে যায়
  function leaveGroup(group, userId) {
    sql.dropMember.run(group.id, userId);
    if (group.owner_id !== userId) return;
    const next = sql.oldest.get(group.id);
    if (next) sql.setOwner.run(next.user_id, group.id);
    else sql.dropGroup.run(group.id);
  }

  function challengeFor(user) {
    const start = periodStart('week');
    const week = Math.floor(Date.parse(start) / DAY / 7);
    const { title, keys, days } = CHALLENGES[week % CHALLENGES.length];
    const all = sql.challenge.all(start, JSON.stringify(keys));
    return {
      title,
      days,
      mine: Math.min(days, all.find((r) => r.user_id === user.id)?.days ?? 0),
      done: all.filter((r) => r.days >= days).length,
      active: all.length,
      ends: addDays(start, 6),
    };
  }

  function rankFor(user, period, district = '') {
    const rows = sql.rank.all(periodStart(period), district, user?.id ?? -1);
    return {
      total: rows[0]?.total ?? 0,
      rows: rows.map((r) => publicRow(r, user)),
    };
  }

  function dayState(user, date) {
    const rows = sql.day.all(user.id, date);
    return {
      date,
      today: dhakaToday(),
      editable: canEdit(date),
      counts: Object.fromEntries(rows.map((r) => [r.key, r.count])),
      points: rows.reduce((s, r) => s + r.points, 0),
      prev: sql.dayPoints.get(user.id, addDays(date, -1)).points,
    };
  }

  const banners = () => sql.banners.all().map(({ id }) => ({ id, src: `/api/banner?id=${id}` }));

  const routes = {
    'GET /api/start': (req) => {
      const user = userOf(req);
      return { ibadah: IBADAH, districts: DISTRICTS, user: user ? publicUser(user) : null, banners: banners() };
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
        id = sql.addUser.run(p.name, phone, p.email, p.district, p.address, p.hidden, p.gender, pass).lastInsertRowid;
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
      sql.updateUser.run(p.name, p.email, p.district, p.address, p.hidden, p.gender, user.id);
      return { user: publicUser({ ...p, phone: user.phone, admin: user.admin }) };
    },
    'DELETE /api/me': async (req, res) => {
      const user = needUser(req);
      const { password } = await readBody(req);
      limit(`phone:${user.phone}`, 10);
      if (typeof password !== 'string' || !(await checkPassword(password, user.pass))) fail(403, 'পাসওয়ার্ড মিলছে না।');
      for (const group of sql.myGroups.all(user.id)) leaveGroup(group, user.id);
      sql.deleteUser.run(user.id);
      setCookie(req, res, '', 0);
      return {};
    },
    'GET /api/day': (req, res, q) => dayState(needUser(req), pastDate(q.get('date') || dhakaToday())),
    'GET /api/history': (req, res, q) => {
      const user = needUser(req);
      const year = q.get('year') ?? '';
      if (!/^\d{4}$/.test(year)) fail(400, 'সালটি ঠিক নেই।');
      const days = {};
      for (const r of sql.history.all(user.id, year)) {
        const d = (days[r.date] ??= { points: 0, counts: {} });
        d.points += r.points;
        d.counts[r.key] = r.count;
      }
      return { days };
    },
    'PUT /api/day': async (req) => {
      const user = needUser(req);
      const { date, key, count } = await readBody(req);
      checkDate(date);
      const item = byKey.get(key) ?? fail(400, 'এই ইবাদতটি তালিকায় নেই।');
      if (!Number.isInteger(count) || count < 0 || count > item.max) fail(400, 'সংখ্যাটি ঠিক নেই।');
      if (count && item.yearly && sql.inYear.get(user.id, key, date.slice(0, 4), date))
        fail(409, `${item.name} এ বছর একবার যোগ করা হয়েছে।`);
      if (count) sql.setLog.run(user.id, date, key, count, pointsFor(item, count));
      else sql.dropLog.run(user.id, date, key);
      return dayState(user, date);
    },
    'GET /api/community': (req) => {
      const user = needUser(req);
      return {
        challenge: challengeFor(user),
        notices: sql.notices.all(),
        groups: sql.myGroups.all(user.id).map((g) => {
          const rows = sql.groupRank.all(periodStart('week'), g.id);
          return { id: g.id, name: g.name, members: rows.length, place: rows.find((r) => r.id === user.id).place };
        }),
      };
    },
    'POST /api/notices': async (req) => {
      needAdmin(req);
      const { body } = await readBody(req);
      const clean = typeof body === 'string' ? body.trim() : '';
      if (!clean) fail(400, 'নোটিশ লিখুন।');
      if (clean.length > 1000) fail(400, 'নোটিশ ১০০০ অক্ষরের মধ্যে লিখুন।');
      sql.addNotice.run(clean, dhakaToday());
      return {};
    },
    'DELETE /api/notices': async (req) => {
      needAdmin(req);
      const { id } = await readBody(req);
      if (!Number.isInteger(id)) fail(400, 'নোটিশটি পাওয়া যায়নি।');
      sql.dropNotice.run(id);
      return {};
    },
    'GET /api/banner': (req, res, q) => {
      const row = sql.banner.get(Number(q.get('id')) || 0) ?? fail(404, 'ছবিটি পাওয়া যায়নি।');
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.end(row.image);
    },
    // ছবি ব্রাউজারেই ছোট করে JPEG বানিয়ে পাঠানো হয়
    'POST /api/banners': async (req) => {
      needAdmin(req);
      const { image } = await readBody(req, 4_000_000);
      const data = /^data:image\/jpeg;base64,([\w+/]+=*)$/.exec(image)?.[1];
      const bytes = Buffer.from(data ?? '', 'base64');
      if (bytes.length < 100 || bytes.readUIntBE(0, 3) !== 0xffd8ff) fail(400, 'ছবিটি পড়া যায়নি। অন্য একটি ছবি দিন।');
      if (sql.banners.all().length >= MAX_BANNERS) fail(400, 'সর্বোচ্চ ৫টি ব্যানার রাখা যায়। আগে একটি মুছুন।');
      sql.addBanner.run(bytes);
      return { banners: banners() };
    },
    'DELETE /api/banners': async (req) => {
      needAdmin(req);
      const { id } = await readBody(req);
      if (!Number.isInteger(id)) fail(400, 'ব্যানারটি পাওয়া যায়নি।');
      sql.dropBanner.run(id);
      return { banners: banners() };
    },
    'POST /api/groups': async (req) => {
      const user = needUser(req);
      const name = text((await readBody(req)).name, 'গ্রুপের নাম', 2, 40);
      if (sql.myGroups.all(user.id).length >= MAX_GROUPS) fail(409, 'একজন সর্বোচ্চ ১০টি গ্রুপে থাকতে পারেন।');
      limit(`group:${user.id}`, 20);
      let code;
      do code = Array.from({ length: 6 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
      while (sql.groupByCode.get(code));
      const id = Number(sql.addGroup.run(name, code, user.id).lastInsertRowid);
      joinGroup(user, id);
      return { id };
    },
    'POST /api/groups/join': async (req) => {
      const user = needUser(req);
      const { code } = await readBody(req);
      limit(`code:${user.id}`, 20);
      const group = sql.groupByCode.get(String(code ?? '').trim().toUpperCase());
      if (!group) fail(404, 'এই কোডে কোনো গ্রুপ নেই। কোডটি আবার মিলিয়ে দেখুন।');
      if (!sql.isMember.get(group.id, user.id)) joinGroup(user, group.id);
      return { id: group.id };
    },
    'GET /api/group': (req, res, q) => {
      const user = needUser(req);
      const group = needGroup(user, Number(q.get('id')));
      const owner = group.owner_id === user.id;
      const rows = sql.groupRank.all(periodStart(q.get('period') || 'week'), group.id);
      return {
        id: group.id,
        name: group.name,
        code: group.code,
        owner,
        rows: rows.map((r) => ({ ...publicRow(r, user), ...(owner && r.id !== user.id && { id: r.id }) })),
      };
    },
    // member না দিলে নিজে বেরিয়ে যাওয়া; অন্যকে শুধু মালিক সরাতে পারে
    'DELETE /api/group/member': async (req) => {
      const user = needUser(req);
      const { group: groupId, member = user.id } = await readBody(req);
      const group = needGroup(user, groupId);
      if (!Number.isInteger(member)) fail(400, 'সদস্যকে পাওয়া যায়নি।');
      if (member !== user.id && group.owner_id !== user.id) fail(403, 'শুধু গ্রুপের মালিক সদস্য সরাতে পারেন।');
      leaveGroup(group, member);
      return {};
    },
    'GET /api/rank': (req, res, q) => rankFor(userOf(req), q.get('period') || 'week', q.get('district') || ''),
  };

  async function serveStatic(path, req, res) {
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
    // ফাইল না বদলালে ব্রাউজার আগেরটাই ব্যবহার করে
    const etag = `W/"${createHash('sha256').update(data).digest('base64url').slice(0, 22)}"`;
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('ETag', etag);
    res.setHeader('Vary', 'Accept-Encoding');
    if (req.headers['if-none-match'] === etag) {
      res.statusCode = 304;
      return void res.end();
    }
    if (!/\bgzip\b/.test(req.headers['accept-encoding'] ?? '')) return void res.end(data);
    res.setHeader('Content-Encoding', 'gzip');
    res.end(await gzipAsync(data));
  }

  const server = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    );
    try {
      const url = new URL(req.url, 'http://localhost');
      const handler = routes[`${req.method} ${url.pathname}`];
      if (!handler) {
        if (req.method !== 'GET' || url.pathname.startsWith('/api/')) fail(404, 'পাওয়া যায়নি।');
        return await serveStatic(url.pathname, req, res);
      }
      const data = await handler(req, res, url.searchParams);
      if (res.writableEnded) return; // ছবি নিজেই পাঠানো হয়ে গেছে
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
  }).listen(port, () => console.log(`Better One চালু: http://localhost:${port}`));
}
