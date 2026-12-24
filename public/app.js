import { lantern } from './lantern.js';

const $ = (sel, el = document) => el.querySelector(sel);
const main = $('#main');
const bn = (n) => new Intl.NumberFormat('bn-BD').format(n);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmtDate = (d, opt) => new Intl.DateTimeFormat('bn-BD', { timeZone: 'UTC', ...opt }).format(new Date(d));

const state = { user: null, ibadah: [], districts: [], day: null, period: 'week', district: '' };
const FULL_LIGHT = 10; // এত পয়েন্টে ফানুস পুরো জ্বলে

async function api(method, path, body) {
  let res;
  try {
    res = await fetch('/api/' + path, {
      method,
      headers: body && { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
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

/* ---------- টিকিট ---------- */
const salah = () => state.ibadah.filter((i) => i.group === 'salah');
const others = () => state.ibadah.filter((i) => i.group !== 'salah');
const sum = (items, f) => items.reduce((s, i) => s + f(i), 0);
const stub = (value, label = 'পয়েন্ট') => `<span class="stub"><b>${value}</b><span>${label}</span></span>`;

// counts না দিলে শুধু পয়েন্টের তালিকা, দিলে চাপার মতো টিকিট
function tickets(counts) {
  const live = !!counts;
  const five = salah();
  const prayed = live ? five.filter((i) => counts[i.key]).length : 0;
  const total = sum(five, (i) => i.points);
  const waqts = five
    .map((i) =>
      live
        ? `<button class="waqt" data-key="${i.key}" data-id="${i.key}" aria-pressed="${!!counts[i.key]}"><i></i>${i.name}</button>`
        : `<div class="waqt"><i>${bn(i.points)}</i>${i.name}</div>`,
    )
    .join('');
  const wide = `<div class="ticket wide ${live && prayed === five.length ? 'on' : ''}">
    <div class="body"><h3>পাঁচ ওয়াক্ত নামাজ</h3><div class="waqts">${waqts}</div></div>
    ${live ? stub(bn(sum(five, (i) => (counts[i.key] ? i.points : 0))), `${bn(total)}-এর মধ্যে`) : stub(bn(total))}
  </div>`;

  const rest = others().map((i) => {
    const n = live ? counts[i.key] || 0 : 0;
    const head = `<span><span class="name">${i.name}</span><span class="note">${i.note ?? ''}</span></span>`;
    if (!live) return `<div class="ticket"><div class="body">${head}</div>${stub(bn(i.points))}</div>`;
    if (i.max > 1)
      return `<div class="ticket ${n ? 'on' : ''}"><div class="body">${head}
        <span class="stepper">
          <button data-key="${i.key}" data-step="-1" data-id="${i.key}-" aria-label="${i.name} একটি কমান" ${n ? '' : 'disabled'}>−</button>
          <output>${bn(n)}</output>
          <button data-key="${i.key}" data-step="1" data-id="${i.key}+" aria-label="${i.name} একটি বাড়ান" ${n < i.max ? '' : 'disabled'}>+</button>
        </span></div>${stub(bn((n || 1) * i.points))}</div>`;
    return `<button class="ticket ${n ? 'on' : ''}" data-key="${i.key}" data-id="${i.key}" aria-pressed="${!!n}">
      <span class="body">${head}<span class="state">${n ? '✓ আদায় হয়েছে' : 'আদায় হলে চাপুন'}</span></span>${stub(bn(i.points))}</button>`;
  });
  return `<div class="tickets">${wide}${rest.join('')}</div>`;
}

/* ---------- র‍্যাঙ্কিং ---------- */
const PERIODS = [['week', 'এই সপ্তাহ'], ['month', 'এই মাস'], ['all', 'সব সময়']];

function rankSection(tag) {
  return `<section class="rank dusk" id="rank"><div class="rank-in">
    <div class="intro"><${tag}>র‍্যাঙ্কিং</${tag}>
      <p>ভালো কাজে একে অন্যকে এগিয়ে নেওয়ার জন্য। সপ্তাহের হিসাব শুরু হয় শনিবার।</p>
      <div class="filters">
        <div class="tabs" role="group" aria-label="সময়সীমা">${PERIODS.map(
          ([k, l]) => `<button data-period="${k}" aria-pressed="${k === state.period}">${l}</button>`,
        ).join('')}</div>
        <select aria-label="জেলা"><option value="">সব জেলা</option>${state.districts
          .map((d) => `<option ${d === state.district ? 'selected' : ''}>${d}</option>`)
          .join('')}</select>
      </div>
    </div><div class="list" aria-live="polite"></div></div></section>`;
}

let rankCall = 0;
async function loadRank() {
  const call = ++rankCall;
  const box = $('#rank .list');
  try {
    const { rows } = await api('GET', `rank?period=${state.period}&district=${encodeURIComponent(state.district)}`);
    if (call !== rankCall || !box) return;
    if (!rows.length) {
      box.innerHTML = `<div class="board empty">এখানে এখনো কোনো পয়েন্ট জমা হয়নি। আপনার একটি আমল দিয়েই শুরু হোক।</div>`;
      return;
    }
    box.innerHTML = `<ol class="board">${rows
      .map((r, i) => {
        const cls = [r.place <= 3 && 'top', r.me && 'me', i === 50 && 'gap'].filter(Boolean).join(' ');
        return `<li class="${cls}"><span class="place">${bn(r.place)}</span>
          <span class="who"><span>${r.name ? esc(r.name) : 'নাম প্রকাশে অনিচ্ছুক'}${r.me ? ' (আপনি)' : ''}</span>${
            r.district ? `<small>${esc(r.district)}</small>` : ''
          }</span>
          <span class="pts">${bn(r.points)}<small>পয়েন্ট</small></span></li>`;
      })
      .join('')}</ol>`;
  } catch (e) {
    if (call === rankCall && box) box.innerHTML = `<div class="board empty">${esc(e.message)}</div>`;
  }
}

function wireRank() {
  const el = $('#rank');
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-period]');
    if (!b) return;
    state.period = b.dataset.period;
    el.querySelectorAll('[data-period]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    loadRank();
  });
  $('select', el).addEventListener('change', (e) => {
    state.district = e.target.value;
    loadRank();
  });
  loadRank();
}

/* ---------- পাতা ---------- */
function home() {
  main.innerHTML = `
    <section class="hero">
      <h1 class="wordmark"><span>ইবাদাহ</span> <span>ট্রেন্ড</span>${lantern()}</h1>
      <a class="btn" href="${state.user ? '#/today' : '#/join'}">${state.user ? 'আজকের হিসাব লিখুন' : 'কমিউনিটিতে যোগ দিন'}</a>
      <p class="lead">প্রতিদিনের নামাজ, রোজা, দান আর সৎ কাজের হিসাব রাখুন। প্রতিটি আমলে পয়েন্ট জমবে, আর সেই পয়েন্টে সাজানো হবে সবার র‍্যাঙ্কিং।</p>
    </section>
    <section class="section" id="points">
      <h2>কোন আমলে কত পয়েন্ট</h2>
      <p class="sub">আমল আদায়ের পর নিজেই টিকিটে চাপ দেবেন। ভুলে গেলে গত সাত দিনের হিসাবও লেখা যায়।</p>
      ${tickets()}
      <p class="fine">পয়েন্ট শুধু উৎসাহের জন্য। আমলের আসল প্রতিদান আল্লাহর কাছে, কোনো সংখ্যায় তার মাপ হয় না।</p>
    </section>
    ${rankSection('h2')}`;
  wireRank();
}

const rankPage = () => {
  main.innerHTML = rankSection('h1');
  wireRank();
};

const field = (name, label, attrs = '', hint = '', cls = '') => `<div class="field ${cls}">
  <label for="f-${name}">${label}</label><input id="f-${name}" name="${name}" ${attrs} ${hint ? `aria-describedby="h-${name}"` : ''}>
  ${hint ? `<small id="h-${name}">${hint}</small>` : ''}</div>`;

function profileFields(u) {
  const v = (k) => `value="${esc(u?.[k] ?? '')}"`;
  return `
    ${field('name', 'নাম', `${v('name')} required minlength="2" maxlength="60" autocomplete="name"`)}
    ${u ? field('phone', 'ফোন নম্বর', `${v('phone')} readonly`, 'নম্বর দিয়ে লগইন হয়, তাই এটি বদলানো যায় না।')
        : field('phone', 'ফোন নম্বর', 'type="tel" required autocomplete="tel" placeholder="01712345678"', 'এই নম্বর দিয়েই লগইন করবেন।')}
    ${field('email', 'ইমেইল', `${v('email')} type="email" required maxlength="120" autocomplete="email"`)}
    <div class="field"><label for="f-district">জেলা</label><select id="f-district" name="district" required>
      <option value="">বেছে নিন</option>${state.districts.map((d) => `<option ${d === u?.district ? 'selected' : ''}>${d}</option>`).join('')}</select></div>
    ${field('address', 'ঠিকানা', `${v('address')} required minlength="2" maxlength="200" autocomplete="street-address" placeholder="এলাকা, থানা বা উপজেলা"`, '', 'full')}`;
}
const hideBox = (u) => `<label class="check full"><input type="checkbox" name="hidden" ${u?.hidden ? 'checked' : ''}>
  <span>র‍্যাঙ্কিংয়ে আমার নাম গোপন রাখুন<small>না দিলে সবাই আপনার নাম ও জেলা দেখবে। ফোন, ইমেইল ও ঠিকানা কখনো দেখানো হয় না।</small></span></label>`;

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
  location.hash = '#/today';
};

function join() {
  main.innerHTML = `<div class="panel"><h1>কমিউনিটিতে যোগ দিন</h1>
    <p class="sub">একবার তথ্য দিলেই হবে। এরপর থেকে শুধু ফোন নম্বর আর পাসওয়ার্ড।</p>
    <form>${profileFields()}
      ${field('password', 'পাসওয়ার্ড', 'type="password" required minlength="8" maxlength="200" autocomplete="new-password"', 'অন্তত ৮ অক্ষর।', 'full')}
      ${hideBox()}
      <p class="error full" role="alert"></p>
      <button class="btn solid full" type="submit">যোগ দিন</button></form>
    <p class="swap">আগেই যোগ দিয়েছেন? <a href="#/login">লগইন করুন</a></p></div>`;
  wireForm($('form'), async (d) => enter(await api('POST', 'join', d)));
}

function login() {
  main.innerHTML = `<div class="panel narrow"><h1>লগইন</h1><p class="sub">আসসালামু আলাইকুম, আবার স্বাগতম।</p>
    <form>${field('phone', 'ফোন নম্বর', 'type="tel" required autocomplete="tel"')}
      ${field('password', 'পাসওয়ার্ড', 'type="password" required autocomplete="current-password"')}
      <p class="error" role="alert"></p>
      <button class="btn solid" type="submit">লগইন করুন</button></form>
    <p class="swap">নতুন এসেছেন? <a href="#/join">কমিউনিটিতে যোগ দিন</a></p></div>`;
  wireForm($('form'), async (d) => enter(await api('POST', 'login', d)));
}

function profile() {
  main.innerHTML = `<div class="panel"><h1>আমার তথ্য</h1><p class="sub">এখান থেকে আপনার তথ্য বদলাতে পারবেন।</p>
    <form id="edit">${profileFields(state.user)}${hideBox(state.user)}
      <p class="error full" role="alert"></p><button class="btn solid full" type="submit">সেভ করুন</button></form>
    <p class="swap"><button class="link" id="out">লগআউট</button></p>
    <details class="danger"><summary>অ্যাকাউন্ট মুছে ফেলা</summary>
      <form id="del">${field('password', 'নিশ্চিত করতে পাসওয়ার্ড দিন', 'type="password" required autocomplete="current-password"', 'আপনার তথ্য ও সব পয়েন্ট মুছে যাবে, আর ফেরানো যাবে না।', 'full')}
        <p class="error full" role="alert"></p><button class="btn full" type="submit">অ্যাকাউন্ট মুছে ফেলুন</button></form></details></div>`;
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

/* ---------- আজ ---------- */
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
  const place = (r) => (r ? `${bn(r.place)} নম্বর` : 'নেই');
  $('.side .lantern').style.setProperty('--lit', Math.min(1, d.points / FULL_LIGHT));
  $('.score').textContent = bn(d.points);
  $('.unit').textContent = d.date === d.today ? 'আজকের পয়েন্ট' : 'এই দিনের পয়েন্ট';
  $('.facts').innerHTML = `
    <div><dt>সপ্তাহের র‍্যাঙ্ক</dt><dd>${place(d.week)}</dd></div>
    <div><dt>মোট পয়েন্ট</dt><dd>${bn(d.all?.points ?? 0)}</dd></div>`;
  $('.today h1').textContent = fmtDate(d.date, { weekday: 'long', day: 'numeric', month: 'long' });
  patch($('.days'), d.days
    .map((x) => `<button data-date="${x.date}" data-id="${x.date}" class="${x.points ? 'has' : ''}" aria-pressed="${x.date === d.date}"
      aria-label="${fmtDate(x.date, { weekday: 'long', day: 'numeric', month: 'long' })}, ${bn(x.points)} পয়েন্ট">
      ${x.date === d.today ? 'আজ' : fmtDate(x.date, { weekday: 'short' })}<b>${fmtDate(x.date, { day: 'numeric' })}</b></button>`)
    .join(''));
  patch($('.sheet'), tickets(d.counts));
}

async function openDay(date = '') {
  const page = $('.today');
  const day = await api('GET', `day?date=${date}`);
  if (page !== $('.today') || !page) return; // এর মধ্যে অন্য পাতায় চলে গেছে
  state.day = day;
  drawDay();
}

// ক্লিকগুলো একটার পর একটা সার্ভারে যায়; স্ক্রিন সাথে সাথে বদলায়
let queue = Promise.resolve();
let pending = 0;
function setCount(key, count) {
  const d = state.day;
  const item = state.ibadah.find((i) => i.key === key);
  const diff = (count - (d.counts[key] || 0)) * item.points;
  d.counts[key] = count;
  d.points += diff;
  d.days.find((x) => x.date === d.date).points += diff;
  drawDay();
  pending++;
  queue = queue.then(async () => {
    let next;
    let failed = false;
    try {
      next = await api('PUT', 'day', { date: d.date, key, count });
    } catch (e) {
      failed = true;
      toast(e.message);
    }
    pending--;
    if (pending || state.day !== d || !$('.today')) return;
    if (failed) return openDay(d.date).catch(() => {});
    state.day = next;
    drawDay();
  });
}

function today() {
  main.innerHTML = `<div class="today"><aside class="side">${lantern()}
      <p class="score">০</p><p class="unit">আজকের পয়েন্ট</p><dl class="facts"></dl></aside>
    <div><h1>আজকের আমল</h1><div class="days" role="group" aria-label="দিন বেছে নিন"></div><div class="sheet"></div></div></div>`;
  $('.side .lantern').style.setProperty('--lit', 0);
  const fail = (e) => toast(e.message);
  $('.today').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !state.day) return;
    if (b.dataset.date) return void openDay(b.dataset.date).catch(fail);
    const { key, step } = b.dataset;
    if (!key) return;
    const now = state.day.counts[key] || 0;
    setCount(key, step ? now + Number(step) : now ? 0 : 1);
  });
  openDay().catch(fail);
}

