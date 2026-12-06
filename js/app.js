// Lightfoot reader: one book at a time as one plain text, the way the
// translation is printed. Numbers can be shown with a switch.

import { db } from './db.js';
import { sync } from './sync.js';

const $ = (s) => document.querySelector(s);
const DEFAULT_REPO = 'harold-rss/Lightfoot-Translation';
const SIZES = [0.95, 1.05, 1.15, 1.28, 1.42, 1.6];

const st = {
  cfg: null,       // {repo, token}
  books: [],       // index.json books that are on this phone
  file: null,      // current book file, e.g. "01-genesis"
  syncing: false,
};

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (t) => esc(t).replace(/\[\^(\d+)\]/g, '<sup class="fn" data-n="$1">$1</sup>');

function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.add('hidden'), ms);
}

function show(id) {
  for (const s of ['#reader', '#names', '#setup']) $(s).classList.toggle('hidden', s !== id);
  $('#bar').classList.toggle('hidden', id === '#setup');
  $('#bar').classList.remove('away');
}

async function file(name) {
  const f = await db.get('files', name);
  return f ? f.text : null;
}

// ---------- sheets ----------
function openSheet(id) {
  closeSheets();
  $('#scrim').classList.remove('hidden');
  $(id).classList.remove('hidden');
  $(id).scrollTop = 0;
}
function closeSheets() {
  document.querySelectorAll('.sheet').forEach((s) => s.classList.add('hidden'));
  $('#scrim').classList.add('hidden');
}

// ---------- reading ----------
function bookHTML(d) {
  let h = `<header class="book-head"><div class="eyebrow">${esc(d.name)}</div><h1>${esc(d.english)}</h1>`
    + (d.page ? `<p class="meaning">${esc(d.page)}</p>` : '') + '</header><div class="text"><p>';
  let lastC = null;
  d.verses.forEach((v, i) => {
    v.s.forEach((s, k) => {
      if (s.p) h += '</p>' + (s.l ? `<div class="speaker">${esc(s.l)}</div>` : '') + '<p>';
      let num = '';
      if (k === 0) {
        num = v.c !== lastC ? `<b class="cn">${esc(v.c)}</b>` : `<sup class="vn">${esc(v.v)}</sup>`;
        lastC = v.c;
      }
      h += `<span class="v" data-i="${i}" data-c="${esc(v.c)}">${num}${fmt(s.t)}</span> `;
    });
  });
  h += '</p></div>';
  h = h.replace(/<p>\s*<\/p>/g, '');
  if (d.notes.length) {
    h += '<section class="notes"><h2>Notes</h2><ol>' + d.notes.map((n, i) => {
      const m = n.match(/^([^:]+ \d+:\d+(?:[-–]\d+)?): (.*)$/s);
      return `<li id="note-${i + 1}">${m ? `<b>${esc(m[1])}</b> ${esc(m[2])}` : esc(n)}</li>`;
    }).join('') + '</ol></section>';
  }
  const at = st.books.findIndex((b) => b.file === d.file);
  const prev = st.books[at - 1];
  const next = st.books[at + 1];
  h += '<nav class="nav">'
    + (prev ? `<button class="prev" data-book="${prev.file}"><small>Back</small>${esc(prev.english)}</button>` : '')
    + (next ? `<button class="next" data-book="${next.file}"><small>Next</small>${esc(next.english)}</button>` : '')
    + '</nav>';
  return h;
}

let current = null; // parsed book JSON

async function openBook(name, place = null) {
  const text = await file(`${name}.json`);
  if (!text) return false;
  current = JSON.parse(text);
  st.file = name;
  $('#reader').innerHTML = bookHTML(current);
  $('#bar-title').textContent = current.english;
  show('#reader');
  await db.meta.set('book', name);
  const pos = place ?? ((await db.meta.get('places')) || {})[name] ?? null;
  if (pos == null || pos === 0) window.scrollTo(0, 0);
  else {
    const el = $(`.v[data-i="${pos}"]`);
    if (el) el.scrollIntoView({ block: 'start' });
  }
  return true;
}

// Remember the verse at the top of the screen, per book.
let saveTimer;
function rememberPlace() {
  if ($('#reader').classList.contains('hidden') || !st.file) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    const y = $('#bar').getBoundingClientRect().bottom + 6;
    let i = 0;
    if (window.scrollY > 40) {
      const el = document.elementFromPoint(window.innerWidth / 2, y + 10)?.closest('.v')
        || [...document.querySelectorAll('.v')].find((v) => v.getBoundingClientRect().bottom > y);
      i = el ? Number(el.dataset.i) : 0;
    }
    const places = (await db.meta.get('places')) || {};
    places[st.file] = i;
    await db.meta.set('places', places);
  }, 400);
}

