// v8.22 — إعلان المكافأة من Google Ad Manager في نسخة الويب (مكتبة GPT الرسمية)، في متصفح حقيقي على dist/site:
//   • لا تُحمَّل GPT عند الفتح ولا في الردهة؛ وتُحمَّل مرة واحدة عند أول طلب مكافأة، من securepubads.g.doubleclick.net وحده (crossorigin)
//   • الأماكن نفسها التي في التطبيق: محطات «عروض التوكن» بالترتيب، ومضاعفة هدية الدخول، و«ساعة دون إعلانات» في «المزيد ← الإعلانات»
//   • منحت Google المكافأة (rewardedSlotGranted) ← المطالبة من الخادم (+100 للمحطة الأولى)؛ أُغلق قبل المنح ← لا مكافأة؛ لا إعلان
//     (isEmpty)، أو صفحة لا تدعمه (defineOutOfPageSlot = null)، أو لم يظهر (makeRewardedVisible = false) ← «لا إعلان متاح الآن»؛
//     الإغلاق قبل المنح بلحظة لا يضيّع المكافأة؛ وكل خانة تُهدم بعد انتهائها؛ والمستمعون وenableServices مرة واحدة
//   • وضع الاختبار يطلب وحدة Google التجريبية (‎/22639388115/rewarded_web_example)، وخارجه وحدة المؤلف
//   • مانع يحجب gpt.js ← «لا إعلان متاح الآن» فوراً (لا انتظار 20 ثانية)، ويُعاد التحميل في الطلب التالي
//   • تطبيق الهاتف (Capacitor): لا GPT أبداً
// GPT نفسه بديل (لا شبكة)، وSupabase على Postgres حقيقي بكل الهجرات كما في e2e_v818.
const { chromium } = require('playwright');
const { spawn, execFileSync } = require('child_process');
const crypto = require('crypto');
const path = require('path'), os = require('os'), fs = require('fs');
const ROOT = path.resolve(__dirname, '..', '..');
const OUT = process.env.QT_SHOTS || path.join(os.tmpdir(), 'qt-shots'); fs.mkdirSync(OUT, { recursive: true });
const SITE = path.join(ROOT, 'dist', 'site');
const PORT = +(process.env.QT_V822_PORT || 8774), BASE = `http://localhost:${PORT}`;
const PG_HOST = process.env.QT_PG_HOST || '/var/lib/postgresql', PG_PORT = process.env.QT_PG_PORT || '5439';
const CLOUD = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'cloud.json'), 'utf8'));
const UNIT = CLOUD.admanager.rewarded, TEST_UNIT = '/22639388115/rewarded_web_example';
const GPT_URL = 'https://securepubads.g.doubleclick.net/tag/js/gpt.js';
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
// AdSense (رسائل الموافقة والإعلانات الصورية): لا يعني هذا الفحص، فيكفي ألا يُطلب شيء من الشبكة
const ADS_STUB = `window.adsbygoogle = { push: () => 1, loaded: true };`;
// GPT بديل: window.__gpt يسجّل كل نداء، وmode يختار ما تفعله Google: grant (منح ثم إغلاق)، close (إغلاق دون منح)، closeFirst
// (الإغلاق قبل المنح بلحظة)، empty (لا إعلان: slotRenderEnded.isEmpty)، null (صفحة لا تدعمه)، novis (makeRewardedVisible = false)
const GPT_STUB = `(() => {
  const L = window.__gpt = window.__gpt || { mode: 'grant', loads: 0, defs: [], shown: 0, destroyed: 0, enabled: 0, ls: {}, displays: 0, adds: 0, err: '' };
  L.loads++;
  const fire = (n, e) => (L.ls[n] || []).forEach(f => { try { f(e); } catch (x) { L.err = String(x); } });
  const pub = { addEventListener(n, f) { (L.ls[n] = L.ls[n] || []).push(f); return pub; } };
  const gt = window.googletag = window.googletag || { cmd: [] };
  const q = Array.isArray(gt.cmd) ? gt.cmd.slice() : [];
  gt.enums = { OutOfPageFormat: { REWARDED: 4 } };
  gt.pubads = () => pub;
  gt.enableServices = () => { L.enabled++; };
  gt.defineOutOfPageSlot = (p, fmt) => { L.defs.push({ p, fmt }); if (L.mode === 'null') return null;
    const slot = { p, addService(s) { L.adds += s === pub ? 1 : 0; return slot; } }; return slot; };
  gt.display = slot => { L.displays++; const mode = L.mode;
    setTimeout(() => {
      if (mode === 'empty') return fire('slotRenderEnded', { slot, isEmpty: true });
      fire('slotRenderEnded', { slot, isEmpty: false });
      fire('rewardedSlotReady', { slot, makeRewardedVisible() { if (mode === 'novis') return false; L.shown++;
        setTimeout(() => {
          const g = () => fire('rewardedSlotGranted', { slot, payload: { type: 'reward', amount: 1 } }), c = () => fire('rewardedSlotClosed', { slot });
          if (mode === 'grant') { g(); setTimeout(c, 60); } else if (mode === 'closeFirst') { c(); setTimeout(g, 300); } else c();
        }, 150); return true; } });
    }, 50); };
  gt.destroySlots = a => { L.destroyed += (a || []).length; return true; };
  gt.cmd = { push: f => { try { f(); } catch (x) { L.err = String(x); } return 1; } };
  q.forEach(f => gt.cmd.push(f));
})();`;
const NATIVE = `window.Capacitor = { isNativePlatform: () => true, isPluginAvailable: () => false, getPlatform: () => 'android', Plugins: {} };`;

