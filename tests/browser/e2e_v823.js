// v8.23 — المشاركة في «مجتمع القانونيين» وقسمه في جواب TAHIRO AI، في متصفح حقيقي على Postgres حقيقي بكل الهجرات (ومنها v8.23):
//   زر «شارك في المجتمع» تحت المادة في النصوص القانونية وتحت القرار في مكتبة القرارات؛ ونافذة الكتابة بمعاينة المرفق من نسخة التطبيق
//   (دون تصنيف «سؤال QCM» معه) وتعليق قصير يكفي؛ والنشر بمرفقه (التحقق في الخادم، ثم الفحص)؛ والبطاقة في الصفحة العامة بالمرفق من
//   مكتبة الخادم وزر يفتحه في النصوص أو في مكتبة القرارات؛ ومرفق لم يعد في المكتبة؛ وجواب TAHIRO AI بقسم «من مجتمع القانونيين»
//   بين المكتبة والشرح ومفتاح المنشور زراً وبطاقة المنشورات تحته تفتحه؛ والفرنسية، و320 بكسل دون فيض أفقي.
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


// المادة 14 من مدونة الشغل وقرار من مكتبة التطبيق نفسها في القاعدة (البقية لا تلزم الاختبار)
const LAB = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'corpus', 'labour.json'), 'utf8'));
const LIDX = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'corpus', 'index.json'), 'utf8')).laws.find(l => l.slug === 'labour');
const A14 = LAB.items.find(a => String(a.n) === '14');
sql(`insert into qt_laws (slug, title, word, stamp) values ('labour', ${dq(LIDX.title)}, 'المادة', 't') on conflict (slug) do nothing`);
sql(`insert into qt_law_articles (slug, n, ord, label, path, body, stamp) values ('labour', '14', 14, ${dq(A14.label || 'المادة 14')}, null, ${dq(A14.text)}, 't')
     on conflict (slug, n) do nothing`);
const JIDX = JSON.parse(fs.readFileSync(path.join(ROOT, 'dist', 'app', 'juris', 'index.json'), 'utf8'));
const JR = JIDX.rows.find(r => r[9]) || JIDX.rows[0], JID = JR[0];
sql(`insert into qt_juris (id, court, num, date, ch, title, principle, body, stamp) values (${dq(JID)}, ${JR[1] ? "'محكمة النقض'" : "'المجلس الأعلى'"}, ${dq(String(JR[2]))},
     ${dq(JR[3])}, '', ${dq(JR[8] || '')}, ${dq(JR[9] || 'قاعدة القرار')}, 'نص القرار', 't') on conflict (id) do nothing`);
const noHScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

