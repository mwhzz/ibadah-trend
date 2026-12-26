import { mostFor, pointsFor } from './points.js?v=c05d60ce18';

const $ = (sel, el = document) => el.querySelector(sel);
const main = $('#main');
const bn = (n) => new Intl.NumberFormat('bn-BD').format(n);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmtDate = (d, opt) => new Intl.DateTimeFormat('bn-BD', { timeZone: 'UTC', ...opt }).format(new Date(d));

const dhaka = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit' });
const state = {
  today: () => dhaka.format(new Date()),
  user: null, banners: [], demo: false, ibadah: [], districts: [], day: null, tab: 'day', month: '', period: 'week', district: '' };
const DAY = 864e5;
const addDays = (date, n) => new Date(Date.parse(date) + n * DAY).toISOString().slice(0, 10);
const saturday = (date) => addDays(date, -((new Date(date).getUTCDay() + 1) % 7));

async function api(method, path, body) {
  let res;
  try {
    res = await fetch('/api/' + path, {
      method,
      headers: body && { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
      keepalive: method === 'PUT', // পাতা বন্ধ করলেও শেষ হিসাবটা পৌঁছায়
    });
  } catch {
    throw new Error('ইন্টারনেট সংযোগ পাওয়া যাচ্ছে না। আবার চেষ্টা করুন।');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && state.user) {
      state.user = null;
      location.hash = '#/login';
    }
    throw new Error(data.error || 'কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।');
  }
  return data;
}

let toastTimer;
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 4000);
}

/* ---------- আমলের ঘর ---------- */
const sum = (items, f) => items.reduce((s, i) => s + f(i), 0);
const inGroup = (group) => state.ibadah.filter((i) => i.group === group);
const item = (key) => state.ibadah.find((i) => i.key === key);
const others = () => state.ibadah.filter((i) => !i.group);
const got = (items, counts) => sum(items, (i) => pointsFor(i, counts[i.key]));
const bar = (part, cls = '') => `<div class="bar ${cls}"><i style="--p:${Math.min(1, Math.max(0, part || 0))}"></i></div>`;
const locked = () => (state.day.editable ? '' : 'disabled');
const hours = (m) => {
  const h = Math.floor(m / 60);
  return `${h ? `${bn(h)} ঘণ্টা ` : ''}${m % 60 || !h ? `${bn(m % 60)} মিনিট` : ''}`;
};
const PARTS = () => [
  ['ফরজ নামাজ', inGroup('salah')], ['সুন্নত', inGroup('sunnah')], ['তাহাজ্জুদ', inGroup('tahajjud')], ['কুরআন', inGroup('quran')],
  ['যিকির', inGroup('zikr')], ['পড়াশোনা', inGroup('study')], ['অন্যান্য আমল', others().filter((i) => !i.yearly)],
];
const dayMost = () => sum(PARTS(), ([, items]) => sum(items, mostFor));

// এক ছবির ছয় টুকরো: ওয়াক্ত আদায় হলে সেই জানালাটা খুলে যায়
const windows = (counts) => [...inGroup('salah'), ...inGroup('tahajjud')].map((i, n) =>
  `<div class="${counts[i.key] ? 'lit' : ''}"><i style="--n:${n}"></i>${i.name}</div>`).join('');

function compare(d) {
  const isToday = d.date === d.today;
  const [now, before] = isToday ? ['আজ', 'গতকাল'] : ['এ দিন', 'আগের দিন'];
  const diff = d.points - d.prev;
  const line = !d.points && !d.prev ? 'প্রথম আমলটা মার্ক করে শুরু করুন'
    : diff > 0 ? `${before}ের চেয়ে ${bn(diff)} পয়েন্ট এগিয়ে`
    : !diff ? `${before}ের সমান${isToday ? ', আর একটি আমল করলেই এগিয়ে' : ''}`
    : isToday ? `গতকালের সমান হতে আর ${bn(-diff)} পয়েন্ট বাকি` : `আগের দিনের চেয়ে ${bn(-diff)} পয়েন্ট কম`;
  const most = Math.max(dayMost(), d.points, d.prev);
  return `<p>${line}</p>${[[now, d.points, 'now'], [before, d.prev, '']].map(([label, v, cls]) =>
    `<span>${label}</span>${bar(v / most, cls)}<span><b>${bn(v)}</b> পয়েন্ট</span>`).join('')}`;
}

function salahBlock(counts) {
  const off = locked();
  const pick = (i, set, label) => `<button data-key="${i.key}" data-set="${set}" aria-pressed="${counts[i.key] === set}" ${off}>${label}</button>`;
  const rows = inGroup('salah').map((i) => {
    const sunnah = inGroup('sunnah').find((x) => x.of === i.key);
    return `<div role="group" aria-label="${i.name}"><b>${i.name}</b><div class="tri">${[2, 1, 3].map((n) => pick(i, n, i.levels[n - 1].name)).join('')}</div>${pick(sunnah, 1, 'সুন্নত')}</div>`;
  });
  const t = inGroup('tahajjud')[0];
  const x = item('excuse');
  return `<section class="in card"><div class="row sp"><h2>নামাজ</h2><button data-key="excuse" data-set="1" aria-pressed="${!!counts[x.key]}" ${off}>এ দিন ওজর আছে</button></div>
    <div class="nam">${rows.join('')}<div role="group" aria-label="${t.name}"><b>${t.name}</b>${pick(t, 1, 'পড়েছি')}</div></div></section>`;
}

function amountBlock(key, title, steps, show) {
  const i = item(key);
  const n = state.day.counts[key] || 0;
  return `<section class="card"><h2>${title}</h2><div class="row sp"><div class="big">${show(n)}</div>
    <div class="row">${steps.map(([by, label]) => `<button data-key="${key}" data-step="${by}" ${by < 0 && !n ? 'disabled' : locked()}>${label}</button>`).join('')}</div></div>
    ${bar(n / i.target)}<span class="mute">${n >= i.target ? 'লক্ষ্য পূরণ' : 'লক্ষ্য'}: দিনে ${key === 'study' ? hours(i.target) : `${bn(i.target)} পৃষ্ঠা`}</span>
    <p class="pt">${bn(pointsFor(i, n))} পয়েন্ট। প্রতি ${key === 'study' ? hours(i.per) + 'ে' : 'পৃষ্ঠায়'} ${bn(i.points)}, দিনে সর্বোচ্চ ${bn(i.cap)}</p></section>`;
}

