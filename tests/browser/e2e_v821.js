// v8.21 — «مجتمع القانونيين» في متصفح حقيقي، على Postgres حقيقي بكل الهجرات (ومنها هجرة v8.21 نفسها):
//   البطاقة تحت بطاقات الفروع؛ والاسم المستعار يقرأ ويُبلغ وتمنعه نافذة Google من الكتابة (بنصها، وزريها، والعودة إلى السياق)؛
//   وحساب Google: الملف من اسمه المستعار، وقواعد المجتمع قبل أول منشور، والنشر بالطبقتين (رفض الرابط فوراً، والمراجعة،
//   والنشر بعد الفحص)، والتعليق، والإعجاب، وإهداء التوكن، والمتابعة، والصداقة، والاقتباس (ثم «لم يعد متاحاً»)، والمشاركة برابط
//   المنشور الرسمي، والحظر، والمجموعات الخاصة بطلبها، وتحدي QCM بين صديقين يصححه الخادم، ورابط #post=، وحذف البيانات بتأكيدين،
//   والعرض في 320 بكسل دون فيض أفقي، وبالفرنسية.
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
  : Array.isArray(v) && v.every(x => typeof x === 'string') ? (v.length ? `array[${v.map(dq).join(',')}]::text[]` : `'{}'::text[]`)
  : typeof v === 'object' ? dq(JSON.stringify(v)) + '::jsonb' : dq(String(v));
const TABLE = new Set(['qt_board', 'qt_duel_board', 'qt_board_branch']), VOID = new Set(['qt_daily_answer', 'qt_duel_result', 'qt_report', 'qt_tok_seen', 'qt_ref_seen']);
const CALLS = [], APP = [];
function rpc(uid, fn, args, role) {
  CALLS.push(fn);
  const named = Object.entries(args || {}).map(([k, v]) => `${k} => ${lit(v)}`).join(', ');
  const who = role === 'service' ? 'set role service_role;'
    : uid ? `set role authenticated; select set_config('request.jwt.claims', '{"sub":"${uid}","role":"authenticated"}', false);`
          : `set role anon; select set_config('request.jwt.claims', '{"role":"anon"}', false);`;
  const body = TABLE.has(fn) ? `select coalesce(jsonb_agg(t), '[]'::jsonb) from public.${fn}(${named}) t;`
             : VOID.has(fn) ? `select public.${fn}(${named}); select 'null';` : `select to_jsonb(public.${fn}(${named}));`;
  try {
    const out = sql(who + body).split('\n').pop();
    return { data: out === '' ? null : JSON.parse(out), error: null };
  } catch (e) { return { data: null, error: { message: String(e.stderr || e.message).split('\n').find(l => /ERROR/.test(l)) || 'sql error' } }; }
}
// بنك القاعدة (qt_kb) من بنك التطبيق نفسه: أسئلة موثقة من فرعين، لتحدي QCM
const BANK = [];
for (const f of fs.readdirSync(path.join(ROOT, 'data')).filter(f => /^batch-\d+\.json$/.test(f)).sort()) {
  const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', f), 'utf8'));
  for (const q of (Array.isArray(d) ? d : (d.questions || d.items || []))) BANK.push(q);
}
const KB = ['obligations', 'labour'].flatMap(b => BANK.filter(q => q.branch === b && q.conf !== 'r').slice(0, 12));
sql(`insert into qt_kb (id, branch, difficulty, type, conf, stem, options, correct, explain, law, ref, stamp)
     select r->>'id', r->>'branch', (r->>'difficulty')::int, r->>'type', r->>'conf', r->>'stem', r->'options', r->'correct', r->>'explain', '', '', 't'
       from jsonb_array_elements(${lit(KB)}) r on conflict (id) do nothing`);
const CORRECT = Object.fromEntries(KB.map(q => [q.id, q.correct]));
const uidOf = alias => sql(`select owner from qt_profiles where alias = ${dq(alias)}`);

