// Lightfoot reader: one book at a time as one plain text, the way the
// translation is printed. Numbers can be shown with a switch.

import { db } from './db.js';
import { sync, syncExtra } from './sync.js';
import { RELEASE } from './version.js';
import { swipeToClose } from './swipe.js';

const $ = (s) => document.querySelector(s);
// The text comes from a private data repo that the translation repo's
// GitHub workflow fills; the phone never reads the translation repo itself.
const DEFAULT_REPO = 'harold-rss/Lightfoot-Translation-App-Data';
const OLD_REPO = 'harold-rss/Lightfoot-Translation'; // before 2026-12-12: ask once for the new repo and token
const SIZES = [0.95, 1.05, 1.15, 1.28, 1.42, 1.6];

const st = {
  cfg: null,       // {repo, token}
  books: [],       // index.json books that are on this phone
  file: null,      // current book file, e.g. "01-genesis"
  syncing: false,
};

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const TAG = /\{n:(\w+)\}/g;
const fmt = (t) => {
  let h = esc(t); // may hold Strong's marks (see strongMarks); they become spans at the end
  if (t.includes('{n:')) h = nameTags(h);
  else if (names.re) h = h.replace(names.re, (w) => (ONLY_IN[w] && !ONLY_IN[w].includes(st.file) ? w : `<span class="nm" data-k="${w}">${w}</span>`));
  return strongSpans(h.replace(/\[\^(\w+)\]/g, '<sup class="fn" data-n="$1">$1</sup>'));
};
// Notes are marked 1a, 1b ... 1z, 2a ... 9z: 234 per book (owner, 2026-12-17).
const noteLabel = (i) => `${Math.floor(i / 26) + 1}${String.fromCharCode(97 + (i % 26))}`;
const noteIndex = (label) => (/^\d+$/.test(label) ? Number(label) - 1 : (Number(label[0]) - 1) * 26 + label.charCodeAt(1) - 97);

// ---------- names of God (tappable in the text) ----------
// Read from names.md: every **bold** term with its meaning. Words on that page
// that are not names of God are left plain.
const NOT_NAMES = new Set(['messenger', 'Torah', 'Azazel', 'ruach', 'elohim', 'el', 'elim']);
// Elah is God only in the Aramaic chapters; elsewhere it is a man or a valley.
const ONLY_IN = { Elah: ['15-ezra', '27-daniel'] };
const names = { map: new Map(), re: null, table: {}, base: {}, af: {}, lang: 'en' }; // af lies over base while Afrikaans is read

