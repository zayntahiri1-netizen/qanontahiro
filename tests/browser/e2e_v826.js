// v8.26 — في متصفح حقيقي على dist/app (دون اتصال): الفروع التسعة عشر كتباً في الردهة، والفروع الستة الجديدة بأغلفتها وأسمائها؛
//   و«الامتحان المخصص» بمصفاة أنواع (الكل/سؤال/مسألة/نازلة/لغز) يتغير بها عدد البنود؛ واللغز بشارته وزر «تلميح» في ورقة السؤال؛
//   و«إحصاءاتي» تعدّ الألغاز؛ ورمز «تحدَّ صديقاً» لفرع جديد (رقمه فوق C بالأساس 36) يُقبل ويُفتح بأسئلة ذلك الفرع.
// يحتاج python3 build.py أولاً، ويخدم dist/app بنفسه (لا منفذ ثابت).
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.resolve(__dirname, '..', '..'), APP = path.join(ROOT, 'dist', 'app');
const OUT = process.env.QT_SHOTS || path.join(os.tmpdir(), 'qt-shots'); fs.mkdirSync(OUT, { recursive: true });
const BANKJ = JSON.parse(fs.readFileSync(path.join(APP, 'questions.json'), 'utf8'));
const NB = BANKJ.branches.length;
const NEW = ['private_intl', 'professions', 'public_finance', 'insurance', 'intellectual_property', 'urbanism'];
const errs = [];
const ok = (c, m) => { if (!c) { errs.push('FAIL: ' + m); console.log('✗', m); } else console.log('✓', m); };
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.woff': 'font/woff', '.woff2': 'font/woff2',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(APP, p); if (!f.startsWith(APP) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });

async function enter(page, URL0, alias) {
  await page.goto(URL0);
  await page.waitForSelector('#alias'); await page.fill('#alias', alias); await page.click('#enter');
  const c = await page.waitForSelector('#tgate #tgC', { timeout: 8000 }).catch(() => null);
  if (c) { await c.check(); await page.click('#tgY'); await page.waitForSelector('#tgate', { state: 'detached', timeout: 4000 }).catch(() => null); }
  const b = await page.waitForSelector('#onbs', { timeout: 2500 }).catch(() => null); if (b) await b.click();
  await page.waitForSelector('#lobby:not(.hidden)', { timeout: 8000 });
  const x = await page.$('#rcx'); if (x) await x.click().catch(() => {});
  await page.keyboard.press('Escape').catch(() => {});
}

