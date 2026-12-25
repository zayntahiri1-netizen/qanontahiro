// v8.25 — الصورة الشخصية المرفوعة (kind: 'photo')، بشيفرة الدالة نفسها في Node وبدلاء المزوّدين وحاوية Storage:
//   • لحساب Google وحده؛ والمدخل صورة حقيقية (WEBP أو JPEG أو PNG) لا تتجاوز 200 KB، وإلا «input»
//   • الفحص الآلي قبل الحفظ: Cloudflare (llama-4-scout) ثم Gemini آخراً، ولا OpenRouter ولا OCR؛ والمرفوضة «unsafe» بسببها ولا يُحفظ منها شيء
//   • المقبولة: رقم محجوز، ثم الرفع إلى الحاوية العامة qt-avatars (تُنشأ إن لم تكن)، ثم صارت بذرته في اسمه وملفه، والسابقة تُحذف من الحاوية
//   • صورة حساب Google: من خوادم googleusercontent.com وحدها بمقاس 256
//   • الحدود: ست في اليوم، وثلاث في الدقيقة؛ وتعذّر الرفع «store» دون أثر؛ وتعذّر الفحص «busy»؛ و«sweep» يحذف ما أُزيل
import { sql, sqlRaw, USERS, RPC, STORE, BUCKETS, STORAGE } from './mock-sb-ai.mjs';
const fails = []; const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails.push(m); };
// مفاتيح تجريبية قصيرة لا تطابق علامات الأسرار في أدوات البناء
const KEYS = { GROQ_API_KEY: 'gsk_test_groq', MISTRAL_API_KEY: 'mistral-test-key', OPENROUTER_API_KEY: 'sk-or-v1-test', CLOUDFLARE_AI_TOKEN: 'cf-test-token',
               CLOUDFLARE_ACCOUNT_ID: 'acct123', GEMINI_API_KEY: 'AQ.test-key-0123456789abcdef' };
const ENV = { ...KEYS, SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'svc', QT_AI_PER_MIN: '1000', QT_AI_PER_HOUR: '5000',
              QT_AI_TTS_PER_MIN: '1000', QT_ADMIN_SECRET: 'adm-test-secret-0123456789abcd', QT_AI_TIER: 'free', QT_AI_WEB_FREE: 'off', QT_TOK: 'off' };
let handler; globalThis.Deno = { env: { get: k => ENV[k] }, serve: h => { handler = h; } };

// ---------- بدلاء المزوّدين ----------
const CALLS = [], OTHER = [];
const GIMG = { mode: 'ok', calls: [] }; let FAILALL = false;
// صور تجريبية: رؤوسها الحقيقية وبعدها حشو (الفحص الآلي بديل مبرمج)
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x40, 0x06, 0, 0]), Buffer.from('WEBPVP8 '), Buffer.alloc(1600, 7)]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2400, 5)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(1800, 3)]);
const Q = { groq: [], mistral: [], openrouter: [], cloudflare: [], gemini: [], tavily: [] };    // ردود مبرمجة (تُستهلك بالترتيب)، وإلا ردّ سليم
const provOf = url => /api\.tavily\.com/.test(url) ? 'tavily' : /api\.groq\.com/.test(url) ? 'groq' : /api\.mistral\.ai/.test(url) ? 'mistral' : /openrouter\.ai/.test(url) ? 'openrouter'
  : /api\.cloudflare\.com/.test(url) ? 'cloudflare' : /generativelanguage\.googleapis\.com/.test(url) ? 'gemini' : '';
function gen(sc, path = '') {
  if (!sc || typeof sc !== 'object') return 'نص';
  if (Array.isArray(sc.enum)) return sc.enum[0];
  if (sc.type === 'object') return Object.fromEntries(Object.entries(sc.properties || {}).map(([k, v]) => [k, gen(v, k)]));
  if (sc.type === 'array') return Array.from({ length: sc.minItems ?? 4 }, (_, i) => gen(sc.items, path + (i + 1)));   // مخطط OpenAI دون minItems: أربعة
  if (sc.type === 'integer' || sc.type === 'number') return 1;
  if (sc.type === 'boolean') return true;
  return `نص ${path}`;
}
const TVR = [{ title: 'الجريدة الرسمية: مرسوم تطبيقي لمدونة الشغل', url: 'https://www.sgg.gov.ma/BO/2026/7480.pdf', content: 'نُشر مرسوم تطبيقي.', published_date: '2026-10-20' },
             { title: 'Code du travail : ce qui change', url: 'https://www.leseco.ma/code-travail', content: 'Les nouveautés.', published_date: '2026-10-22' }];
