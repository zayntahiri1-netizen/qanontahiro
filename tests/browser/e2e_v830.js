// v8.30 — في متصفح حقيقي على Postgres حقيقي بكل الهجرات (ومنها v8.30): حوافز النشر في «مجتمع القانونيين»
//   زر «المجتمع» في صفحة السؤال (لا في الامتحان)، والمشاركة به دون تعليق (تُنشر مباشرة) وبتعليق (تُفحص)، ومادة من النصوص دون تعليق؛
//   واقتراح المشاركة بعد الجواب: أحياناً (بعد ثلاثين جواباً، أو اثني عشر إن استحق السؤال النقاش)، ومرتان في اليوم على الأكثر، ولا للمبتدئ،
//   و«ليس الآن» و«لا تقترح عليّ هذا مرة أخرى»؛ ومنشور متصدري الترتيب اليومي من «فريق قانون تاهيرو» لوحةً في الصفحة العامة وفي بطاقة الردهة،
//   مرة واحدة في اليوم، وزر الترتيب فيه، وعنوانه بلغة الواجهة؛ و320 بكسل دون فيض أفقي.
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
const psql = (args) => execFileSync('psql', PSQL.concat(args), { encoding: 'utf8', maxBuffer: 64 << 20 });
psql(['-f', path.join(ROOT, 'tests', 'sql', 'shim.sql')]);
for (const f of fs.readdirSync(path.join(ROOT, 'supabase', 'migrations')).filter(f => f.endsWith('.sql')).sort())
  psql(['-d', 'qt', '-f', path.join(ROOT, 'supabase', 'migrations', f)]);
const sql = q => psql(['-d', 'qt', '-At', '-c', q]).trim();
const sqlFile = q => { const f = path.join(os.tmpdir(), 'qt830-' + crypto.randomBytes(4).toString('hex') + '.sql'); fs.writeFileSync(f, q); try { return psql(['-d', 'qt', '-At', '-f', f]).trim(); } finally { fs.unlinkSync(f); } };
const dq = s => { const tag = '$q' + crypto.randomBytes(4).toString('hex') + '$'; return tag + s + tag; };
const lit = v => v == null ? 'null' : typeof v === 'number' ? String(v) : typeof v === 'boolean' ? String(v)
  : Array.isArray(v) && v.every(x => typeof x === 'string') ? (v.length ? `array[${v.map(dq).join(',')}]::text[]` : `'{}'::text[]`)
  : typeof v === 'object' ? dq(JSON.stringify(v)) + '::jsonb' : dq(String(v));