// App first (owner, 2026-12-17): the text marks each name as {n:KEY}; names.json
// (from the translation's data/names.json) gives its name, Hebrew, meaning and
// "gloss", the English the Meanings mode shows, and "modern", the word modern
// Bibles use (the LORD). Names of God (and of other gods, lowercase) carry both
// forms; the menu's Names row picks Names or Meanings (body.names-meaning, italic).
// "a" or "an" for the word that shows next (owner, 2026-12-18): "an Elohim" but
// "a Mighty One", in both modes. Keeps the capital: "An" / "A".
// The two forms of a tagged name or word: [button off, button on]. Names of God: the name, then its meaning.
// Words (owner, 2026-12-25): off is plain English (spirit, teaching, emissary), on is the original-language word
// (ruach, torah, apostolos). A word the translation itself keeps (ruach) has its English in "gloss".
function forms(n) {
  if (!n.word) return [n.render, n.gloss || n.render];
  const both = (n.translit || n.render).split(' / '); // "kavod / doxa": Hebrew in the Old Testament, Greek in the New
  const nt = Number(st.file?.slice(0, 2)) >= 40;
  let og = both[nt ? both.length - 1 : 0];
  if (nt) og = { "mal'akh": 'angelos', "mal'akhim": 'angeloi' }[og] || og; // tagged with the Hebrew in both testaments
  if (n.render[0] !== n.render[0].toLowerCase()) og = og[0].toUpperCase() + og.slice(1);
  const kept = n.render.toLowerCase() === (n.translit || '').toLowerCase();
  return [kept ? n.gloss || n.render : n.render, og];
}
// The third form of a name of God, for the green crystal (owner, 2026-12-29): what most English Bibles print
// ("the LORD", "God"), read from "modern" in names.json. The article and the capital come from the place in the
// sentence, so the whole text is needed: "Adonai Yahweh" is "the Lord GOD", never "Lord the LORD"; called on
// ("O Yahweh", "Yahweh, hear me") it is "LORD" without "the". Returns one word per {n:KEY}, in order.
const LORDS = new Set(['YHWH', 'Yah', 'Adonai']);
const TITLES = new Set(['Shaddai', 'Elyon', 'Roi', 'Olam']); // "God Almighty" after a name, "the Almighty" alone
const NAMED = new Set(['Yireh', 'Nissi', 'Shalom', 'Tsidqenu', 'Shammah']);
// Afrikaans: "die HERE", "o HERE", "Die HERE" at the start of a sentence. "Adonai Yahweh" is "die Here HERE", with one
// "die" (2026-12-31; it said "die Here die HERE"), and called on ("Here HERE, hoe ...") there is no "die" at all.
function modernAf(t) {
  const tags = [...t.matchAll(TAG)];
  let prevEnd = -1;
  let prevKey = '';
  return tags.map((m, i) => {
    const k = m[1];
    const n = names.table[k];
    const end = m.index + m[0].length;
    const joined = prevEnd >= 0 && t.slice(prevEnd, m.index) === ' ' ? prevKey : ''; // the name right before it
    const nextJoined = tags[i + 1] && t.slice(end, tags[i + 1].index) === ' ' ? tags[i + 1][1] : '';
    prevEnd = end;
    prevKey = k;
    if (!n?.god) return '';
    let w = n.modern || n.render;
    const before = t.slice(0, m.index).replace(/<[^>]*>/g, '').replace(/\[\^\w+\]/g, '');
    const start = !before.trim() || /[.?!:;“‘"]\s*$/.test(before) || /&quot;\s*$/.test(before);
    if (LORDS.has(k)) {
      if (k !== 'Adonai' && (joined === 'Adonai' || joined === 'Yah' || /\bHere $/.test(before))) return 'HERE'; // "die Here HERE"
      if (k === 'Adonai' && joined === 'YHWH') return 'die Here';
      if (NAMED.has(nextJoined)) return 'Die HERE'; // a place or altar name: "Die HERE is Vrede"
      if (nextJoined === 'Adonai') w += ','; // Yahweh Adonai: "die HERE, die Here"
    } else if (k === 'El' && nextJoined === 'Elohim') w = 'die Magtige,'; // El Elohim Yahweh: "die Magtige, God, die HERE"
    else if (k === 'Elohim' && joined === 'El') w += ',';
    if (['Shaddai', 'Elyon'].includes(k) && !joined && !/^die /.test(w)) w = `die ${w}`; // "die Almagtige"
    if (/\b(die|o|my|ons|jou|jul|julle|u|sy|haar|hul|hulle)\s+$/i.test(before) || /\b(Ag|Asseblief),\s*$/i.test(before)) return w.replace(/^die /, '');
    if (LORDS.has(k) && calledAf(before, start, t.slice(LORDS.has(nextJoined) ? tags[i + 1].index + tags[i + 1][0].length : end))) return w.replace(/^die /, '');
    return start ? w[0].toUpperCase() + w.slice(1) : w;
  });
}
// Called on: the name opens the sentence or stands between commas, and the sentence speaks to "Jy".
function calledAf(before, start, after) {
  const said = after.split(/[.?!”]/)[0];
  return (start || /,\s*$/.test(before)) && !/\bEk,\s*$/.test(before) && /^( \{n:\w+\})?( van [^,]*)?[,!?.]/.test(after)
    && !/^, (die|wat|Hy|hy|en|’n) /.test(after)
    && (/^, (hoe|hoekom|waarom|wat|as)\b/.test(after) || /\b(Jy|Jou|Joune|asseblief|moenie|laat|hoor|luister|red|onthou|dink|gee)\b/.test(said)
      || (/,\s*$/.test(before) && /\b(Jy|Jou)\b/.test(before.split(/[.?!“]/).pop())));
}
function modernNames(t) {
  t = t.replace(MARKS, '');
  if (names.lang === 'af') return modernAf(t);
  const tags = [...t.matchAll(TAG)];
  let prevEnd = -1;
  let prevKey = '';
  return tags.map((m, i) => {
    const k = m[1];
    const n = names.table[k];
    const end = m.index + m[0].length;
    const joined = prevEnd >= 0 && t.slice(prevEnd, m.index) === ' ' ? prevKey : ''; // the name right before it
    const nextJoined = tags[i + 1] && t.slice(end, tags[i + 1].index) === ' ' ? tags[i + 1][1] : '';
    prevEnd = end;
    prevKey = k;
    if (!n?.god) return '';
    let w = n.modern || n.render;
    if (k === 'Ehyeh') return w;
    if (LORDS.has(k)) {
      w = k === 'Adonai' ? 'Lord' : 'LORD';
      if (k !== 'Adonai' && (joined === 'Adonai' || joined === 'Yah')) return 'GOD';
      if (k === 'YHWH' && nextJoined === 'Adonai') return 'GOD'; // Yahweh Adonai: "GOD the Lord"
      if (k === 'Adonai' && joined === 'YHWH') return 'the Lord';
      if (NAMED.has(nextJoined)) return 'The LORD'; // a place or altar name: "The LORD Will Provide"
    } else if (TITLES.has(k)) {
      if (k === 'Olam' && joined === 'El') return 'God'; // El Olam: "the Eternal God"
      w = w.replace(/^the /, '');
      if (joined || k === 'Roi') return w;
    } else if (k === 'El' && nextJoined === 'Olam') w = 'Eternal';
    else if (k === 'El' && nextJoined === 'Elohim') w = 'Mighty One,'; // El Elohim Yahweh: "the Mighty One, God, the LORD"
    else return k === 'Elohim' && joined === 'El' ? `${w},` : w; // God, gods, Is Peace
    const before = t.slice(0, m.index).replace(/<[^>]*>/g, '').replace(/\[\^\w+\]/g, '');
    if (/\b(the|my|your|our|his|her|their|an?|O|Oh)\s+$/i.test(before)) return w;
    if (/\b(Ah|Alas|Please),\s*$/i.test(before)) return w; // "Ah, Lord GOD!"
    const start = !before.trim() || /[.?!:;“‘"]\s*$/.test(before) || /&quot;\s*$/.test(before);
    const tail = LORDS.has(nextJoined) ? tags[i + 1].index + tags[i + 1][0].length : end;
    const after = t.slice(tail);
    // Called on: it opens the sentence, or stands between commas, and the sentence goes on to "You".
    const said = after.split(/[.?!”]/)[0];
    const called = (start || /,\s*$/.test(before)) && !/\bI,\s*$/.test(before) && /^( \{n:\w+\})?( of [^,]*)?[,!?.]/.test(after)
      && !/^, (the|who|He|he|and|a|an) /.test(after)
      && (/^, (how|why|what|will|would|if)\b/.test(after) || /\b(You|Your|please|do not|let|hear|listen|save|remember)\b/.test(said) || (/,\s*$/.test(before) && /\b(You|Your)\b/.test(before.split(/[.?!“]/).pop())));
    if (called) return w;
    return `${start ? 'The' : 'the'} ${w}`;
  });
}
const ART = /\b([Aa])n?([\s\ue000-\uf8ff]+)\{n:(\w+)\}/g;
function article(word, cap) {
  const w = word.toLowerCase();
  const an = /^(hour|honou?r|heir)/.test(w) || (/^[aeiou]/.test(w) && !/^(one|uni|use|usu|eu)/.test(w));
  return (cap ? 'A' : 'a') + (an ? 'n' : '');
}
function nameTags(h) {
  const modern = modernNames(h);
  let at = 0;
  h = h.replace(/(\{n:Ehyeh\}[\ue000-\uf8ff]*) ([\ue000-\uf8ff]*)asher([\ue000-\uf8ff]*) (?=[\ue000-\uf8ff]*\{n:Ehyeh\})/g, '$1 $2<span class="na"><span class="nh">asher</span><span class="ng">asher</span><span class="nm3">WHO</span></span>$3 ');
  h = h.replace(ART, (all, a, sp, k) => {
    const n = names.table[k];
    if (!n || (!n.god && !n.word)) return all;
    const cap = a === 'A';
    return `<span class="na${n.word ? ' nw' : ''}"><span class="nh">${article(forms(n)[0], cap)}</span><span class="ng">${article(forms(n)[1], cap)}</span>${n.word ? '' : `<span class="nm3">${article(n.modern || n.render, cap)}</span>`}</span>${sp}{n:${k}}`;
  });
  return h.replace(TAG, (all, k) => {
    const n = names.table[k];
    const mod = modern[at++];
    if (!n) return k;
    if (!n.god && !n.word) return esc(n.render);
    return `<span class="nm${n.word ? ' nw' : ''}" data-k="${k}"><span class="nh">${esc(forms(n)[0])}</span><span class="ng">${esc(forms(n)[1])}</span>${n.word ? (n.senses ? `<span class="ns"> (${esc(n.senses.join(', '))})</span>` : '') : `<span class="nm3">${esc(mod)}</span>`}</span>`;
  });
}
// The words as they show now (for copying).
function nameText(t) {
  const on = (n) => document.body.classList.contains(n.word ? 'words-meaning' : 'names-meaning');
  const green = document.body.classList.contains('names-modern');
  const modern = green ? modernNames(t) : [];
  let at = 0;
  if (green) t = t.replace(/(\{n:Ehyeh\}) asher (?=\{n:Ehyeh\})/g, '$1 WHO ');
  const wide = document.body.classList.contains('words-senses');
  const shown = (n) => (wide && n.senses ? `${forms(n)[1]} (${n.senses.join(', ')})` : green && n.god ? n.modern || n.render : forms(n)[on(n) ? 1 : 0]);
  t = t.replace(ART, (all, a, sp, k) => { const n = names.table[k]; return n ? article(shown(n), a === 'A') + sp + `{n:${k}}` : all; });
  return t.replace(TAG, (all, k) => { const n = names.table[k]; const mod = modern[at++]; return !n ? k : green && n.god ? mod : shown(n); });
}
// Two switches (owner, 2026-12-17): the blue Names button shows the names' meanings,
// the orange Words button the Hebrew and Greek words themselves (off: plain English; see forms). Saved as {names, words}.
// The Names and Words gems (owner, 2026-12-18): an octagon whose eight bevel facets meet an off-centre table, so the
// facets are uneven; three tones of one colour (--l light, --m mid, --d dark, set in css/app.css). The glare and the
// sparkle sit in one place when off (.off) and another when on (.on).
const GEM = (() => {
  const O = [[10, 1], [22, 1], [31, 10], [31, 22], [22, 31], [10, 31], [1, 22], [1, 10]];
  const I = [[11, 6], [20, 5], [26, 10.5], [25.5, 19.5], [20, 25], [12, 25.5], [6, 20], [5.5, 11.5]];
  const T = ['l', 'm', 'm', 'd', 'd', 'm', 'l', 'l'];
  const p = (pts) => pts.map((q) => q.join(',')).join(' ');
  const fill = (t) => `style="fill:var(--${t});stroke:var(--${t})" stroke-width=".35" stroke-linejoin="round"`;
  const bevels = O.map((o, i) => { const j = (i + 1) % 8; return `<polygon points="${p([o, O[j], I[j], I[i]])}" ${fill(T[i])}/>`; }).join('');
  const table = `<polygon points="${p(I)}" ${fill('m')}/>`
    + `<polygon points="${p([I[0], I[1], [15, 15]])}" ${fill('l')}/><polygon points="${p([I[7], I[0], [15, 15]])}" ${fill('l')}/>`
    + `<polygon points="${p([I[3], I[4], [16.5, 16.5]])}" ${fill('d')}/>`;
  const star = (x, y) => `<path d="M${x} ${y - 3}L${x + .8} ${y - .8}L${x + 3} ${y}L${x + .8} ${y + .8}L${x} ${y + 3}L${x - .8} ${y + .8}L${x - 3} ${y}L${x - .8} ${y - .8}Z" fill="#fff"/>`;
  return `<svg viewBox="0 0 32 32" aria-hidden="true">${bevels}${table}`
    + `<polygon points="${p(O)}" fill="none" style="stroke:var(--d)" stroke-width="1" stroke-linejoin="round"/>`
    + `<g class="off"><polygon points="8.5,10.5 15,7.5 16.5,9 10,12.5" fill="#fff"/>${star(23.5, 21)}</g>`
    + `<g class="on"><polygon points="12,2.6 20,2.2 21.5,3.8 12.5,4.6" fill="#fff"/><polygon points="25,8 27.5,10.5 26.5,11.5 24,9" fill="#fff"/>${star(9, 21.5)}</g></svg>`;
})();
// The names' crystal has two colours, green and blue (.turn): both faces are drawn, css/app.css shows half of each or one.
document.querySelectorAll('.mean-btn, .gem').forEach((el) => {
  el.innerHTML = el.classList.contains('turn') ? `<span class="face green">${GEM}</span><span class="face blue">${GEM}</span>` : GEM;
});
// Green (owner, 2026-12-29: "normal names of God, ie God, LORD") changes the same names as blue, so only one of the
// two is on at a time; both off shows the names themselves.
async function setMeanings(m) {
  if (m.modern) m.names = false;
  // Orange has three steps: English, the Hebrew or Greek word, and that word with its meanings in brackets,
  // "ruach (breath, wind, spirit)" ("senses" in names.json; owner, 2026-12-29).
  if (!m.words) m.senses = false;
  document.body.classList.toggle('words-senses', Boolean(m.senses));
  $('#words-btn').classList.toggle('all', Boolean(m.senses));
  document.querySelectorAll('#words-seg button').forEach((b, k) => b.setAttribute('aria-pressed', String(k === (m.senses ? 2 : m.words ? 1 : 0))));
  document.body.classList.toggle('names-modern', Boolean(m.modern));
  // One crystal for both (owner, 2026-12-29: "on a pivot since they're connected"): each tap turns it, half green and
  // half blue (the names themselves), green (God, the LORD), blue (the names explained).
  const face = m.modern ? 'modern' : m.names ? 'names' : '';
  const gem = $('#names-btn');
  if (gem.dataset.face !== face && motionOK()) {
    gem.animate([{ transform: 'rotateY(-100deg)' }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.3,1)' });
  }
  gem.dataset.face = face;
  gem.setAttribute('aria-label', `Names of God: ${{ '': 'Yahweh', modern: 'the LORD', names: 'explained' }[face]}. Tap to change`);
  document.querySelectorAll('#names-seg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.m === face)));
  document.body.classList.toggle('names-meaning', Boolean(m.names));
  document.body.classList.toggle('words-meaning', Boolean(m.words));
  $('#names-btn').setAttribute('aria-pressed', String(Boolean(m.names || m.modern)));
  $('#words-btn').setAttribute('aria-pressed', String(Boolean(m.words)));
  setMood();
  await db.meta.set('meanings', { names: Boolean(m.names), words: Boolean(m.words), modern: Boolean(m.modern), senses: Boolean(m.senses) });
}
const meanings = () => ({ names: document.body.classList.contains('names-meaning'), words: document.body.classList.contains('words-meaning'), modern: document.body.classList.contains('names-modern'), senses: document.body.classList.contains('words-senses') });

function parseNames(md) {
  const map = new Map();
  for (const line of md.split('\n')) {
    const li = line.match(/^\s*[-*] (.*)/);
    if (!li) continue;
    const parts = li[1].split(/\*\*(.+?)\*\*/); // text, term, text, term, text ...
    const items = [];
    for (let k = 1; k < parts.length; k += 2) {
      let rest = parts[k + 1] || '';
      let he = '';
      const hm = rest.match(/^\s*\(\*([^*]+)\*\)/);
      if (hm) { he = hm[1]; rest = rest.slice(hm[0].length); }
      const colon = /^\s*:/.test(rest);
      let def = rest.replace(/^\s*[:,]\s*/, '').replace(/\*/g, '').trim();
      // "**ruach**: wind ...; **Ruach** where it is ...": carry the meaning over.
      if (!colon && def && items.length) def = `${items[items.length - 1].def} ${parts[k]} ${def}`;
      items.push({ term: parts[k], he, def });
    }
    // "**El Elyon**, **Elyon**: ..." share one meaning.
    for (let k = items.length - 2; k >= 0; k--) if (!items[k].def) items[k].def = items[k + 1].def;
    for (const it of items) if (!NOT_NAMES.has(it.term) && !map.has(it.term)) map.set(it.term, it);
  }
  names.map = map;
  const alts = [...map.keys()].sort((a, b) => b.length - a.length).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  names.re = alts.length ? new RegExp(`(?<![\\w'’-])(${alts.join('|')})(?![\\w-])`, 'g') : null;
}
async function loadNames() {
  const md = await file('names.md');
  if (md) parseNames(md); else { names.map = new Map(); names.re = null; }
  try { names.base = JSON.parse((await file('names.json')) || '{}'); } catch { names.base = {}; }
  names.table = names.base;
  names.lang = 'en';
  await loadAf();
}
// ---------- Afrikaans (owner, 2026-12-29) ----------
// The books listed in af/index.json also exist in Afrikaans (Claude's drafts, marked as such). The menu's Language row
// shows only in those books; the choice is kept, so the next one opens in Afrikaans too.
const af = { on: false, books: new Set() };
const extra = async (name) => { const f = await db.get('extra', name); return f ? JSON.parse(f.text) : null; };
async function loadAf() {
  try {
    af.books = new Set(((await extra('af/index.json'))?.books || []).map((b) => b.file));
    const over = (await extra('af/names.json')) || {};
    names.af = Object.fromEntries(Object.entries(names.base).map(([k, n]) => [k, { ...n, ...over[k] }]));
  } catch { af.books = new Set(); }
}
const inAf = (f) => af.on && af.books.has(f);
// The menu's Language row (in the bar until 2027-01-02): only for a book that exists in Afrikaans.
function showLang() {
  $('#af-row').classList.toggle('hidden', !af.books.has(st.file));
  document.querySelectorAll('#af-seg button').forEach((b) => b.setAttribute('aria-pressed', String(Boolean(b.dataset.af) === inAf(st.file))));
}
async function bookText(f) {
  const t = inAf(f) ? (await db.get('extra', `af/${f}.json`))?.text : null;
  return t || file(`${f}.json`);
}
function nameLang(f) {
  names.lang = inAf(f) ? 'af' : 'en';
  names.table = names.lang === 'af' ? names.af : names.base;
}
async function flipAf() {
  const v = current.verses[Number(posVerse()?.dataset.i ?? 0)];
  const top = window.scrollY <= 40;
  af.on = !af.on;
  await db.meta.set('af', af.on);
  const d = JSON.parse(await bookText(st.file));
  const i = d.verses.findIndex((x) => x.c === v.c && x.v === v.v);
  clearPicks();
  await openBook(st.file, top || i < 0 ? 0 : i);
}

// ---------- Strong's: the violet crystal (owner, 2026-12-29) ----------
// strongs/NN-book.json ties places in a verse to a Hebrew or Greek word: [start, end, "H7225", parsing, level]
// (level 2 = matched by script); strongs/lexicon.json explains each number. With the crystal on every tied word is
// tappable. The places become marks in the private-use letters U+E000 up, so the names' own
// formatting still sees whole sentences; strongSpans turns them into spans.
const strong = { on: false, file: null, data: null, lex: null };
const MARKS = /[\ue000-\uf8ff]/g;
function strongMarks(t, base, key) {
  const list = strong.on && names.lang === 'en' && strong.file === st.file && strong.data?.v[key];
  if (!list) return t;
  let out = '';
  let at = 0;
  list.forEach(([a, b], k) => {
    const from = Math.max(a - base, at);
    const to = Math.min(b - base, t.length);
    if (from >= to) return;
    out += `${t.slice(at, from)}${String.fromCharCode(0xe001 + k)}${t.slice(from, to)}\ue000`;
    at = to;
  });
  return out + t.slice(at);
}
const strongSpans = (h) => h.replace(MARKS, (c) => (c === '\ue000' ? '</span>' : `<span class="sw" data-s="${c.charCodeAt(0) - 0xe001}">`));
// Read a book's places. If they do not fit the text on this phone (one was updated without the other), leave them out.
async function loadStrong(f, d) {
  strong.file = f;
  strong.data = null;
  if (!strong.on) return;
  const s = await extra(`strongs/${f}.json`);
  if (!s) return;
  let bad = 0;
  let n = 0;
  for (const v of d.verses) {
    const t = v.s.map((x) => x.t).join('');
    for (const [a, b] of s.v[`${v.c}:${v.v}`] || []) {
      n++;
      if (b > t.length || /[\p{L}]/u.test(t[a - 1] || '') || /^\s/.test(t[a] || ' ')) bad++;
    }
  }
  if (bad <= n * 0.02) strong.data = s;
}
let fetching = null; // the background download of all the Strong's files
function getStrongs() {
  fetching ||= (async () => {
    const mine = `${st.file}.json`;
    try {
      await syncExtra(st.cfg, 'strongs', ['lexicon.json', mine], async (name) => {
        if (name === mine && strong.on && !strong.data) { await redraw(); toast('Tap any word', 1600); }
      });
    } catch {
      if (strong.on && !strong.data) toast('Strong’s needs internet the first time');
    } finally { fetching = null; }
  })();
  return fetching;
}
// Draw the open book again where it stands.
async function redraw() {
  const v = topVerse();
  const i = v?.dataset.i;
  const was = keptAt;
  await loadStrong(st.file, current);
  $('#reader').innerHTML = bookHTML(current);
  listSpans();
  await paintMarks();
  showPicks();
  keptAt = was;
  if (i != null) keepVerse($(`#reader .v[data-i="${i}"]`));
}
async function setStrong(on) {
  strong.on = on;
  document.body.classList.toggle('strongs', on);
  $('#strong-btn').setAttribute('aria-pressed', String(on));
  $('#strong-toggle').setAttribute('aria-checked', String(on));
  setMood();
  await db.meta.set('strongs', on);
}
async function flipStrong() {
  await setStrong(!strong.on);
  if (!current) return;
  await redraw();
  if (strong.on && !strong.data) {
    if (names.lang === 'af') toast('Strong’s is in the English text');
    else if (await db.get('extra', `strongs/${st.file}.json`)) toast('Tap Update in the menu to match Strong’s to the text');
    else toast('Getting Strong’s...', 8000);
  }
  if (strong.data) toast('Tap any word', 1600); // nothing in the text shows it any more
  if (strong.on) getStrongs();
}
async function openStrong(el) {
  const v = current.verses[Number(el.closest('.v').dataset.i)];
  const [, , num, parse, level] = strong.data.v[`${v.c}:${v.v}`][Number(el.dataset.s)];
  strong.lex ||= await extra('strongs/lexicon.json');
  const e = strong.lex?.[num];
  if (!e) { toast(num); return; }
  const said = el.cloneNode(true);
  said.querySelectorAll('.fn').forEach((x) => x.remove());
  const shown = [...el.querySelectorAll('.nh, .ng, .nm3, .ns')].filter((x) => !x.offsetParent && getComputedStyle(x).display === 'none').map((x) => x.className);
  if (shown.length) said.querySelectorAll('.nh, .ng, .nm3, .ns').forEach((x) => { if (shown.includes(x.className)) x.remove(); });
  // H9000 and up are STEPBible's own numbers for joined-on small words ("and"), not Strong's: not shown.
  $('#sw-kind').textContent = (num[0] === 'H' ? 'Hebrew' : 'Greek') + (/^H9\d{3}/.test(num) ? '' : ` · ${num}`);
  $('#sw-said').textContent = said.textContent.trim();
  $('#sw-word').textContent = e.w;
  $('#sw-word').lang = num[0] === 'H' ? 'he' : 'el';
  $('#sw-translit').textContent = e.t;
  $('#sw-gloss').textContent = e.g;
  $('#sw-parse').textContent = (strong.data.p[parse] || '') + (level === 2 ? ' (matched by script)' : '');
  const uses = (e.r || []).slice(0, 8);
  $('#sw-uses').innerHTML = uses.length ? `<b>In this translation</b> ${uses.map(([w, n]) => `<span>${esc(w)} <i>${n}</i></span>`).join('')}` : '';
  openSheet('#strong-sheet');
}
// A tapped name: the name, its Hebrew, its meaning (names page wording where it has one).
function openName(key) {
  const n = names.table[key];
  const it = names.map.get(n ? n.render : key);
  if (!n && !it) return;
  $('#name-kind').textContent = n && n.word ? (/[\u0370-\u03ff\u1f00-\u1fff]/.test(n.hebrew) ? (/[\u05d0-\u05ea]/.test(n.hebrew) ? 'A Hebrew and Greek word' : 'A Greek word') : 'A Hebrew word') : n && n.render[0] === n.render[0].toLowerCase() ? 'A word for other gods' : 'The names of God';
  $('#name-term').textContent = n ? n.render : it.term;
  $('#name-he').textContent = n ? [n.hebrew, n.translit.toLowerCase() !== n.render.toLowerCase() ? n.translit : ''].filter(Boolean).join(' · ') : it.he;
  $('#name-gloss').textContent = n && n.gloss ? n.gloss : '';
  $('#name-modern').textContent = n && n.modern ? `Modern Bibles: ${n.modern}` : '';
  $('#name-text').textContent = it && it.def ? it.def : n ? n.meaning : '';
  openSheet('#name-sheet');
}

function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.add('hidden'), ms);
}

// Where reading starts at the top of the screen (the buttons sit along the bottom since 2026-12-28):
// just under the phone's status bar. The page's scroll padding holds the number.
const topEdge = () => parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 8;

function show(id) {
  for (const s of ['#reader', '#names', '#setup']) $(s).classList.toggle('hidden', s !== id);
  $('#bar').classList.toggle('hidden', id === '#setup');
  $('#bar').classList.remove('away');
  $('#bar-pos').classList.toggle('hidden', id !== '#reader');
  $('#rail').classList.toggle('hidden', id !== '#reader');
}

async function file(name) {
  const f = await db.get('files', name);
  return f ? f.text : null;
}

// ---------- sheets ----------
function openSheet(id) {
  const wasOpen = Boolean(history.state?.sheet);
  closeSheets();
  $('#scrim').classList.remove('hidden');
  $(id).classList.remove('hidden');
  $(id).scrollTop = 0;
  if (id === '#go-sheet') go.moved = false;
  // A sheet is a step in the phone's history, so Back closes it.
  if (wasOpen) history.replaceState({ ...history.state, sheet: id }, '');
  else { stamp(); history.pushState({ ...(history.state || {}), sheet: id }, ''); }
}
// Close a sheet without going anywhere: undo its history step.
function dismiss() {
  if (history.state?.sheet) history.back(); else closeSheets();
}

// ---------- the phone's Back button ----------
// Every place you jump to is a step in the browser history:
// {view: 'read', book, i} (i = the verse piece at the top), or {view: 'names' | 'setup'}.
// Back walks those steps; at the first one the phone leaves the app as usual.
function here(view = 'read') {
  if (view !== 'read') return { view };
  const i = window.scrollY > 40 ? Number(posVerse()?.dataset.i ?? 0) : 0;
  return { view, book: st.file, i };
}
// Write the current reading place into the current step (before leaving it).
function stamp() {
  const s = history.state;
  if (s?.sheet || s?.split || (s?.view && s.view !== 'read')) return;
  if (st.file && !$('#reader').classList.contains('hidden')) history.replaceState(here(), '');
}
// Record where we are now as a new step (or in place of the sheet's step).
function commit(view = 'read') {
  closeSheets();
  closeSplit();
  const s = here(view);
  if (history.state?.sheet || history.state?.split) history.replaceState(s, ''); else history.pushState(s, '');
}
window.addEventListener('popstate', async (e) => {
  const s = e.state || {};
  closeSheets();
  if (splitOpen()) {
    if (s.split) return; // a sheet above the split screen closed
    closeSplit();
    if (s.book === st.file && (s.view || 'read') === 'read') return; // Back closes the split; the reader stays where it is
  }
  if (s.sheet) history.replaceState({ ...s, sheet: null }, '');
  if (s.view === 'names') { renderNames(); return; }
  if (s.view === 'setup') { openSetup(true); return; }
  if (!s.book) return;
  const away = $('#reader').classList.contains('hidden');
  if (s.book !== st.file || away) {
    await openBook(s.book, s.i, !away);
  } else if (Number(posVerse()?.dataset.i ?? 0) !== s.i) {
    if (s.i === 0) await animScroll(0); else await scrollToVerse(s.i, true);
    updatePos();
  }
});
function closeSheets() {
  document.querySelectorAll('.sheet').forEach((s) => s.classList.add('hidden'));
  $('#scrim').classList.add('hidden');
}

// ---------- motion: glide to a place, then show where you landed ----------
const motionOK = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
let autoScroll = false; // true while the app itself is scrolling
// Glide to y. A long way is cut short: it jumps to 1 screen before the
// target and glides the rest, so the eye still sees the move.
function animScroll(y) {
  y = Math.max(0, Math.min(maxScroll(), y));
  const start = window.scrollY;
  if (!motionOK() || Math.abs(y - start) < 4) { window.scrollTo(0, y); lastY = y; return Promise.resolve(); }
  const reach = window.innerHeight;
  const from = Math.abs(y - start) > reach ? y - Math.sign(y - start) * reach : start;
  const dur = 300;
  autoScroll = true;
  return new Promise((res) => {
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur);
      const e = 1 - (1 - k) ** 3; // fast start, soft landing
      window.scrollTo(0, from + (y - from) * e);
      lastY = window.scrollY;
      if (k < 1) requestAnimationFrame(step); else { autoScroll = false; res(); }
    };
    requestAnimationFrame(step);
  });
}
// Where a chapter starts: a big purple number appears in front of the text there,
// the way a printed Bible starts a chapter, and fades away (the text stays plain).
// With numbers on, the chapter's own number swells instead. Psalms: the "Psalm N" label swells.
function markChapter(i) {
  const el = $(`#reader .v[data-i="${i}"]`);
  if (!el) return;
  const para = el.parentElement;
  const label = para.firstElementChild === el && para.previousElementSibling?.classList.contains('psalm')
    ? para.previousElementSibling : null;
  if (label) { pulse(label); return; }
  if (document.body.classList.contains('nums')) { pulse(el.querySelector('.cn')); return; }
  const reader = $('#reader');
  reader.querySelector('.ghost')?.remove();
  const g = document.createElement('div');
  g.className = 'ghost';
  g.textContent = current.verses[i].c;
  const r = el.getClientRects()[0]; // the verse's first line, where the chapter starts
  const box = reader.getBoundingClientRect();
  const text = reader.querySelector('.text').getBoundingClientRect();
  g.style.top = `${r.top - box.top}px`;
  g.style.left = `${Math.min(r.left, text.right - 90) - box.left}px`;
  reader.append(g);
  g.addEventListener('animationend', () => g.remove());
}
function pulse(el) {
  if (!el) return;
  el.classList.remove('pulse');
  void el.offsetWidth;
  el.classList.add('pulse');
}

