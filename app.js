import { lantern } from './lantern.js?v=45d062c31a';
import { pointsFor } from './points.js?v=45d062c31a';

const $ = (sel, el = document) => el.querySelector(sel);
const main = $('#main');
const bn = (n) => new Intl.NumberFormat('bn-BD').format(n);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmtDate = (d, opt) => new Intl.DateTimeFormat('bn-BD', { timeZone: 'UTC', ...opt }).format(new Date(d));

const dhaka = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit' });
const state = {
  today: () => dhaka.format(new Date()),
  user: null, ibadah: [], districts: [], day: null, period: 'week', district: '' };
const FULL_LIGHT = 10; // এত পয়েন্টে ফানুস পুরো জ্বলে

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
const stub = (value, label = 'পয়েন্ট') => `<span class="stub"><b>${value}</b><span>${label}</span></span>`;
const inGroup = (group) => state.ibadah.filter((i) => i.group === group);

function salahBlock(counts) {
  const five = inGroup('salah');
  const together = five.filter((i) => counts[i.key] === 2).length;
  return `<section class="block"><header><h2>নামাজ</h2><span>${bn(five.filter((i) => counts[i.key]).length)} ওয়াক্ত আদায়, ${bn(together)} জামাতে</span></header>
    <div class="salah">${five.map((i) => `<div><span class="sky" data-sky="${i.key}"></span><span class="name">${i.name}</span>
      <span class="pick" role="group" aria-label="${i.name}">${i.levels.map((l, n) => `<button data-key="${i.key}" data-set="${n + 1}" aria-pressed="${counts[i.key] === n + 1}">${l.name}</button>`).join('')}</span></div>`).join('')}</div></section>`;
}

let zikrKey = 'subhanallah';
function zikrBlock(counts) {
  const list = inGroup('zikr');
  const z = list.find((i) => i.key === zikrKey) ?? list[0];
  const n = counts[z.key] || 0;
  return `<section class="block"><header><h2>যিকির</h2><span>আজ মোট ${bn(sum(list, (i) => counts[i.key] || 0))} বার</span></header>
    <div class="zikr"><div class="names" role="group" aria-label="কোন যিকির">${list.map((i) => {
      const k = counts[i.key] || 0;
      return `<button data-zikr="${i.key}" aria-pressed="${i === z}"><span>${i.name}</span><span class="${k >= i.goal ? 'full' : ''}">${k >= i.goal ? '✓ ' : ''}${bn(k)} / ${bn(i.goal)}</span></button>`;
    }).join('')}</div>
    <div class="count"><button class="tap" data-key="${z.key}" data-step="1" aria-label="${z.name}, একবার গুনুন"><span>${z.name}</span><b>${bn(n)}</b><span>${n >= z.goal ? 'লক্ষ্য পূর্ণ হয়েছে' : 'প্রতিবার পড়ে এখানে চাপুন'}</span></button>
      <div class="meter"><i style="--p:${Math.min(1, n / z.goal)}"></i></div>
      <div class="more"><button data-key="${z.key}" data-step="-1" ${n ? '' : 'disabled'}>একটি কমান</button><button data-key="${z.key}" data-step="10">+${bn(10)}</button><button data-key="${z.key}" data-step="${z.goal}">+${bn(z.goal)}</button></div></div></div></section>`;
}

function otherBlock(counts) {
  const cards = state.ibadah.filter((i) => !i.group).map((i) => {
    const n = counts[i.key] || 0;
    const head = `<span><span class="name">${i.name}</span><span class="note">${i.note ?? ''}</span></span>`;
    if (i.max > 1)
      return `<div class="ticket ${n ? 'on' : ''}"><div class="body">${head}
        <span class="stepper">
          <button data-key="${i.key}" data-step="-1" aria-label="${i.name} একটি কমান" ${n ? '' : 'disabled'}>−</button>
          <output>${bn(n)}</output>
          <button data-key="${i.key}" data-step="1" aria-label="${i.name} একটি বাড়ান" ${n < i.max ? '' : 'disabled'}>+</button>
        </span></div>${stub(bn((n || 1) * i.points))}</div>`;
    return `<button class="ticket ${n ? 'on' : ''}" data-key="${i.key}" data-set="1" aria-pressed="${!!n}">
      <span class="body">${head}<span class="state">${n ? '✓ আদায় হয়েছে' : 'আদায় হলে চাপুন'}</span></span>${stub(bn(i.points))}</button>`;
  });
  return `<section class="block"><header><h2>অন্যান্য আমল</h2></header><div class="tickets">${cards.join('')}</div></section>`;
}
const sheet = (counts) => salahBlock(counts) + zikrBlock(counts) + otherBlock(counts);

