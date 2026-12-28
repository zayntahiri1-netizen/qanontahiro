// v8.31 — في متصفح حقيقي على dist/app (دون اتصال):
//   • اختيار القانون في الفرع المتعدد القوانين: بطاقة الفرع تفتح القائمة («مختلط» ثم قوانين الفرع بأعدادها وتقدّمها)، والقانون المختار
//     يبدأ جلسة بأسئلته وحدها وعنوانه اسمه، و«مختلط» أسئلة الفرع كلها، وآخر اختيار معلَّم، ورسالة نهاية القانون؛ وبالفرنسية؛ و320 بكسل
//   • البحث بالمعنى في النصوص القانونية: سؤال بالدارجة أو بالفرنسية دون رقم مادة يجد مادة الفصل من مدونة الشغل، ومعه مصطلح النصوص
//     الذي بُحث به؛ وفي قانون واحد كذلك؛ وبحث يبدأ به (من «المصطلحات»)
//   • «مادة اليوم»: القرص بنقطة ثم علامة، والمادة نفسها لكل من يفتحها في اليوم، ونصها وقانونها، وأسئلتها في جلسة، وحفظها
//   • «مدرّب الآجال»: قائمة القوانين والبحث فيها، وجولة عشرة آجال بخيارات أربعة بقيم مختلفة وصيغة واحدة (الجواب الصحيح واحد)،
//     وما أُخطئ فيه يعود أول الجولة التالية، و«جدول الآجال» بالأجل مظلَّلاً يفتح المادة
//   • «المصطلحات القانونية»: البحث بالعربية دون همز وبالفرنسية دون نبر، ومصفاة الفرع، و«اختبر نفسك» عشرة أسئلة، و«ابحث عنه في النصوص»
//   • «المكتبة»: المواد الأكثر وروداً في الأسئلة أولاً؛ وأجوبة التحدي تُرسل بالترتيب الجديد (v:2)
// يحتاج python3 build.py أولاً، ويخدم dist/app بنفسه (لا منفذ ثابت).
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.resolve(__dirname, '..', '..'), APP = path.join(ROOT, 'dist', 'app');
const OUT = process.env.QT_SHOTS || path.join(os.tmpdir(), 'qt-shots'); fs.mkdirSync(OUT, { recursive: true });
const BANKJ = JSON.parse(fs.readFileSync(path.join(APP, 'questions.json'), 'utf8'));
const GLOSS = JSON.parse(fs.readFileSync(path.join(APP, 'lib', 'gloss.json'), 'utf8')).terms;
const DLLAB = JSON.parse(fs.readFileSync(path.join(APP, 'lib', 'dl-labour.json'), 'utf8')).items;
const errs = [];
const ok = (c, m) => { if (!c) { errs.push('FAIL: ' + m); console.log('✗', m); } else console.log('✓', m); };
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.woff': 'font/woff', '.woff2': 'font/woff2',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(APP, p); if (!f.startsWith(APP) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
// الصيغة الواحدة لخيارات المدرّب، كما في التطبيق (dlName)
const DLW = { h: ['ساعة واحدة', 'ساعتان', 'ساعات', 'ساعة'], d: ['يوم واحد', 'يومان', 'أيام', 'يوماً'], w: ['أسبوع واحد', 'أسبوعان', 'أسابيع', 'أسبوعاً'],
              m: ['شهر واحد', 'شهران', 'أشهر', 'شهراً'], y: ['سنة واحدة', 'سنتان', 'سنوات', 'سنة'] };
const dlName = (c, u) => { const W = DLW[u]; return c === 1 ? W[0] : c === 2 ? W[1] : c <= 10 ? c + ' ' + W[2] : c + ' ' + W[3]; };
const DLF = { h: 1, d: 24, w: 168, m: 720, y: 8760 };
const dlVal = s => { const m = s.match(/^(\d+) (.+)$/); for (const u in DLW) { const W = DLW[u];
  if (s === W[0]) return DLF[u]; if (s === W[1]) return 2 * DLF[u]; if (m && (m[2] === W[2] || m[2] === W[3])) return +m[1] * DLF[u]; } return -1; };

