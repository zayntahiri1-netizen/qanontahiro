#!/usr/bin/env node
// =========================================================================
// قانون تاهيرو — هل وصل النشر كاملاً؟ (قراءة فقط: لا يرفع شيئاً ولا يغيّر شيئاً، ولا يحفظ رمزاً ولا يطبعه)
//   node tools/verify-deploy.mjs           (‎--wait: ينتظر حتى ينتهي بناء GitHub Actions لآخر التزام، 40 دقيقة على الأكثر، ثم يحكم عليه)
// يقارن ما على هذا الجهاز (آخر حزمة فُكّت هنا، وآخر بناء بـ python3 build.py) بالأماكن الثلاثة التي ينشر إليها tools/deploy-all.sh:
//   [2] GitHub: آخر التزام على main هو ما على الجهاز نفسه، وسجل الإصدارات المدفوعة، ولا ملف من المكتبة الخاصة، وحالة بناء أندرويد
//   [3] Firebase Hosting: كل ملف في dist/site مطابق للمنشور بايتاً ببايت (ينزّل نحو 30 م.ب)، والمكتبة الخاصة غير منشورة
//   [4] Supabase: الهجرات، والدوال الثلاث، وقاعدة المعرفة، ومكتبة القوانين، ومكتبة القرارات، والمكتبة الخاصة — كل منها بنسخته
//       (البصمة نفسها التي يحسبها tools/deploy-cloud.mjs). يطلب رمز الوصول الشخصي (sbp_…) بإدخال مخفي، أو يقرؤه من
//       SUPABASE_ACCESS_TOKEN؛ و«Enter» فارغاً يتخطى هذا القسم.
// الحزم تراكمية: كل حزمة تحمل ما قبلها، فيكفي أن يطابق كل شيء آخر حزمة. وفك حزمة أقدم بعد أحدث يعيد ملفات قديمة.
//   [5] (v8.31.2) بناء GitHub Actions لآخر التزام: أندرويد وiPhone والاختبارات؛ وما فشل منها بخطوته وأسطر خطئها (Annotations)
//   [6] (v8.31.2) قائمة ما سُلّم في v8.31 وv8.31.1 وv8.31.2، بنداً بنداً، وهل هو منشور (من الفحوص أعلاه على الخادم والموقع نفسيهما)
// لتخطي قسم: QT_SKIP=github أو hosting أو cloud (أو أكثر، بفواصل). ورمز الخروج 1 إن وُجدت مشكلة.
// =========================================================================
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = ',' + (process.env.QT_SKIP || '') + ',';
const LATEST = '8.31.2';                      // آخر حزمة سُلّمت (v8.31.2، 28 دجنبر 2026)
const WAIT = process.argv.includes('--wait');  // v8.31.2: انتظار بناء GitHub Actions
const GH_API = (process.env.QT_GH_API || 'https://api.github.com').replace(/\/+$/, '');   // QT_GH_API للاختبار المحلي فقط
const SELF = 'tools/verify-deploy.mjs';       // الأداة نفسها قد تكون أحدث مما على GitHub: تدخل مع الدفع القادم
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'cloud.json'), 'utf8'));
const SITE = (process.env.QT_SITE_URL || CFG.site || 'https://qanon-47831.web.app').replace(/\/+$/, '');
const REF = (CFG.supabase.url.match(/^https:\/\/([a-z0-9]+)\.supabase\.co\/?$/) || [])[1];
const API = (process.env.QT_API || 'https://api.supabase.com') + '/v1/projects/' + REF;   // QT_API للاختبار المحلي فقط

const say = (...a) => console.log(...a);
let bad = 0, warn = 0;
const good = m => say('  ✓ ' + m);
const fault = m => { bad++; say('  ✗ ' + m); };
const note = m => { warn++; say('  ⚠ ' + m); };
const info = m => say('  · ' + m);
const hash = (b, alg = 'sha256') => crypto.createHash(alg).update(b).digest('hex');
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, maxBuffer: 64 << 20 }).trim();
const tryGit = (...a) => { try { return git(...a); } catch { return null; } };
const gitOk = (...a) => tryGit(...a) !== null;          // أوامر تنجح بلا مخرَج (cat-file -e، merge-base --is-ancestor)
const vkey = v => String(v || '').replace(/^v/, '').split('.').map(x => parseInt(x, 10) || 0);
const vcmp = (a, b) => { const x = vkey(a), y = vkey(b); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };
const label = v => 'v' + String(v).replace(/^v/, '').replace(/(\.0)+$/, '');            // 8.13.0 ← v8.13
const when = t => { const d = new Date(typeof t === 'number' || /^\d+$/.test(String(t)) ? Number(t) : t); return isNaN(d) ? String(t) : d.toISOString().slice(0, 16).replace('T', ' '); };
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const exists = f => fs.existsSync(path.join(ROOT, f));