// ---------- reading ----------
const POETRY = /^\d+-(psalms|proverbs|lamentations|song)/;
function bookHTML(d) {
  let h = `<header class="book-head"><div class="eyebrow">${esc(d.name)}</div><h1>${esc(d.english)}</h1>`
    + (d.page ? `<p class="meaning">${esc(d.page)}</p>` : '') + (d.draft ? '<p class="draft">Konsep: nog nie nagesien nie</p>' : '') + `</header><div class="text${POETRY.test(d.file) ? ' poetry' : ''}"><p>`;
  let lastC = null;
  // Psalms are 150 separate poems: each starts on its own with a small label.
  const poems = d.file === '19-psalms';
  // Poetry books read line by line: each verse starts on its own line (owner, 2026-12-07).
  const poetry = POETRY.test(d.file);
  d.verses.forEach((v, i) => {
    let from = 0; // where this piece starts in the verse, for Strong's places
    v.s.forEach((s, k) => {
      const text = strongMarks(s.t, from, `${v.c}:${v.v}`);
      from += s.t.length;
      const newPoem = poems && k === 0 && v.c !== lastC;
      if (newPoem) h += `</p><div class="psalm" id="psalm-${esc(v.c)}">Psalm ${esc(v.c)}</div><p>`;
      if (s.h) { // a psalm's title: its own line, in italics
        h += `</p><p class="ptitle"><span class="v" data-i="${i}" data-c="${esc(v.c)}">${fmt(text)}</span></p><p>`;
        lastC = v.c;
        return;
      }
      if (s.p && !newPoem) h += '</p>' + (s.l ? `<div class="speaker">${esc(s.l)}</div>` : '') + '<p>';
      else if (s.p && s.l) h += `</p><div class="speaker">${esc(s.l)}</div><p>`;
      if (poetry && k === 0 && !h.endsWith('<p>')) h += '</p><p>';
      let num = '';
      if (k === 0) {
        if (v.c !== lastC) num = poems ? '' : `<b class="cn">${esc(v.c)}</b>`;
        else num = `<sup class="vn">${esc(v.v)}</sup>`;
        lastC = v.c;
      }
      h += `<span class="v" data-i="${i}" data-c="${esc(v.c)}">${num}${fmt(text)}${k === v.s.length - 1 && xrefs[`${v.c}:${v.v}`] ? `<a class="xr" data-x="${i}" role="button" aria-label="Cross references">↔</a>` : ''}</span> `;
    });
  });
  h += '</p></div>';
  h = h.replace(/\s+<\/p>/g, '</p>').replace(/<p><\/p>/g, ''); // no stray space at a paragraph's end
  if (d.notes.length) {
    h += '<section class="notes"><h2>Notes</h2><ol>' + d.notes.map((n, i) => {
      const m = n.match(/^([^:]+ \d+:\d+(?:[-–]\d+)?): (.*)$/s);
      return `<li id="note-${noteLabel(i)}"><span class="nl">${noteLabel(i)}</span>${m ? `<b>${linkRefs(m[1], d.file)}</b> ${nameTags(linkRefs(m[2], d.file))}` : nameTags(linkRefs(n, d.file))}</li>`;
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
let xrefs = {};     // its verse references: {"1:1": "43.1.1-3 58.11.3"} (see the split screen below)
let spans = [];     // the verse pieces on screen, in order
let starts = [];    // the first piece of each verse
function listSpans() {
  spans = [...document.querySelectorAll('#reader .v')];
  starts = spans.filter((s, k) => s.dataset.i !== spans[k - 1]?.dataset.i);
}

const chapterWord = (c, f = st.file) => (f === '19-psalms' ? `Psalm ${c}` : `Chapter ${c}`);

async function openBook(name, place = null, anim = false) {
  const text = await bookText(name);
  if (!text) return false;
  if (name !== st.file) { picked.clear(); $('#copybar').classList.add('hidden'); $('#marks').classList.add('hidden'); $('#bar').classList.remove('picking'); }
  const reader = $('#reader');
  // A new book slides in: from below going forward, from above going back.
  const moving = anim && motionOK() && st.file && name !== st.file && !reader.classList.contains('hidden');
  const dir = st.books.findIndex((b) => b.file === name) >= st.books.findIndex((b) => b.file === st.file) ? 1 : -1;
  let out = null;
  if (moving) {
    out = reader.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateY(${-28 * dir}px)` }],
      { duration: 100, easing: 'ease-in', fill: 'forwards' });
    await out.finished;
  }
  current = JSON.parse(text);
  xrefs = await loadXrefs(name);
  st.file = name;
  nameLang(name);
  await loadStrong(name, current);
  showLang();
  reader.innerHTML = bookHTML(current);
  listSpans();
  crossed = landed = null;
  await paintMarks();
  show('#reader');
  fitBar();
  await db.meta.set('book', name);
  const pos = place ?? ((await db.meta.get('places')) || {})[name] ?? null;
  if (pos == null || pos === 0) window.scrollTo(0, 0);
  else {
    scrollToVerse(pos); // exactly at the top, the same way a jump lands
  }
  lastY = window.scrollY;
  $('#bar').classList.remove('away');
  if (moving) {
    reader.animate([{ opacity: 0, transform: `translateY(${48 * dir}px)` }, { opacity: 1, transform: 'none' }],
      { duration: 200, easing: 'cubic-bezier(.2,.8,.2,1)' });
    out.cancel();
  }
  if (anim && (place == null || place === 0)) pulse($('#reader .book-head h1'));
  updatePos();
  return true;
}

// Remember the verse at the top of the screen, per book.
let saveTimer;
function rememberPlace() {
  if ($('#reader').classList.contains('hidden') || !st.file) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    const i = window.scrollY > 40 ? Number(posVerse()?.dataset.i ?? 0) : 0;
    const places = (await db.meta.get('places')) || {};
    places[st.file] = i;
    await db.meta.set('places', places);
  }, 400);
}

// The bar slides away while reading down, back when scrolling up.
// Counted from where the finger turned, not per event, so a slow scroll hides it too (owner, 2026-12-28).
let lastY = 0;
let turnY = 0;
let goingDown = false;
window.addEventListener('scroll', () => {
  const y = window.scrollY;
  const bar = $('#bar');
  if (y === lastY) turnY = y; // a jump just landed here
  else if ((y > lastY) !== goingDown) { goingDown = y > lastY; turnY = lastY; }
  if (performance.now() < calmUntil) turnY = y;
  else if (autoScroll) { bar.classList.remove('away'); turnY = y; }
  else if (y - turnY > 6 && y > 120 && !bar.classList.contains('picking')) bar.classList.add('away'); // stays while verses are picked
  else if (turnY - y > 6 || y < 60) bar.classList.remove('away');
  lastY = y;
  rememberPlace();
  if (!posQueued) { posQueued = true; requestAnimationFrame(() => { posQueued = false; updatePos(); }); }
  railWake();
}, { passive: true });

// The bar holds the book, the place, four gems and the menu, so on a narrow phone a long book name gives way: the full
// name if it fits beside the book's longest chapter:verse, else the short one, else the short one without its arrow.
// Measured with the longest place, so the name never changes while you scroll.
function fitBar() {
  if (!current || $('#reader').classList.contains('hidden')) return;
  const bar = $('#bar');
  const nav = $('.bar-nav');
  const title = $('#bar-title');
  const pos = $('#bar-pos');
  const was = pos.textContent;
  const picking = bar.classList.contains('picking'); // the name is not on screen then, so it cannot be measured
  const len = (v) => `${v.c}:${v.v}`.length;
  const long = current.verses.reduce((a, v) => (len(v) > len(a) ? v : a));
  const full = current.english;
  const short = names.lang === 'af' ? full.replace(/^(\d )?(\S{3}).*$/, '$1$2') : ABBR[bookNum(st.file)] || full;
  const wide = () => title.scrollWidth > title.clientWidth;
  bar.classList.remove('tight', 'picking');
  pos.textContent = `${long.c}:${long.v}`;
  title.textContent = full;
  if (wide()) title.textContent = short;
  if (wide()) bar.classList.add('tight');
  bar.classList.toggle('picking', picking);
  pos.textContent = was;
  $('#book-btn').setAttribute('aria-label', `${full}. Go to a book`);
}
window.addEventListener('resize', fitBar);
document.fonts?.ready.then(fitBar);

// ---------- where am I: the c:v pill in the bar ----------
let posQueued = false;
function updatePos() {
  if (!current || $('#reader').classList.contains('hidden')) return;
  const el = posVerse();
  const v = current.verses[Number(el?.dataset.i ?? 0)];
  if (!v) return;
  $('#bar-pos').textContent = bubble.textContent = `${v.c}:${v.v}`; // the bubble beside the scroll thumb too
  light(el);
}
// The number of the verse the bubble names glows faintly in purple while the bubble shows (owner, 2026-12-29).
let lit = null;
function light(el) {
  const piece = el && rail.classList.contains('on') ? $(`#reader .v[data-i="${el.dataset.i}"]:not(.ptitle .v)`) : null;
  const n = piece && (piece.querySelector('.cn, .vn') || el.closest('p').previousElementSibling?.closest('.psalm'));
  if (n === lit) return;
  lit?.classList.remove('lit');
  n?.classList.add('lit');
  lit = n;
}
// The reading line: just under the row of text about a fifth down the screen, where the owner drew it (2026-12-29, twice).
// A verse becomes current when its own number crosses that line, whichever way you scroll, and jumps land on it. At the
// end of a book the last verses cannot come up that far, so over the last stretch the line runs down to meet them.
const lineTop = () => topEdge() - 8 + window.innerHeight * 0.188;
const rowFoot = () => parseFloat(getComputedStyle($('#reader .text')).fontSize) * 1.1; // from a row's top to the foot of its letters
function readingLine() {
  const line = lineTop();
  const end = maxScroll() - window.scrollY;
  const below = $('#reader .text').getBoundingClientRect().bottom - end - line; // how far short the text's end stops
  const zone = Math.min(below, maxScroll());
  return zone > 0 && end < zone ? line + below * (1 - end / zone) : line;
}
let landed = null; // where a jump put a verse: it counts as current until you scroll, also at a book's end
let crossed = null; // {k, at}: k = the last verse above the line, at = the verse whose number crossed it last
function posVerse() {
  if (!spans.length || $('#reader').classList.contains('hidden')) return null;
  const y = readingLine() - rowFoot();
  let lo = -1;
  let hi = starts.length - 1;
  while (lo < hi) { // the last verse that starts above the line
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid].getBoundingClientRect().top <= y) lo = mid; else hi = mid - 1;
  }
  // Going down, the number that went up over the line. Going up, the one that came down over it: the verse before
  // it waits until its own number is down there too, not still at the top of the screen.
  if (!crossed || crossed.at >= starts.length) crossed = { k: lo, at: Math.max(lo, 0) };
  else if (lo !== crossed.k) crossed = { k: lo, at: lo > crossed.k ? lo : lo + 1 };
  if (landed && (Math.abs(window.scrollY - landed.y) >= 2 || !starts.includes(landed.el))) landed = null; // scrolled on
  if (landed) crossed.at = starts.indexOf(landed.el);
  return starts[crossed.at];
}

// ---------- go to: one button for book, chapter and verse ----------
// The bar shows "Psalms 23:4". Tapping it opens one sheet: the chapters of
// this book; the crumbs on top (Books › Psalms › Psalm 23) step back up.
// Or type: "ps 23 4", "Gen 3.14", "3.14", "23".
const go = { file: null, data: null, resume: null, moved: false };

function chapterList(d = current) {
  const out = [];
  d.verses.forEach((v, i) => { if (!out.length || out[out.length - 1].c !== v.c) out.push({ c: v.c, i }); });
  return out;
}
async function bookData(f) {
  if (f === st.file && current) return current;
  const t = await bookText(f);
  return t ? JSON.parse(t) : null;
}
// The sheet's header: chips with a chevron, one per level ("Psalms ⌄", "Psalm 23 ⌄").
// A chip steps back up to that level's list.
const CHEV = '<svg viewBox="0 0 24 24"><path d="M7 10l5 5 5-5"/></svg>';
function crumbs(parts) {
  $('#go-crumbs').innerHTML = parts.map((p) => (p.act
    ? `<button type="button" class="chip" data-act="${p.act}">${esc(p.label)}${CHEV}</button>`
    : `<b>${esc(p.label)}</b>`)).join('');
}
// Books grouped by kind (owner, 2026-12-14): Bible order kept, each group on its own line, so a
// book is quick to find. Groups by book number; LINKS are books that belong together across groups.
const GROUPS = [
  ['Old Testament', 'Torah', 1, 5], ['Old Testament', 'History', 6, 17], ['Old Testament', 'Poetry and wisdom', 18, 22],
  ['Old Testament', 'Major prophets', 23, 27], ['Old Testament', 'Minor prophets', 28, 39],
  ['New Testament', 'Gospels', 40, 43], ['New Testament', 'Acts', 44, 44], ['New Testament', 'Paul’s letters', 45, 57],
  ['New Testament', 'Other letters', 58, 65], ['New Testament', 'Revelation', 66, 66],
];
const ABBR = ['', 'Gen', 'Exod', 'Lev', 'Num', 'Deut', 'Josh', 'Judg', 'Ruth', '1 Sam', '2 Sam', '1 Kgs', '2 Kgs',
  '1 Chr', '2 Chr', 'Ezra', 'Neh', 'Esth', 'Job', 'Ps', 'Prov', 'Eccl', 'Song', 'Isa', 'Jer', 'Lam', 'Ezek', 'Dan',
  'Hos', 'Joel', 'Amos', 'Obad', 'Jonah', 'Mic', 'Nah', 'Hab', 'Zeph', 'Hag', 'Zech', 'Mal',
  'Matt', 'Mark', 'Luke', 'John', 'Acts', 'Rom', '1 Cor', '2 Cor', 'Gal', 'Eph', 'Phil', 'Col', '1 Thess', '2 Thess',
  '1 Tim', '2 Tim', 'Titus', 'Phlm', 'Heb', 'Jas', '1 Pet', '2 Pet', '1 John', '2 John', '3 John', 'Jude', 'Rev'];
// Strong ties: the same author's two volumes, or the same story told twice.
const LINKS = [[42, 44], [11, 13], [12, 14], [43, 62], [49, 51], [61, 65], [27, 66]];
const bookNum = (f) => parseInt(f, 10);
const linkedTo = (n) => LINKS.filter((l) => l.includes(n)).map((l) => (l[0] === n ? l[1] : l[0]));
// Chronological (owner, 2026-12-18): the same tiles, grouped by era in the order the events happened;
// the letters in the order they were written. Each group: [testament, label, [book numbers]].
const CHRONO = [
  ['Old Testament', 'Beginnings', [1, 18]], ['Old Testament', 'Exodus and wilderness', [2, 3, 4, 5]],
  ['Old Testament', 'The land and the judges', [6, 7, 8]],
  ['Old Testament', 'The kingdom', [9, 10, 13, 19, 11, 20, 21, 22]],
  ['Old Testament', 'The divided kingdom', [12, 14, 29, 32, 30, 28, 23, 33, 34, 36, 35]],
  ['Old Testament', 'Fall and exile', [24, 25, 31, 26, 27]], ['Old Testament', 'The return', [15, 37, 38, 17, 16, 39]],
  ['New Testament', 'The life of Jesus', [40, 41, 42, 43]], ['New Testament', 'The early church', [44, 59, 48, 52, 53, 46, 47, 45]],
  ['New Testament', 'Letters from prison', [49, 50, 51, 57]], ['New Testament', 'Last letters', [54, 56, 60, 55, 61, 58, 65]],
  ['New Testament', 'Last writings', [62, 63, 64, 66]],
];
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const BIBLE = GROUPS.map(([t, label, from, to]) => [t, label, range(from, to)]);
let chrono = false;
async function setChrono(on) {
  chrono = Boolean(on);
  await db.meta.set('chrono', chrono);
}
const CLOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>';
function goBooks() {
  // The names link and Chronological sit in the header, which stays put while the list scrolls (owner, 2026-12-28).
  $('#go-crumbs').innerHTML = '<div class="books-top"><button class="names-link" data-act="names">The names of God</button>'
    + `<button class="chrono-btn" data-act="chrono" aria-pressed="${chrono}">${CLOCK}Chronological</button></div>`
    + (search.hits.length ? `<button class="names-link again" data-act="again">Back to “${esc(search.q)}” (${search.hits.length})</button>` : '');
  let h = '';
  let testament = '';
  const groups = chrono ? CHRONO : BIBLE;
  for (const [t, label, nums] of groups) {
    const books = nums.map((n) => st.books.find((b) => bookNum(b.file) === n)).filter(Boolean);
    if (!books.length) continue;
    if (t !== testament) {
      testament = t;
      const all = groups.filter((g) => g[0] === t).flatMap((g) => g[2]);
      const have = st.books.filter((b) => all.includes(bookNum(b.file))).length;
      h += `<div class="sheet-head sect"><span class="eyebrow">${t}</span><span class="soft">${have} of ${all.length}</span></div>`;
    }
    h += `<div class="bgroup"><div class="glabel">${label}</div><ul class="btiles">` + books.map((b) => {
      const n = bookNum(b.file);
      const ties = linkedTo(n).map((m) => ABBR[m]).join(', ');
      return `<li><button data-book="${b.file}" class="${b.file === st.file ? 'cur' : ''}${ties ? ' tied' : ''}" title="${esc(b.english)} (${esc(b.name)})${ties ? ` · goes with ${ties}` : ''}">`
        + `<span class="ab">${esc(ABBR[n] || b.english)}</span>${ties ? `<span class="tie">↔ ${esc(ties)}</span>` : ''}</button></li>`;
    }).join('') + '</ul></div>';
  }
  $('#go-body').innerHTML = h;
  $('#go-body .cur')?.scrollIntoView({ block: 'center' });
}
// Picking a book opens it behind the sheet, at its top. Tap outside the sheet
// to start reading there; the old place in that book is offered as "resume".
async function pickBook(f) {
  let resume = null;
  if (f !== st.file || $('#reader').classList.contains('hidden')) {
    const saved = ((await db.meta.get('places')) || {})[f];
    if (f !== st.file && saved) resume = saved;
    if (!(await openBook(f, 0, true))) return;
    go.moved = true;
  }
  goChapters(f, resume);
}
async function goChapters(f, resume = null) {
  const d = await bookData(f);
  if (!d) return;
  go.file = f;
  go.data = d;
  go.resume = resume;
  const chs = chapterList(d);
  if (chs.length === 1) { goVerses(chs[0].c); return; }
  crumbs([{ label: d.english, act: 'books' }]);
  const curC = f === st.file ? current.verses[Number(posVerse()?.dataset.i ?? 0)].c : null;
  $('#go-body').innerHTML = (resume ? `<button class="names-link resume" data-act="resume">Back to where you left off in ${esc(d.english)}</button>` : '')
    + `<div class="grid">${chs.map((ch) => `<button data-c="${esc(ch.c)}" class="${ch.c === curC ? 'cur' : ''}">${esc(ch.c)}</button>`).join('')}</div>`;
  $('#go-body .cur')?.scrollIntoView({ block: 'center' });
}
// Picking a chapter moves the reader to it behind the sheet; the sheet shows its verses.
function goVerses(c) {
  const one = chapterList(go.data).length === 1;
  crumbs([{ label: go.data.english, act: 'books' }].concat(one ? [] : [{ label: chapterWord(c, go.file), act: 'chap' }]));
  const first = go.data.verses.findIndex((v) => v.c === c);
  if (go.file === st.file && !one) {
    go.moved = true;
    scrollToVerse(first, true).then(() => { markChapter(first); flash(first); });
  }
  $('#go-body').innerHTML = `<div class="grid">${go.data.verses.map((v, i) => (v.c === c ? `<button data-i="${i}">${esc(v.v)}</button>` : '')).join('')}</div>`;
  $('#go-sheet').scrollTop = 0;
}
// Put verse piece i on the reading line.
async function scrollToVerse(i, anim = false) {
  const el = $(`#reader .v[data-i="${i}"]`);
  if (!el) return null;
  const y = window.scrollY + el.getBoundingClientRect().top - (lineTop() - rowFoot()) + 2;
  $('#bar').classList.remove('away');
  if (anim) await animScroll(y); else window.scrollTo(0, y);
  lastY = window.scrollY;               // so the bar stays put after the jump
  landed = { el, y: window.scrollY };
  updatePos();
  return el;
}
// Light up a verse for a moment.
function flash(i) {
  const all = document.querySelectorAll(`#reader .v[data-i="${i}"]`);
  all.forEach((s) => s.classList.add('flash'));
  setTimeout(() => all.forEach((s) => s.classList.remove('flash')), 900);
}
async function goVerse(i) {
  closeSheets();
  if (!(await scrollToVerse(i, true))) return;
  flash(i);
  commit();
}
async function goTo(f, i) {
  closeSheets();
  if (f !== st.file) { stamp(); await openBook(f, 0, true); }
  await goVerse(i);
}

$('#book-btn').addEventListener('click', () => {
  $('#go-in').value = '';
  openSheet('#go-sheet');
  goBooks(); // opens on the grouped book list (owner, 2026-12-14); the book chip still leads to its chapters
});
// The c:v button beside it stays in this book: it opens this book's chapters (owner, 2026-12-16).
$('#bar-pos').addEventListener('click', () => {
  if (!st.file) return;
  $('#go-in').value = '';
  openSheet('#go-sheet');
  goChapters(st.file);
});
$('#go-sheet').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.closest('form')) return;
  const act = b.dataset.act;
  if (act === 'books') goBooks();
  else if (act === 'chap') goChapters(go.file, go.resume);
  else if (act === 'names') openNames();
  else if (act === 'chrono') setChrono(!chrono).then(goBooks);
  else if (act === 'search') { $('#go-in').blur(); runSearch($('#go-in').value); }
  else if (act === 'again') showSearch();
  else if (act === 'more') { search.shown += SEARCH_PAGE * 2; const y = $('#go-sheet').scrollTop; showSearch(); $('#go-sheet').scrollTop = y; }
  else if (b.dataset.part) { search.part = b.dataset.part; search.shown = SEARCH_PAGE; showSearch(); $('#go-sheet').scrollTop = 0; }
  else if (b.dataset.f) goTo(b.dataset.f, Number(b.dataset.i));
  else if (act === 'resume') { closeSheets(); scrollToVerse(go.resume, true).then(() => commit()); }
  else if (b.dataset.book) pickBook(b.dataset.book);
  else if (b.dataset.c) goVerses(b.dataset.c);
  else if (b.dataset.i) goTo(go.file, Number(b.dataset.i));
});