(async () => {
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const URL0 = `http://127.0.0.1:${srv.address().port}/index.html`;
  const browser = await chromium.launch();
  for (const [lang, loc] of [['ar', 'ar-MA'], ['fr', 'fr-FR'], ['en', 'en-US']]) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: loc, serviceWorkers: 'block' });
    await ctx.route(u => !/^http:\/\/127\.0\.0\.1/.test(u.href), r => r.abort());
    const page = await ctx.newPage();
    page.on('pageerror', e => errs.push(lang + ' pageerror: ' + e.message));
    await enter(page, URL0, lang === 'ar' ? 'سلمى' : 'Salma');
    // لغة الواجهة كما يغيرها المستخدم من الإعدادات (اللغة لا تتبع لغة المتصفح)
    if (lang !== 'ar') { await page.evaluate(l => { S.lang = l; paintLobby(); buildRail(); }, lang); await page.waitForTimeout(400); }
    // ١) الفروع كتباً، والجديدة بأغلفتها وأسمائها داخلها
    await page.waitForFunction(() => [...document.querySelectorAll('#track .card.bk img')].every(i => i.complete && i.naturalWidth > 0), null, { timeout: 8000 }).catch(() => {});
    const BK = await page.evaluate(NEW => { const c = [...document.querySelectorAll('#track .card.bk')];
      return { n: new Set(c.map(x => x.dataset.b)).size,
               fresh: NEW.map(id => { const el = c.find(x => x.dataset.b === id); const t = el && el.querySelector('.bkt'), im = el && el.querySelector('img');
                 return { id, img: !!im && im.naturalWidth > 0, name: t ? t.textContent.trim() : '', fit: !!t && t.scrollHeight <= t.clientHeight + 1 && t.scrollWidth <= t.clientWidth + 1,
                          fs: t ? parseFloat(t.style.fontSize || getComputedStyle(t).fontSize) : 0 }; }) }; }, NEW);
    ok(BK.n === NB, `${lang}: ${NB} فرعاً كتباً في الردهة (${BK.n})`);
    const bad = BK.fresh.filter(f => !f.img || !f.name || !f.fit || f.fs < 9.5);
    ok(!bad.length, `${lang}: الفروع الستة الجديدة بأغلفتها وأسمائها داخلها ${JSON.stringify(bad)}`);
    const names = Object.fromEntries(BANKJ.branches.map(b => [b.id, b[lang]]));
    ok(BK.fresh.every(f => f.name.replace(/\s+/g, ' ').includes(names[f.id].split(' ')[0])), `${lang}: أسماء الفروع الجديدة بلغة الواجهة على أغلفتها ${JSON.stringify(BK.fresh.map(f => f.name))}`);
    if (lang === 'ar') {
      const card = await page.$('#track .card.bk[data-b="urbanism"]');
      if (card) await card.screenshot({ path: path.join(OUT, 'v826-urbanism-card.png') }).catch(() => {});
    }

    // ٢) الامتحان المخصص: مصفاة الأنواع
    await page.evaluate(() => { openBuilder(); });
    await page.waitForSelector('#exb [data-ty="riddle"]');
    const pool = async () => +(await page.$eval('#exb p.meta', e => e.textContent)).match(/\d+/)[0];
    const all = await pool();
    await page.click('#exb [data-ty="riddle"]');
    const onlyR = await pool();
    const wantR = BANKJ.questions.filter(q => q.type === 'riddle' && q.conf !== 'r').length;
    ok(onlyR === wantR && onlyR < all, `${lang}: مصفاة «لغز» تحصر البنود في الألغاز الموثقة (${onlyR} = ${wantR} من ${all})`);
    await page.click('#exb [data-ty="problem"]');
    const rp = await pool(), wantRP = BANKJ.questions.filter(q => (q.type === 'riddle' || q.type === 'problem') && q.conf !== 'r').length;
    ok(rp === wantRP, `${lang}: «لغز» و«مسألة» معاً (${rp} = ${wantRP})`);
    ok(await page.$eval('#exb [data-ty="*"]', e => e.getAttribute('aria-pressed')) === 'false', `${lang}: «الكل» غير مختار حين تُختار أنواع`);
    await page.click('#exb [data-ty="*"]');
    ok(await pool() === all, `${lang}: «الكل» يعيد البنك كله`);
    if (lang === 'ar') await page.screenshot({ path: path.join(OUT, 'v826-builder.png') });
    await page.click('#exb [data-ty="riddle"]');
    await page.click('#exgo');
    await page.waitForSelector('#quiz .stem');
    // ٣) ورقة اللغز: الشارة وزر التلميح
    const tag = await page.$eval('#quiz .qtools .tag', e => e.textContent.trim());
    const want = { ar: 'لغز', fr: 'Énigme', en: 'Riddle' }[lang];
    ok(tag === want, `${lang}: شارة «${want}» على اللغز (${tag})`);
    const cur = await page.evaluate(() => S.sess && S.sess.queue[S.sess.i] && S.sess.queue[S.sess.i].id).catch(() => null);
    const q = BANKJ.questions.find(x => x.id === cur);
    if (q && q.hint) {
      await page.click('#qhn');
      ok(await page.$eval('#quiz .qhint', e => e.textContent.trim().length > 3).catch(() => false), `${lang}: زر «تلميح» يكشف التلميح`);
    } else ok(!!q, `${lang}: اللغز الأول من البنك (${cur})`);
    if (lang === 'ar') await page.screenshot({ path: path.join(OUT, 'v826-riddle.png') });
    await page.evaluate(() => { closeQuiz(); });

    // ٤) إحصاءاتي تعدّ الألغاز
    await page.evaluate(() => { S.p.byType = Object.assign({}, S.p.byType, { riddle: { a: 3, c: 2 } }); openAnalytics(); });
    const bars = await page.$$eval('.sheet .row .nm', x => x.map(e => e.textContent)).catch(() => []);
    ok(bars.some(t => t.includes(want)), `${lang}: «${want}» بين أنواع «إحصاءاتي»`);
    await page.keyboard.press('Escape').catch(() => {});

    // ٥) رمز التحدي لفرع جديد
    if (lang === 'ar') {
      const i = BANKJ.branches.findIndex(b => b.id === 'urbanism'), k = i.toString(36).toUpperCase();
      const res = await page.evaluate(([k, id]) => { const code = makeCode(k, 5), c = parseCode(code);
        return { code, ok: !!c, scope: c && c.scope, br: c ? [...new Set(duelQueue(c).map(q => q.branch))] : [], txt: duelInText('تحداني: ' + code) === code }; }, [k, 'urbanism']);
      ok(res.ok && res.scope === k && res.br.length === 1 && res.br[0] === 'urbanism' && res.txt,
         `ar: رمز التحدي لفرع «التعمير» (${res.code}) يُقبل ويحمل أسئلته وحدها ${JSON.stringify(res.br)}`);
    }
    await ctx.close();
  }
  await browser.close(); srv.close();
  if (errs.length) { console.log('\n' + errs.join('\n')); process.exit(1); }
  console.log('\n✓ v8.26: الفروع التسعة عشر، ومصفاة الأنواع، واللغز وتلميحه، وإحصاءات الألغاز، ورمز التحدي للفروع الجديدة');
})().catch(e => { console.error(e); process.exit(1); });
