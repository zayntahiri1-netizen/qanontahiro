// v8.19 — صفحتا «من نحن» (‎/about-us) و«اتصل بنا» (‎/contact) في متصفح حقيقي على dist/site:
//   • الملفات المبنية: الصفحتان بأربع لغات، والأرقام مملوءة من البنك والمكتبة، وفي خريطة الموقع، ولا بريد منشوراً فيهما
//   • كل لغة بمقالها وعنوانها وتذييلها وحدها (?lang=)، ونموذج المراسلة بلغة الصفحة؛ ودون JavaScript تظهر الملاحظة لا النموذج
//   • النموذج: التحقق في المتصفح (البريد والموضوع والرسالة والموافقة) دون طلب؛ والإرسال إلى qt_contact_send بالمفتاح العام وحده،
//     فيُحفظ في Postgres حقيقي (بكل الهجرات) بلغة الصفحة وبصمة العنوان؛ وفخ الروبوتات يبدو ناجحاً ولا يُحفظ؛ والحد ثلاث في الساعة
//     برسالته؛ وتعذّر الشبكة برسالته؛ و?topic=data يختار الموضوع (من صفحة حذف البيانات)
//   • الروابط: تذييل الموقع والصفحات القانونية وصفحة الخطأ، وروابط الصفحات في التطبيق (الدخول) بلغة الواجهة
//   • لوحة المؤلف: قسم «رسائل اتصل بنا» يجلب الرسائل ويرد بالبريد ويغيّر الحالة ويحذف (دالة النبض بديلة)
// واجهة Supabase بديلة (لا شبكة حقيقية): ‎/rest/v1/rpc/qt_contact_send إلى Postgres المحلي بدور anon.
const { chromium } = require('playwright');
const { spawn, execFileSync } = require('child_process');
const crypto = require('crypto');
const path = require('path'), os = require('os'), fs = require('fs');
const ROOT = path.resolve(__dirname, '..', '..');
const OUT = process.env.QT_SHOTS || path.join(os.tmpdir(), 'qt-shots'); fs.mkdirSync(OUT, { recursive: true });
const SITE = path.join(ROOT, 'dist', 'site');
const PORT = +(process.env.QT_V819_PORT || 8769), BASE = `http://localhost:${PORT}`;
const PG_HOST = process.env.QT_PG_HOST || '/var/lib/postgresql', PG_PORT = process.env.QT_PG_PORT || '5439';
const CLOUD = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'cloud.json'), 'utf8'));
const errs = [];
const ok = (c, m) => { if (!c) { errs.push('FAIL: ' + m); console.log('✗', m); } else console.log('✓', m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- القاعدة: كل الهجرات ---------- */
const PSQL = ['-h', PG_HOST, '-p', PG_PORT, '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q'];
const psql = (args, input) => execFileSync('psql', PSQL.concat(args), { encoding: 'utf8', input });
psql(['-f', path.join(ROOT, 'tests', 'sql', 'shim.sql')]);
for (const f of fs.readdirSync(path.join(ROOT, 'supabase', 'migrations')).filter(f => f.endsWith('.sql')).sort())
  psql(['-d', 'qt', '-f', path.join(ROOT, 'supabase', 'migrations', f)]);
const sql = q => psql(['-d', 'qt', '-At'], q).trim();
const dq = s => { const tag = '$q' + crypto.randomBytes(4).toString('hex') + '$'; return tag + s + tag; };
const lit = v => v == null ? 'null' : typeof v === 'number' ? String(v) : dq(String(v));
sql('delete from qt_contact');

// واجهة PostgREST بديلة: الاستدعاء بدور anon كما يفعل المفتاح العام، والعنوان في x-forwarded-for كما يمرره Supabase
let IP = '203.0.113.10', FAIL_NET = false;
const REQ = [];
function contactRpc(body, headers) {
  const a = JSON.parse(body || '{}');
  REQ.push({ a, key: headers.apikey, auth: headers.authorization });
  const allowed = ['p_name', 'p_email', 'p_topic', 'p_body', 'p_lang', 'p_hp', 'p_ms'];
  const named = Object.entries(a).filter(([k]) => allowed.includes(k)).map(([k, v]) => `${k} => ${lit(v)}`).join(', ');
  const out = sql(`select set_config('request.headers', ${dq(JSON.stringify({ 'x-forwarded-for': IP }))}, false); set role anon;
    select set_config('request.jwt.claims', '{"role":"anon"}', false); select public.qt_contact_send(${named})::text;`).split('\n').pop();
  return out;
}
const count = (w = 'true') => +sql(`select count(*) from qt_contact where ${w}`);

async function setup(ctx) {
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await ctx.route(/gstatic\.com\/firebasejs|googlesyndication\.com|doubleclick\.net/, r => r.abort());
  // مكتبات الخدمات السحابية لا تُجلب (شاشة الدخول وحدها تُختبر هنا): لا عميل Supabase حقيقي ولا اتصال لحظي (WebSocket) بالخادم
  await ctx.route(/cdn\.jsdelivr\.net\/npm\/@supabase|unpkg\.com\/@supabase|pubnub|cdn\.ably\.com|npm\/ably@/, r => r.abort());
  await ctx.route(/\.supabase\.co\//, async r => {
    const u = r.request().url(), h = r.request().headers();
    if (/\/rest\/v1\/rpc\/qt_contact_send$/.test(u) && r.request().method() === 'POST') {
      if (FAIL_NET) return r.fulfill({ status: 503, contentType: 'application/json', body: '{"message":"unavailable"}' });
      return r.fulfill({ contentType: 'application/json', body: contactRpc(r.request().postData(), h) });
    }
    if (/\/functions\/v1\/qt-pulse$/.test(u)) return r.fulfill({ contentType: 'application/json', body: pulse(r.request().postData(), h) });
    return r.fulfill({ contentType: 'application/json', body: /rpc\/qt_board/.test(u) ? '[]' : 'null' });
  });
  await ctx.route(/play\.google\.com/, r => r.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><title>Google Play</title>' }));
}
// دالة النبض بديلة للوحة المؤلف (منطقها الحقيقي في tests/fn/run.mjs): السر، والرسائل من Postgres، والحالة والحذف
const PULSE = [];
function pulse(body, h) {
  const b = JSON.parse(body || '{}'); PULSE.push(b);
  if (h['x-qt-admin'] !== 'adm-819') return JSON.stringify({ error: 'forbidden' });
  if (b.type === 'contact') return JSON.stringify({ ok: true, messages: JSON.parse(sql(`select coalesce(jsonb_agg(t order by id desc), '[]') from
    (select id, created_at, name, email, topic, body, lang, status from qt_contact order by id desc limit 200) t`)) });
  if (b.type === 'contact_set') {
    if (b.status === 'delete') sql(`delete from qt_contact where id = ${+b.id}`); else sql(`update qt_contact set status = ${lit(b.status)} where id = ${+b.id}`);
    return JSON.stringify({ ok: true, id: b.id });
  }
  return JSON.stringify({ ok: true });
}
async function device(browser, name, { lang = 'ar-MA', js = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: lang, serviceWorkers: 'block', javaScriptEnabled: js });
  await setup(ctx);
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(name + ' pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|net::|ERR_|gstatic|googlesyndication|Failed to load resource|503/.test(m.text())) errs.push(name + ' console: ' + m.text()); });
  page.on('dialog', d => d.accept());
  return page;
}
const vis = (page, sel) => page.evaluate(s => [...document.querySelectorAll(s)].filter(e => e.offsetParent !== null).map(e => e.getAttribute('lang') || e.id || e.tagName), sel);
const msg = page => page.evaluate(() => ({ t: document.querySelector('#cfMsg').textContent, c: document.querySelector('#cfMsg').className }));
async function fillForm(page, { name = '', email = 'salma@example.ma', topic = 'app', body = 'السلام عليكم، لم يظهر لي سؤال اليوم في التطبيق.', consent = true } = {}) {
  await page.fill('#cfName', name); await page.fill('#cfEmail', email); await page.selectOption('#cfTopic', topic);
  await page.fill('#cfBody', body); if (consent) await page.check('#cfOk'); else await page.uncheck('#cfOk');
}
const send = async page => { await page.click('#cfSend'); await page.waitForFunction(() => !document.querySelector('#cfSend').disabled && document.querySelector('#cfMsg').textContent, null, { timeout: 8000 }).catch(() => null); };

(async () => {
  /* =================== الملفات المبنية =================== */
  const AU = fs.readFileSync(path.join(SITE, 'about-us.html'), 'utf8'), CO = fs.readFileSync(path.join(SITE, 'contact.html'), 'utf8');
  const Q = JSON.parse(fs.readFileSync(path.join(SITE, 'questions.json'), 'utf8'));
  const LIB = JSON.parse(fs.readFileSync(path.join(SITE, 'lib', 'index.json'), 'utf8')).laws;
  const nq = (Q.questions || Q).length, nlaw = LIB.length, nart = LIB.reduce((s, x) => s + (x.n || 0), 0);
  ok(!/__[A-Z]+__/.test(AU + CO), 'لا موضع غير مملوء في الصفحتين');
  ok(AU.includes(`${nq} سؤالاً`) && AU.includes(`${nlaw} قانوناً و${nart} مادة`) && AU.includes(`${nlaw} laws and ${nart} articles`),
     `«من نحن»: الأرقام من البنك والمكتبة (${nq} سؤالاً، ${nlaw} قانوناً، ${nart} مادة)`);
  ok(['ar', 'en', 'fr', 'es'].every(l => new RegExp(`<article class="L" lang="${l}"`).test(AU) && new RegExp(`<article class="L" lang="${l}"`).test(CO)), 'الصفحتان بأربع لغات');
  ok(AU.includes('أحمد البقالي الطاهري (Tahiro)') && /تطوان/.test(AU) && AU.includes(`href="${CLOUD.play}"`) && /AppGallery/.test(AU),
     '«من نحن»: المطوّر ومدينته، ورابط Google Play، وAppGallery قريباً');
  const mails = s => (s.replace(/<script[\s\S]*?<\/script>/g, '').match(/[\w.+-]+@[\w-]+\.[\w.]+/g) || []);
  ok(!mails(AU).length && !mails(CO).length && !/gmail\.com/.test(AU + CO), 'لا بريد منشوراً في الصفحتين');
  ok(/"supabase":\{"url":"https:\/\/[a-z0-9]+\.supabase\.co","key":"sb_publishable_[^"]+"\}/.test(CO) && !/sb_secret_|service_role/.test(CO)
     && !/"pubnub"|"ably"|"adsense"/.test(CO), '«اتصل بنا»: إعداد الخادم العام وحده (العنوان والمفتاح المنشور)، ولا غيره');
  const sm = fs.readFileSync(path.join(SITE, 'sitemap.xml'), 'utf8');
  ok(sm.includes(`<loc>${CLOUD.site}/about-us</loc>`) && sm.includes(`<loc>${CLOUD.site}/contact</loc>`), 'خريطة الموقع فيها ‎/about-us و‎/contact');
  const foot = ['about.html', 'privacy.html', 'terms.html', 'delete-data.html', '404.html'].map(f => [f, fs.readFileSync(path.join(SITE, f), 'utf8')]);
  ok(foot.every(([f, s]) => /href="\/?about-us(\?lang=ar)?"/.test(s) && /href="\/?contact(\?lang=ar)?"/.test(s)),
     'روابط «من نحن» و«اتصل بنا» في تذييل الموقع والصفحات القانونية وصفحة الخطأ');
  ok(['en', 'fr', 'es'].every(l => ['privacy.html', 'terms.html', 'delete-data.html'].every(f => foot.find(x => x[0] === f)[1].includes(`href="about-us?lang=${l}"`)
     && foot.find(x => x[0] === f)[1].includes(`href="contact?lang=${l}"`))), 'وفي تذييل كل لغة بلغتها');
  const priv = foot.find(x => x[0] === 'privacy.html')[1];
  ok(/رسالتك من صفحة «اتصل بنا»/.test(priv) && /Your message from the “Contact us” page/.test(priv) && /Votre message depuis la page « Nous contacter »/.test(priv)
     && /Tu mensaje desde la página «Contacto»/.test(priv) && /رسائل «اتصل بنا»: سنة/.test(priv), 'سياسة الخصوصية: معطيات النموذج ومدة حفظها (سنة) بأربع لغات');

  const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: SITE, stdio: 'ignore' });
  const browser = await chromium.launch();
  try {
    for (let i = 0; i < 50; i++) { try { if ((await fetch(BASE + '/contact.html')).ok) break; } catch (e) {} await sleep(100); }

    /* =================== «من نحن» بأربع لغات =================== */
    const A = await device(browser, 'A');
    const titles = { ar: 'من نحن — قانون تاهيرو', en: 'About us — Qanoun Tahiro', fr: 'À propos — Qanoun Tahiro', es: 'Sobre nosotros — Qanoun Tahiro' };
    for (const l of ['ar', 'en', 'fr', 'es']) {
      await A.goto(BASE + '/about-us.html?lang=' + l); await sleep(150);
      const st = await A.evaluate(() => ({ t: document.title, dir: document.documentElement.dir, cur: (document.querySelector('.langs a[aria-current="true"]') || {}).hreflang }));
      const shown = await vis(A, 'article.L');
      ok(shown.length === 1 && shown[0] === l && st.t === titles[l] && st.dir === (l === 'ar' ? 'rtl' : 'ltr') && st.cur === l, `«من نحن» (${l}): مقالها وحده، وعنوانها، واتجاهها`);
    }
    await A.goto(BASE + '/about-us.html?lang=ar'); await A.screenshot({ path: OUT + '/v819-about-us.png', fullPage: true });
    await A.context().close();

    /* =================== «اتصل بنا»: اللغات والنموذج =================== */
    const C = await device(browser, 'C');
    const heads = { ar: 'راسلنا', en: 'Write to us', fr: 'Écrivez-nous', es: 'Escríbenos' }, sends = { ar: 'أرسل', en: 'Send', fr: 'Envoyer', es: 'Enviar' };
    for (const l of ['ar', 'en', 'fr', 'es']) {
      await C.goto(BASE + '/contact.html?lang=' + l); await C.waitForSelector('#cfw:not([hidden])', { timeout: 5000 });
      const st = await C.evaluate(() => ({ h: document.querySelector('#cfH').textContent, b: document.querySelector('#cfSend').textContent, dir: document.querySelector('#cfw').dir,
        opts: [...document.querySelectorAll('#cfTopic option')].map(o => o.value), foot: [...document.querySelectorAll('.cff [lang]')].filter(e => e.offsetParent !== null).map(e => e.lang) }));
      const shown = await vis(C, 'article.L');
      ok(shown.length === 1 && shown[0] === l && st.h === heads[l] && st.b === sends[l] && st.dir === (l === 'ar' ? 'rtl' : 'ltr')
         && st.opts.join() === ',app,question,suggest,data,ads,other' && st.foot.join() === l, `«اتصل بنا» (${l}): مقالها، والنموذج بلغتها، وتذييلها وحده`);
    }
    // التحقق في المتصفح: لا طلب قبل أن يصح كل شيء
    await C.goto(BASE + '/contact.html?lang=ar'); await C.waitForSelector('#cfw:not([hidden])');
    REQ.length = 0;
    await fillForm(C, { email: 'salma-at-example' }); await send(C);
    let m = await msg(C); ok(/بريداً إلكترونياً صحيحاً/.test(m.t) && /er/.test(m.c), 'بريد غير صحيح: رسالة خطأ');
    await fillForm(C, { topic: '' }); await send(C); m = await msg(C); ok(/اختر الموضوع/.test(m.t), 'دون موضوع: رسالة خطأ');
    await fillForm(C, { body: 'قصير' }); await send(C); m = await msg(C); ok(/من 10 أحرف إلى 4000/.test(m.t), 'رسالة قصيرة: رسالة خطأ');
    await fillForm(C, { consent: false }); await send(C); m = await msg(C); ok(/وافق على استعمال المعطيات/.test(m.t), 'دون الموافقة: رسالة خطأ');
    ok(!REQ.length, 'ولا طلب إلى الخادم في أي منها');
    ok(await C.evaluate(() => document.querySelector('#cfCnt').textContent) === (await C.evaluate(() => document.querySelector('#cfBody').value.length)) + ' / 4000', 'عدّاد الأحرف');
    // الإرسال الصحيح (بعد ثلاث ثوان من فتح الصفحة): يُحفظ بلغة الصفحة وبصمة العنوان، وبالمفتاح العام وحده
    await sleep(3200);
    await fillForm(C, { name: 'سلمى' }); await send(C); m = await msg(C);
    const row = sql(`select name || '|' || email || '|' || topic || '|' || lang || '|' || status || '|' || (ip_hash = encode(extensions.digest('qt-contact|${IP}', 'sha256'), 'hex')) from qt_contact`);
    ok(/وصلت رسالتك/.test(m.t) && /ok/.test(m.c) && row === 'سلمى|salma@example.ma|app|ar|new|true', 'رسالة صحيحة: «وصلت رسالتك»، ومحفوظة بالاسم والبريد والموضوع ولغة الصفحة وبصمة العنوان (' + row + ')');
    ok(REQ.length === 1 && REQ[0].key && REQ[0].key === CLOUD.supabase.key && REQ[0].auth === 'Bearer ' + CLOUD.supabase.key && REQ[0].a.p_hp === '' && REQ[0].a.p_ms >= 3000,
       'الطلب بالمفتاح العام وحده، والفخ فارغ، ومدة الكتابة');
    ok(await C.evaluate(() => !document.querySelector('#cfEmail').value && !document.querySelector('#cfBody').value && !document.querySelector('#cfTopic').value && !document.querySelector('#cfOk').checked),
       'يُفرغ النموذج بعد الإرسال');
    await C.screenshot({ path: OUT + '/v819-contact-sent.png', fullPage: true });
    // فخ الروبوتات: يبدو ناجحاً ولا يُحفظ
    await C.evaluate(() => { document.querySelector('#cfWeb').value = 'http://spam.example'; });
    await fillForm(C, { email: 'bot@spam.io', body: 'buy cheap things now please friend' }); await send(C); m = await msg(C);
    ok(/وصلت رسالتك/.test(m.t) && count() === 1, 'الحقل المخفي مملوءاً: يبدو ناجحاً ولا يُحفظ');
    await C.evaluate(() => { document.querySelector('#cfWeb').value = ''; });
    // الحد: ثلاث في الساعة من العنوان نفسه، ثم رسالته
    await fillForm(C, { email: 'b@example.ma', topic: 'suggest', body: 'اقتراح: وضع ليلي أوضح في المكتبة' }); await send(C);
    await fillForm(C, { email: 'c@example.ma', topic: 'suggest', body: 'اقتراح: خط أكبر في نصوص المواد' }); await send(C);
    await fillForm(C, { email: 'd@example.ma', topic: 'suggest', body: 'اقتراح: تصدير الملاحظات إلى ملف' }); await send(C); m = await msg(C);
    ok(count() === 3 && /رسائل كثيرة في وقت قصير/.test(m.t) && /er/.test(m.c), 'الرابعة في الساعة من العنوان نفسه: «أرسلت رسائل كثيرة…»، ولا تُحفظ');
    // تعذّر الشبكة
    IP = '198.51.100.20'; FAIL_NET = true;
    await fillForm(C, { email: 'e@example.ma', topic: 'other', body: 'رسالة في أثناء انقطاع الخادم' }); await send(C); m = await msg(C);
    ok(/تعذّر الإرسال/.test(m.t) && count() === 3, 'تعذّر الخادم: «تعذّر الإرسال…»، والنموذج باقٍ ليُعاد');
    ok(await C.evaluate(() => document.querySelector('#cfBody').value) === 'رسالة في أثناء انقطاع الخادم', 'ونص الرسالة باقٍ');
    FAIL_NET = false;
    await send(C); m = await msg(C); ok(/وصلت رسالتك/.test(m.t) && count() === 4, 'إعادة المحاولة بعد عودة الخادم: تصل');
    await C.context().close();

    // بالفرنسية من صفحة حذف البيانات: ?topic=data يختار الموضوع، وتُحفظ بلغة الصفحة
    const F = await device(browser, 'F', { lang: 'fr-FR' });
    await F.goto(BASE + '/delete-data.html?lang=fr');
    const dl = await F.evaluate(() => (document.querySelector('article.L[lang="fr"] a[href^="contact?topic=data"]') || {}).getAttribute?.('href'));
    ok(dl === 'contact?topic=data&lang=fr', 'صفحة حذف البيانات (fr): رابط «Nous contacter» بموضوع «Mes données et mon compte»');
    await F.goto(BASE + '/contact.html?topic=data&lang=fr'); await F.waitForSelector('#cfw:not([hidden])');
    ok(await F.evaluate(() => document.querySelector('#cfTopic').value === 'data' && document.querySelector('#cfTopic option[value="data"]').textContent === 'Mes données et mon compte'),
       '?topic=data يختار «Mes données et mon compte»');
    await sleep(3100); IP = '192.0.2.30';
    await F.fill('#cfEmail', 'paul@example.fr'); await F.fill('#cfBody', 'Je souhaite supprimer mes données, merci.'); await F.check('#cfOk'); await send(F); m = await msg(F);
    ok(/Votre message est bien arrivé/.test(m.t) && sql(`select lang || '|' || topic from qt_contact where email = 'paul@example.fr'`) === 'fr|data', 'بالفرنسية: رسالة النجاح بلغتها، ومحفوظة بـ fr وموضوع data');
    await F.context().close();

    // دون JavaScript: الملاحظة لا النموذج الفارغ، واللغات الأربع متتابعة
    const NJ = await device(browser, 'NJ', { js: false });
    await NJ.goto(BASE + '/contact.html');
    ok(!(await NJ.isVisible('#cfw')) && await NJ.isVisible('noscript p') && (await NJ.$$('article.L')).length === 4
       && (await Promise.all((await NJ.$$('article.L')).map(e => e.isVisible()))).every(Boolean), 'دون JavaScript: النموذج مخفي وملاحظة noscript ظاهرة، واللغات الأربع متتابعة');
    await NJ.context().close();

    /* =================== روابط الصفحات في التطبيق =================== */
    for (const [loc, l, a, c] of [['ar-MA', 'ar', 'من نحن', 'اتصل بنا'], ['fr-FR', 'fr', 'À propos', 'Nous contacter'], ['en-US', 'en', 'About us', 'Contact us']]) {
      const P = await device(browser, 'P' + l, { lang: loc });
      await P.goto(BASE + '/'); await P.waitForSelector('#alias', { timeout: 8000 });
      await P.evaluate(l => { S.lang = l; paintLogin(); }, l); await sleep(150);
      const lk = await P.evaluate(() => Object.fromEntries([...document.querySelectorAll('#login [data-page]')].map(x => [x.dataset.page, [x.getAttribute('href'), x.textContent]])));
      ok(lk.about && lk.contact && lk.about[0] === `${CLOUD.site}/about-us?lang=${l}` && lk.contact[0] === `${CLOUD.site}/contact?lang=${l}` && lk.about[1] === a && lk.contact[1] === c
         && lk.terms && lk.privacy && lk.del, `التطبيق (${l}): «${a}» و«${c}» مع البنود والخصوصية وحذف البيانات، بلغة الواجهة`);
      await P.context().close();
    }

    /* =================== لوحة المؤلف: رسائل «اتصل بنا» =================== */
    const AD = await device(browser, 'AD');
    await AD.goto(BASE + '/admin.html'); await AD.fill('#sec', 'adm-819'); await AD.click('#msg');
    await AD.waitForSelector('#o5 [data-id]', { timeout: 5000 });
    let L = await AD.evaluate(() => [...document.querySelectorAll('#o5 [data-id]')].map(x => ({ id: +x.dataset.id, mail: (x.querySelector('a[href^="mailto:"]') || {}).href || '', t: x.textContent })));
    const salma = L.find(x => /salma@example\.ma/.test(x.t));
    ok(L.length === 5 && salma && /^mailto:salma@example\.ma\?subject=/.test(salma.mail) && /سؤال عن التطبيق/.test(salma.t) && /سلمى/.test(salma.t) && /جديدة/.test(salma.t),
       'لوحة المؤلف: الرسائل الخمس، والموضوع والاسم والحالة، والرد برابط بريد جاهز');
    ok(!/ip_hash|qt-contact\|/.test(await AD.textContent('#o5')), 'ولا بصمة العنوان في اللوحة');
    await AD.click(`#o5 [data-id="${salma.id}"] [data-st="done"]`); await sleep(300);
    ok(sql(`select status from qt_contact where id = ${salma.id}`) === 'done' && !(await AD.$(`#o5 [data-id="${salma.id}"]`)), '«تمت»: تُحفظ الحالة وتختفي الرسالة من القائمة');
    await AD.check('#msgAll'); await sleep(150);
    ok(!!(await AD.$(`#o5 [data-id="${salma.id}"]`)), '«مع المزعجة والمنتهية» تُظهرها');
    const paul = +sql(`select id from qt_contact where email = 'paul@example.fr'`);
    await AD.click(`#o5 [data-id="${paul}"] [data-st="delete"]`); await sleep(300);
    ok(count(`id = ${paul}`) === 0 && !(await AD.$(`#o5 [data-id="${paul}"]`)), 'حذف رسالة (بعد التأكيد)');
    ok(PULSE.every(b => ['contact', 'contact_set'].includes(b.type)), 'اللوحة لا تطلب إلا contact وcontact_set');
    await AD.screenshot({ path: OUT + '/v819-admin.png', fullPage: true });
    await AD.context().close();
  } finally {
    await browser.close(); srv.kill();
    try { sql('delete from qt_contact'); } catch (e) {}
  }
  console.log(errs.length ? errs.join('\n') : 'لا أخطاء في الصفحات ولا في وحدة التحكم');
  process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
