// v8.18 — إعلانات Google AdSense في الموقع ونسخة الويب، ورابط تطبيق أندرويد من Google Play، في متصفح حقيقي على dist/site:
//   • ads.txt في جذر الموقع، وصفحة التعريف: المواضع الأربعة (الصوري بعد سؤال اليوم، وداخل المقالة بعد المزايا، وضمن الخلاصة بين
//     المستجدات، والمتعدد آخر الصفحة) تُملأ حين تقترب من الشاشة وحدها، بعلامة «إعلان»، ورمز AdSense مرة واحدة؛ وتغيير السمة لا يعيدها؛
//     وخارج الموقع المعتمد (هنا localhost) لا إعلان ولا طلب إلا في وضع الاختبار؛ وروابط Google Play، وAppGallery «قريباً»
//   • نسخة الويب من التطبيق: تعريف موجز تحت الدخول بزر «عن قانون تاهيرو» وGoogle Play؛ إعلان صوري أسفل الردهة، وضمن الخلاصة بين
//     القوانين وبين القرارات، وداخل المقالة آخر نص المادة وآخر القرار (لا يُعاد برسم الشاشة نفسها، ولا قبل ADW_GAP في المكتبة)،
//     ومتعدد آخر نتيجة الامتحان؛ ولا إعلان في الأسئلة ولا في دردشة TAHIRO AI؛ والموضع الذي لا يُملأ يُطوى؛ و«ساعة دون إعلانات» تُخفيها
//   • المكافأة في الويب: دون وحدة المكافأة «رصيد التوكن» وزر تطبيق أندرويد؛ ومعها (وحدة AdSense التجريبية) محطات المسار ومضاعفة
//     الهدية بإعلان شوهد إلى آخره (status = viewed) والمطالبة من الخادم، ولا مكافأة لإعلان أُغلق قبل آخره، ولا شيء دون إعلان
//   • تطبيق الهاتف (Capacitor): لا AdSense أبداً، ولا رابط Google Play
//   • v8.20 «الاستجابة لحظر الإعلانات»: علامات AdSense في <head> الصفحتين اللتين فيهما إعلانات وحدهما (لا الصفحات القانونية ولا
//     dist/app ولا تطبيق الهاتف)، وفي الموقع المعتمد أو وضع الاختبار وحدهما؛ ومانع يحجب رسائل Google ويخفي العناصر: شريط Google السفلي
//     بالإنجليزية ويُحجز مكانه (--fcb) فلا يغطي شاشات التطبيق ولا أزراره ولا آخر صفحة التعريف؛ وحجب الشبكة وحده أو رسائل تعمل: لا شريط
// AdSense نفسه بديل (adsbygoogle.js من هنا، لا من الشبكة)، وSupabase على Postgres حقيقي بكل الهجرات كما في e2e_v88.
const { chromium } = require('playwright');
const { spawn, execFileSync } = require('child_process');
const crypto = require('crypto');
const path = require('path'), os = require('os'), fs = require('fs');
const ROOT = path.resolve(__dirname, '..', '..');
const OUT = process.env.QT_SHOTS || path.join(os.tmpdir(), 'qt-shots'); fs.mkdirSync(OUT, { recursive: true });
const SITE = path.join(ROOT, 'dist', 'site');
const PORT = +(process.env.QT_V818_PORT || 8768), BASE = `http://localhost:${PORT}`;
const PG_HOST = process.env.QT_PG_HOST || '/var/lib/postgresql', PG_PORT = process.env.QT_PG_PORT || '5439';
const CLOUD = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'cloud.json'), 'utf8'));
const AS = CLOUD.adsense;
const errs = [];
const ok = (c, m) => { if (!c) { errs.push('FAIL: ' + m); console.log('✗', m); } else console.log('✓', m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- القاعدة: كل الهجرات (المحفظة ومطالبة المكافأة من الخادم) ---------- */
const PSQL = ['-h', PG_HOST, '-p', PG_PORT, '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q'];
const psql = (args, input) => execFileSync('psql', PSQL.concat(args), { encoding: 'utf8', input });
psql(['-f', path.join(ROOT, 'tests', 'sql', 'shim.sql')]);
for (const f of fs.readdirSync(path.join(ROOT, 'supabase', 'migrations')).filter(f => f.endsWith('.sql')).sort())
  psql(['-d', 'qt', '-f', path.join(ROOT, 'supabase', 'migrations', f)]);
const sql = q => psql(['-d', 'qt', '-At'], q).trim();
const dq = s => { const tag = '$q' + crypto.randomBytes(4).toString('hex') + '$'; return tag + s + tag; };
const lit = v => v == null ? 'null' : typeof v === 'number' || typeof v === 'boolean' ? String(v)
  : typeof v === 'object' ? dq(JSON.stringify(v)) + '::jsonb' : dq(String(v));
const TABLE = new Set(['qt_board', 'qt_duel_board', 'qt_board_branch']), VOID = new Set(['qt_daily_answer', 'qt_duel_result', 'qt_report', 'qt_tok_seen']);
function rpc(uid, fn, args) {
  const named = Object.entries(args || {}).map(([k, v]) => `${k} => ${lit(v)}`).join(', ');
  const who = uid ? `set role authenticated; select set_config('request.jwt.claims', '{"sub":"${uid}","role":"authenticated"}', false);`
                  : `set role anon; select set_config('request.jwt.claims', '{"role":"anon"}', false);`;
  const body = TABLE.has(fn) ? `select coalesce(jsonb_agg(t), '[]'::jsonb) from public.${fn}(${named}) t;`
             : VOID.has(fn) ? `select public.${fn}(${named}); select 'null';` : `select to_jsonb(public.${fn}(${named}));`;
  try { const out = sql(who + body).split('\n').pop(); return { data: out === '' ? null : JSON.parse(out), error: null }; }
  catch (e) { return { data: null, error: { message: String(e.stderr || e.message).split('\n').find(l => /ERROR/.test(l)) || 'sql error' } }; }
}
const bal = uid => +sql(`select bal from qt_tok_wallet where uid = '${uid}'`);
const ledger = uid => sql(`select coalesce(string_agg(why || ':' || delta || ':' || coalesce(via,''), ',' order by id), '') from qt_tok_ledger where uid = '${uid}'`);

const MOCK_SB = `window.supabase={createClient(url,key,o){
  const st=o.auth.storage, K=o.auth.storageKey;
  const sess=async()=>{ const raw=await st.getItem(K); return raw?JSON.parse(raw):null; };
  const uid=async()=>{ const s=await sess(); return s&&s.user&&s.user.id||null; };
  const save=async user=>{ const s={ access_token:'t-'+user.id, user }; await st.setItem(K, JSON.stringify(s)); return s; };
  return { auth:{ async getSession(){ return { data:{ session:await sess() }, error:null }; },
      async signInAnonymously(){ const id=await window.__sbSignIn(); const s=await save({ id, is_anonymous:true }); return { data:{ session:s, user:s.user }, error:null }; },
      async signOut(){ await st.removeItem(K); return { error:null }; } },
    rpc(fn,args){ return (async()=>window.__sbRpc(await uid(), fn, args||{}))(); },
    functions:{ invoke:async(name)=>name==='qt-pulse' ? { data:{ ok:true }, error:null } : { data:null, error:{ message:'e2e: no AI here' } } } };
}};`;
const MOCK_PN = `(function(){ class PubNub{ constructor(c){ this.ls=[]; } addListener(l){ this.ls.push(l); }
  subscribe(){ setTimeout(()=>this.ls.forEach(l=>l.status&&l.status({category:'PNConnectedCategory'})),5); } unsubscribe(){} unsubscribeAll(){}
  publish(){ return Promise.resolve({}); } async hereNow(){ return { totalOccupancy:1 }; } destroy(){} } window.PubNub=PubNub; })();`;
const MOCK_AB = `window.Ably={ Realtime:class{ constructor(){ this.connection={ on(cb){ setTimeout(()=>cb({current:'connected'}),5); }, close(){}, connect(){} };
  this.channels={ get:()=>({ subscribe:async()=>{} }) }; } close(){} } };`;
// AdSense بديل: يملأ أول وحدة لم تُملأ عند كل push({}) (أو «لا إعلان» لما في unfill)، ويجيب إعلان المكافأة (params.google_ad_format = rewarded)
// بإعلان يُشاهد إلى آخره، أو يُغلق قبله (mode = dismissed)، أو لا إعلان (mode = nofill)
const ADS_STUB = `(() => {
  const L = window.__ads = window.__ads || { pushes: [], rewarded: [], loads: 0, mode: 'viewed', unfill: [], shown: 0, disposed: 0, orphan: 0 };
  L.loads++;
  const q = Array.isArray(window.adsbygoogle) ? window.adsbygoogle.slice() : [];
  const fillOne = () => {
    const ins = [...document.querySelectorAll('ins.adsbygoogle')].find(x => !x.getAttribute('data-adsbygoogle-status'));
    if (!ins) { L.orphan++; return; }
    ins.setAttribute('data-adsbygoogle-status', 'done');
    const slot = ins.getAttribute('data-ad-slot');
    L.pushes.push({ slot, fmt: ins.getAttribute('data-ad-format'), key: ins.getAttribute('data-ad-layout-key'), layout: ins.getAttribute('data-ad-layout'),
                    resp: ins.getAttribute('data-full-width-responsive'), test: ins.getAttribute('data-adtest'), client: ins.getAttribute('data-ad-client'),
                    where: (ins.closest('[data-key]') || {}).dataset ? ins.closest('[data-key]').dataset.key : (ins.closest('[data-ad]') || {}).dataset?.ad });
    if (L.unfill.includes(slot)) { ins.setAttribute('data-ad-status', 'unfilled'); return; }
    const f = document.createElement('div'); f.className = 'fakead'; f.style.cssText = 'height:90px;background:#ddd'; ins.appendChild(f);
    ins.setAttribute('data-ad-status', 'filled');
  };
  const handle = o => {
    if (o && o.params && o.params.google_ad_format === 'rewarded') {
      L.rewarded.push({ slot: o.params.google_ad_slot, client: o.params.google_ad_client });
      const cb = o.params.google_ad_loaded_callback, mode = L.mode;
      setTimeout(() => { if (mode === 'nofill') return cb(null);
        cb({ show(done) { L.shown++; setTimeout(() => done(mode === 'viewed' ? { status: 'viewed', reward: { type: 'tokens', amount: 1 } } : { status: mode }), 80); },
             disposeAd() { L.disposed++; } }); }, 30);
      return;
    }
    fillOne();
  };
  window.adsbygoogle = { push: o => { handle(o); return 1; }, loaded: true };
  q.forEach(handle);
})();`;
const NATIVE = `window.Capacitor = { isNativePlatform: () => true, isPluginAvailable: () => false, getPlatform: () => 'android', Plugins: {} };`;

const ADSREQ = [];
async function setup(ctx) {
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await ctx.route(/gstatic\.com\/firebasejs/, r => r.abort());
  await ctx.route(/cdn\.jsdelivr\.net\/npm\/@supabase|unpkg\.com\/@supabase/, r => r.fulfill({ contentType: 'application/javascript', body: MOCK_SB }));
  await ctx.route(/pubnub@8\.10\.0/, r => r.fulfill({ contentType: 'application/javascript', body: MOCK_PN }));
  await ctx.route(/cdn\.ably\.com|npm\/ably@2/, r => r.fulfill({ contentType: 'application/javascript', body: MOCK_AB }));
  await ctx.route(/ps\.pndsn\.com/, r => r.fulfill({ contentType: 'application/json', body: '{"occupancy":3}' }));
  // لا شبكة حقيقية: واجهة Supabase المباشرة (لوحة الموقع وإحصاء سؤال اليوم) وصفحة Google Play بديلتان
  await ctx.route(/\.supabase\.co\//, r => r.fulfill({ contentType: 'application/json', body: /rpc\/qt_board/.test(r.request().url()) ? '[]' : 'null' }));
  await ctx.route(/play\.google\.com/, r => r.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><title>Google Play</title><p>Play</p>' }));
  await ctx.route(/www\.gstatic\.com\/(0emn|images\/icons)\//, r => r.abort());   // v8.20: ملف رسالة الحماية وأيقونتها (لا شبكة)
  await ctx.route(/googlesyndication\.com|doubleclick\.net|adtrafficquality\.google|fundingchoicesmessages/, r => {
    ADSREQ.push(r.request().url());
    if (/pagead\/js\/adsbygoogle\.js\?client=ca-pub-\d{16}$/.test(r.request().url())) return r.fulfill({ contentType: 'application/javascript', body: ADS_STUB });
    return r.abort();
  });
  await ctx.exposeBinding('__sbSignIn', () => { const id = crypto.randomUUID(); sql(`insert into auth.users(id) values ('${id}')`); return id; });
  await ctx.exposeBinding('__sbRpc', (src, uid, fn, args) => rpc(uid, fn, args));
}
// v8.20: fc = 'block' مانع يحجب رسائل Google (الشبكة) ويخفي عناصرها (التجميل، كـ uBlock)، و'ok' رسائل Google تعمل (بديلة)
const FC_PUB = AS.client.slice(3), FC_KEY = Buffer.from(FC_PUB).toString('base64');
async function device(browser, name, { test = true, native = false, siteTest = false, fc = '' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-MA', serviceWorkers: 'block' });
  await setup(ctx);
  if (test) await ctx.addInitScript(() => { try { localStorage.setItem('qt:adw-test', '1'); } catch (e) {} });
  if (siteTest) await ctx.addInitScript(() => { try { localStorage.setItem('qts:adtest', '1'); } catch (e) {} });
  if (native) await ctx.addInitScript(NATIVE);
  if (fc === 'block') {
    await ctx.route(/fundingchoicesmessages\.google\.com|www\.gstatic\.com\/0emn/, r => { ADSREQ.push(r.request().url()); return r.abort(); });
    await ctx.addInitScript(() => { const add = () => { const st = document.createElement('style'); st.textContent = '.div-gpt-ad{display:none!important}';
      document.documentElement.appendChild(st); }; if (document.documentElement) add(); else document.addEventListener('readystatechange', add, { once: true }); });
  } else if (fc === 'ok') {
    await ctx.route(/fundingchoicesmessages\.google\.com/, r => { ADSREQ.push(r.request().url()); const u = r.request().url();
      if (/\/b\/pub-/.test(u)) return r.fulfill({ contentType: 'application/javascript', body: `window[${JSON.stringify(FC_KEY)}]=btoa(JSON.stringify([${JSON.stringify(FC_PUB)}]));` });
      if (/\/i\/pub-/.test(u)) return r.fulfill({ contentType: 'application/javascript', body: 'window.__fcLoaded=1;' });
      return r.fulfill({ status: 204, body: '' }); });
  }
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(name + ' pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|net::|ERR_|gstatic|googlesyndication|Failed to load resource/.test(m.text())) errs.push(name + ' console: ' + m.text()); });
  page.on('dialog', d => d.accept());
  return page;
}
const acceptTerms = async (page, ms = 15000) => { const c = await page.waitForSelector('#tgate #tgC', { timeout: ms }).catch(() => null);
  if (!c) return false; await c.check(); await page.click('#tgY'); await page.waitForSelector('#tgate', { state: 'detached', timeout: 4000 }).catch(() => null); return true; };
const until = (page, fn, arg, ms = 8000) => page.waitForFunction(fn, arg, { timeout: ms }).catch(() => null);
const pushes = page => page.evaluate(() => (window.__ads && window.__ads.pushes) || []);
const closeSheets = page => page.evaluate(() => document.querySelectorAll('.sheet').forEach(s => s.remove()));
const toastWait = async (page, re, ms = 8000) => { const t0 = Date.now(); for (;;) { const s = await page.evaluate(() => [...document.querySelectorAll('.toast')].map(x => x.textContent).join(' | '));
  if (re.test(s) || Date.now() - t0 > ms) return s; await sleep(80); } };
// يظهر الموضع ويقترب من الشاشة: يُطلب إعلانه
const reveal = (page, sel) => page.evaluate(s => { const el = document.querySelector(s); if (el) el.scrollIntoView({ block: 'center' }); return !!el; }, sel);
async function enter(page, alias) {
  await page.goto(BASE + '/'); await page.fill('#alias', alias); await page.click('#enter');
  await acceptTerms(page);
  const ob = await page.waitForSelector('#onbs', { timeout: 3000 }).catch(() => null); if (ob) await ob.click();
  const rc = await page.waitForSelector('#rcx', { timeout: 15000 }).catch(() => null); if (rc) await rc.click();
  const gp = await page.waitForSelector('.sheet.tkpop [data-ok]', { timeout: 12000 }).catch(() => null); if (gp) await gp.click();
  await page.waitForSelector('#lobby:not(.hidden)', { timeout: 10000 });
  await closeSheets(page);
}

(async () => {
  // ===== الملفات المبنية =====
  ok(fs.readFileSync(path.join(SITE, 'ads.txt'), 'utf8') === AS.adsTxt + '\n', 'ads.txt في جذر الموقع: سطر AdSense كما أعطاه (google.com, pub-…, DIRECT, f08c47fec0942fa0)');
  ok(!/googlesyndication|adsbygoogle|fundingchoicesmessages|__qtAbr/.test(['privacy.html', 'terms.html', 'delete-data.html', 'about-us.html', 'contact.html', '404.html', 'c/index.html', 'r/index.html', 'admin.html', 'app/index.html'].map(f => fs.readFileSync(path.join(SITE, f), 'utf8')).join('')),
     'لا AdSense في الصفحات القانونية ولا في «من نحن» و«اتصل بنا» ولا في صفحتي رابطَي التحدي والدعوة ولا في صفحة الخطأ');
  const www = path.join(ROOT, 'www', 'index.html');
  if (fs.existsSync(www)) ok(/const adwWeb = \(\) => !isNative\(\)/.test(fs.readFileSync(www, 'utf8')), 'تطبيق الهاتف (www): وحدة AdSense نفسها محصورة في الويب (isNative)');
  // v8.20: علامات «الاستجابة لحظر الإعلانات» في <head> الصفحتين اللتين فيهما إعلانات وحدهما، ولا شيء منها في أصل تطبيق الهاتف
  const head820 = f => { const t = fs.readFileSync(path.join(SITE, f), 'utf8'); return t.slice(0, t.indexOf('</head>')); };
  ok(['index.html', 'about.html'].every(f => { const h = head820(f); return h.includes(`https://fundingchoicesmessages.google.com/i/${AS.client.slice(3)}?ers=1`)
       && h.includes("window.frames['googlefcPresent']") && /window\.__h82AlnkH6D91__\("[A-Za-z0-9+/=]{40,}"\)/.test(h) && h.includes('window.__qtAbr=(function(){'); }),
     'v8.20: علامة الاستجابة لحظر الإعلانات وإشارتها ورسالة الحماية من الخطأ في <head> التطبيق على الويب وصفحة التعريف');
  ok(![path.join(ROOT, 'dist', 'app', 'index.html'), www].filter(f => fs.existsSync(f)).some(f => /fundingchoicesmessages|__h82AlnkH6D91__/.test(fs.readFileSync(f, 'utf8'))),
     'ولا شيء منها في أصل تطبيق الهاتف (dist/app وwww)');

  const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: SITE, stdio: 'ignore' });
  const browser = await chromium.launch();
  try {
    for (let i = 0; i < 50; i++) { try { if ((await fetch(BASE + '/ads.txt')).ok) break; } catch (e) {} await sleep(100); }
    const at = await fetch(BASE + '/ads.txt'); ok(/text\/plain/.test(at.headers.get('content-type') || ''), 'ads.txt نص عادي (text/plain)');

    /* =================== صفحة التعريف =================== */
    // خارج الموقع المعتمد ودون وضع الاختبار: لا رمز AdSense ولا موضع مملوء
    ADSREQ.length = 0;
    const S0 = await device(browser, 'S0', { test: false });
    await S0.goto(BASE + '/about.html'); await S0.waitForSelector('#dq .stem, #dq .btn', { timeout: 8000 }); await sleep(600);
    await S0.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await sleep(700);
    ok(!ADSREQ.length && !(await S0.$('.adslot.on, ins.adsbygoogle')), 'صفحة التعريف على غير الموقع المعتمد (localhost): لا رمز AdSense ولا إعلان');
    const st0 = await S0.evaluate(() => ({ play: [...document.querySelectorAll('#play,#gplay,#fplay')].map(a => !a.classList.contains('hidden') && a.href),
      soon: !document.querySelector('#agsoon').classList.contains('hidden'), ag: document.querySelector('#agal').classList.contains('hidden'),
      tm: document.querySelector('#tmk').textContent, nav: !!document.querySelector('.top nav a[href="#get"]'), web: !!document.querySelector('#get .store[href="/"]') }));
    ok(st0.play.length === 3 && st0.play.every(h => h === CLOUD.play) && st0.soon && st0.ag && st0.nav && st0.web
       && /Google Play علامة تجارية لشركة Google LLC/.test(st0.tm) && /AppGallery علامة تجارية لشركة Huawei/.test(st0.tm),
       'صفحة التعريف: «حمّل من Google Play» في الواجهة وقسم «حمّل التطبيق» والتذييل برابط المتجر، وAppGallery «قريباً»، والويب، والعلامتان التجاريتان');
    await S0.evaluate(() => document.querySelector('#get').scrollIntoView()); await sleep(200);
    await S0.screenshot({ path: OUT + '/v818-site-get.png' });
    await S0.context().close();

    // وضع الاختبار: المواضع الأربعة تُملأ حين تقترب من الشاشة وحدها، ورمز AdSense مرة واحدة
    ADSREQ.length = 0;
    const S1 = await device(browser, 'S1', { test: false, siteTest: true });
    await S1.goto(BASE + '/about.html'); await S1.waitForSelector('#dq .stem, #dq .btn', { timeout: 8000 }); await sleep(700);
    const top = await pushes(S1);
    ok(top.length <= 1, 'أول الصفحة: لا يُطلب إلا ما قرب من الشاشة (' + top.map(x => x.slot).join(',') + ')');
    ok(await S1.evaluate(() => (window.__ads || {}).loads === 1) && ADSREQ.filter(u => /adsbygoogle\.js/.test(u)).length === 1,
       'v8.19: رمز AdSense عند فتح الصفحة (لرسائل الموافقة) قبل أن يقترب أي موضع آخر من الشاشة');
    for (let y = 0; y < 30; y++) { await S1.evaluate(k => window.scrollTo(0, k * 500), y); await sleep(120); }
    await until(S1, () => (window.__ads || {}).pushes && window.__ads.pushes.length >= 4, null, 6000);
    const sp = await pushes(S1), loads = await S1.evaluate(() => window.__ads.loads);
    const by = Object.fromEntries(sp.map(x => [x.slot, x]));
    ok(sp.length === 4 && loads === 1 && ADSREQ.filter(u => /adsbygoogle\.js/.test(u)).length === 1, 'المواضع الأربعة مملوءة، ورمز AdSense طُلب مرة واحدة');
    ok(by[AS.display] && by[AS.display].fmt === 'auto' && by[AS.display].resp === 'true' && by[AS.display].client === AS.client && by[AS.display].test === 'on',
       'الصوري: data-ad-format=auto وdata-full-width-responsive، بالحساب نفسه، وتجريبي في وضع الاختبار');
    ok(by[AS.infeed] && by[AS.infeed].fmt === 'fluid' && by[AS.infeed].key === AS.infeedKey, 'ضمن الخلاصة: fluid ومفتاح التخطيط ' + AS.infeedKey);
    ok(by[AS.inarticle] && by[AS.inarticle].layout === 'in-article' && by[AS.inarticle].fmt === 'fluid', 'داخل المقالة: in-article وfluid');
    ok(by[AS.multiplex] && by[AS.multiplex].fmt === 'autorelaxed', 'المتعدد: autorelaxed');
    const lay = await S1.evaluate(() => {
      const r = s => document.querySelector(s).getBoundingClientRect().top + scrollY;
      const slot = k => document.querySelector(`.adslot[data-ad="${k}"]`);
      return { lab: [...document.querySelectorAll('.adslot.on > small')].map(x => x.textContent),
        order: r('#daily') < r('.adslot[data-ad="display"]') && r('.adslot[data-ad="display"]') < r('#board') && r('#feat') < r('.adslot[data-ad="inarticle"]')
          && r('#tl') < r('.adslot[data-ad="infeed"]') && r('.adslot[data-ad="infeed"]') < r('#tl2') && r('#get') < r('.adslot[data-ad="multiplex"]'),
        notIn: !document.querySelector('#dq .adslot, #dq ins, #bb ins, .hero ins'), tl: document.querySelectorAll('#tl .tli').length };
    });
    ok(lay.lab.length === 4 && lay.lab.every(x => x === 'إعلان') && lay.order && lay.notIn && lay.tl === 3,
       'كل موضع بعلامة «إعلان» بين الأقسام: بعد سؤال اليوم، وبعد المزايا، وبين المستجدات (بعد الثالثة)، وآخر الصفحة؛ ولا إعلان داخل سؤال اليوم ولا اللوحة');
    // تغيير السمة يعيد رسم المستجدات ولا يمس الإعلانات
    await S1.emulateMedia({ colorScheme: 'light' }); await sleep(500);
    ok((await pushes(S1)).length === 4 && (await S1.$$('.adslot ins.adsbygoogle')).length === 4, 'تغيير السمة يعيد رسم الصفحة دون طلب إعلان جديد');
    await S1.evaluate(() => document.querySelector('.adslot[data-ad="infeed"]').scrollIntoView({ block: 'center' })); await sleep(200);
    await S1.screenshot({ path: OUT + '/v818-site-infeed.png' });
    await S1.context().close();

    /* =================== نسخة الويب: خارج الموقع المعتمد دون وضع الاختبار =================== */
    ADSREQ.length = 0;
    const W0 = await device(browser, 'W0', { test: false });
    await enter(W0, 'نوال');
    await W0.evaluate(() => { const l = document.querySelector('#lobby'); l.scrollTop = l.scrollHeight; }); await sleep(700);
    ok(await W0.evaluate(() => !adwWeb() && document.querySelector('#adwLobby').hidden && !document.querySelector('.adw.on')) && !ADSREQ.length,
       'نسخة الويب على غير الموقع المعتمد: لا موضع إعلان ولا طلب إلى AdSense');
    await W0.context().close();

    /* =================== نسخة الويب: الدخول والردهة =================== */
    ADSREQ.length = 0;
    const W = await device(browser, 'W');
    await W.goto(BASE + '/'); await W.waitForSelector('#lWeb:not(.hidden)', { timeout: 8000 });
    const lw = await W.evaluate(() => ({ t: document.querySelector('#lWeb p').textContent, about: !!document.querySelector('#lWeb a[href="/about"]'),
      ply: (document.querySelector('#lWeb a[data-ply="login"]') || {}).href, tgt: (document.querySelector('#lWeb a[data-ply]') || {}).target, ads: !!document.querySelector('#login .adw.on, #login ins') }));
    ok(/بنك أسئلة القانون المغربي/.test(lw.t) && lw.about && lw.ply === CLOUD.play && lw.tgt === '_blank' && !lw.ads,
       'شاشة الدخول في الويب: تعريف موجز، وزر «عن قانون تاهيرو» (/about)، وزر Google Play في نافذة جديدة؛ ولا إعلان في الدخول');
    ok(ADSREQ.filter(u => /adsbygoogle\.js/.test(u)).length === 1 && ADSREQ.every(u => /adsbygoogle\.js|fundingchoicesmessages\.google\.com\//.test(u))
       && await W.evaluate(() => (window.__ads || {}).loads === 1 && !window.__ads.pushes.length && !window.__ads.orphan && !document.querySelector('ins.adsbygoogle')),
       'v8.19: رمز AdSense وحده عند فتح نسخة الويب (لرسائل الموافقة، ومعه علامة الاستجابة لحظر الإعلانات v8.20)، ولا وحدة إعلانية ولا طلب إعلان في شاشة الدخول');
    ok(ADSREQ.includes(`https://fundingchoicesmessages.google.com/i/${FC_PUB}?ers=1`) && await W.evaluate(() => window.__qtAbr === true
         && !!document.querySelector('iframe[name="googlefcPresent"]') && !getComputedStyle(document.documentElement).getPropertyValue('--fcb').replace(/^0px$/, '')),
       'v8.20: علامة الاستجابة لحظر الإعلانات عند الفتح (حساب AdSense نفسه) وإشارة googlefcPresent؛ وحجب الشبكة وحده (دون إخفاء العناصر): لا شريط');
    await W.screenshot({ path: OUT + '/v818-login-web.png' });
    await enter(W, 'سهام');
    const uid = await W.evaluate(() => CS.uid);
    // v8.22: وحدة Ad Manager لها فحصها (e2e_v822)؛ وهنا مسار AdSense كما كان (دون وحدة مكافأة، ثم وحدة AdSense التجريبية)
    ok(await W.evaluate(() => !!gamUnit() && delete CLOUD.admanager && !gamUnit()), 'v8.22: وحدة Ad Manager في الإعداد، وتُنحّى هنا لفحص مسار AdSense');
    // v8.21: «مجتمع القانونيين» بين شريط الفروع وموضع الإعلان
    const lob = await W.evaluate(() => { const e = document.querySelector('#adwLobby'), h = e.previousElementSibling;
      return { hidden: e.hidden, last: e.nextElementSibling && e.nextElementSibling.id, prev: h.id, prev2: h.previousElementSibling && h.previousElementSibling.className }; });
    ok(!lob.hidden && lob.prev === 'cmHub' && lob.prev2 === 'rail' && lob.last === 'lbLegal', 'الردهة: موضع إعلان واحد أسفلها، بعد شريط الفروع و«مجتمع القانونيين» وقبل روابط البنود');
    await W.evaluate(() => { const l = document.querySelector('#lobby'); l.scrollTop = l.scrollHeight; });
    await until(W, () => (window.__ads || {}).pushes && window.__ads.pushes.length >= 1, null, 6000);
    let pw = await pushes(W);
    ok(pw.length === 1 && pw[0].slot === AS.display && pw[0].fmt === 'auto' && pw[0].where === 'lobby' && pw[0].test === 'on'
       && await W.evaluate(() => document.querySelector('#adwLobby > small').textContent === 'إعلان'), 'إعلان الردهة: الصوري حين يقترب من الشاشة، بعلامة «إعلان»');
    await sleep(300); await W.screenshot({ path: OUT + '/v818-lobby-ad.png' });
    await W.evaluate(() => { paintLobby(); paintLobby(); }); await sleep(400);
    ok((await pushes(W)).length === 1 && (await W.$$('#adwLobby ins')).length === 1, 'رسم الردهة من جديد لا يطلب إعلاناً جديداً');
    // «المزيد»: تطبيق أندرويد (ولا «الإعلانات» دون وحدة مكافأة في الويب)
    await W.click('#openMore');
    const mk = await W.$$eval('.sheet .li', x => x.map(b => b.dataset.k));
    ok(mk.includes('play') && !mk.includes('ads'), '«المزيد» في الويب: «تطبيق أندرويد»، ولا «الإعلانات» ما دامت وحدة المكافأة غائبة');
    const [pop] = await Promise.all([W.waitForEvent('popup', { timeout: 5000 }).catch(() => null), W.click('.sheet .li[data-k="play"]')]);
    ok(pop && pop.url().startsWith('https://play.google.com/store/apps/details?id=com.qanontahiro.app'), '«تطبيق أندرويد» يفتح صفحة التطبيق في Google Play');
    if (pop) await pop.close().catch(() => {});
    await closeSheets(W);

    /* =================== المحفظة دون وحدة المكافأة: الرصيد وزر تطبيق أندرويد =================== */
    await W.evaluate(() => openPath({ from: 'test' }));
    await W.waitForSelector('.sheet.tokp', { timeout: 8000 }); await sleep(500);
    const wl = await W.evaluate(() => ({ h: document.querySelector('#tkpH').textContent, map: !!document.querySelector('.tokp .tkmap'),
      ply: (document.querySelector('.tokp a.plybtn') || {}).href, t: (document.querySelector('.tokp .tkplys') || {}).textContent || '' }));
    ok(wl.h === 'رصيد التوكن' && !wl.map && wl.ply === CLOUD.play && /حساب Google نفسه/.test(wl.t),
       'المحفظة في الويب دون وحدة المكافأة: «رصيد التوكن» وزر «اكسب توكن أكثر في تطبيق أندرويد»، والرصيد واحد بحساب Google');
    await W.screenshot({ path: OUT + '/v818-wallet-noreward.png' });
    await closeSheets(W);

    /* =================== المكتبة: ضمن الخلاصة وداخل المقالة =================== */
    await W.evaluate(() => { ADW.libAt = 0; openTexts(); });
    await W.waitForSelector('.sheet #txv [data-law]', { timeout: 10000 });
    const feed = await W.evaluate(() => { const a = document.querySelector('#txv .adw[data-adw="infeed"]'); const L = [...document.querySelectorAll('#txv [data-law]')];
      return { n: document.querySelectorAll('#txv .adw').length, after: a && L.indexOf(a.previousElementSibling) }; });
    ok(feed.n === 1 && feed.after === 7, 'النصوص القانونية: إعلان ضمن الخلاصة واحد، بعد القانون الثامن');
    let n0 = (await pushes(W)).length;
    await reveal(W, '#txv .adw[data-adw="infeed"]');
    await until(W, n => window.__ads.pushes.length > n, n0, 5000);
    pw = await pushes(W);
    ok(pw.length === n0 + 1 && pw[n0].slot === AS.infeed && pw[n0].key === AS.infeedKey && pw[n0].where === 'tx-home', 'يُطلب حين يقترب من الشاشة: ضمن الخلاصة بمفتاح تخطيطه');
    await W.screenshot({ path: OUT + '/v818-laws-infeed.png' });
    // المادة: داخل المقالة آخر النص (لا يُطلب قبل ADW_GAP من إعلان المكتبة السابق)
    const slug = await W.evaluate(async () => (await txIndex()).laws.find(l => l.n > 20).slug);
    await closeSheets(W);
    await W.evaluate(s => openTexts(s, '2'), slug);
    await W.waitForSelector('.sheet #txv .txt', { timeout: 10000 });
    n0 = (await pushes(W)).length;
    await reveal(W, '.sheet .adwh .adw'); await sleep(900);
    ok((await pushes(W)).length === n0 && await W.evaluate(() => !!document.querySelector('.adwh .adw') && !document.querySelector('.adwh ins')),
       'إعلان مكتبة جديد قبل ADW_GAP (30 ثانية) من سابقه: لا يُطلب، ويبقى الموضع فارغاً مطوياً');
    await W.evaluate(() => { ADW.libAt = 0; document.querySelector('.sheet [data-nav]:not([disabled])').click(); });
    await sleep(700); await reveal(W, '.sheet .adwh .adw');
    await until(W, n => window.__ads.pushes.length > n, n0, 5000);
    pw = await pushes(W);
    const art = await W.evaluate(() => ({ key: document.querySelector('.adwh').dataset.key, afterDisc: !!document.querySelector('#txv .disc') && document.querySelector('#txv').nextElementSibling.classList.contains('adwh') }));
    ok(pw.length === n0 + 1 && pw[n0].slot === AS.inarticle && pw[n0].layout === 'in-article' && /^art:/.test(art.key) && art.afterDisc,
       'المادة: إعلان داخل المقالة آخر نصها (بعد التنبيه)، حين يقترب من الشاشة');
    const insEl = await W.evaluate(() => { window.__ins = document.querySelector('.adwh ins'); return !!window.__ins; });
    await W.click('.sheet [data-fav]'); await sleep(600);
    ok(insEl && await W.evaluate(() => document.querySelector('.adwh ins') === window.__ins) && (await pushes(W)).length === n0 + 1,
       'حفظ المادة يعيد رسم الشاشة نفسها والإعلان كما هو (لا طلب جديد)');
    await W.screenshot({ path: OUT + '/v818-article-ad.png' });
    // شاشة الأبواب: لا إعلان
    await W.evaluate(() => document.querySelector('.sheet #txv [data-law]').click()); await W.waitForSelector('.sheet .toc', { timeout: 8000 });
    ok(await W.evaluate(() => !document.querySelector('.sheet .adw') && !document.querySelector('.adwh').dataset.key), 'شاشة أبواب القانون: لا إعلان');
    await closeSheets(W);

    /* =================== القرارات: ضمن الخلاصة في القائمة وداخل المقالة في القرار =================== */
    await W.evaluate(() => { ADW.libAt = 0; openJuris(); });
    await W.waitForSelector('.sheet #juv [data-ch]', { timeout: 15000 });
    ok(await W.evaluate(() => !document.querySelector('.sheet .adw')), 'الصفحة الأولى لمكتبة القرارات: لا إعلان');
    await W.click('.sheet #juv [data-ch="*"]'); await W.waitForSelector('.sheet #juv [data-ju]', { timeout: 8000 });
    const jf = await W.evaluate(() => { const a = document.querySelector('#juv .adw[data-adw="infeed"]'); const L = [...document.querySelectorAll('#juv [data-ju]')];
      return { n: document.querySelectorAll('#juv .adw').length, after: a && L.indexOf(a.previousElementSibling) }; });
    ok(jf.n === 1 && jf.after === 5, 'قائمة القرارات: إعلان ضمن الخلاصة واحد، بعد القرار السادس');
    n0 = (await pushes(W)).length;
    await reveal(W, '#juv .adw'); await until(W, n => window.__ads.pushes.length > n, n0, 5000);
    pw = await pushes(W); ok(pw.length === n0 + 1 && pw[n0].slot === AS.infeed && /^ju-list:/.test(pw[n0].where), 'ويُطلب حين يقترب من الشاشة');
    await W.evaluate(() => { ADW.libAt = 0; document.querySelector('#juv [data-ju]').click(); });
    await W.waitForSelector('.sheet #juv .jsrc', { timeout: 8000 });
    await reveal(W, '.sheet .adwh .adw'); await until(W, n => window.__ads.pushes.length > n, n0 + 1, 5000);
    pw = await pushes(W);
    ok(pw.length === n0 + 2 && pw[n0 + 1].slot === AS.inarticle && /^ju:/.test(pw[n0 + 1].where), 'القرار: إعلان داخل المقالة آخر نصه');
    await closeSheets(W);

    /* =================== الأسئلة ودردشة TAHIRO AI: لا إعلان؛ ونتيجة الامتحان: المتعدد آخرها =================== */
    await W.evaluate(() => openQuiz('exam')); await W.waitForSelector('#quiz:not(.hidden) .qbody', { timeout: 8000 });
    ok(await W.evaluate(() => !document.querySelector('#quiz .adw')), 'سؤال الامتحان: لا إعلان');
    n0 = (await pushes(W)).length;
    await W.evaluate(() => { const s = S.sess; s.answers = s.queue.slice(0, 6).map(q => ({ id: q.id, exact: true, gain: 1 })); showResults(false); });
    await W.waitForSelector('#quiz .res', { timeout: 5000 });
    const res = await W.evaluate(() => { const a = document.querySelector('#quiz .adw'); return a && { kind: a.dataset.adw, last: a === document.querySelector('#quiz .qbody').lastElementChild }; });
    ok(res && res.kind === 'multiplex' && res.last, 'نتيجة الامتحان (6 أجوبة): إعلان متعدد آخرها، بعد قائمة الأسئلة');
    await reveal(W, '#quiz .adw'); await until(W, n => window.__ads.pushes.length > n, n0, 5000);
    pw = await pushes(W); ok(pw.length === n0 + 1 && pw[n0].slot === AS.multiplex && pw[n0].fmt === 'autorelaxed', 'ويُطلب حين يقترب من الشاشة (autorelaxed)');
    await sleep(200); await W.screenshot({ path: OUT + '/v818-results-ad.png' });
    await W.evaluate(() => closeQuiz());
    // جلسة بأقل من خمسة أجوبة: لا إعلان
    await W.evaluate(() => { openQuiz('exam'); const s = S.sess; s.answers = s.queue.slice(0, 3).map(q => ({ id: q.id, exact: true, gain: 1 })); showResults(false); });
    ok(await W.evaluate(() => !document.querySelector('#quiz .adw')), 'نتيجة بأقل من خمسة أجوبة: لا إعلان');
    await W.evaluate(() => closeQuiz());
    await W.evaluate(() => { openTahiro(); }); await sleep(1500);
    ok(await W.evaluate(() => !!document.querySelector('.sheet') && !document.querySelector('.sheet .adw, .sheet ins')), 'دردشة TAHIRO AI: لا إعلان');
    await closeSheets(W);

    // الموضع الذي لا يُملأ يُطوى
    await W.evaluate(() => { window.__ads.unfill.push(window.__qtMultiplex = CLOUD.adsense.multiplex); openQuiz('exam'); const s = S.sess;
      s.answers = s.queue.slice(0, 6).map(q => ({ id: q.id, exact: false, gain: 0 })); showResults(false); });
    await reveal(W, '#quiz .adw'); await until(W, () => document.querySelector('#quiz ins[data-ad-status]'), null, 5000);
    ok(await W.evaluate(() => getComputedStyle(document.querySelector('#quiz .adw')).display === 'none'), 'موضع لم يُملأ (data-ad-status = unfilled) يُطوى فلا يبقى فراغ');
    await W.evaluate(() => closeQuiz());
    ok((await W.evaluate(() => window.__ads.orphan)) === 0, 'لا push دون وحدة تنتظره (كل طلب لوحدة واحدة)');

    /* =================== إعلان المكافأة في الويب (وحدة AdSense التجريبية) =================== */
    await W.evaluate(() => { CLOUD.adsense.rewarded = '1234567890'; });
    ok(await W.evaluate(() => adwRewardOk() && tokAds()), 'متى وُضعت وحدة المكافأة: المسار والمضاعفة متاحان في الويب');
    await W.evaluate(() => openPath({ from: 'test' }));
    await W.waitForSelector('.sheet.tokp .tkmap .tkst.next', { timeout: 20000 });
    ok(await W.evaluate(() => !document.querySelector('.tokp a.plybtn')), 'ومعها لا حاجة إلى زر تطبيق أندرويد في المحفظة');
    const b0 = bal(uid);
    await W.evaluate(() => document.querySelector('.tokp .tkst[data-st="1"]').click());
    const t1 = await toastWait(W, /\+?100|١٠٠/, 10000);
    await until(W, () => tokN() === 1, null, 8000);
    const rw = await W.evaluate(() => ({ r: window.__ads.rewarded, shown: window.__ads.shown }));
    ok(bal(uid) === b0 + 100 && /ad1:100:client/.test(ledger(uid)) && rw.r.length === 1 && rw.r[0].slot === '1234567890' && rw.r[0].client === AS.client && rw.shown === 1,
       'المحطة الأولى: إعلان المكافأة (params.google_ad_format = rewarded) شوهد إلى آخره، والمطالبة من الخادم: +100 (' + t1 + ')');
    await sleep(21000);                                        // الفاصل بين محطتين (20 ثانية)
    await W.evaluate(() => { window.__ads.mode = 'dismissed'; });
    await W.evaluate(() => document.querySelector('.tokp .tkst[data-st="2"]').click());
    const t2 = await toastWait(W, /لم يكتمل الإعلان/, 8000);
    ok(/لم يكتمل الإعلان، فلم تُمنح المكافأة/.test(t2) && bal(uid) === b0 + 100 && await W.evaluate(() => tokN() === 1), 'إعلان أُغلق قبل آخره (dismissed): لا مكافأة');
    await W.evaluate(() => { window.__ads.mode = 'nofill'; document.querySelectorAll('.toast').forEach(x => x.remove()); });
    await W.evaluate(() => document.querySelector('.tokp .tkst[data-st="2"]').click());
    const t3 = await toastWait(W, /لا إعلان متاح الآن/, 8000);
    ok(/لا إعلان متاح الآن/.test(t3) && bal(uid) === b0 + 100, 'لا إعلان متاح (nofill): يُقال ذلك، ولا مكافأة دون إعلان');
    await W.screenshot({ path: OUT + '/v818-wallet-reward.png' });
    await closeSheets(W);
    // «ساعة دون إعلانات» من «المزيد ← الإعلانات» في الويب، وتُخفي كل مواضع الإعلانات
    await W.evaluate(() => { window.__ads.mode = 'viewed'; document.querySelectorAll('.toast').forEach(x => x.remove()); });
    await W.click('#openMore');
    ok((await W.$$eval('.sheet .li', x => x.map(b => b.dataset.k))).includes('ads'), '«المزيد ← الإعلانات» في الويب متى وُجدت وحدة المكافأة');
    await W.click('.sheet .li[data-k="ads"]'); await W.waitForSelector('.sheet #adfree:not([disabled])', { timeout: 5000 });
    ok(/في الويب قواعد ثابتة/.test(await W.textContent('.sheet .sub')) && !(await W.$('.sheet .meta[style*="brass"]')), 'مركز الإعلانات بقواعد الويب، دون تنبيه نسخة الاختبار الخاص بالهاتف');
    await W.click('.sheet #adfree');
    await toastWait(W, /ساعة كاملة دون إعلانات/, 8000);
    ok(await W.evaluate(() => adsFree() && !adwOn() && document.querySelector('#adwLobby').hidden && [...document.querySelectorAll('.adw')].every(x => x.hidden)),
       'ساعة دون إعلانات (بإعلان مكافأة شوهد): كل مواضع الإعلانات مخفية');
    await W.evaluate(() => { ADW.libAt = 0; openTexts(); }); await W.waitForSelector('.sheet #txv [data-law]', { timeout: 8000 });
    ok(await W.evaluate(() => !document.querySelector('.sheet .adw')), 'ولا موضع إعلان جديد خلالها');
    await closeSheets(W);
    await W.context().close();

    /* =================== v8.20: الاستجابة لحظر الإعلانات — مانع يحجب رسائل Google ويخفي عناصرها =================== */
    const bar = page => page.evaluate(() => { const el = [...document.body.children].find(x => x.style && x.style.position === 'fixed' && x.style.bottom === '0px'
        && /blocking software/i.test(x.textContent || ''));
      return el ? { h: Math.ceil(el.getBoundingClientRect().height), t: el.textContent.replace(/\s+/g, ' ').trim(), fcb: getComputedStyle(document.documentElement).getPropertyValue('--fcb').trim() } : null; });
    const B1 = await device(browser, 'B1', { fc: 'block' });
    await B1.goto(BASE + '/'); await B1.waitForSelector('#alias', { timeout: 8000 });
    await until(B1, () => [...document.body.children].some(x => x.style && x.style.position === 'fixed' && /blocking software/i.test(x.textContent || '')), null, 9000);
    await until(B1, () => { const el = [...document.body.children].find(x => x.style && x.style.position === 'fixed' && /blocking software/i.test(x.textContent || ''));
      return el && getComputedStyle(document.documentElement).getPropertyValue('--fcb').trim() === Math.ceil(el.getBoundingClientRect().height) + 'px'; }, null, 5000);
    let bb = await bar(B1);
    ok(bb && /You are seeing this message because ad or script blocking software is interfering with this page\./.test(bb.t) && /Disable any ad or script blocking software, then reload this page\./.test(bb.t),
       'مانع يحجب رسائل Google ويخفي عناصرها: رسالة الحماية من الخطأ كما أعطاها AdSense (شريط بالإنجليزية أسفل الصفحة)');
    ok(bb && bb.h > 30 && bb.fcb === bb.h + 'px' && await B1.evaluate(h => getComputedStyle(document.querySelector('#login')).bottom === h + 'px', bb.h),
       `ويُحجز ارتفاعه (--fcb = ${bb && bb.fcb}): شاشة الدخول تنتهي فوقه`);
    await B1.screenshot({ path: OUT + '/v820-login-bar.png' });
    await enter(B1, 'مريم');
    await B1.waitForSelector('#tfab', { state: 'visible', timeout: 8000 }).catch(() => null);
    bb = await bar(B1);
    const lay820 = await B1.evaluate(h => { const H = innerHeight, r = s => { const e = document.querySelector(s); return e && e.getBoundingClientRect(); };
      const tf = r('#tfab'), tk = r('#tokfab'), lb = getComputedStyle(document.querySelector('#lobby')).paddingBottom;
      return { tf: tf ? Math.round(tf.bottom) : null, tk: tk && tk.width ? Math.round(tk.bottom) : null, lim: H - h, lb: parseFloat(lb) }; }, bb ? bb.h : 0);
    ok(bb && lay820.tf != null && lay820.tf <= lay820.lim && (lay820.tk == null || lay820.tk <= lay820.lim) && lay820.lb >= bb.h,
       `الردهة: فقاعة TAHIRO AI وفقاعة التوكن فوق الشريط، وأسفل الردهة يُدفع فوقه (${JSON.stringify(lay820)})`);
    // أسفل الردهة: يُملأ موضع الإعلان حين يقترب فيطول المحتوى، فيُعاد التمرير إلى آخره بعده
    for (let k = 0; k < 3; k++) { await B1.evaluate(() => { const l = document.getElementById('lobby'); l.scrollTop = l.scrollHeight; }); await sleep(300); }
    const legal820 = await B1.evaluate(h => { const l = document.getElementById('lobby'), as = [...document.querySelectorAll('#lbLegal a')];
      return { ok: as.length > 0 && as.every(a => a.getBoundingClientRect().bottom <= innerHeight - h + 1), max: Math.round(Math.max(...as.map(a => a.getBoundingClientRect().bottom))),
        lim: innerHeight - h, st: Math.round(l.scrollTop), sh: l.scrollHeight, ch: l.clientHeight, lb: getComputedStyle(l).paddingBottom, body: document.body.className }; }, bb ? bb.h : 0);
    ok(legal820.ok, 'آخر الردهة (روابط الصفحات) يُرى فوق الشريط ' + JSON.stringify(legal820));
    await B1.screenshot({ path: OUT + '/v820-lobby-bar.png' });
    await B1.evaluate(() => { openQuiz('labour'); }); await B1.waitForSelector('#quiz:not(.hidden)', { timeout: 8000 });
    ok(await B1.evaluate(h => getComputedStyle(document.querySelector('#quiz')).bottom === h + 'px', bb ? bb.h : 0), 'شاشة الأسئلة تنتهي فوق الشريط');
    await B1.context().close();
    // صفحة التعريف: يُحجز ارتفاعه أسفل الصفحة
    const B2 = await device(browser, 'B2', { test: false, siteTest: true, fc: 'block' });
    await B2.goto(BASE + '/about.html'); await B2.waitForSelector('#dq .stem, #dq .btn', { timeout: 8000 });
    await until(B2, () => [...document.body.children].some(x => x.style && x.style.position === 'fixed' && /blocking software/i.test(x.textContent || '')), null, 9000);
    await until(B2, () => { const el = [...document.body.children].find(x => x.style && x.style.position === 'fixed' && /blocking software/i.test(x.textContent || ''));
      return el && getComputedStyle(document.body).paddingBottom === Math.ceil(el.getBoundingClientRect().height) + 'px'; }, null, 5000);
    const b2 = await bar(B2);
    ok(b2 && b2.h > 30 && await B2.evaluate(h => getComputedStyle(document.body).paddingBottom === h + 'px', b2.h), 'صفحة التعريف: الشريط ويُحجز ارتفاعه أسفل الصفحة، فيبقى التذييل ظاهراً');
    await B2.evaluate(() => window.scrollTo(0, 1e6)); await sleep(200);
    await B2.screenshot({ path: OUT + '/v820-site-bar.png' });
    await B2.context().close();
    // رسائل Google تعمل (لا مانع): لا شريط
    ADSREQ.length = 0;
    const B3 = await device(browser, 'B3', { fc: 'ok' });
    await B3.goto(BASE + '/'); await B3.waitForSelector('#alias', { timeout: 8000 }); await sleep(2500);
    ok(!(await bar(B3)) && ADSREQ.some(u => /\/b\/pub-/.test(u)) && await B3.evaluate(() => window.__fcLoaded === 1 && getComputedStyle(document.documentElement).getPropertyValue('--fcb').trim() === '0px'),
       'رسائل Google تعمل (لا مانع): العلامة تُحمَّل، ورسالة الحماية تتحقق ولا تُظهر شيئاً');
    await B3.context().close();

    /* =================== تطبيق الهاتف (Capacitor): لا AdSense ولا رابط Google Play =================== */
    ADSREQ.length = 0;
    const N = await device(browser, 'N', { native: true });
    await N.goto(BASE + '/'); await N.waitForSelector('#alias', { timeout: 8000 }); await sleep(500);
    const nv = await N.evaluate(() => ({ native: isNative(), web: adwWeb(), play: playUrl(), lweb: document.querySelector('#lWeb').classList.contains('hidden'),
      slot: adwSlot('display', 'x'), tok: adwRewardOk() }));
    ok(nv.native && !nv.web && nv.play === '' && nv.lweb && nv.slot === '' && !nv.tok && !ADSREQ.length,
       'تطبيق الهاتف: لا AdSense (ولا طلب إليه) ولو في وضع الاختبار، ولا تعريف الويب ولا رابط Google Play');
    await N.context().close();
  } finally {
    await browser.close(); srv.kill();
  }
  console.log(errs.length ? errs.join('\n') : 'لا أخطاء في الصفحات ولا في وحدة التحكم');
  process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