const TICK = '<span class="tick"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 8l4 5 8-10"/></svg></span>';
function otherBlock(counts) {
  return `<section class="card"><h2>অন্যান্য আমল</h2><p class="pt">${bn(got(others(), counts))} পয়েন্ট</p><div class="amals">${others().map((i) => {
    const n = counts[i.key] || 0;
    const name = `<span class="t">${i.name}${i.note ? `<small>${i.note}</small>` : ''}</span>`;
    if (i.max > 1) return `<div class="${n ? 'on' : ''}">${TICK}${name}<span class="step"><button data-key="${i.key}" data-step="-1" aria-label="${i.name} একটি কমান" ${n ? locked() : 'disabled'}>−</button><output>${bn(n)}</output><button data-key="${i.key}" data-step="1" aria-label="${i.name} একটি বাড়ান" ${n < i.max ? locked() : 'disabled'}>+</button></span></div>`;
    return `<button class="${n ? 'on' : ''}" data-key="${i.key}" data-set="1" aria-pressed="${!!n}" ${locked()}>${TICK}${name}</button>`;
  }).join('')}</div></section>`;
}

let zikrKey = 'subhanallah';
function zikrBlock(counts) {
  const list = inGroup('zikr');
  const z = item(zikrKey);
  const n = counts[z.key] || 0;
  const off = locked();
  return `<section class="zikr card"><h2>যিকির</h2><div class="row names" role="group" aria-label="কোন যিকির">${list.map((i) =>
    `<button data-zikr="${i.key}" aria-pressed="${i === z}">${i.name}${counts[i.key] ? ` ${bn(counts[i.key])}` : ''}</button>`).join('')}</div>
    <button class="tap" style="--p:${Math.min(1, n / z.goal)}" data-key="${z.key}" data-step="1" ${off}><b>${bn(n)}</b><span>${z.name}</span><br><span>${n >= z.goal ? `${bn(z.goal)} বার পূর্ণ হয়েছে` : `লক্ষ্য ${bn(z.goal)} বার, গুনতে চাপ দিন`}</span></button>
    <div class="row sp" style="margin-top:.8rem"><label class="times">কতবার<input id="times" inputmode="numeric" autocomplete="off" maxlength="4" ${off}></label>
      <span class="row"><button data-key="${z.key}" data-step="-1" ${n ? off : 'disabled'}>একটি কমান</button><button data-key="${z.key}" data-step="${z.goal}" ${off}>+${bn(z.goal)}</button></span></div>
    <p class="mute" style="margin-top:.6rem">এই দিনে মোট ${bn(sum(list, (i) => counts[i.key] || 0))} বার</p>
    <p class="pt">${bn(got(list, counts))} পয়েন্ট। প্রতিটির লক্ষ্য পূর্ণ হলে ${bn(z.points)}</p></section>`;
}

const sheet = (counts) => `${state.day.editable ? '' : '<p class="in mute">৭ দিনের বেশি পুরোনো হিসাব শুধু দেখা যায়, বদলানো যায় না।</p>'}${salahBlock(counts)}<div class="in two"><div class="sec">
  ${amountBlock('quran', 'কুরআন তিলাওয়াত', [[-1, `−${bn(1)}`], [1, `+${bn(1)}`], [5, `+${bn(5)}`]], (n) => `${bn(n)} <small>পৃষ্ঠা</small>`)}
  ${amountBlock('study', 'একাডেমিক পড়াশোনা', [[-15, `−${bn(15)} মি.`], [15, `+${bn(15)} মি.`], [30, `+${bn(30)} মি.`], [60, `+${bn(1)} ঘণ্টা`]], hours)}
  ${otherBlock(counts)}</div>${zikrBlock(counts)}</div>`;

/* ---------- লিডারবোর্ড ---------- */
const boardRow = (r, cls = '', tail = '') => `<li class="${r.me ? 'me' : ''} ${cls}"><span class="r ${r.place <= 3 && r.points ? `top${r.place}` : ''}">${bn(r.place)}</span>
  <span class="who">${r.name ? esc(r.name) : 'নাম প্রকাশে অনিচ্ছুক'}${r.me ? ' (আপনি)' : ''}${r.district ? `<small>${esc(r.district)}</small>` : ''}${tail}</span>
  <span><strong>${bn(r.points)}</strong> পয়েন্ট</span></li>`;
const PERIODS = [['day', 'আজ'], ['week', 'সপ্তাহ'], ['month', 'মাস'], ['year', 'বছর'], ['all', 'সব সময়']];
const periodTabs = (extra = '') => `<div class="row per" role="group" aria-label="সময়সীমা">${PERIODS.map(
  ([k, l]) => `<button data-period="${k}" aria-pressed="${k === state.period}">${l}</button>`).join('')}${extra}</div>`;
function wireTabs(el, load) {
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-period]');
    if (!b) return;
    state.period = b.dataset.period;
    el.querySelectorAll('[data-period]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    load();
  });
}
const chase = (rows) => {
  const at = rows.findIndex((r) => r.me);
  if (at < 0) return '';
  const up = rows.slice(0, at).filter((r) => r.points > rows[at].points).pop();
  if (up) return `${up.name ? esc(up.name) : 'আপনার ঠিক ওপরের জন'}-কে ছুঁতে আর ${bn(up.points - rows[at].points)} পয়েন্ট।`;
  return rows.length > 1 ? 'আপনি সবার ওপরে আছেন।' : 'আপনিই প্রথম। অন্যরা আমল লিখলে এখানে দেখা যাবে।';
};

// কার্ড: প্রথম জনের কতটা কাছে, সেটা মুকুটের দিকে এগোনো দাগে বোঝা যায়
const CROWN = '<svg class="crown" viewBox="0 0 24 18" aria-hidden="true"><path d="M2 15 1 4l6 4 5-7 5 7 6-4-1 11z"/></svg>';
const letters = new Intl.Segmenter('bn', { granularity: 'grapheme' });
const rankCard = (r, most) => `<li class="${r.me ? 'me' : ''}"><span class="r">${bn(r.place)}</span>
  <span class="face ${r.place <= 3 && r.points ? `top${r.place}` : ''}">${r.name ? esc([...letters.segment(r.name)][0].segment) : '?'}</span>
  <div><b>${r.name ? esc(r.name) : 'নাম প্রকাশে অনিচ্ছুক'}</b><small>${[r.me && 'আপনি', r.district && esc(r.district)].filter(Boolean).join(', ') || '&nbsp;'}</small>
    <span class="race">${bar(r.points / most)}${CROWN}</span></div>
  <span class="pts"><strong>${bn(r.points)}</strong>পয়েন্ট</span></li>`;
const FIRST = matchMedia('(max-width: 700px)').matches ? 6 : 12;
let rankOpen = false;