const GPTREQ = [];
async function setup(ctx, { blockGpt = false } = {}) {
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await ctx.route(/gstatic\.com\/firebasejs/, r => r.abort());
  await ctx.route(/cdn\.jsdelivr\.net\/npm\/@supabase|unpkg\.com\/@supabase/, r => r.fulfill({ contentType: 'application/javascript', body: MOCK_SB }));
  await ctx.route(/pubnub@8\.10\.0/, r => r.fulfill({ contentType: 'application/javascript', body: MOCK_PN }));
  await ctx.route(/cdn\.ably\.com|npm\/ably@2/, r => r.fulfill({ contentType: 'application/javascript', body: MOCK_AB }));
  await ctx.route(/ps\.pndsn\.com/, r => r.fulfill({ contentType: 'application/json', body: '{"occupancy":3}' }));
  await ctx.route(/\.supabase\.co\//, r => r.fulfill({ contentType: 'application/json', body: /rpc\/qt_board/.test(r.request().url()) ? '[]' : 'null' }));
  await ctx.route(/play\.google\.com/, r => r.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><title>Google Play</title><p>Play</p>' }));
  await ctx.route(/www\.gstatic\.com\//, r => r.abort());
  await ctx.route(/googlesyndication\.com|doubleclick\.net|googletagservices\.com|adtrafficquality\.google|fundingchoicesmessages/, r => {
    const u = r.request().url();
    if (/securepubads\.g\.doubleclick\.net\/tag\/js\/gpt\.js|googletagservices\.com\/tag\/js\/gpt\.js|pagead2\.googlesyndication\.com\/tag\/js\/gpt\.js/.test(u)) {
      GPTREQ.push(u); return blockGpt ? r.abort() : r.fulfill({ contentType: 'application/javascript', body: GPT_STUB });
    }
    if (/pagead\/js\/adsbygoogle\.js\?client=ca-pub-\d{16}$/.test(u)) return r.fulfill({ contentType: 'application/javascript', body: ADS_STUB });
    return r.abort();
  });
  await ctx.exposeBinding('__sbSignIn', () => { const id = crypto.randomUUID(); sql(`insert into auth.users(id) values ('${id}')`); return id; });
  await ctx.exposeBinding('__sbRpc', (src, uid, fn, args) => rpc(uid, fn, args));
}
async function device(browser, name, { test = true, native = false, blockGpt = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-MA', serviceWorkers: 'block' });
  await setup(ctx, { blockGpt });
  if (test) await ctx.addInitScript(() => { try { localStorage.setItem('qt:adw-test', '1'); } catch (e) {} });
  if (native) await ctx.addInitScript(NATIVE);
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(name + ' pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|net::|ERR_|gstatic|googlesyndication|doubleclick|Failed to load resource/.test(m.text())) errs.push(name + ' console: ' + m.text()); });
  page.on('dialog', d => d.accept());
  return page;
}
const acceptTerms = async (page, ms = 15000) => { const c = await page.waitForSelector('#tgate #tgC', { timeout: ms }).catch(() => null);
  if (!c) return false; await c.check(); await page.click('#tgY'); await page.waitForSelector('#tgate', { state: 'detached', timeout: 4000 }).catch(() => null); return true; };
const until = (page, fn, arg, ms = 8000) => page.waitForFunction(fn, arg, { timeout: ms }).catch(() => null);
const closeSheets = page => page.evaluate(() => document.querySelectorAll('.sheet').forEach(s => s.remove()));
const clearToasts = page => page.evaluate(() => document.querySelectorAll('.toast').forEach(x => x.remove()));
const toastWait = async (page, re, ms = 8000) => { const t0 = Date.now(); for (;;) { const s = await page.evaluate(() => [...document.querySelectorAll('.toast')].map(x => x.textContent).join(' | '));
  if (re.test(s) || Date.now() - t0 > ms) return s; await sleep(80); } };
const gpt = page => page.evaluate(() => { const L = window.__gpt; if (!L) return null;
  return { loads: L.loads, defs: L.defs.map(d => d.p), shown: L.shown, destroyed: L.destroyed, enabled: L.enabled, displays: L.displays, adds: L.adds, err: L.err,
    ls: Object.fromEntries(Object.entries(L.ls).map(([k, v]) => [k, v.length])) }; });
async function enter(page, alias) {
  await page.goto(BASE + '/'); await page.fill('#alias', alias); await page.click('#enter');
  await acceptTerms(page);
  const ob = await page.waitForSelector('#onbs', { timeout: 3000 }).catch(() => null); if (ob) await ob.click();
  const rc = await page.waitForSelector('#rcx', { timeout: 15000 }).catch(() => null); if (rc) await rc.click();
  const gp = await page.waitForSelector('.sheet.tkpop [data-ok]', { timeout: 12000 }).catch(() => null); if (gp) await gp.click();
  await page.waitForSelector('#lobby:not(.hidden)', { timeout: 10000 });
  await closeSheets(page);
}
const station = async (page, n) => {
  await page.evaluate(() => { if (!document.querySelector('.sheet.tokp')) openPath({ from: 'test' }); });
  await page.waitForSelector(`.sheet.tokp .tkst[data-st="${n}"]`, { timeout: 15000 });
  await clearToasts(page);
  await page.evaluate(k => document.querySelector(`.tokp .tkst[data-st="${k}"]`).click(), n);
};

(async () => {
  // ===== الملفات المبنية: الوحدة في نسخة الويب وحدها، والمكتبة لا تُذكر إلا في الشيفرة =====
  const idx = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8');
  ok(/^\/\d{6,12}\/[A-Za-z0-9._-]+$/.test(UNIT) && idx.includes(`"admanager":{"rewarded":"${UNIT}"`), `نسخة الويب تحمل وحدة Ad Manager (${UNIT})`);
  ok(idx.includes(`const GAM_LIB = '${GPT_URL}';`) && !/gpubfiles|googletagservices\.com\/tag/.test(idx) && !/<script[^>]+gpt\.js/.test(idx),
     'المكتبة من العنوان الرسمي وحده (securepubads.g.doubleclick.net)، ولا وسم <script> لها في الصفحة: تُحمَّل عند الطلب');
  ok(!/admanager|gpt\.js/.test(['about.html', 'privacy.html', 'terms.html', 'admin.html'].map(f => fs.readFileSync(path.join(SITE, f), 'utf8').replace(/Google Ad Manager/g, '')).join('')),
     'ولا شيء منها في صفحة التعريف ولا الصفحات القانونية ولا لوحة المؤلف');

  const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: SITE, stdio: 'ignore' });
  const browser = await chromium.launch();
  try {
    for (let i = 0; i < 50; i++) { try { if ((await fetch(BASE + '/ads.txt')).ok) break; } catch (e) {} await sleep(100); }

    /* =================== الفتح والردهة: لا GPT =================== */
    const W = await device(browser, 'W');
    await W.goto(BASE + '/'); await W.waitForSelector('#alias', { timeout: 8000 }); await sleep(800);
    ok(!GPTREQ.length && await W.evaluate(() => typeof googletag === 'undefined'), 'شاشة الدخول: لا تُطلب GPT');
    await enter(W, 'نزار');
    const uid = await W.evaluate(() => CS.uid);
    await W.evaluate(() => { const l = document.querySelector('#lobby'); l.scrollTop = l.scrollHeight; }); await sleep(800);
    const cf = await W.evaluate(() => ({ unit: gamUnit(), path: gamPath(), ok: adwRewardOk(), tok: tokAds() }));
    ok(cf.unit === UNIT && cf.path === TEST_UNIT && cf.ok && cf.tok && !GPTREQ.length,
       'الردهة: وحدة Ad Manager معروفة والمكافأة متاحة في الويب، ووضع الاختبار يطلب وحدة Google التجريبية، ولا تُطلب GPT قبل أول مكافأة');
    await W.click('#openMore');
    ok((await W.$$eval('.sheet .li', x => x.map(b => b.dataset.k))).includes('ads'), '«المزيد ← الإعلانات» في الويب (ساعة دون إعلانات بإعلان مكافأة)');
    await closeSheets(W);

    /* =================== المحطة الأولى: منحت Google المكافأة ← المطالبة من الخادم =================== */
    await W.evaluate(() => openPath({ from: 'test' }));
    await W.waitForSelector('.sheet.tokp .tkmap .tkst.next', { timeout: 20000 });
    ok(await W.evaluate(() => !document.querySelector('.tokp a.plybtn')), 'المحفظة في الويب: مسار «عروض التوكن» بمحطاته، دون زر تطبيق أندرويد');
    const b0 = bal(uid);
    await station(W, 1);
    const t1 = await toastWait(W, /\+?100|١٠٠/, 12000);
    await until(W, () => tokN() === 1, null, 8000);
    let g = await gpt(W);
    const tag = await W.evaluate(u => { const s = [...document.scripts].filter(x => x.src === u); return { n: s.length, co: s[0] && s[0].crossOrigin }; }, GPT_URL);
    ok(GPTREQ.length === 1 && GPTREQ[0] === GPT_URL && tag.n === 1 && tag.co === 'anonymous', 'GPT تُحمَّل عند أول طلب، مرة واحدة، من العنوان الرسمي (crossorigin = anonymous)');
    ok(g && g.defs.length === 1 && g.defs[0] === TEST_UNIT && g.adds === 1 && g.displays === 1 && g.shown === 1 && g.destroyed === 1 && g.enabled === 1 && !g.err,
       'خانة مكافأة واحدة (defineOutOfPageSlot بصيغة REWARDED) على خدمة pubads، طُلبت فظهرت (makeRewardedVisible) ثم هُدمت');
    ok(bal(uid) === b0 + 100 && /ad1:100:client/.test(ledger(uid)), 'المحطة الأولى: rewardedSlotGranted ← المطالبة من الخادم: +100 (' + t1.slice(0, 60) + ')');
    ok(await W.evaluate(() => ![...document.querySelectorAll('.toast')].some(x => /جارٍ تحميل الإعلان|تحميل الإعلان/.test(x.textContent))), 'ولا يبقى «جارٍ تحميل الإعلان» بعد ظهوره');
    await W.screenshot({ path: OUT + '/v822-path-granted.png' });

    /* =================== المحطة الثانية: الحالات التي لا مكافأة فيها =================== */
    await sleep(21000);                                        // الفاصل بين محطتين (20 ثانية)
    const cases = [['close', /لم يكتمل الإعلان/, 'أُغلق قبل أن تمنح Google المكافأة: «لم يكتمل الإعلان»'],
                   ['empty', /لا إعلان متاح الآن/, 'لا إعلان (slotRenderEnded.isEmpty): «لا إعلان متاح الآن»'],
                   ['null', /لا إعلان متاح الآن/, 'صفحة أو جهاز لا يدعم إعلان المكافأة (defineOutOfPageSlot = null): «لا إعلان متاح الآن»'],
                   ['novis', /لا إعلان متاح الآن/, 'لم يظهر الإعلان (makeRewardedVisible = false): «لا إعلان متاح الآن»']];
    for (const [mode, re, msg] of cases) {
      await W.evaluate(m => { window.__gpt.mode = m; }, mode);
      await station(W, 2);
      const tt = await toastWait(W, re, 9000);
      ok(re.test(tt) && bal(uid) === b0 + 100 && await W.evaluate(() => tokN() === 1), msg + '، ولا مكافأة');
    }
    g = await gpt(W);
    ok(g.loads === 1 && GPTREQ.length === 1 && g.enabled === 1 && ['rewardedSlotReady', 'rewardedSlotGranted', 'rewardedSlotClosed', 'slotRenderEnded'].every(k => g.ls[k] === 1),
       'المكتبة نفسها لكل الطلبات، وenableServices والمستمعون الأربعة مرة واحدة');
    ok(g.defs.length === 5 && g.destroyed === 4, 'كل خانة طُلبت هُدمت بعد انتهائها (إلا ما لم يُنشأ: null)');

    // الإغلاق قبل المنح بلحظة (Google: rewardedSlotClosed قد يسبق rewardedSlotGranted) لا يضيّع المكافأة
    await W.evaluate(() => { window.__gpt.mode = 'closeFirst'; });
    await station(W, 2);
    const t2 = await toastWait(W, /\+?250|٢٥٠/, 12000);
    await until(W, () => tokN() === 2, null, 8000);
    ok(bal(uid) === b0 + 350 && /ad2:250:client/.test(ledger(uid)), 'الإغلاق قبل المنح بلحظة: المكافأة تُمنح (+250 للمحطة الثانية) (' + t2.slice(0, 60) + ')');
    await closeSheets(W);

    /* =================== مضاعفة هدية الدخول، و«ساعة دون إعلانات» =================== */
    await W.evaluate(() => { window.__gpt.mode = 'grant'; });
    const dbl = await W.evaluate(() => !!(TOK.w && TOK.w.dbl));
    if (dbl) {
      const b1 = bal(uid);
      const r = await W.evaluate(() => tokEarn('double'));
      ok(r && r.got === 1000 && bal(uid) === b1 + 1000, 'مضاعفة هدية الدخول بإعلان Ad Manager: +1000');
    } else ok(false, 'مضاعفة هدية الدخول غير متاحة لهذا الحساب (TOK.w.dbl)');
    await clearToasts(W);
    await W.click('#openMore'); await W.click('.sheet .li[data-k="ads"]');
    await W.waitForSelector('.sheet #adfree:not([disabled])', { timeout: 5000 });
    await W.click('.sheet #adfree');
    await toastWait(W, /ساعة كاملة دون إعلانات/, 9000);
    ok(await W.evaluate(() => adsFree() && !adwOn()), '«ساعة دون إعلانات» بإعلان Ad Manager شوهد: لا إعلانات ساعة');
    g = await gpt(W);
    // ظهرت: المحطة الأولى، والإغلاق قبل المنح، والإغلاق قبله بلحظة، والمضاعفة، والساعة (لا empty ولا null ولا novis)
    ok(g.loads === 1 && g.shown === 5 && g.defs.length === 8 && g.destroyed === 7, `المكتبة نفسها، وخمسة إعلانات ظهرت من ثماني خانات، وكل خانة أُنشئت هُدمت (${g.shown}/${g.defs.length}/${g.destroyed})`);
    // خارج وضع الاختبار: وحدة المؤلف نفسها
    ok(await W.evaluate(u => { localStorage.setItem('qt:adw-test', '0'); const p = gamPath(); localStorage.setItem('qt:adw-test', '1'); return p === u; }, UNIT),
       'خارج وضع الاختبار يطلب وحدة المؤلف (' + UNIT + ')');
    await W.context().close();

    /* =================== مانع يحجب gpt.js =================== */
    GPTREQ.length = 0;
    const B = await device(browser, 'B', { blockGpt: true });
    await enter(B, 'ليلى');
    const bu = await B.evaluate(() => CS.uid), bb0 = bal(bu);
    const t0 = Date.now();
    await station(B, 1);
    const tb = await toastWait(B, /لا إعلان متاح الآن/, 9000);
    ok(/لا إعلان متاح الآن/.test(tb) && Date.now() - t0 < 8000 && bal(bu) === bb0, 'مانع يحجب gpt.js: «لا إعلان متاح الآن» فوراً (' + (Date.now() - t0) + 'ms)، ولا مكافأة');
    await station(B, 1);
    await toastWait(B, /لا إعلان متاح الآن/, 9000);
    ok(GPTREQ.length === 2 && await B.evaluate(u => [...document.scripts].filter(x => x.src === u).length === 0, GPT_URL), 'ويُعاد تحميلها في الطلب التالي (ولا يبقى وسمها الفاشل)');
    await B.context().close();

    /* =================== تطبيق الهاتف: لا GPT =================== */
    GPTREQ.length = 0;
    const N = await device(browser, 'N', { native: true });
    await N.goto(BASE + '/'); await N.waitForSelector('#alias', { timeout: 8000 }); await sleep(500);
    const nv = await N.evaluate(() => ({ native: isNative(), ok: adwRewardOk(), g: typeof googletag }));
    ok(nv.native && !nv.ok && nv.g === 'undefined' && !GPTREQ.length, 'تطبيق الهاتف: لا إعلان مكافأة من Ad Manager ولا طلب لـ GPT (فيه AdMob أو Unity Ads)');
    await N.context().close();
  } finally {
    await browser.close(); srv.kill();
  }
  if (errs.length) { console.log(errs.join('\n')); console.log('FAIL'); process.exit(1); }
  console.log('لا أخطاء');
})().catch(e => { console.error(e); console.log('FAIL'); process.exit(1); });
