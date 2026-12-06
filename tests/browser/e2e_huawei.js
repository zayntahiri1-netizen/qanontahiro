// نسخة AppGallery (هواوي) في متصفح حقيقي: www-huawei/ من QT_STORE=huawei node tools/cap-web.mjs، بـ capacitor.js ومحاكٍ
// لإضافة UnityAds الأصلية (native/android/UnityAdsPlugin.java) — ولا AdMob ولا Firebase في البيئة الأصلية أصلاً:
//   • الجسر: store=huawei، وAdMob وFirebaseAnalytics معدومان، ومحرّك Unity Ads (native/unity-ads.js) مكانهما
//   • التهيئة بمعرّف اللعبة من config/cloud.json ← unity، ووضع الاختبار في النسخة غير الموقَّعة وحدها
//   • السياسة نفسها التي في نسخة Google Play: الشريط في الردهة وحدها ومكانه يُحجز بعد تحميله فعلاً، ويختفي فوق النوافذ
//     والجلسات؛ والبيني بعد جلسة مكتملة؛ وساعة دون إعلانات بالمكافأة عند COMPLETED وحدها؛ ولا شاشة فتح (لا يقدّمها Unity)
//   • لا إحصاءات (لا Firebase في هذه النسخة): لا شريط موافقة ولا طلب إلى gstatic
//   • تعذّر الشريط أو التهيئة لا يحجز مكاناً ولا يُسقط شيئاً، ويُعاد عند العودة إلى التطبيق
// التشغيل: كما في e2e_ads.js، مع www-huawei/ على المنفذ 8772 (tests/run-cloud-tests.sh يبنيه ويخدمه).
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const path = require('path'), os = require('os'), fs = require('fs');
const ROOT = path.resolve(__dirname, '..', '..');
const OUT = process.env.QT_SHOTS || path.join(os.tmpdir(), 'qt-shots'); fs.mkdirSync(OUT, { recursive: true });
const PG_HOST = process.env.QT_PG_HOST || '/var/lib/postgresql', PG_PORT = process.env.QT_PG_PORT || '5439';
const URL0 = process.env.QT_HUAWEI_URL || 'http://localhost:8772/index.html';
const CLOUD = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'cloud.json'), 'utf8'));
const UC = CLOUD.unity, UH = UC.huawei;
const errs = [];
const ok = (c, m) => { if (!c) { errs.push('FAIL: ' + m); console.log('✗', m); } else console.log('✓', m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- القاعدة ---------- */
const PSQL = ['-h', PG_HOST, '-p', PG_PORT, '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q'];
const psql = (args, input) => execFileSync('psql', PSQL.concat(args), { encoding: 'utf8', input });
psql(['-f', path.join(ROOT, 'tests', 'sql', 'shim.sql')]);
for (const f of fs.readdirSync(path.join(ROOT, 'supabase', 'migrations')).filter(f => f.endsWith('.sql')).sort())
  psql(['-d', 'qt', '-f', path.join(ROOT, 'supabase', 'migrations', f)]);
const sql = q => psql(['-d', 'qt', '-At'], q).trim();
const dq = s => { const tag = '$q' + crypto.randomBytes(4).toString('hex') + '$'; return tag + s + tag; };
const lit = v => v == null ? 'null' : typeof v === 'number' || typeof v === 'boolean' ? String(v)
  : typeof v === 'object' ? dq(JSON.stringify(v)) + '::jsonb' : dq(String(v));
const TABLE = new Set(['qt_board', 'qt_duel_board', 'qt_board_branch']), VOID = new Set(['qt_daily_answer', 'qt_duel_result', 'qt_report']);
function rpc(uid, fn, args) {
  const named = Object.entries(args || {}).map(([k, v]) => `${k} => ${lit(v)}`).join(', ');
  const who = uid ? `set role authenticated; select set_config('request.jwt.claims', '{"sub":"${uid}","role":"authenticated"}', false);`
                  : `set role anon; select set_config('request.jwt.claims', '{"role":"anon"}', false);`;
  const body = TABLE.has(fn) ? `select coalesce(jsonb_agg(t), '[]'::jsonb) from public.${fn}(${named}) t;`
             : VOID.has(fn) ? `select public.${fn}(${named}); select 'null';` : `select to_jsonb(public.${fn}(${named}));`;
  try { const out = sql(who + body).split('\n').pop(); return { data: out === '' ? null : JSON.parse(out), error: null }; }
  catch (e) { return { data: null, error: { message: String(e.stderr || e.message).split('\n').find(l => /ERROR/.test(l)) || 'sql error' } }; }
}
const aiReply = (uid, body) => body.kind === 'quota' ? { ok: true, kind: 'quota', unlimited: true, ready: true, google: false }
  : { ok: true, kind: body.kind, data: { title: 'شرح', options: [] } };

/* ---------- حزم بديلة ---------- */
const MOCK_SB = `window.supabase={createClient(url,key,o){
  const st=o.auth.storage, K=o.auth.storageKey;
  const sess=async()=>{ const raw=await st.getItem(K); return raw?JSON.parse(raw):null; };
  const uid=async()=>{ const s=await sess(); return s&&s.user&&s.user.id||null; };
  const save=async user=>{ const s={ access_token:'t-'+user.id, user }; await st.setItem(K, JSON.stringify(s)); return s; };
  return { auth:{ async getSession(){ return { data:{ session:await sess() }, error:null }; },
      async signInAnonymously(){ const id=await window.__sbSignIn(); const s=await save({ id, is_anonymous:true }); return { data:{ session:s, user:s.user }, error:null }; },
      async signOut(){ await st.removeItem(K); return { error:null }; } },
    rpc(fn,args){ return (async()=>{ (window.__rpcs=window.__rpcs||[]).push(fn); return window.__sbRpc(await uid(), fn, args||{}); })(); },
    functions:{ invoke:async(name,o)=>{ if(name==='qt-ai'){ return { data: await window.__ai(await uid(), (o&&o.body)||{}), error:null }; } return { data:{ ok:true }, error:null }; } } };
}};`;
const MOCK_PN = `(function(){ class PubNub{ constructor(c){ this.ls=[]; } addListener(l){ this.ls.push(l); }
  subscribe(){ setTimeout(()=>this.ls.forEach(l=>l.status&&l.status({category:'PNConnectedCategory'})),5); } unsubscribe(){} unsubscribeAll(){}
  publish(){ return Promise.resolve({}); } async hereNow(){ return { totalOccupancy:1 }; } destroy(){} } window.PubNub=PubNub; })();`;
const MOCK_AB = `window.Ably={ Realtime:class{ constructor(){ this.connection={ on(cb){ setTimeout(()=>cb({current:'connected'}),5); }, close(){}, connect(){} };
  this.channels={ get:()=>({ subscribe:async()=>{} }) }; } close(){} } };`;

/* ---------- البيئة الأصلية لنسخة AppGallery: App وBrowser وSystemBars وUnityAds فقط ---------- */
// opts.initFail: عدد مرات فشل التهيئة الأولى؛ opts.noUnity: الإضافة غائبة (بناء معطوب)
const NATIVE_ENV = (opts) => `(() => {
  const O = ${JSON.stringify(opts || {})};
  window.__calls = []; window.__listeners = {}; window.__bannerLog = [];
  const UA = window.__ua = { init: 0, initFail: O.initFail || 0, loaded: {}, banner: 'none', full: null, bannerFill: true, fill: true };
  window.androidBridge = { postMessage() {} };
  const H = (name, ms) => ({ name, methods: ms.map(([n, r]) => ({ name: n, rtype: r || 'promise' })) });
  const emit = (ev, data) => (window.__listeners['UnityAds:' + ev] || []).forEach(cb => cb(data || {}));
  window.__uaEmit = emit;
  const fake = on => { let d = document.getElementById('fakeBanner');
    if (!d && document.body) { d = document.createElement('div'); d.id = 'fakeBanner';
      d.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);width:320px;bottom:0;height:50px;z-index:99999;background:repeating-linear-gradient(45deg,#2b3a44,#2b3a44 8px,#34474f 8px,#34474f 16px);color:#cfd8dc;font:12px system-ui;display:flex;align-items:center;justify-content:center';
      d.textContent = 'Unity Ads — شريط تجريبي 320×50'; document.body.appendChild(d); }
    if (d) d.style.display = on ? 'flex' : 'none'; };
  const log = st => { UA.banner = st; fake(st === 'shown');
    const q = document.getElementById('quiz'), sh = document.getElementById('sheets');
    window.__bannerLog.push({ st, quiz: !!(q && !q.classList.contains('hidden')), sheets: sh ? sh.children.length : 0 }); };
  const UNITY = {
    initialize() { UA.init++; if (UA.initFail > 0) { UA.initFail--; return Promise.reject(new Error('Unity Ads: INTERNAL_ERROR')); } return Promise.resolve({}); },
    loadAd(o) { if (!UA.fill) return new Promise((r, j) => setTimeout(() => j(Object.assign(new Error('Unity Ads: no fill'), { code: 'NO_FILL' })), 10));
      return new Promise(r => setTimeout(() => { UA.loaded[o.placementId] = true; r({ placementId: o.placementId }); }, 10)); },
    showAd(o) { if (!UA.loaded[o.placementId]) return Promise.reject(Object.assign(new Error('Unity Ads: NOT_READY'), { code: 'NOT_READY' }));
      UA.loaded[o.placementId] = false; UA.full = o.placementId; setTimeout(() => emit('showStart', { placementId: o.placementId }), 5);
      return new Promise(res => { window.__uaFinish = state => { UA.full = null; res({ placementId: o.placementId, state }); }; }); },
    showBanner(o) { UA.bannerId = o.placementId; log('shown');
      setTimeout(() => UA.bannerFill ? emit('bannerLoaded', { placementId: o.placementId, width: 320, height: 50 })
                                     : emit('bannerFailed', { placementId: o.placementId, message: 'no fill' }), 30);
      return Promise.resolve({}); },
    hideBanner() { log('hidden'); return Promise.resolve({}); },
    resumeBanner() { log('shown'); return Promise.resolve({}); },
    removeBanner() { log('none'); return Promise.resolve({}); },
  };
  window.Capacitor = {
    PluginHeaders: [
      H('App', [['getLaunchUrl'], ['addListener', 'callback'], ['removeListener'], ['exitApp']]),
      H('Browser', [['open'], ['close'], ['addListener', 'callback'], ['removeListener']]),
      H('SystemBars', [['setStyle'], ['addListener', 'callback'], ['removeListener']]),
    ].concat(O.noUnity ? [] : [H('UnityAds', Object.keys(UNITY).map(n => [n]).concat([['addListener', 'callback'], ['removeListener']]))]),
    nativePromise(p, m, o) {
      window.__calls.push([p, m, JSON.parse(JSON.stringify(o || {})), Date.now()]);
      if (p === 'UnityAds' && UNITY[m]) return UNITY[m](o || {});
      return Promise.resolve({});
    },
    nativeCallback(p, m, o, cb) {
      window.__calls.push([p, m, JSON.parse(JSON.stringify(o || {})), Date.now()]);
      if (m === 'addListener') (window.__listeners[p + ':' + o.eventName] = window.__listeners[p + ':' + o.eventName] || []).push(cb);
      return 'cb' + window.__calls.length;
    },
  };
})();`;

const gst = { n: 0 };
async function setup(ctx, live) {
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await ctx.route(/cdn\.jsdelivr\.net\/npm\/@supabase|unpkg\.com\/@supabase/, r => r.fulfill({ contentType: 'application/javascript', body: MOCK_SB }));
  await ctx.route(/pubnub@8\.10\.0/, r => r.fulfill({ contentType: 'application/javascript', body: MOCK_PN }));
  await ctx.route(/cdn\.ably\.com|npm\/ably@2/, r => r.fulfill({ contentType: 'application/javascript', body: MOCK_AB }));
  await ctx.route(/gstatic\.com\/firebasejs/, r => { gst.n++; r.abort(); });
  if (live) await ctx.route(/\/native\.js$/, async r => { const res = await r.fetch(); const b = (await res.text()).replace('window.QT_ADS_MODE="test";', 'window.QT_ADS_MODE="live";'); r.fulfill({ response: res, body: b }); });
  await ctx.exposeBinding('__sbSignIn', () => { const id = crypto.randomUUID(); sql(`insert into auth.users(id) values ('${id}')`); return id; });
  await ctx.exposeBinding('__sbRpc', (src, uid, fn, args) => rpc(uid, fn, args));
  await ctx.exposeBinding('__ai', (src, uid, body) => aiReply(uid, body));
}
async function device(browser, name, { live = false, opts = {} } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: +(process.env.QT_SHOT_SCALE || 1), locale: 'ar-MA', serviceWorkers: 'block' });
  await setup(ctx, live);
  await ctx.addInitScript(NATIVE_ENV(opts));
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(name + ' pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|net::|ERR_|gstatic/.test(m.text())) errs.push(name + ' console: ' + m.text()); });
  page.on('dialog', d => d.accept());
  await page.goto(URL0); await page.waitForSelector('#alias');
  return page;
}
const calls = (page, plugin, m) => page.evaluate(([p, m]) => window.__calls.filter(c => c[0] === p && (!m || c[1] === m)), [plugin, m]);
const ua = (page, m) => calls(page, 'UnityAds', m);
const adh = page => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--adh').trim());
const fire = (page, key, data) => page.evaluate(([k, d]) => (window.__listeners[k] || []).forEach(cb => cb(d)), [key, data]);
const until = (page, fn, arg, ms = 6000) => page.waitForFunction(fn, arg, { timeout: ms }).catch(() => null);
const acceptTerms = async (page, ms = 15000) => { const c = await page.waitForSelector('#tgate #tgC', { timeout: ms }).catch(() => null);
  if (!c) return false; await c.check(); await page.click('#tgY'); await page.waitForSelector('#tgate', { state: 'detached', timeout: 4000 }).catch(() => null); return true; };
async function enter(page, alias) {
  await page.fill('#alias', alias); await page.click('#enter'); await acceptTerms(page);
  const b = await page.waitForSelector('#onbs', { timeout: 3000 }).catch(() => null); if (b) await b.click();
  await page.waitForFunction(() => window.CS && CS.auth && CS.uid, null, { timeout: 12000 }).catch(() => null);
  await page.waitForSelector('.sheet .code', { timeout: 12000 }); await page.click('#rcx');
  await sleep(400);
}
const six = '{ answers: [{},{},{},{},{},{}] }';

(async () => {
  const browser = await chromium.launch();

  // ===== 1) النسخة غير الموقَّعة: الجسر والتهيئة =====
  const H = await device(browser, 'H');
  await until(H, () => window.ADS && ADS.ready);
  const br = await H.evaluate(() => ({ store: QT_CAP.store, admob: QT_CAP.AdMob, fa: QT_CAP.FirebaseAnalytics, net: QT_CAP.UnityAds && QT_CAP.UnityAds.network,
    native: /window\.QT_UNITY/.test([...document.scripts].map(s => s.src).join(' ')) || typeof window.QT_UNITY === 'function' }));
  ok(br.store === 'huawei' && br.admob === null && br.fa === null && br.net === 'unity' && br.native,
    'الجسر: نسخة AppGallery، لا AdMob ولا Firebase، ومحرّك Unity Ads مكانهما');
  const all = await H.evaluate(() => window.__calls.map(c => c[0]));
  ok(!all.some(p => /AdMob|Firebase/.test(p)), 'لا نداء واحد لإضافة AdMob أو Firebase');
  const init = (await ua(H, 'initialize'))[0];
  ok(init && init[2].gameId === UC.game && init[2].testMode === true, `التهيئة بمعرّف اللعبة ${UC.game} في وضع الاختبار`);
  const first = (await ua(H)).filter(c => c[1] !== 'addListener')[0];
  ok(first && first[1] === 'initialize', 'لا تحميل إعلان قبل التهيئة');
  ok(await H.evaluate(() => ADS.net === 'unity' && !ADS.units.appOpen && ADS.privacy === false), 'المحرّك Unity Ads، ولا وحدة لشاشة الفتح، ولا خيارات خصوصية AdMob');
  await until(H, () => window.__calls.some(c => c[0] === 'UnityAds' && c[1] === 'loadAd'));
  ok((await ua(H, 'loadAd'))[0][2].placementId === UH.interstitial, `البيني يُحمَّل بموضعه ${UH.interstitial}`);
  ok(!(await ua(H, 'showBanner')).length, 'لا شريط على شاشة الدخول');

  // ===== 2) الردهة: الشريط، ولا إحصاءات =====
  await enter(H, 'هواوي');
  await until(H, () => window.__ua.banner === 'shown');
  const sb = (await ua(H, 'showBanner'))[0];
  ok(sb && sb[2].placementId === UH.banner, `الشريط في الردهة بموضعه ${UH.banner}`);
  await until(H, () => getComputedStyle(document.documentElement).getPropertyValue('--adh').trim() === '50px');
  ok(await adh(H) === '50px', 'مكان الشريط (50) يُحجز بعد تحميله فعلاً');
  ok(await H.evaluate(() => document.getElementById('consent').classList.contains('hidden') && S.cfg.ana == null) && gst.n === 0,
    'لا إحصاءات في نسخة AppGallery: لا شريط موافقة ولا طلب إلى Firebase');
  await H.screenshot({ path: OUT + '/huawei-lobby.png' });
  await H.click('#openMore'); await until(H, () => window.__ua.banner === 'hidden');
  ok(await adh(H) === '50px' && await H.isVisible('.sheet [data-k="ads"]'), 'نافذة فوق الردهة: الشريط يختفي والمكان يبقى، و«الإعلانات» في «المزيد»');
  await H.evaluate(() => document.querySelectorAll('.sheet').forEach(s => s.remove()));
  await until(H, () => window.__ua.banner === 'shown');
  ok((await ua(H, 'resumeBanner')).length >= 1 && (await ua(H, 'showBanner')).length === 1, 'إغلاق النافذة: يعود الشريط نفسه دون طلب جديد');
  await H.evaluate(() => openQuiz('mixed')); await until(H, () => window.__ua.banner === 'hidden');
  ok(await H.evaluate(() => window.__ua.banner === 'hidden'), 'جلسة أسئلة: لا شريط فوق السؤال');
  await H.evaluate(() => { S.sess.i = S.sess.queue.length; serve(); });     // نهاية الجلسة (بلا أجوبة: لا بيني)
  await until(H, () => window.__ua.banner === 'shown');
  ok(!(await ua(H, 'showAd')).length && await H.evaluate(() => window.__ua.banner) === 'shown', 'نهاية جلسة بلا أجوبة: لا بيني، ويعود الشريط');

  // ===== 3) البيني: السياسة نفسها =====
  ok(await H.evaluate(`adsBreak(${six})`) === false, 'اليوم الأول: لا إعلان بيني');
  await H.evaluate(() => { ADS.st.first = '2020-01-01'; ADS.bootAt = Date.now() - 10 * 60e3; });
  ok(await H.evaluate(`adsBreak(${six})`) === true, 'جلسة مكتملة بعد اليوم الأول: إعلان بيني');
  await until(H, () => window.__ua.full);
  ok(await H.evaluate(() => window.__ua.full) === UH.interstitial && await H.evaluate(() => window.__ua.banner) === 'hidden',
    `البيني يُعرض بموضعه ${UH.interstitial} والشريط مخفي تحته`);
  await until(H, () => ADS.full === true);
  await H.evaluate(() => window.__uaFinish('SKIPPED'));
  await until(H, () => window.__ua.banner === 'shown' && ADS.full === false);
  ok(await H.evaluate(() => ADS.full === false && ADS.inter.loaded === false && window.__ua.banner === 'shown'), 'بعد إغلاقه: يعود الشريط ويُنتظر تحميل بيني جديد');
  ok(await H.evaluate(`adsBreak(${six})`) === false, 'فاصل أربع دقائق بين إعلانين');

  // ===== 4) ساعة دون إعلانات: المكافأة عند COMPLETED وحدها =====
  await H.evaluate(() => { document.querySelectorAll('.sheet,.toast').forEach(s => s.remove()); openAds(); });
  await H.waitForSelector('.sheet #adfree');
  ok(/Unity Ads/.test(await H.textContent('.sheet')), 'مركز الإعلانات: وسم «تجريبية من Unity Ads» في النسخة غير الموقَّعة');
  await H.screenshot({ path: OUT + '/huawei-ads-center.png' });
  await H.click('.sheet #adfree');
  await until(H, () => window.__ua.full);
  ok(await H.evaluate(() => window.__ua.full) === UH.rewarded, `المكافأة تُعرض بموضعها ${UH.rewarded}`);
  await H.evaluate(() => window.__uaFinish('SKIPPED'));
  await until(H, () => !ADS.reward.busy);
  ok(await H.evaluate(() => !adsFree()) && /لم يكتمل/.test(await H.evaluate(() => document.body.innerText)), 'تُخطّي الإعلان: لا مكافأة');
  await H.evaluate(() => { ADS.lastFull = ADS.lastReward = 0; document.querySelectorAll('.sheet,.toast').forEach(s => s.remove()); openAds(); });
  await H.waitForSelector('.sheet #adfree'); await H.click('.sheet #adfree');
  await until(H, () => window.__ua.full);
  await H.evaluate(() => window.__uaFinish('COMPLETED'));
  await until(H, () => window.__ua.banner === 'none');
  ok(await H.evaluate(() => adsFree() && window.__ua.banner === 'none') && await adh(H) === '0px', 'شوهد حتى آخره: ساعة دون إعلانات، ويُزال الشريط ويُحرَّر مكانه');

  // ===== 5) لا شاشة فتح، ولا خطأ عند العودة بعد غياب طويل =====
  await H.evaluate(() => { ADS.st.free = 0; ADS.st.open = 0; ADS.lastFull = 0; adsSync(); });
  await until(H, () => window.__ua.banner === 'shown');
  await fire(H, 'App:appStateChange', { isActive: false });
  await H.evaluate(() => { ADS.awayAt = Date.now() - 2 * 3600e3; });
  await fire(H, 'App:appStateChange', { isActive: true }); await sleep(500);
  ok(await H.evaluate(() => !window.__ua.full && ADS.full === false && window.__ua.banner === 'shown'), 'عودة بعد ساعتين: لا شاشة فتح (Unity لا يقدّمها) والشريط باقٍ');

  // ===== 6) تعذّر الشريط: لا مكان محجوز، وإعادة لاحقة =====
  await H.evaluate(() => { window.__ua.bannerFill = false; ADS.banner.created = false; ADS.banner.shown = false; adsSync(); });
  await until(H, () => ADS.banner.created === false && getComputedStyle(document.documentElement).getPropertyValue('--adh').trim() === '0px', null, 4000);
  ok(await adh(H) === '0px' && await H.evaluate(() => !!ADS.banner.retry), 'لا إعلان للشريط: لا يُحجز مكان، وتُجدول محاولة لاحقة');
  const bad = await H.evaluate(() => window.__bannerLog.filter(x => x.st === 'shown' && (x.quiz || x.sheets)));
  ok(bad.length === 0, 'الشريط لم يظهر قط فوق سؤال أو نافذة');

  // ===== 7) النسخة الموقَّعة: إعلانات حقيقية (testMode=false) بالمواضع نفسها =====
  const V = await device(browser, 'V', { live: true });
  await until(V, () => window.ADS && ADS.ready);
  ok((await ua(V, 'initialize'))[0][2].testMode === false, 'النسخة الموقَّعة: Unity Ads دون وضع الاختبار');
  await V.evaluate(() => openAds()); await V.waitForSelector('.sheet #adfree');
  ok(!/Unity Ads|Google/.test(await V.textContent('.sheet')), 'ولا وسم «تجريبية» في مركز الإعلانات');

  // ===== 8) تعذّر التهيئة أول مرة: يُعاد عند العودة إلى التطبيق =====
  const F = await device(browser, 'F', { opts: { initFail: 2 } });
  await until(F, () => window.ADS && ADS.bootFailed === true, null, 15000);
  ok(await F.evaluate(() => !ADS.ready && !window.__calls.some(c => c[1] === 'loadAd')), 'تعذّرت التهيئة: لا تحميل إعلان');
  await fire(F, 'App:appStateChange', { isActive: false }); await fire(F, 'App:appStateChange', { isActive: true });
  await until(F, () => ADS.ready, null, 8000);
  ok(await F.evaluate(() => ADS.ready), 'عند العودة إلى التطبيق تُعاد المحاولة فتنجح');

  // ===== 9) إضافة UnityAds غائبة (بناء ناقص): التطبيق يعمل دون إعلانات =====
  const N = await device(browser, 'N', { opts: { noUnity: true } });
  await sleep(800);
  ok(await N.evaluate(() => QT_CAP.UnityAds === null && ADS.on === false && !document.querySelector('.sheet')), 'دون الإضافة: لا إعلانات ولا خطأ');

  console.log('\n' + (errs.length ? errs.join('\n') : 'لا أخطاء في الصفحات ولا في وحدة التحكم'));
  await browser.close();
  process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