const SECTIONS = '[[LIB]]\nفَتْرَةُ الِاخْتِبَارِ مُحَدَّدَةٌ فِي النَّصِّ.\n[[AI]]\nشرح موجز.\n[[NEXT]]\nما أجل الإخطار؟\nمتى ينتهي الاختبار؟';
const WAVB = (() => { const n = 3200, b = Buffer.alloc(44 + n); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(24000, 24); b.writeUInt32LE(48000, 28); b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n, 40); for (let i = 0; i < n / 2; i++) b.writeInt16LE(i % 200, 44 + i * 2); return b; })();
const MP3B = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(600, 9)]);
const json = (o, status = 200, headers = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', ...headers } });
const oaiErrBody = (p, msg, code) => p === 'cloudflare' ? { success: false, errors: [{ code: code || 4000, message: msg }] } : p === 'mistral' ? { message: msg, type: 'invalid_request_error' }
  : { error: { message: msg, type: 'invalid_request_error', code: code || null } };
globalThis.fetch = async (url0, o = {}) => {
  const url = String(url0), p = provOf(url);
  const isForm = typeof FormData !== 'undefined' && o.body instanceof FormData;
  const body = isForm ? Object.fromEntries([...o.body.entries()].map(([k, v]) => [k, typeof v === 'string' ? v : { blob: true, type: v.type, size: v.size, name: v.name }]))
    : o.body ? JSON.parse(o.body) : {};
  const c = { p, url, body, headers: o.headers || {} }; CALLS.push(c);
  if (/(^|\.)googleusercontent\.com$/.test(new URL(url).hostname)) {
    GIMG.calls.push(url);
    if (GIMG.mode === 'html') return new Response('<html>no</html>', { status: 200, headers: { 'content-type': 'text/html' } });
    if (GIMG.mode === '404') return new Response('no', { status: 404 });
    return new Response(JPG, { status: 200, headers: { 'content-type': 'image/jpeg' } });
  }
  if (!p) { OTHER.push(url); return new Response('not found', { status: 404 }); }
  if (FAILALL) return json(oaiErrBody(p, 'overloaded'), 503);
  const x = Q[p].length ? Q[p].shift() : null;
  if (x && x.$status) return json(p === 'tavily' ? { detail: { error: x.$msg || 'err' } } : oaiErrBody(p, x.$msg || 'err', x.$code), x.$status, x.$headers || {});
  if (p === 'tavily') return json({ query: body.query, results: x && x.results ? x.results : TVR, response_time: 0.3 });
  if (p === 'gemini' && (body.tools || []).some(t => t.google_search)) {
    const text = x && x.$text ? x.$text : '- 2026-10-20: مرسوم تطبيقي منشور في الجريدة الرسمية (نافذ) — الأمانة العامة للحكومة.';
    return json({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP', groundingMetadata: { webSearchQueries: ['مدونة الشغل المغرب'],
      groundingChunks: [{ web: { uri: 'https://www.hespress.com/droit/123', title: 'hespress.com' } }, { web: { uri: 'https://www.sgg.gov.ma/BO/2026/7480.pdf', title: 'sgg.gov.ma' } }] } }],
      usageMetadata: { promptTokenCount: 400, candidatesTokenCount: 120 } });
  }
  if (p === 'gemini') {
    if (url.endsWith('/interactions')) {
      if (body.response_format && body.response_format.type === 'audio') return json({ id: 'ix', status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'audio', mime_type: 'audio/wav', data: WAVB.toString('base64') }] }], usage: { total_input_tokens: 20, total_output_tokens: 400 } });
      return json({ id: 'ix', status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: x && x.$text ? x.$text : SECTIONS }] }], usage: { total_input_tokens: 2000, total_output_tokens: 300 } });
    }
    const sc = body.generationConfig?.responseFormat?.text?.schema ?? body.generationConfig?.responseJsonSchema;
    const text = x && x.$text ? x.$text : sc ? JSON.stringify(x && x.$obj ? x.$obj : gen(sc)) : SECTIONS;
    return json({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 300 } });
  }
  if (/\/audio\/transcriptions$/.test(url)) return json({ text: x && x.$text !== undefined ? x.$text : 'ما مدة فترة الاختبار؟', language: 'arabic', duration: 3.2 });
  if (/\/audio\/speech$/.test(url) && p === 'mistral') return json({ audio_data: MP3B.toString('base64') });
  if (/\/audio\/speech$/.test(url)) return new Response(WAVB, { status: 200, headers: { 'content-type': 'audio/wav' } });
  if (/\/ai\/run\/@cf\/deepgram\/aura/.test(url)) return new Response(MP3B, { status: 200, headers: { 'content-type': 'audio/mpeg' } });
  if (/\/ai\/run\/@cf\/openai\/whisper/.test(url)) return json({ success: true, result: { text: x && x.$text !== undefined ? x.$text : 'نص من Cloudflare', transcription_info: { language: 'ar', duration: 2 } } });
  if (/\/ocr$/.test(url)) return json({ pages: [{ index: 0, markdown: x && x.$text ? x.$text : '# سؤال\nما مدة فترة الاختبار للأطر؟\n- أ) ثلاثة أشهر\n- ب) سنة' }], model: body.model });
  // المحادثات بصيغة OpenAI
  const sc = body.response_format?.json_schema?.schema;
  const content = x && x.$text !== undefined ? x.$text : sc ? JSON.stringify(x && x.$obj ? x.$obj : gen(sc)) : x && x.$obj ? JSON.stringify(x.$obj) : SECTIONS;
  return json({ id: 'chatcmpl-1', object: 'chat.completion', model: body.model, choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: x && x.$finish ? x.$finish : 'stop' }],
                usage: { prompt_tokens: 1200, completion_tokens: 200, total_tokens: 1400 } });
};
await import('./fn-ai.mts');