// Verse references in notes ("2 Kings 8:26", "Psalm 18:47", a bare "21:20" in this book) become links
// that open the verse (owner, 2026-12-14). A book not on this phone (Acts) stays plain text.
function linkRefs(text, file) {
  return esc(text).replace(/\b((?:[123] )?[A-Z][a-z]+(?: of [A-Z][a-z]+)? )?(\d+):(\d+)(?:[-–]\d+)?/g, (all, book, c, v) => {
    let f = file;
    if (book) {
      const name = book.trim().replace(/^Psalm$/, 'Psalms');
      const b = st.books.find((x) => x.english === name);
      if (!b) return all;
      f = b.file;
    }
    return `<a class="ref" data-rf="${f}" data-rc="${c}" data-rv="${v}">${all}</a>`;
  });
}
// A tapped reference in a note opens in the split screen (owner, 2026-12-29); "Open" there goes to it.
function openRef(e) {
  const a = e.target.closest('.ref');
  if (!a) return false;
  e.preventDefault();
  (async () => {
    const d = await bookData(a.dataset.rf);
    const i = d?.verses.findIndex((x) => x.c === a.dataset.rc && x.v === a.dataset.rv) ?? -1;
    if (i < 0) { toast(`No ${a.dataset.rc}:${a.dataset.rv} here`); return; }
    openSplit('Note', [{ f: a.dataset.rf, c: a.dataset.rc, v: a.dataset.rv, c2: a.dataset.rc, v2: a.dataset.rv }]);
  })();
  return true;
}
$('#note-sheet').addEventListener('click', (e) => {
  if (openRef(e)) return;
  const nm = e.target.closest('.nm');
  if (nm) openName(nm.dataset.k);
});

