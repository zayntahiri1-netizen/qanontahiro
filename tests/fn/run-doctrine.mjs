// v8.31.1 — الخطوة 5د من أداة النشر (tools/doctrine-upload.mjs) على Postgres حقيقي بكل الهجرات، بمجلد مشروع مؤقت:
//   • المكتبة الأصلية (private/doctrine) والحزمة الإضافية (private/doctrine-add/<الحزمة>) تُرفعان، كلٌّ بنسختها
//   • ما لم يتغير لا يُعاد؛ والحزمة إن تغيرت تُستبدل وحدها؛ والمكتبة الأصلية إن غابت عن الجهاز بقيت على الخادم، وإن أعيد بناؤها
//     لم تحذف الحزمة؛ واسم حزمة غير صالح يُترك؛ والطلب المتعثر يُعاد؛ والهجرة الغائبة تُبلَّغ بسببها
//   • v8.31.2: مرجع في المكتبة الأصلية تحمله حزمة (أجزاء الدليل منذ v8.13): تُحذف نسخته القديمة الباقية على الخادم مرة واحدة،
//     ولا تعود حين يُعاد رفع المكتبة الأصلية؛ ومكتبة أو حزمة ناقصة على الجهاز لا تُرفع أبداً (فلا يُحذف من الخادم ما ليس فيها)
// بعد قاعدة نظيفة بالهجرات (run-cloud-tests.sh: fresh).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { uploadDoctrine, readDoctrine } = await import(path.join(ROOT, 'tools', 'doctrine-upload.mjs'));
const PSQL = ['-h', process.env.QT_PG_HOST || '/var/lib/postgresql', '-p', process.env.QT_PG_PORT || '5439', '-U', 'postgres', '-d', 'qt',
              '-At', '-v', 'ON_ERROR_STOP=1', '-q'];
const raw = q => execFileSync('psql', PSQL, { input: q, encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
const one = q => raw(q).split('\n').pop();
// مثل واجهة إدارة Supabase: صفوف الاستعلام مصفوفةً، بدور الخادم
let FAILS_LEFT = 0, CALLS = 0;
const sqlq = async q => {
  CALLS++;
  if (FAILS_LEFT > 0 && /qt_doc_load/.test(q)) { FAILS_LEFT--; return { ok: false, status: 503, data: 'upstream' }; }
  try {
    const out = raw(`set role service_role;\nselect coalesce(json_agg(t), '[]') from (${q.trim().replace(/;$/, '')}) t;`);
    return { ok: true, status: 201, data: JSON.parse(out.split('\n').pop()) };
  } catch (e) { return { ok: false, status: 400, data: String(e.stderr || e.message).slice(0, 200) }; }
};
const fails = [], ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails.push(m); };
const logs = [], say = m => logs.push(String(m));
const fail = m => { throw Object.assign(new Error(m), { deployFail: true }); };
const run = () => uploadDoctrine({ root: R, sqlq, say, fail, wait: async () => {}, out: null });

const R = fs.mkdtempSync(path.join(os.tmpdir(), 'qt-doctrine-'));
const write = (dir, docs, rows) => {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify({ version: 1, total: rows.length, files: 1, docs }));
  fs.writeFileSync(path.join(dir, 'c00.json'), JSON.stringify(rows));
};
const T = (id, doc, text) => ({ id, doc, page: 1, lang: 'ar', text });
const MAIN = path.join(R, 'private', 'doctrine'), PK = path.join(R, 'private', 'doctrine-add', 'cpc5825');
write(MAIN, [{ doc: 'da1', title: 'مرجع أ', kind: 'book', lang: 'ar', pages: 10 }, { doc: 'db2', title: 'مرجع ب', kind: 'article', lang: 'ar', pages: 3 }], [
  T('da1-00001', 'da1', 'تقوم فترة الاختبار على التجربة المتبادلة بين المشغل والأجير قبل استقرار عقد الشغل بينهما في المقاولة.'),
  T('db2-00001', 'db2', 'التقادم المسقط وسيلة لانقضاء الدعوى بمرور الزمن، وينقطع بالمطالبة القضائية وبإقرار المدين بالدين.')]);