(async () => {
  const browser = await chromium.launch();
  const G = await device(browser, 'G');
  await enter(G, 'سلمى');
  const ug = await google(G);
  // ملف المجتمع وموافقة قواعده من قبل (مسارهما في e2e_v821)
  rpc(ug, 'qt_cm_me', { p_alias: 'سلمى', p_seed: 1 }); rpc(ug, 'qt_cm_eula', { p_v: '2026-12-23' });
  await G.evaluate(() => { CM.me = null; CM.at = 0; });

  // ===== 1) مادة من النصوص القانونية =====
  await G.evaluate(() => { openTexts('labour', '14'); });
  await G.waitForSelector('#txv [data-x="cm"]', { timeout: 15000 });
  ok(/شارك في المجتمع/.test(await G.textContent('#txv [data-x="cm"]')), 'زر «شارك في المجتمع» تحت المادة في النصوص القانونية');
  await G.click('#txv [data-x="cm"]');
  await G.waitForSelector('.sheet.cmw #cmwr .cmref', { timeout: 10000 });
  const prev = await G.textContent('.sheet.cmw #cmwr');
  const chips = await G.$$eval('.sheet.cmw .cmwcat .cmty', b => b.map(x => x.dataset.c));
  ok(/المادة المرفقة/.test(prev) && /المادة 14/.test(prev) && prev.includes(LIDX.title) && prev.includes(A14.text.replace(/\s+/g, ' ').slice(0, 40))
     && !chips.includes('qcm') && await G.evaluate(() => document.querySelector('.sheet.cmw .cmwcat .cmty[aria-pressed="true"]').dataset.c) === 'discussion',
     'نافذة الكتابة: معاينة المادة من نسخة التطبيق (عنوانها وقانونها ومطلع نصها)، والتصنيف «نقاش» افتراضياً، ولا «سؤال QCM» مع المرفق');
  ok(/علّق على ما تشاركه/.test(await G.getAttribute('.sheet.cmw #cmwb', 'placeholder')), 'ونص التعليق يدعو إلى التعليق على المرفق');
  await G.setViewportSize({ width: 320, height: 700 });
  ok(await noHScroll(G), 'نافذة الكتابة بالمرفق في 320 بكسل دون فيض أفقي');
  await G.screenshot({ path: OUT + '/v823-compose-art.png' });
  await G.setViewportSize({ width: 390, height: 844 });
  await G.fill('.sheet.cmw #cmwt', 'فترة الاختبار للأطر');
  await G.fill('.sheet.cmw #cmwb', 'هل تجدد؟');
  APP.length = 0;
  await G.click('.sheet.cmw #cmwS');
  ok(await toastHas(G, /نُشر|منشور/), 'تعليق قصير يكفي مع المرفق، والنشر بعد الفحص');
  const p1 = sql(`select id || '|' || ref_kind || ':' || ref_id || '|' || status from qt_cm_posts where uid = '${ug}' order by id desc limit 1`).split('|');
  ok(p1[1] === 'law:labour:14' && p1[2] === 'published' && APP.includes('qt_cm_post_create'), 'في الخادم: مرجع المرفق وحده (القانون ورقم المادة)، والمنشور منشور');

  // ===== 2) قرار لمحكمة النقض =====
  await closeSheets(G);
  await G.evaluate(id => { openJuris(id); }, JID);
  await G.waitForSelector('#sheets [data-x="cm"]', { timeout: 15000 });
  await G.click('#sheets [data-x="cm"]');
  await G.waitForSelector('.sheet.cmw #cmwr .cmref.ju', { timeout: 10000 });
  const pj = await G.textContent('.sheet.cmw #cmwr');
  ok(/القرار المرفق/.test(pj) && pj.includes(String(JR[2])), 'القرار: زر المشاركة، ومعاينته في نافذة الكتابة برقمه ومحكمته');
  await G.fill('.sheet.cmw #cmwb', 'قرار يستحق النقاش في الغرفة.');
  await G.click('.sheet.cmw #cmwS');
  await toastHas(G, /نُشر|منشور/);
  const p2 = sql(`select id || '|' || ref_kind || ':' || ref_id from qt_cm_posts where uid = '${ug}' order by id desc limit 1`).split('|');
  ok(p2[1] === 'ju:' + JID, 'في الخادم: معرّف القرار مرجعاً');

  // ===== 3) البطاقة في الصفحة العامة، وفتح المرفق =====
  await closeSheets(G);
  await G.evaluate(() => { cmOpen({ from: 'test' }); });
  await G.waitForSelector(`.sheet.cm .cmcard[data-id="${p1[0]}"] .cmref`, { timeout: 10000 });
  const card = await G.textContent(`.sheet.cm .cmcard[data-id="${p1[0]}"] .cmref`);
  ok(/المادة 14/.test(card) && card.includes(LIDX.title) && /افتح النص/.test(card), 'البطاقة: المادة المرفقة من مكتبة الخادم (عنوانها وقانونها ومطلعها) وزر «افتح النص»');
  ok(/افتح القرار/.test(await G.textContent(`.sheet.cm .cmcard[data-id="${p2[0]}"] .cmref.ju`)), 'وبطاقة القرار بزر «افتح القرار»');
  await G.click(`.sheet.cm .cmcard[data-id="${p1[0]}"] [data-a="oref"]`);
  await G.waitForFunction(() => /المادة 14/.test((document.querySelector('#txv .txhead h2') || {}).textContent || ''), null, { timeout: 15000 }).catch(() => null);
  ok(/المادة 14/.test(await G.evaluate(() => (document.querySelector('#txv .txhead h2') || {}).textContent || '')), '«افتح النص» يفتح المادة نفسها في النصوص القانونية');
  await G.screenshot({ path: OUT + '/v823-card.png' });
  // مرفق لم يعد في مكتبة الخادم
  sql(`delete from qt_law_articles where slug = 'labour' and n = '14'`);
  await closeSheets(G);
  await G.evaluate(id => { cmPost(id); }, +p1[0]);
  await G.waitForSelector('.sheet.cmpost .cmcard', { timeout: 10000 });
  ok(/لم يعد في مكتبة التطبيق/.test(await G.textContent('.sheet.cmpost .cmcard')), 'مرفق لم يعد في المكتبة: تنبيه مكانه');
  sql(`insert into qt_law_articles (slug, n, ord, label, body, stamp) values ('labour', '14', 14, 'المادة 14', ${dq(A14.text)}, 't')`);

  // ===== 4) قسم المجتمع في جواب TAHIRO AI =====
  await closeSheets(G);
  await G.evaluate(() => { S.cfg.age18 = true; openTahiro({ from: 'test' }); });
  await G.waitForSelector('#taiList', { timeout: 10000 });
  await G.evaluate(id => {
    TAI.msgs = [{ r: 'u', t: 'هل تجدد فترة الاختبار للأطر؟' }, { r: 'a', d: { mode: 'chat', blocks: [
      { k: 'lib', t: 'تحدد فترة الاختبار للأطر بثلاثة أشهر [labour:14].' }, { k: 'cm', t: 'ناقش أحد الأعضاء تجديدها [cm:' + id + '].' },
      { k: 'ai', t: 'ببساطة: مرة واحدة.' }], next: [], articles: [{ key: 'labour:14', slug: 'labour', n: '14', label: 'المادة 14', title: 'مدونة الشغل', text: 'نص' }],
      community: [{ id, title: 'فترة الاختبار للأطر', name: 'سلمى', cat: 'discussion', at: new Date().toISOString(), excerpt: 'هل تجدد؟' }], guard: true, aiGuard: true } }];
    taiPaint();
  }, +p1[0]);
  await G.waitForSelector('.tsec.cm', { timeout: 8000 });
  const sec = await G.evaluate(() => [...document.querySelectorAll('.tm.a .tsec')].map(s => s.className.split(' ').pop()));
  const cmT = await G.textContent('.tsec.cm');
  ok(sec.join(',') === 'lib,cm,ai' && /من مجتمع القانونيين/.test(cmT) && /لا مصدر أحكام/.test(cmT), 'قسم «من مجتمع القانونيين» بين المكتبة والشرح، بتنبيهه');
  ok(await G.$('.tsec.cm [data-cmo]') && /منشور في المجتمع/.test(await G.textContent('.tsec.cm [data-cmo]')) && !/\[cm:/.test(cmT), 'مفتاح المنشور في النص زرٌّ «منشور في المجتمع»');
  ok(/فترة الاختبار للأطر/.test(await G.textContent('.aiCard.tcm')) && /سلمى/.test(await G.textContent('.aiCard.tcm')), 'وبطاقة المنشورات تحت الجواب بعنوانه واسم صاحبه');
  await G.screenshot({ path: OUT + '/v823-tai.png' });
  await G.click('.aiCard.tcm [data-cmo]');
  await G.waitForSelector(`.sheet.cm .cmcard[data-id="${p1[0]}"], .sheet.cmpost .cmcard[data-id="${p1[0]}"]`, { timeout: 10000 }).catch(() => null);
  ok(await G.$(`.sheet .cmcard[data-id="${p1[0]}"]`), 'والضغط عليها يفتح المنشور في المجتمع');

  // ===== 5) بالفرنسية =====
  await closeSheets(G);
  await G.evaluate(() => { S.lang = 'fr'; });
  await G.evaluate(() => { openTexts('labour', '14'); });
  await G.waitForSelector('#txv [data-x="cm"]', { timeout: 15000 });
  ok(/Partager dans la communauté/.test(await G.textContent('#txv [data-x="cm"]')), 'بالفرنسية: «Partager dans la communauté»');
  await G.evaluate(() => { S.lang = 'ar'; });

  await browser.close();
  if (errs.length) { console.log(errs.join('\n')); console.log(`✗ ${errs.length} FAIL`); process.exit(1); }
  console.log('✓ v8.23 (المشاركة في المجتمع وقسمه في الجواب): لا أخطاء');
})().catch(e => { console.error(e); console.log('✗ FAIL: ' + (e && e.message)); process.exit(1); });