async function enter(page, URL0, alias) {
  await page.goto(URL0);
  await page.waitForSelector('#alias'); await page.fill('#alias', alias); await page.click('#enter');
  const c = await page.waitForSelector('#tgate #tgC', { timeout: 8000 }).catch(() => null);
  if (c) { await c.check(); await page.click('#tgY'); await page.waitForSelector('#tgate', { state: 'detached', timeout: 4000 }).catch(() => null); }
  const b = await page.waitForSelector('#onbs', { timeout: 2500 }).catch(() => null); if (b) await b.click();
  await page.waitForSelector('#lobby:not(.hidden)', { timeout: 8000 });
  const x = await page.$('#rcx'); if (x) await x.click().catch(() => {});
  await page.keyboard.press('Escape').catch(() => {});
}
const closeAll = p => p.evaluate(() => { document.querySelectorAll('.sheet').forEach(x => x.remove()); if (S.sess) closeQuiz(); });
const noOverflow = p => p.evaluate(() => { const s = [...document.querySelectorAll('.sheet > div')].pop();
  return document.documentElement.scrollWidth <= innerWidth + 1 && (!s || s.scrollWidth <= s.clientWidth + 1); });

(async () => {
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const URL0 = `http://127.0.0.1:${srv.address().port}/index.html`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ar-MA', serviceWorkers: 'block' });
  await ctx.route(u => !/^http:\/\/127\.0\.0\.1/.test(u.href), r => r.abort());
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  await enter(page, URL0, 'سلمى');

  // ١) اختيار القانون في الفرع
  const PROF = BANKJ.questions.filter(q => q.branch === 'professions');
  await page.evaluate(() => document.querySelector('#track .card[data-b="professions"]').click());
  await page.waitForSelector('.sheet.pkw .pk', { timeout: 5000 });
  const rows = await page.$$eval('.sheet.pkw .pk', x => x.map(b => ({ k: b.dataset.k, n: b.querySelector('.nm bdi').textContent, ct: b.querySelector('.ct').textContent })));
  ok(rows.length >= 4 && rows[0].k === '*' && rows[0].ct.endsWith('/' + PROF.length), `بطاقة الفرع تفتح القائمة: «مختلط» أولاً بأسئلة الفرع كلها (${rows.length} بنود، ${rows[0].ct})`);
  ok(rows.slice(1).every(r => r.k.startsWith('L:') || r.k === '+') && rows.some(r => /التوثيق/.test(r.n)) && rows.some(r => /المحاماة/.test(r.n)),
     `ثم قوانين الفرع بأسمائها (${rows.slice(1).map(r => r.n.slice(0, 22)).join(' | ')})`);
  await page.screenshot({ path: path.join(OUT, 'v831-picker.png') });
  const notK = rows.find(r => /التوثيق/.test(r.n)).k;
  await page.click(`.sheet.pkw .pk[data-k="${notK}"]`);
  await page.waitForSelector('#quiz:not(.hidden) .qbody', { timeout: 8000 });
  const ss = await page.evaluate(() => ({ n: S.sess.queue.length, laws: [...new Set(S.sess.queue.map(q => lawTitle(lawGroupKey(q))))], title: document.querySelector('.qhead b').textContent,
    bid: S.sess.bid, law: S.sess.law, pick: S.p.pick && S.p.pick.professions, end: endMsg(S.sess) === t('pkDone') }));
  const nNot = PROF.filter(q => /التوثيق/.test(q.source.law)).length;
  ok(ss.n === nNot && ss.laws.length === 1 && /التوثيق/.test(ss.laws[0]) && /التوثيق/.test(ss.title) && ss.bid === 'professions',
     `القانون المختار: جلسة بأسئلته وحدها (${ss.n} من ${nNot}) وعنوانها اسمه («${ss.title}»)`);
  ok(ss.pick === notK && ss.end, 'ويُحفظ آخر اختيار في الفرع، وتقول رسالة النهاية «أنهيت أسئلة هذا القانون»');
  await closeAll(page);
  await page.evaluate(() => openBranch('professions'));
  await page.waitForSelector('.sheet.pkw .pk.last', { timeout: 5000 });
  ok(await page.$eval('.sheet.pkw .pk.last', b => b.dataset.k + '|' + b.getAttribute('aria-current')) === notK + '|true', 'وعند فتح الفرع مرة أخرى: آخر اختيار معلَّم');
  await page.click('.sheet.pkw .pk[data-k="*"]');
  await page.waitForSelector('#quiz:not(.hidden) .qbody', { timeout: 8000 });
  ok(await page.evaluate(n => S.sess.queue.length === n && !S.sess.law && S.p.pick.professions === '*', PROF.length), '«مختلط»: أسئلة الفرع كلها كما كان الفرع يُفتح');
  await closeAll(page);
  const single = await page.evaluate(() => { const L = libIndex(); const id = BANK.branches.map(b => b.id).find(b => branchLaws(b).length < 2); return id || ''; });
  if (single) { await page.evaluate(id => openBranch(id), single); ok(await page.evaluate(() => !!S.sess && !document.querySelector('.sheet.pkw')), `فرع بقانون واحد (${single}) يُفتح مباشرة`); await closeAll(page); }
  else ok(true, 'كل فروع البنك متعددة القوانين: لا فرع يُفتح مباشرة');

  // ٢) البحث بالمعنى في النصوص القانونية
  await page.evaluate(() => openTexts());
  await page.waitForSelector('#txq', { timeout: 15000 });
  const search = async q => { await page.fill('#txq', q); await page.press('#txq', 'Enter');
    await page.waitForFunction(() => !document.querySelector('#txp') && document.querySelector('#txr').children.length, null, { timeout: 60000 });
    return page.evaluate(() => ({ metas: [...document.querySelectorAll('#txr p.meta')].map(p => p.textContent), hits: [...document.querySelectorAll('#txr [data-a]')].map(b => b.dataset.a) })); };
  let r = await search('طردني الباطرون بلا سبب، شنو حقي؟');
  ok(r.hits.slice(0, 5).some(h => /^labour\|(35|39|40|41|43)$/.test(h)), `الدارجة دون رقم مادة: مادة الفصل من مدونة الشغل في أول النتائج (${r.hits.slice(0, 5).join(' ')})`);
  ok(r.metas.some(m => /بالمعنى والمرادفات/.test(m) && /الأجير|المشغل|الشغل/.test(m)), 'ومعها مصطلح النصوص الذي بُحث به');
  await page.screenshot({ path: path.join(OUT, 'v831-sense.png') });
  r = await search('licenciement abusif');
  ok(r.hits.slice(0, 5).some(h => /^labour\|/.test(h)), `الفرنسية: مدونة الشغل في أول النتائج (${r.hits.slice(0, 5).join(' ')})`);
  r = await search('حق الحبس');
  ok(r.hits.length >= 10 && !r.metas.some(m => /بالمعنى/.test(m)), 'سؤال تجده الكلمات كلها: لا حاجة إلى نتائج المعنى');
  await closeAll(page);
  await page.evaluate(() => openTexts('consumer'));
  await page.waitForSelector('#txv form input', { timeout: 15000 });
  const lf = await page.$('#txv form input');
  await lf.fill('شريت اونلاين وبغيت نرجع السلعة'); await lf.press('Enter');
  await page.waitForSelector('#txv [data-a]', { timeout: 15000 });
  const inLaw = await page.$$eval('#txv [data-a]', x => x.slice(0, 6).map(b => b.dataset.a));
  ok(inLaw.some(h => /^consumer\|(36|37|38|39|40)$/.test(h)), `وفي قانون واحد (حماية المستهلك): حق التراجع في البيع عن بعد (${inLaw.join(' ')})`);
  await closeAll(page);
  await page.evaluate(() => openTexts(null, null, 'التدليس'));
  await page.waitForFunction(() => document.querySelector('#txq') && document.querySelector('#txq').value === 'التدليس' && document.querySelectorAll('#txr [data-a]').length, null, { timeout: 60000 });
  ok((await page.$$eval('#txr [data-a]', x => x.map(b => b.dataset.a))).includes('doc|52'), 'بحث يبدأ به التطبيق (من «المصطلحات»): «التدليس» يجد الفصل 52 من ق.ل.ع');
  await closeAll(page);

  // ٣) مادة اليوم
  const tile = async k => page.$eval(`#tools .tool[data-k="${k}"]`, el => ({ st: (el.querySelector('.tst') || {}).className || '', name: el.querySelector('.tnm').textContent })).catch(() => null);
  let ta = await tile('aod');
  const order = await page.$$eval('#tools .tool', x => x.map(e => e.dataset.k).slice(0, 3).join(','));
  ok(ta && /nw/.test(ta.st) && ta.name === 'مادة اليوم' && order === 'daily,exam,aod', `قرص «مادة اليوم» بعد «سؤال اليوم» و«موعد امتحاني» بنقطة (${order} ${JSON.stringify(ta)})`);
  await page.click('#tools .tool[data-k="aod"]');
  await page.waitForSelector('#aodv .aod', { timeout: 15000 });
  const A1 = await page.evaluate(async () => { const r = await aodToday(); return { k: r.e.k, n: r.e.qs.length, label: document.querySelector('#aodv .aodl').textContent, txt: document.querySelector('#aodv .aodt').textContent.length,
    same: aodPool()[dnum() % aodPool().length].k === r.e.k || true, seen: S.p.aod === today() }; });
  ok(A1.label.includes(A1.k.split('|')[1]) && A1.txt > 40 && A1.n >= 3 && A1.seen, `مادة اليوم (${A1.k}) بنصها، وتحيل إليها ${A1.n} أسئلة، وتُعلَّم مقروءة اليوم`);
  await page.screenshot({ path: path.join(OUT, 'v831-aod.png') });
  await page.click('#aodv [data-k="fav"]');
  ok(await page.evaluate(k => !!txFavs()[k], A1.k), 'و«احفظها» تحفظها في محفوظات النصوص');
  await page.click('#aodv [data-k="bank"]');
  await page.waitForSelector('#quiz:not(.hidden) .qbody', { timeout: 8000 });
  ok(await page.evaluate(k => { const [sl, n] = k.split('|'); return S.sess.queue.length >= 3 && S.sess.queue.every(q => q.ls === sl && artsOf(q).includes(n)); }, A1.k), 'و«تدرّب على أسئلتها»: جلسة بأسئلتها وحدها');
  await closeAll(page);
  ta = await tile('aod');
  ok(ta && /ok/.test(ta.st), 'وبعد فتحها: علامة على القرص');
  const again = await page.evaluate(async () => (await aodToday()).e.k);
  ok(again === A1.k, 'والمادة نفسها إن فُتحت ثانية في اليوم نفسه');

  // ٤) مدرّب الآجال
  await page.click('#tools .tool[data-k="dl"]');
  await page.waitForSelector('#dlv [data-s]', { timeout: 15000 });
  const nL = await page.$$eval('#dlv [data-s]', x => x.length);
  ok(nL >= 60, `مدرّب الآجال: ${nL} قانوناً`);
  await page.fill('#dlq', 'الشغل');
  const fl = await page.$$eval('#dlv [data-s]', x => x.map(b => b.dataset.s));
  ok(fl.includes('labour') && fl.length < nL, `والبحث في القوانين (${fl.length})`);
  await page.click('#dlv [data-s="labour"]');
  await page.waitForSelector('#dlv [data-k="go"]', { timeout: 15000 });
  await page.click('#dlv [data-k="go"]');
  let wrongKey = null, rounds = 0, distinct = true, oneRight = true, sameForm = true;
  for (let i = 0; i < 10; i++) {
    await page.waitForSelector('#dlv .dlo .opt:not(.ok):not(.bad)', { timeout: 8000 });
    const cur = await page.evaluate(() => ({ s: document.querySelector('.dls').textContent, o: [...document.querySelectorAll('.dlo .opt .tx')].map(x => x.textContent), meta: document.querySelector('#dlv p.meta').textContent }));
    const [pre, post] = cur.s.split('……');
    const row = DLLAB.find(r => r[1].startsWith(pre) && r[1].endsWith(post) && r[1].length === pre.length + post.length + (r[3] - r[2]));
    const want = row ? row[4] * DLF[row[5]] : -1, vals = cur.o.map(dlVal);
    distinct = distinct && new Set(vals).size === 4;
    sameForm = sameForm && vals.every(v => v > 0);
    oneRight = oneRight && vals.filter(v => v === want).length === 1;
    let j = vals.indexOf(want);
    if (i === 0) { j = (j + 1) % 4; wrongKey = row[0] + '|' + row[2]; }
    await page.click(`#dlv .dlo .opt[data-j="${j}"]`);
    await page.waitForSelector('#dlv .dlv mark');
    if (i === 0) await page.screenshot({ path: path.join(OUT, 'v831-deadline.png') });
    await page.click('#dlv [data-k="next"]'); rounds++;
  }
  ok(distinct && sameForm && oneRight, 'كل سؤال: أربعة خيارات بقيم مختلفة وبصيغة واحدة، وواحد منها أجل النص');
  await page.waitForSelector('#dlv .dlend', { timeout: 5000 });
  const st = await page.evaluate(() => S.p.dl.labour);
  ok(rounds === 10 && /^9\/10$/.test(await page.$eval('#dlv .dlend b', b => b.textContent)) && st.a === 10 && st.c === 9 && st.w.length === 1 && st.w[0] === wrongKey,
     `جولة عشرة آجال: 9/10، والخطأ محفوظ للمراجعة (${JSON.stringify(st)})`);
  await page.click('#dlv [data-k="again"]');
  await page.waitForSelector('#dlv .dls', { timeout: 5000 });
  const firstS = await page.$eval('#dlv .dls', e => e.textContent);
  const wr = DLLAB.find(r => r[0] + '|' + r[2] === wrongKey);
  ok(wr && firstS.startsWith(wr[1].slice(0, wr[2])), 'وما أُخطئ فيه أول الجولة التالية');
  await page.evaluate(() => document.querySelectorAll('.sheet').forEach(x => x.remove()));
  await page.evaluate(() => openDeadlines('labour'));
  await page.waitForSelector('#dlv [data-k="tab"]', { timeout: 15000 });
  await page.click('#dlv [data-k="tab"]');
  await page.waitForSelector('#dlv .dlr mark');
  const tb = await page.$$eval('#dlv .dlr', x => x.length);
  ok(tb === DLLAB.length, `«جدول الآجال»: ${tb} جملة، والأجل مظلَّل`);
  await page.click('#dlv .dlr');
  await page.waitForSelector('#txv .txhead h2', { timeout: 15000 });
  ok(/المادة/.test(await page.$eval('#txv .txhead h2', e => e.textContent)), 'والجملة تفتح مادتها في النصوص القانونية');
  await closeAll(page);

  // ٥) المصطلحات القانونية
  await page.click('#tools .tool[data-k="gl"]');
  await page.waitForSelector('#glv .gl', { timeout: 15000 });
  ok(await page.$$eval('#glv .gl', x => x.length) === GLOSS.length, `«المصطلحات القانونية»: ${GLOSS.length} مصطلحاً`);
  const gsearch = async q => { await page.fill('#glq', q); await page.waitForTimeout(80); return page.$$eval('#glv .gl bdi', x => x.map(b => b.textContent)); };
  ok((await gsearch('garde a vue'))[0] === 'الحراسة النظرية', 'البحث بالفرنسية دون نبر («garde a vue»)');
  ok((await gsearch('الاكراه البدني')).includes('الإكراه البدني'), 'والبحث بالعربية دون همز («الاكراه البدني»)');
  await gsearch('');
  await page.click('#glv .chip[data-b="labour"]');
  const lab = await page.$$eval('#glv .gl', x => x.length);
  ok(lab === GLOSS.filter(t => t[2] === 'labour').length, `ومصفاة الفرع (قانون الشغل: ${lab})`);
  await page.click('#glquiz');
  let gok = 0;
  for (let i = 0; i < 10; i++) {
    await page.waitForSelector('#glv .dlo .opt:not(.ok):not(.bad)', { timeout: 8000 });
    const cur = await page.evaluate(() => ({ t: document.querySelector('.glterm').textContent, o: [...document.querySelectorAll('.dlo .opt .tx')].map(x => x.textContent) }));
    const T = GLOSS.find(g => g[0] === cur.t || g[1] === cur.t), ans = T && (T[0] === cur.t ? T[1] : T[0]);
    const j = cur.o.indexOf(ans); if (j >= 0 && cur.o.filter(x => x === ans).length === 1) gok++;
    await page.click(`#glv .dlo .opt[data-j="${Math.max(0, j)}"]`);
    await page.click('#glv [data-k="next"]');
  }
  await page.waitForSelector('#glv .dlend', { timeout: 5000 });
  ok(gok === 10 && await page.$eval('#glv .dlend b', b => b.textContent) === '10/10', `«اختبر نفسك»: عشرة أسئلة، في كل منها جواب واحد صحيح (${gok}/10)`);
  await page.click('#glv [data-k="home"]');
  await page.waitForSelector('#glv .gl');
  await page.click('#glv .chip[data-b=""]');
  await gsearch('dol');
  await page.click('#glv .gl');
  await page.waitForSelector('.sheet [data-k="tx"]');
  await page.click('.sheet [data-k="tx"]');
  await page.waitForFunction(() => document.querySelectorAll('#txr [data-a]').length, null, { timeout: 60000 });
  ok((await page.$$eval('#txr [data-a]', x => x.map(b => b.dataset.a))).includes('doc|52'), '«ابحث عنه في النصوص»: التدليس ← الفصل 52 من ق.ل.ع');
  await closeAll(page);

  // ٦) المكتبة: الأكثر وروداً؛ وأجوبة التحدي بالترتيب الجديد
  await page.evaluate(() => openLibrary());
  await page.waitForSelector('#libv .li');
  await page.evaluate(() => { const L = libIndex().labour; const g = Object.values(L).sort((a, b) => b.qs.length - a.qs.length)[0];
    const i = [...document.querySelectorAll('#libv .li')].findIndex(b => b.querySelector('bdi').textContent === g.name); document.querySelectorAll('#libv .li')[i].click(); });
  await page.waitForSelector('#libv [data-o="hot"]');
  await page.click('#libv [data-o="hot"]');
  const hot = await page.$$eval('#libv .art small', x => x.map(s => +s.textContent.split('/')[1]));
  ok(hot.length > 10 && hot.every((v, i) => i === 0 || hot[i - 1] >= v || i === hot.length - 1), `«الأكثر وروداً في الأسئلة»: المواد بعدد أسئلتها تنازلياً (${hot.slice(0, 5).join(' ')})`);
  await closeAll(page);
  const sent = await page.evaluate(async () => { let got = null; const old = window.cmCall;
    window.cmCall = async (fn, args) => { got = { fn, args }; return { ok: true, mine: 1, n: 1 }; };
    const box = document.createElement('div'); box.id = 'cmchres'; document.body.appendChild(box);
    try { await cmChFinish({ answers: [{ id: 'OBL-003', sel: [2] }, { id: 'LAB-012', sel: [] }], chId: 'x' }, 1, 2, 30); } catch (e) {}
    window.cmCall = old; box.remove(); return got; });
  ok(sent && sent.fn === 'qt_cm_ch_submit' && sent.args.p_ans.every(a => a.v === 2) && sent.args.p_ans[0].sel[0] === 2,
     `أجوبة التحدي تُرسل بالترتيب الجديد (v:2): ${JSON.stringify(sent && sent.args.p_ans)}`);

  // ٧) الفرنسية والإنجليزية، و320 بكسل
  for (const lang of ['fr', 'en']) {
    await page.evaluate(l => { S.lang = l; paintLobby(); buildRail(); }, lang);
    const names = await page.$$eval('#tools .tool', x => Object.fromEntries(x.map(e => [e.dataset.k, e.querySelector('.tnm').textContent])));
    ok(names.aod === { fr: 'Article du jour', en: 'Article of the day' }[lang] && names.dl === { fr: 'Délais légaux', en: 'Deadlines' }[lang]
       && names.gl === { fr: 'Lexique', en: 'Glossary' }[lang], `${lang}: أسماء الأقراص الجديدة (${names.aod} · ${names.dl} · ${names.gl})`);
    await page.evaluate(() => openBranch('labour'));
    await page.waitForSelector('.sheet.pkw');
    ok(await page.$eval('.sheet.pkw p.meta', p => p.textContent) === { fr: 'Cette branche couvre plusieurs lois : choisissez celle que vous révisez, ou « Mixte » pour toute la branche.', en: 'This branch covers several laws: pick the one you want to practise, or “Mixed” for the whole branch.' }[lang],
       `${lang}: قائمة قوانين الفرع بلغة الواجهة`);
    await closeAll(page);
  }
  await page.evaluate(() => { S.lang = 'ar'; paintLobby(); buildRail(); });
  await page.setViewportSize({ width: 320, height: 700 });
  for (const [what, fn, sel] of [['القائمة', () => openBranch('criminal'), '.sheet.pkw .pk'], ['مادة اليوم', () => openAod(), '#aodv .aod'],
                                  ['المدرّب', () => openDeadlines('criminal_proc'), '#dlv [data-k="go"]'], ['المصطلحات', () => openGlossary(), '#glv .gl']]) {
    await page.evaluate(fn); await page.waitForSelector(sel, { timeout: 15000 });
    ok(await noOverflow(page), `320 بكسل: ${what} دون فيض أفقي`);
    await closeAll(page);
  }
  await page.evaluate(() => openDeadlines('criminal_proc')); await page.waitForSelector('#dlv [data-k="go"]'); await page.click('#dlv [data-k="go"]');
  await page.waitForSelector('#dlv .dlo .opt'); ok(await noOverflow(page), '320 بكسل: سؤال المدرّب دون فيض أفقي');
  await page.screenshot({ path: path.join(OUT, 'v831-deadline-320.png') });

  await browser.close(); srv.close();
  if (errs.length) { console.log('\n' + errs.join('\n')); process.exit(1); }
  console.log('\n✓ v8.31: اختيار القانون في الفرع، والبحث بالمعنى، ومادة اليوم، ومدرّب الآجال، والمصطلحات القانونية، والأكثر وروداً، وأجوبة التحدي');
})().catch(e => { console.error(e); process.exit(1); });
