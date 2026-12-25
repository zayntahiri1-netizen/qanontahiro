// v8.25 — في متصفح حقيقي على Postgres حقيقي بكل الهجرات (ومنها v8.25):
//   لا ختم في صور الحسابات: خمس أيقونات، وأيقونة تلقائية من الاسم معلَّمة؛ واسم تلقائي «طالب ####» في شاشة الدخول؛
//   ودخول Google الأول بورقة الاسم الظاهر (طالب ####، أو اسمه في Google، أو اسم بريده، أو غيره) والأيقونة أو صورة حسابه؛
//   ورفع صورة شخصية من الجهاز (تُقصّ في الجهاز، وتُفحص في الخادم، والمرفوضة لا تُحفظ)، ومكانها أيقونتها التلقائية إن تعذّر تحميلها؛
//   والحساب الرسمي «فريق قانون تاهيرو» بشارته ومحتواه الأول (المنشورات والمجموعات، ولا إهداء إليه)؛ ونوع المنشور «عادي» دون عنوان؛
//   والنصف العلوي الجديد للردهة (الحلقة والبلاطات الأربع وشريط المستوى وسؤال اليوم)، و320 بكسل دون فيض أفقي، والوضع الفاتح.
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
const PB = 1099511627776;
const PHOTO = [], FILES = new Map(), BROKEN = new Set(), PHMODE = { next: '' };
let PIC = null;                        // صورة تجريبية (PNG) يرسمها المتصفح نفسه
// دالة الصور في الاختبار: الفحص بديل مبرمج، والحجز والتفعيل بدوال الخادم نفسها (qt_photo_new ثم qt_photo_set)، والملف في «الحاوية» FILES
function photoFn(uid, b) {
  PHOTO.push(b);
  if (b.act === 'sweep') return { ok: true, kind: 'photo', swept: 0 };
  if (PHMODE.next) { const w = PHMODE.next; PHMODE.next = ''; return { ok: false, error: 'unsafe', why: w }; }
  const src = b.src === 'google' ? 'google' : 'upload';
  const buf = src === 'google' ? PIC : Buffer.from(String(b.img || ''), 'base64');
  const mime = src === 'google' ? 'image/png' : (b.mime || 'image/webp');
  const nw = rpc(null, 'qt_photo_new', { p_uid: uid, p_src: src, p_mime: mime, p_bytes: buf.length, p_model: 'test' }, 'service').data;
  if (!nw || !nw.ok) return { ok: false, error: (nw && nw.why) || 'busy' };
  FILES.set(+nw.pid, { buf, mime });
  const st = rpc(null, 'qt_photo_set', { p_uid: uid, p_pid: +nw.pid, p_alias: b.alias || '' }, 'service').data;
  if (!st || !st.ok) return { ok: false, error: 'state' };
  return { ok: true, kind: 'photo', seed: PB + +nw.pid, pid: +nw.pid, path: 'p/' + (+nw.pid).toString(36), src };
}
async function device(browser, name, o = {}) {
  const ctx = await browser.newContext({ viewport: o.viewport || { width: 390, height: 844 }, locale: o.locale || 'ar-MA', serviceWorkers: 'block' });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await ctx.route(/cdn\.jsdelivr\.net\/npm\/@supabase|unpkg\.com\/@supabase/, r => r.fulfill({ contentType: 'application/javascript', body: MOCK_SB }));
  await ctx.route(/pubnub|cdn\.ably\.com|npm\/ably@|gstatic\.com\/firebasejs|googlesyndication|fundingchoicesmessages|googletagservices|doubleclick/, r => r.abort());
  // حاوية الصور العامة (Supabase Storage) وصور حسابات Google: بديلان محليان
  await ctx.route(/\/storage\/v1\/object\/public\/qt-avatars\/p\/[0-9a-z]+$/, r => {
    const pid = parseInt(r.request().url().split('/').pop(), 36), f = FILES.get(pid);
    if (!f || BROKEN.has(pid)) return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
    return r.fulfill({ status: 200, contentType: f.mime, body: f.buf, headers: { 'cache-control': 'no-store' } });
  });
  await ctx.route(/googleusercontent\.com\//, r => r.fulfill({ status: 200, contentType: 'image/png', body: PIC || Buffer.alloc(0) }));
  await ctx.exposeBinding('__sbSignIn', () => { const id = crypto.randomUUID(); sql(`insert into auth.users(id) values ('${id}')`); return id; });
  await ctx.exposeBinding('__sbRpc', (src, uid, fn, args) => { APP.push(fn); return rpc(uid, fn, args); });
  await ctx.exposeBinding('__sbFn', async (src, uid, fname, body) => {
    if (fname === 'qt-ai' && body && body.kind === 'quota') return { data: { ok: true, kind: 'quota', tokens: false, ready: true }, error: null };
    if (fname === 'qt-ai' && body && body.kind === 'cm_check') return { data: cmCheck(uid, body), error: null };
    if (fname === 'qt-ai' && body && body.kind === 'photo') return { data: photoFn(uid, body), error: null };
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
async function enter(page, alias, av) {
  await page.goto(APP_URL);
  await page.waitForSelector('#alias');
  await page.fill('#alias', alias);
  if (av) await page.click(`#lAv [data-av="${av}"]`);
  await page.click('#enter');
  await inLobby(page);
}
// حساب Google: الهوية نفسها (uid) صارت دائمة في القاعدة وفي الجلسة المحفوظة، كما بعد ربط Google
async function google(page, id = {}) {
  const uid = await page.evaluate(() => CS.uid);
  sql(`update auth.users set is_anonymous = false where id = '${uid}'`);
  await page.evaluate(async (id) => { const raw = await Store.get('sb:qt-auth'); const s = JSON.parse(raw); s.user.is_anonymous = false;
    if (id.pic) s.user.identities = [{ provider: 'google', identity_data: { full_name: id.name || '', avatar_url: id.pic } }];
    await Store.set('sb:qt-auth', JSON.stringify(s)); setSessionInfo(s); CM.me = null; CM.at = 0; }, id);
  return uid;
}
// دخول Google الأول من شاشة الدخول: جلسة Google جديدة (لا أسماء له، ولا اسم سابق في الجهاز)، ثم ما يفعله التطبيق بعد العودة من Google
async function googleFirst(page, ident) {
  await page.goto(APP_URL);
  await page.waitForSelector('#alias');
  const uid = crypto.randomUUID();
  sql(`insert into auth.users(id, is_anonymous) values ('${uid}', false)`);
  await page.evaluate(async ({ uid, ident }) => {
    const s = { access_token: 't-' + uid, user: { id: uid, is_anonymous: false, email: ident.email,
      identities: [{ provider: 'google', identity_data: { full_name: ident.name, email: ident.email, avatar_url: ident.pic } }] } };
    await Store.set('sb:qt-auth', JSON.stringify(s)); await sbClient(); await sbAuth();
    setTimeout(() => googleDone('signin'), 0);
  }, { uid, ident });
  await page.waitForSelector('.sheet.gsetup #gsGo', { timeout: 10000 });
  return uid;
}
const toastHas = (page, re) => page.waitForFunction(s => [...document.querySelectorAll('.toast')].some(t => new RegExp(s).test(t.textContent)), re.source, { timeout: 9000 }).then(() => true).catch(() => false);
const closeSheets = page => page.evaluate(() => [...document.querySelector('#sheets').children].forEach(x => x.remove()));
const noHScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const avFile = src => (String(src || '').match(/av-(\d)\.webp/) || [])[1] | 0;
const lobbyAv = page => page.evaluate(() => { const i = document.querySelector('#openProfile img.uav'); return i ? { src: i.getAttribute('src'), ph: i.classList.contains('ph') } : null; });

(async () => {
  const browser = await chromium.launch();
  try {
    // ===== 1) شاشة الدخول: خمس أيقونات (ولا ختم)، والتلقائية معلَّمة، واسم تلقائي =====
    const L = await device(browser, 'L');
    await L.goto(APP_URL);
    await L.waitForSelector('#lAv [data-av]');
    PIC = await L.evaluate(() => { const c = document.createElement('canvas'); c.width = 640; c.height = 480; const g = c.getContext('2d');
      const gr = g.createLinearGradient(0, 0, 0, 480); gr.addColorStop(0, '#6fb7d6'); gr.addColorStop(1, '#f3d27a'); g.fillStyle = gr; g.fillRect(0, 0, 640, 480);
      g.fillStyle = '#f59e42'; g.beginPath(); g.arc(320, 210, 96, 0, Math.PI * 2); g.fill(); g.fillStyle = '#2f6b3b'; g.fillRect(0, 370, 640, 110);
      return c.toDataURL('image/png').split(',')[1]; }).then(b => Buffer.from(b, 'base64'));
    const PICF = path.join(OUT, 'v825-upload.png'); fs.writeFileSync(PICF, PIC);
    await L.fill('#alias', 'سلمى');
    const lg = await L.evaluate(() => ({ n: document.querySelectorAll('#lAv [data-av]').length, seal: !!document.querySelector('#lAv [data-av="0"], #lAv svg'),
      tag: [...document.querySelectorAll('#lAv .avopt.auto')].map(x => +x.dataset.av), want: avAuto(hash('سلمى')),
      auto: (document.querySelector('#lAutoB') || {}).textContent || '' }));
    ok(lg.n === 5 && !lg.seal, 'شاشة الدخول: الأيقونات الخمس، ولا ختم');
    ok(lg.tag.length === 1 && lg.tag[0] === lg.want, `والأيقونة التلقائية لهذا الاسم معلَّمة «تلقائية» (${lg.tag} = ${lg.want})`);
    ok(/^طالب \d{4}$/.test(lg.auto.trim()), `واسم تلقائي جاهز: «${lg.auto.trim()}»`);
    await L.fill('#alias', 'هشام');
    ok(await L.evaluate(() => document.querySelectorAll('#lAv .avopt.auto').length === 1 && +document.querySelector('#lAv .avopt.auto').dataset.av === avAuto(hash('هشام'))), 'وتتغير التلقائية مع الاسم');
    const a1 = (await L.textContent('#lAutoB')).trim();
    await L.click('#lAutoB');
    ok(await L.inputValue('#alias') === a1 && await L.isEnabled('#enter'), 'الضغط على الاسم التلقائي يملأ الحقل');
    let a2 = a1; for (let i = 0; i < 4 && a2 === a1; i++) { await L.click('#lAutoR'); a2 = (await L.textContent('#lAutoB')).trim(); }
    ok(a2 !== a1 && /^طالب \d{4}$/.test(a2), 'وزر يجرّب رقماً آخر');
    await L.fill('#alias', 'سلمى');
    await L.screenshot({ path: OUT + '/v825-login.png' });
    await L.click('#enter');
    await inLobby(L);
    const me1 = await L.evaluate(() => ({ seed: S.user.seed, av: S.p.av || 0, h: hash('سلمى'), svg: !!document.querySelector('#openProfile svg.seal, #openProfile svg') }));
    const lav = await lobbyAv(L);
    ok(me1.seed === me1.h && !me1.av && lav && avFile(lav.src) === 1 + (me1.h % 5) && !me1.svg, `دون اختيار: أيقونته التلقائية (av-${avFile(lav && lav.src)})، لا ختم`);
    ok(sql(`select seed from qt_profiles where alias = 'سلمى'`) === String(me1.h), 'وعلى الخادم بذرة اسمه');

    // ===== 2) الردهة: النصف العلوي الجديد =====
    const HV = await L.evaluate(() => { const h = document.querySelector('#hero'); const r = h.getBoundingClientRect();
      return { cls: h.className, ring: !!h.querySelector('.mring'), seg: h.querySelectorAll('.mring .pt').length, br: BANK.branches.length,
               tiles: [...h.querySelectorAll('.hstats.hs4 .hs')].map(x => x.dataset.k || ''), next: (h.querySelector('.hnext') || {}).textContent || '',
               hello: (document.querySelector('#hHello') || {}).textContent || '', lvl: !!document.querySelector('#hRank .lvl'), ring2: !!document.querySelector('#openProfile'),
               dq: (() => { const k = [...document.querySelectorAll('#tools .tool')].map(t => t.dataset.k); return k[0] === 'daily' && k[1] === 'exam' && !document.getElementById('dailyCard')
                     && !document.getElementById('examCard') && !!document.querySelector('#tools .tool[data-k="daily"] .tst.nw'); })(), h: r.height, w: r.width }; });
    ok(/\bhv\b/.test(HV.cls) && HV.ring && HV.seg === HV.br && HV.h > 150, `بطاقة التقدم: حلقة التمكّن بقطعة لكل فرع (${HV.seg}/${HV.br})، بارتفاعها (${Math.round(HV.h)})`);
    ok(HV.tiles.length === 4, `وأربع بلاطات (${HV.tiles.join('، ')})`);
    ok(/إلى «.+»: \d+ نقطة|أعلى مستوى/.test(HV.next) || HV.next.length > 4, `وشريط المستوى التالي: «${HV.next.trim().slice(0, 40)}»`);
    ok(['صباح الخير', 'مساء الخير'].includes(HV.hello.trim()) && HV.lvl, `والتحية (${HV.hello.trim()}) وشارة المستوى في الرأس`);
    ok(HV.dq, 'وسؤال اليوم وموعد الامتحان قرصان أول الأدوات، ونقطة على سؤال اليوم حتى يُجاب (v8.25.2)');
    // v8.25.1: الأدوات أقراص دائرية تحت كل منها اسمها، كلها ظاهرة دون تمرير، في صفوف متوازنة كل منها في الوسط
    const toolsGrid = page => page.evaluate(() => { const el = document.getElementById('tools'), er = el.getBoundingClientRect();
      const it = [...el.querySelectorAll('.tool')].map(t => { const c = t.querySelector('.tic'), cr = c.getBoundingClientRect(), n = t.querySelector('.tnm'), nr = n.getBoundingClientRect();
        const fs = parseFloat(getComputedStyle(n).fontSize);
        return { top: Math.round(t.getBoundingClientRect().top), l: cr.left, r: cr.right, w: Math.round(cr.width), h: Math.round(cr.height), rad: getComputedStyle(c).borderRadius,
                 below: nr.top >= cr.bottom - 1, clip: n.scrollHeight - n.clientHeight > fs * .6 || n.scrollWidth > n.clientWidth + 2, txt: n.textContent.trim() }; });
      const rows = []; it.forEach(i => { const r = rows.find(x => Math.abs(x.top - i.top) < 4); if (r) r.items.push(i); else rows.push({ top: i.top, items: [i] }); });
      const pad = parseFloat(getComputedStyle(el).paddingLeft);
      return { tg: el.classList.contains('tg'), n: it.length, sizes: rows.map(r => r.items.length), noscroll: el.scrollWidth <= el.clientWidth + 1,
               inside: it.every(i => i.l >= er.left + pad - 2 && i.r <= er.right - pad + 2), round: it.every(i => i.w === i.h && i.w >= 44 && i.w <= 60 && /50%|9999|[3-9]\dpx/.test(i.rad)),
               below: it.every(i => i.below && i.txt.length > 0), clipped: it.filter(i => i.clip).map(i => i.txt), circle: it[0].w,
               centered: rows.every(r => { const L = Math.min(...r.items.map(i => i.l)) - er.left, R = er.right - Math.max(...r.items.map(i => i.r)); return Math.abs(L - R) < 3; }) }; });
    let TG = await toolsGrid(L);
    ok(TG.tg && TG.n >= 9 && TG.noscroll && TG.inside, `الأدوات كلها ظاهرة دون تمرير أفقي (${TG.n} أداة)`);
    ok(TG.round && TG.below, `كل أداة قرص دائري (${TG.circle} بكسل) تحته اسمها`);
    ok(Math.max(...TG.sizes) - Math.min(...TG.sizes) <= 1 && TG.sizes.every((x, i, a) => i === 0 || x <= a[i - 1]) && TG.sizes[0] >= 4 && TG.sizes.length <= 3 && TG.centered,
       `في صفوف متوازنة كل منها في الوسط (${TG.sizes.join(' و')})`);
    ok(!TG.clipped.length, 'ولا اسم مقطوع: سطران على الأكثر ' + TG.clipped.join('، '));
    await L.evaluate(() => { const c = document.getElementById('consent'); if (c) c.classList.add('hidden'); window.scrollTo(0, 0); });
    await sleep(300);
    await L.screenshot({ path: OUT + '/v825-lobby.png' });
    await L.evaluate(() => { document.documentElement.dataset.theme = 'light'; paintLobby(); const c = document.getElementById('consent'); if (c) c.classList.add('hidden'); });
    await sleep(350);
    const lightBg = await L.evaluate(() => getComputedStyle(document.querySelector('#hero')).backgroundColor);
    await L.screenshot({ path: OUT + '/v825-lobby-light.png' });
    await L.evaluate(() => { document.documentElement.dataset.theme = 'dark'; paintLobby(); });
    ok(!!lightBg, `الوضع الفاتح يُرسم (${lightBg})`);
    await L.setViewportSize({ width: 320, height: 700 });
    await sleep(400);
    ok(await noHScroll(L), 'الردهة في 320 بكسل دون فيض أفقي');
    TG = await toolsGrid(L);
    ok(TG.noscroll && TG.inside && TG.round && !TG.clipped.length && Math.max(...TG.sizes) - Math.min(...TG.sizes) <= 1 && TG.sizes[0] >= 3 && TG.centered,
       `والأدوات في 320 بكسل: كلها ظاهرة، أقراص ${TG.circle} بكسل، صفوف ${TG.sizes.join(' و')}`);
    for (const lg of ['fr', 'en']) {
      await L.setViewportSize({ width: 390, height: 844 });
      await L.evaluate(l => { S.lang = l; paintLobby(); }, lg); await sleep(350);
      TG = await toolsGrid(L);
      ok(TG.noscroll && TG.round && !TG.clipped.length && Math.max(...TG.sizes) - Math.min(...TG.sizes) <= 1, `${lg}: الأسماء الأطول في سطرين دون قطع (${TG.sizes.join(' و')})`);
    }
    await L.evaluate(() => { S.lang = 'ar'; paintLobby(); });
    await L.setViewportSize({ width: 320, height: 700 }); await sleep(300);
    await L.screenshot({ path: OUT + '/v825-lobby-320.png' });
    await L.setViewportSize({ width: 390, height: 844 });

    // ===== 3) تغيير الصورة: خمس أيقونات، والصورة لحساب Google وحده =====
    await L.click('#openProfile');
    await L.waitForSelector('#pfAv');
    await L.click('#pfAv');
    await L.waitForSelector('#avP [data-av]');
    const sh = await L.evaluate(() => ({ n: document.querySelectorAll('#avP [data-av]').length, seal: !!document.querySelector('#avP [data-av="0"], #avP svg'),
      now: (document.querySelector('.avnow span') || {}).textContent || '', tag: !!document.querySelector('#avP .avopt.auto'),
      ph: (document.querySelector('#phB') || {}).textContent || '', link: !!document.querySelector('#phB [data-pg]'), up: !!document.querySelector('#phB [data-pu]') }));
    ok(sh.n === 5 && !sh.seal && sh.tag && /التلقائية/.test(sh.now), 'نافذة الصورة: الخمس (ولا ختم)، والحالية «أيقونتك التلقائية»');
    ok(sh.link && !sh.up && /Google/.test(sh.ph), 'والاسم المستعار: رفع الصورة لمن دخل بحساب Google، وزر الدخول به');
    await closeSheets(L);
    const ul = await google(L);
    await L.click('#openProfile'); await L.waitForSelector('#pfAv'); await L.click('#pfAv');
    await L.waitForSelector('#phB [data-pu]');
    ok(!(await L.$('#phB [data-pgo]')), 'حساب Google دون صورة في حسابه: «صورة من جهازي» وحدها');
    await sleep(700);
    await L.screenshot({ path: OUT + '/v825-avsheet.png' });
    let fc = L.waitForEvent('filechooser');
    await L.click('#phB [data-pu]');
    await (await fc).setFiles(PICF);
    await L.waitForSelector('.phprev img', { timeout: 8000 });
    const prev = await L.evaluate(() => { const i = document.querySelector('.phprev img'); return { src: i.getAttribute('src').slice(0, 30), w: i.naturalWidth, h: i.naturalHeight }; });
    ok(/^data:image\/(webp|jpeg)/.test(prev.src) && prev.w === 256 && prev.h === 256, `معاينة قبل الإرسال: مربع 256 من وسط الصورة (${prev.w}×${prev.h})`);
    await L.click('.sheet [data-v="1"]');
    await L.waitForFunction(() => phPid(S.user.seed) > 0, null, { timeout: 8000 });
    const ph1 = PHOTO.at(-1), seedP = await L.evaluate(() => S.user.seed), pid1 = seedP - PB;
    ok(ph1 && ph1.src === 'upload' && ph1.alias === 'سلمى' && /^image\/(webp|jpeg)$/.test(ph1.mime) && Buffer.from(ph1.img, 'base64').length < 60000,
       `أُرسلت الصورة المقصوصة وحدها (${ph1 && ph1.mime}، ${ph1 && Buffer.from(ph1.img, 'base64').length} بايت) مع اسمه`);
    await L.waitForFunction(() => { const i = document.querySelector('#openProfile img.uav'); return i && /qt-avatars\/p\//.test(i.src) && i.complete && i.naturalWidth > 0; }, null, { timeout: 8000 }).catch(() => null);
    const lav2 = await lobbyAv(L);
    ok(lav2 && lav2.ph && lav2.src.endsWith('/storage/v1/object/public/qt-avatars/p/' + pid1.toString(36)), 'صورته في الردهة من الحاوية العامة');
    ok(sql(`select seed from qt_profiles where alias = 'سلمى'`) === String(seedP) && sql(`select status from qt_photos where pid = ${pid1}`) === 'live'
       && await L.evaluate(() => S.p.av === S.user.seed), 'وعلى الخادم (بذرة الاسم، والصورة حية) وفي التقدم');
    ok(await toastHas(L, /صارت صورتك الشخصية/), 'ورسالة القبول');
    await L.evaluate(() => { const c = document.getElementById('consent'); if (c) c.classList.add('hidden'); window.scrollTo(0, 0); });
    await sleep(300);
    await L.screenshot({ path: OUT + '/v825-lobby-photo.png' });
    // المرفوضة
    await closeSheets(L);
    await L.click('#openProfile'); await L.waitForSelector('#pfAv'); await L.click('#pfAv'); await L.waitForSelector('#phB [data-pu]');
    ok(/صورتك المرفوعة/.test(await L.textContent('.avnow')), 'نافذة الصورة تعرض صورته الحالية');
    PHMODE.next = 'sexual';
    fc = L.waitForEvent('filechooser');
    await L.click('#phB [data-pu]');
    await (await fc).setFiles(PICF);
    await L.waitForSelector('.phprev img', { timeout: 8000 });
    await L.click('.sheet [data-v="1"]');
    ok(await toastHas(L, /لا تصلح هذه الصورة/), 'صورة مرفوضة في الفحص: رسالة واضحة');
    ok(await L.evaluate(s => S.user.seed === s, seedP) && sql(`select count(*) from qt_photos where uid = '${ul}'`) === '1', 'وتبقى صورته، ولا يُحفظ شيء');
    // صورة تعذّر تحميلها: أيقونتها التلقائية مكانها
    BROKEN.add(424242);
    const fb = await L.evaluate(async (s) => { const d = document.createElement('div'); d.innerHTML = uav(s, 40); document.body.appendChild(d);
      const i = d.querySelector('img'); for (let k = 0; k < 40 && /qt-avatars/.test(i.src); k++) await new Promise(r => setTimeout(r, 100));
      const out = { src: i.getAttribute('src'), want: IMG['av:' + avAuto(424242)], ph: i.classList.contains('ph') }; d.remove(); return out; }, PB + 424242);
    ok(fb.src === fb.want && !fb.ph, 'صورة لم تُحمَّل (حُذفت أو لا اتصال): أيقونتها التلقائية مكانها');
    // العودة إلى أيقونة: تُزال الصورة
    await L.click('#avP [data-av="2"]');
    await L.waitForFunction(() => S.user.seed === 2, null, { timeout: 5000 });
    await sleep(800);
    ok(sql(`select seed from qt_profiles where alias = 'سلمى'`) === '2' && sql(`select status from qt_photos where pid = ${pid1}`) === 'gone'
       && PHOTO.some(x => x.act === 'sweep') && avFile((await lobbyAv(L)).src) === 2, 'اختيار أيقونة: تُزال الصورة (وتُحذف من الحاوية)، وتظهر الأيقونة');
    await closeSheets(L);

    // ===== 4) دخول Google الأول: الاسم الظاهر والأيقونة أو صورة الحساب =====
    const G1 = await device(browser, 'G1');
    const ug1 = await googleFirst(G1, { name: 'Youssef El Alaoui', email: 'youssef.alaoui@example.com', pic: 'https://lh3.googleusercontent.com/a/test-one=s96-c' });
    const gs = await G1.evaluate(() => ({ names: [...document.querySelectorAll('.gsetup .gsn')].map(b => b.dataset.k + '=' + b.querySelector('b').textContent.trim()),
      sel: (document.querySelector('.gsetup .gsn[aria-checked="true"]') || {}).dataset?.k, av: document.querySelectorAll('#gsAv [data-av]').length,
      seal: !!document.querySelector('#gsAv [data-av="0"]'), tag: !!document.querySelector('#gsAv .avopt.auto'),
      up: !!document.querySelector('#gsPh [data-pu]'), gpic: !!document.querySelector('#gsPh [data-pgo]'), mail: document.querySelector('.gsetup').textContent.includes('@') }));
    ok(gs.names.length === 4 && /^auto=طالب \d{4}$/.test(gs.names[0]) && gs.names[1] === 'gname=Youssef El Alaoui' && gs.names[2] === 'mail=youssef.alaoui' && /^own=/.test(gs.names[3]) && gs.sel === 'auto',
       `ورقة Google الأولى: «طالب ####» (افتراضياً)، واسمه في Google، والاسم في بريده، أو غيره (${gs.names.join(' | ')})`);
    ok(!gs.mail, 'والبريد نفسه لا يظهر');
    ok(gs.av === 5 && !gs.seal && gs.tag && gs.up && gs.gpic, 'والأيقونات الخمس والتلقائية، ورفع صورة أو صورة حسابه في Google');
    await sleep(700);
    await G1.screenshot({ path: OUT + '/v825-gsetup.png' });
    await G1.click('.gsetup .gsn[data-k="gname"]');
    await G1.click('#gsAv [data-av="3"]');
    await G1.click('#gsGo');
    await inLobby(G1);
    ok(await G1.evaluate(() => S.user.alias === 'Youssef El Alaoui' && S.user.seed === 3) && avFile((await lobbyAv(G1)).src) === 3,
       'دخل باسمه في Google وبالأيقونة التي اختارها');
    ok(sql(`select seed || '|' || owner from qt_profiles where alias = 'Youssef El Alaoui'`) === `3|${ug1}`, 'والاسم محجوز لحسابه على الخادم بأيقونته');

    const G2 = await device(browser, 'G2');
    const ug2 = await googleFirst(G2, { name: 'نادية برادة', email: 'nadia.berrada@example.com', pic: 'https://lh3.googleusercontent.com/a/test-two=s96-c' });
    await G2.click('.gsetup .gsn[data-k="mail"]');
    await G2.click('#gsPh [data-pgo]');
    await G2.waitForSelector('.phprev img');
    ok(/googleusercontent\.com/.test(await G2.getAttribute('.phprev img', 'src')), 'صورة حسابه في Google: معاينة قبل الاستعمال');
    await G2.click('.sheet:not(.gsetup) [data-v="1"]');
    await G2.waitForFunction(() => /googleusercontent/.test((document.querySelector('#gsMe img') || {}).src || ''), null, { timeout: 4000 }).catch(() => null);
    ok(/googleusercontent/.test(await G2.evaluate(() => (document.querySelector('#gsMe img') || {}).src || '')), 'وتظهر في الورقة');
    await G2.click('#gsGo');
    await inLobby(G2);
    await G2.waitForFunction(() => phPid(S.user.seed) > 0, null, { timeout: 15000 }).catch(() => null);
    const g2 = await G2.evaluate(() => ({ a: S.user.alias, sd: S.user.seed }));
    ok(g2.a === 'nadia.berrada' && g2.sd > PB && PHOTO.some(x => x.src === 'google' && x.alias === 'nadia.berrada'), `دخل باسم بريده، وصورة حسابه في Google بعد فحصها (${g2.a})`);
    ok(sql(`select src || '|' || status from qt_photos where uid = '${ug2}'`) === 'google|live' && sql(`select seed from qt_profiles where alias = 'nadia.berrada'`) === String(g2.sd),
       'وعلى الخادم: صورته من Google، حية، بذرةً لاسمه');

    const G3 = await device(browser, 'G3');
    await googleFirst(G3, { name: 'X', email: 'x@example.com', pic: '' });
    ok(await G3.evaluate(() => document.querySelectorAll('.gsetup .gsn').length === 2 && !document.querySelector('#gsPh [data-pgo]')),
       'اسم Google قصير جداً وبريد بحرف واحد: «طالب ####» أو اسم يكتبه، ولا صورة Google');
    await closeSheets(G3);
    await inLobby(G3);
    const g3 = await G3.evaluate(() => ({ a: S.user.alias, sd: S.user.seed, h: hash(S.user.alias) }));
    ok(/^طالب \d{4}$/.test(g3.a) && g3.sd === g3.h, `أغلق الورقة: دخل باسم تلقائي (${g3.a}) وأيقونته التلقائية`);

    // ===== 5) المجتمع: الحساب الرسمي ومحتواه، ونوع «عادي» =====
    rpc(ul, 'qt_cm_me', { p_alias: 'سلمى', p_seed: 2 }); rpc(ul, 'qt_cm_eula', { p_v: '2026-12-23' });
    sql(`select qt_tok_open('${ul}')`);
    const OFF = 'a0000000-0000-4000-8000-000000000001';
    const welcome = +sql(`select id from qt_cm_posts where uid = '${OFF}' order by id limit 1`);
    const RAIN = /rgb\(63, 208, 201\)|rgb\(139, 124, 255\)|rgb\(217, 174, 92\)/;          // ألوان قوس قزح القديمة (#3FD0C9 و#8B7CFF و#D9AE5C)
    const BLUE = /rgb\(61, 142, 247\)|rgb\(34, 102, 216\)/;                                  // #3D8EF7 ← #2266D8
    // v8.25.2: بطاقة «مجتمع القانونيين» في الردهة
    await L.evaluate(() => { CM.preview = null; CM.previewAt = 0; paintLobby(); const h = document.getElementById('cmHub'); if (h) h.scrollIntoView({ block: 'center' }); });
    await L.waitForSelector('#cmHub:not(.hidden) .cmhi', { timeout: 10000 }).catch(() => null);
    await sleep(600);
    const HB = await L.evaluate(() => { const i = document.querySelector('#cmHub .cmhi'), h = document.querySelector('#cmHub .cmht h2'), b = document.querySelector('#cmHub .cmhbtn.prim');
      return i && h && b ? { ic: getComputedStyle(i).backgroundColor, img: getComputedStyle(i).backgroundImage, t: getComputedStyle(h).color, b: getComputedStyle(b).backgroundImage, bc: getComputedStyle(b).color } : null; });
    ok(HB && HB.ic === 'rgb(211, 233, 255)' && HB.img === 'none' && HB.t === 'rgb(169, 213, 255)' && BLUE.test(HB.b) && !RAIN.test(HB.b) && HB.bc === 'rgb(255, 255, 255)',
       'بطاقة المجتمع في الردهة: أيقونته زرقاء فاتحة جداً، واسمه أزرق فاتح، وزر الكتابة أزرق ' + JSON.stringify(HB));
    await L.screenshot({ path: OUT + '/v825-hub.png' });
    await L.evaluate(() => { CM.me = null; CM.at = 0; CM.preview = null; CM.previewAt = 0; cmOpen(); });
    await L.waitForSelector(`.sheet.cm article.cmcard[data-id="${welcome}"]`, { timeout: 15000 });
    const card = await L.evaluate(id => { const c = document.querySelector(`.sheet.cm article.cmcard[data-id="${id}"]`);
      return { name: c.querySelector('.cmnm b').textContent.trim(), off: !!c.querySelector('.cmoff'), brand: !!c.querySelector('img.uav.brd'),
               gift: !!c.querySelector('[data-a="gift"]'), kind: c.querySelector('.cmcat').textContent.trim(), n: document.querySelectorAll('.sheet.cm article.cmcard').length }; }, welcome);
    ok(card.name === 'فريق قانون تاهيرو' && card.off && card.brand, 'الصفحة العامة: منشور الترحيب من «فريق قانون تاهيرو» بشارة التطبيق وعلامة الحساب الرسمي');
    ok(!card.gift && card.kind === 'منشور', `ولا إهداء إليه، ونوعه «منشور» (${card.kind})`);
    ok(card.n >= 10, `والصفحة العامة غير فارغة (${card.n} منشوراً)`);
    await L.screenshot({ path: OUT + '/v825-feed.png' });
    // v8.25.2: المجتمع بالأزرق مكان قوس قزح — الأزرار زرقاء بنص أبيض، وأيقونته وأيقونات المجموعات زرقاء فاتحة جداً، واسمه أزرق فاتح
    const CL = await L.evaluate(() => { const cs = s => { const e = document.querySelector(s); return e ? getComputedStyle(e) : null; };
      const fab = cs('#cmFab'), tab = cs('.cmtabs button[aria-selected="true"]'), h2 = cs('.cmti h2');
      return { fab: fab && fab.backgroundImage, fabC: fab && fab.color, tab: tab && tab.backgroundImage, tabC: tab && tab.color, h2: h2 && h2.color, h2bg: h2 && h2.backgroundImage }; });
    ok(BLUE.test(CL.fab) && !RAIN.test(CL.fab) && CL.fabC === 'rgb(255, 255, 255)' && BLUE.test(CL.tab) && !RAIN.test(CL.tab) && CL.tabC === 'rgb(255, 255, 255)',
       'زر «اكتب منشوراً» و«الصفحة العامة» أزرقان بنص أبيض، لا قوس قزح');
    ok(CL.h2 === 'rgb(169, 213, 255)' && CL.h2bg === 'none', `اسم «مجتمع القانونيين» في رأس المجتمع أزرق فاتح (${CL.h2})`);
    await L.evaluate(o => { cmUser(o); }, OFF);
    await L.waitForSelector('.sheet.cmuser .cmuh h2');
    const up = await L.evaluate(() => { const s = document.querySelector('.sheet.cmuser'); return { off: !!s.querySelector('.cmuh .cmoff'), follow: !!s.querySelector('[data-u="follow"]'),
      friend: !!s.querySelector('[data-u="friend"]'), ch: !!s.querySelector('[data-u="challenge"]'), note: (s.querySelector('.cmnodm') || {}).textContent || '' }; });
    ok(up.off && up.follow && !up.friend && !up.ch && up.note.length > 10, 'ملف الحساب الرسمي: المتابعة وحدها وتعريف به (لا صداقة ولا تحدٍّ)');
    await L.evaluate(() => document.querySelectorAll('.sheet.cmuser').forEach(x => x.remove()));
    await L.evaluate(() => cmTab('groups'));
    await L.waitForSelector('#cmga .cmgi2', { timeout: 10000 });
    const gn = await L.$$eval('#cmga .cmgi2 bdi', x => x.map(e => e.textContent.trim()));
    const GV = await L.evaluate(() => { const e = document.querySelector('#cmga .cmgav'); const c = e && getComputedStyle(e); return c ? { bg: c.backgroundColor, img: c.backgroundImage } : {}; });
    ok(GV.bg === 'rgb(211, 233, 255)' && GV.img === 'none', `أيقونات المجموعات زرقاء فاتحة جداً (${GV.bg})`);
    ok(['القانون المدني والالتزامات', 'القانون الجنائي والمسطرة الجنائية', 'مدونة الأسرة', 'قانون الشغل', 'القانون الدستوري والإداري', 'التحضير للمباريات والامتحانات'].every(g => gn.includes(g)),
       'والمجموعات الست في «المجموعات»');
    // نافذة الكتابة: أنواع المنشور، و«عادي» دون عنوان
    await L.evaluate(() => cmCompose({ from: 'test' }));
    await L.waitForSelector('.sheet.cmw .cmwcat .cmty');
    const cw = await L.evaluate(() => ({ ty: [...document.querySelectorAll('.sheet.cmw .cmwcat .cmty')].map(b => b.dataset.c + '=' + b.textContent.trim()),
      on: (document.querySelector('.sheet.cmw .cmty[aria-checked="true"]') || {}).dataset?.c, tf: document.querySelector('#cmwtf').classList.contains('hidden'),
      td: document.querySelector('#cmwtd').textContent.trim() }));
    ok(cw.ty.join('|') === 'general=عادي|article=مقال|discussion=نقاش|qcm=سؤال QCM|update=مستجد' && cw.on === 'general' && cw.tf && /دون عنوان/.test(cw.td),
       `نافذة الكتابة: خمسة أنواع، و«عادي» أولها وافتراضي دون عنوان (${cw.ty.join('، ')})`);
    await L.click('.sheet.cmw .cmty[data-c="article"]');
    ok(await L.evaluate(() => !document.querySelector('#cmwtf').classList.contains('hidden') && document.querySelector('.sheet.cmw .cmty[data-c="article"]').getAttribute('aria-checked') === 'true'
       && !/دون عنوان/.test(document.querySelector('#cmwtd').textContent)), 'و«مقال» بعنوانه ووصفه');
    await sleep(500);
    await L.screenshot({ path: OUT + '/v825-compose.png' });
    await L.click('.sheet.cmw .cmty[data-c="general"]');
    await L.fill('.sheet.cmw #cmwb', 'بدأت اليوم مراجعة أسئلة الالتزامات والعقود، والشرح بعد كل سؤال مفيد جداً.');
    await L.click('.sheet.cmw #cmwS');
    await L.waitForSelector('.sheet.cmw', { state: 'detached', timeout: 10000 }).catch(() => null);
    ok(sql(`select category || '|' || title || '|' || status from qt_cm_posts where uid = '${ul}' order by id desc limit 1`) === 'general||published', 'منشور «عادي» دون عنوان: نُشر بنوعه');
    await closeSheets(L);
    await L.setViewportSize({ width: 320, height: 700 });
    await L.evaluate(() => cmCompose({ from: 'test' }));
    await L.waitForSelector('.sheet.cmw .cmwcat .cmty');
    ok(await noHScroll(L), 'نافذة الكتابة في 320 بكسل دون فيض أفقي');
    await closeSheets(L);
  } catch (e) { errs.push('exception: ' + (e && e.stack || e)); console.log('✗ exception', e); }
  await browser.close();
  const real = errs.filter(e => !/^L pageerror: ResizeObserver/.test(e));
  if (real.length) { console.log(real.join('\n')); console.log(`✗ v8.25: ${real.length} مشكلة`); process.exit(1); }
  console.log('✓ v8.25 (الصور والأسماء ودخول Google والحساب الرسمي ونوع «عادي» والردهة): لا أخطاء');
})();