// ---------- cross references and the split screen (owner, 2026-12-29) ----------
// Verse to verse references come from OpenBible.info (CC BY; tools/build_xrefs.py), one small file per book in
// data/xrefs, only numbers. With the menu's switch on, a small ↔ stands between the verses; tapping it splits the
// screen: you keep reading above, the referenced verse shows below in its chapter. A picked verse has the same
// button in the bar, also with the switch off.
async function loadXrefs(f) {
  try {
    const r = await fetch(`data/xrefs/${f.slice(0, 2)}.json`);
    return r.ok ? await r.json() : {};
  } catch { return {}; }
}
function refsOf(v) {
  return (xrefs[`${v.c}:${v.v}`] || '').split(' ').map((r) => {
    const m = r.match(/^(\d+)\.(\d+)\.(\d+)(?:-(?:(\d+)\.)?(\d+))?$/);
    const b = m && st.books.find((x) => bookNum(x.file) === Number(m[1]));
    return b && { f: b.file, c: m[2], v: m[3], c2: m[4] || m[2], v2: m[5] || m[3] };
  }).filter(Boolean);
}
const refLabel = (r) => `${ABBR[bookNum(r.f)]} ${r.c}:${r.v}${r.c2 !== r.c ? `-${r.c2}:${r.v2}` : r.v2 !== r.v ? `-${r.v2}` : ''}`;
const split = { refs: [], at: 0 };
const splitOpen = () => !$('#split').classList.contains('hidden');
function closeSplit() {
  $('#split').classList.add('hidden');
  document.body.classList.remove('split');
  document.querySelectorAll('#reader .v.from').forEach((s) => s.classList.remove('from'));
}
// from = the verse piece whose references these are (kept in view above the split).
async function openSplit(title, refs, from = null) {
  const onSheet = Boolean(history.state?.sheet);
  const was = splitOpen();
  if (!was && !onSheet) stamp();
  closeSheets();
  closeSplit();
  split.refs = refs;
  $('#split-from').textContent = title;
  $('#split-chips').innerHTML = refs.map((r, k) => `<button class="chip" data-k="${k}">${esc(refLabel(r))}</button>`).join('');
  $('#split').classList.remove('hidden');
  document.body.classList.add('split');
  $('#split-chips').scrollLeft = 0;
  if (!was) {
    const s = { ...here(), split: true };
    if (onSheet && !history.state.split) history.replaceState(s, '');
    else if (onSheet) history.back(); // the sheet lay over an open split: step back to it
    else history.pushState(s, '');
  } else if (onSheet) history.back();
  if (from != null) {
    const all = [...document.querySelectorAll(`#reader .v[data-i="${from}"]`)];
    all.forEach((s) => s.classList.add('from'));
    const top = $('#split').getBoundingClientRect().top;
    if (all[0].getBoundingClientRect().top < topEdge() || all[all.length - 1].getBoundingClientRect().bottom > top) scrollToVerse(from, true);
  }
  await showRef(0);
}
async function showRef(k) {
  const r = split.refs[k];
  split.at = k;
  document.querySelectorAll('#split-chips .chip').forEach((b, n) => b.setAttribute('aria-pressed', String(n === k)));
  const chips = $('#split-chips');
  const chip = chips.children[k];
  chips.scrollTo({ left: chip.offsetLeft - (chips.clientWidth - chip.offsetWidth) / 2, behavior: motionOK() ? 'smooth' : 'auto' });
  const d = await bookData(r.f);
  if (!d || split.refs[split.at] !== r) return;
  const at = (c, v) => Number(c) * 1000 + parseInt(v, 10);
  const lo = at(r.c, r.v);
  const hi = at(r.c2, r.v2);
  const reading = st.file; // fmt looks at the book for Hebrew or Greek
  const poetry = POETRY.test(r.f);
  let h = '';
  let lastC = null;
  st.file = r.f;
  nameLang(r.f);
  try {
    d.verses.forEach((v) => {
      if (Number(v.c) < Number(r.c) || Number(v.c) > Number(r.c2)) return;
      if (v.c !== lastC) { h += `</p><div class="psalm">${esc(d.english.replace(/^Psalms$/, 'Psalm'))} ${esc(v.c)}</div><p>`; lastC = v.c; }
      const hit = at(v.c, v.v) >= lo && at(v.c, v.v) <= hi;
      v.s.forEach((s, n) => {
        if (s.h) { h += `</p><p class="ptitle">${fmt(s.t)}</p><p>`; return; }
        if (s.p || (poetry && !h.endsWith('<p>'))) h += '</p><p>';
        h += `<span class="sv${hit ? ' hit' : ''}">${n === 0 || v.s[n - 1].h ? `<sup class="vn">${esc(v.v)}</sup>` : ''}${fmt(s.t)}</span> `;
      });
    });
  } finally { st.file = reading; nameLang(reading); }
  h = `<p>${h}</p>`.replace(/<p>\s*<\/p>/g, '').replace(/<sup class="fn"[^>]*>\w+<\/sup>/g, '');
  const box = $('#split-body');
  box.innerHTML = `<div class="text${poetry ? ' poetry' : ''}">${h}</div><p class="credit">Cross references: <a href="https://www.openbible.info/labs/cross-references/" target="_blank" rel="noopener">OpenBible.info</a> (CC BY)</p>`;
  const hit = box.querySelector('.hit');
  box.scrollTop = hit ? hit.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 14 : 0;
}
function refsFor(i) {
  const v = current.verses[i];
  const refs = refsOf(v);
  if (refs.length) openSplit(`${current.english} ${v.c}:${v.v}`, refs, i);
  else toast('No references for this verse');
}
$('#split-chips').addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (b) showRef(Number(b.dataset.k)); });
$('#split-body').addEventListener('click', (e) => { const nm = e.target.closest('.nm'); if (nm) openName(nm.dataset.k); });
$('#split-close').addEventListener('click', () => { if (history.state?.split) history.back(); else closeSplit(); });
$('#split-open').addEventListener('click', async () => {
  const r = split.refs[split.at];
  const d = await bookData(r.f);
  const i = d?.verses.findIndex((x) => x.c === r.c && x.v === r.v) ?? -1;
  if (i < 0) return;
  closeSplit();
  goTo(r.f, i);
});
// Drag the split's top edge to give either half more room; all the way down closes it.
$('#split-head').addEventListener('pointerdown', (e) => {
  if (e.target.closest('button')) return;
  const head = $('#split-head');
  head.setPointerCapture(e.pointerId);
  let h = null;
  const move = (m) => {
    h = window.innerHeight - m.clientY + 10;
    document.documentElement.style.setProperty('--split-h', `${Math.max(90, Math.min(window.innerHeight * 0.8, h))}px`);
  };
  const end = () => {
    head.removeEventListener('pointermove', move);
    head.removeEventListener('pointerup', end);
    head.removeEventListener('pointercancel', end);
    if (h == null) return;
    if (h < 130) { document.documentElement.style.removeProperty('--split-h'); $('#split-close').click(); }
  };
  head.addEventListener('pointermove', move);
  head.addEventListener('pointerup', end);
  head.addEventListener('pointercancel', end);
});

