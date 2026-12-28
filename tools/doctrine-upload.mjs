// قانون تاهيرو — الخطوة 5د من tools/deploy-cloud.mjs: رفع المكتبة الخاصة لـ TAHIRO AI إلى qt_doc (v8.12)، والحزم الإضافية (v8.31.1).
//
// المكتبة الأصلية: private/doctrine/ (index.json وcNN.json من tools/build_doctrine.py) على جهاز المؤلف وحده، تُرفع كلها بنسخة واحدة
//   (بصمة ملفاتها)، ثم يحذف qt_doc_prune ما لم يعد فيها. وإن لم تكن على الجهاز بقيت على الخادم كما هي.
// الحزم الإضافية: private/doctrine-add/<الحزمة>/ بالصيغة نفسها (مرجع أو مراجع أُضيفت بعد بناء المكتبة الأصلية، مثل الدليل العملي لقانون
//   المسطرة المدنية 58.25): كلٌّ بنسختها «add:<الحزمة>:<البصمة>»، فلا يحذفها تحميل المكتبة الأصلية ولا تحذف هي منها شيئاً
//   (هجرة v8.31.1)، وتُستبدل الحزمة وحدها إن تغيرت. وما لم يتغير لا يُعاد.
// v8.31.2: مرجع تحمله حزمة يبقى له نص الحزمة وحده: المكتبة الأصلية تُرفع دونه، وqt_doc_pack_claim يحذف ما بقي من نسخته القديمة
//   على الخادم (أجزاء الدليل الثلاثة كانت في المكتبة الأصلية منذ v8.13 بنص أقدم، فحلّت الحزمة محل أكثر مقاطعها وبقي الباقي).
// v8.31.2: مكتبة ناقصة أو مختلطة على الجهاز (فهرسها يقول غير ما في ملفاتها) لا تُرفع أبداً: رفعها ثم qt_doc_prune يحذف من الخادم كل ما
//   ليس فيها. فتُترك بسطر ✗، ويبقى ما على الخادم كما هو.
// لا يُعرض شيء من ذلك ولا يُنشر: private/ في ‎.gitignore، وscripts/push-to-github.sh يرفض دفع أي ملف منه.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const PACK = /^[a-z0-9-]{1,24}$/;
const short = v => (typeof v === 'string' ? v : JSON.stringify(v)).slice(0, 300);

// مراجع مجلد ومقاطعه (index.json وcNN.json) وبصمتها
export function readDoctrine(dir) {
  const draw = fs.readFileSync(path.join(dir, 'index.json'), 'utf8'), dix = JSON.parse(draw);
  const dh = crypto.createHash('sha1').update(draw), drows = [];
  for (const f of fs.readdirSync(dir).filter(f => /^c\d+\.json$/.test(f)).sort()) {
    const raw = fs.readFileSync(path.join(dir, f), 'utf8'); dh.update(raw);
    for (const r of JSON.parse(raw)) drows.push(r);
  }
  return { dix, drows, hash: dh.digest('hex').slice(0, 12), files: fs.readdirSync(dir).filter(f => /^c\d+\.json$/.test(f)).length };
}

// v8.31.2: هل ملفات المجلد هي ما يقوله فهرسه؟ (عدد المقاطع والملفات، وكل مقطع لمرجع في الفهرس) — وإلا فسبب النقص
export function libProblem({ dix, drows, files }) {
  const docs = new Set((dix.docs || []).map(d => d.doc));
  if (!drows.length || !docs.size) return 'بلا مقاطع أو بلا مراجع';
  if (Number.isInteger(dix.total) && drows.length !== dix.total) return `ناقصة أو مختلطة (في ملفاتها ${drows.length} مقطعاً، وفهرسها يقول ${dix.total})`;
  if (Number.isInteger(dix.files) && files !== dix.files) return `ناقصة أو مختلطة (${files} ملفاً، وفهرسها يقول ${dix.files})`;
  const orphan = drows.filter(r => !docs.has(r.doc)).length;
  if (orphan) return `مختلطة (${orphan} مقطعاً لمراجع ليست في فهرسها)`;
  return '';
}