let rankCall = 0;
const rankSeen = new Map(); // আগে দেখা তালিকা সাথে সাথে আসে, নতুনটা পেছনে লোড হয়
async function loadRank() {
  const call = ++rankCall;
  const box = $('#rank .list');
  const path = `rank?period=${state.period}&district=${encodeURIComponent(state.district)}`;
  const seenKey = `${state.user?.phone ?? ''}|${path}`;
  const draw = (rows) => {
    const most = rows[0]?.points || 1;
    const shown = rankOpen ? rows : rows.filter((r, i) => i < FIRST || r.me);
    box.innerHTML = `<p class="chase">${chase(rows)}</p><ol class="cards">${shown.map((r) => rankCard(r, most)).join('')
      || '<li class="none">এখনো কোনো পয়েন্ট জমা হয়নি। আপনার একটি আমল দিয়েই শুরু হোক।</li>'}</ol>
      ${shown.length < rows.length ? '<button class="more-rank">আরও দেখুন</button>' : ''}`;
    $('.more-rank', box)?.addEventListener('click', () => {
      rankOpen = true;
      draw(rows);
    });
  };
  const seen = rankSeen.get(seenKey);
  if (seen) draw(seen);
  try {
    const { rows } = await api('GET', path);
    rankSeen.set(seenKey, rows);
    if (call !== rankCall || !box) return;
    if (JSON.stringify(rows) !== JSON.stringify(seen)) draw(rows);
  } catch (e) {
    if (call === rankCall && box) box.innerHTML = `<p class="error">${esc(e.message)}</p>`;
  }
}

function rules() {
  const row = (name, points, note = '') => `<div><dt>${name}${note ? `<br><span class="mute">${note}</span>` : ''}</dt><dd>${bn(points)}</dd></div>`;
  const most = (n) => `দিনে সর্বোচ্চ ${bn(n)}`;
  const [salah, zikr, quran, study] = [inGroup('salah')[0], inGroup('zikr'), item('quran'), item('study')];
  return [
    ...[2, 1, 3].map((n) => row(`ফরজ নামাজ, ${salah.levels[n - 1].name}`, salah.levels[n - 1].points)),
    row('সুন্নত, প্রতি ওয়াক্তে', inGroup('sunnah')[0].points), row('তাহাজ্জুদ', inGroup('tahajjud')[0].points),
    row('কুরআন, প্রতি পৃষ্ঠা', quran.points, most(quran.cap)), row('যিকির, প্রতিটির লক্ষ্য পূর্ণ হলে', zikr[0].points, most(sum(zikr, mostFor))),
    row(`পড়াশোনা, প্রতি ${hours(study.per)}`, study.points, most(study.cap)),
    ...others().map((i) => row(i.name, i.points, i.max > 1 ? most(mostFor(i)) : i.yearly ? 'বছরে একবার' : '')),
  ].join('');
}

const rankSection = () => `<section class="band soft" id="rank"><div class="in"><h2>লিডারবোর্ড</h2>
    ${periodTabs(`<select aria-label="জেলা"><option value="">সব জেলা</option>${state.districts.map((d) => `<option ${d === state.district ? 'selected' : ''}>${d}</option>`).join('')}</select>`)}
    <div class="list" aria-live="polite"></div></div></section>
  <section class="band grow"><div class="in lb"><div id="mine" class="card dark">${state.user ? '<h2>আজ আপনার পয়েন্ট</h2>' : '<h2>আপনিও যোগ দিন</h2><p style="margin:.6rem 0 1rem">প্রতিদিনের আমল লিখুন, পয়েন্ট জমান, সবার সাথে এগিয়ে চলুন।</p><a class="btn solid" href="#/join">রেজিস্ট্রেশন করুন</a>'}</div>
    <div><h2>কোন আমলে কত পয়েন্ট</h2><dl class="rules">${rules()}</dl>
      <p class="mute">পয়েন্ট শুধু নিজেকে নিয়মিত রাখার জন্য, এটি সওয়াবের হিসাব নয়। দিনের হিসাব ঢাকার সময়ে, সপ্তাহ শুরু শনিবার।</p></div></div></section>`;
function wireRank() {
  const el = $('#rank');
  rankOpen = false;
  wireTabs(el, () => {
    rankOpen = false;
    loadRank();
  });
  $('select', el).addEventListener('change', (e) => {
    state.district = e.target.value;
    loadRank();
  });
  queue.then(loadRank);
  if (state.user) queue.then(loadMine).catch((e) => toast(e.message));
}
async function loadMine() {
  const box = $('#mine');
  const d = await api('GET', 'day');
  if (!box?.isConnected) return;
  box.innerHTML = `<h2>আজ আপনার পয়েন্ট</h2><div class="big" id="total">${bn(d.points)}</div>
    <div class="parts">${PARTS().map(([name, items]) => {
      const [have, most] = [got(items, d.counts), sum(items, mostFor)];
      return `<div><span>${name}</span><span><b>${bn(have)}</b> / ${bn(most)}</span></div>${bar(have / most)}`;
    }).join('')}</div>`;
}

/* ---------- পাতা ---------- */
// ছবি: Sultan Ahmed Niloy, CC BY-SA 4.0 (ছোট করা)
const PHOTO = `<figure class="photo"><img src="${matchMedia('(max-width: 700px)').matches ? 'mosque-small.webp' : 'mosque.webp'}" alt="বায়তুল মোকাররমের বারান্দায় একজন সিজদায়" fetchpriority="high">
  <figcaption>বায়তুল মোকাররম। ছবি: <a href="https://commons.wikimedia.org/wiki/File:%E0%A6%8F%E0%A6%95%E0%A6%9C%E0%A6%A8_%E0%A6%AE%E0%A6%BE%E0%A6%A6%E0%A7%8D%E0%A6%B0%E0%A6%BE%E0%A6%B8%E0%A6%BE%E0%A6%B0_%E0%A6%9B%E0%A6%BE%E0%A6%A4%E0%A7%8D%E0%A6%B0_%E0%A6%AC%E0%A6%BE%E0%A6%AF%E0%A6%BC%E0%A6%A4%E0%A7%81%E0%A6%B2_%E0%A6%AE%E0%A6%95%E0%A6%BE%E0%A6%B0%E0%A6%BE%E0%A6%AE_%E0%A6%AE%E0%A6%B8%E0%A6%9C%E0%A6%BF%E0%A6%A6%E0%A7%87_%E0%A6%A8%E0%A6%BE%E0%A6%AE%E0%A6%BE%E0%A6%9C_%E0%A6%86%E0%A6%A6%E0%A6%BE%E0%A6%AF%E0%A6%BC_%E0%A6%95%E0%A6%B0%E0%A6%9B%E0%A7%87.jpg" target="_blank" rel="noopener">Sultan Ahmed Niloy</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a></figcaption></figure>`;

/* ---------- হোমের ব্যানার ---------- */
const slides = () => `<div class="slides"><div class="strip">${state.banners.map((b, i) => `<img src="${esc(b.src)}" alt="ব্যানার ${bn(i + 1)}">`).join('')}</div>
  ${state.banners.length > 1 ? `<div class="dots">${state.banners.map((b, i) => `<button aria-label="ব্যানার ${bn(i + 1)}" ${i ? '' : 'aria-current="true"'}></button>`).join('')}</div>` : ''}</div>`;
