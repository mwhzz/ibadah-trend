// app.js-এর আগে চলে: /api/ অনুরোধগুলো সার্ভারের বদলে ব্রাউজারে সামলায়
import { createDemo } from './api.js?v=119006ff1d';
import { IBADAH } from './ibadah.js?v=119006ff1d';
import { DISTRICTS } from './districts.js?v=119006ff1d';

const demo = createDemo(localStorage);

window.fetch = async (url, { method = 'GET', body } = {}) => {
  try {
    const data = url === '/api/start'
      ? { ibadah: IBADAH, districts: DISTRICTS, user: demo.user }
      : demo.handle(method, url, body && JSON.parse(body));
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