/* ---------- র‍্যাঙ্কিং ---------- */
const boardRow = (r, cls = '', tail = '') => `<li class="${r.place <= 3 && r.points ? 'top' : ''} ${r.me ? 'me' : ''} ${cls}">
  <span class="place">${bn(r.place)}</span>
  <span class="who"><span>${r.name ? esc(r.name) : 'নাম প্রকাশে অনিচ্ছুক'}${r.me ? ' (আপনি)' : ''}</span>${
    r.district ? `<small>${esc(r.district)}</small>` : ''}${tail}</span>
  <span class="pts">${bn(r.points)}<small>পয়েন্ট</small></span></li>`;
const periodTabs = () => `<div class="tabs" role="group" aria-label="সময়সীমা">${PERIODS.map(
  ([k, l]) => `<button data-period="${k}" aria-pressed="${k === state.period}">${l}</button>`).join('')}</div>`;
function wireTabs(el, load) {
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-period]');
    if (!b) return;
    state.period = b.dataset.period;
    el.querySelectorAll('[data-period]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    load();
  });
}
const PERIODS = [['week', 'এই সপ্তাহ'], ['month', 'এই মাস'], ['all', 'সব সময়']];

function rankSection() {
  return `<section class="rank" id="rank"><div class="rank-in">
    <div class="intro-text"><h1>র‍্যাঙ্কিং</h1>
      <p class="sub">ভালো কাজে একে অন্যকে এগিয়ে নেওয়ার জন্য। সপ্তাহের হিসাব শুরু হয় শনিবার।</p>
      <div class="filters">
        ${periodTabs()}
        <select aria-label="জেলা"><option value="">সব জেলা</option>${state.districts
          .map((d) => `<option ${d === state.district ? 'selected' : ''}>${d}</option>`)
          .join('')}</select>
      </div>
    </div><div class="list" aria-live="polite"></div></div></section>`;
}

// সেরা তিনজনের ফানুস; প্রথমজনের তুলনায় পয়েন্ট যত, আলো তত
const podium = (rows) => `<ol class="podium">${Array.from({ length: 3 }, (_, i) => {
  const r = rows[i];
  const lit = r && rows[0].points ? Math.max(0.35, r.points / rows[0].points) : 0;
  return `<li class="${r ? '' : 'free'} ${r?.me ? 'me' : ''}" style="--lit:${lit}"><div class="hang">${lantern()}<span class="place">${bn(r?.place ?? i + 1)}</span></div>
    <span class="who">${r ? `${r.name ? esc(r.name) : 'নাম প্রকাশে অনিচ্ছুক'}${r.me ? ' (আপনি)' : ''}` : 'এখনো খালি'}</span>
    ${r ? `<span class="low"><span>${esc(r.district || '')}</span><span><b>${bn(r.points)}</b> পয়েন্ট</span></span>` : ''}</li>`;
}).join('')}</ol>`;