write(PK, [{ doc: 'dc3', title: 'الدليل العملي لقانون المسطرة المدنية الجديد 58.25 - الجزء الثالث', kind: 'guide', lang: 'ar', pages: 654 }], [
  T('dc3-00001', 'dc3', 'يقدم طلب إعادة النظر داخل الأجل القانوني من تاريخ تبليغ الحكم، ويبين الطالب السبب الذي يستند إليه.'),
  T('dc3-00002', 'dc3', 'لا يوقف طلب إعادة النظر تنفيذ الحكم المطعون فيه ما لم تأمر المحكمة بإيقافه بطلب مستقل.')]);
raw('delete from qt_doc; delete from qt_doc_src; delete from qt_doc_df;');

// 1) أول رفع: الأصلية والحزمة
let r = await run();
ok(r.main === 'loaded' && r.packs.cpc5825 === 'loaded' && one('select count(*) from qt_doc') === '4' && one('select count(*) from qt_doc_src') === '3',
   'أول رفع: المكتبة الأصلية (مقطعان) والحزمة الإضافية (مقطعان) ومراجعهما');
const mainStamp = one('select public.qt_doc_stamp()'), packStamp = one(`select public.qt_doc_pack_stamp('cpc5825')`);
ok(/^[0-9a-f]{12}$/.test(mainStamp) && /^add:cpc5825:[0-9a-f]{12}$/.test(packStamp), `كلٌّ بنسختها (${mainStamp} و${packStamp})`);
ok(logs.some(l => /الحزمة الإضافية «cpc5825»: 2 مقطعاً من 1 مرجعاً \(المكتبة الخاصة كلها الآن 4 مقطعاً\)/.test(l)), 'وسطر الحزمة في سجل النشر');

// 2) لا شيء تغير: لا يُعاد شيء
CALLS = 0; logs.length = 0; r = await run();
ok(r.main === 'same' && r.packs.cpc5825 === 'same' && CALLS === 3 && r.claimed.cpc5825 === 0,
   `ما لم يتغير لا يُعاد (${CALLS} طلبات: نسختان، وحذف ما بقي من النسخة القديمة لمراجع الحزمة ولا شيء منها)`);

// 3) الحزمة تغيرت (مقطع ثالث، وتعثر أول طلب تحميل): تُستبدل وحدها، والطلب المتعثر يُعاد
const rows = JSON.parse(fs.readFileSync(path.join(PK, 'c00.json'), 'utf8'));
rows.push(T('dc3-00003', 'dc3', 'وتبت المحكمة في طلب إعادة النظر بعد استدعاء الأطراف، ويكون قرارها قابلاً للطعن وفق القواعد العامة.'));
write(PK, JSON.parse(fs.readFileSync(path.join(PK, 'index.json'), 'utf8')).docs, rows);   // الفهرس بعدده الجديد، كما يكتبه build_doctrine.py
FAILS_LEFT = 1; r = await run();
ok(r.main === 'same' && r.packs.cpc5825 === 'loaded' && one(`select count(*) from qt_doc where stamp like 'add:cpc5825:%'`) === '3'
   && one('select public.qt_doc_stamp()') === mainStamp && one(`select public.qt_doc_pack_stamp('cpc5825')`) !== packStamp,
   'الحزمة تغيرت: تُستبدل وحدها (ثلاثة مقاطع)، والأصلية كما هي، والطلب المتعثر أُعيد');

// 4) المكتبة الأصلية ليست على هذا الجهاز: تبقى على الخادم، والحزمة كذلك
fs.renameSync(MAIN, MAIN + '.off'); r = await run();
ok(r.main === 'absent' && one('select count(*) from qt_doc') === '5' && logs.some(l => /لا مكتبة خاصة على هذا الجهاز/.test(l)),
   'المكتبة الأصلية غائبة عن الجهاز: تبقى على الخادم كما هي');