const TABLE = new Set(['qt_board', 'qt_duel_board', 'qt_board_branch']), VOID = new Set(['qt_daily_answer', 'qt_duel_result', 'qt_report', 'qt_tok_seen', 'qt_ref_seen']);
const APP = [];
function rpc(uid, fn, args, role) {
  const named = Object.entries(args || {}).map(([k, v]) => `${k} => ${lit(v)}`).join(', ');
  const who = role === 'service' ? 'set role service_role;'
    : uid ? `set role authenticated; select set_config('request.jwt.claims', '{"sub":"${uid}","role":"authenticated"}', false);`
          : `set role anon; select set_config('request.jwt.claims', '{"role":"anon"}', false);`;
  const body = TABLE.has(fn) ? `select coalesce(jsonb_agg(t), '[]'::jsonb) from public.${fn}(${named}) t;`
             : VOID.has(fn) ? `select public.${fn}(${named}); select 'null';` : `select to_jsonb(public.${fn}(${named}));`;
  try {
    const q = who + body, out = (q.length > 60000 ? sqlFile(q) : sql(q)).split('\n').pop();
    return { data: out === '' ? null : JSON.parse(out), error: null };
  } catch (e) { return { data: null, error: { message: String(e.stderr || e.message).split('\n').find(l => /ERROR/.test(l)) || 'sql error' } }; }
}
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
// TAHIRO AI في الاختبار: الفحص الثاني بدالتي الخادم نفسيهما (qt_cm_mod_next ثم qt_cm_mod_apply)، والحكم من النص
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
const CHECKS = [];
async function device(browser, name, o = {}) {
  const ctx = await browser.newContext({ viewport: o.viewport || { width: 390, height: 844 }, locale: o.locale || 'ar-MA', serviceWorkers: 'block' });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await ctx.route(/cdn\.jsdelivr\.net\/npm\/@supabase|unpkg\.com\/@supabase/, r => r.fulfill({ contentType: 'application/javascript', body: MOCK_SB }));
  await ctx.route(/pubnub|cdn\.ably\.com|npm\/ably@|gstatic\.com\/firebasejs|googlesyndication|fundingchoicesmessages|googletagservices|doubleclick/, r => r.abort());
  await ctx.route(/\/storage\/v1\/object\/public\/qt-avatars\//, r => r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' }));
  await ctx.exposeBinding('__sbSignIn', () => { const id = crypto.randomUUID(); sql(`insert into auth.users(id) values ('${id}')`); return id; });
  await ctx.exposeBinding('__sbRpc', (src, uid, fn, args) => { APP.push(fn); return rpc(uid, fn, args); });
  await ctx.exposeBinding('__sbFn', async (src, uid, fname, body) => {
    if (fname === 'qt-ai' && body && body.kind === 'quota') return { data: { ok: true, kind: 'quota', tokens: false, ready: true }, error: null };
    if (fname === 'qt-ai' && body && body.kind === 'cm_check') { CHECKS.push(body.id); return { data: cmCheck(uid, body), error: null }; }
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
async function inLobby(page) {
  await acceptTerms(page);
  await page.waitForSelector('#lobby:not(.hidden)');
  const onb = await page.waitForSelector('#onbs', { timeout: 4000 }).catch(() => null); if (onb) await onb.click();
  await page.waitForFunction(() => CS.sb.st === 'ok' && CS.mine, null, { timeout: 15000 });
  const rc = await page.waitForSelector('#rcx', { timeout: 5000 }).catch(() => null); if (rc) await rc.click();
  await page.waitForFunction(() => !document.querySelector('#sheets').children.length, null, { timeout: 5000 }).catch(() => null);
}
async function enter(page, alias) {
  await page.goto(APP_URL);
  await page.waitForSelector('#alias');
  await page.fill('#alias', alias);
  await page.click('#enter');
  await inLobby(page);
}
// حساب Google: الهوية نفسها (uid) صارت دائمة في القاعدة وفي الجلسة المحفوظة، كما بعد ربط Google
async function google(page) {
  const uid = await page.evaluate(() => CS.uid);
  sql(`update auth.users set is_anonymous = false where id = '${uid}'`);
  await page.evaluate(async () => { const raw = await Store.get('sb:qt-auth'); const s = JSON.parse(raw); s.user.is_anonymous = false;
    await Store.set('sb:qt-auth', JSON.stringify(s)); setSessionInfo(s); CM.me = null; CM.at = 0; });
  return uid;
}
const closeSheets = page => page.evaluate(() => [...document.querySelector('#sheets').children].forEach(x => x.remove()));
const noHScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const toastHas = (page, re) => page.waitForFunction(s => [...document.querySelectorAll('.toast')].some(t => new RegExp(s).test(t.textContent)), re.source, { timeout: 9000 }).then(() => true).catch(() => false);
// جواب السؤال الظاهر: أول خيار ثم «تأكيد» (أو «لا شيء» إن لم يُختر)
async function answer(page) {
  await page.waitForSelector('#quiz:not(.hidden) #opts .opt');
  await page.click('#quiz #opts .opt[data-i="0"]');
  await page.click('#quiz #go');
  await page.waitForSelector('#quiz.locked #verdict .verdict');
}
const next = page => page.click('#quiz #go');
const nudged = async (page, ms = 1800) => !!(await page.waitForSelector('.sheet.cmnds', { timeout: ms }).catch(() => null));

(async () => {
  const browser = await chromium.launch();
  try {
    const L = await device(browser, 'L');
    await enter(L, 'سناء');
    const ul = await google(L);
    rpc(ul, 'qt_cm_me', { p_alias: 'سناء', p_seed: 2 }); rpc(ul, 'qt_cm_eula', { p_v: '2026-12-23' });
    sql(`select qt_tok_open('${ul}')`);
    // أسئلة فرع الشغل في قاعدة الخادم (qt_kb) بالترتيب الذي يعرضها به التطبيق، ومادة من مدونة الشغل في مكتبة الخادم
    const KB = await L.evaluate(() => queueFor('labour').slice(0, 60).map(q => ({ id: q.id, branch: q.branch, difficulty: q.difficulty, type: q.type || 'knowledge',
      conf: q.conf || 'v', stem: q.stem, options: q.options, correct: q.correct, explain: q.explain || '' })));
    sqlFile(`insert into qt_kb (id, branch, difficulty, type, conf, stem, options, correct, explain, law, ref, stamp)
      select r->>'id', r->>'branch', (r->>'difficulty')::int, r->>'type', r->>'conf', r->>'stem', r->'options', r->'correct', r->>'explain', '', '', 't'
        from jsonb_array_elements(${lit(KB)}) r on conflict (id) do nothing;`);
    const A14 = await L.evaluate(async () => { const l = await txLaw('labour'); const a = l && l.byN['14']; return a ? { l: a.l, t: a.t } : null; });
    ok(!!A14, 'المادة 14 من مدونة الشغل في نصوص التطبيق');
    sqlFile(`insert into qt_laws (slug, title, word, match, bank, stamp) values ('labour', 'مدونة الشغل', 'المادة', 'مدونه الشغل', 'مدونة الشغل', 't830') on conflict do nothing;
      insert into qt_law_articles (slug, n, ord, label, path, body, stamp) values ('labour', '14', 14, ${dq(A14.l)}, null, ${dq(A14.t)}, 't830') on conflict do nothing;`);

    // ===== 1) زر «المجتمع» في صفحة السؤال =====
    await L.evaluate(() => { S.p.ach = ACH.map(a => a.id); S.cfg.cmn = { n: 0, d: today(), k: 0, off: 0 }; saveCfg(); openQuiz('labour'); });
    await L.waitForSelector('#quiz:not(.hidden) .qtools');
    const q0 = await L.evaluate(() => S.sess.queue[S.sess.i].id);
    const qb = await L.evaluate(() => { const b = document.querySelector('#quiz #qcm'); return b ? { t: b.textContent.trim(), l: b.getAttribute('aria-label'), c: getComputedStyle(b).color } : null; });
    ok(qb && qb.t === 'المجتمع' && /مجتمع القانونيين/.test(qb.l), `زر «المجتمع» في أدوات السؤال قبل الجواب (${qb && qb.t})`);
    await L.screenshot({ path: OUT + '/v830-qbtn.png' });
    await L.click('#quiz #qcm');
    await L.waitForSelector('.sheet.cmw #cmwq .cmqq');
    const cw = await L.evaluate(() => ({ cat: (document.querySelector('.sheet.cmw .cmty[aria-checked="true"]') || {}).dataset?.c, stem: document.querySelector('.sheet.cmw #cmwq .cmqq p').textContent,
      ph: document.querySelector('.sheet.cmw #cmwb').placeholder }));
    ok(cw.cat === 'qcm' && cw.stem.length > 10 && /اختياري/.test(cw.ph), `نافذة المشاركة: «سؤال QCM» والسؤال مرفق، والتعليق اختياري («${cw.ph}»)`);
    await L.screenshot({ path: OUT + '/v830-share.png' });
    const nCheck0 = CHECKS.length;
    await L.click('.sheet.cmw #cmwS');
    await L.waitForSelector('.sheet.cmw', { state: 'detached', timeout: 10000 }).catch(() => null);
    ok(sql(`select category || '|' || qid || '|' || title || '|' || body || '|' || status || '|' || mod_by from qt_cm_posts where uid = '${ul}' order by id desc limit 1`)
       === `qcm|${q0}|||published|bare`, 'المشاركة دون تعليق ولا عنوان: منشورة مباشرة بالسؤال وحده');
    ok(CHECKS.length === nCheck0, 'ولا فحص لنص غائب');
    ok(await toastHas(L, /نُشر|نشر/), 'وإشعار النشر');
    // وبتعليق: يُفحص كما كان
    await L.click('#quiz #qcm');
    await L.waitForSelector('.sheet.cmw #cmwb');
    await L.fill('.sheet.cmw #cmwb', 'أخطأت في هذا السؤال، فهل تحسب فترة الاختبار من يوم التشغيل الفعلي؟');
    await L.click('.sheet.cmw #cmwS');
    await L.waitForSelector('.sheet.cmw', { state: 'detached', timeout: 10000 }).catch(() => null);
    ok(sql(`select status || '|' || mod_by from qt_cm_posts where uid = '${ul}' order by id desc limit 1`) === 'published|ai' && CHECKS.length === nCheck0 + 1,
       'وبتعليق: فحصه TAHIRO AI ثم نُشر');
    await closeSheets(L);

    // ===== 2) الاقتراح بعد الجواب: أحياناً لا دائماً =====
    await L.evaluate(() => { S.p.answered = Math.max(S.p.answered, 20); S.cfg.cmn = { n: 40, d: today(), k: 0, off: 0 }; saveCfg(); });
    await answer(L);
    ok(await nudged(L), 'بعد الجواب حين حان وقته: نافذة تقترح مشاركة السؤال');
    const nd = await L.evaluate(() => { const w = document.querySelector('.sheet.cmnds'); return { h: w.querySelector('h2').textContent.trim(), y: w.querySelector('[data-y]').textContent.trim(),
      n: !!w.querySelector('[data-n]'), off: !!w.querySelector('[data-off]'), st: w.querySelector('.cmqq p').textContent.length,
      cnt: S.cfg.cmn.n, k: S.cfg.cmn.k, id: S.sess.queue[S.sess.i].id }; });
    ok(['سؤال يستحق النقاش', 'أحسنت!', 'ما رأي زملائك؟'].includes(nd.h) && nd.y === 'شارك في المجتمع' && nd.n && nd.off && nd.st > 10,
       `فيها عنوانها («${nd.h}») ونص السؤال، و«شارك في المجتمع» و«ليس الآن» و«لا تقترح عليّ هذا مرة أخرى»`);
    ok(nd.cnt === 0 && nd.k === 1, 'ويُعدّ الاقتراح في اليوم، ويبدأ العدّ من جديد');
    await L.screenshot({ path: OUT + '/v830-nudge.png' });
    await L.click('.sheet.cmnds [data-y]');
    await L.waitForSelector('.sheet.cmw #cmwq .cmqq');
    ok(await L.evaluate(id => document.querySelector('.sheet.cmw #cmwq .cmqq p').textContent === IDX[id].stem, nd.id), '«شارك في المجتمع»: نافذة المشاركة بالسؤال نفسه');
    await closeSheets(L);
    await next(L); await answer(L);
    ok(!(await nudged(L)), 'والسؤال التالي مباشرة: لا اقتراح');
    await L.evaluate(() => { S.cfg.cmn.n = 100; S.cfg.cmn.k = 2; saveCfg(); });
    await next(L); await answer(L);
    ok(!(await nudged(L)), 'ولا أكثر من مرتين في اليوم');
    await L.evaluate(() => { S.cfg.cmn.n = 11; S.cfg.cmn.k = 0; saveCfg(); });
    await next(L); await answer(L);
    const k12 = await L.evaluate(() => { const a = S.sess.answers[S.sess.answers.length - 1], q = IDX[a.id]; return !a.exact && q.difficulty >= 3 || a.exact && q.difficulty >= 4; });
    ok((await nudged(L)) === k12, `بعد اثني عشر جواباً: يُقترح السؤال إن استحق النقاش وحده (${k12 ? 'استحق' : 'لم يستحق'})`);
    await closeSheets(L);
    await L.evaluate(() => { S.cfg.cmn.n = 100; S.cfg.cmn.k = 0; saveCfg(); });
    await next(L); await answer(L);
    ok(await nudged(L), 'وحان الاقتراح من جديد');
    await L.click('.sheet.cmnds [data-n]');
    ok(await L.evaluate(() => !document.querySelector('.sheet.cmnds') && !document.querySelector('.sheet.cmw')), '«ليس الآن» تغلقها');
    await L.evaluate(() => { S.cfg.cmn.n = 100; S.cfg.cmn.k = 0; saveCfg(); });
    await next(L); await answer(L);
    ok(await nudged(L), 'ثم اقتراح آخر');
    await L.click('.sheet.cmnds [data-off]');
    ok(await toastHas(L, /لن نقترح ذلك مجدداً/) && await L.evaluate(() => S.cfg.cmn.off === 1), '«لا تقترح عليّ هذا مرة أخرى»: يُحفظ، وإشعار بأن الزر باقٍ');
    await L.evaluate(() => { S.cfg.cmn.n = 100; S.cfg.cmn.k = 0; saveCfg(); });
    await next(L); await answer(L);
    ok(!(await nudged(L)), 'ولا اقتراح بعدها أبداً');
    await L.evaluate(() => { S.cfg.cmn = { n: 100, d: today(), k: 0, off: 0 }; S.p.answered = 3; saveCfg(); });
    await next(L); await answer(L);
    ok(!(await nudged(L)), 'ولا للمبتدئ قبل ثمانية أجوبة');
    await L.evaluate(() => { S.p.answered = 30; S.cfg.cmn = { n: 100, d: today(), k: 0, off: 0 }; saveCfg(); closeQuiz(); });
    await closeSheets(L);
    // الامتحان: لا زر ولا اقتراح
    await L.evaluate(() => openQuiz('exam'));
    await L.waitForSelector('#quiz:not(.hidden) .qtools');
    ok(await L.evaluate(() => !document.querySelector('#quiz #qcm')), 'وضع الامتحان: لا زر «المجتمع»');
    await L.click('#quiz #opts .opt[data-i="0"]'); await L.click('#quiz #go');
    ok(!(await nudged(L, 1500)), 'ولا اقتراح');
    await L.evaluate(() => { S.sess = null; closeQuiz(); });
    await closeSheets(L);

    // ===== 3) مادة من النصوص دون تعليق =====
    await L.evaluate(() => cmCompose({ ref: 'law:labour:14', from: 'test' }));
    await L.waitForSelector('.sheet.cmw #cmwr .cmqq:not(.miss)');
    await L.click('.sheet.cmw #cmwS');
    await L.waitForSelector('.sheet.cmw', { state: 'detached', timeout: 10000 }).catch(() => null);
    ok(sql(`select ref_kind || ':' || ref_id || '|' || body || '|' || status from qt_cm_posts where uid = '${ul}' order by id desc limit 1`) === 'law:labour:14||published',
       'مادة من النصوص دون تعليق: منشورة مباشرة');
    await closeSheets(L);

    // ===== 4) متصدرو الترتيب كل يوم =====
    sql(`delete from qt_cm_daily; delete from qt_progress;`);
    const owners = [1, 2, 3].map(() => crypto.randomUUID());
    sql(`insert into auth.users (id, is_anonymous) values ${owners.map(u => `('${u}', false)`).join(', ')}`);
    const TOP = [['ريم', 9100, 0], ['يوسف', 8700, 1], ['خديجة', 8200, 2], ['أيوب', 7600, 0], ['زينب', 7100, 1], ['عمر', 300, 2], ['مخفي', 99999, 1]];
    sql(`insert into qt_profiles (alias, owner, seed, secret_hash) values ${TOP.map(([a, , o], i) => `('${a}', '${owners[o]}', ${i + 1}, 'x')`).join(', ')};
         update qt_profiles set hidden = true where alias = 'مخفي';
         insert into qt_progress (alias, data, points, answered, correct, week, week_points)
         select v.a, '{}'::jsonb, v.p, 100, 80, to_char(qt_tok_day(), 'IYYY-"W"IW'), v.w
           from (values ${TOP.map(([a, p], i) => `('${a}', ${p}, ${[40, 900, 0, 120, 60, 700, 5000][i]})`).join(', ')}) v(a, p, w);`);
    await L.evaluate(() => { CM.dailyDay = null; CM.me = null; CM.at = 0; cmOpen({ from: 'test' }); });
    const dpid = await (async () => { for (let i = 0; i < 40; i++) { const v = sql(`select coalesce(post_id::text, '') from qt_cm_daily`); if (v) return +v; await sleep(250); } return 0; })();
    ok(dpid > 0, 'فتح المجتمع أول مرة في اليوم: منشور متصدري الترتيب');
    await L.waitForSelector(`.sheet.cm article.cmcard[data-id="${dpid}"] .cmboard`, { timeout: 15000 });
    const bc = await L.evaluate(id => { const c = document.querySelector(`.sheet.cm article.cmcard[data-id="${id}"]`);
      return { first: document.querySelector('.sheet.cm article.cmcard').dataset.id === String(id), name: c.querySelector('.cmnm b').textContent.trim(),
        h3: c.querySelector('h3').textContent.trim(), names: [...c.querySelectorAll('.cmbl:not(.wk) li bdi')].map(x => x.textContent.trim()),
        pts: [...c.querySelectorAll('.cmbl:not(.wk) li > b')].map(x => x.textContent.trim().replace(/\u202f/g, ' ')), medals: c.querySelectorAll('.cmbl:not(.wk) .medal').length,
        wk: [...c.querySelectorAll('.cmbl.wk li bdi')].map(x => x.textContent.trim()), txt: !!c.querySelector('.cmtx'), mv: c.querySelectorAll('.cmbmv').length,
        btn: !!c.querySelector('[data-a="board"]') }; }, dpid);
    ok(bc.first && bc.name === 'فريق قانون تاهيرو', 'في أعلى الصفحة العامة، من «فريق قانون تاهيرو»');
    ok(bc.names.join(',') === 'ريم,يوسف,خديجة,أيوب,زينب' && bc.pts.join(',') === '9 100,8 700,8 200,7 600,7 100' && bc.medals === 3,
       `لوحة الخمسة الأوائل بترتيب الترتيب العام ونقاطه، وأوسمة الثلاثة الأوائل، ولا يظهر المخفي من الترتيب (${bc.names.join('، ')})`);
    ok(bc.wk.join(',') === 'يوسف,عمر,أيوب,زينب,ريم', `وأوائل هذا الأسبوع (${bc.wk.join('، ')})`);
    ok(/^متصدرو الترتيب — \d{1,2} .+ \d{4}$/.test(bc.h3) && !bc.txt && bc.mv === 0 && bc.btn, `عنوانه بلغة الواجهة («${bc.h3}»)، ولا نص مكرر، ولا مقارنة في أول منشور، وزر الترتيب`);
    await L.screenshot({ path: OUT + '/v830-board.png' });
    await L.click(`.sheet.cm article.cmcard[data-id="${dpid}"] [data-a="board"]`);
    ok(await L.waitForSelector('.sheet #bt .chip', { timeout: 8000 }).then(() => true).catch(() => false), '«افتح الترتيب»: نافذة الترتيب');
    await closeSheets(L);
    await L.evaluate(() => { CM.dailyDay = null; return cmDaily(); });
    ok(sql(`select count(*) from qt_cm_posts where mod_by = 'daily'`) === '1', 'وفتحه مرة أخرى في اليوم نفسه لا يُنشئ منشوراً آخر');
    // بطاقة الردهة: المنشور بعنوانه
    await L.evaluate(() => { CM.preview = null; CM.previewAt = 0; paintLobby(); const h = document.getElementById('cmHub'); if (h) h.scrollIntoView({ block: 'center' }); });
    await L.waitForSelector('#cmHub .cmmini', { timeout: 10000 }).catch(() => null);
    const hub = await L.evaluate(() => (document.querySelector('#cmHub .cmmini .cmmh') || {}).textContent || '');
    ok(/^متصدرو الترتيب — /.test(hub.trim()), `وفي بطاقة الردهة أحدث المنشورات بعنوانه («${hub.trim()}»)`);
    // الفرنسية: العنوان بلغة الواجهة
    await L.evaluate(() => { S.lang = 'fr'; cmOpen({ from: 'test' }); });
    await L.waitForSelector(`.sheet.cm article.cmcard[data-id="${dpid}"] h3`, { timeout: 15000 });
    const fr = await L.evaluate(id => document.querySelector(`.sheet.cm article.cmcard[data-id="${id}"] h3`).textContent.trim(), dpid);
    ok(/^Les leaders du classement — \d{1,2} \S+ \d{4}$/.test(fr), `وبالفرنسية («${fr}»)`);
    await L.evaluate(() => { S.lang = 'ar'; });
    await closeSheets(L);
    // اليوم التالي: المقارنة بالمنشور السابق
    sql(`update qt_cm_daily set day = day - 1; update qt_progress set points = 9900 where alias = 'خديجة'; update qt_progress set points = 8000 where alias = 'عمر';`);
    await L.evaluate(() => { CM.dailyDay = null; return cmDaily(); });
    const dp2 = +sql(`select post_id from qt_cm_daily where day = qt_tok_day()`);
    await L.evaluate(() => { cmOpen({ from: 'test' }); });
    await L.waitForSelector(`.sheet.cm article.cmcard[data-id="${dp2}"] .cmboard`, { timeout: 15000 });
    const mv = await L.evaluate(id => [...document.querySelectorAll(`.sheet.cm article.cmcard[data-id="${id}"] .cmbl:not(.wk) li`)]
      .map(li => li.querySelector('bdi').textContent.trim() + ':' + ((li.querySelector('.cmbmv') || {}).textContent || '')), dp2);
    ok(mv.join(',') === 'خديجة:▲2,ريم:▼1,يوسف:▼1,عمر:جديد,أيوب:▼1', `المنشور التالي بفرق المرتبة عن السابق و«جديد» (${mv.join('، ')})`);
    await L.screenshot({ path: OUT + '/v830-board2.png' });
    // 320 بكسل: السؤال بزره، واللوحة
    await L.setViewportSize({ width: 320, height: 700 });
    ok(await noHScroll(L), 'اللوحة في 320 بكسل دون فيض أفقي');
    await closeSheets(L);
    await L.evaluate(() => { S.cfg.cmn.off = 1; saveCfg(); openQuiz('labour'); });
    await L.waitForSelector('#quiz:not(.hidden) #qcm');
    ok(await noHScroll(L) && await L.evaluate(() => { const r = document.querySelector('#quiz #qcm').getBoundingClientRect(); return r.right <= innerWidth + 1 && r.left >= -1; }),
       'وصفحة السؤال بزر «المجتمع» في 320 بكسل دون فيض');
    await L.screenshot({ path: OUT + '/v830-q320.png' });
    await L.evaluate(() => closeQuiz());
    // الاسم المستعار وحده: الزر يدعو إلى الدخول بـ Google ولا ينشر
    const P = await device(browser, 'P');
    await enter(P, 'نوال');
    await P.evaluate(() => { S.p.ach = ACH.map(a => a.id); openQuiz('labour'); });
    await P.waitForSelector('#quiz:not(.hidden) #qcm');
    const before = sql(`select count(*) from qt_cm_posts`);
    await P.click('#quiz #qcm');
    await P.waitForSelector('.sheet', { timeout: 8000 });
    ok(await P.evaluate(() => !document.querySelector('.sheet.cmw')) && sql(`select count(*) from qt_cm_posts`) === before,
       'والاسم المستعار وحده: الزر يدعوه إلى الدخول بـ Google، ولا ينشر');
  } catch (e) { errs.push('exception: ' + (e && e.stack || e)); console.log('✗ exception', e); }
  await browser.close();
  const real = errs.filter(e => !/pageerror: ResizeObserver/.test(e));
  if (real.length) { console.log(real.join('\n')); console.log(`✗ v8.30: ${real.length} مشكلة`); process.exit(1); }
  console.log('✓ v8.30 (زر «المجتمع» في السؤال، والاقتراح بعد الجواب، والمشاركة دون تعليق، ومتصدرو الترتيب كل يوم): لا أخطاء');
})();