let rankCall = 0;
const rankSeen = new Map(); // আগে দেখা তালিকা সাথে সাথে আসে, নতুনটা পেছনে লোড হয়
async function loadRank() {
  const call = ++rankCall;
  const box = $('#rank .list');
  const path = `rank?period=${state.period}&district=${encodeURIComponent(state.district)}`;
  const seenKey = `${state.user?.phone ?? ''}|${path}`;
  const draw = (rows) => {
    const rest = rows.slice(3).map((r, i) => boardRow(r, i === 47 ? 'gap' : '')).join('');
    box.innerHTML = podium(rows) + (rest && `<ol class="board">${rest}</ol>`)
      + (rows.length ? '' : '<p class="none">এখনো কোনো পয়েন্ট জমা হয়নি। আপনার একটি আমল দিয়েই প্রথম ফানুসটি জ্বলুক।</p>');
  };
  const seen = rankSeen.get(seenKey);
  if (seen) draw(seen);
  try {
    const { rows } = await api('GET', path);
    rankSeen.set(seenKey, rows);
    if (call !== rankCall || !box) return;
    if (JSON.stringify(rows) !== JSON.stringify(seen)) draw(rows);
  } catch (e) {
    if (call === rankCall && box) box.innerHTML = `<div class="board empty">${esc(e.message)}</div>`;
  }
}

function wireRank() {
  const el = $('#rank');
  wireTabs(el, loadRank);
  $('select', el).addEventListener('change', (e) => {
    state.district = e.target.value;
    loadRank();
  });
  loadRank();
}

/* ---------- পাতা ---------- */
function home() {
  main.innerHTML = `<div class="home">
    <div class="scene" role="img" aria-label="নদীর পাড়ে মসজিদ, পাশে নৌকা"></div>
    <div class="intro"><h1>প্রতিদিনের আমলের সহজ হিসাব</h1>
      <p>নামাজ, যিকির, রোজা আর সৎ কাজ। আদায় করে একটা চাপ দিন, হিসাব থেকে যাবে।</p>
      <a class="btn solid" href="${state.user ? '#/today' : '#/join'}">${state.user ? 'আজকের আমল লিখুন' : 'শুরু করুন'}</a></div></div>`;
}

const rankPage = () => {
  main.innerHTML = rankSection();
  wireRank();
};

const field = (name, label, attrs = '', hint = '', cls = '') => `<div class="field ${cls}">
  <label for="f-${name}">${label}</label><input id="f-${name}" name="${name}" ${attrs} ${hint ? `aria-describedby="h-${name}"` : ''}>
  ${hint ? `<small id="h-${name}">${hint}</small>` : ''}</div>`;

function profileFields(u) {
  const v = (k) => `value="${esc(u[k])}"`;
  return `
    ${field('name', 'নাম', `${v('name')} required minlength="2" maxlength="60" autocomplete="name"`)}
    ${field('phone', 'ফোন নম্বর', `${v('phone')} readonly`, 'নম্বর দিয়ে লগইন হয়, তাই এটি বদলানো যায় না।')}
    ${field('email', 'ইমেইল (ঐচ্ছিক)', `${v('email')} type="email" maxlength="120" autocomplete="email"`)}
    <div class="field"><label for="f-district">জেলা (ঐচ্ছিক)</label><select id="f-district" name="district">
      <option value="">বেছে নিন</option>${state.districts.map((d) => `<option ${d === u.district ? 'selected' : ''}>${d}</option>`).join('')}</select></div>
    ${field('address', 'ঠিকানা (ঐচ্ছিক)', `${v('address')} maxlength="200" autocomplete="street-address" placeholder="এলাকা, থানা বা উপজেলা"`, '', 'full')}`;
}
const hideBox = (u) => `<label class="check full"><input type="checkbox" name="hidden" ${u?.hidden ? 'checked' : ''}>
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

function join() {
  main.innerHTML = `<div class="panel narrow"><h1>শুরু করুন</h1>
    <form>
      ${field('name', 'নাম', 'required minlength="2" maxlength="60" autocomplete="name"')}
      ${field('phone', 'ফোন নম্বর', 'type="tel" required autocomplete="tel" placeholder="01712345678"')}
      ${field('password', 'পাসওয়ার্ড', 'type="password" required minlength="8" maxlength="200" autocomplete="new-password"', 'অন্তত ৮ অক্ষর। পরে ফোন নম্বর আর এটি দিয়ে লগইন করবেন।')}
      ${hideBox()}
      <p class="error" role="alert"></p>
      <button class="btn solid" type="submit">যোগ দিন</button></form>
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
  $('.hint').hidden = !!d.all;
  patch($('.sheet'), sheet(d.counts));
}

