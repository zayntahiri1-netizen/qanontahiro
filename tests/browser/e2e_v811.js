// v8.11 في متصفح حقيقي: مكتبة قرارات محكمة النقض (والمجلس الأعلى قبلها) في التطبيق، وTAHIRO AI يستشهد بها.
// القاعدة كما في e2e_v82: كل الهجرات، والبنك ومكتبة القوانين ومكتبة القرارات كاملة، ودالة qt-ai نفسها في Node ببديل Gemini (ai_mock.js).
// الأداة في الردهة وفي مكتبة النصوص، والغرف والمواضيع، والبحث في الرؤوس ثم في النصوص الكاملة، والبحث بالرقم، والقرار بقاعدته
// ونصه ومصدره، والحفظ، والتنقل، و«اسأل TAHIRO AI عن هذا القرار» وبطاقة القرارات تحت الجواب، واللغات الثلاث، والمقاس الضيق،
// ودون اتصال بعد أول فتح (عامل الخدمة)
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

/* ---------- القاعدة ---------- */
const PSQL = ['-h', PG_HOST, '-p', PG_PORT, '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q'];
const psql = (args, input) => execFileSync('psql', PSQL.concat(args), { encoding: 'utf8', input });
psql(['-f', path.join(ROOT, 'tests', 'sql', 'shim.sql')]);
for (const f of fs.readdirSync(path.join(ROOT, 'supabase', 'migrations')).filter(f => f.endsWith('.sql')).sort())
  psql(['-d', 'qt', '-f', path.join(ROOT, 'supabase', 'migrations', f)]);
for (const f of ['load-kb.py', 'load-corpus.py', 'load-juris.py']) execFileSync('python3', [path.join(ROOT, 'tests', 'fn', f)], { stdio: 'ignore' });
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