let slideTimer;
function wireSlides() {
  const strip = $('.strip');
  const dots = [...document.querySelectorAll('.dots button')];
  const at = () => Math.round(strip.scrollLeft / strip.clientWidth);
  const go = (i) => strip.scrollTo({ left: i * strip.clientWidth, behavior: calm.matches ? 'instant' : 'smooth' });
  dots.forEach((dot, i) => dot.addEventListener('click', () => go(i)));
  strip.addEventListener('scroll', () => dots.forEach((dot, i) => (i === at() ? dot.setAttribute('aria-current', 'true') : dot.removeAttribute('aria-current'))), { passive: true });
  clearInterval(slideTimer);
  if (dots.length && !calm.matches) slideTimer = setInterval(() => {
    if (!strip.isConnected) return clearInterval(slideTimer);
    if (!document.hidden && !strip.parentElement.matches(':hover, :focus-within')) go((at() + 1) % dots.length);
  }, 6000);
}

// বড় ছবি পাঠানোর আগে ব্রাউজারেই ছোট করা হয়
async function shrink(file) {
  const image = await createImageBitmap(file).catch(() => {
    throw new Error('ছবিটি পড়া যায়নি। JPG বা PNG ছবি দিন।');
  });
  const width = Math.min(image.width, state.demo ? 1500 : 1920);
  const canvas = Object.assign(document.createElement('canvas'), { width, height: Math.round((image.height * width) / image.width) });
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.84);
}

function bannerDialog() {
  const box = document.createElement('dialog');
  box.setAttribute('aria-label', 'হোমের ব্যানার');
  const draw = (error = '') => {
    box.innerHTML = `<h2>হোমের ব্যানার</h2><p class="sub">চওড়া ছবি দিন, যেমন ১৯২০×৭০০। একাধিক দিলে একটার পর একটা দেখাবে। কোনোটা না থাকলে মসজিদের ছবিটা থাকবে।${state.demo ? ' ডেমোতে ব্যানার শুধু আপনার এই ব্রাউজারে দেখা যাবে।' : ''}</p>
      <div class="thumbs">${state.banners.map((b) => `<div><img src="${esc(b.src)}" alt=""><button data-drop="${b.id}">মুছুন</button></div>`).join('')}</div>
      <p class="error" role="alert">${esc(error)}</p>
      <div class="row sp"><label class="btn solid">ছবি যোগ করুন<input type="file" accept="image/*"></label><button class="close">হয়ে গেছে</button></div>`;
  };
  const change = async (job) => {
    box.inert = true;
    let error = '';
    try {
      state.banners = (await job()).banners;
    } catch (e) {
      error = e.message;
    }
    box.inert = false;
    draw(error);
  };
  box.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) change(async () => api('POST', 'banners', { image: await shrink(file) }));
  });
  box.addEventListener('click', (e) => {
    if (e.target.closest('.close')) return box.close();
    const id = e.target.closest('[data-drop]')?.dataset.drop;
    if (id) change(() => api('DELETE', 'banners', { id: Number(id) }));
  });
  box.addEventListener('close', () => {
    box.remove();
    if ($('.banner')) home();
  });
  draw();
  document.body.append(box);
  box.showModal();
}

function home() {
  const name = state.user?.name && state.user.phone ? `${esc(state.user.name)}, আজ` : 'আজ';
  const waqts = (counts) => inGroup('salah').map((i) => `<span class="${counts[i.key] ? 'on' : ''}">${TICK}<b>${i.name}</b><small>${i.levels[counts[i.key] - 1]?.name ?? 'বাকি'}</small></span>`).join('');
  const words = `<div class="words"><div><h1>${name} হোক গতকালের চেয়ে একটু ভালো</h1>
    <p>${state.user ? '&nbsp;' : 'প্রতিদিনের আমলের সহজ হিসাব।'}</p></div>
    <a class="btn solid" href="${state.user ? '#/today' : '#/join'}">${state.user ? 'নিজের আমল ট্র্যাক করুন' : 'শুরু করুন'}</a></div>`;
  const edit = state.user?.admin || state.demo ? '<button class="edit-banner">ব্যানার বদলান</button>' : '';
  main.innerHTML = `<section class="banner ${state.banners.length ? 'custom' : ''}">${state.banners.length ? words + slides() : words + PHOTO}${edit}</section>${state.user ? `<a class="waqts" href="#/today">${waqts({})}</a>` : ''}${rankSection()}`;
  wireRank();
  if (state.banners.length) wireSlides();
  $('.edit-banner')?.addEventListener('click', bannerDialog);
  const p = $('.banner p');
  const today5 = $('.waqts');
  if (state.user) queue.then(() => api('GET', 'day')).then(({ counts }) => {
    const done = inGroup('salah').filter((i) => counts[i.key]).length;
    p.textContent = counts.excuse ? 'আজ ওজরের দিন। যিকির ও অন্য আমল চালিয়ে যেতে পারেন।'
      : done < 5 ? `আজ ${bn(done)} ওয়াক্ত আদায় হয়েছে, বাকি ${bn(5 - done)} ওয়াক্ত।` : 'আজকের পাঁচ ওয়াক্তই আদায় হয়েছে।';
    patch(today5, waqts(counts));
  }).catch(() => {});
}

const field = (name, label, attrs = '', hint = '', cls = '') => `<div class="field ${cls}">
  <label for="f-${name}">${label}</label><input id="f-${name}" name="${name}" ${attrs} ${hint ? `aria-describedby="h-${name}"` : ''}>
  ${hint ? `<small id="h-${name}">${hint}</small>` : ''}</div>`;

// সবাইকে দেখানো হয় না, শুধু নিজের প্রোফাইলে থাকে
const genderBox = (u) => `<fieldset class="pick"><legend>আপনি</legend>${[['male', 'পুরুষ'], ['female', 'নারী']].map(([v, l]) =>
  `<label><input type="radio" name="gender" value="${v}" required ${u?.gender === v ? 'checked' : ''}><span>${l}</span></label>`).join('')}</fieldset>`;
