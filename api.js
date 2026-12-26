// GitHub Pages ডেমোর জন্য server.js-এর ছোট বিকল্প। সব হিসাব এই ব্রাউজারেই থাকে, একজনই সদস্য।
import { IBADAH, BACKFILL_DAYS, CHALLENGES } from './ibadah.js?v=c05d60ce18';
import { pointsFor } from './points.js?v=c05d60ce18';

const DAY = 86_400_000;
const KEY = 'better-one-demo';
const USER = { name: 'ডেমো সদস্য', gender: '', phone: '', email: '', district: '', address: '', hidden: false, admin: false };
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

  const countsOf = (day) => Object.fromEntries(Object.entries(day ?? {}).map(([k, l]) => [k, l.count]));

  function periodStart(period) {
    const t = today();
    if (period === 'week') return addDays(t, -((new Date(t).getUTCDay() + 1) % 7));
    if (period === 'day') return t;
    if (period === 'year') return t.slice(0, 5) + '01-01';
    if (period === 'month') return t.slice(0, 8) + '01';
    return '0000-00-00';
  }

  function myRank(logs, period) {
    const start = periodStart(period);
    const days = Object.keys(logs).filter((d) => d >= start && Object.keys(logs[d]).length);
    if (!days.length) return null;
    return { place: 1, points: days.reduce((s, d) => s + pointsOf(logs[d]), 0), name: USER.name, district: USER.district, me: true };
  }

  const canEdit = (date) => Array.from({ length: BACKFILL_DAYS }, (_, i) => addDays(today(), -i)).includes(date);
  const checkDate = (date) => (canEdit(date) ? date : fail('শুধু গত ৭ দিনের হিসাব লেখা যায়।'));

  function dayState(date) {
    const logs = read();
    return {
      date,
      today: today(),
      editable: canEdit(date),
      counts: countsOf(logs[date]),
      points: pointsOf(logs[date]),
      prev: pointsOf(logs[addDays(date, -1)]),
    };
  }

  const BANNERS = `${KEY}-banners`;
  const banners = () => {
    try {
      return JSON.parse(storage.getItem(BANNERS)) ?? [];
    } catch {
      return [];
    }
  };
  const keepBanners = (list) => {
    try {
      storage.setItem(BANNERS, JSON.stringify(list));
    } catch {
      fail('ব্রাউজারে আর জায়গা নেই। আগে একটি ব্যানার মুছুন।');
    }
    return { banners: list };
  };

  const routes = {
    'POST banners': (q, { image }) => {
      const list = banners();
      if (list.length >= 5) fail('সর্বোচ্চ ৫টি ব্যানার রাখা যায়। আগে একটি মুছুন।');
      return keepBanners([...list, { id: Math.max(0, ...list.map((b) => b.id)) + 1, src: image }]);
    },
    'DELETE banners': (q, { id }) => keepBanners(banners().filter((b) => b.id !== id)),
    'GET day': (q) => dayState(q.get('date') || today()),
    'GET history': (q) => ({
      days: Object.fromEntries(Object.entries(read())
        .filter(([d, day]) => d.startsWith(q.get('year')) && Object.keys(day).length)
        .map(([d, day]) => [d, { points: pointsOf(day), counts: countsOf(day) }])),
    }),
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
    banners,
    clear: () => [KEY, BANNERS].forEach((k) => storage.removeItem(k)),
    handle(method, url, body) {
      const { pathname, searchParams } = new URL(url, 'http://demo');
      const route = routes[`${method} ${pathname.replace('/api/', '')}`] ?? fail('ডেমোতে এটি নেই।');
      return route(searchParams, body);
    },
  };
}