// ---------- word search (owner, 2027-01-02) ----------
// Anything in the go-to box that is not a place is searched for in every verse on the phone: whole words, the phrase
// first, else all the words in any order, else words that begin that way. A verse is found by any form its names can
// take (Yahweh, the LORD, spirit, ruach), and shown in the form that was found, the one on the page first.
// The list of all verses is made on the first search and kept until the text or the language changes.
const search = { q: '', hits: [], part: 'all', shown: 0, list: null, key: '' };
const SEARCH_PAGE = 60;
// Every way a verse can read: {names: itself, meaning, modern} x {words: English, original}; [form, text], no doubles.
function readings(t) {
  const clean = (x) => x.replace(/\[\^\w+\]/g, '').replace(/\s+/g, ' ').trim();
  if (!t.includes('{n:')) return [['', clean(t)]];
  const modern = modernNames(t);
  const out = new Map();
  for (const n of ['', 'modern', 'names']) {
    for (const w of ['', 'w']) {
      const word = (k, at) => {
        const x = names.table[k];
        if (!x) return k;
        if (!x.word && x.god && n === 'modern') return at == null ? x.modern || x.render : modern[at];
        return forms(x)[x.word ? (w ? 1 : 0) : n === 'names' ? 1 : 0];
      };
      let at = 0;
      const s = clean(t.replace(ART, (all, a, sp, k) => article(word(k), a === 'A') + sp + `{n:${k}}`).replace(TAG, (all, k) => word(k, at++)));
      if (!out.has(s)) out.set(s, n + w);
    }
  }
  return [...out].map(([s, form]) => [form, s]);
}
async function searchList() {
  const key = `${af.on}|${await db.meta.get('syncedAt')}`;
  if (search.list && search.key === key) return search.list;
  const list = [];
  for (const b of st.books) {
    const d = JSON.parse(await bookText(b.file));
    const reading = st.file; // the words' forms look at the open book for Hebrew or Greek
    st.file = b.file;
    nameLang(b.file);
    try {
      d.verses.forEach((v, i) => list.push({ f: b.file, i, ref: `${d.english.replace(/^Psalms$/, 'Psalm')} ${v.c}:${v.v}`, r: readings(v.s.map((s) => s.t).join(' ')) }));
    } finally { st.file = reading; nameLang(reading); }
  }
  search.key = key;
  search.list = list;
  return list;
}
const wordRe = (w, end = true) => `(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['’‘]/g, "['’‘]").replace(/\s+/g, '[^\\p{L}\\p{N}]+')}${end ? '(?![\\p{L}\\p{N}])' : ''}`;
function findWords(list, q) {
  const words = q.split(/\s+/);
  const on = `${document.body.classList.contains('names-modern') ? 'modern' : document.body.classList.contains('names-meaning') ? 'names' : ''}${document.body.classList.contains('words-meaning') ? 'w' : ''}`;
  const ways = [[wordRe(q)]];
  if (words.length > 1) ways.push(words.map((w) => wordRe(w)));
  ways.push(words.map((w) => wordRe(w, false)));
  for (const way of ways) {
    const res = way.map((w) => new RegExp(w, 'iu'));
    const hits = [];
    for (const v of list) {
      const ok = v.r.filter(([, t]) => res.every((re) => re.test(t)));
      if (ok.length) hits.push({ ...v, t: (ok.find(([form]) => form === on) || ok[0])[1] });
    }
    if (hits.length) return { hits, mark: new RegExp(way.join('|'), 'giu') };
  }
  return { hits: [], mark: null };
}
async function runSearch(q) {
  q = q.trim().replace(/^["“”']+|["“”']+$/g, '').replace(/\s+/g, ' ');
  if (!/[\p{L}\p{N}]/u.test(q)) return;
  $('#go-crumbs').innerHTML = '';
  $('#go-body').innerHTML = '<p class="soft">Searching...</p>';
  await new Promise((r) => setTimeout(r, 30)); // let that line show; the first search reads all the books
  const found = findWords(await searchList(), q);
  Object.assign(search, { q, part: 'all', shown: SEARCH_PAGE }, found);
  showSearch();
}
function showSearch() {
  const ot = search.hits.filter((h) => bookNum(h.f) < 40);
  const nt = search.hits.filter((h) => bookNum(h.f) >= 40);
  const hits = { all: search.hits, ot, nt }[search.part];
  $('#go-in').value = search.q;
  $('#go-crumbs').innerHTML = search.hits.length ? `<span class="sizer seg parts">${[['all', 'All', search.hits], ['ot', 'Old', ot], ['nt', 'New', nt]]
    .map(([p, label, l]) => `<button data-part="${p}" aria-pressed="${p === search.part}">${label} ${l.length}</button>`).join('')}</span>` : '';
  const bold = (t) => { // mark first, then make the pieces safe for the page
    let h = '';
    let at = 0;
    for (const m of t.matchAll(search.mark)) { h += `${esc(t.slice(at, m.index))}<mark>${esc(m[0])}</mark>`; at = m.index + m[0].length; }
    return h + esc(t.slice(at));
  };
  $('#go-body').innerHTML = hits.slice(0, search.shown).map((h) => `<button class="hit-row" data-f="${h.f}" data-i="${h.i}"><b>${esc(h.ref)}</b>${bold(h.t)}</button>`).join('')
    + (hits.length > search.shown ? '<button class="names-link more" data-act="more">Show more</button>' : '')
    + (hits.length ? '' : `<p class="soft">${search.hits.length ? 'Nothing in this part.' : `No verse has “${esc(search.q)}”.`}</p>`);
}
// While typing, offer the search at the top of the list: a word can also be a book's name ("mark", "acts").
$('#go-in').addEventListener('input', () => {
  const q = $('#go-in').value.trim();
  $('#go-body .offer')?.remove();
  if (!q) { if ($('#go-body .hit-row') || !$('#go-body').children.length || !$('#go-crumbs').children.length) goBooks(); return; }
  if (!/\p{L}{2}/u.test(q) || /\d/.test(q)) return;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'names-link offer';
  b.dataset.act = 'search';
  b.textContent = `Search for “${q}”`;
  $('#go-body').prepend(b);
  $('#go-sheet').scrollTop = 0;
});

// "1 sam 3:4" -> {book: "1sam", c: "3", v: "4"}; any part may be missing.
function parseGo(q) {
  const m = q.trim().toLowerCase().match(/^(\d?\s*[a-z][a-z\s]*?)?\s*(\d+)?(?:\s*[^\da-z\s]\s*|\s+)?(\d+)?$/);
  if (!m || (!m[1] && !m[2])) return null;
  return { book: m[1] ? m[1].replace(/\s+/g, '') : null, c: m[2] || null, v: m[3] || null };
}
function findBook(key) {
  const k = (s) => s.toLowerCase().replace(/\s+/g, '');
  return st.books.find((b) => k(b.english).startsWith(key)) || st.books.find((b) => k(b.name).startsWith(key));
}
$('#go-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  // Go with an empty box: read from the book, chapter or verse picked in the sheet
  // (the reader is already there, behind it). Nothing picked yet: stay where you were.
  if (!$('#go-in').value.trim()) {
    $('#go-in').blur();
    if (go.moved) commit(); else dismiss();
    return;
  }
  const q = parseGo($('#go-in').value);
  if (!q) { $('#go-in').blur(); runSearch($('#go-in').value); return; }
  let f = go.file || st.file;
  if (q.book) {
    const b = findBook(q.book);
    if (!b) { $('#go-in').blur(); runSearch($('#go-in').value); return; }
    f = b.file;
  }
  $('#go-in').blur();
  if (!q.c) { pickBook(f); return; }
  const d = await bookData(f);
  const i = d.verses.findIndex((v) => v.c === q.c && (!q.v || v.v === q.v));
  if (i < 0) { toast(`No ${q.c}${q.v ? `:${q.v}` : ''} in ${d.english}`); return; }
  go.file = f;
  goTo(f, i);
});

// ---------- swipe the text: left for the next chapter, right for the one before (owner, 2026-12-28) ----------
// Past a book's last or first chapter it goes on into the next or previous book.
let swipedTo = null; // where the last swipe landed: a short last chapter cannot reach the top of the screen
async function turnChapter(dir) {
  const chs = chapterList();
  const c = current.verses[Number(posVerse()?.dataset.i ?? 0)].c;
  let at = chs.findIndex((ch) => ch.c === c);
  if (swipedTo && swipedTo.file === st.file && Math.abs(window.scrollY - swipedTo.y) < 4) at = swipedTo.at;
  const to = chs[at + dir];
  if (!to) {
    const b = st.books[st.books.findIndex((x) => x.file === st.file) + dir];
    if (!b) return;
    const d = await bookData(b.file);
    if (!d) return;
    stamp();
    const list = chapterList(d);
    const i = dir > 0 ? 0 : list[list.length - 1].i;
    await openBook(b.file, i, true);
    await Promise.allSettled($('#reader').getAnimations().map((x) => x.finished)); // measure once it has slid in
    updatePos();
    if (i) markChapter(i);
    swipedTo = { file: b.file, at: dir > 0 ? 0 : list.length - 1, y: window.scrollY };
    commit();
    return;
  }
  stamp();
  const reader = $('#reader');
  let out = null;
  if (motionOK()) {
    out = reader.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${-36 * dir}px)` }],
      { duration: 90, easing: 'ease-in', fill: 'forwards' });
    await out.finished;
  }
  await scrollToVerse(to.i);
  if (out) {
    out.cancel();
    await reader.animate([{ opacity: 0, transform: `translateX(${44 * dir}px)` }, { opacity: 1, transform: 'none' }],
      { duration: 170, easing: 'cubic-bezier(.2,.8,.2,1)' }).finished;
  }
  markChapter(to.i);
  swipedTo = { file: st.file, at: at + dir, y: window.scrollY };
  commit();
}
let swipe = null;
let turning = false;
$('#reader').addEventListener('touchstart', (e) => {
  const t = e.touches[0];
  // Not from the screen's edges: there the phone's own Back swipe starts. Not while words are selected.
  swipe = e.touches.length === 1 && t.clientX > 24 && t.clientX < window.innerWidth - 24 && !selRange()
    ? { x: t.clientX, y: t.clientY, at: e.timeStamp } : null;
}, { passive: true });
$('#reader').addEventListener('touchcancel', () => { swipe = null; });
$('#reader').addEventListener('touchend', async (e) => {
  const s = swipe;
  swipe = null;
  if (!s || turning || !current || selRange()) return;
  const t = e.changedTouches[0];
  const dx = t.clientX - s.x;
  if (Math.abs(dx) < 60 || Math.abs(dx) < 2 * Math.abs(t.clientY - s.y) || e.timeStamp - s.at > 700) return;
  turning = true;
  try { await turnChapter(dx < 0 ? 1 : -1); } finally { turning = false; }
}, { passive: true });

// ---------- fast scroll rail: drag the thumb on the right edge ----------
const rail = $('#rail');
const thumb = $('#thumb');
const bubble = $('#bubble');
let railTimer;
let dragging = false;
const maxScroll = () => Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
function placeThumb() {
  const span = rail.clientHeight - thumb.offsetHeight;
  const top = maxScroll() ? (window.scrollY / maxScroll()) * span : 0;
  thumb.style.top = `${top}px`;
  bubble.style.top = `${top + thumb.offsetHeight / 2}px`;
  return top + thumb.offsetHeight / 2;
}
function railWake() {
  if ($('#reader').classList.contains('hidden')) return;
  if (maxScroll() < 40) { rail.classList.remove('on'); return; } // nothing to scroll; every other book has it (owner, 2026-12-29)
  // The chapter:verse floats beside the thumb on any scroll, and fades with it (owner, 2026-12-29).
  rail.classList.add('on');
  bubble.classList.remove('hidden');
  placeThumb();
  clearTimeout(railTimer);
  railTimer = setTimeout(() => { if (!dragging) { rail.classList.remove('on'); light(null); } }, 1600);
}
function railMove(e) {
  const r = rail.getBoundingClientRect();
  const span = r.height - thumb.offsetHeight;
  const f = Math.max(0, Math.min(1, (e.clientY - r.top - thumb.offsetHeight / 2) / span));
  window.scrollTo(0, f * maxScroll());
  updatePos();
  placeThumb();
}
rail.addEventListener('pointerdown', (e) => {
  if (!current) return;
  e.preventDefault();
  dragging = true;
  rail.setPointerCapture(e.pointerId);
  rail.classList.add('drag');
  bubble.classList.remove('hidden');
  railMove(e);
});
rail.addEventListener('pointermove', (e) => { if (dragging) railMove(e); });
const railEnd = () => {
  if (!dragging) return;
  dragging = false;
  rail.classList.remove('drag');
  railWake();
};
rail.addEventListener('pointerup', railEnd);
rail.addEventListener('pointercancel', railEnd);

$('#reader').addEventListener('click', (e) => {
  if (openRef(e)) return;
  const xr = e.target.closest('.xr');
  if (xr) { refsFor(Number(xr.dataset.x)); return; }
  const fn = e.target.closest('.fn');
  if (fn) {
    const n = fn.dataset.n;
    const note = current.notes[noteIndex(n)] || '';
    const m = note.match(/^([^:]+ \d+:\d+(?:[-–]\d+)?): (.*)$/s);
    $('#note-ref').innerHTML = `<span class="nl">${n}</span>` + (m ? linkRefs(m[1], st.file) : '');
    $('#note-text').innerHTML = nameTags(linkRefs(m ? m[2] : note, st.file));
    openSheet('#note-sheet');
    return;
  }
  const sw = e.target.closest('.sw');
  if (sw && !selRange()) { openStrong(sw); return; }
  const nm = e.target.closest('.nm');
  if (nm) { openName(nm.dataset.k); return; }
  const nav = e.target.closest('[data-book]');
  if (nav) { stamp(); openBook(nav.dataset.book, 0, true).then(() => commit()); return; }
  if (!e.target.closest('a, button')) $('#bar').classList.remove('away');
  // One tap picks a verse for copying; tap more to add them, tap again to drop one.
  const v = e.target.closest('.v');
  if (v && !selRange()) {
    togglePick(Number(v.dataset.i));
    // The colours now stand above the bar: lift a verse tapped down there clear of them.
    const over = picked.size ? e.clientY + 24 - $('#marks').getBoundingClientRect().top : 0;
    if (over > 0) window.scrollBy({ top: over, behavior: motionOK() ? 'smooth' : 'auto' });
  }
});

// ---------- copy: tap verses (or long-press to select text), then copy ----------
// Tapping a verse picks it (lilac); the copy bar then reads "Copy 3 verses". Long-press
// still selects words, with "Copy verse" / "Copy text" as before.
const picked = new Set();
function togglePick(i) {
  if (picked.has(i)) picked.delete(i); else picked.add(i);
  showPicks();
}
function clearPicks() { picked.clear(); showPicks(); }
function showPicks() {
  document.querySelectorAll('#reader .v.picked').forEach((s) => s.classList.remove('picked'));
  const verses = new Set();
  for (const i of picked) {
    document.querySelectorAll(`#reader .v[data-i="${i}"]`).forEach((s) => s.classList.add('picked'));
    const v = current?.verses[i];
    if (v) verses.add(`${v.c}:${v.v}`);
  }
  updateCopybar();
  if (picked.size) $('#copybar [data-copy="verse"]').textContent = verses.size === 1 ? 'Copy verse' : `Copy ${verses.size} verses`;
}
function updateCopybar() {
  const r = selRange();
  const sel = !!(r && selVerses(r));
  const bar = $('#copybar');
  bar.classList.toggle('hidden', !sel && !picked.size);
  $('#bar').classList.toggle('picking', sel || picked.size > 0);
  if (sel || picked.size) $('#bar').classList.remove('away');
  bar.querySelector('[data-copy="text"]').classList.toggle('hidden', !sel);
  bar.querySelector('[data-copy="refs"]').classList.toggle('hidden', sel || picked.size !== 1);
  bar.querySelector('[data-copy="clear"]').classList.toggle('hidden', sel || !picked.size);
  $('#marks').classList.toggle('hidden', sel || !picked.size);
  if (sel) bar.querySelector('[data-copy="verse"]').textContent = 'Copy verse';
}
// "Exodus 18:11-12, 14" for the picked verses, in order.
function refList(idx) {
  const parts = [];
  let lastC = null, run = null;
  const flush = () => { if (run) parts.push(run.a === run.b ? run.a : `${run.a}-${run.b.split(':').pop()}`); run = null; };
  for (const i of idx) {
    const v = current.verses[i];
    const key = `${v.c}:${v.v}`;
    if (run && run.c === v.c && (Number(v.v) === run.n + 1 || Number(v.v) === run.n)) { if (Number(v.v) !== run.n) { run.b = key; run.n = Number(v.v); } continue; }
    flush();
    const label = v.c === lastC ? `${v.v}` : key;
    run = { a: label, b: label, c: v.c, n: Number(v.v) };
    lastC = v.c;
  }
  flush();
  return `${current.english} ${parts.join(', ')} (Lightfoot Translation)`;
}
// A long press selects a word, as on any phone; drag the handles to take more.
// While text in the reader is selected, the copy bar shows: "Copy verse" takes the
// whole verse(s) the selection touches, "Copy text" just what is selected. Both
// end with the reference, e.g. "Psalms 23:4-6 (Lightfoot Translation)".
const plain = (t) => nameText(t).replace(/\[\^\w+\]/g, '').replace(/\s+/g, ' ').trim();
function selRange() {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount || $('#reader').classList.contains('hidden')) return null;
  const r = sel.getRangeAt(0);
  return $('#reader').contains(r.commonAncestorContainer) ? r : null;
}
function selVerses(r) {
  const idx = [...document.querySelectorAll('#reader .v')].filter((s) => r.intersectsNode(s)).map((s) => Number(s.dataset.i));
  return idx.length ? [Math.min(...idx), Math.max(...idx)] : null;
}
function refOf(a, b) {
  const va = current.verses[a];
  const vb = current.verses[b];
  const end = a === b || (va.c === vb.c && va.v === vb.v) ? '' : va.c === vb.c ? `-${vb.v}` : `-${vb.c}:${vb.v}`;
  return `${current.english} ${va.c}:${va.v}${end} (Lightfoot Translation)`;
}
function verseText(a, b) {
  const out = [];
  for (let i = a; i <= b; i++) {
    const t = plain(current.verses[i].s.map((s) => s.t).join(' '));
    if (t && out[out.length - 1] !== t) out.push(t);
  }
  return out.join(POETRY.test(current.file) ? '\n' : ' ');
}
// The selected words without verse/chapter numbers, footnote marks or speaker labels.
function selText(r) {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:-9999px;top:0;white-space:normal';
  box.append(r.cloneContents());
  box.querySelectorAll('.vn, .cn, .fn, .xr, .psalm, .speaker').forEach((n) => n.remove());
  document.body.append(box);
  const t = box.innerText.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
  box.remove();
  return t;
}
let copyQueued = false;
document.addEventListener('selectionchange', () => {
  if (copyQueued) return;
  copyQueued = true;
  requestAnimationFrame(() => {
    copyQueued = false;
    updateCopybar();
  });
});
// Keep the selection when the bar is tapped (a tap elsewhere would clear it first).
$('#copybar').addEventListener('pointerdown', (e) => e.preventDefault());
$('#copybar').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b || !current) return;
  if (b.dataset.copy === 'clear') { clearPicks(); return; }
  if (b.dataset.copy === 'refs') { const [i] = picked; clearPicks(); refsFor(i); return; }
  const out = chosenText(b.dataset.copy === 'text' ? 'text' : 'verse');
  if (!out) return;
  const { body, ref } = out;
  if (b.dataset.copy === 'share') {
    // The phone's own share sheet (WhatsApp, mail ...); a PC without one copies instead.
    if (navigator.share) {
      try { await navigator.share({ text: `${body}\n${ref}` }); } catch { /* closed */ }
      window.getSelection().removeAllRanges();
      clearPicks();
      return;
    }
  }
  try {
    await navigator.clipboard.writeText(`${body}\n${ref}`);
    toast(`Copied ${ref.replace(' (Lightfoot Translation)', '')}`, 1600);
  } catch {
    toast('Could not copy');
  }
  window.getSelection().removeAllRanges();
  clearPicks();
});
// What the bar works on: the long-press selection, else the tapped verses.
function chosenText(kind) {
  const r = selRange();
  const vs = r && selVerses(r);
  if (vs) return { body: kind === 'verse' ? verseText(vs[0], vs[1]) : selText(r), ref: refOf(vs[0], vs[1]) };
  if (!picked.size) return null;
  const idx = [...picked].sort((x, y) => x - y);
  const out = [];
  for (const i of idx) { const t = verseText(i, i); if (t && out[out.length - 1] !== t) out.push(t); }
  return { body: out.join(POETRY.test(current.file) ? '\n' : ' '), ref: refList(idx) };
}