function profileFields(u) {
  const v = (k) => `value="${esc(u[k])}"`;
  return `
    ${field('name', 'আপনার নাম', `${v('name')} required minlength="2" maxlength="60" autocomplete="name"`)}
    ${genderBox(u)}
    <div class="pg">${field('phone', 'মোবাইল নম্বর', `${v('phone')} readonly`, 'এটি দিয়ে লগইন হয়, তাই বদলানো যায় না।')}
    ${field('email', 'ই-মেইল (ঐচ্ছিক)', `${v('email')} type="email" maxlength="120" autocomplete="email"`)}
    <div class="field"><label for="f-district">জেলা (ঐচ্ছিক)</label><select id="f-district" name="district">
      <option value="">বেছে নিন</option>${state.districts.map((d) => `<option ${d === u.district ? 'selected' : ''}>${d}</option>`).join('')}</select></div>
    ${field('address', 'ঠিকানা (ঐচ্ছিক)', `${v('address')} maxlength="200" autocomplete="street-address" placeholder="থানা বা উপজেলা"`)}</div>`;
}
const hideBox = (u) => `<label class="check"><input type="checkbox" name="hidden" ${u?.hidden ? 'checked' : ''}>
  <span>র‍্যাঙ্কিংয়ে আমার নাম গোপন রাখুন<small>না দিলে সবাই আপনার নাম দেখবে, জেলা দিলে সেটাও। ফোন নম্বর কখনো দেখানো হয় না।</small></span></label>`;

function wireForm(form, submit) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('.error', form);
    const btn = $('[type=submit]', form);
    const data = Object.fromEntries(new FormData(form));
    if (form.elements.hidden) data.hidden = form.elements.hidden.checked;
    err.textContent = '';
    btn.disabled = true;
    try {
      await submit(data);
    } catch (ex) {
      err.textContent = ex.message;
    } finally {
      btn.disabled = false;
    }
  });
}
const enter = ({ user }) => {
  state.user = user;
  state.day = null;
  location.hash = sessionStorage.invite ? '#/community' : '#/today';
};

const page = (inner, photo = '') => `<section class="${photo ? 'split' : 'band'} soft grow"><div class="in"><div class="card">${inner}</div></div>${photo}</section>`;

function join() {
  main.innerHTML = page(`<h1>রেজিস্ট্রেশন করুন</h1>
    <form>
      ${field('name', 'আপনার নাম', 'required minlength="2" maxlength="60" autocomplete="name"')}
      ${genderBox()}
      <div class="pg">${field('phone', 'মোবাইল নম্বর', 'type="tel" required autocomplete="tel" placeholder="01XXXXXXXXX"')}
      ${field('password', 'পাসওয়ার্ড', 'type="password" required minlength="8" maxlength="200" autocomplete="new-password"', 'অন্তত ৮ অক্ষর')}</div>
      ${hideBox()}
      <p class="error" role="alert"></p>
      <button class="btn solid" type="submit">রেজিস্ট্রেশন সম্পন্ন করুন</button></form>
    <p class="swap">আগেই যোগ দিয়েছেন? <a href="#/login">লগইন করুন</a></p>`, PHOTO);
  wireForm($('form'), async (d) => enter(await api('POST', 'join', d)));
}

function login() {
  main.innerHTML = page(`<h1>লগইন</h1>
    <form><div class="pg">${field('phone', 'মোবাইল নম্বর', 'type="tel" required autocomplete="tel"')}
      ${field('password', 'পাসওয়ার্ড', 'type="password" required autocomplete="current-password"')}</div>
      <p class="error" role="alert"></p>
      <button class="btn solid" type="submit">লগইন করুন</button></form>
    <p class="swap">নতুন এসেছেন? <a href="#/join">রেজিস্ট্রেশন করুন</a></p>`, PHOTO);
  wireForm($('form'), async (d) => enter(await api('POST', 'login', d)));
}

function profile() {
  main.innerHTML = page(`<h1>প্রোফাইল</h1>
    <form id="edit">${profileFields(state.user)}${hideBox(state.user)}
      <p class="error" role="alert"></p><button class="btn solid" type="submit">সেভ করুন</button></form>
    <p class="swap"><button class="link" id="out">লগআউট</button></p>
    <details class="danger"><summary>অ্যাকাউন্ট মুছে ফেলা</summary>
      <form id="del">${field('password', 'নিশ্চিত করতে পাসওয়ার্ড দিন', 'type="password" required autocomplete="current-password"', 'আপনার তথ্য ও সব পয়েন্ট মুছে যাবে, আর ফেরানো যাবে না।')}
        <p class="error" role="alert"></p><button class="btn" type="submit">অ্যাকাউন্ট মুছে ফেলুন</button></form></details>`);
  wireForm($('#edit'), async (d) => {
    state.user = (await api('PUT', 'me', d)).user;
    toast('সেভ হয়েছে।');
  });
  const leave = () => {
    state.user = state.day = null;
    location.hash = '#/';
  };
  $('#out').addEventListener('click', () => api('POST', 'logout', {}).then(leave, (e) => toast(e.message)));
  wireForm($('#del'), async (d) => {
    await api('DELETE', 'me', d);
    leave();
    toast('অ্যাকাউন্ট মুছে ফেলা হয়েছে।');
  });
}

const calm = matchMedia('(prefers-reduced-motion: reduce)');

/* ---------- আমল ট্র্যাক ---------- */
const say = (text) => ($('#status').textContent = text);
// পুরোনো নোড রেখে শুধু বদলানো অ্যাট্রিবিউট ও লেখা আপডেট করে।
// নোড বদলে ফেললে দ্রুত চাপার সময় ক্লিক হারায়, অ্যানিমেশন ও ফোকাসও নষ্ট হয়।
function sync(a, b) {
  if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) return a.replaceWith(b);
  if (a.nodeType === Node.TEXT_NODE) {
    if (a.data !== b.data) a.data = b.data;
    return;
  }
  if (a.childNodes.length !== b.childNodes.length) return a.replaceWith(b);
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
  for (const { name, value } of b.attributes) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  const next = [...b.childNodes];
  [...a.childNodes].forEach((child, i) => sync(child, next[i]));
}
function patch(el, html) {
  const next = el.cloneNode(false);
  next.innerHTML = html;
  if (el.childNodes.length === next.childNodes.length) sync(el, next);
  else el.replaceChildren(...next.childNodes);
}

function drawDay() {
  const d = state.day;
  const isToday = d.date === d.today;
  $('.date').textContent = fmtDate(d.date, { weekday: 'long', day: 'numeric', month: 'long' });
  $('[data-go="1"]').disabled = isToday;
  $('.now').disabled = isToday;
  $('[data-tab=day]').textContent = isToday ? 'আজকের আমল' : 'এ দিনের আমল';
  patch($('.windows'), windows(d.counts));
  patch($('.score'), compare(d));
  if (state.tab !== 'day') return;
  patch($('.view'), `<div class="band soft">${sheet(d.counts)}</div>`);
  const times = $('#times');
  if (document.activeElement !== times) times.value = bn(d.counts[zikrKey] || 0).replace(/,/g, '');
}