// The bar slides away while reading down, back when scrolling up.
let lastY = 0;
window.addEventListener('scroll', () => {
  const y = window.scrollY;
  const bar = $('#bar');
  if (y > lastY + 6 && y > 120) bar.classList.add('away');
  else if (y < lastY - 6 || y < 60) bar.classList.remove('away');
  lastY = y;
  rememberPlace();
}, { passive: true });

$('#reader').addEventListener('click', (e) => {
  const fn = e.target.closest('.fn');
  if (fn) {
    const n = Number(fn.dataset.n);
    const note = current.notes[n - 1] || '';
    const m = note.match(/^([^:]+ \d+:\d+(?:[-–]\d+)?): (.*)$/s);
    $('#note-ref').textContent = m ? m[1] : `Note ${n}`;
    $('#note-text').textContent = m ? m[2] : note;
    openSheet('#note-sheet');
    return;
  }
  const nav = e.target.closest('[data-book]');
  if (nav) { openBook(nav.dataset.book, 0); return; }
  if (!e.target.closest('a, button')) $('#bar').classList.remove('away');
});

// ---------- books ----------
function fillBooks() {
  $('#books-list').innerHTML = st.books.map((b) => `<li><button data-book="${b.file}" class="${b.file === st.file ? 'cur' : ''}">`
    + `<span class="en">${esc(b.english)}</span><span class="he">${esc(b.name)}</span></button></li>`).join('');
  $('#books-count').textContent = `${st.books.length} of 66`;
}
$('#book-btn').addEventListener('click', () => {
  fillBooks();
  openSheet('#books-sheet');
  $('#books-list .cur')?.scrollIntoView({ block: 'center' });
});
$('#books-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-book]');
  if (!b) return;
  closeSheets();
  openBook(b.dataset.book);
});

// ---------- names page ----------
function mdHTML(md) {
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>');
  const out = [];
  let list = false;
  let para = [];
  const flush = () => { if (para.length) { out.push(`<p>${inline(para.join(' '))}</p>`); para = []; } };
  for (const line of md.split('\n')) {
    const li = line.match(/^\s*[-*] (.*)/);
    if (li) { flush(); if (!list) { out.push('<ul>'); list = true; } out.push(`<li>${inline(li[1])}</li>`); continue; }
    if (list) { out.push('</ul>'); list = false; }
    const hd = line.match(/^(#{1,3}) (.*)/);
    if (hd) { flush(); out.push(`<h${hd[1].length}>${inline(hd[2])}</h${hd[1].length}>`); continue; }
    if (!line.trim()) { flush(); continue; }
    para.push(line.trim());
  }
  flush();
  if (list) out.push('</ul>');
  return out.join('');
}

async function openNames() {
  closeSheets();
  const md = await file('names.md');
  $('#names').innerHTML = '<button class="back" id="names-back">&larr; Back to reading</button>'
    + (md ? mdHTML(md) : '<p class="soft">Not synced yet.</p>');
  $('#bar-title').textContent = 'The names of God';
  show('#names');
  window.scrollTo(0, 0);
  $('#names-back').addEventListener('click', () => openBook(st.file));
}
$('#names-link').addEventListener('click', openNames);
$('#menu-names').addEventListener('click', openNames);

// ---------- menu: numbers, size ----------
async function setNums(on) {
  document.body.classList.toggle('nums', on);
  $('#nums-toggle').setAttribute('aria-checked', String(on));
  await db.meta.set('nums', on);
}
$('#nums-toggle').addEventListener('click', () => {
  const y = topVerse();
  setNums(!document.body.classList.contains('nums')).then(() => keepVerse(y));
});

let sizeAt = 2;
async function setSize(i) {
  sizeAt = Math.max(0, Math.min(SIZES.length - 1, i));
  document.documentElement.style.setProperty('--fs', `${SIZES[sizeAt]}rem`);
  await db.meta.set('size', sizeAt);
}
$('#size-down').addEventListener('click', () => { const y = topVerse(); setSize(sizeAt - 1).then(() => keepVerse(y)); });
$('#size-up').addEventListener('click', () => { const y = topVerse(); setSize(sizeAt + 1).then(() => keepVerse(y)); });

// Keep the same verse at the top when the layout changes.
function topVerse() {
  const y = $('#bar').getBoundingClientRect().bottom + 6;
  return [...document.querySelectorAll('#reader .v')].find((v) => v.getBoundingClientRect().bottom > y) || null;
}
function keepVerse(el) { if (el && window.scrollY > 40) el.scrollIntoView({ block: 'start' }); }

$('#menu-btn').addEventListener('click', async () => {
  const at = await db.meta.get('syncedAt');
  $('#sync-info').textContent = at ? `last ${new Date(at).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short' })}` : '';
  openSheet('#menu-sheet');
});
$('#scrim').addEventListener('click', closeSheets);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheets(); });