// ---------- الجلسات ----------
const PB = 1099511627776;
const newUser = (anon) => sqlRaw(`insert into auth.users(id, is_anonymous) values (gen_random_uuid(), ${anon}) returning id`).split('\n').pop();
const gid = (pic) => [{ provider: 'google', identity_data: pic === undefined ? {} : { avatar_url: pic, full_name: 'Test' } }];
const A = 't-a825', G = 't-g825', G2 = 't-g2825', G3 = 't-g3825', G4 = 't-g4825', G5 = 't-g5825';
const ida = newUser(true), idg = newUser(false), idg2 = newUser(false), idg3 = newUser(false), idg4 = newUser(false), idg5 = newUser(false);
USERS.set(A, { id: ida, is_anonymous: true });
USERS.set(G, { id: idg, is_anonymous: false, identities: gid('https://lh3.googleusercontent.com/a/ACg8ocTest=s96-c') });
USERS.set(G2, { id: idg2, is_anonymous: false, identities: gid('https://lh3.googleusercontent.com/a/ACg8ocTwo') });
USERS.set(G3, { id: idg3, is_anonymous: false, identities: gid('https://evil.example.com/me.jpg') });
USERS.set(G4, { id: idg4, is_anonymous: false, identities: gid(undefined) });
USERS.set(G5, { id: idg5, is_anonymous: false, identities: gid('https://lh3.googleusercontent.com/a/x=s96-c') });
sqlRaw(`insert into qt_profiles (alias, owner, seed, secret_hash) values ('g825', '${idg}', 3, 'x'), ('g825b', '${idg}', 4, 'x'), ('g2825', '${idg2}', 2, 'x');
        insert into qt_cm_users (uid, name, name_norm, seed) values ('${idg}', 'g825', 'g825', 3)`);
const ADM = ENV.QT_ADMIN_SECRET;
const raw = (tok, body, adm) => handler(new Request('https://x/functions/v1/qt-ai', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok, ...(adm ? { 'x-qt-admin': adm } : {}) }, body: JSON.stringify(body) }));
const call = async (tok, body, adm) => { const r = await raw(tok, body, adm); return { s: r.status, b: await r.json() }; };
const reset = () => raw(G, { kind: 'quota', reset: true }, ADM);
const since = n => CALLS.slice(n).filter(c => c.p);
const one = q => sqlRaw(q).split('\n').pop();
const up = (buf, extra = {}) => ({ kind: 'photo', src: 'upload', img: buf.toString('base64'), alias: 'g825', ...extra });
const path = pid => 'qt-avatars/p/' + pid.toString(36);
const fs = await import('node:fs');
const SRC = fs.readFileSync(process.env.QT_REPO + '/supabase/functions/qt-ai/index.ts', 'utf8');
let r, n0, rp;