// ---------- verse highlights (owner, 2026-12-14) ----------
// Tap verses and the colours stand in a row above the bar (2027-01-02): pick sky, gold, mint, coral, peach or lime (or × to clear; 2026-12-16: no purple). Saved on this phone
// by chapter:verse ("marks" in IndexedDB), so they survive new text from the translation.
async function paintMarks() {
  const marks = ((await db.meta.get('marks')) || {})[st.file] || {};
  for (const el of spans) {
    const v = current.verses[Number(el.dataset.i)];
    const m = v && marks[`${v.c}:${v.v}`];
    if (m) el.dataset.mark = m; else delete el.dataset.mark;
  }
}
$('#marks').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b || !current) return;
  await setMarks(Number(b.dataset.mark));
  clearPicks();
});
async function setMarks(n) {
  const all = (await db.meta.get('marks')) || {};
  const mine = all[st.file] || {};
  for (const i of picked) {
    const v = current.verses[i];
    if (n) mine[`${v.c}:${v.v}`] = n; else delete mine[`${v.c}:${v.v}`];
  }
  all[st.file] = mine;
  await db.meta.set('marks', all);
  await paintMarks();
}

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
  stamp();
  await renderNames();
  commit('names');
}
async function renderNames() {
  closeSheets();
  const md = await file('names.md');
  $('#names').innerHTML = '<button class="back" id="names-back">&larr; Back to reading</button>'
    + (md ? mdHTML(md) : '<p class="soft">Not synced yet.</p>');
  $('#bar-title').textContent = 'Names';
  $('#bar').classList.remove('tight');
  $('#bar-pos').textContent = '';
  show('#names');
  window.scrollTo(0, 0);
  $('#names-back').addEventListener('click', () => (history.state?.view === 'names' ? history.back() : openBook(st.file)));
}
$('#name-all').addEventListener('click', openNames);
$('#menu-names').addEventListener('click', openNames);

// ---------- menu: names, numbers, size ----------
// The round gems in the bar and their switches in the menu do the same (owner, 2026-12-18).
for (const kind of ['names', 'words']) {
  const flip = () => {
    const y = topVerse();
    const m = meanings();
    if (kind === 'names') { // names, green, blue, and round again
      if (m.modern) { m.modern = false; m.names = true; } else if (m.names) m.names = false; else m.modern = true;
    } else if (kind === 'words' && m.words && !m.senses) m.senses = true; // the third step
    else m[kind] = !m[kind];
    setMeanings(m).then(() => keepVerse(y));
  };
  $(`#${kind}-btn`).addEventListener('click', flip);
}
$('#names-seg').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const y = topVerse();
  setMeanings({ ...meanings(), modern: b.dataset.m === 'modern', names: b.dataset.m === 'names' }).then(() => keepVerse(y));
});
$('#words-seg').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const y = topVerse();
  setMeanings({ ...meanings(), words: b.dataset.w > 0, senses: b.dataset.w === '2' }).then(() => keepVerse(y));
});
async function setNums(on) {
  document.body.classList.toggle('nums', on);
  $('#nums-toggle').setAttribute('aria-checked', String(on));
  $('#nums-btn').setAttribute('aria-pressed', String(on));
  await db.meta.set('nums', on);
}
function flipNums() {
  const y = topVerse();
  setNums(!document.body.classList.contains('nums')).then(() => keepVerse(y));
}
$('#nums-toggle').addEventListener('click', flipNums);
$('#nums-btn').addEventListener('click', flipNums);

