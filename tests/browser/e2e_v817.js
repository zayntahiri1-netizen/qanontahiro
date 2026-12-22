// v8.17 — التطبيق في جذر الموقع (‎https://qanon-47831.web.app بدل ‎/app/)، في متصفح حقيقي على نسخة من dist/site:
//   • الجذر هو التطبيق (شاشة الدخول) بوصفه ومعاينته، وصفحة التعريف في ‎/about، والصفحات القانونية تشير إليهما، ولا رابط إلى ‎/app/
//   • العنوان القديم ‎/app/ ينقل إلى الجذر بالرابط نفسه (#duel= و?…)
//   • من فتح التطبيق من ‎/app/ قبلُ (عامل خدمة قديم يخزّن كل شيء): «النشر» يضع مكانه عاملاً يُفرغ ذاكرته القديمة ويُلغي نفسه
//     وينقل نافذته إلى الجذر بالرابط نفسه، وتبقى بياناته (التخزين للنطاق كله) وذاكرة التطبيق الجديد
//   • عامل الخدمة الجديد في الجذر يخزّن ملفات التطبيق وحدها، لا صفحات الموقع الأخرى (‎/about والخصوصية…)
//   • firebase.json: ملفات ‎/app/ القديمة تُحوَّل إلى الجذر، ولا تحويل لـ ‎/app/ ولا ‎/app/sw.js (المتصفح يرفض عامل خدمة محوَّلاً)
// يُخدم الموقع المبني من مجلد مؤقت على منفذ خاص (8767)، فيُحاكى «النشر» بتبديل ملفات ‎/app/ على القرص.
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path'), os = require('os'), fs = require('fs');
const ROOT = path.resolve(__dirname, '..', '..');
const OUT = process.env.QT_SHOTS || path.join(os.tmpdir(), 'qt-shots'); fs.mkdirSync(OUT, { recursive: true });
const SITE = path.join(ROOT, 'dist', 'site');
const PORT = +(process.env.QT_V817_PORT || 8767), BASE = `http://localhost:${PORT}`;
const errs = [];
const ok = (c, m) => { if (!c) { errs.push('FAIL: ' + m); console.log('✗', m); } else console.log('✓', m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const CODE = 'QT-1A2B3C-XA-K7';

// عامل الخدمة القديم (كما كان في ‎/app/ قبل v8.17): يخزّن القشرة أولاً ويجيب من الذاكرة قبل الشبكة
const OLD_SW = `const V='qt-8.16.1';
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(['./', './index.html'])).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => { const r = e.request; if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith(caches.match(r, { ignoreSearch: true }).then(m => m || fetch(r).then(res => { const cp = res.clone(); caches.open(V).then(c => c.put(r, cp)); return res; }))); });`;
const OLD_PAGE = `<!DOCTYPE html><html lang="ar"><meta charset="utf-8"><title>old</title><p id="old">التطبيق القديم في /app/</p>
<script>localStorage.setItem('qt:u:last', JSON.stringify({ alias: 'قديم', lang: 'ar' })); navigator.serviceWorker.register('./sw.js');</script></html>`;

(async () => {
  ok(fs.existsSync(path.join(SITE, 'index.html')) && fs.existsSync(path.join(SITE, 'about.html')), 'البناء: dist/site/index.html (التطبيق) وabout.html (التعريف)');
  // ===== firebase.json: تحويل ملفات ‎/app/ القديمة، دون ‎/app/ نفسه ولا ‎/app/sw.js =====
  const fb = JSON.parse(fs.readFileSync(path.join(ROOT, 'firebase.json'), 'utf8')).hosting;
  const reds = fb.redirects || [];
  // نمط firebase.json (‎/:name* بقية المسار، و:name مقطع، و** و*) إلى تعبير منتظم
  const globRe = g => new RegExp('^' + g.split(/(\/:\w+\*|:\w+|\*\*|\*)/).map(t => /^\/:\w+\*$/.test(t) ? '(?:/.*)?' : /^:\w+$/.test(t) ? '[^/]+'
    : t === '**' ? '.*' : t === '*' ? '[^/]*' : t.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('') + '$');
  const hits = p => reds.filter(r => r.source ? globRe(r.source).test(p) : new RegExp(r.regex).test(p));
  ok(['/app/questions.json', '/app/lib/civil.json', '/app/juris/index.json', '/app/img/tok-badge.webp', '/app/fonts/qt-naskh.woff', '/app/icon-192.png', '/app/manifest.webmanifest']
       .every(p => hits(p).length === 1 && hits(p)[0].type === 301 && !/\/app\//.test(hits(p)[0].destination)),
     'firebase.json: ملفات ‎/app/ القديمة (البنك والمكتبتان والصور والخطوط والأيقونات) تُحوَّل إلى الجذر بـ 301');
  ok(['/app', '/app/', '/app/index.html', '/app/sw.js', '/', '/about', '/c/QT-1-XA-00', '/r/ABCDEF'].every(p => !hits(p).length),
     'ولا تحويل لـ ‎/app/ نفسه ولا ‎/app/sw.js ولا لصفحات الموقع');
  ok((fb.headers || []).some(h => h.source === '/lib/**' && h.headers.some(x => x.key === 'Access-Control-Allow-Origin')), 'مكتبة النصوص في الجذر (‎/lib/) مفتوحة للنسخة ذات الملف الواحد');
  const sm = fs.readFileSync(path.join(SITE, 'sitemap.xml'), 'utf8'), nf = fs.readFileSync(path.join(SITE, '404.html'), 'utf8');
  ok(/\/about</.test(sm) && !/\/app\//.test(sm) && /href="\/about"/.test(nf) && !/href="\/app\/"/.test(nf), 'خريطة الموقع وصفحة 404: الجذر و‎/about، لا ‎/app/');

  // نسخة من الموقع المبني يُحاكى عليها «النشر»
  const T = fs.mkdtempSync(path.join(os.tmpdir(), 'qt817-'));
  fs.cpSync(SITE, T, { recursive: true });
  const NEW = { page: fs.readFileSync(path.join(T, 'app', 'index.html')), sw: fs.readFileSync(path.join(T, 'app', 'sw.js')) };
  fs.writeFileSync(path.join(T, 'app', 'index.html'), OLD_PAGE);
  fs.writeFileSync(path.join(T, 'app', 'sw.js'), OLD_SW);
  // خادم الاختبار يجيب «لم يتغير» (304) بتاريخ الملف بالثواني: للقديمين تاريخ مضى، وللجديدين عند «النشر» تاريخ لاحق
  const stamp = (f, s) => fs.utimesSync(path.join(T, 'app', f), new Date(Date.now() + s * 1000), new Date(Date.now() + s * 1000));
  stamp('index.html', -600); stamp('sw.js', -600);
  const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: T, stdio: 'ignore' });
  try {
    for (let i = 0; i < 50; i++) { try { if ((await fetch(BASE + '/')).ok) break; } catch (e) {} await sleep(100); }
    const browser = await chromium.launch();
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-MA' });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com|jsdelivr|unpkg|cdn\.ably|pubnub|pndsn|gstatic\.com\/firebasejs|supabase\.co/, r => r.abort());
    const page = await ctx.newPage();
    page.on('pageerror', e => errs.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|net::|ERR_|Failed to load resource|supabase|pubnub|ably|firebase|jsdelivr|unpkg/i.test(m.text())) errs.push('console: ' + m.text()); });

    // ===== قبل «النشر»: التطبيق القديم في ‎/app/ بعامله الذي يخزّن كل شيء =====
    await page.goto(BASE + '/app/');
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload();
    ok(await page.evaluate(() => !!navigator.serviceWorker.controller && document.getElementById('old') !== null), 'قبل النشر: التطبيق القديم في ‎/app/ يتحكم فيه عامله');
    // ذاكرة التطبيق الجديد (باسمها في ‎/sw.js المبني) فيها علامة: لا يمحوها عامل الإخلاء
    const V = (fs.readFileSync(path.join(T, 'sw.js'), 'utf8').match(/const V = '([^']+)'/) || [])[1];
    ok(/^qt-root-/.test(V || ''), `اسم ذاكرة التطبيق الجديد qt-root-… (${V})`);
    await page.evaluate(v => caches.open(v).then(c => c.put('/sentinel', new Response('x'))), V);

    // ===== «النشر»: صفحة النقل وعامل الإخلاء مكان القديمين =====
    fs.writeFileSync(path.join(T, 'app', 'index.html'), NEW.page);
    fs.writeFileSync(path.join(T, 'app', 'sw.js'), NEW.sw);
    stamp('index.html', 5); stamp('sw.js', 5);
    await page.goto(`${BASE}/app/?x=1#duel=${CODE}`);              // العامل القديم يجيب من ذاكرته أولاً، ثم يحل محله عامل الإخلاء
    // يتحقق المتصفح من عامل الخدمة عند التنقل في نطاقه (وقد يؤخره قليلاً)؛ وإلا فحصٌ صريح كالذي يجريه عند الزيارة التالية
    await page.waitForURL(u => u.pathname === '/', { timeout: 5000 }).catch(() => null);
    if (new URL(page.url()).pathname !== '/') {
      await page.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r && r.update())).catch(() => null);
      await page.waitForURL(u => u.pathname === '/', { timeout: 15000 }).catch(() => null);
    }
    const u1 = new URL(page.url());
    ok(u1.pathname === '/' && u1.search === '?x=1' && u1.hash === '#duel=' + CODE, `من فتح ‎/app/ قبلُ ينتقل إلى الجذر بالرابط نفسه (${page.url()})`);
    await page.waitForSelector('#alias', { timeout: 10000 }).catch(() => null);
    ok(await page.isVisible('#alias'), 'والجذر هو التطبيق (شاشة الدخول)');
    const st = await page.evaluate(async v => ({ regs: (await navigator.serviceWorker.getRegistrations()).map(r => new URL(r.scope).pathname),
      keys: await caches.keys(), sent: !!(await (await caches.open(v)).match('/sentinel')), last: localStorage.getItem('qt:u:last') }), V);
    ok(!st.regs.includes('/app/'), 'عامل ‎/app/ القديم أُلغي: ' + JSON.stringify(st.regs));
    ok(!st.keys.includes('qt-8.16.1') && st.sent, 'وذاكرته القديمة مُحيت، وذاكرة التطبيق الجديد باقية: ' + JSON.stringify(st.keys));
    ok(/قديم/.test(st.last || ''), 'وبياناته على الجهاز باقية (التخزين للنطاق كله)');
    ok(await page.$eval('#alias', e => e.value) === 'قديم', 'والاسم المحفوظ في شاشة الدخول كما كان');
    await page.screenshot({ path: OUT + '/v817-root.png' });

    // ===== عامل الخدمة الجديد في الجذر: ملفات التطبيق وحدها =====
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload(); await page.waitForSelector('#alias');
    ok(await page.evaluate(() => !!navigator.serviceWorker.controller && new URL(navigator.serviceWorker.controller.scriptURL).pathname === '/sw.js'),
       'عامل الخدمة الجديد في الجذر (‎/sw.js) يتحكم في التطبيق');
    await page.goto(BASE + '/about.html'); await page.waitForSelector('#dq .stem', { timeout: 10000 }).catch(() => null);
    ok(/بنك أسئلة القانون المغربي/.test(await page.title()), 'صفحة التعريف تُفتح كما هي تحت عامل الجذر');
    await page.goto(BASE + '/privacy.html'); await page.waitForSelector('h1');
    const cached = await page.evaluate(async () => { const out = [];
      for (const k of (await caches.keys()).filter(k => /^qt-root-/.test(k))) for (const r of await (await caches.open(k)).keys()) out.push(new URL(r.url).pathname);
      return out.filter(p => p !== '/sentinel'); });
    ok(cached.includes('/questions.json') && cached.includes('/index.html'), 'ذاكرة التطبيق فيها ملفاته (القشرة والبنك)');
    ok(!cached.some(p => /^\/(about|privacy|terms|delete-data|admin|404|app-ads|sitemap|robots|assetlinks)(\.\w+)?$|^\/(c|r|app)\//.test(p)),
       'ولا شيء من صفحات الموقع الأخرى: ' + JSON.stringify(cached.filter(p => !/\.(json|woff|webp|png|svg|webmanifest)$/.test(p))));

    // ===== صفحة التعريف والصفحات القانونية: إلى الجذر، لا ‎/app/ =====
    await page.goto(BASE + '/about.html'); await page.waitForSelector('footer');
    const al = await page.$$eval('a[href]', as => as.map(a => a.getAttribute('href')));
    const abt = fs.readFileSync(path.join(SITE, 'about.html'), 'utf8');
    ok(al.includes('/') && /href="\/#daily"/.test(abt) && !al.some(h => /(^|\/)app\//.test(h)) && !/(?:href|src)="\/?app\//.test(abt),
       'صفحة التعريف: «افتح التطبيق» وسؤال اليوم إلى الجذر، ولا ‎/app/ ' + JSON.stringify(al.filter(h => !/^#|^https?:|^(terms|privacy|delete-data)/.test(h))));
    ok(await page.evaluate(() => [...document.images].every(i => i.complete && i.naturalWidth > 0)), 'وصورها (أيقونة التطبيق من الجذر) تظهر');
    await page.goto(BASE + '/terms.html?lang=ar'); await page.waitForSelector('article.L[lang="ar"] h1');
    const tl = await page.$$eval('article.L[lang="ar"] .foot a', as => as.map(a => [a.getAttribute('href'), a.textContent]));
    ok(tl.some(([h, x]) => h === 'about' && /الموقع/.test(x)) && (await page.getAttribute('a.back', 'href')) === './', 'البنود: «الموقع» إلى ‎/about، واسم التطبيق إلى الجذر');
    await page.goto(BASE + '/delete-data.html?lang=ar'); await page.waitForSelector('article.L[lang="ar"] h1');
    ok(await page.$$eval('article.L[lang="ar"] a.go', as => as.length > 0 && as.every(a => a.getAttribute('href') === './')), 'حذف البيانات: «قانون تاهيرو على الويب» إلى الجذر');

    // ===== زائر جديد (دون عامل قديم): ‎/app/ ينقل إلى الجذر بالرابط نفسه =====
    const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-MA', serviceWorkers: 'block' });
    await ctx2.route(/fonts\.(googleapis|gstatic)\.com|jsdelivr|unpkg|cdn\.ably|pubnub|pndsn|gstatic\.com\/firebasejs|supabase\.co/, r => r.abort());
    const p2 = await ctx2.newPage();
    await p2.goto(`${BASE}/app/#daily`);
    await p2.waitForURL(u => u.pathname === '/', { timeout: 8000 }).catch(() => null);
    ok(new URL(p2.url()).pathname === '/' && new URL(p2.url()).hash === '#daily', `‎/app/#daily ← ‎/#daily (${p2.url()})`);
    const head = await p2.evaluate(() => ({ t: document.title, d: (document.querySelector('meta[name="description"]') || {}).content || '',
      og: (document.querySelector('meta[property="og:url"]') || {}).content || '', can: (document.querySelector('link[rel="canonical"]') || {}).href || '' }));
    ok(head.t === 'قانون تاهيرو' && /7\d{3} سؤالاً/.test(head.d) && /\/$/.test(head.og) && /\/$/.test(head.can), 'الجذر: العنوان والوصف ومعاينة الرابط بالجذر');
    await ctx2.close();
    await browser.close();
  } finally {
    srv.kill();
    fs.rmSync(T, { recursive: true, force: true });
  }
  console.log('\n' + (errs.length ? errs.join('\n') : 'لا أخطاء في الصفحات ولا في وحدة التحكم'));
  process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