// ---------- 1) لحساب Google وحده، والمدخل صورة ----------
n0 = CALLS.length;
r = await call(A, up(WEBP), ADM);
ok(r.s === 200 && r.b.ok === false && r.b.error === 'google' && since(n0).length === 0, 'الاسم المستعار (حساب مجهول): «google» دون فحص');
r = await call(G, up(Buffer.from('ليست صورة '.repeat(120))), ADM);
const r2 = await call(G, { kind: 'photo', src: 'upload', img: 'abc' }, ADM);
const r3 = await call(G, up(Buffer.concat([JPG, Buffer.alloc(205000, 1)])), ADM);
const r4 = await call(G, { kind: 'photo', src: 'upload', img: 'data:image/webp;base64,' + '!'.repeat(1200) }, ADM);
ok([r, r2, r3, r4].every(x => x.b.ok === false && x.b.error === 'input') && since(n0).length === 0 && STORE.size === 0,
   'ليست صورة، أو قصيرة، أو أكبر من 200 KB، أو ليست base64: «input» دون فحص ولا حفظ');

// ---------- 2) صورة مقبولة: الفحص ثم الحفظ ----------
n0 = CALLS.length; rp = RPC.length;
r = await call(G, up(WEBP, { img: 'data:image/webp;base64,' + WEBP.toString('base64') }), ADM);
const c1 = since(n0);
const pid1 = Number(r.b.pid);
ok(r.s === 200 && r.b.ok === true && r.b.kind === 'photo' && r.b.seed === PB + pid1 && r.b.path === 'p/' + pid1.toString(36) && r.b.src === 'upload',
   `مقبولة: البذرة 2^40 + رقمها، ومسارها p/<رقمها بأساس 36> (${r.b.path})`);
const cf = c1[0] || { body: {} }, cnt = ((cf.body.messages || [])[1] || {}).content || [];
ok(c1.length === 1 && cf.p === 'cloudflare' && /llama-4-scout/.test(cf.url + JSON.stringify(cf.body.model || ''))
   && Array.isArray(cnt) && cnt.some(x => x.type === 'image_url' && x.image_url.url === 'data:image/webp;base64,' + WEBP.toString('base64'))
   && /profile pictures/.test(cf.body.messages[0].content) && cf.body.response_format?.json_schema,
   'فحصها Cloudflare (llama-4-scout) أولاً: الصورة نفسها، وتعليمات صور الحساب، وجواب بمخطط JSON');
ok(BUCKETS.has('qt-avatars') && STORAGE.made.length === 1 && STORAGE.made[0].public === true && STORAGE.made[0].fileSizeLimit === 262144
   && (STORAGE.made[0].allowedMimeTypes || []).join() === 'image/webp,image/jpeg,image/png', 'الحاوية qt-avatars أُنشئت عامة بحدها وأنواعها (لم تكن)');
const f1 = STORE.get(path(pid1));
ok(f1 && f1.type === 'image/webp' && f1.cache === '31536000' && Buffer.compare(f1.bytes, WEBP) === 0, 'الملف في الحاوية كما هو، بنوعه، ومخزَّن سنة');
ok(one(`select status || '|' || src || '|' || mime || '|' || bytes || '|' || coalesce(model, '') from qt_photos where pid = ${pid1}`)
     === `live|upload|image/webp|${WEBP.length}|cloudflare:@cf/meta/llama-4-scout-17b-16e-instruct`, 'وصفّها في الجدول: حية، ومصدرها، ونوعها، وحجمها، ونموذج فحصها');
ok(one(`select seed from qt_profiles where alias = 'g825'`) === String(PB + pid1) && one(`select seed from qt_profiles where alias = 'g825b'`) === '4'
   && one(`select seed from qt_cm_users where uid = '${idg}'`) === String(PB + pid1), 'صارت بذرة اسمه المستعار وملفه في المجتمع (واسمه الآخر كما هو)');
ok(one(`select kind || '|' || lane || '|' || ok || '|' || coalesce(err, '-') from qt_ai_log order by id desc limit 1`) === 'photo|photo|true|-',
   'وسجل الطلب: النوع والمسار');
ok(!RPC.slice(rp).some(x => /^qt_tok_/.test(x)) && RPC.slice(rp).join() === 'qt_photo_quota,qt_ai_gate,qt_photo_new,qt_photo_set,qt_photo_due',
   `مجانية بلا محفظة (${RPC.slice(rp).join()})`);