// ---------- sync ----------
async function loadIndex() {
  const text = await file('index.json');
  const have = new Set((await db.all('files')).map((f) => f.name));
  st.books = text ? JSON.parse(text).books.filter((b) => have.has(`${b.file}.json`)) : [];
}

async function runSync({ quiet = false } = {}) {
  if (st.syncing || !st.cfg) return;
  st.syncing = true;
  $('#sync-btn').classList.add('spin');
  try {
    const res = await sync(st.cfg, (n, total) => { if (total > 1) toast(`Downloading ${n} of ${total}`, 60000); });
    await db.meta.set('syncedAt', Date.now());
    await loadIndex();
    const books = res.changed.filter((n) => /^\d\d-/.test(n)).length;
    if (res.changed.length || res.removed.length) {
      toast(books ? `Updated: ${books} book${books === 1 ? '' : 's'}` : 'Updated');
      if (st.file && st.books.some((b) => b.file === st.file)) {
        const y = topVerse();
        await openBook(st.file, y ? Number(y.dataset.i) : null);
      } else if (st.books.length) await openBook(st.books[0].file, 0);
    } else if (!quiet) toast('Up to date');
    return true;
  } catch (err) {
    toast(navigator.onLine === false ? 'Offline. Reading the copy on this phone.' : err.message, 4000);
    throw err;
  } finally {
    st.syncing = false;
    $('#sync-btn').classList.remove('spin');
  }
}
$('#sync-btn').addEventListener('click', () => runSync().catch(() => {}));
$('#menu-sync').addEventListener('click', () => { closeSheets(); runSync().catch(() => {}); });

// ---------- setup ----------
function openSetup(cancelable) {
  closeSheets();
  $('#repo-in').value = st.cfg?.repo || DEFAULT_REPO;
  $('#token-in').value = st.cfg?.token || '';
  $('#setup-msg').textContent = '';
  $('#setup-cancel').classList.toggle('hidden', !cancelable);
  show('#setup');
}
$('#menu-settings').addEventListener('click', () => openSetup(true));
$('#setup-cancel').addEventListener('click', () => openBook(st.file));
$('#connect-btn').addEventListener('click', async () => {
  const repo = $('#repo-in').value.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\/$/, '');
  const token = $('#token-in').value.trim();
  const msg = $('#setup-msg');
  msg.classList.remove('err');
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !token) { msg.textContent = 'Fill in both.'; msg.classList.add('err'); return; }
  st.cfg = { repo, token, apiBase: localStorage.apiBase || undefined };
  $('#connect-btn').disabled = true;
  msg.textContent = 'Connecting...';
  try {
    await runSync({ quiet: true });
    await db.meta.set('cfg', { repo, token });
    if (!st.books.length) { msg.textContent = 'Connected, but no books found yet.'; return; }
    const last = await db.meta.get('book');
    await openBook(st.books.some((b) => b.file === last) ? last : st.books[0].file);
  } catch (err) {
    msg.textContent = err.message;
    msg.classList.add('err');
  } finally {
    $('#connect-btn').disabled = false;
  }
});

// ---------- start ----------
async function start() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  const cfg = await db.meta.get('cfg');
  st.cfg = cfg ? { ...cfg, apiBase: localStorage.apiBase || undefined } : null;
  await setNums(Boolean(await db.meta.get('nums')));
  const size = await db.meta.get('size');
  await setSize(size ?? 2);
  await loadIndex();
  if (!st.cfg) { openSetup(false); return; }
  const last = await db.meta.get('book');
  if (st.books.length) await openBook(st.books.some((b) => b.file === last) ? last : st.books[0].file);
  else openSetup(false);
}
start();
