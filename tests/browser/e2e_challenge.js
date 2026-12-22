// v8.15 — صفحة رابط «تحدَّ صديقاً» (‎/c/<الرمز> في الموقع): تفتح التحدي في التطبيق لا في الموقع.
//   • أندرويد: تنتقل فوراً إلى intent://duel/<الرمز> (مخطط com.qanontahiro.app وحزمته)، وإن لم يكن التطبيق مثبتاً عاد المتصفح
//     إليها بـ ?noapp=1 فتقول ذلك وتعرض الرمز وزر Google Play دون أن تنتقل ثانية
//   • iPhone: زر إلى com.qanontahiro.app://duel/<الرمز> دون انتقال تلقائي (Safari يعرض خطأ إن لم يكن التطبيق مثبتاً)
//   • الحاسوب: الرمز وزر Google Play: التحدي في التطبيق على الهاتف
//   • لا رابط إلى نسخة الويب من التطبيق، والرمز غير الصالح يقال إنه غير صالح، واللغة من المتصفح، ومعاينة الرابط (og)
// يُخدم dist/site كما في e2e_site.js، وتوجيه ‎/c/** إلى ‎/c/index.html (firebase.json) يحاكيه الاختبار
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
  ok(/<meta property="og:title" content="تحدٍّ في قانون تاهيرو">/.test(html) && html.includes(`<meta property="og:image" content="${CLOUD.site.replace(/\/+$/, '')}/app/icon-512.png">`)
     && /<meta name="robots" content="noindex">/.test(html), 'معاينة الرابط في المحادثات (og) بأيقونة التطبيق، ولا فهرسة');
  const fb = JSON.parse(fs.readFileSync(path.join(ROOT, 'firebase.json'), 'utf8')).hosting;
  ok((fb.rewrites || []).some(r => r.source === '/c/**' && r.destination === '/c/index.html'), 'firebase.json: ‎/c/** إلى صفحة التحدي');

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
  ok(!s.links.some(h => /\/app\/?(?:[?#]|$)|\/app\/index|#duel=/.test(h)), 'لا رابط إلى نسخة الويب من التطبيق: ' + s.links.join(' '));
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

  await browser.close();
  console.log('\n' + (errs.length ? errs.join('\n') : 'لا أخطاء في الصفحات ولا في وحدة التحكم'));
  process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