// ---------- 3) صورة ثانية: السابقة تُحذف من الحاوية ----------
n0 = CALLS.length;
r = await call(G, up(JPG), ADM);
const pid2 = Number(r.b.pid);
ok(r.b.ok === true && STORE.has(path(pid2)) && STORE.get(path(pid2)).type === 'image/jpeg' && !STORE.has(path(pid1))
   && one(`select status || '|' || (swept_at is not null) from qt_photos where pid = ${pid1}`) === 'gone|true'
   && one(`select seed from qt_profiles where alias = 'g825'`) === String(PB + pid2), 'صورة ثانية (JPEG): حلّت محل الأولى، وحُذفت الأولى من الحاوية');

// ---------- 4) المرفوضة ----------
const size0 = STORE.size, rows0 = one(`select count(*) from qt_photos`);
Q.cloudflare.push({ $obj: { ok: false, why: 'sexual' } });
r = await call(G, up(PNG), ADM);
ok(r.b.ok === false && r.b.error === 'unsafe' && r.b.why === 'sexual' && STORE.size === size0 && one(`select count(*) from qt_photos`) === rows0
   && one(`select seed from qt_profiles where alias = 'g825'`) === String(PB + pid2), 'المرفوضة: «unsafe» وسببها، ولا حفظ ولا رقم، وتبقى صورته');
ok(one(`select coalesce(err, '-') from qt_ai_log order by id desc limit 1`) === 'unsafe:sexual', 'وفي السجل سببها');
Q.cloudflare.push({ $obj: { ok: false, why: 'none' } });
r = await call(G, up(PNG), ADM);
ok(r.b.error === 'unsafe' && r.b.why === 'other', 'مرفوضة دون سبب: «other»');
Q.cloudflare.push({ $text: 'لا أعرف' });
n0 = CALLS.length;
r = await call(G, up(PNG), ADM);
ok(r.b.ok === true && Number(r.b.pid) > 0 && since(n0).map(c => c.p).join() === 'cloudflare,gemini'
   && one(`select model from qt_photos where pid = ${Number(r.b.pid)}`) === since(n0)[1].url.match(/models\/([^:]+):/)?.[1],
   'جواب Cloudflare ليس JSON: تنتقل إلى Gemini فتُقبل (ونموذجها في الجدول)');

// ---------- 5) تعذّر Cloudflare: Gemini آخراً؛ وتعذّر الكل: «busy» ----------
await reset();
Q.cloudflare.push({ $status: 503, $msg: 'overloaded' });
n0 = CALLS.length;
r = await call(G, up(WEBP), ADM);
let c5 = since(n0);
const gm = c5.find(c => c.p === 'gemini');
ok(r.b.ok === true && c5.map(c => c.p).join() === 'cloudflare,gemini' && gm && JSON.stringify(gm.body.contents || []).includes('"mimeType":"image/webp"')
   && /profile pictures/.test(JSON.stringify(gm.body.systemInstruction || gm.body.system_instruction || {})), 'Cloudflare مزدحم: Gemini يفحص الصورة نفسها، فتُقبل');
await reset();
FAILALL = true; n0 = CALLS.length;
const size5 = STORE.size;
r = await call(G, up(WEBP), ADM);
FAILALL = false;
c5 = since(n0);
ok(r.b.ok === false && r.b.error === 'busy' && STORE.size === size5 && c5.length >= 2 && c5.every(c => c.p === 'cloudflare' || c.p === 'gemini'),
   `تعذّر الفحص كله: «busy» دون حفظ (${c5.map(c => c.p).join()})`);
ok(!CALLS.some(c => c.p === 'openrouter' || c.p === 'mistral' || c.p === 'groq'), 'لا OpenRouter (الخصوصية) ولا OCR ولا Groq في فحص الصور');
await reset();

// ---------- 6) صورة حساب Google ----------
n0 = CALLS.length; GIMG.calls.length = 0;
r = await call(G, { kind: 'photo', src: 'google', alias: 'g825' }, ADM);
const pidg = Number(r.b.pid);
ok(r.b.ok === true && r.b.src === 'google' && GIMG.calls.join() === 'https://lh3.googleusercontent.com/a/ACg8ocTest=s256-c'
   && STORE.get(path(pidg))?.type === 'image/jpeg' && one(`select src from qt_photos where pid = ${pidg}`) === 'google',
   'صورة حسابه في Google: من googleusercontent.com بمقاس 256 (=s256-c)، بعد فحصها');
