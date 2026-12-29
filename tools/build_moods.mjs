// Writes css/moods.css: the interface colour for each set of crystals that is on (owner, 2026-12-29).
// Run: node tools/build_moods.mjs
// Every mood uses the same lightness as today's lilac and only turns the hue (OKLCH), so words stay as easy to read.
// The script stops if any words on a button fall under a contrast of 4.5.
import { writeFileSync } from 'node:fs';

const HUE = { green: 155, blue: 252, orange: 52, violet: 300, 'green-orange': 88, 'blue-orange': 338,
  'green-violet': 198, 'blue-violet': 276, 'orange-violet': 16, pearl: null };
const NOTE = { 'green-orange': 'gold', 'blue-orange': 'plum', 'green-violet': 'teal', 'blue-violet': 'indigo',
  'orange-violet': 'ruby', pearl: 'all three' };

// OKLCH to [r, g, b]; the chroma is lowered until the colour fits a screen.
function rgb(L, C, H) {
  for (let c = C; ; c -= .004) {
    const a = c * Math.cos(H * Math.PI / 180), b = c * Math.sin(H * Math.PI / 180);
    const l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
    const v = [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s];
    if (c <= 0 || v.every((x) => x >= -.0005 && x <= 1.0005)) {
      return v.map((x) => Math.min(1, Math.max(0, x))).map((x) => Math.round(255 * (x <= .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055)));
    }
  }
}
const lum = (v) => { const [r, g, b] = v.map((x) => x / 255).map((x) => (x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * g + .0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
const hex = (v) => '#' + v.map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();

let out = `/* Made by tools/build_moods.mjs: change that file, not this one.
   The interface takes the colour of the crystals that are on (html[data-mood], set in js/app.js); two mix into a new one.
   Buttons and lights always; the page behind the text too with html[data-room] (the menu's Crystal colour row). */\n`;
for (const [mood, hue] of Object.entries(HUE)) {
  const k = hue === null ? 0 : 1, H = hue ?? 90;
  if (NOTE[mood]) out += `/* ${NOTE[mood]} */\n`;
  for (const dark of [false, true]) {
    const o = (L, C, base) => rgb(L, C * k + base, H);
    const t = dark
      ? { accent: o(.5, .13, .012), ink: o(.83, .085, .012), lilac: o(.7, .11, .012), soft: o(.37, .05, .004), glow: o(.74, .17, .01),
        bg: o(.265, .035, .003), card: o(.31, .028, .002), rim: o(.27, .035, .002), line: o(.38, .03, .003), tint: [0, 0, 0] }
      : { accent: o(.45, .125, .012), ink: o(.44, .125, .012), lilac: o(.67, .11, .012), soft: o(.92, .04, .004), glow: o(.66, .19, .01),
        bg: o(.945, .028, .003), card: o(.975, .012, .002), rim: o(.915, .045, .004), line: o(.88, .03, .003), tint: o(.42, .11, 0) };
    const paper = dark ? [59, 59, 63] : [255, 254, 251], small = dark ? [205, 195, 175] : [108, 104, 112];
    for (const [what, a, b] of [['button', t.accent, [255, 254, 251]], ['chip', t.ink, t.soft], ['on paper', t.ink, paper], ['on card', t.ink, t.card], ['small print', small, t.bg]]) {
      if (contrast(a, b) < 4.5) throw new Error(`${mood} ${dark ? 'dark' : 'light'}, ${what}: contrast ${contrast(a, b).toFixed(2)}`);
    }
    const sel = `html${dark ? '.dark' : ':not(.dark)'}[data-mood="${mood}"]`;
    out += `${sel} { --accent: ${hex(t.accent)}; --lilac: ${hex(t.lilac)}; --lilac-ink: ${hex(t.ink)}; --lilac-soft: ${hex(t.soft)}; --glow: ${t.glow.join(', ')}; }\n`;
    out += `${sel}[data-room] { --bg: ${hex(t.bg)}; --card: ${hex(t.card)}; --clay-rim: ${hex(t.rim)}; --line: ${hex(t.line)}; --clay-tint: ${t.tint.join(', ')}; }\n`;
  }
}
out += `/* Pearl: all the colours together are white light, so quiet buttons with a rainbow edge. */
html[data-mood="pearl"] { --prism: linear-gradient(90deg, #1FAA6E, #2F7DDC, #8C5CF0, #E04682, #F08C28); }
html[data-mood="pearl"] :is(.book-btn, .pos-btn) { position: relative; }
html[data-mood="pearl"] :is(.book-btn, .pos-btn)::after { content: ""; position: absolute; left: 0; right: 0; bottom: -3px; height: 3px; border-radius: 2px; background: var(--prism); }
html[data-mood="pearl"] .book-head::after { background: var(--prism); }
html[data-mood="pearl"] .reader .text { background: var(--prism) top / 100% 5px no-repeat, var(--paper); }
`;
writeFileSync(new URL('../css/moods.css', import.meta.url), out);
