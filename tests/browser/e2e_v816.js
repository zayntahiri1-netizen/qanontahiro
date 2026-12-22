// v8.16 في متصفح حقيقي، على Postgres حقيقي بكل الهجرات، وبناقل PubNub بين الأجهزة كما في e2e_cloud.js:
//   1) غرفة التحدي: من أنشأ الرمز ومن أدخله (أو لصق رسالة الدعوة كلها، أو فتح رابطها) ينتظرون فيها ويرى كلٌّ منهم الآخرين،
//      ومن يضغط «ابدأ التحدي» ينقلهم جميعاً (ثلاثة هنا) إلى الأسئلة نفسها بعدٍّ تنازلي واحد؛ ومن يدخل الرمز والعدّ جارٍ ينضم
//      إليه؛ ومن يأتي بعد البدء يلحق بهم فوراً ويرونه؛ ونسخة قديمة تلعب بإدخال الرمز وحده فيراها المنتظرون «تلعب»؛ وإغلاق
//      النافذة يُخرج من الغرفة؛ ودون PubNub يبدأ كلٌّ وحده كما كان؛ وترتيب الرمز يجمعهم كلهم.
//   2) «ادعُ صديقاً»: رمز الدعوة ورابطه في النافذة ورسالة المشاركة؛ وصديق يفتح الرابط قبل الدخول (‎/app/#ref=…) فتذكره شاشة الدخول
//      ثم يُستعمل بعد الدخول (500 له و500 للداعي، ونافذتاهما)؛ وصديق يدخل الرمز في شاشة الدخول؛ وأرقام الداعي؛ ولا خانة لمن استعمل
//      رمزاً أو لحساب قديم، والرسائل لرمز غير موجود أو للرمز نفسه، والحركتان في سجل المحفظة؛ وقائمة «المزيد» وبلاطة الردهة.
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const path = require('path'), os = require('os'), fs = require('fs');
const ROOT = path.resolve(__dirname, '..', '..');
const OUT = process.env.QT_SHOTS || path.join(os.tmpdir(), 'qt-shots'); fs.mkdirSync(OUT, { recursive: true });
const PG_HOST = process.env.QT_PG_HOST || '/var/lib/postgresql', PG_PORT = process.env.QT_PG_PORT || '5439';
const APP_URL = process.env.QT_APP_URL || 'http://localhost:8765/index.html';
const errs = [];
const ok = (c, m) => { if (!c) { errs.push('FAIL: ' + m); console.log('✗', m); } else console.log('✓', m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- القاعدة ---------- */
const PSQL = ['-h', PG_HOST, '-p', PG_PORT, '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q'];
const psql = (args) => execFileSync('psql', PSQL.concat(args), { encoding: 'utf8' });
psql(['-f', path.join(ROOT, 'tests', 'sql', 'shim.sql')]);
for (const f of fs.readdirSync(path.join(ROOT, 'supabase', 'migrations')).filter(f => f.endsWith('.sql')).sort())
  psql(['-d', 'qt', '-f', path.join(ROOT, 'supabase', 'migrations', f)]);
const sql = q => psql(['-d', 'qt', '-At', '-c', q]).trim();
const dq = s => { const tag = '$q' + crypto.randomBytes(4).toString('hex') + '$'; return tag + s + tag; };
const lit = v => v == null ? 'null' : typeof v === 'number' ? String(v) : typeof v === 'boolean' ? String(v)
  : typeof v === 'object' ? dq(JSON.stringify(v)) + '::jsonb' : dq(String(v));
const TABLE = new Set(['qt_board', 'qt_duel_board', 'qt_board_branch']), VOID = new Set(['qt_daily_answer', 'qt_duel_result', 'qt_report', 'qt_tok_seen', 'qt_ref_seen']);
const CALLS = [];
function rpc(uid, fn, args) {
  CALLS.push(fn);
  const named = Object.entries(args || {}).map(([k, v]) => `${k} => ${lit(v)}`).join(', ');
  const who = uid ? `set role authenticated; select set_config('request.jwt.claims', '{"sub":"${uid}","role":"authenticated"}', false);`
                  : `set role anon; select set_config('request.jwt.claims', '{"role":"anon"}', false);`;
  const body = TABLE.has(fn) ? `select coalesce(jsonb_agg(t), '[]'::jsonb) from public.${fn}(${named}) t;`
             : VOID.has(fn) ? `select public.${fn}(${named}); select 'null';` : `select to_jsonb(public.${fn}(${named}));`;
  try {
    const out = sql(who + body).split('\n').pop();
    return { data: out === '' ? null : JSON.parse(out), error: null };
  } catch (e) { return { data: null, error: { message: String(e.stderr || e.message).split('\n').find(l => /ERROR/.test(l)) || 'sql error' } }; }
}
const uidOf = alias => sql(`select owner from qt_profiles where alias = ${dq(alias)}`);
const bal = uid => +sql(`select bal from qt_tok_wallet where uid = '${uid}'`);

/* ---------- حزم بديلة (كما في e2e_cloud.js) ---------- */
const MOCK_SB = `window.supabase={createClient(url,key,o){
  const st=o.auth.storage, K=o.auth.storageKey;
  const sess=async()=>{ const raw=await st.getItem(K); return raw?JSON.parse(raw):null; };
  const uid=async()=>{ const s=await sess(); return s&&s.user&&s.user.id||null; };
  return { auth:{ async getSession(){ return { data:{ session:await sess() }, error:null }; },
                  async signInAnonymously(){ const id=await window.__sbSignIn(); const s={ access_token:'t-'+id, user:{ id, is_anonymous:true } };
                    await st.setItem(K, JSON.stringify(s)); return { data:{ session:s, user:s.user }, error:null }; },
                  async signOut(){ await st.removeItem(K); return { error:null }; } },
           rpc(fn,args){ return (async()=>window.__sbRpc(await uid(), fn, args||{}))(); },
           functions:{ invoke:async(name,o)=>window.__sbFn(await uid(), name, o&&o.body) } };
}};`;
const MOCK_PN = `(function(){ class PubNub{
  constructor(c){ this.uuid=c.userId; this.ls=[]; this.subs=new Set(); window.__pnInst=this; }
  addListener(l){ this.ls.push(l); }
  subscribe({channels,withPresence}){ const add=channels.filter(c=>!this.subs.has(c)); channels.forEach(c=>this.subs.add(c));
    window.__pnBus('sub', this.uuid, add, null); setTimeout(()=>this.emit('status',{category:'PNConnectedCategory'}),5); }
  unsubscribe({channels}){ channels.forEach(c=>this.subs.delete(c)); window.__pnBus('unsub', this.uuid, channels, null); }
  unsubscribeAll(){ const ch=[...this.subs]; this.subs.clear(); window.__pnBus('unsub', this.uuid, ch, null); }
  publish({channel,message}){ return window.__pnBus('pub', this.uuid, [channel], message); }
  async hereNow({channels}){ const n=await window.__pnBus('here', this.uuid, channels, null); return { totalOccupancy:n, totalChannels:1, channels:{} }; }
  destroy(){ this.unsubscribeAll(); }
  emit(k,e){ this.ls.forEach(l=>l[k]&&l[k](e)); } }
  window.PubNub=PubNub;
  window.__pnDeliver=(k,e)=>{ const p=window.__pnInst; if(p && p.subs.has(e.channel)) p.emit(k,e); };
})();`;
const MOCK_AB = `window.Ably={ Realtime:class{ constructor(o){ this.connection={ on(cb){ setTimeout(()=>cb({current:'connected'}),5); }, close(){}, connect(){} };
  this.channels={ get:()=>({ subscribe:async()=>{} }) }; } close(){} } };`;
// المشاركة: يُلتقط النص بدل لوح المشاركة
const SHARE = `(() => { window.__shared = []; try { Object.defineProperty(navigator, 'share', { configurable: true, value: async d => { window.__shared.push(d && d.text); } }); } catch (e) {} })();`;

/* ---------- ناقل PubNub بين الصفحات ---------- */
const PAGES = new Set(), PN_SUBS = new Map();
const occ = ch => (PN_SUBS.get(ch) || new Set()).size;
async function deliver(kind, ev) { for (const p of PAGES) { try { await p.evaluate(([k, e]) => window.__pnDeliver && window.__pnDeliver(k, e), [kind, ev]); } catch (e) {} } }
async function setup(ctx, o) {
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await ctx.route(/gstatic\.com\/firebasejs/, r => r.abort());
  await ctx.route(/cdn\.jsdelivr\.net\/npm\/@supabase|unpkg\.com\/@supabase/, r => r.fulfill({ contentType: 'application/javascript', body: MOCK_SB }));
  if (o.pn === false) await ctx.route(/pubnub/, r => r.abort());
  else await ctx.route(/pubnub@8\.10\.0/, r => r.fulfill({ contentType: 'application/javascript', body: MOCK_PN }));
  await ctx.route(/cdn\.ably\.com|npm\/ably@2/, r => r.fulfill({ contentType: 'application/javascript', body: MOCK_AB }));
  await ctx.addInitScript(SHARE);
  await ctx.exposeBinding('__sbSignIn', () => { const id = crypto.randomUUID(); sql(`insert into auth.users(id) values ('${id}')`); return id; });
  await ctx.exposeBinding('__sbRpc', (src, uid, fn, args) => rpc(uid, fn, args));
  // TAHIRO AI: يُسأل أول الجلسة هل المحفظة مفعّلة (مفعّلة لأجهزة الدعوة، ومعطلة لأجهزة الغرفة كي لا تقطعها نوافذ الهدايا)
  await ctx.exposeBinding('__sbFn', async (src, uid, name, body) => {
    if (name === 'qt-ai' && body && body.kind === 'quota') return { data: { ok: true, kind: 'quota', tokens: !!o.tokens, ready: true }, error: null };
    if (name === 'qt-pulse') return { data: { ok: true }, error: null };
    return { data: null, error: { message: 'bad fn' } };
  });
  await ctx.exposeBinding('__pnBus', async (src, kind, uuid, channels, msg) => {
    if (kind === 'here') return channels.reduce((s, c) => s + occ(c), 0);
    for (const ch of channels) {
      if (kind === 'sub') { if (!PN_SUBS.has(ch)) PN_SUBS.set(ch, new Set()); PN_SUBS.get(ch).add(uuid);
        await deliver('presence', { channel: ch, action: 'join', uuid, occupancy: occ(ch) }); }
      if (kind === 'unsub') { (PN_SUBS.get(ch) || new Set()).delete(uuid);
        await deliver('presence', { channel: ch, action: 'leave', uuid, occupancy: occ(ch) }); }
      if (kind === 'pub') { await deliver('message', { channel: ch, message: msg, publisher: uuid }); return { timetoken: Date.now() }; }
    }
    return null;
  });
}
async function device(browser, name, o = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-MA', serviceWorkers: 'block' });
  await setup(ctx, o);
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(name + ' pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|net::|ERR_|gstatic|pubnub/i.test(m.text())) errs.push(name + ' console: ' + m.text()); });
  page.on('dialog', d => d.accept());
  PAGES.add(page);
  return page;
}
const acceptTerms = async (page, ms = 15000) => { const c = await page.waitForSelector('#tgate #tgC', { timeout: ms }).catch(() => null);
  if (!c) return false; await c.check(); await page.click('#tgY'); await page.waitForSelector('#tgate', { state: 'detached', timeout: 4000 }).catch(() => null); return true; };
// الدخول: البنود، فالجولة التعريفية، فرمز الاسترجاع
async function login(page, alias) {
  await page.waitForSelector('#alias');
  await page.fill('#alias', alias);
  await page.click('#enter');
  await acceptTerms(page);
  await page.waitForSelector('#lobby:not(.hidden)');
  const onb = await page.waitForSelector('#onbs', { timeout: 4000 }).catch(() => null); if (onb) await onb.click();
  const rc = await page.waitForSelector('#rcx', { timeout: 12000 }).catch(() => null); if (rc) await rc.click();
}
async function enter(page, alias) { await page.goto(APP_URL); await login(page, alias); }
const until = (page, fn, arg, ms = 8000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true).catch(() => false);
const toastText = page => page.waitForSelector('.toast', { timeout: 6000 }).then(e => e.textContent()).catch(() => '');
const answerN = async (page, n) => { for (let i = 0; i < n; i++) { await page.click('#opts .opt[data-i="0"]'); await page.click('#go');
  if (await page.$('#verdict .vhead')) { await page.click('#go'); } } };
const closeAll = page => page.evaluate(() => document.querySelectorAll('#sheets .sheet').forEach(x => x.remove()));
const roomText = (page, k) => page.evaluate(k => { const el = document.querySelector(`.sheet.duelsh [data-room="${k}"]`); return el && !el.classList.contains('hidden') ? el.textContent : ''; }, k);
// نوافذ الهدايا (هدية الترحيب ثم الدعوة، بأي ترتيب): عناوينها حتى يظهر المطلوب
async function popups(page, want, ms = 15000) {
  const seen = [], end = Date.now() + ms;
  while (Date.now() < end) {
    const h = await page.$('.sheet.tkpop');
    if (h) {
      const t = (await h.textContent()).replace(/\s+/g, ' ');
      seen.push(t);
      const b = await h.$('[data-ok]'); if (b) await b.click(); else await page.evaluate(() => document.querySelectorAll('.sheet.tkpop').forEach(x => x.remove()));
      if (want.test(t)) return seen;
    }
    await sleep(250);
  }
  return seen;
}

(async () => {
  const browser = await chromium.launch();

  /* ===================== 1) غرفة التحدي ===================== */
  const A = await device(browser, 'A'), B = await device(browser, 'B'), C = await device(browser, 'C'), D = await device(browser, 'D');
  await enter(A, 'هند'); await enter(B, 'بلال'); await enter(C, 'كريم'); await enter(D, 'دنيا');
  for (const p of [A, B, C, D]) await until(p, () => CS.pn && CS.pn.st === 'ok', null, 8000);
  ok(await A.evaluate(() => CS.pn.st === 'ok'), 'PubNub متصل على الأجهزة الأربعة');

  // المنشئ ينتظر في الغرفة
  await A.evaluate(() => openDuel());
  await A.click('.sheet.duelsh #dmk');
  const code = await A.evaluate(() => LIVE.room && LIVE.room.code);
  ok(/^QT-/.test(code || '') && await A.evaluate(() => LIVE.room.st === 'wait' && LIVE.room.host), 'إنشاء الرمز يُدخل المنشئ غرفته منتظراً');
  ok(/أنت · المنشئ/.test(await roomText(A, 'host')) && /ابقَ هنا/.test(await roomText(A, 'host')), 'لوحة الغرفة: «أنت · المنشئ»، و«شارك الرمز وابقَ هنا…»');
  // صديق يكتب الرمز: يرى المنشئ، والمنشئ يراه
  await B.evaluate(() => openDuel());
  await B.fill('.sheet.duelsh #dcode', code);
  ok(await until(B, () => /المنشئ · ينتظر/.test((document.querySelector('.sheet.duelsh [data-room="join"]') || {}).textContent || '')),
     'من يدخل الرمز يرى المنشئ ينتظر في الغرفة');
  ok(await until(A, () => /بلال/.test((document.querySelector('.sheet.duelsh [data-room="host"]') || {}).textContent || '')), 'والمنشئ يراه يصل');
  // صديق ثالث يلصق رسالة الدعوة كلها (بالرابط): الرمز منها، والغرفة بثلاثة
  const msg = await A.evaluate(c => t('duelInvite').replace('{c}', c) + duelLinkLine(c), code);
  await C.evaluate(() => openDuel());
  await C.fill('.sheet.duelsh #dcode', msg);
  ok(await until(C, () => roomOthers().filter(r => stOf(r) === 'wait').length === 2), 'لصق رسالة الدعوة كلها يكفي: الرمز منها، وفي الغرفة اثنان غيره');
  ok(await until(A, () => /3 في الغرفة/.test(document.querySelector('.sheet.duelsh [data-room="host"]').textContent)), 'المنشئ يرى «3 في الغرفة»');
  ok(/من يضغط «ابدأ التحدي» ينقل كل من في الغرفة/.test(await roomText(B, 'join')), 'والتلميح: من يضغط «ابدأ التحدي» ينقل الجميع');
  await A.screenshot({ path: OUT + '/v816-room-host.png' });
  await C.screenshot({ path: OUT + '/v816-room-guest.png' });

  // الصديق يضغط «ابدأ التحدي»: عدٌّ تنازلي واحد عند الثلاثة، ثم الأسئلة نفسها معاً
  const t0 = Date.now();
  await B.click('.sheet.duelsh #dplay');
  ok(await until(A, () => !!document.querySelector('.sheet.duelsh .dcd:not(.hidden) .dcn'), null, 2500)
     && await until(C, () => !!document.querySelector('.sheet.duelsh .dcd:not(.hidden) .dcn'), null, 2500),
     'ضغطة الصديق: العدّ التنازلي يظهر عند المنشئ والصديق الآخر تلقائياً');
  ok(/يبدأ التحدي معاً/.test(await A.textContent('.sheet.duelsh .dcd')) && /بلال/.test(await A.textContent('.sheet.duelsh .dcd'))
     && /كريم/.test(await A.textContent('.sheet.duelsh .dcd')), 'شاشة العدّ: «يبدأ التحدي معاً» ومن ينتقلون معه');
  await A.screenshot({ path: OUT + '/v816-countdown.png' });
  for (const p of [A, B, C]) await until(p, c => !!(S.sess && S.sess.code === c), code, 7000);
  const st = await Promise.all([A, B, C].map(p => p.evaluate(c => S.sess && S.sess.code === c ? S.sess.t0 : 0, code)));
  ok(st.every(Boolean), 'الثلاثة في التحدي نفسه (الرمز نفسه)');
  ok(Math.max(...st) - Math.min(...st) < 1500, `بدؤوا معاً: الفارق ${Math.max(...st) - Math.min(...st)} م.ث`);
  ok(Math.min(...st) - t0 >= 2400, `بعد عدٍّ تنازلي من ثلاث ثوانٍ (${Math.min(...st) - t0} م.ث)`);
  ok(await A.evaluate(() => JSON.stringify(S.sess.queue.map(q => q.id))) === await C.evaluate(() => JSON.stringify(S.sess.queue.map(q => q.id))), 'والأسئلة نفسها بالترتيب نفسه');
  ok(!(await A.$('.sheet.duelsh')) && !(await C.$('.sheet.duelsh')), 'ونافذة التحدي أُغلقت عندهم');
  ok(await until(A, () => document.querySelectorAll('#rivals .rv').length === 2), 'المنشئ يرى منافسَيه حيّين في التحدي');

  // من يأتي بعد البدء (برابط التحدي): يرى من يلعب، ويلحق بهم فوراً، ويرونه
  await D.evaluate(c => openDuel({ code: c, from: 'link' }), code);
  ok(await until(D, () => /يلعب/.test((document.querySelector('.sheet.duelsh [data-room="join"]') || {}).textContent || '')), 'القادم بعد البدء يرى من يلعب');
  ok(/بدأ التحدي: اضغط «ابدأ التحدي» لتلحق بهم/.test(await roomText(D, 'join')), 'وتلميحه: «بدأ التحدي… لتلحق بهم»');
  const t1 = Date.now();
  await D.click('.sheet.duelsh #dplay');
  ok(await until(D, c => !!(S.sess && S.sess.code === c), code, 4000) && Date.now() - t1 < 2600, 'يلحق بهم فوراً (لا عدّ: لا أحد ينتظر)');
  ok(await until(A, () => /دنيا/.test(document.querySelector('#rivals').textContent)), 'ويراه الآخرون في التحدي');
  await answerN(B, 3);
  ok(await until(A, () => /بلال[^]*3\/10/.test(document.querySelector('#rivals').textContent)), 'تقدم كل منافس يتحدث (3/10)');
  await A.screenshot({ path: OUT + '/v816-rivals.png' });
  for (const p of [A, B, C, D]) { await answerN(p, p === B ? 7 : 10); await p.waitForSelector('.score', { timeout: 6000 }); }
  ok(await until(A, () => document.querySelectorAll('#dboard tr').length === 4, null, 9000), 'ترتيب التحدي يجمع الأربعة');
  ok(sql(`select count(*) from qt_duels where code='${code}'`) === '4', 'ونتائج الأربعة في القاعدة');
  for (const p of [A, B, C, D]) await p.click('#qx3');

  // العدّ جارٍ: من يدخل الرمز أثناءه ينضم إليه ويبدأ معهم
  await A.evaluate(() => openDuel());
  await A.click('.sheet.duelsh #dmk');
  const code2 = await A.evaluate(() => LIVE.room.code);
  await B.evaluate(() => openDuel());
  await B.fill('.sheet.duelsh #dcode', code2);
  await until(A, () => /بلال/.test(document.querySelector('.sheet.duelsh [data-room="host"]').textContent));
  await C.evaluate(() => openDuel());
  await A.click('.sheet.duelsh #dgo');                                // المنشئ يبدأ للجميع
  await sleep(700);
  await C.fill('.sheet.duelsh #dcode', code2.toLowerCase());          // ويدخل الثالث الرمز والعدّ جارٍ
  ok(await until(C, () => !!document.querySelector('.sheet.duelsh .dcd:not(.hidden)'), null, 2500), 'من يدخل الرمز والعدّ جارٍ ينضم إلى العدّ نفسه');
  for (const p of [A, B, C]) await until(p, c => !!(S.sess && S.sess.code === c), code2, 7000);
  const st2 = await Promise.all([A, B, C].map(p => p.evaluate(c => S.sess && S.sess.code === c ? S.sess.t0 : 0, code2)));
  ok(st2.every(Boolean) && Math.max(...st2) - Math.min(...st2) < 1500, `ويبدأ معهم (الفارق ${Math.max(...st2) - Math.min(...st2)} م.ث)`);
  for (const p of [A, B, C]) await p.evaluate(() => closeQuiz());

  // نسخة قديمة (قبل v8.16) تلعب بإدخال الرمز وحده (رسائلها بلا ago): يراها المنتظر «تلعب» ولا تنقله
  const code3 = await A.evaluate(() => makeCode('X', 10));
  await B.evaluate(() => openDuel());
  await B.fill('.sheet.duelsh #dcode', code3);
  await sleep(800);
  await D.evaluate(c => { const n = parseCode(c).n; PN.publish({ channel: roomCh(c), message: { t: 'hi', a: 'دنيا', s: hash('دنيا'), i: 0, n, done: false } }); }, code3);
  ok(await until(B, () => { const x = document.querySelector('.sheet.duelsh [data-room="join"]').textContent; return /دنيا/.test(x) && /يلعب 0\/10/.test(x); }),
     'لاعب بنسخة قديمة: يراه المنتظر «يلعب 0/10»');
  await sleep(2500);
  ok(!(await B.evaluate(() => !!S.sess && S.sess.code)), 'ولا ينقل المنتظرَ وحده (لم يضغط أحد «ابدأ التحدي»)');
  await closeAll(B);
  // من ينتظر وفاتته «ابدؤوا» (كان في الخلفية): حين يعود يلحق تلقائياً بمن بدأ بعد دخوله الغرفة
  await A.evaluate(() => openDuel());
  await A.click('.sheet.duelsh #dmk');
  const code4 = await A.evaluate(() => LIVE.room.code);
  await B.evaluate(() => openDuel());
  await B.fill('.sheet.duelsh #dcode', code4);
  await until(A, () => /بلال/.test(document.querySelector('.sheet.duelsh [data-room="host"]').textContent));
  await A.evaluate(() => { CS.paused = true; PN.unsubscribeAll(); });               // المنشئ في الخلفية (كما بعد دقيقة فيها)
  await until(B, () => !roomOthers().length, null, 4000);
  await B.click('.sheet.duelsh #dplay');                                            // الصديق يبدأ ولا أحد ينتظر عنده
  ok(await until(B, c => !!(S.sess && S.sess.code === c), code4, 4000), 'الصديق يبدأ والمنشئ في الخلفية');
  await sleep(1500);
  await A.evaluate(() => { CS.paused = false; pnSubscribe(); LIVE.room.hiAt = 0; roomHello(); });   // يعود المنشئ
  ok(await until(A, () => !!document.querySelector('.sheet.duelsh .dcd:not(.hidden)'), null, 4000), 'يعود المنشئ: عدٌّ قصير ثم يلحق بصديقه تلقائياً');
  ok(await until(A, c => !!(S.sess && S.sess.code === c), code4, 5000), 'والمنشئ في التحدي نفسه دون أن يضغط شيئاً');
  for (const p of [A, B]) await p.evaluate(() => closeQuiz());
  // إغلاق النافذة دون بدء يُخرج من الغرفة، ويراه من فيها يخرج
  await B.evaluate(() => openDuel());
  await B.fill('.sheet.duelsh #dcode', code3);
  await A.evaluate(() => openDuel());
  await A.fill('.sheet.duelsh #dcode', code3);
  await until(B, () => /هند/.test(document.querySelector('.sheet.duelsh [data-room="join"]').textContent));
  await closeAll(A);
  ok(await until(A, () => !LIVE.room, null, 3000), 'إغلاق النافذة دون بدء: يخرج من الغرفة');
  ok(await until(B, () => !/هند/.test(document.querySelector('.sheet.duelsh [data-room="join"]').textContent), null, 4000), 'ومن في الغرفة يراه خرج');
  await closeAll(B);

  // دون PubNub: لا غرفة مباشرة، ويبدأ وحده فوراً كما كان، ويجمعهم ترتيب الرمز
  const E = await device(browser, 'E', { pn: false });
  await enter(E, 'سعاد');
  await until(E, () => CS.pn && CS.pn.st === 'err', null, 15000);
  await E.evaluate(() => openDuel());
  await E.fill('.sheet.duelsh #dcode', code);
  ok(await until(E, () => /الغرفة المباشرة غير متاحة الآن/.test((document.querySelector('.sheet.duelsh [data-room="join"]') || {}).textContent || ''), null, 4000),
     'دون PubNub: «الغرفة المباشرة غير متاحة الآن»');
  await E.click('.sheet.duelsh #dplay');
  ok(await until(E, c => !!(S.sess && S.sess.code === c), code, 3000), 'و«ابدأ التحدي» يبدؤه له وحده فوراً');
  await answerN(E, 10); await E.waitForSelector('.score', { timeout: 6000 });
  ok(await until(E, () => document.querySelectorAll('#dboard tr').length === 5, null, 8000), 'ويجمعه ترتيب الرمز بالأربعة الآخرين');
  for (const p of [A, B, C, D, E]) { PAGES.delete(p); await p.context().close(); }

  /* ===================== 2) «ادعُ صديقاً» ===================== */
  const R1 = await device(browser, 'R1', { tokens: true });
  await enter(R1, 'رانية');
  await popups(R1, /هدية الترحيب|1\s?000/, 12000);                 // هدية الترحيب أولاً
  ok(await until(R1, () => tokKnown()), 'المحفظة مفعّلة للداعي');
  await R1.evaluate(() => paintTools());
  ok(!!(await R1.$('#tools .tool[data-k="ref"]')), 'بلاطة «ادعُ صديقاً» في الردهة');
  await R1.$eval('#tools', e => e.scrollIntoView({ block: 'center' })); await sleep(300);
  await R1.screenshot({ path: OUT + '/v816-tools.png' });
  await R1.click('#tools .tool[data-k="ref"]');
  await R1.waitForSelector('.sheet.rfsh [data-code]', { timeout: 8000 });
  const rcode = (await R1.textContent('.sheet.rfsh [data-code]')).trim();
  ok(/^[2-9A-HJ-NP-Z]{6}$/.test(rcode), `رمز الدعوة: ستة محارف لا لبس فيها (${rcode})`);
  ok(/500 توكن لكلٍّ منكما/.test(await R1.textContent('.sheet.rfsh')) && /لم ينضم أحد برمزك بعد/.test(await R1.textContent('.sheet.rfsh')),
     'النافذة: الهدية لكلٍّ منهما، ولا أحد انضم بعد');
  await R1.click('.sheet.rfsh #rfsh');
  const shared = await R1.evaluate(() => window.__shared.slice(-1)[0] || '');
  ok(shared.includes(rcode) && new RegExp('/r/' + rcode + '$').test(shared) && !/\/app\//.test(shared), 'رسالة المشاركة: الرمز ورابط ‎/r/<الرمز> (يفتح التطبيق)');
  await R1.screenshot({ path: OUT + '/v816-invite.png' });
  await closeAll(R1);
  const u1 = uidOf('رانية');
  ok(bal(u1) === 1000, 'رصيد الداعي قبل الدعوة: 1000');

  // صديق يفتح رابط الدعوة قبل أن يدخل: شاشة الدخول تذكر الدعوة، ثم تُستعمل بعد الدخول
  const R2 = await device(browser, 'R2', { tokens: true });
  await R2.goto(APP_URL + '#ref=' + rcode);
  await R2.waitForSelector('#lRef .lrefp', { timeout: 6000 }).catch(() => null);
  ok(new RegExp('دعاك صديق برمز ' + rcode).test(await R2.textContent('#lRef').catch(() => '')), 'شاشة الدخول: «دعاك صديق برمز …»');
  await R2.screenshot({ path: OUT + '/v816-login-invite.png' });
  await login(R2, 'رضا');
  const seen2 = await popups(R2, /هدية الدعوة/, 20000);
  ok(seen2.some(x => /هدية الدعوة/.test(x) && /500/.test(x) && /و500 إلى محفظة صديقك/.test(x)), 'بعد الدخول: نافذة «هدية الدعوة» +500 له ولصديقه');
  const u2 = uidOf('رضا');
  ok(bal(u2) === 1500 && bal(u1) === 1500, `500 لكلٍّ منهما (الصديق ${bal(u2)}، الداعي ${bal(u1)})`);
  ok(await R2.evaluate(async () => !(await Store.get('refPend'))), 'ويُنسى الرمز على جهاز الصديق بعد استعماله');
  await R2.evaluate(() => openInvite());
  await R2.waitForSelector('.sheet.rfsh [data-code]', { timeout: 8000 });
  ok(await R2.evaluate(() => document.querySelector('.sheet.rfsh [data-use]').classList.contains('hidden')), 'من استعمل رمز دعوة لا تظهر له خانته ثانية');
  await closeAll(R2);
  await R2.evaluate(() => openPath());
  await R2.click('.sheet.tokp [data-hist] summary').catch(() => {});
  ok(/هدية الانضمام بدعوة/.test(await R2.textContent('.sheet.tokp [data-hl]').catch(() => '')), 'سجل محفظة الصديق: «هدية الانضمام بدعوة» +500');
  await closeAll(R2);

  // الداعي: نافذة «انضم صديق بدعوتك» عند أول قراءة للمحفظة
  await R1.evaluate(() => tokSync(true));
  const seen1 = await popups(R1, /انضم صديق بدعوتك/, 12000);
  ok(seen1.some(x => /انضم صديق بدعوتك/.test(x) && /500/.test(x)), 'الداعي: نافذة «انضم صديق بدعوتك» +500');
  let seenOk = false;
  for (let i = 0; i < 20 && !seenOk; i++) { seenOk = sql(`select seen from qt_ref where referee = '${u2}'`) === 't'; if (!seenOk) await sleep(200); }
  ok(seenOk, 'وتُسجَّل رؤيتها في الخادم (فلا تعود على أجهزته الأخرى)');
  await R1.evaluate(() => tokSync(true)); await sleep(2500);
  ok(!(await R1.$('.sheet.rfpop')), 'ولا تتكرر');

  // صديق ثانٍ يدخل الرمز في شاشة الدخول (بأحرف صغيرة وشرطة)
  const R3 = await device(browser, 'R3', { tokens: true });
  await R3.goto(APP_URL);
  await R3.click('#lRef .lrefb');
  await R3.fill('#lrefi', rcode.toLowerCase().slice(0, 3) + '-' + rcode.toLowerCase().slice(3));
  ok(new RegExp('يُحتسب رمز الدعوة ' + rcode).test(await R3.textContent('#lRef')), 'شاشة الدخول: «يُحتسب رمز الدعوة … بعد دخولك»');
  await login(R3, 'ريم');
  ok((await popups(R3, /هدية الدعوة/, 20000)).some(x => /هدية الدعوة/.test(x)), 'وبعد الدخول: هدية الدعوة');
  ok(bal(uidOf('ريم')) === 1500 && bal(u1) === 2000, 'الصديق الثاني 1500، والداعي 2000');
  await R1.evaluate(() => tokSync(true));
  await popups(R1, /انضم صديق بدعوتك/, 12000);
  await R1.evaluate(() => openInvite());
  ok(await until(R1, () => /أصدقاء انضموا بدعوتك: 2/.test(document.querySelector('.sheet.rfsh').textContent) && /كسبت منهم 1\s000 توكن/.test(document.querySelector('.sheet.rfsh').textContent)),
     'أرقام الداعي: صديقان، و1000 توكن منهما');
  await R1.screenshot({ path: OUT + '/v816-invite-stats.png' });
  await closeAll(R1);
  await R1.evaluate(() => openPath());
  await R1.click('.sheet.tokp [data-hist] summary').catch(() => {});
  ok(/صديق انضم بدعوتك/.test(await R1.textContent('.sheet.tokp [data-hl]').catch(() => '')), 'سجل محفظة الداعي: «صديق انضم بدعوتك»');
  ok(!!(await R1.$('.sheet.tokp [data-refopen]')), 'وفي المحفظة زر «ادعُ صديقاً»');
  await closeAll(R1);
  await R1.evaluate(() => openMore());
  ok(!!(await R1.$('.sheet [data-k="ref"]')), 'و«ادعُ صديقاً» في قائمة «المزيد»');
  await closeAll(R1);

  // حساب جديد يخطئ: رمز غير موجود، ورمزه هو
  const R4 = await device(browser, 'R4', { tokens: true });
  await enter(R4, 'رشيد');
  await popups(R4, /1\s?000/, 12000);
  await R4.evaluate(() => openInvite());
  await R4.waitForSelector('.sheet.rfsh [data-use]:not(.hidden)', { timeout: 8000 });
  await R4.fill('#rfin', 'ZZZZZZ'); await R4.click('#rfgo');
  ok(/رمز الدعوة غير موجود/.test(await toastText(R4)), 'رمز غير موجود: «رمز الدعوة غير موجود»');
  const own = (await R4.textContent('.sheet.rfsh [data-code]')).trim();
  await R4.fill('#rfin', own); await R4.click('#rfgo');
  ok(/هذا رمز دعوتك أنت/.test(await toastText(R4)), 'رمزه هو: «هذا رمز دعوتك أنت»');
  await closeAll(R4);
  // حساب قديم: لا خانة، ورابط دعوة يصله يقال له إنه للحسابات الجديدة
  sql(`update qt_tok_wallet set created_at = now() - interval '10 days' where uid = '${uidOf('رشيد')}'`);
  await R4.evaluate(() => { REF.me = null; openInvite(); });
  await R4.waitForSelector('.sheet.rfsh [data-code]', { timeout: 8000 });
  ok(await R4.evaluate(() => document.querySelector('.sheet.rfsh [data-use]').classList.contains('hidden')), 'حساب قديم: لا خانة لرمز صديق');
  await closeAll(R4);
  await R4.evaluate(() => document.querySelectorAll('.toast').forEach(x => x.remove()));       // رسالة سابقة قد تبقى ثانيتين
  await R4.evaluate(c => openRefLink(c), rcode);
  ok(/للحسابات الجديدة في أسبوعها الأول/.test(await toastText(R4)), 'ورابط دعوة يصله: «رمز الدعوة للحسابات الجديدة في أسبوعها الأول»');
  ok(await R4.evaluate(async () => !(await Store.get('refPend'))), 'ويُنسى الرمز بعد الرفض النهائي');
  ok(bal(u1) === 2000, 'ولا شيء للداعي');
  ok(CALLS.includes('qt_ref_me') && CALLS.includes('qt_ref_redeem') && CALLS.includes('qt_ref_seen'), 'الدعوة كلها عبر دوال الخادم');

  console.log('\n' + (errs.length ? errs.join('\n') : 'لا أخطاء في الصفحات ولا في وحدة التحكم'));
  await browser.close();
  process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