fs.renameSync(MAIN + '.off', MAIN);

// 5) أُعيد بناء المكتبة الأصلية (حُذف منها مرجع): تُستبدل، والحزمة باقية
write(MAIN, [{ doc: 'da1', title: 'مرجع أ', kind: 'book', lang: 'ar', pages: 10 }], [
  T('da1-00001', 'da1', 'نص محدّث: تقوم فترة الاختبار على التجربة المتبادلة بين المشغل والأجير قبل استقرار عقد الشغل.')]);
r = await run();
ok(r.main === 'loaded' && one(`select count(*) from qt_doc where coalesce(stamp, '') not like 'add:%'`) === '1'
   && one(`select count(*) from qt_doc where stamp like 'add:cpc5825:%'`) === '3' && one(`select count(*) from qt_doc_src where doc = 'dc3'`) === '1',
   'إعادة بناء المكتبة الأصلية لا تحذف الحزمة الإضافية ولا مرجعها');

// 6) اسم حزمة غير صالح يُترك؛ والحزمة تُبحث مع المكتبة
write(path.join(R, 'private', 'doctrine-add', 'Bad_Name'), [{ doc: 'de5', title: 'x', kind: 'book' }],
      [T('de5-00001', 'de5', 'مقطع في حزمة باسم غير صالح لا ينبغي أن يُرفع إلى الخادم مهما طال نصه وكثرت كلماته.')]);
r = await run();
ok(!('Bad_Name' in r.packs) && one(`select count(*) from qt_doc where doc = 'de5'`) === '0', 'اسم حزمة غير صالح يُترك');
ok(one(`select string_agg(id, ',') from (select id from public.qt_doc_search('متى يوقف طلب إعادة النظر تنفيذ الحكم؟', 3)) x`).startsWith('dc3-'),
   'وTAHIRO AI يجد مقاطع الحزمة في بحث المكتبة الخاصة');

// 7) الهجرة غائبة على الخادم: يبلّغ بسببها
raw(`alter function public.qt_doc_pack_stamp(text) rename to qt_doc_pack_stamp_off`);
fs.appendFileSync(path.join(PK, 'index.json'), ' ');
let why = '';
try { await run(); } catch (e) { why = e.message; }
raw(`alter function public.qt_doc_pack_stamp_off(text) rename to qt_doc_pack_stamp`);
ok(/هجرة v8\.31\.1/.test(why), `هجرة v8.31.1 غائبة: رسالة بسببها («${why.slice(0, 60)}…»)`);

// 8) v8.31.2: الجزء «dc3» في المكتبة الأصلية بنص قديم (أربعة مقاطع) وفي الحزمة بنص جديد (ثلاثة)
raw('delete from qt_doc; delete from qt_doc_src; delete from qt_doc_df;');
const R2 = fs.mkdtempSync(path.join(os.tmpdir(), 'qt-doctrine2-'));
const MAIN2 = path.join(R2, 'private', 'doctrine'), PK2 = path.join(R2, 'private', 'doctrine-add', 'cpc5825');
const OLD = n => T(`dc3-0000${n}`, 'dc3', `نص قديم مشوّه من الجزء الثالث رقم ${n}: قوغعم هلتمس ءاسبقيات صولجان بلا معنى ولا ترتيب في السطور.`);
const DOCS2 = [{ doc: 'da1', title: 'مرجع أ', kind: 'book', lang: 'ar', pages: 10 }, { doc: 'dc3', title: 'ج3 الدليل العملي (النسخة القديمة)', kind: 'guide', lang: 'ar', pages: 660 }];
write(MAIN2, DOCS2, [T('da1-00001', 'da1', 'تقوم فترة الاختبار على التجربة المتبادلة بين المشغل والأجير قبل استقرار عقد الشغل بينهما في المقاولة.'), OLD(1), OLD(2), OLD(3), OLD(4)]);
write(PK2, [{ doc: 'dc3', title: 'الدليل العملي لقانون المسطرة المدنية الجديد 58.25 - الجزء الثالث', kind: 'guide', lang: 'ar', pages: 654 }], [
  T('dc3-00001', 'dc3', 'يقدم طلب إعادة النظر داخل الأجل القانوني من تاريخ تبليغ الحكم، ويبين الطالب السبب الذي يستند إليه.'),
  T('dc3-00002', 'dc3', 'لا يوقف طلب إعادة النظر تنفيذ الحكم المطعون فيه ما لم تأمر المحكمة بإيقافه بطلب مستقل.'),
  T('dc3-00003', 'dc3', 'وتبت المحكمة في طلب إعادة النظر بعد استدعاء الأطراف، ويكون قرارها قابلاً للطعن وفق القواعد العامة.')]);