async function openDay(date = '') {
  const page = $('.track');
  flush();
  await queue;
  const day = await api('GET', `day?date=${date}`);
  if (page !== $('.track') || !page) return; // এর মধ্যে অন্য পাতায় চলে গেছে
  state.day = day;
  state.month = day.date.slice(0, 7);
  drawTab();
}

/* ---------- হিসাব ও ক্যালেন্ডার ---------- */
const prayed = (d) => inGroup('salah').filter((i) => d?.counts[i.key]).length;
async function loadYears(...years) {
  const parts = await Promise.all([...new Set(years)].map((y) => api('GET', `history?year=${y}`)));
  return Object.assign({}, ...parts.map((p) => p.days));
}

// আজ এখনো পূর্ণ না হলে গতকাল থেকে গোনা; ওজরের দিনে ধারা ভাঙে না
async function streak(days) {
  let date = state.day.today;
  let year = date.slice(0, 4);
  let n = 0;
  if (prayed(days[date]) < 5 && !days[date]?.counts.excuse) date = addDays(date, -1);
  for (;; date = addDays(date, -1)) {
    if (date.slice(0, 4) !== year) {
      year = date.slice(0, 4);
      Object.assign(days, await loadYears(year));
    }
    if (prayed(days[date]) === 5) n++;
    else if (!days[date]?.counts.excuse) return n;
  }
}

function stat(from, to, days) {
  const list = Object.entries(days).filter(([d]) => d >= from && d <= to).map(([, d]) => d);
  const total = ((Date.parse(to) - Date.parse(from)) / DAY + 1) * 5 - sum(list, (d) => (d.counts.excuse ? 5 - prayed(d) : 0));
  const level = (n) => bn(sum(list, (d) => inGroup('salah').filter((i) => d.counts[i.key] === n).length));
  const add = (group) => sum(list, (d) => sum(inGroup(group), (i) => d.counts[i.key] || 0));
  return [`<b>${bn(sum(list, prayed))}</b> / ${bn(total)}`, level(2), level(1), level(3), bn(add('sunnah')), bn(add('tahajjud')),
    bn(add('quran')), bn(add('zikr')), hours(add('study')), bn(sum(list, (d) => d.points))];
}
const STATS = ['পাঁচ ওয়াক্ত', 'জামাতে', 'একা', 'কাজা', 'সুন্নত', 'তাহাজ্জুদ', 'কুরআন, পৃষ্ঠা', 'যিকির, বার', 'পড়াশোনা', 'মোট পয়েন্ট'];

async function statsView() {
  const { date, today } = state.day;
  const year = date.slice(0, 4);
  const sat = saturday(date);
  const fri = addDays(sat, 6);
  const days = await loadYears(year, sat.slice(0, 4), fri.slice(0, 4), today.slice(0, 4));
  const last = new Date(Date.UTC(year, date.slice(5, 7), 0)).toISOString().slice(0, 10);
  const short = (d) => fmtDate(d, { day: 'numeric', month: 'short' });
  const cols = [stat(sat, fri, days), stat(`${date.slice(0, 7)}-01`, last, days), stat(`${year}-01-01`, `${year}-12-31`, days)];
  const heads = [['সপ্তাহ', `${short(sat)} – ${short(fri)}`], ['মাস', fmtDate(date, { month: 'long' })], ['বছর', fmtDate(date, { year: 'numeric' })]];
  const n = await streak(days);
  return `<section class="band soft grow"><div class="in card"><h2>সপ্তাহ, মাস ও বছরের হিসাব</h2>${n ? `<p>টানা ${bn(n)} দিন পাঁচ ওয়াক্ত আদায় হয়েছে।</p>` : ''}
    <table class="stats"><thead><tr><td></td>${heads.map(([a, b]) => `<th scope="col">${a}<small>${b}</small></th>`).join('')}</tr></thead>
    <tbody>${STATS.map((name, i) => `<tr><th scope="row">${name}</th>${cols.map((c) => `<td>${c[i]}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>`;
}

async function calendarView() {
  const { date, today } = state.day;
  const first = `${state.month}-01`;
  const days = await loadYears(state.month.slice(0, 4));
  const length = new Date(Date.UTC(state.month.slice(0, 4), state.month.slice(5), 0)).getUTCDate();
  const cells = Array.from({ length }, (_, i) => {
    const k = addDays(first, i);
    const n = prayed(days[k]);
    return `<button data-date="${k}" class="l${n === 5 ? 3 : n > 2 ? 2 : n ? 1 : 0}" ${k > today ? 'disabled' : ''} ${k === date ? 'aria-current="date"' : ''}>${bn(i + 1)}<small>${n ? `${bn(n)}/${bn(5)}` : days[k]?.counts.excuse ? 'ওজর' : '&nbsp;'}</small></button>`;
  });
  return `<section class="band soft grow"><div class="in card"><div class="row sp"><h2>${fmtDate(first, { month: 'long', year: 'numeric' })}</h2>
      <div class="row"><button data-month="-1" aria-label="আগের মাস">‹</button><button data-month="1" aria-label="পরের মাস" ${state.month >= today.slice(0, 7) ? 'disabled' : ''}>›</button></div></div>
    <div class="cal">${['শনি', 'রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহ', 'শুক্র'].map((x) => `<span>${x}</span>`).join('')}${'<i></i>'.repeat((new Date(first).getUTCDay() + 1) % 7)}${cells.join('')}</div>
    <p class="mute" style="margin-top:.9rem">যেকোনো দিনে চাপ দিলে সেই দিনের হিসাব খুলবে। রং যত গাঢ়, তত বেশি ওয়াক্ত আদায়।</p></div></section>`;
}

let tabCall = 0;
async function drawTab() {
  const call = ++tabCall;
  document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === state.tab));
  drawDay();
  if (state.tab === 'day') return;
  flush();
  await queue;
  const html = await (state.tab === 'stats' ? statsView() : calendarView());
  const view = $('.view');
  if (call === tabCall && view) view.innerHTML = html;
}

// ক্লিকগুলো একটার পর একটা সার্ভারে যায়; স্ক্রিন সাথে সাথে বদলায়।
// যিকির দ্রুত গোনা হয়, তাই একটু থামলে শেষ সংখ্যাটাই শুধু যায়।
let queue = Promise.resolve();
let pending = 0;
const waiting = new Map(); // key -> { timer, send }
function flush() {
  for (const { timer, send } of [...waiting.values()]) {
    clearTimeout(timer);
    send();
  }
}
addEventListener('pagehide', flush);
addEventListener('hashchange', flush);

function setCount(key, count) {
  const d = state.day;
  const item = state.ibadah.find((i) => i.key === key);
  const diff = pointsFor(item, count) - pointsFor(item, d.counts[key] || 0);
  d.counts[key] = count;
  d.points += diff;
  say('সেভ হচ্ছে…');
  drawDay();
  const old = waiting.get(key);
  if (old) clearTimeout(old.timer);
  else pending++;
  const send = () => {
    waiting.delete(key);
    queue = queue.then(() => save(d, key, d.counts[key]));
  };
  if (item.goal) waiting.set(key, { send, timer: setTimeout(send, 600) });
  else send();
}