/* ---------- রাউটার ---------- */
const PAGES = {
  '#/': [home, 'ইবাদাহ ট্রেন্ড'],
  '#/join': [join, 'যোগ দিন', 'guest'],
  '#/login': [login, 'লগইন', 'guest'],
  '#/rank': [rankPage, 'র‍্যাঙ্কিং'],
  '#/today': [today, 'আজকের আমল', 'user'],
  '#/profile': [profile, 'আমার তথ্য', 'user'],
};

function render(first) {
  const hash = PAGES[location.hash] ? location.hash : '#/';
  const [page, title, need] = PAGES[hash];
  if (need === 'user' && !state.user) return location.replace('#/login');
  if (need === 'guest' && state.user) return location.replace('#/today');
  document.title = hash === '#/' ? title : `${title} | ইবাদাহ ট্রেন্ড`;
  const link = (to, label, cls = '') => `<a class="${cls}" href="${to}" ${to === hash ? 'aria-current="page"' : ''}>${label}</a>`;
  $('#nav').innerHTML = `<nav aria-label="প্রধান মেনু">
    ${hash === '#/' ? '' : link('#/', 'ইবাদাহ ট্রেন্ড', 'brand')}
    ${state.user ? link('#/today', 'আজ', hash === '#/' ? '' : 'push') + link('#/rank', 'র‍্যাঙ্কিং') + link('#/profile', 'আমার তথ্য', hash === '#/' ? 'push' : '')
      : link('#/rank', 'র‍্যাঙ্কিং', hash === '#/' ? '' : 'push') + link('#/login', 'লগইন', hash === '#/' ? 'push' : '') + (hash === '#/' ? link('#/join', 'যোগ দিন') : '')}</nav>`;
  $('#foot').className = hash === '#/' ? 'dusk' : 'dusk slim';
  $('#foot').innerHTML = `<p class="big" aria-hidden="true">ইবাদাহ</p>
    <div class="row"><span>ইবাদাহ ট্রেন্ড</span><span>দিনের হিসাব ঢাকার সময় অনুযায়ী</span></div>`;
  page();
  if (first !== true) {
    scrollTo({ top: 0, behavior: 'instant' });
    main.focus({ preventScroll: true });
  }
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
  main.innerHTML = `<div class="panel"><h1>পাতাটি খোলা যায়নি</h1><p class="sub">${esc(e.message)}</p></div>`;
}