/* ---------- حزم بديلة ---------- */
const MOCK_SB = `window.supabase={createClient(url,key,o){
  const st=o.auth.storage, K=o.auth.storageKey;
  const sess=async()=>{ const raw=await st.getItem(K); return raw?JSON.parse(raw):null; };
  const uid=async()=>{ const s=await sess(); return s&&s.user&&s.user.id||null; };
  const oauth=async(kind)=>{ window.__oauth=(window.__oauth||[]).concat(kind); return { data:null, error:{ message:'test: no OAuth here' } }; };
  return { auth:{ async getSession(){ return { data:{ session:await sess() }, error:null }; },
                  async signInAnonymously(){ const id=await window.__sbSignIn(); const s={ access_token:'t-'+id, user:{ id, is_anonymous:true } };
                    await st.setItem(K, JSON.stringify(s)); return { data:{ session:s, user:s.user }, error:null }; },
                  linkIdentity:()=>oauth('link'), signInWithOAuth:()=>oauth('signin'),
                  async signOut(){ await st.removeItem(K); return { error:null }; } },
           rpc(fn,args){ return (async()=>window.__sbRpc(await uid(), fn, args||{}))(); },
           functions:{ invoke:async(name,o)=>window.__sbFn(await uid(), name, o&&o.body) } };
}};`;
// TAHIRO AI في الاختبار: الفحص الثاني بدالة الخادم نفسها (qt_cm_mod_next ثم qt_cm_mod_apply)، والحكم من النص: «UNSAFE_TEST» مخالفة
function cmCheck(uid, b) {
  const nx = rpc(null, 'qt_cm_mod_next', { p_uid: uid, p_kind: b.k, p_id: b.id }, 'service').data || {};
  const items = [...(nx.mine ? [nx.mine] : []), ...(nx.more || [])];
  let mine = null;
  for (const it of items) {
    const bad = /UNSAFE_TEST/.test(it.text || '');
    const r = rpc(null, 'qt_cm_mod_apply', { p_kind: it.k, p_id: it.id, p_verdict: bad ? 'UNSAFE' : 'SAFE', p_reason: bad ? 'INSULT' : null, p_note: bad ? 'سب' : null, p_model: 'test' }, 'service').data;
    if (nx.mine && it === nx.mine) mine = r;
  }
  return mine ? { ok: true, kind: 'cm_check', status: mine.status, reason: mine.reason, strikes: mine.strikes, banned: mine.banned } : { ok: true, kind: 'cm_check', status: nx.status || null };
}
async function device(browser, name, o = {}) {
  const ctx = await browser.newContext({ viewport: o.viewport || { width: 390, height: 844 }, locale: o.locale || 'ar-MA', serviceWorkers: 'block' });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await ctx.route(/cdn\.jsdelivr\.net\/npm\/@supabase|unpkg\.com\/@supabase/, r => r.fulfill({ contentType: 'application/javascript', body: MOCK_SB }));
  await ctx.route(/pubnub|cdn\.ably\.com|npm\/ably@|gstatic\.com\/firebasejs|googlesyndication|fundingchoicesmessages|googletagservices|doubleclick/, r => r.abort());
  await ctx.exposeBinding('__sbSignIn', () => { const id = crypto.randomUUID(); sql(`insert into auth.users(id) values ('${id}')`); return id; });
  await ctx.exposeBinding('__sbRpc', (src, uid, fn, args) => { APP.push(fn); return rpc(uid, fn, args); });
  await ctx.exposeBinding('__sbFn', async (src, uid, fname, body) => {
    if (fname === 'qt-ai' && body && body.kind === 'quota') return { data: { ok: true, kind: 'quota', tokens: false, ready: true }, error: null };
    if (fname === 'qt-ai' && body && body.kind === 'cm_check') return { data: cmCheck(uid, body), error: null };
    if (fname === 'qt-pulse') return { data: { ok: true }, error: null };
    return { data: null, error: { message: 'bad fn' } };
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(name + ' pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|net::|ERR_|Failed to load resource/.test(m.text())) errs.push(name + ' console: ' + m.text()); });
  page.on('dialog', d => d.accept());
  return page;
}
const acceptTerms = async (page, ms = 15000) => { const c = await page.waitForSelector('#tgate #tgC', { timeout: ms }).catch(() => null);
  if (!c) return false; await c.check(); await page.click('#tgY'); await page.waitForSelector('#tgate', { state: 'detached', timeout: 4000 }).catch(() => null); return true; };
async function enter(page, alias) {
  await page.goto(APP_URL);
  await page.waitForSelector('#alias');
  await page.fill('#alias', alias);
  await page.click('#enter');
  await acceptTerms(page);
  await page.waitForSelector('#lobby:not(.hidden)');
  const onb = await page.waitForSelector('#onbs', { timeout: 4000 }).catch(() => null); if (onb) await onb.click();
  await page.waitForFunction(() => CS.sb.st === 'ok' && CS.mine, null, { timeout: 15000 });
  const rc = await page.waitForSelector('#rcx', { timeout: 5000 }).catch(() => null); if (rc) await rc.click();
  await page.waitForFunction(() => !document.querySelector('#sheets').children.length, null, { timeout: 5000 }).catch(() => null);
}
// حساب Google: الهوية نفسها (uid) صارت دائمة في القاعدة وفي الجلسة المحفوظة، كما بعد ربط Google
async function google(page) {
  const uid = await page.evaluate(() => CS.uid);
  sql(`update auth.users set is_anonymous = false where id = '${uid}'`);
  await page.evaluate(async () => { const raw = await Store.get('sb:qt-auth'); const s = JSON.parse(raw); s.user.is_anonymous = false;
    await Store.set('sb:qt-auth', JSON.stringify(s)); setSessionInfo(s); CM.me = null; CM.at = 0; });
  return uid;
}
const toastText = page => page.waitForSelector('.toast', { timeout: 8000 }).then(e => e.textContent()).catch(() => '');
// رسالة بعينها (لا رسالة سابقة ما زالت ظاهرة)
const toastHas = (page, re) => page.waitForFunction(s => [...document.querySelectorAll('.toast')].some(t => new RegExp(s).test(t.textContent)), re.source, { timeout: 9000 }).then(() => true).catch(() => false);
const clickEval = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); if (e) e.click(); return !!e; }, sel);
const top = page => page.evaluate(() => { const s = document.querySelector('#sheets').lastElementChild; return s ? s.className : ''; });
async function closeSheets(page) { await page.evaluate(() => [...document.querySelector('#sheets').children].forEach(x => x.remove())); }
async function post(page, cat, title, body) {
  await page.evaluate(() => cmCompose({ from: 'test' }));
  await page.waitForSelector('.sheet.cmw #cmwb');
  await page.click(`.sheet.cmw .cmwcat .cmty[data-c="${cat}"]`);
  if (title) await page.fill('.sheet.cmw #cmwt', title);
  await page.fill('.sheet.cmw #cmwb', body);
  await page.click('.sheet.cmw #cmwS');
}

