// v8.8–v8.9 في متصفح حقيقي: محفظة التوكن بشيفرة دالة TAHIRO AI نفسها (qt-ai) في Node وعلى Postgres حقيقي بكل الهجرات،
// وبديل Gemini API من tests/browser/ai_mock.js. جهازان: «الويب» (لا إعلانات: الرصيد وهدية الدخول اليومي، ولا محطات ولا مضاعفة)،
// و«أندرويد» بإضافة AdMob بديلة (إعلان المكافأة ومعه التحقق الموقَّع SSV؛ والكسب بالإعلان وحده، لا معلومة قانونية مكانه).
// هدية الترحيب بعد رمز الاسترجاع، وهدية الدخول اليومي عند تسجيل الدخول في يوم جديد وحده (v8.15)، ومضاعفة كل هدية بإعلان، والشارة العائمة، ومسار المكافآت بمحطاته الخمس
// بالترتيب، والخصم بعد كل جواب، ونفاد الرصيد بموعد الهدية التالية ثم المسار، والموجز والمفصّل، وحارس طول النص، وتنظيف التشكيل،
// وطلب واحد في كل مرة، وذاكرة الجهاز للطلب المطابق، و«أضف إلى ملاحظاتي» وشاشة «ملاحظاتي»، ولا اسم نموذج ولا مزوّد في الواجهة.
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const path = require('path'), os = require('os'), fs = require('fs');
const { pathToFileURL } = require('url');
const ROOT = path.resolve(__dirname, '..', '..');
const OUT = process.env.QT_SHOTS || path.join(os.tmpdir(), 'qt-shots'); fs.mkdirSync(OUT, { recursive: true });
const PG_HOST = process.env.QT_PG_HOST || '/var/lib/postgresql', PG_PORT = process.env.QT_PG_PORT || '5439';
const APP_URL = process.env.QT_APP_URL || 'http://localhost:8765/index.html';
const errs = [];
const ok = (c, m) => { if (!c) { errs.push('FAIL: ' + m); console.log('✗', m); } else console.log('✓', m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- القاعدة: كل الهجرات + البنك والمكتبة ---------- */
const PSQL = ['-h', PG_HOST, '-p', PG_PORT, '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q'];
const psql = (args, input) => execFileSync('psql', PSQL.concat(args), { encoding: 'utf8', input });
psql(['-f', path.join(ROOT, 'tests', 'sql', 'shim.sql')]);
for (const f of fs.readdirSync(path.join(ROOT, 'supabase', 'migrations')).filter(f => f.endsWith('.sql')).sort())
  psql(['-d', 'qt', '-f', path.join(ROOT, 'supabase', 'migrations', f)]);
execFileSync('python3', [path.join(ROOT, 'tests', 'fn', 'load-kb.py')], { stdio: 'ignore' });
execFileSync('python3', [path.join(ROOT, 'tests', 'fn', 'load-corpus.py')], { stdio: 'ignore' });
const sql = q => psql(['-d', 'qt', '-At'], q).trim();
const dq = s => { const tag = '$q' + crypto.randomBytes(4).toString('hex') + '$'; return tag + s + tag; };
const lit = v => v == null ? 'null' : typeof v === 'number' || typeof v === 'boolean' ? String(v)
  : typeof v === 'object' ? dq(JSON.stringify(v)) + '::jsonb' : dq(String(v));
const TABLE = new Set(['qt_board', 'qt_duel_board', 'qt_board_branch']), VOID = new Set(['qt_daily_answer', 'qt_duel_result', 'qt_report', 'qt_tok_seen']);
const RPCS = [];
function rpc(uid, fn, args) {
  RPCS.push(fn);
  const named = Object.entries(args || {}).map(([k, v]) => `${k} => ${lit(v)}`).join(', ');
  const who = uid ? `set role authenticated; select set_config('request.jwt.claims', '{"sub":"${uid}","role":"authenticated"}', false);`
                  : `set role anon; select set_config('request.jwt.claims', '{"role":"anon"}', false);`;
  const body = TABLE.has(fn) ? `select coalesce(jsonb_agg(t), '[]'::jsonb) from public.${fn}(${named}) t;`
             : VOID.has(fn) ? `select public.${fn}(${named}); select 'null';` : `select to_jsonb(public.${fn}(${named}));`;
  try { const out = sql(who + body).split('\n').pop(); return { data: out === '' ? null : JSON.parse(out), error: null }; }
  catch (e) { return { data: null, error: { message: String(e.stderr || e.message).split('\n').find(l => /ERROR/.test(l)) || 'sql error' } }; }
}
const bal = uid => +sql(`select bal from qt_tok_wallet where uid = '${uid}'`);

/* ---------- TAHIRO AI: الدالة الحقيقية في Node، والمحفظة مفعّلة (الافتراضي) ---------- */
let AIH = null, USERS = null; const GEM = [], FN = [];
async function loadAI() {
  const T = fs.mkdtempSync(path.join(os.tmpdir(), 'qtai88-'));
  fs.copyFileSync(path.join(ROOT, 'tests', 'fn', 'mock-sb-ai.mjs'), path.join(T, 'mock-sb-ai.mjs'));
  fs.writeFileSync(path.join(T, 'fn-ai.mts'), fs.readFileSync(path.join(ROOT, 'supabase', 'functions', 'qt-ai', 'index.ts'), 'utf8')
    .replace('import { createClient } from "npm:@supabase/supabase-js@2";', 'import { createClient } from "./mock-sb-ai.mjs";'));
  const ENV = { GEMINI_API_KEY: 'AQ.e2e-test-key-0123456789', SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'svc',
    QT_AI_PER_MIN: '1000', QT_AI_PER_HOUR: '5000', QT_AI_TTS_PER_MIN: '1000', QT_AI_TIER: 'paid' };
  globalThis.Deno = { env: { get: k => ENV[k] }, serve: h => { AIH = h; } };
  require('./ai_mock.js').install(GEM, globalThis.fetch);
  const mod = await import(pathToFileURL(path.join(T, 'mock-sb-ai.mjs')).href);
  USERS = mod.USERS;
  await import(pathToFileURL(path.join(T, 'fn-ai.mts')).href);
}

/* ---------- حزم بديلة: Supabase (ومعها ترويسة الرصيد في جواب الصوت) وPubNub وAbly ---------- */
const MOCK_SB = `window.supabase={createClient(url,key,o){
  const st=o.auth.storage, K=o.auth.storageKey;
  const sess=async()=>{ const raw=await st.getItem(K); return raw?JSON.parse(raw):null; };
  const uid=async()=>{ const s=await sess(); return s&&s.user&&s.user.id||null; };
  const save=async user=>{ const s={ access_token:'t-'+user.id, user }; await st.setItem(K, JSON.stringify(s)); return s; };
  return { auth:{ async getSession(){ return { data:{ session:await sess() }, error:null }; },
      async signInAnonymously(){ const id=await window.__sbSignIn(); const s=await save({ id, is_anonymous:true }); return { data:{ session:s, user:s.user }, error:null }; },
      async signOut(){ await st.removeItem(K); return { error:null }; } },
    rpc(fn,args){ return (async()=>window.__sbRpc(await uid(), fn, args||{}))(); },
    functions:{ invoke:async(name,o)=>{ const r=await window.__sbFn(await uid(), name, o&&o.body);
      if(r && r.error && r.error.json){ const j=r.error.json; return { data:null, error:{ context:{ json:async()=>j } } }; }
      if(r && r.data && r.data.__b64){ const bin=atob(r.data.__b64), u=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) u[i]=bin.charCodeAt(i);
        return { data:new Blob([u], { type:'application/octet-stream' }), error:null, response:{ headers:new Headers(r.data.__tok ? { 'X-QT-Tok':r.data.__tok } : {}) } }; }
      return r; } } };
}};`;
const MOCK_PN = `(function(){ class PubNub{ constructor(c){ this.ls=[]; } addListener(l){ this.ls.push(l); }
  subscribe(){ setTimeout(()=>this.ls.forEach(l=>l.status&&l.status({category:'PNConnectedCategory'})),5); } unsubscribe(){} unsubscribeAll(){}
  publish(){ return Promise.resolve({}); } async hereNow(){ return { totalOccupancy:1 }; } destroy(){} } window.PubNub=PubNub; })();`;
const MOCK_AB = `window.Ably={ Realtime:class{ constructor(){ this.connection={ on(cb){ setTimeout(()=>cb({current:'connected'}),5); }, close(){}, connect(){} };
  this.channels={ get:()=>({ subscribe:async()=>{} }) }; } close(){} } };`;
// إضافة AdMob بديلة (جهاز «أندرويد»): الموافقة لا تلزم، والتهيئة، والشريط، وإعلان المكافأة يُشاهد حتى آخره ما لم يُطلب غير ذلك
const FAKE_ADMOB = `(() => {
  const L = {}, calls = []; window.__ad = { calls, nofill: 0, finish: true };
  const emit = (ev, d) => (L[ev] || []).forEach(f => { try { f(d); } catch (e) {} });
  const ok = v => Promise.resolve(v);
  window.QT_CAP = { adsMode: 'test', AdMob: {
    addListener(ev, fn) { (L[ev] = L[ev] || []).push(fn); return ok({ remove() {} }); },
    requestConsentInfo() { calls.push(['consent']); return ok({ status: 'NOT_REQUIRED', canRequestAds: true, isConsentFormAvailable: false, privacyOptionsRequirementStatus: 'NOT_REQUIRED' }); },
    showConsentForm() { return ok({}); },
    initialize(o) { calls.push(['init', o]); return ok(); },
    showBanner(o) { calls.push(['showBanner', o]); setTimeout(() => emit('bannerAdSizeChanged', { width: 390, height: 62 }), 30); return ok(); },
    hideBanner() { return ok(); }, resumeBanner() { return ok(); }, removeBanner() { return ok(); },
    prepareInterstitial() { return ok(); }, showInterstitial() { return ok(); },
    loadAppOpen() { return ok(); }, isAppOpenLoaded() { return ok({ value: false }); }, showAppOpen() { return ok(); },
    showPrivacyOptionsForm() { return ok(); },
    prepareRewardVideoAd(o) { calls.push(['prepareReward', JSON.parse(JSON.stringify(o))]);
      if (window.__ad.nofill > 0) { window.__ad.nofill--; return Promise.reject(new Error('No ad to show')); } return ok({ adUnitId: o.adId }); },
    showRewardVideoAd() { calls.push(['showReward']);
      setTimeout(() => emit('onRewardedVideoAdShowed', {}), 20);
      setTimeout(() => { if (window.__ad.finish) emit('onRewardedVideoAdReward', { type: 'coins', amount: 1 }); }, 60);
      setTimeout(() => emit('onRewardedVideoAdDismissed', {}), 120); return ok({}); },
  } };
})();`;

const PAGES = new Set();
async function setup(ctx) {
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await ctx.route(/gstatic\.com\/firebasejs/, r => r.abort());
  await ctx.route(/cdn\.jsdelivr\.net\/npm\/@supabase|unpkg\.com\/@supabase/, r => r.fulfill({ contentType: 'application/javascript', body: MOCK_SB }));
  await ctx.route(/pubnub@8\.10\.0/, r => r.fulfill({ contentType: 'application/javascript', body: MOCK_PN }));
  await ctx.route(/cdn\.ably\.com|npm\/ably@2/, r => r.fulfill({ contentType: 'application/javascript', body: MOCK_AB }));
  await ctx.exposeBinding('__sbSignIn', () => { const id = crypto.randomUUID(); sql(`insert into auth.users(id) values ('${id}')`); USERS.set('t-' + id, { id, is_anonymous: true }); return id; });
  await ctx.exposeBinding('__sbRpc', (src, uid, fn, args) => rpc(uid, fn, args));
  await ctx.exposeBinding('__sbFn', async (src, uid, name, body) => {
    if (name === 'qt-pulse') return { data: { ok: true }, error: null };
    FN.push(JSON.parse(JSON.stringify(body || {})));
    const r = await AIH(new Request('https://x/functions/v1/qt-ai', { method: 'POST', headers: { 'content-type': 'application/json', ...(uid ? { authorization: 'Bearer t-' + uid } : {}) }, body: JSON.stringify(body) }));
    if ((r.headers.get('content-type') || '').startsWith('application/octet-stream'))
      return { data: { __b64: Buffer.from(await r.arrayBuffer()).toString('base64'), __tok: r.headers.get('x-qt-tok') || '' }, error: null };
    const j = await r.json();
    return r.status >= 400 ? { data: null, error: { json: j } } : { data: j, error: null };
  });
}
async function device(browser, name, android) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-MA', serviceWorkers: 'block' });
  await setup(ctx);
  if (android) await ctx.addInitScript(FAKE_ADMOB);
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(name + ' pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|net::|ERR_|gstatic/.test(m.text())) errs.push(name + ' console: ' + m.text()); });
  page.on('dialog', d => d.accept());
  PAGES.add(page);
  return page;
}
const acceptTerms = async (page, ms = 15000) => { const c = await page.waitForSelector('#tgate #tgC', { timeout: ms }).catch(() => null);
  if (!c) return false; await c.check(); await page.click('#tgY'); await page.waitForSelector('#tgate', { state: 'detached', timeout: 4000 }).catch(() => null); return true; };
const until = (page, fn, arg, ms = 8000) => page.waitForFunction(fn, arg, { timeout: ms }).catch(() => null);
const toastText = async page => { const t = await page.waitForSelector('.toast', { timeout: 6000 }).catch(() => null); return t ? (await t.textContent()) : ''; };
const toastWait = async (page, re, ms = 8000) => { const t0 = Date.now(); for (;;) { const s = await page.evaluate(() => [...document.querySelectorAll('.toast')].map(x => x.textContent).join(' | '));
  if (re.test(s) || Date.now() - t0 > ms) return s; await sleep(80); } };
const noProvider = async page => !/gemini|groq|mistral|openrouter|cloudflare|llama|gpt-oss|qwen|gemma/i.test(await page.evaluate(() => document.body.innerText + ' ' +
  [...document.querySelectorAll('[aria-label],[title],[placeholder]')].map(e => (e.getAttribute('aria-label') || '') + (e.getAttribute('title') || '') + (e.getAttribute('placeholder') || '')).join(' ')));
const closeSheets = page => page.evaluate(() => document.querySelectorAll('.sheet').forEach(s => s.remove()));
const ledger = uid => sql(`select coalesce(string_agg(why || ':' || delta || ':' || coalesce(via,''), ',' order by id), '') from qt_tok_ledger where uid = '${uid}'`);

(async () => {
  await loadAI();
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });

  /* =================== الجهاز «الويب»: لا إعلانات — الرصيد وهدية الدخول اليومي، ولا محطات ولا مضاعفة =================== */
  const P = await device(browser, 'P', false);
  await P.goto(APP_URL); await P.fill('#alias', 'وداد'); await P.click('#enter');
  await acceptTerms(P);
  const ob = await P.waitForSelector('#onbs', { timeout: 3000 }).catch(() => null); if (ob) await ob.click();
  // رمز الاسترجاع أولاً (أهم في أول دخول)، ثم هدية الترحيب
  await P.waitForSelector('.sheet .code', { timeout: 15000 });
  ok(!(await P.$('.sheet.tkpop')), 'رمز الاسترجاع يظهر أولاً، والهدية تنتظره');
  const uidP = await P.evaluate(() => CS.uid);
  ok(await P.evaluate(() => TERMS_V >= '2026-12-12' && S.p.terms.v === TERMS_V && !termsOk({ terms: { v: '2026-11-24' } }) && !termsOk({ terms: { v: '2026-12-12' } })),
     'البنود الجديدة (12 دجنبر 2026: محفظة التوكن؛ ثم 22 دجنبر: إعلانات الويب) مسجلة، ومن وافق على نسخة أقدم تُطلب موافقته من جديد');
  ok(bal(uidP) === 1000 && /^gift:1000:/.test(ledger(uidP)), 'المحفظة تُفتح بهدية 1000 توكن مسجلة في سجل الحركات');
  await P.click('#rcx');
  await P.waitForSelector('.sheet.tkpop', { timeout: 12000 });
  await sleep(1400);
  const gift = await P.evaluate(() => ({ n: document.querySelector('.tkpop .tkgn b').textContent, t: document.querySelector('.tkpop').innerText,
    x2: !!document.querySelector('.tkpop [data-x2]') }));
  ok(/^1\s?000$/.test(gift.n.replace(/ /g, ' ')) && /هدية الترحيب/.test(gift.t) && /وتصلك هدية جديدة في كل يوم تسجّل فيه الدخول/.test(gift.t) && !gift.x2,
    'إشعار هدية الترحيب: 1000 توكن بعدّ متحرك، وهدية جديدة في كل يوم يسجّل فيه الدخول؛ ولا مضاعفة في الويب (المضاعفة بإعلان وحده)');
  ok(sql(`select seen from qt_tok_wallet where uid = '${uidP}'`) === 't', 'الإشعار يُرى مرة واحدة على كل الأجهزة (qt_tok_seen)');
  await sleep(200); await P.screenshot({ path: OUT + '/v89-gift-web.png' });
  await P.click('.tkpop [data-ok]');
  // لا إعلانات في الويب: لا شارة «عروض التوكن» ولا محطات؛ و«رصيد التوكن» من «المزيد» بموعد الهدية التالية
  await P.waitForSelector('#tfab:not(.hidden)', { timeout: 8000 }); await sleep(600);
  ok(await P.evaluate(() => document.querySelector('#tokfab').classList.contains('hidden')), 'الويب: لا شارة «عروض التوكن» (الكسب بالإعلان وحده، ولا إعلانات هنا)');
  await P.click('#openMore');
  const more0 = await P.$$eval('.sheet .li', x => x.map(b => b.dataset.k + ':' + b.innerText.replace(/\s+/g, ' ').trim()));
  ok(more0.some(x => /^tok:رصيد التوكن/.test(x)) && !more0.some(x => /عروض التوكن/.test(x)), '«المزيد» في الويب: «رصيد التوكن» برصيده، لا «عروض التوكن»');
  await P.click('.sheet .li[data-k="tok"]');
  await P.waitForSelector('.sheet.tokp [data-next]:not(.hidden)', { timeout: 8000 });
  const wal = await P.evaluate(() => ({ h: document.querySelector('#tkpH').textContent, map: !!document.querySelector('.tokp .tkmap,.tokp .tkst,.tokp [data-day]'),
    sub: document.querySelector('.tokp [data-sub]').textContent.replace(/ /g, ' '), next: document.querySelector('.tokp [data-next]').textContent.replace(/ /g, ' '),
    bal: document.querySelector('.tkbal [data-tokbal]').textContent.replace(/ /g, ' '), earn: document.querySelector('.tokp .tkhow p').textContent.replace(/ /g, ' ') }));
  ok(wal.h === 'رصيد التوكن' && !wal.map && /1\s?000 توكن هدية في كل يوم تسجّل فيه الدخول/.test(wal.sub) && /^1\s?000$/.test(wal.bal)
     && /في كل يوم تسجّل فيه الدخول \(مرة في اليوم بتوقيت المغرب، ولا هدية عن يوم لم تدخل فيه\)/.test(wal.earn) && !/إعلان|محطات/.test(wal.earn), 'الويب: «رصيد التوكن» دون محطات ولا إعلانات، والرصيد 1000 ' + JSON.stringify(wal));
  const toMid = await P.evaluate(() => TOK.w.nextAt - Date.now());
  ok(/^هدية دخولك التالية \(1\s?000 توكن\) بعد (\d{1,2}:)?\d\d:\d\d$/.test(wal.next) && toMid > 0 && toMid <= 24 * 3600e3,
     'موعد هدية الدخول التالية بعدّ تنازلي حتى منتصف الليل بتوقيت المغرب: ' + wal.next);
  await P.evaluate(() => { document.querySelector('.tkhist').open = true; });
  const hist = await P.$$eval('.tkhist .tkrow', x => x.map(r => r.innerText.replace(/\s+/g, ' ')));
  ok(hist.length === 1 && /هدية الدخول/.test(hist[0]) && /\+1\s?000/.test(hist[0].replace(/ /g, ' ')), 'آخر الحركات: «هدية الدخول» +1000');
  await sleep(200); await P.screenshot({ path: OUT + '/v89-wallet-web.png' });
  await closeSheets(P);

  // ===== الدردشة: الرصيد في شريطها، والخصم بعد كل جواب، والتشكيل يُحذف، والمفصّل =====
  await P.click('#tfab');
  await P.waitForSelector('.sheet [data-y]', { timeout: 5000 }); await P.click('.sheet [data-y]');
  await P.waitForSelector('.sheet.tai #taiF .tokpill:not(.hidden)', { timeout: 8000 });
  ok(/^1\s?000$/.test((await P.textContent('#taiF .tokpill [data-tokbal]')).replace(/ /g, ' ')), 'الرصيد في شريط الدردشة');
  let f0 = FN.length;
  await P.fill('#taiQ', 'ما هي مُدَّة فترة الاختبار بالنسبة للأطر في مدونة الشغل؟'); await P.click('[data-tsend]');
  await P.waitForSelector('.tm.a[data-m] .tsec.lib', { timeout: 15000 });
  const chatB = FN.slice(f0).find(b => b.kind === 'chat');
  ok(chatB && chatB.q === 'ما هي مدة فترة الاختبار بالنسبة للأطر في مدونة الشغل؟' && !chatB.detail, 'التشكيل يُحذف من السؤال قبل الإرسال، والجواب الموجز هو الافتراضي');
  await until(P, () => !!document.querySelector('.tm.a[data-m] .tkcost'));
  const cost1 = await P.evaluate(() => TAI.msgs[TAI.msgs.length - 1].c);
  const b1 = bal(uidP);
  ok(cost1 > 0 && b1 === 1000 - cost1 && new RegExp('ai:chat:-' + cost1 + ':server').test(ledger(uidP)), `الخصم بعد الجواب بقدر طوله (${cost1} توكن) مسجلاً في الخادم`);
  ok(/^\D*−\s?\d+$/.test((await P.textContent('.tm.a[data-m] .tkcost')).trim()) && (await P.textContent('#taiF .tokpill [data-tokbal]')).replace(/ /g, '') === String(b1),
    'كلفة الجواب تحته، والرصيد في الشريط يُحدَّث');
  await sleep(300); await P.screenshot({ path: OUT + '/v88-chat.png' });
  // «أضف إلى ملاحظاتي» تحت جواب الدردشة
  await P.click('.tm.a[data-m] [data-tsv]');
  ok(/أُضيف إلى ملاحظاتي/.test(await toastText(P)), '«أضف إلى ملاحظاتي» تحت جواب الدردشة');
  const n1 = await P.evaluate(() => S.p.aiNotes[0]);
  ok(n1 && n1.k === 'chat' && /مدة فترة الاختبار/.test(n1.ti.replace(/[\u064B-\u0652]/g, '')) && /من نصوص التطبيق ومكتبته/.test(n1.t) && !/\[labour:|\*\*/.test(n1.t)
     && await P.$eval('.tm.a[data-m] [data-tsv]', b => b.disabled && /في ملاحظاتي/.test(b.textContent)), 'الملاحظة: السؤال عنوانها، والجواب بأقسامه دون رموز خام، والزر يصير «في ملاحظاتي»');
  // v8.10: أقسام الجواب بترتيب المصادر (نصوص التطبيق، فشرح TAHIRO AI، فالمصادر الرسمية خارج التطبيق، فالإنترنت)، والمصدر الرسمي معلَّم،
  // وقسم الشرح الذي فيه رقم لم يُتحقق منه يُنبَّه عليه
  const tiers = await P.evaluate(() => {
    const el = document.createElement('div');
    el.innerHTML = taiAiHTML({ r: 'a', d: { mode: 'chat', guard: true, aiGuard: false, articles: [], next: [],
      blocks: [{ k: 'lib', t: 'الحكم كما في النص.' }, { k: 'ai', t: 'شرح.' }, { k: 'web', tier: 'off', t: '- مرسوم منشور.' }, { k: 'web', t: '- مقال.' }],
      sources: [{ url: 'https://www.sgg.gov.ma/BO/x.pdf', title: 'الجريدة الرسمية', host: 'sgg.gov.ma', off: true }, { url: 'https://www.leseco.ma/y', title: 'Leseco', host: 'leseco.ma' }] } }, 0);
    return { secs: [...el.querySelectorAll('.tsec')].map(e => e.className.replace('tsec ', '')), labels: [...el.querySelectorAll('.tsec .tsl')].map(e => e.textContent.trim()),
             warn: !!el.querySelector('.tsec.ai .warn') && !el.querySelector('.tsec.ai .tnote'), off: (el.querySelector('.tsec.off .tnote') || {}).textContent || '',
             badge: [...el.querySelectorAll('.tsrc a')].map(a => !!a.querySelector('.soff')).join() };
  });
  ok(tiers.secs.join() === 'lib,ai,off,web' && tiers.labels.join('|') === 'من نصوص التطبيق ومكتبته|شرح TAHIRO AI|من المصادر الرسمية خارج التطبيق|من الإنترنت'
     && tiers.warn && /موقع رسمي مغربي خارج التطبيق/.test(tiers.off) && tiers.badge === 'true,false',
     'v8.10: الأقسام بترتيب المصادر وعناوينها، والمصدر الرسمي معلَّم «رسمي»، وقسم الشرح غير المتحقَّق منه منبَّه عليه');
  // طلب التشكيل صراحة يُبقيه
  f0 = FN.length;
  await P.fill('#taiQ', 'شكّل لي عبارة: الأَجِير'); await P.click('[data-tsend]');
  await until(P, () => document.querySelectorAll('.tm.a[data-m]').length === 2, null, 15000);
  ok(/الأَجِير/.test((FN.slice(f0).find(b => b.kind === 'chat') || {}).q || ''), 'وطلب التشكيل صراحة يُبقيه');
  // المفصّل: من زر الشريط، ويصل الخادم
  await P.click('#taiF [data-tdet]');
  ok(await P.evaluate(() => S.cfg.aiDetail === true) && await P.$eval('#taiF [data-tdet]', b => b.getAttribute('aria-pressed')) === 'true' && /مفصّلة/.test(await toastText(P)), 'زر «مفصّل»: الأجوبة المفصّلة باختيار المستخدم');
  f0 = FN.length;
  await P.fill('#taiQ', 'وما مدتها للمستخدمين؟'); await P.click('[data-tsend]');
  await until(P, () => document.querySelectorAll('.tm.a[data-m]').length === 3, null, 15000);
  const detB = FN.slice(f0).find(b => b.kind === 'chat');
  ok(detB && detB.detail === true && detB.hist.length <= 4, 'المفصّل يصل الخادم، والسياق آخر أربع رسائل على الأكثر');
  await P.click('#taiF [data-tdet]');
  // حارس طول النص في الدردشة
  f0 = FN.length;
  await P.fill('#taiQ', 'س'.repeat(1600));
  const cnt = await P.evaluate(() => { const c = document.querySelector('#taiCnt'); return { t: c.textContent.replace(/ /g, ' '), over: c.classList.contains('over') }; });
  await P.click('[data-tsend]');
  ok(/1\s?600 \/ 1\s?500/.test(cnt.t) && cnt.over && /أطول من الحد \(1\s?500 حرف\)/.test((await toastText(P)).replace(/ /g, ' ')) && !FN.slice(f0).some(b => b.kind === 'chat')
     && (await P.inputValue('#taiQ')).length === 1600, 'حارس الطول: عدّاد أحمر، وتنبيه واضح، ولا إرسال، والنص يبقى ليُختصر');
  await P.fill('#taiQ', '');
  // الصوت: الكلفة في ترويسة الجواب
  const bv = await P.evaluate(() => TOK.w.bal);
  await P.click('.tm.a[data-m="1"] [data-tl]');
  await until(P, b => TOK.w.bal < b, bv, 12000);
  await P.evaluate(() => voxStop());
  // المشغّل يجلب الجملة التالية أثناء قراءة الأولى، فقد يصل جواب ثانٍ بترويسته بعد الإيقاف: ننتظر أن يستقر الرصيدان (8.21.1)
  let bv2 = await P.evaluate(() => TOK.w.bal);
  for (let i = 0; i < 60 && bv2 !== bal(uidP); i++) { await P.waitForTimeout(100); bv2 = await P.evaluate(() => TOK.w.bal); }
  ok(bv2 < bv && bv2 === bal(uidP) && /ai:tts:-\d+:server/.test(ledger(uidP)), `قراءة الجواب بالصوت تُخصم أيضاً، والرصيد من ترويسة الجواب (${bv} ← ${bv2})`);
  ok(await noProvider(P), 'لا اسم نموذج ولا مزوّد في الدردشة');
  await P.click('[data-tclose]');

  // ===== لوح الأدوات: الرصيد، والموجز والمفصّل، وطلب واحد في كل مرة، وذاكرة الجهاز، وحارس الطول، و«أضف إلى ملاحظاتي» =====
  await P.evaluate(() => openAI('explain', { slug: 'labour', n: '13' }));
  await P.waitForSelector('#exo .aiCard', { timeout: 15000 });
  const tools = await P.evaluate(() => ({ pill: !!document.querySelector('.aihd .tokpill:not(.hidden)'), md: [...document.querySelectorAll('.aimode .chip')].map(c => c.textContent + ':' + c.getAttribute('aria-pressed')).join() }));
  ok(tools.pill && tools.md === 'موجزة:true,مفصّلة:false', 'لوح الأدوات: الرصيد في رأسه، و«الأجوبة: موجزة / مفصّلة»');
  const nEx = () => FN.filter(b => b.kind === 'explain').length;
  const e1 = nEx();
  await P.click('#exg');
  await until(P, () => !!document.querySelector('#exo .aiCard h4'), null, 6000);
  ok(nEx() === e1, 'الطلب المطابق لطلب قريب يُقرأ من ذاكرة الجهاز: لا يُرسل ولا يكلّف');
  await P.click('#exo [data-aisave]');
  ok(/أُضيف إلى ملاحظاتي/.test(await toastText(P)), '«أضف إلى ملاحظاتي» تحت جواب الأداة');
  const n2 = await P.evaluate(() => S.p.aiNotes[0]);
  ok(n2 && n2.k === 'explain' && n2.ti && /بعبارة بسيطة/.test(n2.t) && !/أضف إلى ملاحظاتي|أبلغ|استمع/.test(n2.t) && n2.r === 'labour:13', 'الملاحظة: عنوان البطاقة، ونصها دون الأزرار، ومرجع المادة');
  // طلب واحد في كل مرة
  await P.fill('#exn', '14');
  const e2 = nEx();
  const busy = await P.evaluate(() => { const b = document.querySelector('#exg'); b.click(); const r = { d: b.disabled, busy: AI.busy }; b.click(); return r; });
  ok(busy.d && busy.busy, 'زر الطلب معطل حتى يصل الجواب');
  await until(P, () => !document.querySelector('#exo .shim'), null, 15000);
  ok(nEx() === e2 + 1, 'نقرتان سريعتان = طلب واحد');
  // حارس الطول في النازلة
  await P.click('#aitabs .aitool[data-k="case"]');
  await P.fill('#act', 'و'.repeat(1600));
  const cc = await P.evaluate(() => { const c = document.querySelector('#act + .aicnt'); return c ? c.textContent.replace(/ /g, ' ') + '|' + c.classList.contains('over') : ''; });
  const nCase = FN.filter(b => b.kind === 'case').length;
  await P.click('#acs');
  ok(/1\s?600 \/ 1\s?500\|true/.test(cc) && /أطول من الحد/.test(await toastText(P)) && FN.filter(b => b.kind === 'case').length === nCase, 'النازلة: عدّاد النص، ولا إرسال فوق الحد');
  // المفصّل من اللوح
  await P.click('.aimode [data-md="1"]');
  ok(await P.evaluate(() => S.cfg.aiDetail === true), 'المفصّل من اللوح');
  await P.click('.aimode [data-md="0"]');
  await closeSheets(P);

  // ===== «ملاحظاتي»: في الأدوات وفي «المزيد»، والحذف =====
  ok(await P.evaluate(() => !!document.querySelector('#tools .tool[data-k="notes"]')), 'أداة «ملاحظاتي» في الردهة حين توجد ملاحظات');
  await P.click('#openMore');
  const more = await P.$$eval('.sheet .li', x => x.map(b => b.dataset.k + ':' + b.innerText.replace(/\s+/g, ' ').trim()));
  ok(more.some(x => /^tok:رصيد التوكن/.test(x)) && more.some(x => /^notes:ملاحظاتي/.test(x)), '«المزيد»: «رصيد التوكن» برصيده، و«ملاحظاتي»');
  await P.click('.sheet .li[data-k="notes"]');
  await P.waitForSelector('#anv .anote', { timeout: 5000 });
  ok(await P.$$eval('#anv .anote', x => x.length) === 2 && /من TAHIRO AI \(2\)/.test(await P.textContent('#anv')), 'شاشة «ملاحظاتي»: ملاحظتا TAHIRO AI');
  await P.click('#anv .anote summary');
  await sleep(200); await P.screenshot({ path: OUT + '/v88-notes.png' });
  await P.click('#anv .anote[open] [data-ad]');
  await until(P, () => document.querySelectorAll('#anv .anote').length === 1);
  ok(await P.evaluate(() => S.p.aiNotes.length) === 1, 'حذف ملاحظة');
  await closeSheets(P);

  // ===== نفاد الرصيد في الويب: «نفد رصيدك» وما يحتاجه الطلب وموعد الهدية التالية، ولا زر إعلان =====
  sql(`update qt_tok_wallet set bal = 4 where uid = '${uidP}'`);
  await P.click('#tfab');
  await P.waitForSelector('.sheet.tai #taiQ', { timeout: 5000 });
  await P.fill('#taiQ', 'ما الفرق بين الإقالة والاستقالة في مدونة الشغل؟'); await P.click('[data-tsend]');
  await P.waitForSelector('.sheet.tkout', { timeout: 12000 });
  const empty = await P.evaluate(() => ({ t: document.querySelector('.sheet.tkout').innerText.replace(/ /g, ' '), go: !!document.querySelector('.sheet.tkout [data-go]') }));
  ok(/نفد رصيدك/.test(empty.t) && /يحتاج هذا الطلب نحو \d+ توكن، ورصيدك 4/.test(empty.t) && /هدية دخولك التالية \(1\s?000 توكن\) بعد (\d{1,2}:)?\d\d:\d\d/.test(empty.t)
     && /بهدية دخولك التالية/.test(empty.t) && !empty.go && !/إعلان|معلومة قانونية/.test(empty.t), 'نفاد الرصيد في الويب: «نفد رصيدك»، وما يحتاجه الطلب، وموعد الهدية التالية، ولا زر إعلان');
  ok(await P.$$eval('.tm.err [data-tokopen]', x => x.length === 1 && /رصيد التوكن/.test(x[0].textContent)) && bal(uidP) === 4, 'وفي الدردشة زر «رصيد التوكن»، ولا خصم');
  await sleep(200); await P.screenshot({ path: OUT + '/v89-empty-web.png' });
  await closeSheets(P);
  // ===== هدية الدخول اليومي (v8.15): يوم جديد والتطبيق مفتوح منذ أمس — قراءة المحفظة لا تمنحها بل تقول إنها تنتظر تسجيل
  //       الدخول؛ و«سجّل الدخول الآن» يعيد إلى شاشة الدخول بالاسم نفسه، والدخول يمنحها مرة واحدة بإشعارها (دون مضاعفة في الويب) =====
  const DAY0 = `(qt_tok_day()::timestamp at time zone 'Africa/Casablanca')`;
  const gifts = uid => sql(`select count(*) from qt_tok_ledger where uid = '${uid}' and why = 'gift'`);
  sql(`update qt_tok_wallet set gift_at = ${DAY0} - interval '1 minute' where uid = '${uidP}'`);
  await P.evaluate(() => { TOK.w.nextAt = Date.now() - 1000; TOK.syncAt = 0; return tokSync(true).then(tokGiftSoon); });
  await sleep(1500);
  ok(!(await P.$('.sheet.tkpop')) && bal(uidP) === 4 && gifts(uidP) === '1', 'يوم جديد والتطبيق مفتوح: قراءة المحفظة لا تمنح هدية اليوم (الرصيد 4)');
  ok(await P.evaluate(() => TOK.w.loginGift === true && tokLoginDue() && !TOK.w.nextAt), 'والمحفظة تقول إن هدية اليوم تنتظر تسجيل الدخول');
  await P.click('#openMore'); await P.click('.sheet .li[data-k="tok"]');
  await P.waitForSelector('.sheet.tokp [data-next] [data-relogin]', { timeout: 8000 });
  const lgP = await P.evaluate(() => document.querySelector('.tokp [data-next]').innerText.replace(/\u202f|\u00a0/g, ' '));
  ok(/هدية اليوم \(1\s?000 توكن\) تنتظرك: تُمنح عند تسجيل الدخول/.test(lgP) && /سجّل الدخول الآن/.test(lgP),
     'المحفظة: «هدية اليوم تنتظرك: تُمنح عند تسجيل الدخول» وزر «سجّل الدخول الآن» — ' + lgP);
  await sleep(200); await P.screenshot({ path: OUT + '/v815-login-gift-web.png' });
  await Promise.all([P.waitForEvent('load', { timeout: 15000 }), P.click('.tokp [data-relogin]')]);
  await P.waitForSelector('#alias', { timeout: 10000 });
  ok(await P.evaluate(() => !document.querySelector('#login').classList.contains('hidden') && document.querySelector('#alias').value === 'وداد'),
     '«سجّل الدخول الآن»: شاشة الدخول بالاسم نفسه');
  await sleep(1500);
  ok(bal(uidP) === 4 && gifts(uidP) === '1', 'ولا هدية قبل الضغط على «دخول»');
  await P.click('#enter');
  await P.waitForSelector('#lobby:not(.hidden)', { timeout: 10000 });
  await P.waitForSelector('.sheet.tkpop', { timeout: 15000 }); await sleep(1300);
  const day1 = await P.evaluate(() => ({ t: document.querySelector('.tkpop').innerText, x2: !!document.querySelector('.tkpop [data-x2]') }));
  ok(/هدية الدخول اليومي/.test(day1.t) && /سجّلت دخولك اليوم/.test(day1.t) && !/هدية الترحيب/.test(day1.t) && !day1.x2 && bal(uidP) === 1004
     && gifts(uidP) === '2', 'تسجيل الدخول في يوم جديد: «هدية الدخول اليومي» 1000 توكن (الرصيد 1004)، مسجلة في الخادم');
  await sleep(200); await P.screenshot({ path: OUT + '/v89-day-web.png' });
  await closeSheets(P);
  // دخول ثانٍ في اليوم نفسه: لا هدية ولا إشعار
  await P.reload(); await P.waitForSelector('#alias'); await P.click('#enter');
  await P.waitForSelector('#lobby:not(.hidden)', { timeout: 10000 });
  await until(P, () => TOK.w && TOK.started && !TOK.login, null, 10000); await sleep(3500);
  ok(!(await P.$('.sheet.tkpop')) && bal(uidP) === 1004 && gifts(uidP) === '2', 'دخول ثانٍ في اليوم نفسه: لا هدية ولا إشعار');
  // من وافق على نسخة أقدم من البنود (قبل 12 دجنبر 2026): تُعرض عليه ثانية ومعها سبب عرضها، ثم تُسجَّل النسخة الجديدة
  await P.evaluate(async () => { S.p.terms = { v: '2026-11-24', at: '2026-11-25T10:00:00.000Z' }; await Store.set('p:' + S.user.alias, S.p); });
  await P.reload(); await P.waitForSelector('#alias'); await P.click('#enter');
  await P.waitForSelector('#tgate #tgC', { timeout: 10000 });
  const upd = await P.evaluate(() => ({ t: (document.querySelector('#tgate .tgupd') || {}).textContent || '', n: document.querySelectorAll('#tgate li').length }));
  ok(/حدّثنا البنود في 23 دجنبر 2026/.test(upd.t) && /مجتمع القانونيين/.test(upd.t) && /البند 15/.test(upd.t) && /البند 9/.test(upd.t) && upd.n === 4, 'البنود الجديدة تُعرض ثانية لمن وافق على نسخة أقدم، ومعها سبب عرضها (v8.21: «مجتمع القانونيين»)');
  await P.screenshot({ path: OUT + '/v88-terms-upd.png' });
  await acceptTerms(P);
  await P.waitForSelector('#lobby:not(.hidden)', { timeout: 10000 });
  ok(await P.evaluate(() => S.p.terms.v === TERMS_V), 'وبعد الموافقة تُسجَّل النسخة الجديدة');

  /* =================== الجهاز «أندرويد»: إعلان المكافأة مع التحقق الموقَّع =================== */
  const A = await device(browser, 'A', true);
  await A.goto(APP_URL); await A.fill('#alias', 'يونس'); await A.click('#enter');
  await acceptTerms(A);
  const obA = await A.waitForSelector('#onbs', { timeout: 3000 }).catch(() => null); if (obA) await obA.click();
  await A.waitForSelector('.sheet .code', { timeout: 15000 }); await A.click('#rcx');
  await A.waitForSelector('.sheet.tkpop [data-x2]', { timeout: 12000 });
  const uidA = await A.evaluate(() => CS.uid);
  ok(/شاهد وضاعف/.test(await A.textContent('.tkpop [data-x2]')) && /ضاعف هديتك/.test(await A.textContent('.tkpop')) && /شاهد إعلاناً قصيراً حتى آخره/.test(await A.textContent('.tkpop'))
     && !!(await A.$('.tkpop .tkx2 img[src*="tok-s5"]')), 'في أندرويد: «ضاعف هديتك» و«شاهد وضاعف» بإعلان مكافأة');
  await sleep(200); await A.screenshot({ path: OUT + '/v88-gift.png' });
  await A.click('.tkpop [data-x2]');
  const dA = await toastWait(A, /تضاعفت هديتك/, 20000);
  const pr0 = await A.evaluate(() => window.__ad.calls.filter(c => c[0] === 'prepareReward').map(c => c[1]));
  ok(/تضاعفت هديتك/.test(dA) && bal(uidA) === 2000, 'المضاعفة بإعلان المكافأة: 2000 توكن');
  ok(pr0.length === 1 && pr0[0].adId === 'ca-app-pub-3940256099942544/5224354917' && pr0[0].isTesting === true && pr0[0].ssv && pr0[0].ssv.userId === uidA && pr0[0].ssv.customData === 'tok:d',
    'الإعلان التجريبي في النسخة غير الموقَّعة، ومعه التحقق الموقَّع: معرّف المستخدم وtok:d');
  ok(!(await A.evaluate(() => TOK.w.dbl)), 'ولا مضاعفة ثانية للهدية نفسها');
  // الشارة العائمة في الردهة (حيث الإعلانات وحدها)، والمسار
  await A.waitForSelector('#tokfab:not(.hidden)', { timeout: 6000 }); await sleep(800);       // بعد حركة الظهور
  const fab = await A.evaluate(() => { const r = document.querySelector('#tokfab').getBoundingClientRect(), f = document.querySelector('#tfab .tfo').getBoundingClientRect();
    return { right: innerWidth - r.right, b: innerHeight - r.bottom, w: parseFloat(getComputedStyle(document.querySelector('#tokfab')).width), img: !!document.querySelector('#tokfab img[src*="tok-badge"]'), ready: document.querySelector('#tokfab').classList.contains('ready'),
             label: document.querySelector('#tokfab').getAttribute('aria-label'), apart: r.left > f.right }; });
  ok(fab.b < 160 && fab.right < 30 && fab.w >= 60 && fab.img && fab.ready && fab.label === 'عروض التوكن' && fab.apart,
    'شارة «عروض التوكن» أسفل اليمين مقابل فقاعة TAHIRO AI (فوق الشريط الإعلاني)، بنقطة محطة متاحة ' + JSON.stringify(fab));
  await sleep(300); await A.screenshot({ path: OUT + '/v88-lobby.png' });
  await A.click('#tokfab');
  await A.waitForSelector('.sheet.tokp .tkst.next', { timeout: 8000 });
  const path0 = await A.evaluate(() => ({ st: [...document.querySelectorAll('.tkst')].map(b => b.className.replace('tkst ', '')), bal: document.querySelector('.tkbal [data-tokbal]').textContent,
    imgs: [...document.querySelectorAll('.tkst img')].map(i => i.getAttribute('src')), bg: getComputedStyle(document.querySelector('.tkmap')).backgroundImage,
    sub: document.querySelector('.tokp [data-sub]').textContent, day: document.querySelector('.tokp [data-day]').textContent, next: document.querySelector('.tokp [data-next]').textContent,
    pos: [...document.querySelectorAll('.tkst')].map(b => [b.style.left, b.style.top]) }));
  ok(path0.st.join() === 'next,lock,lock,lock,lock' && /^2\s?000$/.test(path0.bal.replace(/ /g, ' ')), 'المسار: خمس محطات، الأولى متاحة والبقية مقفلة، والرصيد 2000');
  ok(path0.imgs.join() === 'img/tok-s1.webp,img/tok-s2.webp,img/tok-s3.webp,img/tok-s4.webp,img/tok-s5.webp' && /tok-path\.webp/.test(path0.bg),
    'صورة المسار المنعرج، وفي كل محطة أيقونتها الدائرية (100 ثم 250 ثم 450 ثم 700 ثم 1000)');
  ok(path0.pos[0][1] === '91.1%' && path0.pos[4][1] === '28.6%', 'المحطات في مواضعها من الصورة (من الأسفل إلى الأعلى)');
  ok(/شاهد إعلاناً قصيراً عند كل محطة/.test(path0.sub) && /ربحت اليوم 0 من 2\s?500 توكن/.test(path0.day.replace(/ /g, ' ')) && /تتجدد المحطات بعد/.test(path0.day)
     && /هدية دخولك التالية/.test(path0.next), 'وصف المسار في أندرويد: إعلان عند كل محطة، وما رُبح اليوم، وموعد التجدد، وموعد الهدية التالية');
  await A.click('.tkst[data-st="3"]', { force: true });
  ok(/تُفتح بعد المحطة 2/.test(await toastText(A)), 'محطة مقفلة: لا تُفتح قبل سابقتها');
  await A.click('.tkst[data-st=\"1\"]', { force: true });
  const gA = await toastWait(A, /حصلت على 100 توكن/, 12000);
  const pr1 = await A.evaluate(() => window.__ad.calls.filter(c => c[0] === 'prepareReward').map(c => c[1]).pop());
  const dayA = await A.evaluate(() => TOK.w.path.day.replace(/-/g, ''));
  ok(/حصلت على 100 توكن/.test(gA) && bal(uidA) === 2100 && pr1.ssv.customData === 'tok:p:1:' + dayA && pr1.ssv.userId === uidA, 'المحطة الأولى بإعلان، ومعه tok:p:1:يوم المحطة للتحقق الموقَّع');
  await until(A, () => document.querySelector('.tkst[data-st="1"]').classList.contains('done'));
  const path1 = await A.evaluate(() => [...document.querySelectorAll('.tkst')].map(b => b.className.replace(/tkst |pop/g, '').trim() + ':' + b.querySelector('.tkb').textContent));
  ok(path1[0] === 'done:✓' && /^wait:\d+$/.test(path1[1]), 'المحطة الأولى «تمّت»، والثانية تنتظر الفاصل بعدّ تنازلي ' + path1.slice(0, 2).join(' '));
  await A.click('.tkst[data-st="2"]', { force: true });
  ok(/تُفتح بعد \d+ ث/.test(await toastText(A)), 'لا تُفتح المحطة التالية قبل الفاصل');
  await sleep(300); await A.screenshot({ path: OUT + '/v88-path-android.png' });
  // التحقق الموقَّع يصل الخادم وحده (التطبيق مغلق مثلاً): المحطة الثانية تُمنح من خادم AdMob، والتطبيق يراها
  sql(`set role service_role; select qt_tok_ssv('${uidA}', 'path', 2, null, 'admob-tx-1');`);
  await A.evaluate(() => tokSync(true));
  await until(A, () => document.querySelector('.tkst[data-st="2"]').classList.contains('done'));
  ok(await A.evaluate(() => document.querySelector('.tkst[data-st="2"]').classList.contains('done')) && bal(uidA) === 2350 && /ad2:250:ssv/.test(ledger(uidA)),
    'المحطة الثانية من التحقق الموقَّع وحده: تظهر «تمّت» والرصيد 2350');
  // لا إعلان متاح (مرتين): يُقال ذلك ولا مكافأة دون إعلان، ولا شيء مكانه؛ ثم إعلان متاح فالمحطة الثالثة
  sql(`update qt_tok_path set last_at = now() - interval '25 seconds' where uid = '${uidA}'`);
  await A.evaluate(() => { tokSync(true); window.__ad.nofill = 2; });
  await until(A, () => document.querySelector('.tkst[data-st="3"]').classList.contains('next'));
  for (const k of [1, 2]) {
    await A.click('.tkst[data-st=\"3\"]', { force: true });
    const nf = await toastWait(A, /لا إعلان متاح/, 8000);
    await sleep(400);
    ok(/لا إعلان متاح الآن/.test(nf) && await A.$$eval('.sheet', x => x.length) === 1 && bal(uidA) === 2350
       && await A.evaluate(() => document.querySelector('.tkst[data-st="3"]').classList.contains('next')), `لا إعلان متاح (المرة ${k}): «حاول بعد قليل»، ولا مكافأة ولا بديل عنها`);
    await A.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
  }
  await A.click('.tkst[data-st=\"3\"]', { force: true });
  const g3 = await toastWait(A, /حصلت على 450 توكن/, 12000);
  ok(/حصلت على 450 توكن/.test(g3) && bal(uidA) === 2800, 'ثم إعلان متاح: المحطة الثالثة +450');
  // إعلان أُغلق قبل آخره: لا مكافأة
  sql(`update qt_tok_path set last_at = now() - interval '25 seconds' where uid = '${uidA}'`);
  await A.evaluate(() => { tokSync(true); window.__ad.finish = false; });
  await until(A, () => document.querySelector('.tkst[data-st="4"]').classList.contains('next'));
  await A.click('.tkst[data-st=\"4\"]', { force: true });
  ok(/لم يكتمل الإعلان/.test(await toastWait(A, /لم يكتمل/, 8000)) && bal(uidA) === 2800, 'إعلان أُغلق قبل آخره: لا مكافأة');
  await A.evaluate(() => { window.__ad.finish = true; });
  await A.evaluate(() => { document.querySelector('.tkhist').open = true; });
  const histA = await A.$$eval('.tkhist .tkrow', x => x.map(r => r.innerText.replace(/\s+/g, ' ')));
  ok(histA.length === 5 && /المحطة 3/.test(histA[0]) && /مضاعفة الهدية/.test(histA[3]) && /هدية الدخول/.test(histA[4]), 'آخر الحركات: المحطات، ومضاعفة الهدية، وهدية الدخول ' + JSON.stringify(histA));
  ok(await noProvider(A), 'لا اسم نموذج ولا مزوّد في الواجهة');
  await closeSheets(A);
  // نفاد الرصيد في أندرويد: موعد الهدية التالية، وزر الإعلان إلى المسار ما بقيت محطة
  await A.evaluate(() => { TOK.emptyAt = 0; tokDepleted({ bal: 3, need: 30, next_gift: 3600 }); });
  const emA = await A.evaluate(() => ({ t: document.querySelector('.sheet.tkout').innerText.replace(/ /g, ' '), go: (document.querySelector('.sheet.tkout [data-go]') || {}).textContent || '' }));
  ok(/هدية دخولك التالية \(1\s?000 توكن\) بعد (1:00:00|59:5\d)/.test(emA.t) && /شاهد إعلاناً قصيراً حتى آخره/.test(emA.t) && /شاهد الإعلان مقابل توكن/.test(emA.go), 'نفاد الرصيد في أندرويد: موعد الهدية التالية، وزر «شاهد الإعلان مقابل توكن» ' + JSON.stringify(emA));
  await sleep(200); await A.screenshot({ path: OUT + '/v88-empty.png' });
  await A.click('.sheet.tkout [data-go]');
  await A.waitForSelector('.sheet.tokp .tkst.next', { timeout: 6000 });
  ok(await A.evaluate(() => !document.querySelector('.sheet.tkout') && !!document.querySelector('.sheet.tokp')), 'ومنها إلى مسار المكافآت');
  await closeSheets(A);
  // محطات اليوم كلها: المسار يقول ذلك، والنافذة لا تعرض زراً لا ينفع، ولا نقطة على الشارة
  sql(`update qt_tok_path set n = 5, last_at = now() - interval '1 minute' where uid = '${uidA}'`);
  await A.evaluate(() => tokSync(true));
  await A.evaluate(() => { TOK.emptyAt = 0; tokDepleted({ bal: 4, need: 30 }); });
  const doneA = await A.evaluate(() => ({ t: document.querySelector('.sheet.tkout').innerText, go: !!document.querySelector('.sheet.tkout [data-go]'), ready: document.querySelector('#tokfab').classList.contains('ready') }));
  ok(/أنهيت محطات اليوم، وتتجدد بعد/.test(doneA.t) && !doneA.go && !doneA.ready, 'محطات اليوم كلها: «أنهيت محطات اليوم» وموعد التجدد، ولا نقطة على الشارة');
  await closeSheets(A);
  await A.evaluate(() => openPath({}));
  await A.waitForSelector('.sheet.tokp .tkst.done', { timeout: 6000 });
  ok(await A.$$eval('.tkst.done', x => x.length) === 5 && /أنهيت محطات اليوم/.test(await A.textContent('.tokp [data-day]')), 'المسار: المحطات الخمس «تمّت»');
  await closeSheets(A);
  // هدية الدخول اليومي في أندرويد (v8.15): لا تصل والتطبيق مفتوح، بل عند تسجيل الدخول؛ وتُضاعَف هي أيضاً بإعلان (كل هدية مرة واحدة)
  sql(`update qt_tok_wallet set gift_at = (qt_tok_day()::timestamp at time zone 'Africa/Casablanca') - interval '1 minute' where uid = '${uidA}'`);
  const b0A = bal(uidA);
  await A.evaluate(() => { TOK.w.nextAt = Date.now() - 1000; TOK.syncAt = 0; return tokSync(true).then(tokGiftSoon); });
  await sleep(1500);
  ok(!(await A.$('.sheet.tkpop')) && bal(uidA) === b0A, 'أندرويد: يوم جديد والتطبيق مفتوح — لا هدية قبل تسجيل الدخول');
  await A.reload(); await A.waitForSelector('#alias'); await A.click('#enter');
  await A.waitForSelector('#lobby:not(.hidden)', { timeout: 10000 });
  await A.waitForSelector('.sheet.tkpop [data-x2]', { timeout: 15000 });
  ok(/هدية الدخول اليومي/.test(await A.textContent('.tkpop')) && bal(uidA) === b0A + 1000, 'تسجيل الدخول: «هدية الدخول اليومي» 1000 توكن، ومعها «شاهد وضاعف»');
  await sleep(1300); await A.screenshot({ path: OUT + '/v89-day-android.png' });
  await A.click('.tkpop [data-x2]');
  const dA2 = await toastWait(A, /تضاعفت هديتك/, 20000);
  const prD = await A.evaluate(() => window.__ad.calls.filter(c => c[0] === 'prepareReward').map(c => c[1]).pop());
  ok(/تضاعفت هديتك/.test(dA2) && bal(uidA) === b0A + 2000 && prD.ssv.customData === 'tok:d', 'وهدية اليوم تضاعفت بإعلان: +2000 في يومها');
  await closeSheets(A);

  // ===== أرقام المؤلف =====
  const st = JSON.parse(sql(`select qt_ai_stats(current_date)`));
  ok(st.tok.gifts >= 4 && st.tok.doubles >= 2 && st.tok.ads >= 3 && st.tok.ssv >= 1 && st.tok.spent > 0, 'أرقام المؤلف: الهدايا (الترحيب واليوم) والمضاعفات والمحطات والتحقق الموقَّع والإنفاق ' + JSON.stringify(st.tok));

  await browser.close();
  console.log(errs.length ? `\n${errs.length} أخطاء:\n` + errs.join('\n') : '\nلا أخطاء');
  process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
