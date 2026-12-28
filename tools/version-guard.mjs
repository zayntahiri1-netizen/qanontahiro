#!/usr/bin/env node
// =========================================================================
// قانون تاهيرو — حارس الإصدار (v8.31.2): لا تُنشر حزمة أقدم فوق أحدث.
//   node tools/version-guard.mjs          (يشغّله tools/deploy-all.sh أولاً، قبل أي رفع)
// الحزم تراكمية، وفكّ حزمة أقدم بعد أحدث يعيد ملفات قديمة: هذا ما وقع في 28 دجنبر 2026 حين أُعيد أمر v8.31 بعد v8.31.1،
// فرجعت سبعة ملفات إلى نسختها القديمة وفشلت فحوص GitHub. فقبل النشر يقرأ الحارس سجل GitHub العام (دون رمز، ودون أن يمس
// مستودع هذا الجهاز): أعلى «قانون تاهيرو vX» دُفع، ويقارنه بإصدار package.json هنا. فإن كان ما هنا أقدم توقف وكتب الأمر الصحيح.
// وإن تعذّر الوصول إلى GitHub لا يمنع شيئاً. ولنشر إصدار أقدم عمداً (نادراً): QT_SKIP=guard bash tools/deploy-all.sh
// للاختبار: GH_URL (مستودع محلي)، وQT_GUARD_RAW (عنوان package.json البديل).
// =========================================================================
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const say = (...a) => console.log(...a);
const vkey = v => String(v || '').replace(/^v/, '').split('.').map(x => parseInt(x, 10) || 0);
const vcmp = (a, b) => { const x = vkey(a), y = vkey(b); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };
const label = v => String(v).replace(/^v/, '').replace(/(\.0)+$/, '');            // 8.31.0 ← 8.31
const git = (args, cwd = ROOT) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, timeout: 90000, maxBuffer: 16 << 20 }).trim();
const tryGit = (args, cwd) => { try { return git(args, cwd); } catch { return null; } };

const VER = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const origin = tryGit(['remote', 'get-url', 'origin']) || '';
const m = origin.match(/github\.com[/:]([^/]+)\/([^/]+?)(?:\.git)?\/?$/);
const owner = process.env.GH_USER || (m ? m[1] : 'zayntahiri1-netizen'), repo = process.env.GH_REPO || (m ? m[2] : 'qanontahiro');
const URL = process.env.GH_URL || `https://github.com/${owner}/${repo}.git`;
const BRANCH = process.env.GH_BRANCH || 'main';

// أعلى إصدار دُفع: من رسائل الالتزامات (كل دفع رسالته «قانون تاهيرو vX: …»)، فلا يخدعه دفعٌ قديم وقع خطأً
function fromHistory() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qt-guard-'));
  try {
    // الالتزامات وحدها (دون الملفات): بضع عشرات من الكيلوبايتات
    git(['clone', '-q', '--bare', '--single-branch', '--branch', BRANCH, '--depth', '200', '--filter=tree:0', URL, tmp], os.tmpdir());
    const subjects = git(['log', '--format=%s', '-n', '200', 'HEAD'], tmp).split('\n');
    const vs = subjects.map(s => (s.match(/^قانون تاهيرو v(\d+(?:\.\d+)*)/) || [])[1]).filter(Boolean);
    return vs.length ? { top: vs.reduce((a, v) => (vcmp(v, a) > 0 ? v : a), vs[0]), last: vs[0], how: 'سجل GitHub' } : null;
  } catch { return null; }
  finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
// بديل إن لم يتيسر git: إصدار package.json على GitHub الآن
async function fromRaw() {
  try {
    const u = process.env.QT_GUARD_RAW || `https://raw.githubusercontent.com/${owner}/${repo}/${BRANCH}/package.json`;
    const r = await fetch(u, { headers: { 'Cache-Control': 'no-cache' }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) return null;
    const v = (await r.json()).version;
    return v ? { top: v, last: v, how: 'package.json على GitHub' } : null;
  } catch { return null; }
}

const got = fromHistory() || await fromRaw();
if (!got) {
  say(`  ⚠ حارس الإصدار: تعذّر الوصول إلى ${owner}/${repo} على GitHub، فلم يُقارَن الإصدار ${label(VER)} بآخر ما نُشر (يستمر النشر)`);
  process.exit(0);
}
if (vcmp(VER, got.top) < 0) {
  const z = `qanoun-tahiro-v${label(got.top)}.zip`;
  say(`✗ أوقفتُ النشر قبل أن يبدأ: الحزمة المفكوكة في هذا المجلد إصدارها ${label(VER)}، وآخر حزمة نُشرت ${label(got.top)} (من ${got.how}).`);
  say('  فكّ حزمة أقدم فوق أحدث يعيد ملفات قديمة، فلم يُرفع شيء: لا الخادم، ولا الموقع، ولا GitHub.');
  say(`  الحل: أعد أمر آخر حزمة (${z}) وحده:`);
  say(`  cd ~/qanoun-tahiro && unzip -o /sdcard/Download/${z} -d . && python3 build.py && bash tools/deploy-all.sh && node tools/verify-deploy.mjs --wait`);
  process.exit(1);
}
say(`  ✓ حارس الإصدار: ${label(VER)} ${vcmp(VER, got.top) === 0 ? 'هو' : 'أحدث من'} آخر ما نُشر (${label(got.top)})`);