// حالة الخادم بعد v8.31.1: الأصلية رُفعت بالجزء القديم كاملاً، ثم الحزمة بالمعرّفات نفسها
const m2 = readDoctrine(MAIN2), p2 = readDoctrine(PK2), ps2 = `add:cpc5825:${p2.hash}`;
for (const q of [`select public.qt_doc_src_load($qtd$${JSON.stringify(m2.dix.docs)}$qtd$::jsonb, '${m2.hash}') as n`,
                 `select public.qt_doc_load($qtd$${JSON.stringify(m2.drows)}$qtd$::jsonb, '${m2.hash}') as n`, `select public.qt_doc_prune('${m2.hash}') as r`,
                 `select public.qt_doc_src_load($qtd$${JSON.stringify(p2.dix.docs)}$qtd$::jsonb, '${ps2}') as n`,
                 `select public.qt_doc_load($qtd$${JSON.stringify(p2.drows)}$qtd$::jsonb, '${ps2}') as n`, `select public.qt_doc_pack_prune('cpc5825', '${ps2}') as r`])
  if (!(await sqlq(q)).ok) ok(false, 'تحضير حالة v8.31.1: ' + q.slice(0, 60));
ok(one(`select count(*) from qt_doc where doc = 'dc3' and coalesce(stamp, '') not like 'add:%'`) === '1' && one('select count(*) from qt_doc') === '5',
   'حالة v8.31.1: حلّت الحزمة محل ثلاثة مقاطع قديمة وبقي الرابع (فلم يزد العدد)');
const run2 = () => uploadDoctrine({ root: R2, sqlq, say, fail, wait: async () => {}, out: null });
const found = () => one(`select coalesce(string_agg(id, ','), '') from public.qt_doc_search('صولجان ءاسبقيات قوغعم هلتمس', 3)`);
const seenBefore = found().includes('dc3-00004');
logs.length = 0; r = await run2();
ok(r.main === 'same' && r.packs.cpc5825 === 'same' && r.claimed.cpc5825 === 1
   && one(`select count(*) from qt_doc where doc = 'dc3' and coalesce(stamp, '') not like 'add:%'`) === '0'
   && one(`select count(*) from qt_doc where doc = 'dc3'`) === '3' && one('select public.qt_doc_stamp()') === m2.hash
   && logs.some(l => /حُذف 1 مقطعاً من النسخة القديمة لمراجعها نفسها في المكتبة الأصلية/.test(l)),
   'v8.31.2: حُذف المقطع القديم الباقي وحده، فبقي للجزء نصه الجديد، دون إعادة رفع شيء');