$('#strong-btn').addEventListener('click', flipStrong);
$('#strong-toggle').addEventListener('click', flipStrong);
$('#af-seg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && Boolean(b.dataset.af) !== inAf(st.file)) flipAf(); });
async function setXrefs(on) {
  document.body.classList.toggle('xrefs', on);
  $('#xrefs-toggle').setAttribute('aria-checked', String(on));
  await db.meta.set('xrefs', on);
}
$('#xrefs-toggle').addEventListener('click', () => {
  const y = topVerse();
  setXrefs(!document.body.classList.contains('xrefs')).then(() => keepVerse(y));
});

// Theme: Light, Dark (charcoal grey with beige text) or System (follows the phone's
// own light/dark setting, and changes with it). Kept in localStorage so the page
// starts in the right colours before anything else loads (no white flash).
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
function savedTheme() {
  try {
    if (['light', 'dark', 'system'].includes(localStorage.theme)) return localStorage.theme;
    if (localStorage.dark === '1') return 'dark';   // the old Dark mode switch
    if (localStorage.dark === '0') return 'light';
  } catch (e) { /* private mode */ }
  return 'system';
}
function setTheme(t) {
  const on = t === 'dark' || (t === 'system' && darkQuery.matches);
  document.documentElement.classList.toggle('dark', on);
  document.querySelectorAll('#theme-seg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.theme === t)));
  try { localStorage.theme = t; } catch (e) { /* private mode */ }
  // Light says "only light": a phone in dark mode may then not paint its own dark over it (Chrome's Auto Dark).
  $('#color-scheme').content = on ? 'dark' : 'only light';
  setMood();
}
// The interface takes the colour of the crystals that are on (owner, 2026-12-29); two mix into a new colour, all three
// are pearl, none is the usual lilac. css/moods.css holds the colours. The menu picks how far it goes: the buttons and
// lights, or the page behind the text too (data-room). Read from the crystals themselves, so call it after any change.
function setMood(room) {
  const root = document.documentElement;
  if (room !== undefined) { try { localStorage.moodRoom = room ? '1' : ''; } catch (e) { /* private mode */ } root.toggleAttribute('data-room', room); }
  const on = document.body.classList;
  const lit = [on.contains('names-modern') ? 'green' : on.contains('names-meaning') ? 'blue' : '', on.contains('words-meaning') && 'orange', on.contains('strongs') && 'violet'].filter(Boolean);
  if (lit.length) root.dataset.mood = lit.length === 3 ? 'pearl' : lit.join('-'); else delete root.dataset.mood;
  const inRoom = root.hasAttribute('data-room');
  document.querySelectorAll('#mood-seg button').forEach((b) => b.setAttribute('aria-pressed', String(Boolean(b.dataset.room) === inRoom)));
  // the phone's status bar
  $('#theme-color').content = inRoom && lit.length ? getComputedStyle(root).getPropertyValue('--bg').trim() : root.classList.contains('dark') ? '#2A2A2D' : '#EFEAE1';
}
$('#mood-seg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setMood(Boolean(b.dataset.room)); });
$('#theme-seg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setTheme(b.dataset.theme); });
darkQuery.addEventListener('change', () => { if (savedTheme() === 'system') setTheme('system'); });

let sizeAt = 2;
async function setSize(i) {
  sizeAt = Math.max(0, Math.min(SIZES.length - 1, i));
  document.documentElement.style.setProperty('--fs', `${SIZES[sizeAt]}rem`);
  await db.meta.set('size', sizeAt);
}
$('#size-down').addEventListener('click', () => { const y = topVerse(); setSize(sizeAt - 1).then(() => keepVerse(y)); });
$('#size-up').addEventListener('click', () => { const y = topVerse(); setSize(sizeAt + 1).then(() => keepVerse(y)); });

// Line spacing, under Text size (owner, 2026-12-07).
const SPACINGS = [1.45, 1.6, 1.72, 1.9, 2.1];
let lhAt = 2;
async function setSpacing(i) {
  lhAt = Math.max(0, Math.min(SPACINGS.length - 1, i));
  document.documentElement.style.setProperty('--lh', String(SPACINGS[lhAt]));
  await db.meta.set('lh', lhAt);
}
$('#lh-down').addEventListener('click', () => { const y = topVerse(); setSpacing(lhAt - 1).then(() => keepVerse(y)); });
$('#lh-up').addEventListener('click', () => { const y = topVerse(); setSpacing(lhAt + 1).then(() => keepVerse(y)); });

// The first verse piece on the screen (a quick halving search, since books are long).
function topIndex(y = topEdge()) {
  if (!spans.length || $('#reader').classList.contains('hidden')) return -1;
  let lo = 0;
  let hi = spans.length - 1;
  if (spans[hi].getBoundingClientRect().bottom <= y) return hi;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (spans[mid].getBoundingClientRect().bottom > y) hi = mid; else lo = mid + 1;
  }
  return lo;
}
let calmUntil = 0; // a switch changes the layout and the browser shifts the page: that is not the reader scrolling
let keptAt = 0; // where that verse stood on the screen
function topVerse() {
  const k = topIndex();
  if (k < 0) return null;
  calmUntil = performance.now() + 400;
  keptAt = spans[k].getBoundingClientRect().top;
  return spans[k];
}
// Keep the same verse at the top when the layout changes.
// Keep it exactly where it was, and count it as no scroll, so the buttons stay under the finger (owner's gems, 2026-12-29).
function keepVerse(el) {
  if (el && window.scrollY > 40) window.scrollBy(0, el.getBoundingClientRect().top - keptAt);
  lastY = window.scrollY;
}

const whenShort = (t) => { // "7 Dec 21:10"
  const d = new Date(t);
  return `${d.getDate()} ${d.toLocaleString('en', { month: 'short' })} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
$('#menu-btn').addEventListener('click', () => {
  openSheet('#menu-sheet'); // first, so the menu always opens
  if (!updating) showVersion();
});
// Tapping outside the go-to sheet after picking a book or chapter: read from there.
$('#scrim').addEventListener('click', () => {
  if (!$('#go-sheet').classList.contains('hidden') && go.moved) commit(); else dismiss();
});
// Swipe any sheet down to close it, the same as tapping outside it.
document.querySelectorAll('.sheet').forEach((sh) => swipeToClose(sh, () => {
  if (sh.id === 'go-sheet' && go.moved) commit(); else dismiss();
}));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') dismiss(); });

// ---------- sync ----------
async function loadIndex() {
  const text = await file('index.json');
  const have = new Set((await db.all('files')).map((f) => f.name));
  st.books = text ? JSON.parse(text).books.filter((b) => have.has(`${b.file}.json`)) : [];
}

async function runSync({ quiet = false, say = toast } = {}) {
  if (st.syncing || !st.cfg) return;
  st.syncing = true;
  try {
    const res = await sync(st.cfg, (n, total) => { if (total > 1) say(`Downloading ${n} of ${total}`, 60000); });
    // Afrikaans always (small); Strong's once it has been used, in the same go, so its places fit the text.
    let more = await syncExtra(st.cfg, 'af').catch(() => 0);
    if (await db.get('extra', 'strongs/lexicon.json')) { more += await syncExtra(st.cfg, 'strongs'); strong.lex = null; }
    await db.meta.set('syncedAt', Date.now());
    await loadIndex();
    await loadNames();
    const books = res.changed.filter((n) => /^\d\d-/.test(n)).length;
    if (res.changed.length || res.removed.length || more) {
      say(books ? `Updated: ${books} book${books === 1 ? '' : 's'}` : 'Updated');
      if (st.file && st.books.some((b) => b.file === st.file)) {
        const y = topVerse();
        await openBook(st.file, y ? Number(y.dataset.i) : null);
      } else if (st.books.length) await openBook(st.books[0].file, 0);
    } else if (!quiet) say('Up to date');
    return true;
  } catch (err) {
    say(navigator.onLine === false ? 'Offline. Reading the copy on this phone.' : err.message, 4000);
    throw err;
  } finally {
    st.syncing = false;
  }
}
// Update: the text from the translation repo, then the app itself. If a newer
// app is online (its release name differs from this one's), reload into it.
// The Update row: the menu stays open; the row's right side shows the progress,
// then the app version again (owner, 2026-12-07).
let updating = false;
function showVersion() {
  if (!$('#upd-status')) return; // an older page still on screen: the next reload brings the row
  $('#upd-status').innerHTML = '<b id="rel-name"></b><span id="rel-at"></span>';
  $('#rel-name').textContent = RELEASE.name;
  $('#rel-at').textContent = whenShort(RELEASE.at);
}
function rowSay(msg) { const el = $('#upd-status'); if (el) el.textContent = msg; else toast(msg); }
async function update() {
  if (updating) return;
  updating = true;
  const row = $('#menu-sync');
  row.classList.add('busy');
  rowSay('Checking...');
  let reload = false;
  try {
    await runSync({ say: rowSay });
    const src = await (await fetch(`js/version.js?${Date.now()}`, { cache: 'no-store' })).text();
    const name = src.match(/name: '([^']*)'/)?.[1];
    if (name && name !== RELEASE.name) {
      rowSay(`New app: ${name}`);
      reload = true;
      const reg = await navigator.serviceWorker?.getRegistration();
      await reg?.update().catch(() => {});
      setTimeout(() => location.reload(), 900);
    }
  } catch (e) { /* the row already says what went wrong, or offline: keep this version */ }
  row.classList.remove('busy');
  updating = false;
  if (!reload) setTimeout(() => { if (!updating) showVersion(); }, 2200);
}
$('#menu-sync').addEventListener('click', update);

// ---------- setup ----------
function openSetup(cancelable) {
  closeSheets();
  const moved = st.cfg?.repo === OLD_REPO;
  $('#repo-in').value = moved ? DEFAULT_REPO : st.cfg?.repo || DEFAULT_REPO;
  $('#token-in').value = moved ? '' : st.cfg?.token || '';
  $('#setup-msg').textContent = moved ? 'The text has moved. Paste its new access key.' : '';
  $('#connect-btn').textContent = cancelable ? 'Save and update' : 'Start reading';
  $('#setup details').open = false;
  $('#setup-cancel').classList.toggle('hidden', !cancelable);
  show('#setup');
}
$('#menu-settings').addEventListener('click', () => { stamp(); openSetup(true); commit('setup'); });
$('#setup-cancel').addEventListener('click', () => (history.state?.view === 'setup' ? history.back() : openBook(st.file)));
$('#connect-btn').addEventListener('click', async () => {
  const repo = $('#repo-in').value.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\/$/, '');
  const token = $('#token-in').value.trim();
  const msg = $('#setup-msg');
  msg.classList.remove('err');
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !token) {
    msg.textContent = token ? 'The repository should look like owner/name.' : 'Paste your access key first.';
    if (token) $('#setup details').open = true;
    msg.classList.add('err');
    return;
  }
  st.cfg = { repo, token, apiBase: localStorage.apiBase || undefined };
  $('#connect-btn').disabled = true;
  msg.textContent = 'Getting the books...';
  try {
    await runSync({ quiet: true, say: (m) => { msg.textContent = m; } });
    await db.meta.set('cfg', { repo, token });
    if (!st.books.length) { msg.textContent = 'Connected, but no books found yet.'; return; }
    const last = await db.meta.get('book');
    await openBook(st.books.some((b) => b.file === last) ? last : st.books[0].file);
    history.replaceState(here(), '');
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
  let room = false;
  try { room = Boolean(localStorage.moodRoom); } catch (e) { /* private mode */ }
  setMood(room);
  setTheme(savedTheme());
  await setNums(Boolean(await db.meta.get('nums')));
  await setStrong(Boolean(await db.meta.get('strongs')));
  af.on = Boolean(await db.meta.get('af'));
  await setXrefs(Boolean(await db.meta.get('xrefs')));
  await setMeanings((await db.meta.get('meanings')) || {});
  chrono = Boolean(await db.meta.get('chrono'));
  const size = await db.meta.get('size');
  await setSize(size ?? 2);
  await setSpacing((await db.meta.get('lh')) ?? 2);
  await loadIndex();
  await loadNames();
  if (!st.cfg) { openSetup(false); return; }
  const last = await db.meta.get('book');
  if (st.books.length) {
    await openBook(st.books.some((b) => b.file === last) ? last : st.books[0].file);
    history.replaceState(here(), '');
    if (st.cfg.repo === OLD_REPO) openSetup(true); // read on with Cancel; Connect moves to the data repo
    // A phone new to Afrikaans gets the books in the background.
    if (!af.books.size) syncExtra(st.cfg, 'af').then(loadAf).then(showLang).catch(() => {});
  } else openSetup(false);
}
start();
