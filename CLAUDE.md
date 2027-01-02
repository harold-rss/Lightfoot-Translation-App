# CLAUDE.md: Lightfoot-Translation-App

Harold's reader for the Lightfoot Translation (a PWA, like `harold-rss/notes-app`).
**Public repo: never commit the translation's text, tokens or personal data here.**
The text lives in the private repo `harold-rss/Lightfoot-Translation`; its
`scripts/render.py` writes `output/app/` (one JSON per book, `index.json`, `names.md`).
A GitHub workflow there (`.github/workflows/sync-app-data.yml`, no agent) copies that folder on
every push to `main` into the private data repo `harold-rss/Lightfoot-Translation-App-Data`
(same path, `output/app/`). The app's Sync reads only the data repo, read-only, with a token
for that repo alone (2026-12-12). A phone still set to the old repo is asked once for the new token.

## Rules
- Plain HTML/CSS/ES modules, no build step and no dependencies. Keep it that way.
- Harold is learning: explain changes in plain language. Times are UTC+2.
- Personal repo: Claude may merge its own branches into `main`.
- **Bump `VERSION` in `sw.js` on every change** to app files, or phones keep the old version.
  The service worker fetches app files with `cache: 'no-cache'` so a phone never mixes an old
  page with new scripts (that broke the menu once, 2026-12-07).
- **Changes go live at once** (owner, 2026-12-27): test, merge to `main`, push, then say what changed, with screenshots. No preview or approval step (confirmed 2026-12-29).
- **Name every push** in `js/version.js`: `RELEASE = {name, at}`: a short, quirky name that says
  what the push did ("Ghost Five", "Lines Breathe Now") and its date and time (UTC+2).
  Names may run to about 3-4 words / 20 characters (what fits a 360px phone) for detail and quirk (owner, 2026-12-07);
  the row cuts anything longer with "..." The menu shows it
  in the Update row so the owner sees at a glance which version the phone runs (owner, 2026-12-07).
- The menu's Update row syncs the text, then checks `js/version.js` online and reloads into a
  newer app. The menu stays open while it runs: the icon spins and the row's right side shows
  the progress, then the version again (owner, 2026-12-07). There is no sync button in the top bar.
