#!/usr/bin/env node
// =========================================================================
// قانون تاهيرو — يجهّز www/ لتطبيقي أندرويد وiPhone (Capacitor) من البناء المقسوم dist/app:
//   • ينسخ dist/app كما هو (القشرة + البنك + النصوص القانونية lib/ + الأيقونات)
//   • يضع capacitor.js (الحزمة الجاهزة من @capacitor/core) وnative.js (الجسر من native/bridge.js)
//   • وضع الإعلانات من QT_ADS: live للنسخة الموقَّعة، وغيره إعلانات تجريبية
//   • النكهة من QT_STORE (v8.7): gms (الافتراضية، Google Play: AdMob ووساطته) أو huawei (AppGallery: Unity Ads مباشرة،
//     ويُلحَق native/unity-ads.js بالجسر؛ ولا يدخل نكهة gms)
//   • يحقنهما في <head> قبل شيفرة التطبيق، فيجد التطبيق window.QT_CAP عند إقلاعه
//   • يرفض المتابعة إن وجد في www/ أي سر خادم (الفحص نفسه الذي يجريه build.py على الموقع)
// يُشغَّل بعد python3 build.py وnpm install، وقبل npx cap add/sync android (أو ios):
//   node tools/cap-web.mjs                 ← نكهة gms لـ Google Play (وiPhone)
//   QT_STORE=huawei node tools/cap-web.mjs ← نكهة huawei لـ AppGallery
// وQT_WWW يغيّر مجلد الإخراج (لاختبارات المتصفح وحدها؛ Capacitor يقرأ www/ دائماً).
// =========================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'dist', 'app');
const WWW = process.env.QT_WWW ? path.resolve(process.env.QT_WWW) : path.join(ROOT, 'www');
const CORE = path.join(ROOT, 'node_modules', '@capacitor', 'core', 'dist', 'capacitor.js');
const BRIDGE = path.join(ROOT, 'native', 'bridge.js');
const UNITY = path.join(ROOT, 'native', 'unity-ads.js');
// مطابقة لـ SECRET_MARKERS في build.py
const SECRET_MARKERS = [/sb_secret_/, /service_role/, /bjCE2A\.7YUitA/, /-----BEGIN [A-Z ]*PRIVATE KEY/,
  /"type"\s*:\s*"service_account"/, /\bsbp_[0-9a-f]{20,}/, /\bAQ\.[A-Za-z0-9_-]{30,}/, /\btvly-[A-Za-z0-9_-]{20,}/,
  /\bgsk_[A-Za-z0-9]{20,}/, /\bsk-or-v1-[0-9a-f]{20,}/];

const die = m => { console.error('✗ ' + m); process.exit(1); };
if (!fs.existsSync(path.join(SRC, 'index.html')) || !fs.existsSync(path.join(SRC, 'questions.json')))
  die('dist/app غير موجود: شغّل python3 build.py أولاً');
if (!fs.existsSync(CORE)) die('@capacitor/core غير مثبت: شغّل npm install أولاً');
// وضع الإعلانات: 'live' للنسخ الموقَّعة وحدها، وغير ذلك إعلانات تجريبية (حماية لحسابي AdMob وUnity)
const ADS = process.env.QT_ADS === 'live' ? 'live' : 'test';
// النكهة: لا يُقبل غير gms وhuawei (خطأ إملائي في متغير البيئة لا يُنتج نكهة gms وهو يظنها لـ AppGallery)
const STORE = (process.env.QT_STORE || 'gms').trim().toLowerCase();
if (!['gms', 'huawei'].includes(STORE)) die(`QT_STORE غير معروف: ${process.env.QT_STORE} (gms أو huawei)`);

fs.rmSync(WWW, { recursive: true, force: true });
fs.cpSync(SRC, WWW, { recursive: true });
fs.copyFileSync(CORE, path.join(WWW, 'capacitor.js'));
fs.writeFileSync(path.join(WWW, 'native.js'), `window.QT_ADS_MODE=${JSON.stringify(ADS)};\nwindow.QT_STORE=${JSON.stringify(STORE)};\n`
  + (STORE === 'huawei' ? fs.readFileSync(UNITY, 'utf8') + '\n' : '') + fs.readFileSync(BRIDGE, 'utf8'));

const idx = path.join(WWW, 'index.html');
let html = fs.readFileSync(idx, 'utf8');
if (html.split('</head>').length !== 2) die('index.html: يُنتظر وسم </head> واحد بالضبط');
if (/\/\*__CLOUD__\*\/null/.test(html)) die('index.html بلا إعداد السحابة: config/cloud.json لم يُحقن');
html = html.replace('</head>', '<script src="capacitor.js"></script>\n<script src="native.js"></script>\n</head>');
fs.writeFileSync(idx, html);

const leaks = [];
for (const f of fs.readdirSync(WWW)) {
  if (!/\.(html|js|json|webmanifest|txt|xml)$/.test(f)) continue;
  const t = fs.readFileSync(path.join(WWW, f), 'utf8');
  for (const m of SECRET_MARKERS) if (m.test(t)) leaks.push(`${f} (${m.source})`);
}
if (leaks.length) die('سر خادم في ملفات التطبيق: ' + leaks.join('، '));

const kb = f => Math.round(fs.statSync(path.join(WWW, f)).size / 1024);
const where = path.relative(ROOT, WWW);
console.log(`✓ ${where.startsWith('..') ? WWW : where}/ جاهز لتطبيق الهاتف: index.html ${kb('index.html')} ك.ب، questions.json ${kb('questions.json')} ك.ب، capacitor.js ${kb('capacitor.js')} ك.ب، native.js — `
  + `النكهة: ${STORE === 'huawei' ? 'huawei — AppGallery (Unity Ads مباشرة)' : 'gms — Google Play (AdMob ووساطته)'} — الإعلانات: ${ADS === 'live' ? 'حقيقية' : 'تجريبية'}`);