async function openDay(date = '') {
  const page = $('.today');
  flush();
  await queue;
  const day = await api('GET', `day?date=${date}`);
  if (page !== $('.today') || !page) return; // এর মধ্যে অন্য পাতায় চলে গেছে
  state.day = day;
  drawDay();
}

const calm = matchMedia('(prefers-reduced-motion: reduce)');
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
  d.days.find((x) => x.date === d.date).points += diff;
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
  }
  pending--;
  if (pending || state.day !== d || !$('.today')) return;
  if (failed) return void openDay(d.date).catch(() => {});
  state.day = next;
  drawDay();
}

function today() {
  main.innerHTML = `<div class="today"><aside class="side"><div class="hang">${lantern()}</div>
      <div class="sum"><p class="score">০</p><p class="unit">আজকের পয়েন্ট</p><dl class="facts"></dl></div></aside>
    <div><h1>আজকের আমল</h1><p class="hint" hidden>যে আমল আদায় করেছেন, সেটিতে চাপুন। পয়েন্ট নিজে থেকেই জমবে।</p><div class="days" role="group" aria-label="দিন বেছে নিন"></div><div class="sheet"></div></div></div>`;
  $('.side .lantern').style.setProperty('--lit', 0);
  const fail = (e) => toast(e.message);
  $('.today').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !state.day) return;
    if (b.dataset.date) return void openDay(b.dataset.date).catch(fail);
    const { key, step, set, zikr } = b.dataset;
    if (zikr) {
      zikrKey = zikr;
      return drawDay();
    }
    if (!key) return;
    const item = state.ibadah.find((i) => i.key === key);
    const now = state.day.counts[key] || 0;
    // একই বোতামে আবার চাপলে উঠে যায়
    const next = step ? Math.min(item.max, Math.max(0, now + Number(step))) : now === Number(set) ? 0 : Number(set);
    if (item.goal && now < item.goal && next >= item.goal) navigator.vibrate?.(80);
    if (next !== now) setCount(key, next);
  });
  openDay().catch(fail);
}