async function save(d, key, count) {
  let next;
  let failed = false;
  try {
    next = await api('PUT', 'day', { date: d.date, key, count });
  } catch (e) {
    failed = true;
    toast(e.message);
    say('সেভ হয়নি');
  }
  pending--;
  if (!pending && !failed) say('সেভ হয়েছে');
  if (pending || state.day !== d || !$('.today')) return;
  if (failed) return void openDay(d.date).catch(() => {});
  state.day = next;
  drawDay();
}

function today() {
  state.tab = 'day';
  state.day = null;
  main.innerHTML = `<div class="track"><section class="band thead"><div class="in"><div class="row"><button data-go="-1" aria-label="আগের দিন">‹</button><h1 class="date"></h1><button data-go="1" aria-label="পরের দিন">›</button><button class="now" data-go="0">আজ</button></div>
      <div class="dayrow"><div class="windows" aria-hidden="true"></div><div class="score" aria-live="polite"></div></div></div></section>
    <div class="band tabs"><div class="in" role="tablist">${[['day', 'আজকের আমল'], ['stats', 'হিসাব'], ['cal', 'ক্যালেন্ডার']].map(([k, l]) => `<button role="tab" data-tab="${k}" aria-selected="${k === 'day'}">${l}</button>`).join('')}</div></div>
    <div class="view"></div></div>`;
  say('');
  const fail = (e) => toast(e.message);
  const el = $('.track');
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !state.day) return;
    const { key, step, set, zikr, go, tab, date, month } = b.dataset;
    if (go) return void openDay(go === '0' ? '' : addDays(state.day.date, Number(go))).catch(fail);
    if (date) {
      state.tab = 'day';
      return void openDay(date).then(() => scrollTo({ top: 0 }), fail);
    }
    if (tab) {
      state.tab = tab;
      return void drawTab().catch(fail);
    }
    if (month) {
      const first = new Date(`${state.month}-15`);
      first.setUTCMonth(first.getUTCMonth() + Number(month));
      state.month = first.toISOString().slice(0, 7);
      return void drawTab().catch(fail);
    }
    if (zikr) {
      zikrKey = zikr;
      return drawDay();
    }
    if (!key) return;
    const i = item(key);
    const now = state.day.counts[key] || 0;
    // একই বোতামে আবার চাপলে উঠে যায়
    const next = step ? Math.min(i.max, Math.max(0, now + Number(step))) : now === Number(set) ? 0 : Number(set);
    if (i.goal && now < i.goal && next >= i.goal) navigator.vibrate?.(80);
    if (next !== now) setCount(key, next);
  });
  el.addEventListener('change', (e) => {
    if (e.target.id !== 'times') return;
    const n = Number(e.target.value.replace(/[০-৯]/g, (c) => '০১২৩৪৫৬৭৮৯'.indexOf(c)));
    e.target.blur();
    if (Number.isInteger(n) && n >= 0 && n <= item(zikrKey).max) setCount(zikrKey, n);
    else drawDay();
  });
  openDay().catch(fail);
}

/* ---------- কমিউনিটি ---------- */
async function community() {
  main.innerHTML = '<div class="hub grow" aria-busy="true"></div>';
  const hub = $('.hub');
  let d;
  try {
    await queue;
    d = await api('GET', 'community');
  } catch (e) {
    hub.innerHTML = `<p class="band">${esc(e.message)}</p>`;
    return;
  }
  if (!hub.isConnected) return;
  const c = d.challenge;
  const left = Math.round((Date.parse(c.ends) - Date.parse(state.today())) / DAY);
  hub.innerHTML = `
    <section class="band thead"><div class="in challenge">
      <div><p>এই সপ্তাহের চ্যালেঞ্জ, ${left > 0 ? `আর ${bn(left)} দিন বাকি` : 'আজই শেষ দিন'}</p><h1>${esc(c.title)}</h1></div>
      <div><div class="beads" role="img" aria-label="${bn(c.days)} দিনের মধ্যে ${bn(c.mine)} দিন হয়েছে">${Array.from(
        { length: c.days }, (_, i) => `<i class="${i < c.mine ? 'lit' : ''}">${bn(i + 1)}</i>`).join('')}</div>
      <p>${c.mine >= c.days ? 'মাশাআল্লাহ, আপনি এ সপ্তাহের চ্যালেঞ্জ পূর্ণ করেছেন।' : `আপনার হয়েছে ${bn(c.mine)} দিন। <a href="#/today">আজকের আমল লিখুন</a>`}</p>
      <p>${c.active ? `${bn(c.active)} জন চেষ্টা করছেন, পূর্ণ করেছেন ${bn(c.done)} জন।` : 'এ সপ্তাহে এখনো কেউ শুরু করেননি।'}</p></div></div>
    </section>
    <div class="band soft grow"><div class="in lb"><section class="own-groups card"><h2>আমার গ্রুপ</h2>
      <p class="sub">পরিবার, বন্ধু বা মহল্লার সবাইকে নিয়ে গ্রুপ করুন। গ্রুপের ভেতরে আলাদা লিডারবোর্ড হবে।</p>
      <div class="groups">${d.groups.map((g) => `<a href="#/group/${g.id}"><span><b>${esc(g.name)}</b>${bn(g.members)} জন সদস্য</span><span>আপনার স্থান <b style="display:inline">${bn(g.place)}</b></span></a>`).join('')}</div>
      <div class="pg">
        <form id="code">${field('code', 'কোড দিয়ে যোগ দিন', `required maxlength="12" autocomplete="off" autocapitalize="characters" value="${esc(sessionStorage.invite ?? '')}"`)}
          <p class="error" role="alert"></p><button class="btn solid" type="submit">গ্রুপে যোগ দিন</button></form>
        <form id="new">${field('name', 'নতুন গ্রুপের নাম', 'required minlength="2" maxlength="40" autocomplete="off"')}
          <p class="error" role="alert"></p><button class="btn" type="submit">গ্রুপ বানান</button></form>
      </div></section>
    <section class="notices card"><h2>নোটিশ</h2>
      ${state.user.admin ? `<form id="notice"><div class="field"><label for="f-body">নতুন নোটিশ</label>
        <textarea id="f-body" name="body" rows="3" required maxlength="1000"></textarea></div>
        <p class="error" role="alert"></p><button class="btn solid" type="submit">সবাইকে জানান</button></form>` : ''}
      ${d.notices.map((n) => `<article><time class="mute" datetime="${n.date}">${fmtDate(n.date, { day: 'numeric', month: 'long' })}</time><p>${esc(n.body)}</p>
        ${state.user.admin ? `<button class="link" data-drop="${n.id}">মুছুন</button>` : ''}</article>`).join('') || '<p class="sub">এখনো কোনো নোটিশ নেই।</p>'}
    </section></div></div>`;
  hub.removeAttribute('aria-busy');
  const open = ({ id }) => (location.hash = `#/group/${id}`);
  wireForm($('#code'), async (f) => {
    const g = await api('POST', 'groups/join', f);
    sessionStorage.removeItem('invite');
    open(g);
  });
  wireForm($('#new'), async (f) => open(await api('POST', 'groups', f)));
  if (state.user.admin) {
    wireForm($('#notice'), async (f) => {
      await api('POST', 'notices', f);
      community();
    });
    $('.notices').addEventListener('click', (e) => {
      const id = Number(e.target.dataset.drop);
      if (id && confirm('নোটিশটি মুছে ফেলবেন?')) api('DELETE', 'notices', { id }).then(community, (x) => toast(x.message));
    });
  }
  if (sessionStorage.invite) $('#code').scrollIntoView({ block: 'center' });
}

