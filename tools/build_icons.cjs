// Draws the app's icons: the crystal L. Run `node tools/build_icons.cjs` (needs Playwright and internet for the font).
// The crystal is the one in js/app.js (GEM), without its glare; change both together.
const { readFileSync, writeFileSync } = require('fs');
const { join } = require('path');
const { chromium } = require('playwright');
const root = join(__dirname, '..');
const src = readFileSync(join(root, 'js/app.js'), 'utf8');
const GEM = new Function(`${src.slice(src.indexOf('const GEM = '), src.indexOf('})();', src.indexOf('const GEM = ')) + 5)} return GEM;`)();
(async () => {
  const b = await chromium.launch();
  // [file, size, the crystal's share of it, corner radius]; the maskable one keeps inside the circle a phone may cut.
  for (const [file, px, share, r] of [['icon-192', 192, 0.76, 0.22], ['icon-512', 512, 0.76, 0.22], ['icon-maskable-512', 512, 0.6, 0]]) {
    const p = await b.newPage({ viewport: { width: px, height: px } });
    const g = px * share;
    await p.setContent(`<link href="https://fonts.googleapis.com/css2?family=Spectral:wght@700&display=block" rel="stylesheet">
      <style>body{margin:0;background:transparent}.bg{width:${px}px;height:${px}px;border-radius:${px * r}px;background:#F7F4EE;display:grid;place-items:center}
      .g{--l:#CDB5FF;--m:#8E5CF0;--d:#54299F;position:relative;width:${g}px;height:${g}px}svg{width:100%;height:100%;display:block;overflow:visible}.on,.off{display:none}
      span{position:absolute;inset:0;display:grid;place-items:center;font:700 ${g * 0.58}px/1 Spectral;color:#fff;text-shadow:0 ${g * 0.02}px ${g * 0.05}px #3A1A78}</style>
      <div class="bg"><div class="g">${GEM}<span>L</span></div></div>`, { waitUntil: 'networkidle' });
    if (!await p.evaluate(() => document.fonts.ready.then(() => document.fonts.check('700 20px Spectral') && document.fonts.size > 0))) throw new Error('font missing');
    writeFileSync(join(root, 'icons', `${file}.png`), await p.screenshot({ omitBackground: true }));
  }
  await b.close();
})();