let RL = null;
function ask(q, hidden = false) {
  return new Promise(res => {
    if (!RL) { RL = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: !!process.stdin.isTTY }); RL.on('close', () => { RL.closed = true; }); }
    if (RL.closed) return res('');
    const tty = !!process.stdin.isTTY;
    RL._writeToOutput = hidden && tty ? s => { RL.output.write(s.includes(q) ? q : s.replace(/[^\r\n]/g, '•')); } : s => RL.output.write(s);
    const onClose = () => res('');
    RL.once('close', onClose);
    RL.question(q, a => { RL.removeListener('close', onClose); if (hidden && tty) process.stdout.write('\n'); res(a.trim()); });
  });
}
async function call(method, url, { token, json, headers = {} } = {}) {
  try {
    const h = { ...headers };
    if (token) h.Authorization = 'Bearer ' + token;
    let body;
    if (json !== undefined) { h['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
    const r = await fetch(url, { method, headers: h, body });
    const text = await r.text();
    let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    return { ok: r.ok, status: r.status, data };
  } catch (e) { return { ok: false, status: 0, data: (e && e.cause && e.cause.code) || (e && e.message) || 'network' }; }
}
// العدد والمعدود: ملف واحد، ملفان، 3 ملفات، 11 ملفاً
const cnt = (n, one, two, few, many) => n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${many}`;
const short = v => (typeof v === 'string' ? v : JSON.stringify(v)).slice(0, 200);
const row = r => (r.ok && Array.isArray(r.data) && r.data[0]) || null;

// ---------- البصمات كما يحسبها tools/deploy-cloud.mjs (أي تغيير هناك يُنقل هنا) ----------
function kbLocal() {
  if (!exists('dist/app/questions.json')) return null;
  const raw = read('dist/app/questions.json');
  return { stamp: hash(raw, 'sha1').slice(0, 12), n: JSON.parse(raw).questions.length };
}
function lawsLocal() {
  if (!exists('data/corpus/index.json')) return null;
  const raw = read('data/corpus/index.json'), idx = JSON.parse(raw), h = crypto.createHash('sha1').update(raw);
  let arts = 0;
  for (const l of idx.laws) { const r = read(`data/corpus/${l.slug}.json`); h.update(r); arts += JSON.parse(r).items.length; }
  return { stamp: h.digest('hex').slice(0, 12), laws: idx.laws.length, arts };
}
function jurisLocal() {
  if (!exists('data/juris/index.json')) return null;
  const raw = read('data/juris/index.json'), jix = JSON.parse(raw), h = crypto.createHash('sha1').update(raw);
  let n = 0;
  for (const src of jix.sources) {
    if (!exists(`data/juris/${src.key}.json`)) continue;
    const r = read(`data/juris/${src.key}.json`); h.update(r); n += JSON.parse(r).items.length;
  }
  return { stamp: h.digest('hex').slice(0, 12), n };
}
function docLocal() {
  const dir = path.join(ROOT, 'private', 'doctrine');
  if (!fs.existsSync(path.join(dir, 'index.json'))) return null;
  const raw = fs.readFileSync(path.join(dir, 'index.json'), 'utf8'), dix = JSON.parse(raw), h = crypto.createHash('sha1').update(raw);
  const docs = new Set((dix.docs || []).map(d => d.doc));
  const files = fs.readdirSync(dir).filter(f => /^c\d+\.json$/.test(f)).sort();
  let n = 0, orphan = 0; const per = {};
  for (const f of files) {
    const r = fs.readFileSync(path.join(dir, f), 'utf8'); h.update(r);
    for (const x of JSON.parse(r)) { n++; per[x.doc] = (per[x.doc] || 0) + 1; if (!docs.has(x.doc)) orphan++; }
  }
  return { stamp: h.digest('hex').slice(0, 12), n, docs: docs.size, total: dix.total, files: files.length, wantFiles: dix.files, orphan, per, docSet: docs };
}
// v8.31.2: الحزم الإضافية على هذا الجهاز (private/doctrine-add/<الحزمة>/)، بالبصمة نفسها التي يحسبها tools/doctrine-upload.mjs
function packsLocal() {
  const adir = path.join(ROOT, 'private', 'doctrine-add');
  if (!fs.existsSync(adir)) return [];
  return fs.readdirSync(adir).filter(p => /^[a-z0-9-]{1,24}$/.test(p) && fs.existsSync(path.join(adir, p, 'index.json'))).sort().map(pack => {
    const dir = path.join(adir, pack), raw = fs.readFileSync(path.join(dir, 'index.json'), 'utf8'), dix = JSON.parse(raw);
    const h = crypto.createHash('sha1').update(raw); let n = 0;
    for (const f of fs.readdirSync(dir).filter(f => /^c\d+\.json$/.test(f)).sort()) { const r = fs.readFileSync(path.join(dir, f), 'utf8'); h.update(r); n += JSON.parse(r).length; }
    return { pack, stamp: `add:${pack}:${h.digest('hex').slice(0, 12)}`, n, total: dix.total, docs: (dix.docs || []).map(d => d.doc) };
  });
}
// v8.31.2: ما يُفحص في قائمة ما سُلّم ([6])، يملؤه كل قسم بما وجد: true أو false، أو undefined إن لم يُفحص
const CK = {};

(async () => {
  say('قانون تاهيرو — التحقق من النشر (قراءة فقط: لا يُرفع شيء ولا يتغير شيء)');

  // ---------- [1] هذا الجهاز ----------
  say('\n[1] هذا الجهاز');
  const VER = JSON.parse(read('package.json')).version;
  if (vcmp(VER, LATEST) < 0)
    fault(`الإصدار هنا ${VER}، وآخر حزمة ${LATEST}: فُكّت حزمة أقدم بعد الأحدث، أو لم تُفك ${label(LATEST)} بعد. فك حزمة ${label(LATEST)} وحدها ثم انشر`);
  else good(`الإصدار هنا ${VER}`);
  const KB = kbLocal(), LAWS = lawsLocal(), JUR = jurisLocal(), DOC = docLocal(), PACKS = packsLocal();
  if (LAWS) info(`مكتبة القوانين: ${LAWS.laws} قانوناً و${LAWS.arts} مادة`);
  if (JUR) info(`مكتبة القرارات: ${JUR.n} قراراً`);
  if (KB) info(`بنك الأسئلة المبني: ${KB.n} سؤالاً`);
  if (!exists('dist/site/index.html') || !KB) fault('لا بناء على الجهاز (dist/): شغّل python3 build.py ثم انشر');
  else if (LAWS && exists('dist/site/lib/index.json')) {
    const built = JSON.parse(read('dist/site/lib/index.json')).laws.length;
    if (built !== LAWS.laws) fault(`البناء في dist/ أقدم من البيانات (${built} قانوناً مقابل ${LAWS.laws}): شغّل python3 build.py ثم انشر`);
  }
  if (!DOC) note('لا مكتبة خاصة على هذا الجهاز (private/doctrine): يُفحص عددها على الخادم وحده');
  else if (DOC.n !== DOC.total || DOC.orphan || !DOC.n || (DOC.wantFiles && DOC.files !== DOC.wantFiles)) {
    // v8.31.2: لا تُحذف ملفات المكتبة أبداً (كان العلاج قبلُ حذفها ثم فك آخر حزمة، وآخر الحزم لا تحملها)؛ وأداة النشر لا ترفع مكتبة ناقصة
    fault(`المكتبة الخاصة على الجهاز ناقصة أو مختلطة: في ملفاتها ${DOC.n} مقطعاً في ${DOC.files} ملفاً، وفهرسها يقول ${DOC.total} في ${DOC.wantFiles ?? '?'}`
      + (DOC.orphan ? `، و${DOC.orphan} مقطعاً لمراجع ليست في الفهرس` : '') + '. أداة النشر لا ترفعها، فالخادم يحتفظ بنسخته (انظر [4]). لا تحذف شيئاً من private/، '
      + "وأعد ملفاتها من حزمتها (v8.18):  unzip -o /sdcard/Download/qanoun-tahiro-v8.18.zip 'private/doctrine/*' -d .");
    CK.devDoc = false;
  } else { good(`المكتبة الخاصة: ${DOC.total} مقطعاً من ${DOC.docs} مرجعاً، متسقة مع فهرسها`); CK.devDoc = true; }
  for (const pk of PACKS) {
    if (pk.n !== pk.total || !pk.n) { fault(`الحزمة الإضافية «${pk.pack}» على الجهاز ناقصة (في ملفاتها ${pk.n} مقطعاً، وفهرسها يقول ${pk.total}): أعد فك ملفها (qanoun-tahiro-private-${pk.pack}.zip) ثم انشر`); CK.devPack = false; }
    else { good(`الحزمة الإضافية «${pk.pack}»: ${pk.n} مقطعاً من ${pk.docs.length} مراجع، متسقة مع فهرسها`); if (CK.devPack !== false) CK.devPack = true; }
  }
  if (!PACKS.length) info('لا حزمة إضافية على هذا الجهاز (private/doctrine-add): يُفحص ما على الخادم منها وحده');

  // ---------- [2] GitHub ----------
  let GHR = null;                                   // المستودع وآخر التزام عليه: لقسم البناء [5]
  if (!SKIP.includes(',github,')) {
    say('\n[2] GitHub (المستودع، ومنه تُبنى تطبيقات أندرويد وiPhone)');
    let url = tryGit('remote', 'get-url', 'origin') || '';
    const m = url.match(/github\.com[/:]([^/]+)\/([^/]+?)(?:\.git)?\/?$/);
    const owner = m ? m[1] : (process.env.GH_USER || 'zayntahiri1-netizen'), repo = m ? m[2] : (process.env.GH_REPO || 'qanontahiro');
    url = process.env.GH_URL || `https://github.com/${owner}/${repo}.git`;   // دون أي اعتماد مخزّن: المستودع عام (GH_URL للاختبار المحلي كما في push-to-github.sh)
    const head = tryGit('rev-parse', 'HEAD');
    const ls = tryGit('ls-remote', url, 'refs/heads/main');
    const remote = ls ? ls.split(/\s+/)[0] : null;
    if (!head) fault('هذا المجلد ليس مستودع git: شغّل الأمر من ~/qanoun-tahiro');
    else if (!remote) fault(`تعذّر الوصول إلى ${owner}/${repo} على GitHub (الإنترنت؟)`);
    else {
      GHR = { owner, repo, remote };
      if (!gitOk('cat-file', '-e', remote + '^{commit}')) tryGit('fetch', '-q', url, 'main');
      const have = gitOk('cat-file', '-e', remote + '^{commit}');
      const date = have ? tryGit('show', '-s', '--format=%cd', '--date=format:%Y-%m-%d %H:%M', remote) : '';
      if (remote === head) good(`آخر التزام على GitHub (${remote.slice(0, 7)}، ${date}) هو آخر التزام على هذا الجهاز`);
      else if (have && tryGit('rev-parse', remote + '^{tree}') === tryGit('rev-parse', 'HEAD^{tree}'))
        good(`محتوى GitHub (${remote.slice(0, 7)}) هو محتوى هذا الجهاز نفسه`);
      else if (have && gitOk('merge-base', '--is-ancestor', remote, head))
        fault('على هذا الجهاز التزام لم يصل إلى GitHub: أعد خطوة GitHub:  QT_SKIP=cloud,hosting bash tools/deploy-all.sh');
      else fault(`على GitHub (${remote.slice(0, 7)}، ${date}) غير ما على هذا الجهاز (${head.slice(0, 7)})`);
      const dirty = (tryGit('status', '--porcelain') || '').split('\n').filter(l => l.trim() && !l.endsWith(SELF));
      if (dirty.length) fault(`${cnt(dirty.length, 'ملف واحد', 'ملفان', 'ملفات', 'ملفاً')} تغيّر على هذا الجهاز ولم يُدفع إلى GitHub (أولها: ${dirty.slice(0, 3).map(l => l.trimStart().replace(/^\S{1,2}\s+/, '')).join('، ')})`);
      if (have) {
        const rv = (() => { try { return JSON.parse(git('show', remote + ':package.json')).version; } catch { return '?'; } })();
        if (rv === VER) good(`الإصدار على GitHub ${rv}`);
        else fault(`الإصدار على GitHub ${rv}، وعلى هذا الجهاز ${VER}`);
        CK.gh = rv === VER && (remote === head || tryGit('rev-parse', remote + '^{tree}') === tryGit('rev-parse', 'HEAD^{tree}'));
        // سجل الحزم المدفوعة: رسالة كل دفع تبدأ بـ «قانون تاهيرو vX:»
        const rel = (tryGit('log', '--format=%h%x09%cd%x09%s', '--date=format:%Y-%m-%d %H:%M', '-n', '40', remote) || '').split('\n')
          .map(l => l.split('\t')).map(([h, d, s]) => ({ h, d, v: ((s || '').match(/^قانون تاهيرو (v\d+(?:\.\d+)*)/) || [])[1] })).filter(r => r.v);
        if (rel.length) {
          const top = rel.reduce((a, r) => (vcmp(r.v, a) > 0 ? r.v : a), rel[0].v);
          info('الحزم المدفوعة (الأحدث أولاً): ' + rel.slice(0, 8).map(r => `${r.v} (${r.d})`).join(' ← '));
          if (vcmp(rel[0].v, top) < 0) {
            const after = rel.find(r => r.v === top);
            CK.gh = false;
            fault(`آخر دفعة (${rel[0].d}) حزمة ${rel[0].v}، وقد دُفعت قبلها ${top} (${after.d}): فُكّت حزمة أقدم بعد الأحدث فأعادت ملفات قديمة. `
              + `العلاج: أعد أمر آخر حزمة (qanoun-tahiro-${top}.zip) وحده، ولا تحذف شيئاً من private/`);
          } else good(`آخر حزمة مدفوعة ${rel[0].v}، ولا أقدم منها بعدها`);
        }
        const priv = (tryGit('ls-tree', '-r', '--name-only', remote) || '').split('\n').filter(f => f.startsWith('private/'));
        if (priv.length) fault(`${cnt(priv.length, 'ملف واحد', 'ملفان', 'ملفات', 'ملفاً')} من المكتبة الخاصة على GitHub! (${priv.slice(0, 2).join('، ')})`);
        else good('لا ملف من المكتبة الخاصة (private/) على GitHub');
        // بناء هذا الالتزام في GitHub Actions: في القسم [5] آخر الفحص (v8.31.2)
      }
    }
  }

  // ---------- [3] Firebase Hosting ----------
  if (!SKIP.includes(',hosting,')) {
    say(`\n[3] الموقع والتطبيق على الويب (Firebase Hosting: ${SITE})`);
    const dir = path.join(ROOT, 'dist', 'site');
    if (!fs.existsSync(path.join(dir, 'index.html'))) fault('لا يوجد dist/site: شغّل python3 build.py ثم انشر');
    else {
      const walk = (d, pre = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap(e =>
        e.isDirectory() ? walk(path.join(d, e.name), pre + e.name + '/') : [pre + e.name]);
      // ما يتركه firebase.json («ignore»): الملفات المخفية وملفات ‎.bak
      const files = walk(dir).filter(f => !f.split('/').some(s => s.startsWith('.')) && !f.endsWith('.bak') && f !== 'firebase.json');
      const bust = 'qtv=' + Date.now();
      // cleanUrls: ‎/privacy.html يُخدم من ‎/privacy، و‎/about.html من ‎/about، و‎/app/index.html (صفحة النقل إلى الجذر، v8.17) من ‎/app/
      const urlOf = f => {
        const p = f === 'index.html' ? '' : f.endsWith('/index.html') ? f.slice(0, -10) : f.endsWith('.html') ? f.slice(0, -5) : f;
        return SITE + '/' + p.split('/').map(encodeURIComponent).join('/') + '?' + bust;
      };
      const diff = [], miss = []; let same = 0, bytes = 0, done = 0;
      const queue = files.slice();
      const worker = async () => {
        for (let f; (f = queue.shift()) !== undefined;) {
          let r = null;
          for (let k = 0; k < 3 && !r; k++) {
            try {
              const res = await fetch(urlOf(f), { headers: { 'Cache-Control': 'no-cache' } });
              r = { status: res.status, buf: Buffer.from(await res.arrayBuffer()) };
            } catch { await new Promise(z => setTimeout(z, 1500 * (k + 1))); }
          }
          if (!r || r.status !== 200) miss.push(`${f} (${r ? r.status : 'الشبكة'})`);
          else if (hash(r.buf) === hash(fs.readFileSync(path.join(dir, f)))) same++;
          else diff.push(f);
          if (r) bytes += r.buf.length;
          if (process.stdout.isTTY) process.stdout.write(`\r  … ${++done}/${files.length}`);
        }
      };
      await Promise.all(Array.from({ length: 6 }, worker));
      if (process.stdout.isTTY) process.stdout.write('\r' + ' '.repeat(30) + '\r');
      CK.site = !diff.length && !miss.length;
      if (!diff.length && !miss.length) good(`${same} ملفاً من ${files.length} مطابقة للمنشور بايتاً ببايت (نُزّل ${(bytes / 1048576).toFixed(1)} م.ب)`);
      else {
        if (diff.length) fault(`${cnt(diff.length, 'ملف منشور واحد', 'ملفان منشوران', 'ملفات منشورة', 'ملفاً منشوراً')} يختلف عن بناء هذا الجهاز (أولها: ${diff.slice(0, 4).join('، ')}): أعد خطوة الموقع:  QT_SKIP=cloud,github bash tools/deploy-all.sh`
          + ' (وإن كنت أعدت python3 build.py بعد النشر فهذا متوقع: أعد النشر)');
        if (miss.length) fault(`${cnt(miss.length, 'ملف واحد', 'ملفان', 'ملفات', 'ملفاً')} غير منشور (أولها: ${miss.slice(0, 4).join('، ')})`);
        if (same) info(`${cnt(same, 'ملف واحد مطابق', 'ملفان مطابقان', 'ملفات مطابقة', 'ملفاً مطابقة')}`);
      }
      // v8.17: التطبيق في جذر الموقع، وعنوانه القديم ‎/app/ ينقل إليه، وملفاته القديمة (‎/app/questions.json…) تُحوَّل إلى الجذر
      {
        let rd = null;
        try { const res = await fetch(SITE + '/app/questions.json?' + bust, { redirect: 'manual' }); rd = { status: res.status, loc: res.headers.get('location') || '' }; } catch {}
        if (rd && rd.status === 301 && /\/questions\.json(?:\?|$)/.test(rd.loc.replace(/^https?:\/\/[^/]+/, '')) && !/\/app\//.test(rd.loc)) good('التطبيق في جذر الموقع، وملفات عنوانه القديم ‎/app/ تُحوَّل إليه');
        else fault(`ملفات عنوان التطبيق القديم ‎/app/ لا تُحوَّل إلى الجذر (${rd ? rd.status + ' ' + rd.loc : 'الشبكة'}): انشر الموقع بـ firebase.json الجديد`);
      }
      // v8.18: ads.txt في جذر الموقع لإعلانات Google AdSense (البائع المأذون له)، كما بُني من config/cloud.json ← adsense.adsTxt
      if (fs.existsSync(path.join(dir, 'ads.txt'))) {
        let at = null;
        try { const res = await fetch(SITE + '/ads.txt?' + bust); at = { status: res.status, type: res.headers.get('content-type') || '', body: await res.text() }; } catch {}
        const want = fs.readFileSync(path.join(dir, 'ads.txt'), 'utf8').trim();
        if (at && at.status === 200 && /text\/plain/.test(at.type) && at.body.trim() === want) good('ads.txt منشور في جذر الموقع (Google AdSense: ' + want.split(',')[1].trim() + ')');
        else fault(`ads.txt غير منشور كما في البناء (${at ? at.status + ' ' + at.type : 'الشبكة'}): انشر الموقع:  QT_SKIP=cloud,github bash tools/deploy-all.sh`);
      }
      // v8.22: إعلان المكافأة من Google Ad Manager في نسخة الويب المنشورة (الوحدة كما في config/cloud.json ← admanager.rewarded)
      if ((CFG.admanager || {}).rewarded) {
        let body = '';
        try { body = await (await fetch(SITE + '/?' + bust, { headers: { 'Cache-Control': 'no-cache' } })).text(); } catch {}
        if (body.includes(`"admanager":{"rewarded":"${CFG.admanager.rewarded}"`) && body.includes("const GAM_LIB = 'https://securepubads.g.doubleclick.net/tag/js/gpt.js';"))
          good('إعلان المكافأة من Google Ad Manager في نسخة الويب (' + CFG.admanager.rewarded + ')');
        else fault('نسخة الويب المنشورة لا تحمل وحدة مكافأة Ad Manager: انشر الموقع:  QT_SKIP=cloud,github bash tools/deploy-all.sh');
      }
      // v8.15: رابط «تحدَّ صديقاً» ‎/c/<الرمز> يُوجَّه إلى صفحة فتح التحدي في التطبيق (firebase.json: rewrites)
      if (fs.existsSync(path.join(dir, 'c', 'index.html'))) {
        let cr = null;
        try { const res = await fetch(SITE + '/c/QT-0-XA-00?' + bust, { headers: { 'Cache-Control': 'no-cache' } }); cr = { status: res.status, buf: Buffer.from(await res.arrayBuffer()) }; } catch {}
        if (cr && cr.status === 200 && hash(cr.buf) === hash(fs.readFileSync(path.join(dir, 'c', 'index.html')))) good('رابط التحدي (‎/c/<الرمز>) يفتح صفحة فتح التحدي في التطبيق');
        else fault(`رابط التحدي (‎/c/<الرمز>) لا يصل إلى صفحته (${cr ? cr.status : 'الشبكة'}): انشر الموقع بـ firebase.json الجديد`);
      }
      // v8.16: رابط «ادعُ صديقاً» ‎/r/<الرمز> يُوجَّه إلى صفحة فتح الدعوة في التطبيق
      if (fs.existsSync(path.join(dir, 'r', 'index.html'))) {
        let rr = null;
        try { const res = await fetch(SITE + '/r/ABCDEF?' + bust, { headers: { 'Cache-Control': 'no-cache' } }); rr = { status: res.status, buf: Buffer.from(await res.arrayBuffer()) }; } catch {}
        if (rr && rr.status === 200 && hash(rr.buf) === hash(fs.readFileSync(path.join(dir, 'r', 'index.html')))) good('رابط الدعوة (‎/r/<الرمز>) يفتح صفحة فتح الدعوة في التطبيق');
        else fault(`رابط الدعوة (‎/r/<الرمز>) لا يصل إلى صفحته (${rr ? rr.status : 'الشبكة'}): انشر الموقع بـ firebase.json الجديد`);
      }
      if (fs.existsSync(path.join(dir, 'assetlinks.json'))) {
        const al = await call('GET', SITE + '/.well-known/assetlinks.json?' + bust);
        if (al.status === 200) good('‎/.well-known/assetlinks.json منشور: أندرويد يفتح روابط التحدي والدعوة في التطبيق مباشرة');
        else fault(`‎/.well-known/assetlinks.json غير منشور (${al.status})`);
      }
      const pv = await call('GET', SITE + '/private/doctrine/index.json?' + bust);
      if (pv.status === 404) good('المكتبة الخاصة غير منشورة على الموقع (404)');
      else if (pv.status === 200) fault('المكتبة الخاصة منشورة على الموقع! (‎/private/doctrine/index.json)');
      else note(`تعذّر التحقق من غياب المكتبة الخاصة عن الموقع (${pv.status})`);
    }
  }

  // ---------- [4] Supabase ----------
  if (!SKIP.includes(',cloud,')) {
    say(`\n[4] الخادم (Supabase: ${REF || '?'})`);
    let token = process.env.SUPABASE_ACCESS_TOKEN || '';
    if (!token && REF) {
      say('  رمز الوصول الشخصي لـ Supabase (يبدأ بـ sbp_، من https://supabase.com/dashboard/account/tokens)، لا يظهر وأنت تلصقه.');
      say('  و«Enter» فارغاً يتخطى فحص الخادم.');
      token = await ask('  SUPABASE_ACCESS_TOKEN: ', true);
    }
    if (!REF) fault('تعذّر استخراج معرّف مشروع Supabase من config/cloud.json');
    else if (!token) note('تُخطّي فحص الخادم: لا رمز وصول');
    else if (!/^sbp_[A-Za-z0-9_]+$/.test(token)) fault('رمز الوصول يجب أن يبدأ بـ sbp_');
    else {
      const sql = query => call('POST', API + '/database/query', { token, json: { query } });
      const pj = await call('GET', API, { token });
      if (!pj.ok) fault(`تعذّر الوصول إلى المشروع (${pj.status}): ${short(pj.data)}`);
      else {
        good(`المشروع ${pj.data && pj.data.name ? pj.data.name : REF}${pj.data && pj.data.status ? ' (' + pj.data.status + ')' : ''}`);
        // الهجرات: كل ملف في supabase/migrations مسجل في سجل الهجرات على الخادم
        const local = fs.readdirSync(path.join(ROOT, 'supabase', 'migrations')).filter(f => /^\d+_.+\.sql$/.test(f)).sort();
        const mt = await sql('select version from supabase_migrations.schema_migrations;');
        if (!mt.ok) fault(`تعذّرت قراءة سجل الهجرات (${mt.status}): ${short(mt.data)}`);
        else {
          const applied = new Set((Array.isArray(mt.data) ? mt.data : []).map(r => String(r.version)));
          const missing = local.filter(f => !applied.has(f.split('_')[0]));
          if (missing.length) fault(`${cnt(missing.length, 'هجرة واحدة', 'هجرتان', 'هجرات', 'هجرة')} لم تُطبق (أولها: ${missing.slice(0, 3).join('، ')})`);
          else good(`الهجرات كلها مطبقة (${local.length})`);
        }
        // دوال القاعدة التي يستدعيها التطبيق مباشرة في آخر إصدار: «ادعُ صديقاً» (v8.16) وهدية الدخول (v8.15)
        const fx = row(await sql("select to_regprocedure('public.qt_ref_redeem(text)') is not null as ref, to_regprocedure('public.qt_ref_me()') is not null as me, to_regprocedure('public.qt_tok_login()') is not null as login;"));
        if (!fx) fault('تعذّر التحقق من دوال القاعدة');
        else if ((fx.ref === true || fx.ref === 't') && (fx.me === true || fx.me === 't') && (fx.login === true || fx.login === 't'))
          good('دوال «ادعُ صديقاً» وهدية الدخول اليومية في القاعدة');
        else fault('دوال «ادعُ صديقاً» أو هدية الدخول ناقصة في القاعدة: أعد خطوة الخادم');
        // v8.21: «مجتمع القانونيين» — دوال التطبيق والإشراف، وقائمة الألفاظ الأولية، والجداول مغلقة أمام التطبيق
        const cm = row(await sql("select to_regprocedure('public.qt_cm_feed(text,text,text,text,bigint,uuid,integer,integer)') is not null as feed, to_regprocedure('public.qt_cm_mod_apply(text,bigint,text,text,text,text)') is not null as mod, to_regprocedure('public.qt_cm_admin_act(text,text,bigint,uuid,text)') is not null as adm, (select count(*) from public.qt_cm_words)::int as words, has_table_privilege('authenticated', 'public.qt_cm_posts', 'select') as open;"));
        const yes = v => v === true || v === 't';
        if (!cm) fault('تعذّر التحقق من «مجتمع القانونيين» في القاعدة');
        else if (yes(cm.feed) && yes(cm.mod) && yes(cm.adm) && cm.words > 100 && !yes(cm.open)) good(`«مجتمع القانونيين» في القاعدة: الدوال، و${cm.words} لفظاً في قائمة الإشراف، والجداول مغلقة أمام التطبيق`);
        else fault('«مجتمع القانونيين» ناقص في القاعدة (أو جداوله مفتوحة للتطبيق): أعد خطوة الخادم');
        // v8.23: البحث الجديد في مصادر TAHIRO AI — كلمات كل مصدر مقطّعة وتواترها محسوب، وسؤال معروف يجد مادته؛ والمشاركة بمرفق
        const tk = row(await sql("select public.qt_tok_fill('status', 0) as r, to_regprocedure('public.qt_cm_post_create(text,text,text,bigint,text,bigint,text,bigint)') is not null as share, (select string_agg(f.slug || ':' || f.n, ',') from public.qt_law_find('فترة الاختبار بالنسبة للأطر في مدونة الشغل', 3) f) as top;"));
        if (!tk || !tk.r) fault('تعذّر التحقق من البحث الجديد (هجرة v8.23): أعد خطوة الخادم');
        else {
          const st = tk.r, rd = st.ready || {}, left = ['law', 'kb', 'juris', 'cm'].filter(k => Number(st[k] || 0) > 0);
          if (left.length) fault(`البحث الجديد لم يكتمل: بقي تقطيع ${left.map(k => `${k} (${st[k]})`).join('، ')} — أعد أمر النشر، فيكمل الخطوة 5هـ من حيث توقفت`);
          else if (!rd.law || !rd.kb || !rd.juris) fault('البحث الجديد غير مفعّل لكل المصادر: أعد أمر النشر');
          else if (!/labour:1[34]\b/.test(String(tk.top || ''))) fault(`البحث الجديد لم يجد مادة فترة الاختبار في مدونة الشغل (وجد: ${tk.top || 'لا شيء'})`);
          else good(`البحث الجديد في مصادر TAHIRO AI مفعّل: ${rd.law} مادة، و${rd.kb} سؤالاً، و${rd.juris} قراراً؛ وسؤال الاختبار يجد مادته (${tk.top})`);
          const mb = Number(st.mb || 0);
          if (mb >= 460) fault(`قاعدة البيانات ${mb} م.ب: قريبة من حد الخطة المجانية (500 م.ب) — انظر «حجم قاعدة البيانات» في docs/v8-guide.md`);
          else if (mb) good(`حجم قاعدة البيانات ${mb} م.ب من 500`);
          if (yes(tk.share)) good('المشاركة في «مجتمع القانونيين»: مادة من النصوص أو قرار مرفق بمنشور');
          else fault('دالة النشر بمرفق (v8.23، وباقتباس التعليق في v8.24) غير موجودة في القاعدة: أعد خطوة الخادم');
        }
        // v8.24: الصور الشخصية، والتعليقات بميزات المنشور (الرد، والتفاعل، والإهداء، والحفظ، والمشاركة)، ومنشورات المجموعات في الصفحة العامة
        const v824 = row(await sql("select to_regprocedure('public.qt_avatar_set(text,bigint)') is not null as av, to_regprocedure('public.qt_cm_comment_create(bigint,text,bigint,text,text)') is not null as cc, to_regprocedure('public.qt_cm_comment_react(bigint,text)') is not null as cr, to_regprocedure('public.qt_cm_comment_gift(bigint)') is not null as cg, to_regprocedure('public.qt_cm_csaved(integer)') is not null as cs, to_regprocedure('public.qt_cm_pint(public.qt_cm_posts,uuid)') is not null as pint, (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'qt_cm_comments' and column_name in ('parent_id', 'reply_uid', 'ref_kind', 'likes_count'))::int as cols, has_table_privilege('authenticated', 'public.qt_cm_creactions', 'select') as open;"));
        if (!v824) fault('تعذّر التحقق من هجرة v8.24');
        else if (yes(v824.av) && yes(v824.cc) && yes(v824.cr) && yes(v824.cg) && yes(v824.cs) && yes(v824.pint) && v824.cols === 4 && !yes(v824.open))
          good('v8.24 في القاعدة: الصور الشخصية، والتعليق بالرد والتفاعل والإهداء والحفظ، ومنشورات المجموعات في الصفحة العامة');
        else fault('هجرة v8.24 ناقصة في القاعدة (الصور الشخصية أو التعليقات أو المجموعات): أعد خطوة الخادم');
        // v8.25: الصورة الشخصية المرفوعة (جدولها وحارس البذرة وحاويتها العامة)، ونوع المنشور «عادي»، والحساب الرسمي ومحتواه الأول
        const v825 = row(await sql("select to_regclass('public.qt_photos') is not null as tbl, to_regprocedure('public.qt_photo_set(uuid,bigint,text)') is not null as ps, to_regprocedure('public.qt_photo_due(integer)') is not null as pd, (select count(*) from pg_trigger where tgname = 'qt_seed_guard_b')::int as trg, coalesce((select pg_get_constraintdef(c.oid) from pg_constraint c where c.conname = 'qt_cm_posts_category_check') like '%general%', false) as gen, (select count(*) from public.qt_cm_posts where uid = public.qt_official() and status = 'published')::int as posts, (select count(*) from public.qt_cm_groups where owner_id = public.qt_official() and status = 'active')::int as groups, coalesce((select b.public from storage.buckets b where b.id = 'qt-avatars'), false) as bucket;"));
        if (!v825) fault('تعذّر التحقق من هجرة v8.25 (الصورة الشخصية والحساب الرسمي): أعد خطوة الخادم');
        else {
          if (yes(v825.tbl) && yes(v825.ps) && yes(v825.pd) && Number(v825.trg) === 2 && yes(v825.gen))
            good('v8.25 في القاعدة: الصورة الشخصية المرفوعة وحارس البذرة (اللوحة والمجتمع)، ونوع المنشور «عادي»');
          else fault('هجرة v8.25 ناقصة في القاعدة (الصور أو حارس البذرة أو نوع «عادي»): أعد خطوة الخادم');
          if (Number(v825.posts) > 0 && Number(v825.groups) > 0) good(`الحساب الرسمي «فريق قانون تاهيرو»: ${v825.posts} منشوراً و${v825.groups} مجموعات عامة`);
          else note('لم يُنشر المحتوى الأول للحساب الرسمي في «مجتمع القانونيين»: أعد خطوة الخادم');
          if (yes(v825.bucket)) good('حاوية الصور الشخصية qt-avatars عامة في Supabase Storage');
          else note('حاوية الصور qt-avatars لم تُنشأ بعد: تُنشئها الدالة qt-ai مع أول صورة مقبولة');
        }
        // v8.30: المشاركة دون كتابة، ومنشور متصدري الترتيب اليومي (جدول الأيام، ودالته، ولوحة المنشور)
        const v830 = row(await sql("select to_regclass('public.qt_cm_daily') is not null as tbl, to_regprocedure('public.qt_cm_daily()') is not null as fn, exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'qt_cm_posts' and column_name = 'board') as col, position('v_bare' in coalesce((select prosrc from pg_proc where oid = to_regprocedure('public.qt_cm_post_create(text,text,text,bigint,text,bigint,text,bigint)')), '')) > 0 as bare, (select count(*) from public.qt_cm_daily where post_id is not null)::int as days;"));
        if (!v830) fault('تعذّر التحقق من هجرة v8.30 (المشاركة دون كتابة ومتصدري الترتيب): أعد خطوة الخادم');
        else if (yes(v830.tbl) && yes(v830.fn) && yes(v830.col) && yes(v830.bare))
          good(`v8.30 في القاعدة: المشاركة دون كتابة، ومنشور متصدري الترتيب كل يوم${Number(v830.days) ? ` (نُشر ${v830.days} يوماً)` : ' (يُنشر عند أول فتح للمجتمع في اليوم)'}`);
        else fault('هجرة v8.30 ناقصة في القاعدة (المشاركة دون كتابة أو متصدرو الترتيب): أعد خطوة الخادم');
        // v8.31: البحث بالمعنى (المعجم ودالتا البحث وجسر البنك)، وعمودا البنك، وخطط الاستعلام المخصصة
        const v831 = row(await sql("select (select count(*) from public.qt_syn)::int as syn, to_regprocedure('public.qt_law_hunt(text,int,text[],text[],text[])') is not null as hunt, to_regprocedure('public.qt_kb_hunt(text,int,text)') is not null as kbh, (select count(*) from public.qt_kb where ls is not null)::int as ls, (select count(*) from public.qt_kb where o is not null)::int as o, coalesce((select proconfig from pg_proc where oid = to_regprocedure('public.qt_kb_find(text,int,text)')), '{}') @> array['plan_cache_mode=force_custom_plan'] as plan;"));
        if (!v831) fault('تعذّر التحقق من هجرة v8.31 (البحث بالمعنى): أعد خطوة الخادم');
        else if (Number(v831.syn) > 1000 && yes(v831.hunt) && yes(v831.kbh) && yes(v831.plan)) {
          good(`v8.31 في القاعدة: البحث بالمعنى (${v831.syn} صورة في معجم المرادفات)${Number(v831.ls) ? `، وجسر البنك إلى ${v831.ls} سؤالاً، وترتيب الخيارات القديم لـ ${v831.o}` : '؛ والبنك لم يُحمَّل بعد بعمودي v8.31: أعد خطوة قاعدة المعرفة'}`);
          CK.syn = Number(v831.syn); CK.o = Number(v831.o); CK.bridge = Number(v831.ls);
        } else { fault('هجرة v8.31 ناقصة في القاعدة (المعجم أو دالتا البحث بالمعنى أو خطط الاستعلام): أعد خطوة الخادم'); CK.syn = false; }
        // v8.31.2: قائمة ما سُلّم — الفصل 505 بنصه المصحَّح على الخادم، وثلاثة أسئلة طلبة دون رقم مادة (بالدارجة والفرنسية) تجد موادها
        // ببحث TAHIRO AI الأول نفسه (qt_law_hunt بكلام الطالب، العشر الأولى)
        if (CK.syn) {
          const f505 = row(await sql("select coalesce((select body from public.qt_law_articles where slug = 'doc' and n = '505'), '') as b;"));
          CK.doc505 = !!(f505 && f505.b.includes('كان للبائع أن يحبسها'));
          if (CK.doc505) good('الفصل 505 من ق.ل.ع على الخادم بنصه المصحَّح: «كان للبائع أن يحبسها»');
          else fault(`الفصل 505 من ق.ل.ع على الخادم ليس بنصه المصحَّح (${f505 ? short(f505.b).slice(0, 60) : 'تعذّرت قراءته'}): أعد خطوة الخادم`);
          const HUNT = [['طردني الباطرون بلا سبب، شنو حقي فالتعويض؟', ['labour:35', 'labour:41', 'labour:39', 'labour:43'], 'مدونة الشغل'],
                        ['licenciement abusif indemnité du salarié', ['labour:41', 'labour:35', 'labour:39'], 'مدونة الشغل'],
                        ['شحال مدة الحراسة النظرية فالكوميسارية؟', ['criminal_proc:66', 'criminal_proc:80'], 'المسطرة الجنائية']];
          const got = [];
          for (const [q, gold, law] of HUNT) {
            const h = row(await sql(`select coalesce(string_agg(h.slug || ':' || h.n, ',' order by h.rk), '') as top from public.qt_law_hunt($qth$${q}$qth$, 10) with ordinality as h(slug, n, label, path, body, notes, title, word, stale, score, rk);`));
            const top = h ? h.top.split(',').filter(Boolean) : [];
            const hit = top.findIndex(k => gold.includes(k));
            got.push({ q, law, hit, art: hit >= 0 ? top[hit].split(':')[1] : '' });
          }
          CK.hunt = got;
          if (got.every(g => g.hit >= 0)) good('البحث بالمعنى دون رقم المادة: ' + got.map(g => `«${g.q.slice(0, 26)}…» ← ${g.law} ${g.art} (المرتبة ${g.hit + 1})`).join('، '));
          else fault('البحث بالمعنى لم يجد مادة سؤال دون رقم: ' + got.filter(g => g.hit < 0).map(g => `«${g.q}»`).join('، ') + ' — أعد خطوة الخادم');
        }
        // v8.31.1: الحزم الإضافية في المكتبة الخاصة (الدليل العملي لقانون المسطرة المدنية 58.25)، لا تحذفها المكتبة الأصلية
        const v8311 = row(await sql("select to_regprocedure('public.qt_doc_pack_prune(text,text)') is not null as fn, to_regprocedure('public.qt_doc_pack_claim(text,text[])') is not null as claim;"));
        if (!v8311) fault('تعذّر التحقق من هجرتي v8.31.1 وv8.31.2 (حزم المكتبة الخاصة): أعد خطوة الخادم');
        else if (!yes(v8311.fn) || !yes(v8311.claim)) fault(`هجرة ${yes(v8311.fn) ? 'v8.31.2' : 'v8.31.1'} ناقصة في القاعدة (حزم المكتبة الخاصة): أعد خطوة الخادم`);
        else good('v8.31.1 وv8.31.2 في القاعدة: الحزم الإضافية في المكتبة الخاصة، وتحلّ كل حزمة محل النسخة القديمة من مراجعها');
        // v8.21.2: التسجيل بالبريد وبالهاتف مقفل، والدخول المجهول مفتوح (الكتابة في المجتمع بحساب Google وحده)
        const ac = await call('GET', API + '/config/auth', { token });
        if (!ac.ok || !ac.data) fault(`تعذّرت قراءة إعدادات المصادقة (${ac.status}): ${short(ac.data)}`);
        else if (ac.data.external_email_enabled === false && ac.data.external_phone_enabled === false && ac.data.external_anonymous_users_enabled === true)
          good('المصادقة: الاسم المستعار وGoogle مفتوحان، والتسجيل بالبريد وبالهاتف مقفل');
        else fault('التسجيل بالبريد أو بالهاتف مفتوح في Supabase (فيكتب في «مجتمع القانونيين» من ليس له Google): أعد خطوة الخادم');
        // الدوال الثلاث
        const fl = await call('GET', API + '/functions', { token });
        const fns = fl.ok && Array.isArray(fl.data) ? fl.data : null;
        if (!fns) fault(`تعذّرت قراءة الدوال (${fl.status}): ${short(fl.data)}`);
        else for (const slug of ['qt-pulse', 'qt-ai', 'qt-ads']) {
          const f = fns.find(x => x.slug === slug);
          if (!f) fault(`الدالة ${slug} غير منشورة`);
          else if (f.status && f.status !== 'ACTIVE') fault(`الدالة ${slug} حالتها ${f.status}`);
          else good(`${slug}: منشورة ونشطة (الإصدار ${f.version ?? '?'}، آخر نشر ${when(f.updated_at)} UTC)`);
        }
        // قاعدة المعرفة (بنك الأسئلة)
        if (KB) {
          const r = row(await sql(`select count(*)::int as n, count(*) filter (where stamp = '${KB.stamp}')::int as m from public.qt_kb;`));
          if (!r) fault('تعذّرت قراءة قاعدة المعرفة');
          else if (r.m === KB.n && r.n === KB.n) { good(`قاعدة المعرفة: ${r.n} سؤالاً، نسخة هذا الجهاز (${KB.stamp})`); CK.kb = r.n; }
          else { fault(`قاعدة المعرفة على الخادم ${r.n} سؤالاً، منها ${r.m} من بنك هذا الجهاز (${KB.n}): أعد خطوة الخادم`); CK.kb = false; }
        }
        // مكتبة القوانين
        if (LAWS) {
          const r = row(await sql('select public.qt_law_stamp() as s, (select count(*) from public.qt_laws)::int as laws, (select count(*) from public.qt_law_articles)::int as arts;'));
          if (!r) fault('تعذّرت قراءة مكتبة القوانين');
          else if (r.s === LAWS.stamp && r.laws === LAWS.laws && r.arts === LAWS.arts) { good(`مكتبة القوانين: ${r.laws} قانوناً و${r.arts} مادة، نسخة هذا الجهاز (${LAWS.stamp})`); CK.laws = true; }
          else fault(`مكتبة القوانين على الخادم ${r.laws} قانوناً و${r.arts} مادة (النسخة ${r.s || (r.n || r.laws ? 'مختلطة' : 'فارغة')})، وعلى الجهاز ${LAWS.laws} و${LAWS.arts} (${LAWS.stamp}): أعد خطوة الخادم`);
        }
        // مكتبة القرارات
        if (JUR) {
          const r = row(await sql('select public.qt_juris_stamp() as s, (select count(*) from public.qt_juris)::int as n;'));
          if (!r) fault('تعذّرت قراءة مكتبة القرارات');
          else if (r.s === JUR.stamp && r.n === JUR.n) good(`مكتبة القرارات: ${r.n} قراراً، نسخة هذا الجهاز (${JUR.stamp})`);
          else fault(`مكتبة القرارات على الخادم ${r.n} قراراً (النسخة ${r.s || (r.n || r.laws ? 'مختلطة' : 'فارغة')})، وعلى الجهاز ${JUR.n} (${JUR.stamp}): أعد خطوة الخادم`);
        }
        // المكتبة الخاصة: الأصلية بنسختها، والحزم الإضافية كلٌّ بنسختها، ومرجع تحمله حزمة له نصها وحده (v8.31.2: لا بقايا من نسخته القديمة)
        const r = row(await sql(`with p as (select coalesce(array_agg(distinct doc), '{}') as docs from public.qt_doc where stamp like 'add:%')
          select public.qt_doc_stamp() as s, (select count(*) from public.qt_doc where coalesce(stamp, '') not like 'add:%')::int as main,
                 (select count(*) from public.qt_doc where stamp like 'add:%')::int as add, (select count(*) from public.qt_doc)::int as n,
                 (select count(*) from public.qt_doc_src)::int as d, (select array_to_json(docs) from p) as pdocs,
                 (select count(*) from public.qt_doc q, p where coalesce(q.stamp, '') not like 'add:%' and q.doc = any (p.docs))::int as stale,
                 coalesce((select json_object_agg(stamp, n) from (select stamp, count(*)::int as n from public.qt_doc where stamp like 'add:%' group by stamp) x), '{}'::json) as packs;`));
        if (!r) fault('تعذّرت قراءة المكتبة الخاصة');
        else {
          const pdocs = new Set([...(r.pdocs || []), ...PACKS.flatMap(pk => pk.docs)]);
          const keep = DOC ? Object.entries(DOC.per).reduce((a, [d, k]) => a + (pdocs.has(d) ? 0 : k), 0) : null;
          const wantDocs = DOC ? new Set([...DOC.docSet, ...pdocs]).size : null;
          const ver = r.s || (r.main ? 'مختلطة' : 'فارغة');
          if (r.stale) { fault(`بقي على الخادم ${r.stale} مقطعاً من النسخة القديمة لمراجع تحملها حزمة إضافية: أعد خطوة الخادم (تحذفها الخطوة 5د)`); CK.doc = false; }
          if (!DOC) { info(`المكتبة الخاصة على الخادم: ${r.main} مقطعاً في الأصلية (النسخة ${ver}) و${r.add} في الحزم الإضافية، من ${r.d} مرجعاً`); if (!r.stale) CK.doc = r.main > 0; }
          else if (r.stale) { /* سببه في السطر أعلاه */ }
          else if (r.s === DOC.stamp && r.main === keep && r.d === wantDocs) {
            good(`المكتبة الخاصة: ${r.main} مقطعاً في الأصلية، نسخة هذا الجهاز (${DOC.stamp})${r.add ? `، و${r.add} في الحزم الإضافية` : ''}؛ ${r.n} مقطعاً من ${r.d} مرجعاً`);
            CK.doc = true;
          } else { fault(`المكتبة الخاصة على الخادم ${r.main} مقطعاً في الأصلية (النسخة ${ver}) من ${r.d} مرجعاً، وينتظر من هذا الجهاز ${keep} من ${wantDocs} (${DOC.stamp}): أعد خطوة الخادم`); CK.doc = false; }
          for (const pk of PACKS) {
            const n = Number((r.packs || {})[pk.stamp] || 0);
            if (n === pk.n) { good(`الحزمة الإضافية «${pk.pack}» على الخادم: ${n} مقطعاً من ${pk.docs.length} مراجع، نسخة هذا الجهاز${r.stale ? '' : '، ولا بقايا من نسخة مراجعها القديمة'}`); CK.pack = CK.pack !== false && !r.stale; CK.packN = n; CK.packDocs = pk.docs.length; }
            else { fault(`الحزمة الإضافية «${pk.pack}» على الخادم ${n ? n + ' مقطعاً بغير نسخة هذا الجهاز' : 'غائبة'} (على الجهاز ${pk.n}): أعد خطوة الخادم`); CK.pack = false; }
          }
          if (!PACKS.length && r.add) { info(`على الخادم ${r.add} مقطعاً في ${Object.keys(r.packs || {}).length} حزم إضافية ليست على هذا الجهاز`); CK.pack = !r.stale; CK.packN = r.add; }
        }
      }
    }
  }

  // ---------- [5] بناء GitHub Actions لآخر التزام (v8.31.2) ----------
  // واجهة GitHub العامة دون رمز (60 طلباً في الساعة لكل عنوان). وما فشل: المهمة والخطوة وأسطر الخطأ (Annotations) التي تكتبها
  // scripts/ci-errors.sh و.github/qt-errors.json، فيُعرف السبب هنا دون فتح السجل.
  const BUILDS = {};
  if (GHR) {
    say(`\n[5] بناء GitHub Actions لآخر التزام (${GHR.remote.slice(0, 7)}): أندرويد وiPhone والاختبارات`);
    const H = { headers: { 'User-Agent': 'qanoun-tahiro-verify', Accept: 'application/vnd.github+json' } };
    const gh = u => call('GET', /^https?:/.test(u) ? u : `${GH_API}/repos/${GHR.owner}/${GHR.repo}${u}`, H);
    // آخر تشغيل لكل مسار (وإعادة التشغيل محاولة في التشغيل نفسه)
    const latest = rs => Object.values(rs.reduce((a, r) => { const k = r.workflow_id || r.name; if (!a[k] || (r.run_number || 0) > (a[k].run_number || 0)) a[k] = r; return a; }, {}));
    const list = async () => { const ar = await gh(`/actions/runs?head_sha=${GHR.remote}&per_page=30`); return { ar, runs: ar.ok && ar.data && Array.isArray(ar.data.workflow_runs) ? latest(ar.data.workflow_runs) : null }; };
    let { ar, runs } = await list();
    const t0 = Date.now(), pending = rs => !rs.length || rs.some(r => r.status !== 'completed'); let shown = -1;
    while (WAIT && runs && pending(runs) && Date.now() - t0 < 40 * 60e3 && !(!runs.length && Date.now() - t0 > 5 * 60e3)) {
      const m = Math.round((Date.now() - t0) / 60e3);
      const st = runs.length ? runs.map(r => `${r.name} ${r.status !== 'completed' ? '⏳' : r.conclusion === 'success' ? '✓' : '✗'}`).join(' · ') : 'لم يبدأ بعد';
      if (process.stdout.isTTY) process.stdout.write(`\r  ⏳ ينتظر البناء (${m} د من 40 على الأكثر): ${st}      `);
      else if (m % 5 === 0 && m !== shown) { say(`  ⏳ ${m} د: ${st}`); shown = m; }
      await new Promise(z => setTimeout(z, Number(process.env.QT_WAIT_MS || 75000)));
      const nx = await list();
      if (!nx.runs) { ar = nx.ar; runs = null; break; }
      runs = nx.runs;
    }
    if (WAIT && process.stdout.isTTY) process.stdout.write('\r' + ' '.repeat(100) + '\r');
    if (!runs) note(`تعذّرت قراءة حالة البناء من GitHub (${ar.status}${ar.status === 403 || ar.status === 429 ? '، حدّ الطلبات العامة: أعد الفحص بعد ساعة' : ''}): افتحها من https://github.com/${GHR.owner}/${GHR.repo}/actions`);
    else if (!runs.length) note('لم يبدأ بناء لهذا الالتزام بعد (يبدأ خلال دقيقة من الدفع): أعد الفحص بعد قليل بـ  node tools/verify-deploy.mjs --wait');
    else {
      for (const r of runs) {
        const nm = r.name || r.display_title || 'build';
        BUILDS[nm] = r.status !== 'completed' ? 'running' : r.conclusion;
        if (r.status !== 'completed') info(`⏳ «${nm}» جارٍ (${r.status})`);
        else if (r.conclusion === 'success') good(`«${nm}» نجح`);
        else if (r.conclusion === 'skipped') info(`«${nm}» متروك`);
        else {
          fault(`«${nm}» انتهى بـ ${r.conclusion}: ${r.html_url}`);
          const jr = await gh(`/actions/runs/${r.id}/jobs?per_page=30`);
          const jobs = jr.ok && jr.data && Array.isArray(jr.data.jobs) ? jr.data.jobs.filter(j => j.conclusion && !['success', 'skipped', 'neutral'].includes(j.conclusion)) : [];
          if (!jobs.length) say('      ← (تعذّرت قراءة مهامه: افتح الرابط)');
          for (const j of jobs.slice(0, 3)) {
            const st = (j.steps || []).filter(x => ['failure', 'cancelled', 'timed_out'].includes(x.conclusion));
            say(`      ← «${j.name}»${st.length ? ` في خطوة «${st[0].name}»` : ''} (${j.conclusion})`);
            const an = j.check_run_url ? await gh(j.check_run_url + '/annotations?per_page=50') : null;
            const all = an && an.ok && Array.isArray(an.data) ? an.data.filter(a => a.annotation_level === 'failure') : [];
            const useful = all.filter(a => !/^Process completed with exit code \d+\.?$/.test(String(a.message || '').trim()));
            for (const a of (useful.length ? useful : all).slice(0, 5))
              say(`      ← ${a.title && !/^(error|\.github)/i.test(a.title) ? a.title + ': ' : ''}${String(a.message || '').replace(/\s+/g, ' ').trim().slice(0, 240)}`);
          }
        }
      }
      if (runs.some(r => r.status !== 'completed')) note('البناء لم ينتهِ بعد: أعد الفحص بعد دقائق بـ  node tools/verify-deploy.mjs --wait  (ينتظر حتى ينتهي)');
    }
  }

  // ---------- [6] ما سُلّم في v8.31 وv8.31.1 وv8.31.2: هل هو منشور؟ ----------
  // من الفحوص أعلاه على الخادم والموقع نفسيهما، ومن البناء على هذا الجهاز (والموقع المنشور مطابق له بايتاً ببايت في [3]).
  // لا يُعدّ شيء هنا مرة ثانية: ما فشل منها عُدّ في قسمه.
  {
    say('\n[6] ما سُلّم في v8.31 وv8.31.1 وv8.31.2: هل هو منشور؟');
    const mark = v => (v === true ? '✓' : v === false ? '✗' : '·');
    const line = (v, m, pend) => say(`  ${mark(v)} ${m}${v === undefined ? pend || ' (لم يُفحص هنا)' : ''}`);
    const all = (...v) => (v.some(x => x === false) ? false : v.every(x => x === true) ? true : undefined);
    const bool = v => (v === undefined ? undefined : !!v);
    const Q = KB ? JSON.parse(read('dist/app/questions.json')).questions : [];
    const single = Q.filter(q => Array.isArray(q.correct) && q.correct.length === 1), pos = [0, 0, 0, 0];
    for (const q of single) pos[q.correct[0]]++;
    const pct = pos.map(n => Math.round(100 * n / (single.length || 1))), oN = Q.filter(q => q.o).length;
    const libJ = f => (exists('dist/site/lib/' + f) ? JSON.parse(read('dist/site/lib/' + f)) : null);
    const a505 = ((libJ('doc.json') || {}).items || []).map(x => (Array.isArray(x) ? { n: x[0], text: x[3] } : x)).find(x => String(x.n) === '505');
    const gl = ((libJ('gloss.json') || {}).terms || []).length;
    const dlf = exists('dist/site/lib') ? fs.readdirSync(path.join(ROOT, 'dist', 'site', 'lib')).filter(f => /^dl-.+\.json$/.test(f)) : [];
    const dlN = dlf.reduce((a, f) => a + ((libJ(f) || {}).items || []).length, 0);
    const app = exists('dist/site/index.html') ? read('dist/site/index.html') : '', priv = exists('dist/site/privacy.html') ? read('dist/site/privacy.html') : '';
    const site = CK.site;
    say('  v8.31:');
    line(all(CK.kb === undefined ? undefined : CK.kb === Q.length, site), `البنك ${Q.length} بنداً على الخادم وفي الموقع، ومنها أسئلة المواد التي ثبت نفاذها`);
    line(all(CK.doc505, a505 && a505.text.includes('كان للبائع أن يحبسها') ? site : false), 'الفصل 505 من ق.ل.ع: «كان للبائع أن يحبسها» على الخادم وفي مكتبة التطبيق');
    line(all(pct[0] < 40 && oN > 0, CK.o === undefined ? undefined : CK.o === oN),
         `موضع الجواب الصحيح (البنود ذات الجواب الواحد): أ ${pct[0]}% ب ${pct[1]}% ج ${pct[2]}% د ${pct[3]}%؛ والخادم يحفظ الترتيب القديم لـ ${oN} بنداً لمن لم يحدّث التطبيق`);
    line(all(bool(CK.syn), CK.hunt ? CK.hunt.every(g => g.hit >= 0) : undefined),
         `TAHIRO AI يجد الموضوع دون رقم المادة: معجم مرادفات${CK.syn ? ` (${CK.syn} صورة)` : ''}، وجسر البنك، وأسئلة بالدارجة والفرنسية تجد موادها`);
    line(all(['مادة اليوم', 'مدرّب الآجال', 'المصطلحات القانونية', 'الأكثر وروداً'].every(k => app.includes(k)) && gl > 0 && dlf.length > 0, site),
         `«مادة اليوم»، و«مدرّب الآجال» (${dlN} أجلاً من ${dlf.length} قانوناً)، و«المصطلحات القانونية» (${gl})، و«الأكثر وروداً»: في التطبيق المنشور`);
    line(all(app.includes('function openBranch') && app.includes('PK_MIN'), site), 'اختيار القانون في الفروع ذات القوانين المتعددة، و«مختلط»: في التطبيق المنشور');
    line(all(['آخر قانون اخترته في كل فرع', 'the last law you picked in each branch', 'la dernière loi choisie dans chaque branche', 'la última ley que elegiste en cada rama'].every(k => priv.includes(k)), site),
         'صفحة الخصوصية باللغات الأربع: آخر قانون اخترته، ونتائج «مدرّب الآجال»، و«مادة اليوم»');
    say('  v8.31.1 وv8.31.2:');
    line(all(CK.pack, CK.devPack), `«الدليل العملي لقانون المسطرة المدنية 58.25» في المكتبة الخاصة${CK.packN ? `: ${CK.packN} مقطعاً${CK.packDocs ? ` من ${CK.packDocs} أجزاء` : ''}` : ''} بنصه الجديد، ولا بقايا من نصه القديم (يقرؤه TAHIRO AI ولا يُعرض)`);
    line(CK.gh, 'GitHub على آخر حزمة (والحارس يمنع من الآن نشر حزمة أقدم فوق أحدث)');
    const b = k => (BUILDS[k] === undefined ? undefined : BUILDS[k] === 'running' ? undefined : BUILDS[k] === 'success');
    const pend = k => (BUILDS[k] === 'running' ? ' ⏳ (لم ينتهِ بعد)' : undefined);
    line(b('Bank and cloud tests'), 'الاختبارات على GitHub (البنك والحرّاس، ودوال الخادم على Postgres حقيقي)', pend('Bank and cloud tests'));
    line(b('Android'), 'بناء تطبيق أندرويد؛ وتصل واجهته الجديدة مستخدميه حين ترفع ملف ‎.aab (Actions ← Android ← Artifacts ← gms-google-play-aab) إلى Google Play', pend('Android'));
    line(b('iOS'), 'بناء تطبيق iPhone' + (BUILDS.iOS && !['success', 'running'].includes(BUILDS.iOS) ? ' — سبب فشله في [5] أعلاه' : ''), pend('iOS'));
  }

  say('\n' + (bad ? `✗ ${cnt(bad, 'مشكلة واحدة', 'مشكلتان', 'مشكلات', 'مشكلة')}: السطور التي تبدأ بـ ✗ أعلاه، وفي كل منها سببها وعلاجها.`
                  : `✓ كل شيء منشور ومطابق للإصدار ${VER} الذي على هذا الجهاز${warn ? ` (مع ${cnt(warn, 'ملاحظة واحدة', 'ملاحظتين', 'ملاحظات', 'ملاحظة')} ⚠)` : ''}.`));
  if (RL) RL.close();
  process.exit(bad ? 1 : 0);
})();