/* ---------- TAHIRO AI: الدالة الحقيقية في Node ---------- */
let AIH = null, USERS = null; const GEM = [];
async function loadAI() {
  const T = fs.mkdtempSync(path.join(os.tmpdir(), 'qtai-'));
  fs.copyFileSync(path.join(ROOT, 'tests', 'fn', 'mock-sb-ai.mjs'), path.join(T, 'mock-sb-ai.mjs'));
  fs.writeFileSync(path.join(T, 'fn-ai.mts'), fs.readFileSync(path.join(ROOT, 'supabase', 'functions', 'qt-ai', 'index.ts'), 'utf8')
    .replace('import { createClient } from "npm:@supabase/supabase-js@2";', 'import { createClient } from "./mock-sb-ai.mjs";'));
  const ENV = { GEMINI_API_KEY: 'AQ.e2e-test-key-0123456789', SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'svc', QT_AI_PER_MIN: '1000',
    QT_AI_PER_HOUR: '5000', QT_AI_TTS_PER_MIN: '1000', QT_AI_TIER: 'paid', QT_TOK: 'off' };
  globalThis.Deno = { env: { get: k => ENV[k] }, serve: h => { AIH = h; } };
  require('./ai_mock.js').install(GEM, globalThis.fetch);
  const mod = await import(pathToFileURL(path.join(T, 'mock-sb-ai.mjs')).href);
  USERS = mod.USERS;
  await import(pathToFileURL(path.join(T, 'fn-ai.mts')).href);
}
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
      return r; } } };
}};`;
const MOCK_PN = `(function(){ class PubNub{ constructor(c){ this.ls=[]; } addListener(l){ this.ls.push(l); }
  subscribe(){ setTimeout(()=>this.ls.forEach(l=>l.status&&l.status({category:'PNConnectedCategory'})),5); } unsubscribe(){} unsubscribeAll(){}
  publish(){ return Promise.resolve({}); } async hereNow(){ return { totalOccupancy:1 }; } destroy(){} } window.PubNub=PubNub; })();`;
const MOCK_AB = `window.Ably={ Realtime:class{ constructor(){ this.connection={ on(cb){ setTimeout(()=>cb({current:'connected'}),5); }, close(){}, connect(){} };
  this.channels={ get:()=>({ subscribe:async()=>{} }) }; } close(){} } };`;
const FN = [];
async function device(browser, name, vp = { width: 390, height: 844 }, sw = 'block') {
  const ctx = await browser.newContext({ viewport: vp, locale: 'ar-MA', serviceWorkers: sw });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await ctx.route(/cdn\.jsdelivr\.net\/npm\/@supabase|unpkg\.com\/@supabase/, r => r.fulfill({ contentType: 'application/javascript', body: MOCK_SB }));
  await ctx.route(/pubnub@8\.10\.0/, r => r.fulfill({ contentType: 'application/javascript', body: MOCK_PN }));
  await ctx.route(/cdn\.ably\.com|npm\/ably@2/, r => r.fulfill({ contentType: 'application/javascript', body: MOCK_AB }));
  await ctx.exposeBinding('__sbSignIn', () => { const id = crypto.randomUUID(); sql(`insert into auth.users(id) values ('${id}')`); USERS.set('t-' + id, { id, is_anonymous: true }); return id; });
  await ctx.exposeBinding('__sbRpc', (src, uid, fn, args) => rpc(uid, fn, args));
  await ctx.exposeBinding('__sbFn', async (src, uid, name, body) => {
    if (name === 'qt-pulse') return { data: { ok: true }, error: null };
    FN.push(body);
    const r = await AIH(new Request('https://x/functions/v1/qt-ai', { method: 'POST', headers: { 'content-type': 'application/json', ...(uid ? { authorization: 'Bearer t-' + uid } : {}) }, body: JSON.stringify(body) }));
    const j = await r.json();
    return r.status >= 400 ? { data: null, error: { json: j } } : { data: j, error: null };
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(name + ' pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|net::|ERR_/.test(m.text())) errs.push(name + ' console: ' + m.text()); });
  page.on('dialog', d => d.accept());
  return page;
}
const acceptTerms = async (page, ms = 15000) => { const c = await page.waitForSelector('#tgate #tgC', { timeout: ms }).catch(() => null);
  if (!c) return false; await c.check(); await page.click('#tgY'); await page.waitForSelector('#tgate', { state: 'detached', timeout: 4000 }).catch(() => null); return true; };
const skipOnb = async page => { const b = await page.waitForSelector('#onbs', { timeout: 3000 }).catch(() => null); if (b) await b.click(); };
const enter = async (page, alias) => {
  await page.goto(APP_URL); await page.fill('#alias', alias); await page.click('#enter');
  await acceptTerms(page); await skipOnb(page);
  await page.waitForSelector('.sheet .code', { timeout: 12000 }).catch(() => null); if (await page.$('#rcx')) await page.click('#rcx');
  await sleep(300);
};
const overflow = page => page.evaluate(() => { const v = document.querySelector('#juv'), box = v && v.closest('.sheet') && v.closest('.sheet').firstElementChild;
  return { doc: document.documentElement.scrollWidth - innerWidth, box: box ? box.scrollWidth - box.clientWidth : 0 }; });
const noModelName = async page => !/gemini/i.test(await page.evaluate(() => document.body.innerText));

(async () => {
  await loadAI();
  const J925 = sql(`select id from qt_juris where num = '925' and date = '1982-11-29'`), N = +sql(`select count(*) from qt_juris`);
  const ix = JSON.parse(fs.readFileSync(path.join(ROOT, 'dist', 'app', 'juris', 'index.json'), 'utf8'));
  ok(N > 1000 && ix.rows.length === N && !!J925 && ix.rows.some(r => r[0] === J925), `القرارات نفسها في التطبيق وعلى الخادم (${N} قراراً)`);
  const browser = await chromium.launch();
  const P = await device(browser, 'P');
  await enter(P, 'سلمى');

  // ===== الأداة في الردهة وفي مكتبة النصوص =====
  const tile = await P.$('#tools .tool[data-k="juris"]');
  ok(!!tile && /قرارات محكمة النقض/.test(await tile.textContent()), 'أداة «قرارات محكمة النقض» في الردهة');
  await tile.click();
  await P.waitForSelector('#juv h2', { timeout: 15000 });
  ok(await P.textContent('#juv h2') === 'قرارات محكمة النقض' && /المجلس الأعلى قبلها/.test(await P.textContent('#juv .sub')) && /\d/.test(await P.textContent('#juv .sub')),
     'الصفحة الأولى: العنوان وعدد القرارات، ومحكمة النقض والمجلس الأعلى قبلها');
  const chips = await P.$$eval('#juv .jchips [data-ch]', x => x.map(b => b.dataset.ch));
  ok(['civil', 'family', 'commercial', 'admin', 'social', 'criminal'].every(k => chips.includes(k)) && chips.includes('*'), 'الغرف كلها، و«كل القرارات»');
  const tps = (await P.$$('#juv [data-tp]')).length;
  ok(tps >= 20 && tps === ix.topics.length, `المواضيع (${tps})`);
  ok(/حُجبت فيها أسماء الأشخاص/.test(await P.textContent('#juv .disc')) && /المرجع الرسمي/.test(await P.textContent('#juv .disc')), 'تنبيه: مأخوذة من مجموعات منشورة، وحُجبت الأسماء، والمرجع الرسمي');
  await P.screenshot({ path: OUT + '/v811-home.png' });
  ok((await overflow(P)).box <= 1 && (await overflow(P)).doc <= 1, 'لا تمرير أفقي في الصفحة الأولى');

  // ===== البحث في الرؤوس، ثم في النصوص الكاملة =====
  await P.fill('#juq', 'تقادم الطرد التعسفي'); await P.press('#juq', 'Enter');
  await P.waitForSelector('#jur [data-ju], #jur .empty', { timeout: 5000 });
  const nh = (await P.$$('#jur [data-l] [data-ju]')).length;
  ok(nh > 0 && /يطابق بحثك|قرارات قريبة/.test(await P.textContent('#jur')) && (await P.$$('#jur mark')).length > 0, `البحث في رؤوس القرارات وقواعدها (${nh})، والكلمات مظللة`);
  await P.click('#jur [data-full]');
  await P.waitForSelector('#jur [data-l2] [data-ju], #jur [data-fl] .empty', { timeout: 30000 });
  const nf = (await P.$$('#jur [data-l2] [data-ju]')).length;
  ok(nf > 0 && /من النصوص الكاملة/.test(await P.textContent('#jur [data-fl]')), `البحث في النصوص الكاملة (${nf})`);
  await P.fill('#juq', 'وصفة حلوى الشباكية'); await P.press('#juq', 'Enter'); await sleep(200);
  ok(/لا قرار يطابق بحثك/.test(await P.textContent('#jur')), 'لا شيء لبحث خارج الموضوع');

  // ===== بالرقم: «821/1» و«1/821» =====
  await P.fill('#juq', '821/1'); await P.press('#juq', 'Enter'); await sleep(200);
  const n1 = await P.$$eval('#jur [data-ju] b', x => x.map(e => e.textContent));
  ok(n1.length >= 1 && n1[0] === 'القرار عدد 821/1', 'البحث برقم القرار');
  await P.fill('#juq', '925'); await P.press('#juq', 'Enter'); await sleep(200);
  const ids925 = await P.$$eval('#jur [data-ju]', x => x.map(e => e.dataset.ju));
  ok(ids925.includes(J925), 'وقرار المجلس الأعلى عدد 925 (1982) في النتائج');

  // ===== القرار: رأسه وقاعدته ونصه ومصدره =====
  await P.click(`#jur [data-ju="${J925}"]`);
  await P.waitForSelector('#juv .jmeta', { timeout: 8000 });
  const meta = await P.textContent('#juv .jmeta');
  ok(await P.textContent('#juv h2') === 'القرار عدد 925' && /المجلس الأعلى/.test(meta) && /1982/.test(meta) && /الغرفة الاجتماعية/.test(meta),
     'رأس القرار: الرقم والمحكمة (المجلس الأعلى قبل 2011) والتاريخ والغرفة');
  ok(!!(await P.$('#juv .jpr')) && /تتقادم/.test(await P.textContent('#juv .jpr')), 'القاعدة');
  const src = await P.textContent('#juv .jsrc');
  ok(/المصدر/.test(src) && src.length > 20, 'المصدر تحت القرار: ' + src.replace(/\s+/g, ' ').slice(0, 120));
  ok(!/السيد\s+[^\s]+\s+[^\s]+\s+(?:ضد|بن)/.test(await P.textContent('#juv')), 'لا أسماء أشخاص ظاهرة');
  await P.screenshot({ path: OUT + '/v811-one.png' });
  // الحفظ
  await P.click('#juv [data-fav]'); await sleep(150);
  ok(await P.getAttribute('#juv [data-fav]', 'aria-pressed') === 'true' && await P.evaluate(id => !!(S.p.juFav || {})[id], J925), 'حفظ القرار');
  // نسخ
  await P.evaluate(() => { window.__copied = ''; navigator.clipboard.writeText = s => { window.__copied = s; return Promise.resolve(); }; });
  await P.click('#juv [data-x="copy"]'); await sleep(150);
  const cp = await P.evaluate(() => window.__copied);
  ok(/المجلس الأعلى — القرار عدد 925/.test(cp) && /المصدر/.test(cp), 'النسخ: رأس القرار وقاعدته ومصدره');
  // الرجوع: البحث كما كان، والمحفوظ في الصفحة الأولى
  await P.click('#juv [data-bk]'); await sleep(250);
  ok(await P.inputValue('#juq') === '925' && (await P.$$('#jufav [data-ju]')).length === 1, 'الرجوع إلى البحث نفسه، و«المحفوظة» في الصفحة الأولى');

  // ===== الغرفة: 60 ثم «المزيد»، والتنقل بين القرارات =====
  await P.click('#juv .jchips [data-ch="civil"]'); await P.waitForSelector('#juv [data-l] [data-ju]');
  const c0 = (await P.$$('#juv [data-l] [data-ju]')).length;
  ok(c0 === 60 && !!(await P.$('#juv [data-more]')) && /الغرفة المدنية/.test(await P.textContent('#juv h2')), 'الغرفة المدنية: 60 قراراً ثم «المزيد»');
  await P.click('#juv [data-more]'); await sleep(150);
  ok((await P.$$('#juv [data-l] [data-ju]')).length > 60, 'و«المزيد» يضيف التالية');
  const d1 = await P.$$eval('#juv [data-l] [data-ju] small', x => x.slice(0, 3).map(e => e.textContent));
  await P.click('#juv [data-l] [data-ju]'); await P.waitForSelector('#juv .jmeta');
  const h1 = await P.textContent('#juv h2');
  await P.click('#juv [data-nav]:not([disabled]):last-child'); await sleep(250);
  ok(await P.textContent('#juv h2') !== h1 && !!(await P.$('#juv .jmeta')), 'السابق والتالي في القائمة نفسها (' + d1[0] + ')');
  await P.click('#juv [data-bk]'); await sleep(150); await P.click('#juv [data-bk]'); await sleep(150);
  // الموضوع
  await P.click('#juv [data-tp]'); await P.waitForSelector('#juv [data-l] [data-ju]');
  ok((await P.$$('#juv [data-l] [data-ju]')).length > 0, 'قرارات موضوع واحد');
  await P.keyboard.press('Escape'); await sleep(250);

  // ===== من مكتبة النصوص =====
  await P.evaluate(() => openTexts()); await P.waitForSelector('[data-juris]', { timeout: 10000 });
  ok(/قرارات محكمة النقض/.test(await P.textContent('[data-juris]')), 'رابط «قرارات محكمة النقض» في مكتبة النصوص');
  await P.click('[data-juris]'); await P.waitForSelector('#juv h2', { timeout: 8000 });
  ok(await P.textContent('#juv h2') === 'قرارات محكمة النقض', 'يفتح مكتبة القرارات');
  await P.evaluate(() => document.querySelectorAll('.sheet').forEach(s => s.remove())); await sleep(200);

  // ===== اسأل TAHIRO AI عن هذا القرار، وبطاقة القرارات تحت الجواب =====
  await P.evaluate(id => openJuris(id), J925); await P.waitForSelector('#juv [data-x="ask"]', { timeout: 8000 });
  await P.click('#juv [data-x="ask"]');
  await P.waitForSelector('.sheet [data-y]', { timeout: 5000 }); await P.click('.sheet [data-y]');
  await P.waitForSelector('#taiQ', { timeout: 8000 });
  const q = await P.inputValue('#taiQ');
  ok(/اشرح لي قرار المجلس الأعلى عدد 925 الصادر بتاريخ 29 .+ 1982/.test(q), 'السؤال جاهز في الدردشة: ' + q.slice(0, 70));
  const f0 = FN.length;
  await P.click('[data-tsend]');
  await P.waitForSelector('#taiList .aiCard.tjur [data-juo]', { timeout: 20000 }).catch(() => null);
  const sent = FN.slice(f0).find(b => b.kind === 'chat');
  ok(!!sent && sent.q === q, 'يُرسل السؤال كما هو إلى TAHIRO AI');
  const ixt = (GEM.filter(c => c.url.endsWith('/interactions') && !c.body.response_format && !(c.body.tools || []).length).pop() || { body: {} }).body;
  const prompt = (ixt.input || []).map(st => (st.content || []).map(x => x.text || '').join('')).join('\n');
  ok(prompt.includes(`[ju:${J925}]`) && /قرارات محكمة النقض من مكتبة التطبيق/.test(prompt), 'القرار المسؤول عنه مرفق بالطلب بمفتاحه');
  const juo = await P.$$eval('#taiList .aiCard.tjur [data-juo]', x => x.map(b => b.dataset.juo));
  ok(juo[0] === J925 && /قرارات من مكتبة التطبيق/.test(await P.textContent('#taiList .aiCard.tjur')), 'بطاقة «قرارات من مكتبة التطبيق» تحت الجواب، وأولها القرار نفسه');
  const chip = await P.$(`#taiList [data-artk="ju:${J925}"]`);
  ok(!!chip && (await chip.textContent()) === 'القرار عدد 925', 'والاستشهاد في نص الجواب زر باسم القرار');
  ok(!(await P.$('#taiList .kx')), 'لا استشهاد معلَّم في الجواب');
  await P.screenshot({ path: OUT + '/v811-chat.png' });
  // القرار يُفتح فوق الدردشة (والرجوع إليها بإغلاقه)، كما تُفتح المادة من مكتبة النصوص
  const TOP = '#sheets > .sheet:last-child';
  const nS = await P.$$eval('#sheets > .sheet', x => x.length);
  await P.click(`#taiList .aiCard.tjur [data-juo="${J925}"]`);
  await P.waitForSelector(`${TOP} #juv .jmeta`, { timeout: 8000 });
  ok(await P.textContent(`${TOP} #juv h2`) === 'القرار عدد 925' && await P.$$eval('#sheets > .sheet', x => x.length) === nS + 1, 'زر البطاقة يفتح القرار في المكتبة فوق الدردشة');
  await P.click(`${TOP} [data-bk]`); await sleep(200);
  ok(await P.$$eval('#sheets > .sheet', x => x.length) === nS && !!(await P.$(`${TOP} #taiList`)), 'والرجوع منه إلى الدردشة');
  await P.click(`#taiList [data-artk="ju:${J925}"]`); await P.waitForSelector(`${TOP} #juv .jmeta`, { timeout: 8000 });
  ok(await P.textContent(`${TOP} #juv h2`) === 'القرار عدد 925', 'وزر الاستشهاد في النص كذلك');
  ok(await noModelName(P), 'لا ذكر لاسم النموذج');
  await P.evaluate(() => document.querySelectorAll('.sheet').forEach(s => s.remove())); await sleep(200);

  // ===== اللغات الثلاث =====
  // v8.25.1: اسم الأداة تحت قرصها مختصر بالفرنسية والإنجليزية (TT)، والعنوان في الشاشة كاملاً (T)
  for (const [lg, T, CH, NUM, ASK, TT] of [['fr', 'Arrêts de la Cour de cassation', 'Chambre sociale', 'Arrêt n° 925', /l’arrêt de la Cour suprême n° 925 du 29 novembre 1982/, 'Arrêts de cassation'],
                                       ['en', 'Court of Cassation rulings', 'Social chamber', 'Ruling no. 925', /ruling no\. 925 of the Supreme Court dated 29 November 1982/, 'Cassation rulings']]) {
    await P.evaluate(l => { S.lang = l; paintLobby(); }, lg);
    await sleep(200);
    ok(await P.$eval('#tools .tool[data-k="juris"]', e => e.textContent.trim()) === TT, `${lg}: الأداة «${TT}»`);
    await P.click('#tools .tool[data-k="juris"]'); await P.waitForSelector('#juv h2');
    ok(await P.textContent('#juv h2') === T && (await P.$$eval('#juv .jchips [data-ch]', x => x.map(b => b.textContent))).some(s => s.startsWith(CH)), `${lg}: العنوان والغرف (${CH})`);
    await P.evaluate(() => document.querySelectorAll('.sheet').forEach(s => s.remove())); await sleep(150);
    await P.evaluate(id => openJuris(id), J925); await P.waitForSelector('#juv .jmeta');
    ok(await P.textContent('#juv h2') === NUM, `${lg}: «${NUM}»`);
    await P.click('#juv [data-x="ask"]'); await P.waitForSelector('#taiQ', { timeout: 8000 });
    ok(ASK.test(await P.inputValue('#taiQ')), `${lg}: سؤال TAHIRO AI بلغة التطبيق`);
    await P.evaluate(() => document.querySelectorAll('.sheet').forEach(s => s.remove())); await sleep(150);
  }
  await P.evaluate(() => { S.lang = 'ar'; paintLobby(); });

  // ===== المقاس الضيق (280px) =====
  const Z = await device(browser, 'Z', { width: 280, height: 640 });
  await enter(Z, 'ريم');
  await Z.click('#tools .tool[data-k="juris"]'); await Z.waitForSelector('#juv h2', { timeout: 15000 });
  let o = await overflow(Z);
  ok(o.doc <= 1 && o.box <= 1, '280px: الصفحة الأولى دون تمرير أفقي ' + JSON.stringify(o));
  await Z.evaluate(id => openJuris(id), J925); await Z.waitForSelector('#juv .jmeta');
  o = await overflow(Z);
  ok(o.doc <= 1 && o.box <= 1, '280px: القرار دون تمرير أفقي ' + JSON.stringify(o));
  await Z.screenshot({ path: OUT + '/v811-280.png' });

  // ===== دون اتصال بعد أول فتح (عامل الخدمة) =====
  const W = await device(browser, 'W', { width: 390, height: 844 }, 'allow');
  await enter(W, 'هدى');
  await W.evaluate(() => navigator.serviceWorker && navigator.serviceWorker.ready.then(() => true));
  await sleep(1500);
  const inCache = u => W.evaluate(async u => { for (const k of await caches.keys()) if (await (await caches.open(k)).match(u)) return true; return false; }, u);
  ok(await W.evaluate(() => !!navigator.serviceWorker.controller) && await inCache('./juris/index.json'), 'فهرس القرارات في ذاكرة عامل الخدمة منذ التثبيت');
  await W.evaluate(id => openJuris(id), J925); await W.waitForSelector('#juv .jmeta', { timeout: 15000 });
  const part = await W.evaluate(id => JU.idx.byId[id].c, J925);
  ok(await inCache(`./juris/c${part}.json`), 'وجزء القرار يُخزَّن عند أول فتح');
  await W.evaluate(() => document.querySelectorAll('.sheet').forEach(s => s.remove()));
  await W.context().setOffline(true);
  await W.evaluate(() => { JU.idx = null; JU.parts = {}; });     // كما بعد إعادة التشغيل: لا شيء في الذاكرة
  await W.evaluate(id => openJuris(id), J925);
  await W.waitForSelector('#juv .jmeta, #juv [data-rt]', { timeout: 15000 });
  ok(!!(await W.$('#juv .jpr')) && await W.textContent('#juv h2') === 'القرار عدد 925', 'دون اتصال: القرار الذي فُتح مرة يُقرأ بقاعدته ونصه');
  await W.evaluate(() => document.querySelectorAll('.sheet').forEach(s => s.remove()));
  await W.evaluate(() => openJuris()); await W.waitForSelector('#juq', { timeout: 8000 });
  await W.fill('#juq', 'الشفعة'); await W.press('#juq', 'Enter'); await sleep(200);
  ok((await W.$$('#jur [data-ju]')).length > 0, 'ودون اتصال: البحث في رؤوس القرارات وقواعدها');
  const other = await W.evaluate(p => JU.idx.list.find(r => r.c !== p).id, part);
  await W.evaluate(() => document.querySelectorAll('.sheet').forEach(s => s.remove()));
  await W.evaluate(id => openJuris(id), other);
  await W.waitForSelector('#juv .jmeta, #juv [data-rt]', { timeout: 15000 });
  ok(!!(await W.$('#juv [data-rt]')) && /تحقق من الاتصال/.test(await W.textContent('#juv')), 'وقرار لم يُفتح قط: «تحقق من الاتصال» وزر إعادة المحاولة، دون عطل');
  await W.context().setOffline(false);
  await W.click('#juv [data-rt]');
  await W.waitForSelector('#juv .jmeta', { timeout: 15000 });
  ok(!!(await W.$('#juv .jmeta')), 'وإعادة المحاولة بعد عودة الاتصال تفتحه');

  // ===== قبل الدخول (أو حين يتعذر استرجاع الحساب): القرار يُقرأ، دون زر الحفظ =====
  const G = await device(browser, 'G');
  await G.goto(APP_URL); await sleep(600);
  await G.evaluate(id => openJuris(id), J925); await G.waitForSelector('#juv .jmeta', { timeout: 15000 });
  ok(!(await G.$('#juv [data-fav]')) && !!(await G.$('#juv .jpr')), 'قبل الدخول: القرار يُقرأ دون زر الحفظ، ولا عطل');

  console.log(errs.length ? errs.join('\n') : 'لا أخطاء في الصفحة ✓ — مكتبة قرارات محكمة النقض v8.11');
  await browser.close();
  process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('FAIL:', e); process.exit(1); });
