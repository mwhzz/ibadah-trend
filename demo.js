// app.js-এর আগে চলে: /api/ অনুরোধগুলো সার্ভারের বদলে ব্রাউজারে সামলায়
import { createDemo } from './api.js?v=63627c0f0a';
import { IBADAH } from './ibadah.js?v=63627c0f0a';
import { DISTRICTS } from './districts.js?v=63627c0f0a';

const demo = createDemo(localStorage);

// একা একজনের তালিকায় লিডারবোর্ড বোঝা যায় না, তাই ডেমোতে কিছু নমুনা নাম যোগ হয়
const SAMPLE = [19, 17, 15, 14, 12, 11, 9, 8, 7, 5, 4, 3, 2];
const TIMES = { day: 1, week: 4, month: 15, year: 90, all: 120 };
function withSamples(url, data) {
  if (!url.startsWith('/api/rank')) return data;
  const times = TIMES[new URL(url, 'http://demo').searchParams.get('period')] ?? 1;
  const samples = SAMPLE.map((p, i) => ({ points: p * times, name: `নমুনা সদস্য ${new Intl.NumberFormat('bn-BD').format(i + 1)}`, district: '', me: false }));
  const rows = [...data.rows, ...samples].sort((a, b) => b.points - a.points);
  return { total: rows.length, rows: rows.map((r) => ({ ...r, place: rows.findIndex((x) => x.points === r.points) + 1 })) };
}

window.fetch = async (url, { method = 'GET', body } = {}) => {
  try {
    const data = url === '/api/start'
      ? { ibadah: IBADAH, districts: DISTRICTS, user: demo.user, banners: demo.banners(), demo: true }
      : withSamples(url, demo.handle(method, url, body && JSON.parse(body)));
    return Response.json(data);
  } catch (e) {
    return Response.json({ error: e.message }, { status: 400 });
  }
};

// ডেমোতে অ্যাকাউন্ট ও গ্রুপ নেই
const guard = () => {
  if (/^#\/(profile|join|login|invite|group)\b/.test(location.hash)) location.replace('#/today');
};
guard();
addEventListener('hashchange', guard);

document.querySelector('#demo button').addEventListener('click', () => {
  if (!confirm('এই ব্রাউজারে রাখা সব হিসাব মুছে ফেলবেন?')) return;
  demo.clear();
  location.reload();
});
