// GitHub Pages ডেমোর জন্য server.js-এর ছোট বিকল্প। সব হিসাব এই ব্রাউজারেই থাকে, একজনই সদস্য।
import { IBADAH, BACKFILL_DAYS, CHALLENGES } from './ibadah.js?v=45d062c31a';
import { pointsFor } from './points.js?v=45d062c31a';

const DAY = 86_400_000;
const KEY = 'better-one-demo';
const USER = { name: 'ডেমো সদস্য', phone: '', email: '', district: '', address: '', hidden: false, admin: false };
const dhaka = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit' });
const addDays = (date, n) => new Date(Date.parse(date) + n * DAY).toISOString().slice(0, 10);
const fail = (message) => {
  throw new Error(message);
};

export function createDemo(storage) {
  // { তারিখ: { key: { count, points } } }
  const read = () => {
    try {
      return JSON.parse(storage.getItem(KEY)) ?? {};
    } catch {
      return {};
    }
  };
  const today = () => dhaka.format(new Date());
  const pointsOf = (day) => Object.values(day ?? {}).reduce((s, l) => s + l.points, 0);

  function periodStart(period) {
    const t = today();
    if (period === 'week') return addDays(t, -((new Date(t).getUTCDay() + 1) % 7));
    if (period === 'month') return t.slice(0, 8) + '01';
    return '0000-00-00';
  }

  function myRank(logs, period) {
    const start = periodStart(period);
    const days = Object.keys(logs).filter((d) => d >= start && Object.keys(logs[d]).length);
    if (!days.length) return null;
    return { place: 1, points: days.reduce((s, d) => s + pointsOf(logs[d]), 0), name: USER.name, district: USER.district, me: true };
  }

  function checkDate(date) {
    const ok = Array.from({ length: BACKFILL_DAYS }, (_, i) => addDays(today(), -i)).includes(date);
    return ok ? date : fail('শুধু গত ৭ দিনের হিসাব লেখা যায়।');
  }

  function dayState(date) {
    const logs = read();
    const first = addDays(today(), 1 - BACKFILL_DAYS);
    return {
      date,
      today: today(),
      counts: Object.fromEntries(Object.entries(logs[date] ?? {}).map(([k, l]) => [k, l.count])),
      points: pointsOf(logs[date]),
      days: Array.from({ length: BACKFILL_DAYS }, (_, i) => {
        const d = addDays(first, i);
        return { date: d, points: pointsOf(logs[d]) };
      }),
      week: myRank(logs, 'week'),
      all: myRank(logs, 'all'),
    };
  }

  const routes = {
    'GET day': (q) => dayState(checkDate(q.get('date') || today())),
    'PUT day': (q, { date, key, count }) => {
      checkDate(date);
      const item = IBADAH.find((i) => i.key === key) ?? fail('এই ইবাদতটি তালিকায় নেই।');
      if (!Number.isInteger(count) || count < 0 || count > item.max) fail('সংখ্যাটি ঠিক নেই।');
      const logs = read();
      if (count && item.yearly && Object.keys(logs).some((d) => d !== date && d.slice(0, 4) === date.slice(0, 4) && logs[d][key]))
        fail(`${item.name} এ বছর একবার যোগ করা হয়েছে।`);
      logs[date] ??= {};
      if (count) logs[date][key] = { count, points: pointsFor(item, count) };
      else delete logs[date][key];
      try {
        storage.setItem(KEY, JSON.stringify(logs));
      } catch {
        fail('ব্রাউজারে হিসাব রাখা যাচ্ছে না।');
      }
      return dayState(date);
    },
    'GET rank': (q) => {
      const me = q.get('district') ? null : myRank(read(), q.get('period') || 'week');
      return { total: me ? 1 : 0, rows: me ? [me] : [] };
    },
    'GET community': () => {
      const start = periodStart('week');
      const { title, keys, days } = CHALLENGES[Math.floor(Date.parse(start) / DAY / 7) % CHALLENGES.length];
      const done = Object.entries(read()).filter(([d, day]) => d >= start && keys.every((k) => day[k])).length;
      return {
        challenge: { title, days, mine: Math.min(days, done), done: done >= days ? 1 : 0, active: done ? 1 : 0, ends: addDays(start, 6) },
        notices: [],
        groups: [],
      };
    },
  };

  return {
    user: USER,
    clear: () => storage.removeItem(KEY),
    handle(method, url, body) {
      const { pathname, searchParams } = new URL(url, 'http://demo');
      const route = routes[`${method} ${pathname.replace('/api/', '')}`] ?? fail('ডেমোতে এটি নেই।');
      return route(searchParams, body);
    },
  };
}