ok(!found().includes('dc3-00004') && seenBefore, 'والبحث لا يجد النص القديم بعد أن كان يجده');
logs.length = 0; r = await run2();
ok(r.claimed.cpc5825 === 0 && logs.some(l => /لا نسخة قديمة من مراجعها في المكتبة الأصلية/.test(l)), 'مرة ثانية: لا شيء يُحذف');
// أُعيد بناء المكتبة الأصلية وما زال الجزء القديم في فهرسها: تُرفع دونه، فلا تعود نسخته القديمة
write(MAIN2, DOCS2, [T('da1-00001', 'da1', 'نص محدّث: تقوم فترة الاختبار على التجربة المتبادلة بين المشغل والأجير قبل استقرار عقد الشغل.'), OLD(1), OLD(2), OLD(3), OLD(4)]);
logs.length = 0; r = await run2();
ok(r.main === 'loaded' && one(`select count(*) from qt_doc where coalesce(stamp, '') not like 'add:%'`) === '1'
   && one(`select count(*) from qt_doc where doc = 'dc3' and stamp = '${ps2}'`) === '3' && one(`select count(*) from qt_doc_src where doc = 'dc3'`) === '1'
   && logs.some(l => /4 مقطعاً من 1 مراجع تحملها حزمة إضافية تُترك من المكتبة الأصلية/.test(l)) && r.claimed.cpc5825 === 0,
   'إعادة رفع المكتبة الأصلية تترك مراجع الحزمة: لا تعود نسختها القديمة');

// 9) v8.31.2: مكتبة ناقصة على الجهاز (حُذف ملف مقاطع وبقي الفهرس) لا تُرفع، فلا يحذف qt_doc_prune من الخادم ما ليس فيها؛ والحزمة كذلك
const before = one('select count(*) from qt_doc'), stampBefore = one('select public.qt_doc_stamp()');
fs.writeFileSync(path.join(MAIN2, 'index.json'), JSON.stringify({ version: 1, total: 5, files: 2, docs: DOCS2 }));   // ملف ثانٍ مفقود
logs.length = 0; r = await run2();
ok(r.main === 'skipped' && one('select count(*) from qt_doc') === before && one('select public.qt_doc_stamp()') === stampBefore
   && logs.some(l => /✗ المكتبة الخاصة على هذا الجهاز ناقصة أو مختلطة \(1 ملفاً، وفهرسها يقول 2\): لم تُرفع، والخادم يحتفظ بنسخته/.test(l)),
   'مكتبة ناقصة على الجهاز (ملف مفقود): لا تُرفع، ولا يُحذف من الخادم شيء');
fs.writeFileSync(path.join(MAIN2, 'c00.json'), '[]');
fs.writeFileSync(path.join(MAIN2, 'index.json'), JSON.stringify({ version: 1, total: 5, files: 1, docs: DOCS2 }));     // الفهرس وحده
logs.length = 0; r = await run2();
ok(r.main === 'skipped' && one('select count(*) from qt_doc') === before && logs.some(l => /بلا مقاطع أو بلا مراجع: لم تُرفع/.test(l)),
   'الفهرس وحده بلا مقاطع: لا يُرفع، ولا يُمحى من الخادم شيء');
fs.writeFileSync(path.join(PK2, 'index.json'), JSON.stringify({ version: 1, total: 9, files: 1, docs: [{ doc: 'dc3' }] }));
logs.length = 0; r = await run2();
ok(r.packs.cpc5825 === 'skipped' && one(`select count(*) from qt_doc where stamp like 'add:cpc5825:%'`) === '3'
   && logs.some(l => /✗ الحزمة الإضافية «cpc5825» على هذا الجهاز ناقصة أو مختلطة \(في ملفاتها 3 مقطعاً، وفهرسها يقول 9\)/.test(l)),
   'حزمة ناقصة على الجهاز: لا تُرفع، وما على الخادم منها باقٍ');

raw('delete from qt_doc; delete from qt_doc_src; delete from qt_doc_df;');
fs.rmSync(R, { recursive: true, force: true });
fs.rmSync(R2, { recursive: true, force: true });
if (fails.length) { console.log(`✗ ${fails.length} فشلاً`); process.exit(1); }
console.log('✓ المكتبة الخاصة v8.31.1 وv8.31.2: الحزم الإضافية بنسخها، دون حذف المكتبة الأصلية ولا إعادة ما لم يتغير، وللمرجع الذي تحمله حزمة نصها وحده');