// دفعات حتى max صف أو نحو 450 ك.ب (مثل القرارات): المقاطع، والعناوين كذلك (v8.12.1: آلاف صور الصفحات، فلا تكفيها دفعة واحدة)
export function batches(rows, max) {
  const out = []; let i = 0;
  while (i < rows.length) {
    const part = []; let bytes = 2;
    while (i < rows.length && part.length < max) {
      const b = Buffer.byteLength(JSON.stringify(rows[i])) + 1;
      if (part.length && bytes + b > 450000) break;
      part.push(rows[i++]); bytes += b;
    }
    out.push(JSON.stringify(part));
  }
  return out;
}

export async function uploadDoctrine({ root, sqlq, say = console.log, fail = m => { throw new Error(m); },
                                       wait = ms => new Promise(r => setTimeout(r, ms)), out = process.stdout }) {
  // نحو مئة طلب: إن ضاق الخادم بها (429) أو تعثر (5xx) يُعاد الطلب بعد مهلة متزايدة، حتى خمس مرات
  // (وانقطاع الشبكة كذلك: لا يُسقط النشر من أول تعثر)
  const tryq = q => sqlq(q).catch(e => ({ ok: false, status: 0, data: (e && e.cause && e.cause.code) || (e && e.message) || 'network' }));
  const loadq = async q => {
    let r = await tryq(q);
    for (let k = 1; !r.ok && (r.status === 429 || r.status >= 500 || !r.status) && k <= 5; k++) { await wait(4000 * k); r = await tryq(q); }
    return r;
  };
  const first = r => (r && r.ok && Array.isArray(r.data) && r.data[0]) || null;
  // المراجع ثم المقاطع بنسخة واحدة
  const upload = async (dix, drows, stamp, label) => {
    const metaRows = (dix.docs || []).map(({ doc, title, kind, lang, pages }) => ({ doc, title, kind, lang, pages }));
    for (const meta of batches(metaRows, 5000)) {
      if (meta.includes('$qtd$')) fail(`عنوان في ${label} يحمل الفاصل $qtd$`);
      const mr = await loadq(`select public.qt_doc_src_load($qtd$${meta}$qtd$::jsonb, '${stamp}') as n;`);
      if (!mr.ok) fail(`فشل تحميل مراجع ${label} (${mr.status}): ${short(mr.data)}`);
    }
    let n = 0;
    for (const body of batches(drows, 300)) {
      if (body.includes('$qtd$')) fail(`مقطع في ${label} يحمل الفاصل $qtd$`);
      const r = await loadq(`select public.qt_doc_load($qtd$${body}$qtd$::jsonb, '${stamp}') as n;`);
      if (!r.ok) fail(`فشل تحميل ${label} (${r.status}): ${short(r.data)} — أعد أمر الرفع، فيكمل من جديد`);
      n += Array.isArray(r.data) ? Number(r.data[0].n) : 0;
      if (out && out.write) out.write(`\r  … ${n}/${drows.length}`);
    }
    return n;
  };
  const res = { main: 'absent', packs: {}, claimed: {} };

  // الحزم الإضافية على هذا الجهاز تُقرأ أولاً: مراجعها لا تُرفع مع المكتبة الأصلية (v8.31.2)
  const adir = path.join(root, 'private', 'doctrine-add');
  const packs = [];
  for (const pack of fs.existsSync(adir) ? fs.readdirSync(adir).filter(p => PACK.test(p) && fs.existsSync(path.join(adir, p, 'index.json'))).sort() : []) {
    const lib = { pack, ...readDoctrine(path.join(adir, pack)) }, why = libProblem(lib);
    if (why) { say(`  ✗ الحزمة الإضافية «${pack}» على هذا الجهاز ${why}: لم تُرفع، وما على الخادم منها باقٍ كما هو (أعد فك ملفها ثم انشر)`); res.packs[pack] = 'skipped'; }
    else packs.push(lib);
  }
  const packDocs = new Set(packs.flatMap(p => (p.dix.docs || []).map(d => d.doc)));

  // المكتبة الأصلية
  const ddir = path.join(root, 'private', 'doctrine');
  if (!fs.existsSync(path.join(ddir, 'index.json'))) say('  · لا مكتبة خاصة على هذا الجهاز (private/doctrine): تبقى على الخادم كما هي، وTAHIRO AI يعمل بها أو دونها');
  else {
    const lib = readDoctrine(ddir), { dix, drows, hash: dstamp } = lib, why = libProblem(lib);
    const s0 = why ? null : first(await sqlq('select public.qt_doc_stamp() as s'));
    if (why) {
      say(`  ✗ المكتبة الخاصة على هذا الجهاز ${why}: لم تُرفع، والخادم يحتفظ بنسخته كما هي. لا تحذف شيئاً من private/؛ وtools/verify-deploy.mjs يقول كيف تُكمَل`);
      res.main = 'skipped';
    } else if (s0 && s0.s === dstamp) { say(`  · ${drows.length} مقطعاً محمّلة من قبل (النسخة ${dstamp})`); res.main = 'same'; }
    else {
      const keep = { ...dix, docs: (dix.docs || []).filter(d => !packDocs.has(d.doc)) };
      const rows = drows.filter(r => !packDocs.has(r.doc));
      if (rows.length < drows.length) say(`  · ${drows.length - rows.length} مقطعاً من ${(dix.docs || []).length - keep.docs.length} مراجع تحملها حزمة إضافية تُترك من المكتبة الأصلية (للمرجع نص الحزمة)`);
      const n = await upload(keep, rows, dstamp, 'المكتبة الخاصة');
      const pv = (first(await sqlq(`select public.qt_doc_prune('${dstamp}') as r;`)) || {}).r || {};
      say(`\r  ✓ ${pv.chunks ?? n} مقطعاً من ${pv.docs ?? (dix.docs || []).length} مرجعاً في المكتبة الخاصة (النسخة ${dstamp})`);
      res.main = 'loaded';
    }
  }

  // الحزم الإضافية
  for (const { pack, dix, drows, hash } of packs) {
    const pstamp = `add:${pack}:${hash}`, label = `الحزمة الإضافية «${pack}»`;
    const r0 = await sqlq(`select public.qt_doc_pack_stamp('${pack}') as s`);
    if (!r0.ok) fail(`تعذّرت قراءة نسخة ${label} على الخادم (${r0.status}): ${short(r0.data)} — هل طُبقت هجرة v8.31.1 في الخطوة 1؟`);
    if ((first(r0) || {}).s === pstamp) { say(`  · ${label}: ${drows.length} مقطعاً محمّلة من قبل`); res.packs[pack] = 'same'; }
    else {
      const n = await upload(dix, drows, pstamp, label);
      const pr = await sqlq(`select public.qt_doc_pack_prune('${pack}', '${pstamp}') as r;`);
      const pv = (first(pr) || {}).r || {};
      if (!pr.ok || pv.ok === false) fail(`فشل إكمال ${label} (${pr.status}): ${short(pr.data)}`);
      say(`\r  ✓ ${label}: ${pv.chunks ?? n} مقطعاً من ${pv.docs ?? (dix.docs || []).length} مرجعاً (المكتبة الخاصة كلها الآن ${pv.total ?? '؟'} مقطعاً)`);
      res.packs[pack] = 'loaded';
    }
    // v8.31.2: ما بقي على الخادم من النسخة القديمة لمراجع الحزمة في المكتبة الأصلية يُحذف (مرة واحدة؛ بعدها لا شيء)
    const docs = (dix.docs || []).map(d => String(d.doc)).filter(d => /^[A-Za-z0-9_-]{1,64}$/.test(d));
    if (!docs.length) continue;
    const cr = await loadq(`select public.qt_doc_pack_claim('${pack}', array[${docs.map(d => `'${d}'`).join(',')}]::text[]) as r;`);
    const cv = (first(cr) || {}).r || {};
    if (!cr.ok || cv.ok === false) fail(`تعذّر أن تحلّ ${label} محل النسخة القديمة من مراجعها (${cr.status}): ${short(cr.data)} — هل طُبقت هجرة v8.31.2 في الخطوة 1؟`);
    res.claimed[pack] = Number(cv.removed) || 0;
    if (res.claimed[pack]) say(`  ✓ ${label}: حُذف ${res.claimed[pack]} مقطعاً من النسخة القديمة لمراجعها نفسها في المكتبة الأصلية، فبقي لها نصها الجديد وحده (المكتبة الخاصة كلها الآن ${cv.total ?? '؟'} مقطعاً)`);
    else say(`  · ${label}: لا نسخة قديمة من مراجعها في المكتبة الأصلية`);
  }
  return res;
}
