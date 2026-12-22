// v8.15 — صفحة رابط «تحدَّ صديقاً» (‎/c/<الرمز> في الموقع): تفتح التحدي في التطبيق لا في الموقع.
//   • أندرويد: تنتقل فوراً إلى intent://duel/<الرمز> (مخطط com.qanontahiro.app وحزمته)، وإن لم يكن التطبيق مثبتاً عاد المتصفح
//     إليها بـ ?noapp=1 فتقول ذلك وتعرض الرمز وزر Google Play دون أن تنتقل ثانية
//   • iPhone: زر إلى com.qanontahiro.app://duel/<الرمز> دون انتقال تلقائي (Safari يعرض خطأ إن لم يكن التطبيق مثبتاً)
//   • الحاسوب: الرمز وزر Google Play: التحدي في التطبيق على الهاتف
//   • لا رابط إلى نسخة الويب من التطبيق، والرمز غير الصالح يقال إنه غير صالح، واللغة من المتصفح، ومعاينة الرابط (og)
// ومعها (v8.16) صفحة رابط «ادعُ صديقاً» ‎/r/<الرمز> بالقواعد نفسها.
// يُخدم dist/site كما في e2e_site.js، وتوجيه ‎/c/** و‎/r/** (firebase.json) يحاكيه الاختبار
const { chromium } = require('playwright');
const path = require('path'), os = require('os'), fs = require('fs');
const OUT = process.env.QT_SHOTS || path.join(os.tmpdir(), 'qt-shots'); fs.mkdirSync(OUT, { recursive: true });
const SITE_URL = (process.env.QT_SITE_URL || 'http://localhost:8766').replace(/\/+$/, '');
const ROOT = path.resolve(__dirname, '..', '..');
const PAGE = path.join(ROOT, 'dist', 'site', 'c', 'index.html');
const CLOUD = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'cloud.json'), 'utf8'));
const errs = [];
const ok = (c, m) => { if (!c) { errs.push('FAIL: ' + m); console.log('✗', m); } else console.log('✓', m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const UA = {
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  ios: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  desk: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};
const CODE = 'QT-1A2B3C-XA-K7';

(async () => {
  ok(fs.existsSync(PAGE), 'البناء كتب dist/site/c/index.html');
  const html = fs.readFileSync(PAGE, 'utf8');
  ok(!/__SITE__|__CFG__|__FONTS__/.test(html), 'لا عنصر نائب باقٍ في الصفحة');
  ok(/<meta property="og:title" content="تحدٍّ في قانون تاهيرو">/.test(html) && html.includes(`<meta property="og:image" content="${CLOUD.site.replace(/\/+$/, '')}/icon-512.png">`)
     && /<meta name="robots" content="noindex">/.test(html), 'معاينة الرابط في المحادثات (og) بأيقونة التطبيق، ولا فهرسة');
  const fb = JSON.parse(fs.readFileSync(path.join(ROOT, 'firebase.json'), 'utf8')).hosting;
  ok((fb.rewrites || []).some(r => r.source === '/c/**' && r.destination === '/c/index.html'), 'firebase.json: ‎/c/** إلى صفحة التحدي');
  // v8.16.1: بصمات شهادة توقيع التطبيق (Google Play: التوقيع الهجين، المفتاح الكلاسيكي ومفتاح ما بعد الحوسبة الكمية) في
  // ‎/.well-known/assetlinks.json، فيفتح أندرويد رابطَي ‎/c/ و‎/r/ في التطبيق مباشرة دون الصفحة
  const SHA = (CLOUD.android_sha256 || []).map(x => String(x).trim().toUpperCase()).filter(Boolean);
  const AL = path.join(ROOT, 'dist', 'site', 'assetlinks.json');
  if (SHA.length) {
    const al = JSON.parse(fs.readFileSync(AL, 'utf8'));
    const appId = JSON.parse(fs.readFileSync(path.join(ROOT, 'capacitor.config.json'), 'utf8')).appId;
    ok(Array.isArray(al) && al.length === 1 && JSON.stringify(al[0].relation) === '["delegate_permission/common.handle_all_urls"]'
       && al[0].target.namespace === 'android_app' && al[0].target.package_name === appId
       && JSON.stringify(al[0].target.sha256_cert_fingerprints) === JSON.stringify(SHA)
       && SHA.every(x => /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(x)),
       `assetlinks.json: الحزمة ${appId} وبصمات التوقيع (${SHA.length}) كما في config/cloud.json`);
    ok((fb.rewrites || []).some(r => r.source === '/.well-known/assetlinks.json' && r.destination === '/assetlinks.json'), 'firebase.json: ‎/.well-known/assetlinks.json إليه');
  } else ok(!fs.existsSync(AL), 'لا بصمات في config/cloud.json: لا assetlinks.json');

  const browser = await chromium.launch();
  const open = async (ua, url, lang = 'ar-MA') => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: UA[ua], locale: lang, isMobile: ua !== 'desk', hasTouch: ua !== 'desk' });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await ctx.route(new RegExp('^' + SITE_URL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/c/QT-[^?]*'), r => r.fulfill({ path: PAGE, contentType: 'text/html; charset=utf-8' }));
    await ctx.addInitScript(() => { window.__went = []; window.__qtGo = u => window.__went.push(u); });
    const page = await ctx.newPage();
    page.on('pageerror', e => errs.push(ua + ' pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|net::|ERR_|Failed to load resource/.test(m.text())) errs.push(ua + ' console: ' + m.text()); });
    await page.goto(url);
    return page;
  };
  const state = page => page.evaluate(() => ({
    code: document.getElementById('code').textContent, codeOn: !document.getElementById('code').classList.contains('hidden'),
    open: document.getElementById('open').classList.contains('hidden') ? '' : document.getElementById('open').getAttribute('href'),
    play: document.getElementById('play').classList.contains('hidden') ? '' : document.getElementById('play').href,
    ios: document.getElementById('ios').classList.contains('hidden') ? '' : document.getElementById('ios').href,
    st: document.getElementById('st').textContent, sub: document.getElementById('sub').textContent, went: window.__went.slice(),
    links: [...document.querySelectorAll('a[href]')].map(a => a.href), dir: document.documentElement.dir, title: document.title }));

  // ===== أندرويد: إلى التطبيق فوراً =====
  let A = await open('android', `${SITE_URL}/c/${CODE}`);
  await sleep(700);
  let s = await state(A);
  const intent = `intent://duel/${CODE}#Intent;scheme=com.qanontahiro.app;package=com.qanontahiro.app;S.browser_fallback_url=` +
                 encodeURIComponent(`${SITE_URL}/c/${CODE}?noapp=1`) + ';end';
  ok(s.code === CODE && s.codeOn && s.open === intent, 'أندرويد: الرمز ظاهر، وزر «افتح التحدي في التطبيق» إلى intent بمخطط التطبيق وحزمته');
  ok(s.went.length === 1 && s.went[0] === intent && /نفتح التحدي في التطبيق/.test(s.st), 'أندرويد: تنتقل فوراً إلى التطبيق المثبت (intent)');
  ok(s.play === CLOUD.play && !s.ios, 'أندرويد: زر Google Play لمن لم يثبّت التطبيق، ولا App Store');
  // ولا إلى جذر الموقع: نسخة الويب من التطبيق فيه منذ v8.17
  ok(!s.links.some(h => /\/app\/?(?:[?#]|$)|\/app\/index|#duel=/.test(h) || new URL(h).pathname === '/'), 'لا رابط إلى نسخة الويب من التطبيق: ' + s.links.join(' '));
  await sleep(2400);
  ok(/لم يُفتح التطبيق؟ نزّله أولاً/.test((await state(A)).st), 'أندرويد: إن بقيت الصفحة ظاهرة قيل «لم يُفتح التطبيق؟ نزّله أولاً»');
  await A.screenshot({ path: OUT + '/v815-challenge-android.png' });
  await A.context().close();
  // عاد المتصفح إليها لأن التطبيق غير مثبت: تقول ذلك ولا تنتقل ثانية
  A = await open('android', `${SITE_URL}/c/${CODE}?noapp=1`);
  await sleep(700); s = await state(A);
  ok(s.went.length === 0 && /التطبيق غير مثبت على هاتفك/.test(s.st) && s.play === CLOUD.play && s.code === CODE,
     'أندرويد دون التطبيق (?noapp=1): «التطبيق غير مثبت»، والرمز وزر Google Play، ولا انتقال ثانٍ');
  await A.screenshot({ path: OUT + '/v815-challenge-noapp.png' });
  await A.context().close();

  // ===== iPhone: زر إلى التطبيق، دون انتقال تلقائي =====
  const I = await open('ios', `${SITE_URL}/c/${CODE}`);
  await sleep(700); s = await state(I);
  ok(s.open === `com.qanontahiro.app://duel/${CODE}` && s.went.length === 0 && !s.play && s.code === CODE,
     'iPhone: زر «افتح التحدي في التطبيق» إلى com.qanontahiro.app://duel/<الرمز>، دون انتقال تلقائي ولا Google Play');
  await I.context().close();

  // ===== الحاسوب: التحدي في التطبيق على الهاتف =====
  const D = await open('desk', `${SITE_URL}/c/${CODE}`);
  await sleep(500); s = await state(D);
  ok(!s.open && s.went.length === 0 && /على هاتفك/.test(s.st) && s.play === CLOUD.play && s.code === CODE, 'الحاسوب: الرمز وGoogle Play، والتحدي في التطبيق على الهاتف');
  await D.context().close();

  // ===== رمز غير صالح، ولغة المتصفح، والرمز من ?c= =====
  const X = await open('android', `${SITE_URL}/c/QT-NOPE`);
  await sleep(500); s = await state(X);
  ok(!s.codeOn && !s.open && s.went.length === 0 && /رابط التحدي غير صالح/.test(s.sub), 'رمز غير صالح: «رابط التحدي غير صالح»، ولا انتقال');
  await X.context().close();
  const F = await open('android', `${SITE_URL}/c/?c=${CODE.toLowerCase()}`, 'fr-FR');
  await sleep(500); s = await state(F);
  ok(s.code === CODE && s.dir === 'ltr' && /Ouvrir le défi dans l’application/.test(await F.textContent('#open')) && s.title === 'Un défi sur Qanoun Tahiro',
     'بالفرنسية من لغة المتصفح، والرمز من ?c= بأحرف صغيرة');
  await F.context().close();

  // ===== v8.16: صفحة رابط «ادعُ صديقاً» (‎/r/<الرمز>) بالقواعد نفسها: تفتح التطبيق، ولا رابط إلى نسخة الويب =====
  const RPAGE = path.join(ROOT, 'dist', 'site', 'r', 'index.html');
  ok(fs.existsSync(RPAGE), 'البناء كتب dist/site/r/index.html');
  const rhtml = fs.readFileSync(RPAGE, 'utf8');
  ok(!/__SITE__|__CFG__|__FONTS__/.test(rhtml) && /<meta property="og:title" content="دعوة إلى قانون تاهيرو">/.test(rhtml)
     && rhtml.includes(`<meta property="og:image" content="${CLOUD.site.replace(/\/+$/, '')}/icon-512.png">`) && /<meta name="robots" content="noindex">/.test(rhtml),
     'صفحة الدعوة: لا عنصر نائب، ومعاينة الرابط بأيقونة التطبيق، ولا فهرسة');
  ok((fb.rewrites || []).some(r => r.source === '/r/**' && r.destination === '/r/index.html')
     && (fb.headers || []).some(h => h.source === '/r/**' && h.headers.some(x => x.key === 'X-Robots-Tag')), 'firebase.json: ‎/r/** إلى صفحة الدعوة، ولا فهرسة');
  const openR = async (ua, url, lang = 'ar-MA') => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: UA[ua], locale: lang, isMobile: ua !== 'desk', hasTouch: ua !== 'desk' });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await ctx.route(new RegExp('^' + SITE_URL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/r/'), r => r.fulfill({ path: RPAGE, contentType: 'text/html; charset=utf-8' }));
    await ctx.addInitScript(() => { window.__went = []; window.__qtGo = u => window.__went.push(u); });
    const page = await ctx.newPage();
    page.on('pageerror', e => errs.push('ref ' + ua + ' pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|net::|ERR_|Failed to load resource/.test(m.text())) errs.push('ref ' + ua + ' console: ' + m.text()); });
    await page.goto(url);
    return page;
  };
  const RC = 'K7MQ3P';
  let RA = await openR('android', `${SITE_URL}/r/${RC}`);
  await sleep(700); s = await state(RA);
  const rintent = `intent://ref/${RC}#Intent;scheme=com.qanontahiro.app;package=com.qanontahiro.app;S.browser_fallback_url=` +
                  encodeURIComponent(`${SITE_URL}/r/${RC}?noapp=1`) + ';end';
  ok(s.code === RC && s.open === rintent && s.went.length === 1 && s.went[0] === rintent && /نفتح الدعوة في التطبيق/.test(s.st),
     'دعوة في أندرويد: الرمز ظاهر، والانتقال فوراً إلى التطبيق المثبت (intent://ref بمخطط التطبيق وحزمته)');
  ok(s.play === CLOUD.play && !s.ios && /500 توكن لكلٍّ منكما/.test(s.sub), 'دعوة في أندرويد: زر Google Play، والهدية مذكورة');
  ok(!s.links.some(h => /\/app\/?(?:[?#]|$)|\/app\/index|#ref=/.test(h) || new URL(h).pathname === '/'), 'دعوة: لا رابط إلى نسخة الويب من التطبيق');
  await RA.screenshot({ path: OUT + '/v816-invite-android.png' });
  await RA.context().close();
  RA = await openR('android', `${SITE_URL}/r/${RC}?noapp=1`);
  await sleep(600); s = await state(RA);
  ok(s.went.length === 0 && /التطبيق غير مثبت على هاتفك/.test(s.st) && s.play === CLOUD.play && s.code === RC
     && /لديك رمز دعوة من صديق؟/.test(await RA.textContent('#hint')), 'دعوة دون التطبيق: الرمز وGoogle Play، وأين يُلصق الرمز بعد التثبيت');
  await RA.context().close();
  const RI = await openR('ios', `${SITE_URL}/r/${RC}`);
  await sleep(600); s = await state(RI);
  ok(s.open === `com.qanontahiro.app://ref/${RC}` && s.went.length === 0 && !s.play, 'دعوة في iPhone: زر إلى com.qanontahiro.app://ref/<الرمز> دون انتقال تلقائي');
  await RI.context().close();
  const RD = await openR('desk', `${SITE_URL}/r/k7m-q3p`, 'en-US');
  await sleep(500); s = await state(RD);
  ok(s.code === RC && !s.open && /phone app/.test(s.st) && s.dir === 'ltr' && s.title === 'An invite to Qanoun Tahiro',
     'دعوة في الحاسوب بالإنجليزية: الرمز (من أحرف صغيرة بشرطة) دون انتقال');
  await RD.context().close();
  const RX = await openR('android', `${SITE_URL}/r/OOOOOO`);
  await sleep(500); s = await state(RX);
  ok(!s.codeOn && !s.open && s.went.length === 0 && /رابط الدعوة غير صالح/.test(s.sub), 'رمز دعوة غير صالح: «رابط الدعوة غير صالح»، ولا انتقال');
  await RX.context().close();

  await browser.close();
  console.log('\n' + (errs.length ? errs.join('\n') : 'لا أخطاء في الصفحات ولا في وحدة التحكم'));
  process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