- Two themes: light (a light beige, lightened 2026-12-07; grey, light purple, the Lightfoot portal's colours) and dark
  (charcoal grey with beige text, owner's request 2026-12-06; the beige made lighter and creamier 2026-12-27), picked in the menu's Theme row:
  Light / Dark / System (System follows the phone's setting live; `localStorage.theme`, owner 2026-12-08).
  Light declares `color-scheme: only light` (meta `#color-scheme` and `:root`; Dark sets `dark`): "only" forbids a phone
  in dark mode from force-darkening Light (Chrome's Auto Dark Theme). "light dark" did not stop it (2026-12-10).
- Copy (owner, 2026-12-10): one tap on a verse picks it (lilac); tap more to add, tap again to drop. The copy bar
  reads "Copy 3 verses" and an X clears; the reference lists them ("Exodus 18:11-12, 14"). Long-press still selects
  words: "Copy verse" (whole verses touched) and "Copy text" (just the selection). All end with the reference.
- Body text is left-aligned, not justified (justify left big gaps on a phone, owner 2026-12-10).
- An empty go-to box: Go reads from the book/chapter picked in the sheet (or stays put if none was picked).
  Colours live only in the CSS variables at the top of `css/app.css`.
- Style: **crystal cut** (owner, 2027-01-02, picked from pictures: "more professional and industry standard, while keeping the quirks"):
  every button is cut like the crystals, two corners really cut off (`clip-path`), a light and a dark facet, one font (Karla). Full
  colour = main or on, pale = the others. All in the "Crystal cut" block at the end of `css/app.css`; give a new button a place in its
  lists. It replaced the clay buttons (2026-12-08) and the light strips (2026-12-14); cards, fields and switches stay soft clay.
- Names of God in the text are tappable; their meanings come from `names.md`
  (the bold terms). Words there that are not names of God are listed in `NOT_NAMES`
  in `js/app.js`; `ONLY_IN` limits a name to some books (Elah: Ezra, Daniel).
- The text stays plain (the owner's decision): no headings; chapter and verse numbers
  only when the switch is on. Exception: Psalms, 150 separate poems, each start on their
  own with a small "Psalm N" label (owner, 2026-12-07); no chapter number there.
  A psalm's title (`{h: 1}` piece, from `render.py`) stands on its own line in italics.
  Poetry books (Psalms, Proverbs, Lamentations, Song of Songs: `POETRY` in `js/app.js`)
  put each verse on its own line, left-aligned with a hanging indent (owner, 2026-12-07).
  The go-to sheet has one fixed height (72vh), whatever list it shows; its header (`.go-head`: typing box, chips, or the
  names link and Chronological) always stays visible while the list scrolls (owner, 2026-12-28).
  The menu has three groups (owner, 2027-01-02): On the page (numbers, Strong's, names, words, cross references, language), Look (theme,
  crystal colour, text size and line spacing in one row, 5 steps, `SPACINGS`), App (names of God, update, connection). It must fit a 760px
  high phone without scrolling.
  The menu keeps each row to one line. Update and the app version share one row: "Update" on
  the left, the release name and time on the right (owner, 2026-12-07).
- One button in the bar ("Psalms 23:4") opens the go-to sheet: chapters of this book,
  chips "Psalms ⌄" (to the book list) and "Psalm 23 ⌄" (to the chapter grid), and a box that takes "ps 23 4", "Gen 3.14",
  "3.14" (owner, 2026-12-07: book and verse selector as one button).
  Picking a book or chapter moves the reader behind the sheet at once (book opens at its
  top, chapter scrolls to its start); tapping outside the sheet reads from there (owner, 2026-12-07).
  Jumps glide (a long way is cut to the last screen; 0.3 s, fast start) and a new book slides in.
  Motion is short and crisp (owner, 2026-12-07): number ~1.2 s, swells ~0.45 s, sheets 0.13 s. No popups
  (owner, 2026-12-07): attention goes to the text itself. Book: its title swells purple.
  Chapter: a big purple number appears in front of the text where it starts and fades (owner, 2026-12-07) (numbers on:
  the chapter number swells; Psalms: the "Psalm N" label swells). The landing verse lights up.
- Welcome screen and logo (owner, 2027-01-02): a violet crystal with a white L (`.logo`, the same `GEM`), one field "Your access key" (the
  GitHub token); the repository sits folded under "Where the text comes from". The icons in `icons/` are the same crystal, drawn by
  `tools/build_icons.cjs`. The wording for readers never says token, sync or repository outside that fold.
- Word search (owner, 2027-01-02): the go-to box searches the whole Bible for anything that is not a place (`runSearch`, `findWords`).
  Whole words; the phrase, else all the words, else beginnings. A verse is found by any form its names can take (`readings`) and shown
  in that form. Tabs All / Old / New; while typing, "Search for “mark”" on top of the list, since a word can be a book's name too;
  the last search stays one tap away on the book list. Reads the language that is on (Afrikaans where a book has it).
- The phone's Back button walks the history (`history.pushState`): a sheet is a step
  (Back closes it; Back after previewing in the go-to sheet cancels to where you were),
  every jump and the names/setup pages are steps. At the first step Back leaves the app. Footnote markers are small raised numbers.
- The data format is made by `render.py` in the translation repo. Change both together.
- Book list (owner, 2026-12-14): Bible order kept, grouped by kind (Torah, History, Poetry and wisdom, Major and Minor
  prophets; Gospels, Acts, Paul's letters, Other letters, Revelation: `GROUPS` in js/app.js), each group on its own line of
  left-aligned clay tiles with short names (`ABBR`). (Organic coloured pools were tried and undone, owner 2026-12-28.) Strong ties across books (`LINKS`: Luke-Acts, Kings-Chronicles,
  John-1 John, Ephesians-Colossians, 2 Peter-Jude, Daniel-Revelation) get "↔ Acts" on the tile.
- The bar's book button opens the go-to sheet on the grouped book list (owner, 2026-12-14); the book chip leads to its chapters.
- Chronological (owner, 2026-12-18): a toggle beside "The names of God" (`.chrono-btn`; a matching pair since
  2027-01-02, was brown glass). On: books grouped by era in the order the events happened, letters in writing order (`CHRONO` in js/app.js),
  saved as `chrono` in IndexedDB meta.
- Chapter:verse is its own button beside the book button (`#bar-pos`, owner 2026-12-16): it opens this book's chapters,
  so you stay in the book and only change chapter or verse.
- Highlights and share (owner, 2026-12-14; 2026-12-16): tapped verses can be coloured, then Share (the phone's share sheet;
  copies on a PC). Six colours, no purple: sky, gold, mint, pink, peach, lime or none (`--mark-1..6`). Marks are kept on the phone by chapter:verse (`marks` in IndexedDB meta).
  The colours show (`#marks`) as soon as a verse is picked; one tap marks it. Dark colours made brighter 2026-12-27.
- **One bar along the bottom** (owner, 2027-01-02, picked from pictures; replaces the U of 2026-12-28, whose side arms covered words):
  book and chapter:verse (`.bar-nav`), then the four gems (verse numbers light blue, Strong's violet, names green and blue, words
  orange) and the menu (`.bar-side`). While picking (`.bar.picking`): copy, references, share and X (`#copybar`), with the highlight
  colours (`#marks`) in a row just above. Nothing may stand over the text again.
- `fitBar` (js/app.js) picks the book's name for the bar: full, short (`ABBR`), or short without its arrow, measured with the book's
  longest chapter:verse so it never changes while scrolling. A new button in the bar means checking all 66 books at 360px.
- The bar hides on any scroll down, slow too, and returns on any scroll up: 6px counted from where the
  finger turned (`turnY`), not per scroll event (owner, 2026-12-28). It stays while verses are picked.
- Scroll mark (`#rail`): one piece (owner, 2027-01-02: "just one with the verses on"), the chapter:verse label at the screen's edge, which is
  also the handle to drag; no track, no thumb, no browser scrollbar. Any scroll shows it; it fades 1.6 s after the finger holds still, in every book that
  scrolls (owner, 2026-12-29). The **reading line** is just under the row
  about 19% down the screen (`lineTop`, `rowFoot`, `posVerse`; the owner drew it twice). A verse becomes current when its own number crosses that line,
  scrolling down or up (`crossed`): going up, the verse before waits until its number has come down to the line, so nothing flips or lights at
  the top of the screen. Jumps land there, and that verse's number glows faint purple (`.lit`) while the bubble shows.
  Near a book's end the line runs down so the last verses count too.
- Swipe the text (owner, 2026-12-28): left goes to the next chapter, right to the previous one (`turnChapter`), on into the
  next or previous book at the ends. Swipes from the screen's edge stay the phone's own Back gesture.
- Verse references in notes (book list at the bottom and the footnote sheet) are links: "2 Kings 8:26", "Psalm 18:47",
  a bare "21:20" means this book. A book not on the phone stays plain text (`linkRefs`, `openRef`); since 2026-12-29 they open in the split screen.

## Data format (`output/app/NN-book.json`)
`{file, english, name, page, verses: [{c, v, s: [{t} | {p: 1, l: label|null, t}]}], notes: ["Genesis 18:22: ..."]}`
`s` are the verse's pieces; `p` starts a new paragraph (who speaks), `l` its label.
Note markers sit in the text as `[^1a]`: 1a..1z, 2a..9z, 234 per book (owner, 2026-12-17, app first);
the notes list and note sheet show the same label (`noteLabel`, `noteIndex`; old data with `[^1]` still reads).
Names sit in the text as `{n:KEY}`; `names.json` gives `{KEY: {render, hebrew, translit, meaning, gloss, god}}`.
`god: true` names and `word: true` kept Hebrew words (ruach, teaching, messenger, Azazel; class `nw`) are tappable spans
holding both forms (`.nh` name, `.ng` gloss). Two buttons in the bar between chapter:verse and the menu (owner, 2026-12-17:
"2 buttons. blue for names, orange for words"): blue Names (`#names-btn`, body `names-meaning`) and orange Words
(`#words-btn`, body `words-meaning`), each on/off, saved as `meanings` {names, words} in IndexedDB meta. Underlines are blue
for names, orange for words (`--names-blue`, `--words-orange`). The two buttons are cut gems with no text (owner, 2026-12-18), drawn as SVG (`GEM` in js/app.js): an octagon with uneven
bevel facets in three tones of one colour (`--l`, `--m`, `--d`), an angular white glare and a sparkle. Off and on are the same
bright gem (no dull off look); on is a touch brighter, glows, and its glare and sparkle move. The menu has a row for each
("Blue: God's names explained", "Orange: Hebrew and Greek words") with a small gem and a switch (`#names-toggle`,
`#words-toggle`). Design changes go live at once, no preview first (owner, 2026-12-27: "Always changes live"; replaces the preview rule of 2026-12-18). Meanings show in italics, still tappable. A tap shows the
name, Hebrew, gloss and "Modern Bibles: the LORD" (`modern`). Copy follows the mode (`nameText`). Data without tags
falls back to the older names.md regex (`NOT_NAMES`, `ONLY_IN`).
- Green crystal (owner, 2026-12-29: "green crystal to toggle normal names of God. Ie God, LORD"): `#names-btn` / `#names-seg`,
  body `names-modern`, saved as `meanings.modern`. It shows `modern` from names.json (span `.nm3`) with the article and capital its
  place needs (`modernNames` in js/app.js: "Adonai Yahweh" = "the Lord GOD", "O Yahweh" = "O LORD"); in Afrikaans `modernAf`: "die Here HERE", called on "Here HERE, hoe ..." (2026-12-31). Green and blue change the same
  names, so turning one on turns the other off; both off shows the names themselves. They are one crystal (owner, 2026-12-29:
  "on a pivot since they're connected"; a seesaw of two crystals "looks weird"): `#names-btn.turn`, `data-face`. Each tap turns it: half
  green and half blue (names as they stand), green, blue. The menu has one row for the pair, `#names-seg`: Yahweh / LORD / He Is (the Words row: Spirit / Ruach / + more).
- Light blue crystal (owner, 2026-12-29: "bring verses on or off into ui as a crystal, light blue opaque"): `#nums-btn`, the first gem in the bar, pale and
  milky so it is not taken for the names' clear blue; the same switch as the menu's `#nums-toggle` (`flipNums`).
- Crystal colour (owner, 2026-12-29): the interface takes the colour of the crystals that are on: `html[data-mood]`, set by
  `setMood` in js/app.js (call it after any crystal changes). Two mix: green+orange gold, blue+orange plum, green+violet teal,
  blue+violet indigo, orange+violet ruby; all three pearl with a rainbow edge; none the usual lilac. Menu row "Crystal colour":
  Buttons (buttons and lights) or Whole page (backdrop and sheets too: `html[data-room]`, `localStorage.moodRoom`). The text, its
  paper card, and the picked verse (`--pick`) never change colour. `css/moods.css` is made
  by `node tools/build_moods.mjs`, which also checks contrast (4.5): change the colours there. The verse-number crystal is not in the mix.
- Dark highlights (owner, 2026-12-29: "lighter ... pink more pinky"): light, clear colours with dark words on them; mark 4 is pink in both themes.
- Cross references (owner, 2026-12-29: "verse references between verses", "clickable with a split screen"): menu switch, body `xrefs`,
  a small ↔ after each verse (`.xr`); a picked verse has the same button in the copy bar. The split (`#split`, `openSplit`) shows the
  referenced chapter below the reader; it is a history step, its top edge drags, "Open" goes there. Data: `data/xrefs/NN.json`, verse
  numbers only, from OpenBible.info (CC BY, credit in the split), built by `tools/build_xrefs.py`; cached apart (`XREFS` in sw.js:
  bump it when the data changes).
- Orange has three steps (owner, 2026-12-29: "words show the 2 or 3 we have in brackets"): English, original, and original with
  `senses` from names.json, "ruach (breath, wind, spirit)" (body `words-senses`; menu `#words-seg`).
- Strong's (owner, 2026-12-29): violet crystal, body `strongs`. No lines under the words (owner, 2027-01-02): switching it on says "Tap any word". `strongs/NN-book.json` in the data repo ties character places in a verse
  to a number, `strongs/lexicon.json` explains it (STEPBible, CC BY 4.0, credit in the sheet). About 12 MB, fetched when first switched on
  (`getStrongs`), then with every Update. Places that do not fit the text on the phone are left out (`loadStrong`).
- Afrikaans (owner, 2026-12-29): `af/` in the data repo (index, books, names overrides). the menu's Language row (`#af-row`, in the bar until
  2027-01-02) shows only in books listed in `af/index.json`; a `draft: true` book says so under its title. Strong's is English text only.
- Extra folders (`strongs`, `af`) are kept in the IndexedDB store `extra`, synced by `syncExtra` in js/sync.js.
- The Words button (owner, 2026-12-25: "button on should be the og language closest, button of just the english"): off is
  plain English for every `word: true` entry (spirit, teaching, emissary), on is its `translit` (ruach, torah, apostolos;
  "kavod / doxa" by testament). `forms` in js/app.js picks both. The blue Names button is unchanged (off name, on meaning).
- Sheets close with a swipe down (owner, 2026-12-08): `js/swipe.js` `swipeToClose(sheet, close)`; drag from anywhere
  while the sheet's list is at the top; past a third of its height or a flick closes it, else it springs back.
  Put `data-noswipe` on anything inside a sheet that needs vertical drags of its own.

## Layout
```
index.html            reader, names page, setup, sheets
css/app.css           the one theme
css/moods.css         crystal colours (made by tools/build_moods.mjs)
js/app.js             reading, books, menu, names page, setup
js/sync.js            read-only sync with GitHub (contents list + blobs, by sha)
js/db.js              IndexedDB wrapper (files, meta)
data/xrefs/           verse to verse references (numbers only)
tools/                build_xrefs.py, build_moods.mjs, build_icons.cjs
sw.js                 offline cache of app files and fonts
```

## Testing locally
`python3 -m http.server 8000` in this folder. To test without the real repo, run a fake
GitHub API that serves `/repos/<repo>/contents/output/app` and `/git/blobs/<sha>`, and set
`localStorage.apiBase` to it before connecting.