async function group(id) {
  main.innerHTML = `<section class="band soft grow" id="group"><div class="in lb"><div class="card"><a class="link" href="#/community">সব গ্রুপ</a><h1></h1>${periodTabs()}<div class="list" aria-live="polite"></div></div>
    <div class="more card"></div></div></section>`;
  const el = $('#group');
  let call = 0;
  let g;
  const load = async () => {
    const mine = ++call;
    try {
      const next = await api('GET', `group?id=${id}&period=${state.period}`);
      if (mine !== call || !el.isConnected) return;
      g = next;
    } catch (e) {
      if (mine === call && el.isConnected) $('.list', el).innerHTML = `<p class="error">${esc(e.message)}</p>`;
      return;
    }
    $('h1', el).textContent = g.name;
    $('.more', el).innerHTML = `<h2>গ্রুপের কোড</h2><p class="code">${g.code}</p><p class="sub">এই কোড দিলে যে কেউ গ্রুপে যোগ দিতে পারবেন।</p>
      <div class="row" style="margin-top:1rem"><button class="btn solid" data-act="share">আমন্ত্রণ পাঠান</button><button data-act="leave">গ্রুপ ছাড়ুন</button></div>`;
    $('.list', el).innerHTML = `<ol class="board">${g.rows.map((r) =>
      boardRow(r, '', r.id ? `<br><button class="link" data-kick="${r.id}">সরান</button>` : '')).join('')}</ol>`;
  };
  wireTabs(el, load);
  el.addEventListener('click', async (e) => {
    const { act, kick } = e.target.dataset;
    try {
      if (act === 'share') {
        const url = `${location.origin}/#/invite/${g.code}`;
        const text = `Better One-এ আমাদের "${g.name}" গ্রুপে যোগ দিন। কোড: ${g.code}`;
        if (navigator.share) await navigator.share({ text, url }).catch(() => {});
        else {
          await navigator.clipboard.writeText(`${text}\n${url}`).catch(() => {
            throw new Error('কপি করা যায়নি। কোডটি নিজে লিখে পাঠান।');
          });
          toast('আমন্ত্রণ কপি হয়েছে। এখন যেখানে খুশি পাঠান।');
        }
      } else if (act === 'leave' && confirm(`"${g.name}" গ্রুপ ছেড়ে যাবেন?`)) {
        await api('DELETE', 'group/member', { group: g.id });
        location.hash = '#/community';
      } else if (kick && confirm('এই সদস্যকে গ্রুপ থেকে সরাবেন?')) {
        await api('DELETE', 'group/member', { group: g.id, member: Number(kick) });
        load();
      }
    } catch (x) {
      toast(x.message);
    }
  });
  load();
}

/* ---------- রাউটার ---------- */
const PAGES = {
  '#/': [home, 'Better One'],
  '#/join': [join, 'রেজিস্ট্রেশন', 'guest'],
  '#/login': [login, 'লগইন', 'guest'],
  '#/rank': [home, 'লিডারবোর্ড'],
  '#/today': [today, 'আমার আমল', 'user'],
  '#/community': [community, 'কমিউনিটি', 'user'],
  '#/profile': [profile, 'প্রোফাইল', 'user'],
};

function render(first) {
  const invite = /^#\/invite\/(\w{1,12})$/.exec(location.hash);
  if (invite) {
    sessionStorage.invite = invite[1].toUpperCase();
    return location.replace(state.user ? '#/community' : '#/join');
  }
  const groupId = /^#\/group\/(\d+)$/.exec(location.hash)?.[1];
  const hash = groupId ? '#/community' : PAGES[location.hash] ? location.hash : '#/';
  const [page, title, need] = groupId ? [() => group(groupId), 'গ্রুপ', 'user'] : PAGES[hash];
  if (need === 'user' && !state.user) return location.replace('#/login');
  if (need === 'guest' && state.user) return location.replace('#/today');
  const show = () => showPage(page, title, hash, first);
  if (first === true || calm.matches || !document.startViewTransition) show();
  else document.startViewTransition(show).ready.catch(() => {}); // দ্রুত পাতা বদলালে আগেরটা বাতিল হয়
}

function showPage(page, title, hash, first) {
  document.title = hash === '#/' ? title : `${title} | Better One`;
  const link = (to, label) => `<a href="${to}" ${to === hash ? 'aria-current="page"' : ''}>${label}</a>`;
  $('#nav').innerHTML = `<div class="in row sp"><div><a class="brand" href="#/">Better One</a><p id="status" role="status"></p></div>
    <nav aria-label="প্রধান মেনু">${link('#/', 'হোম')}${state.user
      ? link('#/today', 'আমার আমল') + link('#/rank', 'লিডারবোর্ড') + link('#/community', 'কমিউনিটি') + link('#/profile', 'প্রোফাইল')
      : link('#/rank', 'লিডারবোর্ড') + link('#/login', 'লগইন') + link('#/join', 'রেজিস্ট্রেশন')}</nav></div>`;
  page();
  if (first !== true) {
    scrollTo({ top: 0, behavior: 'instant' });
    main.focus({ preventScroll: true });
  }
  if (hash === '#/rank') $('#rank').scrollIntoView({ behavior: 'instant' }); // লিডারবোর্ড হোমেরই অংশ
}

$('.skip').addEventListener('click', (e) => {
  e.preventDefault();
  main.focus();
});

try {
  Object.assign(state, await api('GET', 'start'));
  addEventListener('hashchange', render);
  render(true);
} catch (e) {
  main.innerHTML = `<div class="band"><h1>পাতাটি খোলা যায়নি</h1><p class="sub">${esc(e.message)}</p></div>`;
}
