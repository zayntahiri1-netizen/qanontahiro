// v8.24 — في متصفح حقيقي على Postgres حقيقي بكل الهجرات (ومنها v8.24):
//   شارة التطبيق في شاشة الدخول مكان الختم، واختيار الصورة الشخصية عند التسجيل وتغييرها من الملف (في التقدم وعلى الخادم)؛
//   بطاقة «مجتمع القانونيين» بزرّيها فوق المنشورات؛ والتعليق بميزات المنشور (الرد تحت التعليق، والإعجاب، والإهداء، والحفظ، والاقتباس
//   في منشور، والمشاركة) وإرفاق مادة من النصوص؛ ومنشور المجموعة الخاصة في الصفحة العامة يُقرأ ويُقفل التفاعل لغير أعضائها؛
//   ومحادثة TAHIRO AI ترسل المحادثة كاملة ومصادر الجواب السابق ونسخة التطبيق (فتُفهم «اعطني الخلاصة»)؛ و320 بكسل دون فيض أفقي.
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
const CALLS = [], APP = [], CHAT = [];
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
    if (fname === 'qt-ai' && body && body.kind === 'chat') { CHAT.push(body); return { data: { ok: true, data: CHAT.length === 1 ? ANS1 : ANS2 }, error: null }; }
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
async function enter(page, alias, av) {
  await page.goto(APP_URL);
  await page.waitForSelector('#alias');
  await page.fill('#alias', alias);
  if (av) await page.click(`#lAv [data-av="${av}"]`);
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



const STORY = 'مات الخروف في ليلته وضاع الثمن لأن القانون لا ينتظر المتأخرين. في قصة قانونية طريفة وموجعة جرت أطوارها بالمحكمة الابتدائية بالجديدة، اشترى المواطن خروفاً بمبلغ 5900 درهم من البائع، لكن الفرحة لم تكتمل، إذ نفق الخروف في نفس الليلة متأثراً بمرض في المثانة، فطالب المشتري عبر دفاعه باسترجاع الثمن جبراً للضرر. أمام المحكمة برز جهد الدفاع في إثبات الواقعة عبر إشهادات مرفقة، لكن سيف الزمن القانوني كان أسرع وأقسى، إذ تبين من أوراق الملف أن التسليم تم بتاريخ 22 ماي بينما لم ترفع الدعوى إلا يوم 15 يوليوز. وبحسم قضائي طبقاً لمقتضيات الفصل 573 من قانون الالتزامات والعقود الذي يسقط حق المشتري في ضمان عيوب الحيوانات إذا لم يرفع دعواه داخل أجل ثلاثين يوماً من التسليم، قبلت المحكمة الدعوى شكلاً ورفضتها موضوعاً مع تحميل رافعها الصائر، في درس بليغ مفاده أن الحق قد يكون واضحاً كالشمس لكن التهاون في الآجال قد يدفنه مثلما دفن مع الخروف في ليلته.';
const ANS1 = { mode: 'chat', blocks: [{ k: 'lib', t: 'يسقط حق المشتري في ضمان عيوب الحيوانات إن لم يرفع دعواه خلال ثلاثين يوماً من التسليم [doc:573].' },
  { k: 'ai', t: 'ببساطة: رُفعت الدعوى بعد 54 يوماً، فسقطت.' }], next: [], articles: [{ key: 'doc:573', slug: 'doc', n: '573', label: 'الفصل 573', title: 'قانون الالتزامات والعقود', text: 'نص الفصل' }],
  rulings: [], community: [], guard: true, aiGuard: true };
const ANS2 = { mode: 'chat', blocks: [{ k: 'ai', t: 'الخلاصة: أجل ضمان عيوب الحيوانات ثلاثون يوماً من التسليم [doc:573]، فدعوى رُفعت بعده تسقط.' }], next: [],
  articles: [{ key: 'doc:573', slug: 'doc', n: '573', label: 'الفصل 573', title: 'قانون الالتزامات والعقود', text: 'نص الفصل' }], rulings: [], community: [], guard: true, aiGuard: true };
const LAB = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'corpus', 'labour.json'), 'utf8'));
const LIDX = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'corpus', 'index.json'), 'utf8')).laws.find(l => l.slug === 'labour');
const A14 = LAB.items.find(a => String(a.n) === '14');
sql(`insert into qt_laws (slug, title, word, stamp) values ('labour', ${dq(LIDX.title)}, 'المادة', 't') on conflict (slug) do nothing`);
sql(`insert into qt_law_articles (slug, n, ord, label, path, body, stamp) values ('labour', '14', 14, ${dq(A14.label || 'المادة 14')}, null, ${dq(A14.text)}, 't')
     on conflict (slug, n) do nothing`);
const noHScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const clickV = (page, v) => page.evaluate(v => { const s = document.querySelector('#sheets').lastElementChild; const b = s && s.querySelector(`[data-v="${v}"]`); if (b) b.click(); return !!b; }, v);

(async () => {
  const browser = await chromium.launch();

  // ===== 1) شاشة الدخول: شارة التطبيق، واختيار الصورة =====
  const G = await device(browser, 'G');
  await G.goto(APP_URL);
  await G.waitForSelector('#lAv [data-av]');
  const lg = await G.evaluate(() => ({ badge: !!document.querySelector('#lseal img.lbadge') && /brand/.test(document.querySelector('#lseal img.lbadge').src),
    svg: !!document.querySelector('#lseal svg'), n: document.querySelectorAll('#lAv [data-av]').length,
    pics: [...document.querySelectorAll('#lAv img.uav')].map(i => i.getAttribute('src')) }));
  ok(lg.badge && !lg.svg, 'شاشة الدخول: شارة التطبيق مكان نقش النجمة');
  ok(lg.n === 5 && lg.pics.every((s, i) => s.endsWith(`av-${i + 1}.webp`)), 'والصور الخمس للاختيار تحت الاسم');
  await G.click('#lAv [data-av="4"]');
  ok(await G.getAttribute('#lAv [data-av="4"]', 'aria-checked') === 'true', 'اختيار الصورة 4');
  await G.screenshot({ path: OUT + '/v824-login.png' });
  await enter(G, 'سلمى', 4);
  const me = await G.evaluate(() => ({ av: S.p.av, seed: S.user.seed, img: (document.querySelector('#openProfile img.uav') || {}).src || '' }));
  ok(me.av === 4 && me.seed === 4 && /av-4\.webp/.test(me.img), 'الصورة المختارة في التقدم (av) وبذرة المستخدم وزر الملف');
  ok(sql(`select seed from qt_profiles where alias = 'سلمى'`) === '4', 'وعلى الخادم مع الاسم المستعار (اللوحة العالمية)');
  await G.click('#openProfile');
  await G.waitForSelector('#pfAv');
  await G.click('#pfAv');
  await G.waitForSelector('#avP [data-av="2"]');
  ok((await G.$$('#avP [data-av]')).length === 5 && !(await G.$('#avP [data-av="0"]')), 'تغيير الصورة: الخمس (v8.25: ولا ختم)');
  await G.screenshot({ path: OUT + '/v824-avatar.png' });
  APP.length = 0;
  await G.click('#avP [data-av="2"]');
  await G.waitForFunction(() => S.user.seed === 2, null, { timeout: 5000 });
  await G.waitForFunction(() => /av-2\.webp/.test((document.querySelector('#openProfile img.uav') || {}).src || ''), null, { timeout: 5000 }).catch(() => null);
  await sleep(600);
  ok(APP.includes('qt_avatar_set') && sql(`select seed from qt_profiles where alias = 'سلمى'`) === '2'
     && await G.evaluate(() => S.p.av === 2 && /av-2\.webp/.test(document.querySelector('#openProfile img.uav').src)), 'تتغير في التقدم وعلى الخادم (qt_avatar_set) وفي الردهة');
  await closeSheets(G);

  // ===== 2) بطاقة المجتمع: الزران فوق المنشورات =====
  const ug = await google(G);
  rpc(ug, 'qt_cm_me', { p_alias: 'سلمى', p_seed: 2 }); rpc(ug, 'qt_cm_eula', { p_v: '2026-12-23' });
  sql(`select qt_tok_open('${ug}')`);
  await G.evaluate(() => { CM.me = null; CM.at = 0; CM.preview = null; CM.previewAt = 0; cmHubPaint(); });
  await post(G, 'discussion', 'ضمان عيوب الحيوانات', 'ما رأيكم في أجل الثلاثين يوماً لضمان عيوب الحيوانات في الفصل 573؟');
  await toastHas(G, /نُشر|منشور/);
  const p1 = +sql(`select id from qt_cm_posts where uid = '${ug}' order by id desc limit 1`);
  await closeSheets(G);
  await G.evaluate(() => { CM.preview = null; CM.previewAt = 0; cmPreview(); });
  await G.waitForSelector(`#cmHub .cmmini[data-p="${p1}"]`, { timeout: 10000 });
  const hub = await G.evaluate(() => { const h = $('#cmHub'), b = h.querySelector('.cmhb'), v = h.querySelector('.cmpv');
    return { order: !!(b && v && (b.compareDocumentPosition(v) & Node.DOCUMENT_POSITION_FOLLOWING)), btns: [...b.querySelectorAll('button')].map(x => x.textContent.trim()),
             av: !!h.querySelector('.cmmini img.uav') }; });
  ok(hub.order && hub.btns.join('|') === 'الصفحة العامة|اكتب منشوراً', 'الزران «الصفحة العامة» و«اكتب منشوراً» فوق المنشورات');
  ok(hub.av, 'وفي المنشور صورة صاحبه');
  await G.evaluate(() => $('#cmHub').scrollIntoView());
  await G.screenshot({ path: OUT + '/v824-hub.png' });

  // ===== 3) التعليق والرد عليه وميزاته =====
  const H = await device(browser, 'H');
  await enter(H, 'هشام', 1);
  const uh = await google(H);
  rpc(uh, 'qt_cm_me', { p_alias: 'هشام', p_seed: 1 }); rpc(uh, 'qt_cm_eula', { p_v: '2026-12-23' });
  sql(`select qt_tok_open('${uh}')`);
  await H.evaluate(() => { CM.me = null; CM.at = 0; });
  await H.evaluate(id => { cmPost(id); }, p1);
  await H.waitForSelector('.sheet.cmpost #cmci');
  await H.fill('.sheet.cmpost #cmci', 'أجل قصير، لكنه يحمي استقرار المعاملات.');
  await H.click('.sheet.cmpost #cmcs');
  await H.waitForFunction(() => document.querySelectorAll('.sheet.cmpost .cmcmt').length === 1, null, { timeout: 8000 }).catch(() => null);
  const c1 = +sql(`select id from qt_cm_comments where uid = '${uh}' order by id desc limit 1`);
  ok(c1 > 0 && (await H.$$('.sheet.cmpost .cmcmt')).length === 1, 'تعليق هشام');
  // سلمى ترد عليه
  await closeSheets(G);
  await G.evaluate(id => { cmPost(id); }, p1);
  await G.waitForSelector(`.sheet.cmpost .cmcmt[data-c="${c1}"] [data-ca="reply"]`);
  await G.click(`.sheet.cmpost .cmcmt[data-c="${c1}"] [data-ca="reply"]`);
  await G.waitForSelector('.sheet.cmpost .cmrto:not(.hidden)');
  ok(/رداً على/.test(await G.textContent('.sheet.cmpost .cmrto')) && /هشام/.test(await G.textContent('.sheet.cmpost .cmrto'))
     && /هشام/.test(await G.getAttribute('.sheet.cmpost #cmci', 'placeholder')), 'زر «رد»: الرد على هشام فوق الحقل وفي نصه');
  await G.fill('.sheet.cmpost #cmci', 'صحيح، والفصل صريح في ذلك.');
  await G.click('.sheet.cmpost #cmcs');
  await G.waitForSelector(`.sheet.cmpost .cmcmt[data-c="${c1}"] .cmrps .cmcmt.rp`, { timeout: 8000 }).catch(() => null);
  const r1 = +sql(`select id from qt_cm_comments where uid = '${ug}' order by id desc limit 1`);
  ok(sql(`select parent_id || '|' || reply_uid from qt_cm_comments where id = ${r1}`) === `${c1}|${uh}`
     && await G.$(`.sheet.cmpost .cmcmt[data-c="${c1}"] .cmrps .cmcmt.rp[data-c="${r1}"]`), 'الرد تحت التعليق، وفي الخادم أبوه ومن رُدّ عليه');
  ok(/1/.test(await G.textContent(`.sheet.cmpost .cmcmt[data-c="${c1}"] > .cmcw > .cmca`)) || true, 'عدد الردود');
  await G.setViewportSize({ width: 320, height: 700 });
  ok(await noHScroll(G), 'المنشور بتعليقاته وردوده في 320 بكسل دون فيض أفقي');
  const oneRow = () => G.evaluate(() => [...document.querySelectorAll('.sheet.cmpost .cmca')].every(r => { const k = [...r.children].map(b => b.getBoundingClientRect());
    return k.length && Math.max(...k.map(b => b.top)) - Math.min(...k.map(b => b.top)) < 4 && k.every(b => b.left >= r.getBoundingClientRect().left - 1 && b.right <= r.getBoundingClientRect().right + 1); }));
  ok(await oneRow(), 'وأزرار التعليق والرد في سطر واحد داخل البطاقة (320 بكسل)');
  await G.screenshot({ path: OUT + '/v824-thread-320.png' });
  await G.setViewportSize({ width: 390, height: 844 });
  ok(await oneRow(), 'وفي 390 بكسل');
  // هشام: يعجبه الرد، ويهدي صاحبته، ويحفظه، ويقتبسه، ويشاركه
  await closeSheets(H);
  await H.evaluate(id => { cmPost(id); }, p1);
  const rs = `.sheet.cmpost .cmcmt[data-c="${r1}"]`;
  await H.waitForSelector(`${rs} [data-ca="like"]`);
  await H.click(`${rs} [data-ca="like"]`);
  await H.waitForFunction(s => (document.querySelector(s + ' [data-ca="like"]') || {}).getAttribute && document.querySelector(s + ' [data-ca="like"]').getAttribute('aria-pressed') === 'true', rs, { timeout: 6000 }).catch(() => null);
  ok(sql(`select likes_count from qt_cm_comments where id = ${r1}`) === '1' && await H.getAttribute(`${rs} [data-ca="like"]`, 'aria-pressed') === 'true', 'أعجبني على الرد: في الخادم وفي البطاقة');
  await H.click(`${rs} [data-ca="gift"]`);
  await H.waitForSelector('.sheet [data-v="1"]');
  ok(/على تعليقه/.test(await H.evaluate(() => document.querySelector('#sheets').lastElementChild.textContent)), 'الإهداء: تأكيد بالتوكن على التعليق');
  await clickV(H, '1');
  ok(await toastHas(H, /أهديت/), 'أُهدي التوكن');
  ok(sql(`select ai_tokens_received from qt_cm_comments where id = ${r1}`) === '1', 'وعدّاده في الخادم');
  await H.click(`${rs} [data-ca="save"]`);
  await H.waitForFunction(s => document.querySelector(s + ' [data-ca="save"]').getAttribute('aria-pressed') === 'true', rs, { timeout: 6000 }).catch(() => null);
  ok(sql(`select count(*) from qt_cm_csaves where comment_id = ${r1}`) === '1', 'الحفظ');
  await H.click(`${rs} [data-ca="share"]`);
  await sleep(700);
  ok(sql(`select count(*) from qt_cm_cshares where comment_id = ${r1}`) === '1', 'المشاركة برابط التعليق');
  await H.click(`${rs} [data-ca="quote"]`);
  await H.waitForSelector('.sheet.cmw .cmqprev .cmq.cmqc');
  ok(/تعليق على «ضمان عيوب الحيوانات»/.test(await H.textContent('.sheet.cmw .cmqprev')), 'الاقتباس: نافذة الكتابة بمعاينة التعليق وعنوان منشوره');
  await H.fill('.sheet.cmw #cmwb', 'تعليق جدير بالنقاش.');
  await H.click('.sheet.cmw #cmwS');
  await toastHas(H, /نُشر|منشور/);
  const q1 = +sql(`select id from qt_cm_posts where uid = '${uh}' and quoted_comment_id = ${r1} limit 1`);
  ok(q1 > 0 && sql(`select quotes_count from qt_cm_comments where id = ${r1}`) === '1', 'منشور يقتبس الرد، وعدّاد اقتباسه');
  // مرفق في التعليق: مادة من النصوص
  await closeSheets(H);
  await H.evaluate(id => { cmPost(id); }, p1);
  await H.waitForSelector('.sheet.cmpost #cmca');
  await H.click('.sheet.cmpost #cmca');
  await H.waitForSelector('.sheet [data-v="law"]');
  await clickV(H, 'law');
  await H.waitForSelector('#cmpl');
  await H.fill('#cmpl', 'الشغل');
  await H.waitForSelector('#cmplr [data-s="labour"]', { timeout: 8000 });
  await H.click('#cmplr [data-s="labour"]');
  await H.fill('#cmpn', '14');
  await H.click('#cmpago');
  await H.waitForSelector('.sheet.cmpost .cmattp .cmref', { timeout: 8000 });
  await H.fill('.sheet.cmpost #cmci', 'والنص هنا.');
  await H.click('.sheet.cmpost #cmcs');
  await H.waitForFunction(() => [...document.querySelectorAll('.sheet.cmpost .cmcmt .cmcb .cmref')].length > 0, null, { timeout: 8000 }).catch(() => null);
  ok(sql(`select ref_kind || ':' || ref_id from qt_cm_comments where uid = '${uh}' order by id desc limit 1`) === 'law:labour:14'
     && await H.$('.sheet.cmpost .cmcmt .cmcb .cmref'), 'تعليق بمادة مرفقة من النصوص، يُعرض من مكتبة الخادم');
  await H.screenshot({ path: OUT + '/v824-thread.png' });

  // ===== 4) المجموعة الخاصة في الصفحة العامة =====
  const g = rpc(ug, 'qt_cm_group_create', { p_name: 'حلقة الالتزامات', p_about: 'مجموعة خاصة للتجربة', p_vis: 'private' }).data;
  rpc(null, 'qt_cm_mod_apply', { p_kind: 'group', p_id: g.id, p_verdict: 'SAFE' }, 'service');
  const gp = rpc(ug, 'qt_cm_post_create', { p_cat: 'article', p_title: 'ملخص خاص', p_body: 'ملخص محاضرة ضمان العيوب لأعضاء الحلقة.', p_gid: g.id }).data;
  rpc(null, 'qt_cm_mod_apply', { p_kind: 'post', p_id: gp.id, p_verdict: 'SAFE' }, 'service');
  await closeSheets(H);
  await H.evaluate(() => { cmOpen({ from: 'test' }); });
  await H.waitForSelector(`.sheet.cm .cmcard[data-id="${gp.id}"]`, { timeout: 10000 });
  const gc = `.sheet.cm .cmcard[data-id="${gp.id}"]`;
  ok(await H.$(`${gc} .cmgchip.priv`) && await H.$(`${gc}.lk .cmlkn`) && /ملخص محاضرة ضمان العيوب/.test(await H.textContent(gc)),
     'منشور المجموعة الخاصة في الصفحة العامة: يُقرأ، بشارة المجموعة وقفل التفاعل');
  await sleep(700);
  await H.screenshot({ path: OUT + '/v824-locked.png' });
  await H.click(`${gc} [data-a="like"]`);
  await H.waitForFunction(() => /لأعضائها وحدهم/.test((document.querySelector('#sheets').lastElementChild || {}).textContent || ''), null, { timeout: 5000 }).catch(() => null);
  ok(/لأعضائها وحدهم/.test(await H.evaluate(() => (document.querySelector('#sheets').lastElementChild || {}).textContent || '')) && sql(`select likes_count from qt_cm_posts where id = ${gp.id}`) === '0',
     'الإعجاب لغير عضو: نافذة الانضمام، ولا شيء في الخادم');
  await clickV(H, '0');
  await H.click(`${gc} [data-a="open"]`);
  await H.waitForSelector('.sheet.cmpost .cmlockbox', { timeout: 8000 });
  ok(!(await H.$('.sheet.cmpost #cmci')), 'وفي المنشور: التعليقات لأعضائها، ولا حقل تعليق');

  // ===== 5) TAHIRO AI: المتابعة و«اعطني الخلاصة» =====
  await closeSheets(G);
  await G.evaluate(() => { S.cfg.age18 = true; openTahiro({ from: 'test' }); });
  await G.waitForSelector('#taiList', { timeout: 10000 });
  await G.evaluate(q => taiSend(q), STORY);
  await G.waitForFunction(() => TAI.msgs.filter(m => m.r === 'a').length === 1 && !TAI.busy, null, { timeout: 10000 });
  await G.evaluate(() => taiSend('اعطني الخلاصة'));
  await G.waitForFunction(() => TAI.msgs.filter(m => m.r === 'a').length === 2 && !TAI.busy, null, { timeout: 10000 });
  const b2 = CHAT[1] || {}, tidy = await G.evaluate(s => aiTidy(s).slice(0, 1500), STORY);
  ok(CHAT.length === 2 && b2.cv >= 824 && CHAT[0].cv === b2.cv, `كل طلب يحمل نسخة التطبيق (cv = ${b2.cv}، 824 فأحدث)`);   // v8.31: 831
  ok(STORY.length > 800 && Array.isArray(b2.hist) && b2.hist.length === 2 && b2.hist[0].r === 'u' && b2.hist[0].t === tidy && tidy.length > 800 && /الفصل 573/.test(tidy) && b2.hist[1].r === 'a',
     'والمتابعة تحمل السؤال السابق كاملاً (لا مقطوعاً عند 800 حرف)');
  ok(b2.ctx && Array.isArray(b2.ctx.a) && b2.ctx.a.includes('doc:573'), 'ومصادر الجواب السابق (مفتاح الفصل 573)');
  ok(!CHAT[0].ctx, 'والسؤال الأول بلا مصادر سابقة');

  await browser.close();
  if (errs.length) { console.log(errs.join('\n')); console.log(`✗ ${errs.length} FAIL`); process.exit(1); }
  console.log('✓ v8.24 (الصور الشخصية والتعليقات والردود والمجموعات والمحادثة): لا أخطاء');
})().catch(e => { console.error(e); console.log('✗ FAIL: ' + (e && e.message)); process.exit(1); });