(async () => {
  const browser = await chromium.launch();

  // ===== 1) الاسم المستعار: البطاقة تحت الفروع، والقراءة، ونافذة Google =====
  const P = await device(browser, 'P');
  await enter(P, 'قارئ');
  await P.waitForSelector('#cmHub:not(.hidden)', { timeout: 8000 });
  const pos = await P.evaluate(() => { const h = $('#cmHub'); return { prev: h.previousElementSibling.className, next: h.nextElementSibling.id }; });
  ok(pos.prev === 'rail' && pos.next === 'adwLobby', 'بطاقة «مجتمع القانونيين» تحت بطاقات الفروع مباشرة، وقبل موضع الإعلان');
  await P.evaluate(() => $('#cmHub').scrollIntoView());
  await P.waitForFunction(() => CM.preview !== null, null, { timeout: 8000 });
  await P.waitForSelector('#cmHub .cmmini', { timeout: 8000 }).catch(() => null);
  ok(/مجتمع القانونيين/.test(await P.textContent('#cmHub h2')) && /فريق قانون تاهيرو/.test(await P.textContent('#cmHub')) && !/لا منشورات بعد/.test(await P.textContent('#cmHub'))
     && /سجّل الدخول عبر Google/.test(await P.textContent('#cmHub')),
     'البطاقة: العنوان، ومنشورات الحساب الرسمي (v8.25: لا يبدأ المجتمع فارغاً)، وأن الاسم المستعار يقرأ وحده');
  await P.click('#cmHub [data-cmw]');
  await P.waitForSelector('.sheet.cmgate');
  const gate = await P.textContent('.sheet.cmgate');
  ok(gate.includes('حسابك بالاسم المستعار مخصص للقراءة فقط. لتفعيل النشر والتفاعل والمجموعات وتحديات QCM، يرجى تسجيل الدخول عبر حساب Google.')
     && /تسجيل الدخول عبر Google/.test(gate) && /إغلاق/.test(gate), 'الكتابة باسم مستعار: النافذة بنصها كما هو، وزرّا «تسجيل الدخول عبر Google» و«إغلاق»');
  await P.screenshot({ path: OUT + '/cm-gate.png' });
  await P.click('.sheet.cmgate [data-g]');
  await sleep(600);
  const res = await P.evaluate(async () => ({ r: await Store.get('cm:resume'), o: window.__oauth || [] }));
  ok(res.r && res.r.act === 'write' && res.o.includes('link'), 'تسجيل الدخول: يُحفظ السياق للعودة إليه، ويُربط Google بالحساب نفسه (linkIdentity)');
  await P.evaluate(() => Store.set('cm:resume', null));
  await P.click('#cmHub [data-cmo]');
  await P.waitForSelector('.sheet.cm .cmtabs');
  const tabs = await P.$$eval('.sheet.cm .cmtabs [data-tab]', b => b.map(x => x.textContent.trim()));
  ok(tabs.join('|') === 'الصفحة العامة|أتابِعهم|المجموعات|الأصدقاء|ملفي', 'النافذة: الصفحة العامة، وأتابِعهم، والمجموعات، والأصدقاء، وملفي');
  const fx = await P.textContent('.sheet.cm .cmbody');
  ok(fx.includes('هذا الفضاء للنقاش الأكاديمي والتدريب على QCM فقط؛ يُمنع نشر الإعلانات أو طرح قضايا شخصية لطلب استشارة قانونية أو الترافع.')
     && ['الكل', 'مقالات قانونية', 'نقاشات', 'QCM', 'مستجدات الجريدة الرسمية'].every(c => fx.includes(c)) && /الأحدث/.test(fx) && /الأكثر تفاعلاً/.test(fx),
     'الصفحة العامة: التنبيه الثابت، والمرشّحات الخمسة، والترتيب بالأحدث وبالأكثر تفاعلاً');
  await closeSheets(P);

  // ===== 2) حساب Google: الملف، والقواعد، والنشر =====
  const G = await device(browser, 'G');
  await enter(G, 'أمينة');
  const ug = await google(G);
  await G.evaluate(() => cmOpen({ from: 'test' }));
  await G.waitForSelector('.sheet.cm .cmtabs');
  await G.waitForFunction(() => CM.me && CM.me.auth === 'google', null, { timeout: 8000 });
  ok(sql(`select count(*) from qt_cm_users where uid = '${ug}'`) === '0', 'فتح المجتمع والقراءة لا يُنشئان ملفاً علنياً في صمت');
  await G.click('.sheet.cm #cmFab');
  await G.waitForSelector('.sheet #cmnm');
  ok(await G.inputValue('.sheet #cmnm') === 'أمينة' && /الصفة تصريح شخصي/.test(await G.textContent('#sheets .sheet:last-child')),
     'أول كتابة: يختار اسمه الظاهر (اسمه المستعار مقترح) وصفته اختيارية، مع التنبيه الدائم عنها');
  await G.fill('.sheet #cmnm', 'المحكمة الإدارية'); await G.click('.sheet #cmnmS');
  await G.waitForFunction(() => !document.querySelector('#cmnmE').classList.contains('hidden'), null, { timeout: 6000 });
  ok(/لا يُسمح بأسماء الجهات الرسمية/.test(await G.textContent('#cmnmE')), 'اسم جهة رسمية: مرفوض برسالة واضحة');
  await G.fill('.sheet #cmnm', 'أمينة'); await G.click('.sheet #cmttl .chip[data-t="student"]'); await G.click('.sheet #cmnmS');
  await G.waitForSelector('.sheet.cmeula');
  ok(sql(`select name || '|' || title from qt_cm_users where uid = '${ug}'`) === 'أمينة|student', 'الملف باسمه الظاهر وصفته «طالب قانون»');
  const eula = await G.textContent('.sheet.cmeula');
  ok(/قواعد مجتمع القانونيين/.test(eula) && /لا إعلانات/.test(eula) && /لا طلب استشارة/.test(eula) && /لا روابط خارجية/.test(eula) && /الثالثة توقف/.test(eula)
     && /18 سنة/.test(eula) && /لا يُعدّ استشارة قانونية/.test(eula) && await G.isDisabled('#cmeY'), 'قواعد المجتمع قبل أول منشور، والموافقة بعد إقرار السن');
  await G.check('#cmeA'); await G.click('#cmeY');
  await G.waitForSelector('.sheet.cmw #cmwb');
  ok(sql(`select eula_v from qt_cm_users where uid = '${ug}'`) === '2026-12-23', 'الموافقة محفوظة في الخادم بنسختها');
  const cmp = await G.textContent('.sheet.cmw');
  ok(/هذا الفضاء للنقاش الأكاديمي/.test(cmp) && ['عادي', 'مقال', 'نقاش', 'سؤال QCM', 'مستجد'].every(c => cmp.includes(c)) && !/إعلان مموّل|ترويج مدفوع/.test(cmp),
     'نافذة الكتابة: التنبيه، وأنواع المنشور الخمسة (v8.25: «عادي» أولها، ولا خانة إعلان)');
  await G.click('.sheet.cmw .cmwcat .cmty[data-c="article"]');
  await G.fill('.sheet.cmw #cmwt', 'روابط مرفوضة');
  await G.fill('.sheet.cmw #cmwb', 'للتوسع في الموضوع زوروا www.example.ma أو اتصلوا 0612345678');
  await G.click('.sheet.cmw #cmwS');
  ok(/الروابط الخارجية/.test(await toastText(G)) && sql(`select count(*) from qt_cm_posts where uid = '${ug}'`) === '0' && await G.isVisible('.sheet.cmw'),
     'رابط في المنشور: رفض فوري برسالة واضحة، ولا يُحفظ شيء، وتبقى الكتابة ليُصلحها');
  await G.fill('.sheet.cmw #cmwt', 'أركان جريمة القتل العمد');
  await G.fill('.sheet.cmw #cmwb', 'يقوم القتل العمد على ركن مادي هو إزهاق روح إنسان حي وركن معنوي هو نية القتل، والفصل 392 من مجموعة القانون الجنائي يعاقب عليه، وتشدد العقوبة مع سبق الإصرار والترصد.');
  await G.click('.sheet.cmw #cmwS');
  ok(/نُشر منشورك/.test(await toastText(G)), 'منشور أكاديمي عن جريمة القتل: يمر بالطبقتين ويُنشر');
  const p1 = +sql(`select id from qt_cm_posts where uid = '${ug}' and status = 'published'`);
  await G.waitForSelector(`.sheet.cm .cmcard[data-id="${p1}"]`, { timeout: 8000 });
  const card = await G.textContent(`.sheet.cm .cmcard[data-id="${p1}"]`);
  ok(/أمينة/.test(card) && /مقال قانوني/.test(card) && /أركان جريمة القتل العمد/.test(card), 'البطاقة في الصفحة العامة: الكاتب والتصنيف والعنوان والنص');
  await post(G, 'discussion', '', 'نص للاختبار UNSAFE_TEST يحكم عليه الفحص بأنه مخالف');
  await G.waitForSelector('.sheet:last-child h2', { timeout: 8000 });
  ok(/قيد المراجعة/.test(await G.textContent('#sheets .sheet:last-child')) && sql(`select status || ':' || mod_reason from qt_cm_posts where uid = '${ug}' and body like '%UNSAFE_TEST%'`) === 'pending_review:AI:INSULT',
     'منشور يحكم عليه الفحص بالمخالفة: يُحجز للمراجعة ويُقال لصاحبه لماذا');
  ok(sql(`select strikes_count from qt_cm_users where uid = '${ug}'`) === '1', 'وتُحسب عليه مخالفة');
  await closeSheets(G);

  // ===== 3) حساب Google ثانٍ: التفاعل والإهداء والمتابعة والصداقة والاقتباس =====
  const H = await device(browser, 'H');
  await enter(H, 'بدر');
  const uh = await google(H);
  sql(`select qt_tok_open('${uh}')`);
  await H.evaluate(() => cmOpen({ from: 'test' }));
  await H.waitForSelector(`.sheet.cm .cmcard[data-id="${p1}"]`, { timeout: 8000 });
  await H.click(`.sheet.cm .cmcard[data-id="${p1}"] [data-a="like"]`);
  await H.waitForSelector('.sheet #cmnmS'); await H.click('.sheet #cmnmS');
  await H.waitForFunction(id => { const b = document.querySelector(`.cmcard[data-id="${id}"] [data-a="like"]`); return b && b.getAttribute('aria-pressed') === 'true'; }, p1, { timeout: 6000 });
  ok(sql(`select likes_count from qt_cm_posts where id = ${p1}`) === '1' && /1/.test(await H.textContent(`.cmcard[data-id="${p1}"] [data-a="like"]`)), 'الإعجاب: يُحسب في الخادم ويظهر على البطاقة');
  await H.click(`.sheet.cm .cmcard[data-id="${p1}"] [data-a="gift"]`);
  await H.waitForSelector('.sheet .cmcf');
  ok(/أهدِ 1 توكن TAHIRO AI إلى أمينة/.test(await H.textContent('.sheet .cmcf')), 'الإهداء: تأكيد باسم الكاتب والرصيد');
  await H.click('#sheets .sheet:last-child [data-v="1"]');
  ok(/أهديت 1 توكن إلى أمينة/.test(await toastText(H)) && sql(`select ai_tokens_received from qt_cm_posts where id = ${p1}`) === '1'
     && sql(`select bal from qt_tok_wallet where uid = '${uh}'`) === '999' && sql(`select bal from qt_tok_wallet where uid = '${ug}'`) === '1001', 'توكن واحد ينتقل من محفظة إلى أخرى');
  await sleep(300);
  await H.click(`.sheet.cm .cmcard[data-id="${p1}"] [data-a="gift"]`);
  await H.waitForSelector('.sheet .cmcf'); await H.click('#sheets .sheet:last-child [data-v="1"]');
  ok(/أهديت هذا المنشور من قبل/.test(await toastText(H)), 'مرة واحدة لكل منشور');
  // التعليق بالفحص نفسه
  await H.click(`.sheet.cm .cmcard[data-id="${p1}"] [data-a="open"]`);
  await H.waitForSelector('.sheet.cmpost #cmci');
  await H.fill('.sheet.cmpost #cmci', 'مداخلة: يميز الفقه بين سبق الإصرار والترصد في الفصل 394');
  await H.click('.sheet.cmpost #cmcs');
  // أول تعليق لبدر: قواعد المجتمع قبله (الإعجاب والإهداء لا يحتاجانها)
  await H.waitForSelector('.sheet.cmeula #cmeA', { timeout: 6000 });
  ok(true, 'أول تعليق: قواعد المجتمع قبله، والإعجاب والإهداء قبلها لم يطلباها');
  await H.check('.sheet.cmeula #cmeA'); await H.click('.sheet.cmeula #cmeY');
  ok(await toastHas(H, /نُشر تعليقك/), 'التعليق يُفحص ثم يُنشر');
  await H.waitForFunction(() => document.querySelectorAll('.sheet.cmpost .cmcmt').length === 1, null, { timeout: 6000 }).catch(() => null);
  ok(sql(`select comments_count from qt_cm_posts where id = ${p1}`) === '1' && (await H.$$('.sheet.cmpost .cmcmt')).length === 1, 'ويظهر تحت المنشور ويُعدّ');
  await H.screenshot({ path: OUT + '/cm-post.png' });
  await closeSheets(H);
  // المتابعة وطلب الصداقة من ملف أمينة
  await H.evaluate(u => cmUser(u), ug);
  await H.waitForSelector('.sheet.cmuser [data-u="follow"]');
  ok(/لا رسائل خاصة/.test(await H.textContent('.sheet.cmuser')), 'ملف مستخدم آخر: متابعة وصداقة وحظر، ولا رسائل خاصة');
  await H.click('.sheet.cmuser [data-u="follow"]');
  ok(/تتابعه الآن/.test(await toastText(H)) && sql(`select followers_count from qt_cm_users where uid = '${ug}'`) === '1', 'المتابعة');
  await H.click('.sheet.cmuser [data-u="friend"]');
  ok(/أُرسل طلب الصداقة/.test(await toastText(H)), 'طلب الصداقة');
  await closeSheets(H);
  // أمينة تقبل من لسان الأصدقاء
  await G.evaluate(() => cmOpen({ tab: 'friends', from: 'test' }));
  await G.waitForSelector('.sheet.cm [data-fa]', { timeout: 8000 });
  ok(/طلبات الصداقة/.test(await G.textContent('.sheet.cm .cmbody')) && /بدر/.test(await G.textContent('.sheet.cm .cmbody')), 'الطلب يصل إلى أمينة في لسان الأصدقاء');
  await G.click('.sheet.cm [data-fa]');
  ok(/أصبحتما صديقين/.test(await toastText(G)) && sql(`select friends_count from qt_cm_users where uid = '${ug}'`) === '1', 'تقبله فيصبحان صديقين');
  await closeSheets(G);
  // الاقتباس والتحليل
  await H.evaluate(() => cmOpen({ from: 'test' }));
  await H.waitForSelector(`.sheet.cm .cmcard[data-id="${p1}"]`);
  await H.click(`.sheet.cm .cmcard[data-id="${p1}"] [data-a="quote"]`);
  await H.waitForSelector('.sheet.cmw .cmqprev');
  ok(/أركان جريمة القتل العمد/.test(await H.textContent('.sheet.cmw .cmqprev')), 'الاقتباس: المنشور الأصلي فوق خانة التحليل');
  await H.fill('.sheet.cmw #cmwb', 'أتفق مع هذا التحليل، وأضيف أن محكمة النقض تشترط إثبات نية القتل من الوقائع المادية.');
  await H.click('.sheet.cmw #cmwS');
  ok(/نُشر منشورك/.test(await toastText(H)), 'الاقتباس يُنشر بعد فحصه');
  const q1 = +sql(`select id from qt_cm_posts where uid = '${uh}' and post_type = 'quote'`);
  await H.waitForSelector(`.sheet.cm .cmcard[data-id="${q1}"] .cmq`, { timeout: 8000 });
  ok(/أمينة/.test(await H.textContent(`.cmcard[data-id="${q1}"] .cmq`)) && sql(`select quotes_count from qt_cm_posts where id = ${p1}`) === '1'
     && (await H.$$(`.cmcard[data-id="${q1}"] .cmq [data-a="qreport"]`)).length === 1, 'بطاقة الاقتباس: المنشور الأصلي داخلها بإبلاغه وحظره، ويُعدّ الاقتباس');
  // المشاركة: رابط المنشور الرسمي وحده
  await H.evaluate(() => { window.__shared = []; navigator.share = async d => { window.__shared.push(d.text); }; });
  await H.click(`.sheet.cm .cmcard[data-id="${p1}"] [data-a="share"]`);
  await sleep(400);
  const shared = await H.evaluate(() => window.__shared[0] || '');
  ok(new RegExp(`#post=${p1}$`).test(shared) && /أركان جريمة القتل العمد/.test(shared) && /مجتمع القانونيين/.test(shared), 'المشاركة: نص المنشور ورابطه الرسمي (#post=…)');
  await sleep(400);
  ok(sql(`select shares_count from qt_cm_posts where id = ${p1}`) === '1', 'وتُعدّ مرة لكل حساب');
  await closeSheets(H);

  // ===== 4) تحدي QCM بين الصديقين: الأسئلة نفسها، والتصحيح في الخادم =====
  await H.evaluate(u => cmChNew({ uid: u, name: 'أمينة', seed: 1 }), ug);
  await H.waitForSelector('.sheet #cmcS');
  await H.click('.sheet #cmcc .chip[data-c="obligations"]');
  await H.click('.sheet #cmcS');
  await H.waitForSelector('#quiz:not(.hidden) #opts', { timeout: 10000 });
  const chId = +sql(`select id from qt_cm_qcm_challenges order by id desc limit 1`);
  const ids = JSON.parse(sql(`select to_jsonb(question_ids) from qt_cm_qcm_challenges where id = ${chId}`));
  ok(ids.length === 5 && ids.every(id => CORRECT[id]), 'التحدي: خمسة أسئلة موثقة من البنك، يختارها الخادم');
  for (let i = 0; i < 5; i++) {
    const qid = await H.evaluate(() => S.sess.queue[S.sess.i].id);
    for (const k of CORRECT[qid]) await H.click(`#opts .opt[data-i="${k}"]`);
    await H.click('#go');
  }
  await H.waitForSelector('#cmchres .cmchbox', { timeout: 10000 });
  ok(/بانتظار أمينة/.test(await H.textContent('#cmchres')) && /5\/5/.test(await H.textContent('#cmchres')), 'نتيجته 5/5 من الخادم، ونتيجة صديقته لم تظهر بعد');
  ok(sql(`select challenger_score from qt_cm_qcm_challenges where id = ${chId}`) === '5', 'والنتيجة مسجلة في الخادم');
  await H.click('#go');
  await H.waitForSelector('.sheet.cm', { timeout: 6000 });
  ok(await H.isHidden('#quiz'), 'العودة إلى المجتمع بعد التحدي');
  await closeSheets(H);
  await G.evaluate(() => cmOpen({ tab: 'friends', from: 'test' }));
  await G.waitForSelector(`.sheet.cm [data-ch="${chId}"][data-cha="accept"]`, { timeout: 8000 });
  const chx = await G.textContent('.sheet.cm #cmchs');
  ok(/تحدٍّ من بدر/.test(chx) && /أنهى بدر دوره/.test(chx) && !/5\/5/.test(chx), 'التحدي يصل إلى أمينة، وتعرف أنه أنهى دوره دون نتيجته');
  await G.click(`.sheet.cm [data-ch="${chId}"][data-cha="accept"]`);
  await G.waitForSelector('#quiz:not(.hidden) #opts', { timeout: 10000 });
  for (let i = 0; i < 5; i++) {
    const qid = await G.evaluate(() => S.sess.queue[S.sess.i].id);
    const pick = i < 3 ? CORRECT[qid] : [CORRECT[qid].includes(0) ? 1 : 0];
    for (const k of pick) await G.click(`#opts .opt[data-i="${k}"]`);
    await G.click('#go');
  }
  await G.waitForSelector('#cmchres .cmchbox', { timeout: 10000 });
  const gr = await G.textContent('#cmchres');
  ok(/فاز بدر/.test(gr) && /3\/5/.test(gr) && /5\/5/.test(gr), 'أمينة 3/5 وبدر 5/5: النتيجتان معاً بعد أن أجابا');
  ok(sql(`select status || ':' || opponent_score from qt_cm_qcm_challenges where id = ${chId}`) === 'completed:3', 'التحدي مكتمل في الخادم');
  await G.click('#go'); await G.waitForSelector('.sheet.cm', { timeout: 6000 }); await closeSheets(G);

  // ===== 5) القارئ بالاسم المستعار: الإعجاب يطلب Google، والإبلاغ متاح له =====
  await P.evaluate(() => cmOpen({ from: 'test' }));
  await P.waitForSelector(`.sheet.cm .cmcard[data-id="${p1}"]`, { timeout: 8000 });
  await P.click(`.sheet.cm .cmcard[data-id="${p1}"] [data-a="like"]`);
  await P.waitForSelector('.sheet.cmgate');
  ok(sql(`select likes_count from qt_cm_posts where id = ${p1}`) === '1', 'إعجاب الاسم المستعار: نافذة Google، ولا يُحسب شيء');
  await P.click('.sheet.cmgate [data-x]');
  await P.click(`.sheet.cm .cmcard[data-id="${p1}"] [data-a="more"]`);
  await P.waitForSelector('#sheets .sheet:last-child [data-v="report"]');
  await P.click('#sheets .sheet:last-child [data-v="report"]');
  await P.waitForSelector('.sheet input[value="consultation"]');
  const rps = await P.textContent('#sheets .sheet:last-child');
  ok(/إعلان أو ترويج من مستخدم/.test(rps) && /استشارة قانونية أو قضية شخصية/.test(rps) && /رابط إحالة أو تسويق خارجي/.test(rps), 'أسباب البلاغ: ومنها الإعلان والاستشارة ورابط الإحالة');
  await P.check('.sheet input[value="spam"]'); await P.click('.sheet #cmrpS');
  await P.waitForSelector('#sheets .sheet:last-child .cmcf');
  ok(/وصل بلاغك/.test(await P.textContent('#sheets .sheet:last-child .cmcf')) && sql(`select count(*) from qt_cm_reports where target_id = ${p1}`) === '1', 'البلاغ يصل، ويُعرض الحظر بعده');
  await P.click('#sheets .sheet:last-child [data-v="0"]');
  await closeSheets(P);
  // رابط منشور (#post=…) يفتحه مباشرة
  await P.goto('about:blank'); await P.goto(APP_URL.replace(/#.*$/, '') + '#post=' + p1);
  await P.waitForSelector(`.sheet.cmpost .cmcard[data-id="${p1}"]`, { timeout: 15000 });
  ok(/أركان جريمة القتل العمد/.test(await P.textContent('.sheet.cmpost')) && /سجّل الدخول عبر Google لتعلّق/.test(await P.textContent('.sheet.cmpost')),
     'رابط #post= يفتح المنشور نفسه، والقارئ يرى زر الدخول بدل خانة التعليق');
  await closeSheets(P);

  // ===== 6) الحظر يخفي من الطرفين =====
  await G.evaluate(() => cmOpen({ from: 'test' }));
  await G.waitForSelector(`.sheet.cm .cmcard[data-id="${q1}"]`, { timeout: 8000 });
  await G.click(`.sheet.cm .cmcard[data-id="${q1}"] [data-a="more"]`);
  await G.waitForSelector('#sheets .sheet:last-child [data-v="block"]');
  await G.click('#sheets .sheet:last-child [data-v="block"]');
  await G.waitForSelector('#sheets .sheet:last-child .cmcf');
  ok(/لن ترى منشوراته/.test(await G.textContent('#sheets .sheet:last-child .cmcf')), 'الحظر: تأكيد يشرح أثره');
  await G.click('#sheets .sheet:last-child [data-v="1"]');
  ok(/حُظر بدر/.test(await toastText(G)) && !(await G.$(`.sheet.cm .cmcard[data-id="${q1}"]`)), 'منشورات المحظور تختفي حالاً');
  ok(sql(`select count(*) from qt_cm_friends`) === '0' && sql(`select count(*) from qt_cm_follows`) === '0', 'وتُقطع الصداقة والمتابعة');
  await closeSheets(G);
  await H.evaluate(() => cmOpen({ from: 'test' }));
  await H.waitForSelector('.sheet.cm .cmlist', { timeout: 8000 }); await sleep(800);
  ok(!(await H.$(`.sheet.cm .cmcard[data-id="${p1}"]`)), 'ولا يرى المحظور منشورات من حظره');
  await closeSheets(H);
  sql(`delete from qt_cm_blocks`);

  // ===== 7) مجموعة خاصة: الطلب والقبول والنشر للأعضاء =====
  await G.evaluate(() => { CM.me = null; return cmOpen({ tab: 'groups', from: 'test' }); });
  await G.waitForSelector('.sheet.cm #cmgn');
  await G.click('.sheet.cm #cmgn');
  await G.waitForSelector('.sheet #cmgnn');
  await G.fill('.sheet #cmgnn', 'حلقة بحث الماستر'); await G.fill('.sheet #cmgna', 'مجموعة خاصة لطلبة ماستر العلوم الجنائية');
  await G.check('.sheet input[name="cmgv"][value="private"]'); await G.click('.sheet #cmgnS');
  ok(/أُنشئت المجموعة/.test(await toastText(G)), 'إنشاء مجموعة خاصة بعد فحصها');
  const gid = +sql(`select id from qt_cm_groups where owner_id = '${ug}'`);
  await closeSheets(G);
  await H.evaluate(g => cmGroup(g), gid);
  await H.waitForSelector('.sheet.cmgrp [data-g="join"]', { timeout: 8000 });
  ok(/منشوراتها تُقرأ هنا وفي الصفحة العامة، وقائمة أعضائها والتعليق والتفاعل لأعضائها وحدهم/.test(await H.textContent('.sheet.cmgrp')) && !(await H.$('.sheet.cmgrp [data-mu]')),
     'غير العضو يقرأ منشورات المجموعة الخاصة ولا يرى أعضاءها ولا يتفاعل (v8.24)');
  await H.click('.sheet.cmgrp [data-g="join"]');
  ok(/أُرسل طلب الانضمام/.test(await toastText(H)), 'طلب الانضمام');
  await closeSheets(H);
  await G.evaluate(g => cmGroup(g), gid);
  await G.waitForSelector('.sheet.cmgrp [data-ok]', { timeout: 8000 });
  await G.click('.sheet.cmgrp [data-ok]');
  await sleep(500);
  ok(sql(`select role from qt_cm_group_members where group_id = ${gid} and uid = '${uh}'`) === 'member', 'المالكة تقبل الطلب');
  await closeSheets(G);
  await H.evaluate(g => cmGroup(g), gid);
  await H.waitForSelector('.sheet.cmgrp [data-g="post"]', { timeout: 8000 });
  await H.click('.sheet.cmgrp [data-g="post"]');
  await H.waitForSelector('.sheet.cmw #cmwb');
  ok(/في مجموعة «حلقة بحث الماستر»/.test(await H.textContent('.sheet.cmw')), 'النشر في المجموعة');
  await H.fill('.sheet.cmw #cmwb', 'ملخص محاضرة القانون الجنائي الخاص للأعضاء: أركان جريمة الرشوة.');
  await H.click('.sheet.cmw #cmwS');
  ok(/نُشر منشورك/.test(await toastText(H)), 'منشور المجموعة يُنشر بعد فحصه');
  await H.waitForSelector('.sheet.cmgrp .cmcard', { timeout: 8000 });
  const gp = +sql(`select id from qt_cm_posts where group_id = ${gid}`);
  await closeSheets(H);
  await P.evaluate(() => cmOpen({ from: 'test' }));
  await P.waitForSelector('.sheet.cm .cmlist .cmcard', { timeout: 8000 });
  ok(await P.$(`.cmcard[data-id="${gp}"].lk .cmgchip.priv`) && await P.$(`.cmcard[data-id="${gp}"] .cmlkn`) && /أركان جريمة الرشوة/.test(await P.textContent(`.cmcard[data-id="${gp}"]`)),
     'منشور المجموعة الخاصة في الصفحة العامة: يُقرأ بشارة مجموعته، والتفاعل لأعضائها (v8.24)');
  await closeSheets(P);

  // ===== 8) العرض: 320 بكسل دون فيض أفقي، وبالفرنسية =====
  const N = await device(browser, 'N', { viewport: { width: 320, height: 640 } });
  await enter(N, 'ضيف');
  await N.evaluate(() => cmOpen({ from: 'test' }));
  await N.waitForSelector('.sheet.cm .cmcard', { timeout: 8000 });
  const ov = await N.evaluate(() => { const b = document.querySelector('.sheet.cm .cmbody'); return { sw: b.scrollWidth, cw: b.clientWidth,
    wide: [...document.querySelectorAll('.sheet.cm .cmcard')].some(c => c.getBoundingClientRect().right > innerWidth + 1 || c.getBoundingClientRect().left < -1) }; });
  ok(ov.sw <= ov.cw + 1 && !ov.wide, `320 بكسل: لا فيض أفقي في النافذة ولا في البطاقات (${ov.sw}/${ov.cw})`);
  await N.screenshot({ path: OUT + '/cm-320.png' });
  await closeSheets(N);
  await N.evaluate(() => { S.lang = 'fr'; paintLobby(); });
  await N.evaluate(() => $('#cmHub').scrollIntoView());
  ok(/Communauté des juristes/.test(await N.textContent('#cmHub h2')) && await N.evaluate(() => document.body.dir) === 'ltr', 'بالفرنسية: البطاقة بعنوانها واتجاه الصفحة من اليسار');
  await N.evaluate(() => { S.lang = 'ar'; paintLobby(); });

  // ===== 9) حذف بيانات المجتمع بتأكيدين =====
  await H.evaluate(() => cmOpen({ tab: 'me', from: 'test' }));
  await H.waitForSelector('.sheet.cm #cmdel', { timeout: 8000 });
  ok(/الصفة تصريح شخصي من المستخدم وليست توثيقاً رسمياً/.test(await H.textContent('.sheet.cm .cmbody')) && /رصيد TAHIRO AI/.test(await H.textContent('.sheet.cm .cmbody')),
     'ملفي: التنبيه الدائم عن الصفة، والرصيد، والأرقام');
  await H.click('.sheet.cm #cmdel');
  await H.waitForSelector('#sheets .sheet:last-child .cmcf');
  ok(/رصيد التوكن وتقدمك في التطبيق لا يتأثران/.test(await H.textContent('#sheets .sheet:last-child .cmcf')), 'التأكيد الأول يشرح ما يُحذف وما يبقى');
  await H.click('#sheets .sheet:last-child [data-v="1"]');
  await H.waitForFunction(() => /نهائي/.test(document.querySelector('#sheets .sheet:last-child .cmcf') ? document.querySelector('#sheets .sheet:last-child .cmcf').textContent : ''), null, { timeout: 5000 });
  ok(sql(`select count(*) from qt_cm_users where uid = '${uh}'`) === '1', 'لا حذف قبل التأكيد الثاني');
  await H.click('#sheets .sheet:last-child [data-v="1"]');
  ok(/حُذفت بياناتك من المجتمع/.test(await toastText(H)) && sql(`select count(*) from qt_cm_users where uid = '${uh}'`) === '0'
     && sql(`select count(*) from qt_cm_posts where uid = '${uh}'`) === '0' && sql(`select bal from qt_tok_wallet where uid = '${uh}'`) === '999',
     'بعد التأكيدين: يُحذف الملف ومنشوراته، ويبقى رصيده');
  ok(sql(`select quotes_count from qt_cm_posts where id = ${p1}`) === '0', 'والعدادات تتبع (اقتباسه حُذف)');

  // ===== 10) لوحة المؤلف: ما ينتظر المراجعة، والاعتماد، والإيقاف ورفعه، وقائمة الألفاظ =====
  {
    const SITE = process.env.QT_SITE_URL || 'http://localhost:8766';
    const PULSE = [];
    const AD = await device(browser, 'AD');
    await AD.context().route(/\/functions\/v1\/qt-pulse$/, r => {
      const b = JSON.parse(r.request().postData() || '{}'), h = r.request().headers(); PULSE.push(b);
      const res = h['x-qt-admin'] !== 'adm-821' ? { error: 'forbidden' }
        : b.type === 'cm_queue' ? Object.assign({ ok: true }, rpc(null, 'qt_cm_admin_queue', {}, 'service').data)
        : b.type === 'cm_words' ? { ok: true, items: rpc(null, 'qt_cm_admin_words', {}, 'service').data.items }
        : b.type === 'cm_act' ? (x => Object.assign({ ok: x.ok === true }, x))(rpc(null, 'qt_cm_admin_act', { p_act: b.act, p_kind: b.kind ?? null, p_id: b.id ?? null, p_uid: b.uid ?? null, p_note: b.note || null }, 'service').data)
        : { ok: true };
      return r.fulfill({ status: res.error === 'forbidden' ? 403 : 200, contentType: 'application/json', body: JSON.stringify(res) });
    });
    await AD.context().route(/supabase\.co\/(rest|auth)\//, r => r.fulfill({ contentType: 'application/json', body: 'null' }));
    await AD.goto(SITE + '/admin.html'); await AD.fill('#sec', 'adm-821'); await AD.click('#cmq');
    const bad = +sql(`select id from qt_cm_posts where uid = '${ug}' and status = 'pending_review'`);
    await AD.waitForSelector(`#o6 [data-k="post"][data-id="${bad}"]`, { timeout: 6000 });
    const qx = await AD.textContent(`#o6 [data-k="post"][data-id="${bad}"]`);
    ok(/UNSAFE_TEST/.test(qx) && /TAHIRO AI: INSULT/.test(qx) && /أمينة/.test(qx) && /مخالفات: 1/.test(qx), 'لوحة المؤلف: المنشور المحجوز بنصه وسببه وصاحبه ومخالفاته');
    ok(/أعضاء المجتمع/.test(await AD.textContent('#o6')), 'وأرقام المجتمع');
    await AD.click(`#o6 [data-k="post"][data-id="${bad}"] [data-ca="approve"]`);
    await AD.waitForFunction(() => /اعتُمد ونُشر/.test(document.querySelector('#o7').textContent), null, { timeout: 6000 });
    ok(sql(`select status from qt_cm_posts where id = ${bad}`) === 'published' && sql(`select strikes_count from qt_cm_users where uid = '${ug}'`) === '0',
       '«اعتماد ونشر»: يُنشر ويُردّ مخالفة الذكاء الاصطناعي');
    await AD.waitForSelector('#o6 [data-cu="ban"]', { timeout: 6000 }).catch(() => null);
    ok(PULSE.every(b => ['cm_queue', 'cm_act', 'cm_words'].includes(b.type)), 'اللوحة لا تطلب في هذا القسم إلا cm_queue وcm_act وcm_words');
    await AD.click('#cmw');
    await AD.waitForSelector('#cmwi', { timeout: 6000 });
    await AD.fill('#cmwi', 'لفظتجريبي'); await AD.selectOption('#cmwc', 'insult'); await AD.click('#cmwa');
    await AD.waitForFunction(() => /لفظتجريبي/.test(document.querySelector('#o7').textContent), null, { timeout: 6000 }).catch(() => null);
    ok(sql(`select cls from qt_cm_words where word = 'لفظتجريبي'`) === 'insult', 'إضافة لفظ إلى القائمة من اللوحة');
    await AD.screenshot({ path: OUT + '/cm-admin.png', fullPage: true });
    sql(`delete from qt_cm_words where word = 'لفظتجريبي'`);
    await AD.context().close();
  }

  // ===== 11) الصلاحيات من الواجهة: العميل لا يقرأ الجداول =====
  const direct = rpc(uh, 'qt_cm_mod_apply', { p_kind: 'post', p_id: p1, p_verdict: 'UNSAFE' });
  ok(direct.error && /permission denied/i.test(direct.error.message), 'العميل لا يطبّق حكم الإشراف بنفسه');

  ok(APP.some(c => c === 'qt_cm_feed') && !APP.some(c => /^qt_cm_(mod_|admin_|l1|wipe|hit|google|idkeys)/.test(c)), 'التطبيق لا ينادي دوال الخادم وحدها (الإشراف ولوحة المؤلف والمساعدات)');
  console.log(errs.length ? `\n✗ ${errs.length} خطأ:\n` + errs.join('\n') : '\nلا أخطاء');
  await browser.close();
  process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('FAIL:', e); process.exit(1); });