/* ---------- কমিউনিটি ---------- */
async function community() {
  main.innerHTML = `<div class="commons"><h1>কমিউনিটি</h1><div class="hub" aria-busy="true"></div></div>`;
  const hub = $('.hub');
  let d;
  try {
    d = await api('GET', 'community');
  } catch (e) {
    hub.innerHTML = `<p class="sub">${esc(e.message)}</p>`;
    return;
  }
  if (!hub.isConnected) return;
  const c = d.challenge;
  const left = Math.round((Date.parse(c.ends) - Date.parse(state.today())) / 864e5);
  hub.innerHTML = `
    <section class="challenge">
      <div><p>এই সপ্তাহের চ্যালেঞ্জ, ${left > 0 ? `আর ${bn(left)} দিন বাকি` : 'আজই শেষ দিন'}</p><h2>${esc(c.title)}</h2></div>
      <div><div class="beads" role="img" aria-label="${bn(c.days)} দিনের মধ্যে ${bn(c.mine)} দিন হয়েছে">${Array.from(
        { length: c.days }, (_, i) => `<i class="${i < c.mine ? 'lit' : ''}">${bn(i + 1)}</i>`).join('')}</div>
      <p>${c.mine >= c.days ? 'মাশাআল্লাহ, আপনি এ সপ্তাহের চ্যালেঞ্জ পূর্ণ করেছেন।' : `আপনার হয়েছে ${bn(c.mine)} দিন। <a href="#/today">আজকের হিসাব লিখুন</a>`}</p>
      <p>${c.active ? `${bn(c.active)} জন চেষ্টা করছেন, পূর্ণ করেছেন ${bn(c.done)} জন।` : 'এ সপ্তাহে এখনো কেউ শুরু করেননি।'}</p></div>
    </section>
    <section><h2>আমার গ্রুপ</h2>
      <p class="sub">পরিবার, বন্ধু বা মহল্লার সবাইকে নিয়ে গ্রুপ করুন। গ্রুপের ভেতরে আলাদা র‍্যাঙ্কিং হবে।</p>
      <div class="groups">${d.groups.map((g) => `<a class="ticket" href="#/group/${g.id}">
        <span class="body"><span class="name">${esc(g.name)}</span><span>${bn(g.members)} জন সদস্য</span></span>
        ${stub(bn(g.place), 'আপনার স্থান')}</a>`).join('')}</div>
      <div class="pair">
        <form id="code">${field('code', 'কোড দিয়ে যোগ দিন', `required maxlength="12" autocomplete="off" autocapitalize="characters" value="${esc(sessionStorage.invite ?? '')}"`)}
          <p class="error" role="alert"></p><button class="btn solid" type="submit">গ্রুপে যোগ দিন</button></form>
        <form id="new">${field('name', 'নতুন গ্রুপের নাম', 'required minlength="2" maxlength="40" autocomplete="off"')}
          <p class="error" role="alert"></p><button class="btn" type="submit">গ্রুপ বানান</button></form>
      </div></section>
    <section class="notices"><h2>নোটিশ</h2>
      ${state.user.admin ? `<form id="notice"><div class="field"><label for="f-body">নতুন নোটিশ</label>
        <textarea id="f-body" name="body" rows="3" required maxlength="1000"></textarea></div>
        <p class="error" role="alert"></p><button class="btn solid" type="submit">সবাইকে জানান</button></form>` : ''}
      ${d.notices.map((n) => `<article><time datetime="${n.date}">${fmtDate(n.date, { day: 'numeric', month: 'long' })}</time><p>${esc(n.body)}</p>
        ${state.user.admin ? `<button class="link" data-drop="${n.id}">মুছুন</button>` : ''}</article>`).join('') || '<p class="sub">এখনো কোনো নোটিশ নেই।</p>'}
    </section>`;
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
  main.innerHTML = `<section class="rank" id="group"><div class="rank-in">
    <div><a class="link" href="#/community">সব গ্রুপ</a><h1></h1><div class="more"></div><div class="filters">${periodTabs()}</div></div>
    <div class="list" aria-live="polite"></div></div></section>`;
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
      if (mine === call && el.isConnected) $('.list', el).innerHTML = `<div class="board empty">${esc(e.message)}</div>`;
      return;
    }
    $('h1', el).textContent = g.name;
    $('.more', el).innerHTML = `<p>গ্রুপের কোড</p><p class="code">${g.code}</p>
      <div class="acts"><button class="btn" data-act="share">আমন্ত্রণ পাঠান</button><button class="link" data-act="leave">গ্রুপ ছাড়ুন</button></div>`;
    $('.list', el).innerHTML = `<ol class="board">${g.rows.map((r) =>
      boardRow(r, '', r.id ? `<button class="link" data-kick="${r.id}">সরান</button>` : '')).join('')}</ol>`;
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
  '#/join': [join, 'যোগ দিন', 'guest'],
  '#/login': [login, 'লগইন', 'guest'],
  '#/rank': [rankPage, 'র‍্যাঙ্কিং'],
  '#/today': [today, 'আজকের আমল', 'user'],
  '#/community': [community, 'কমিউনিটি', 'user'],
  '#/profile': [profile, 'আমার তথ্য', 'user'],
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
  $('#nav').innerHTML = `<div class="top"><a class="brand" href="#/"><img src="./icon.svg" alt="">Better One</a>
      <time datetime="${state.today()}">${fmtDate(state.today(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</time></div>
    <div class="strip"><nav aria-label="প্রধান মেনু">${state.user
      ? link('#/today', 'আজ') + link('#/community', 'কমিউনিটি') + link('#/rank', 'র‍্যাঙ্কিং') + link('#/profile', 'প্রোফাইল')
      : link('#/', 'হোম') + link('#/rank', 'র‍্যাঙ্কিং') + link('#/login', 'লগইন') + link('#/join', 'যোগ দিন')}</nav></div>`;
  $('#foot').innerHTML = `<div class="row"><span>Better One</span><span>দিনের হিসাব ঢাকার সময় অনুযায়ী</span></div>`;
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