GIMG.calls.length = 0;
r = await call(G2, { kind: 'photo', src: 'google', alias: 'g2825' }, ADM);
ok(r.b.ok === true && GIMG.calls.join() === 'https://lh3.googleusercontent.com/a/ACg8ocTwo=s256-c', 'ورابط دون مقاس: يُضاف =s256-c');
OTHER.length = 0; n0 = CALLS.length;
const rg3 = await call(G3, { kind: 'photo', src: 'google' }, ADM), rg4 = await call(G4, { kind: 'photo', src: 'google' }, ADM);
GIMG.mode = 'html';
const rg5 = await call(G5, { kind: 'photo', src: 'google' }, ADM);
GIMG.mode = '404';
const rg6 = await call(G5, { kind: 'photo', src: 'google' }, ADM);
GIMG.mode = 'ok';
ok([rg3, rg4, rg5, rg6].every(x => x.b.ok === false && x.b.error === 'nogoogle') && OTHER.length === 0 && since(n0).length === 0,
   'رابط من غير Google لا يُطلب، ولا صورة، أو ما يعود ليس صورة: «nogoogle» دون فحص');

// ---------- 7) تعذّر الرفع: «store» دون أثر ----------
const seedNow = one(`select seed from qt_profiles where alias = 'g825'`), live0 = one(`select count(*) from qt_photos where status = 'live'`);
STORAGE.fail = 'upload';
r = await call(G, up(WEBP), ADM);
STORAGE.fail = '';
ok(r.b.ok === false && r.b.error === 'store' && one(`select seed from qt_profiles where alias = 'g825'`) === seedNow
   && one(`select count(*) from qt_photos where status = 'live'`) === live0
   && one(`select status from qt_photos where uid = '${idg}' order by created_at desc, pid desc limit 1`) === 'gone', 'تعذّر الرفع: «store»، ورقمه المحجوز للحذف، وتبقى صورته');

// ---------- 8) الحدود ----------
n0 = CALLS.length;
r = await call(G, up(WEBP), ADM);
ok(r.b.ok === false && r.b.error === 'limit' && since(n0).length === 0, `ست صور في اليوم (مع المرفوعة والمتعذرة): «limit» قبل الفحص`);
sqlRaw(`delete from qt_ai_rate`);
const rr = [];
for (let i = 0; i < 4; i++) rr.push((await call(G2, up(WEBP, { alias: 'g2825' }))).b);
ok(rr.slice(0, 3).every(x => x.ok === true) && rr[3].ok === false && rr[3].error === 'rate', `وثلاث محاولات في الدقيقة لكل حساب (${rr.map(x => x.ok ? 'ok' : x.error).join()})`);

// ---------- 9) الحذف من الحاوية: «sweep» ----------
const pidx = 999001;
sqlRaw(`insert into qt_photos (pid, uid, status, src, mime, bytes, gone_at) values (${pidx}, '${idg}', 'gone', 'upload', 'image/webp', 100, now())`);
STORE.set(path(pidx), { bytes: Buffer.from('x'), type: 'image/webp' });
r = await call(G, { kind: 'photo', act: 'sweep' });
ok(r.b.ok === true && r.b.swept >= 1 && !STORE.has(path(pidx)) && one(`select (swept_at is not null)::text from qt_photos where pid = ${pidx}`) === 'true',
   '«sweep»: ما أُزيل يُحذف من الحاوية ويُعلَّم في الجدول');
r = await call(A, { kind: 'photo', act: 'sweep' });
ok(r.b.ok === true && r.b.swept === 0, 'ولا يعيده مرة ثانية');
ok(STORAGE.removed.every(x => /^qt-avatars\/p\/[0-9a-z]+$/.test(x)), 'وما يُحذف من الحاوية مسارات الصور وحدها');

// ---------- 10) في الشيفرة ----------
ok(/provOfSlot\(x\) !== "openrouter"/.test(SRC) && /!\/ocr\/i\.test\(modelOfSlot\(x\)\)/.test(SRC), 'الشيفرة: فحص الصور دون OpenRouter ودون OCR');
ok(/googleusercontent\\\.com\$/.test(SRC) && /u\.protocol !== "https:"/.test(SRC), 'الشيفرة: صورة Google من نطاقها وحده، وبـ HTTPS');

console.log(fails.length ? `✗ ${fails.length} فشل` : '✓ TAHIRO AI v8.25 (الصورة الشخصية: الفحص الآلي والحفظ والحذف والحدود): كل الفحوص نجحت');
process.exit(fails.length ? 1 : 0);
