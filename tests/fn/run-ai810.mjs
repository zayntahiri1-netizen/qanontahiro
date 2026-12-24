// v8.10 — «TAHIRO AI» كما طلبه المؤلف، بشيفرة الدالة نفسها في Node وبدلاء المزوّدين كما في run-ai89.mjs:
//   • ترتيب المصادر: نصوص التطبيق ومكتبته أولاً، ثم معرفة TAHIRO AI نفسه، ثم المصادر الرسمية خارج التطبيق، ثم الإنترنت
//   • يتجاوب ويفهم: أسلوب تعليمي كمن يشرح لطالب، ولا يصف نفسه بأستاذ (التعليمات، وشبكة أمان تحذف العبارة)
//   • لا جواب من الخيال: كل رقم مادة أو قانون في قسمي المكتبة والشرح يُتحقق منه، وإلا يُعاد الجواب مرة دونه، ثم يُعلَّم القسم
import { sql, sqlRaw, USERS } from './mock-sb-ai.mjs';
const fails = []; const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails.push(m); };
// مفاتيح تجريبية قصيرة لا تطابق علامات الأسرار في أدوات البناء
const KEYS = { GROQ_API_KEY: 'gsk_test_groq', MISTRAL_API_KEY: 'mistral-test-key', OPENROUTER_API_KEY: 'sk-or-v1-test', CLOUDFLARE_AI_TOKEN: 'cf-test-token',
               CLOUDFLARE_ACCOUNT_ID: 'acct123', GEMINI_API_KEY: 'AQ.test-key-0123456789abcdef' };
const ENV = { ...KEYS, SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'svc', QT_AI_PER_MIN: '1000', QT_AI_PER_HOUR: '5000',
              QT_AI_TTS_PER_MIN: '1000', QT_ADMIN_SECRET: 'adm-test-secret-0123456789abcd', QT_AI_TIER: 'free', QT_AI_WEB_FREE: 'off', QT_TOK: 'off' };
let handler; globalThis.Deno = { env: { get: k => ENV[k] }, serve: h => { handler = h; } };

// ---------- بدلاء المزوّدين ----------
const CALLS = [];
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
  if (!p) return new Response('not found', { status: 404 });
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
const newUser = () => sqlRaw(`insert into auth.users(id) values (gen_random_uuid()) returning id`).split('\n').pop();
const A = 't-a810', B = 't-b810', C = 't-c810';
const ida = newUser(), idb = newUser(), idc = newUser();
USERS.set(A, { id: ida, is_anonymous: true }); USERS.set(B, { id: idb, is_anonymous: false }); USERS.set(C, { id: idc, is_anonymous: true });
const ADM = ENV.QT_ADMIN_SECRET;
const raw = (tok, body, adm) => handler(new Request('https://x/functions/v1/qt-ai', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok, ...(adm ? { 'x-qt-admin': adm } : {}) }, body: JSON.stringify(body) }));
const call = async (tok, body, adm) => { const r = await raw(tok, body, adm); return { s: r.status, b: await r.json() }; };
const reset = () => raw(B, { kind: 'quota', reset: true }, ADM);
const since = n => CALLS.slice(n).filter(c => c.p);
const lab = JSON.parse(sql(`select to_jsonb(k) from qt_kb k where id like 'LAB-%' and conf is distinct from 'r' order by id limit 1`).split('\n').pop());
const labs = JSON.parse(sql(`select coalesce(jsonb_agg(id), '[]') from (select id from qt_kb where id like 'LAB-%' and conf is distinct from 'r' order by id limit 40 offset 1) x`).split('\n').pop());
const logModel = () => sql(`select coalesce(model, '') from qt_ai_log order by id desc limit 1`).split('\n').pop();
const cfg = async () => (await call(B, { kind: 'quota' }, ADM)).b.cfg;
let n0, r, tr, q = 0;
const nextLab = () => labs[q++ % labs.length];
const dbgOf = t => JSON.parse(t.headers.get('x-qt-debug') || '{}');

const PREP = (refs = [{ slug: 'labour', n: '14' }]) => ({ $obj: { laws: ['labour'], terms: ['فترة الاختبار', 'الأطر وأشباههم'], refs } });
const sysOf = c => (c.body.messages || []).find(m => m.role === 'system')?.content || '';
const userOf = c => (c.body.messages || []).filter(m => m.role === 'user').map(m => m.content).join('\n');
const chats = n => since(n).filter(c => c.p !== 'tavily' && /\[\[LIB\]\]/.test(userOf(c)));
const kinds = d => d.blocks.map(x => x.k + (x.tier ? ':' + x.tier : '')).join();
const fs = await import('node:fs');
const SRC = fs.readFileSync(process.env.QT_REPO + '/supabase/functions/qt-ai/index.ts', 'utf8');

// ---------- 1) ترتيب المصادر والأسلوب في التعليمات، ولا «أستاذ» ----------
await reset();
const QL = 'ما هي فترة الاختبار بالنسبة للأطر في مدونة الشغل؟';
Q.groq.push(PREP(), { $text: '[[LIB]]\nتحدد المادة 14 فترة الاختبار في ثلاثة أشهر للأطر [labour:14].\n[[AI]]\nببساطة: يجرّب كل طرف الآخر قبل أن يستقر العقد.\nسؤال للتحقق: كم مدتها للعمال؟\n[[NEXT]]\nهل تجدد؟\nما أثر إنهائها؟' });
n0 = CALLS.length; r = await call(A, { kind: 'chat', q: QL, web: false });
let ch = chats(n0)[0];
const S0 = sysOf(ch), U0 = userOf(ch);
// v8.23: المصادر سبعة بترتيب المؤلف الجديد (النصوص، فالبنك، فالقرارات، فالمكتبة الخاصة، فالمجتمع، فمعرفة TAHIRO AI، فالإنترنت)،
// والرسمي في الإنترنت قبل بقيته كما كان؛ وتفاصيل السبعة في run-ai823.mjs
ok(r.b.ok && ch && /1\) النصوص القانونية في مكتبة التطبيق أولاً/.test(S0) && /6\) ثم معرفتك أنت بالقانون المغربي/.test(S0) && /7\) ثم الإنترنت آخراً/.test(S0)
   && S0.indexOf('النصوص القانونية في مكتبة التطبيق أولاً') < S0.indexOf('معرفتك أنت') && S0.indexOf('معرفتك أنت') < S0.indexOf('الإنترنت آخراً')
   && S0.indexOf('المصادر الرسمية أولاً') < S0.indexOf('ثم بقية المواقع'),
   'ترتيب المصادر في التعليمات كما طلبه المؤلف: نصوص التطبيق أولاً، ثم معرفة TAHIRO AI، ثم الإنترنت آخراً والمصادر الرسمية فيه أولاً');
ok(/لا أعرف هذا يقيناً/.test(S0) && /لا تخترع نصاً ولا قاعدة/.test(S0) && /ولا أجلاً ولا مبلغاً، إلا إن ورد في النصوص أو النتائج المرفقة أو في كلام المستخدم/.test(S0),
   'لا جواب من الخيال: لا رقم ولا تاريخ ولا أجل إلا من المرفق أو كلام المستخدم، وما لا يُعرف يقيناً يقال فيه ذلك');
ok(/افهم مراده قبل أن تجيب، ولو كتب بالدارجة/.test(S0) && /أسلوبك تعليمي كمن يشرح لطالب/.test(S0) && /فأعد الشرح بطريقة أبسط/.test(S0)
   && /لا تصف نفسك بأستاذ ولا معلّم/.test(S0) && !/كأستاذ/.test(S0) && /سؤال قصير يتحقق به الطالب من فهمه/.test(U0) && /\[\[AI\]\] شرح TAHIRO AI/.test(U0),
   'يتجاوب ويفهم: يفهم الدارجة والاختصار، ويشرح كمن يشرح لطالب ويختم بسؤال يتحقق به من الفهم، دون أن يصف نفسه بأستاذ');
ok(!/كأستاذ|تحليل أستاذ|like a law professor/.test(SRC) && /9\) أسلوبك تعليمي واضح كمن يشرح لطالب، لكنك لا تصف نفسك بأستاذ/.test(SRC),
   'ولا «كأستاذ» في أي تعليمات أخرى (النوازل والتصحيح والتشخيص والصوت)، والقاعدة نفسها في التعليمات المشتركة');
ok(r.b.data.guard === true && r.b.data.aiGuard === true && kinds(r.b.data) === 'lib,ai' && r.b.data.articles[0].key === 'labour:14' && chats(n0).length === 1,
   'جواب سليم: المكتبة ثم الشرح، والقسمان متحقَّق منهما، دون إعادة');

// ---------- 2) لا يصف نفسه بأستاذ: شبكة الأمان ----------
Q.groq.push(PREP(), { $text: '[[LIB]]\nالمدة ثلاثة أشهر للأطر [labour:14].\n[[AI]]\nبصفتي أستاذاً للقانون الاجتماعي، أشرح لك: الأجير يكون تحت الاختبار مدة محددة.\nأنا أستاذك في هذه المادة وسأتابع معك.\nسؤال للتحقق: متى تنتهي؟\n[[NEXT]]\nسؤال؟\nسؤال آخر؟' });
r = await call(A, { kind: 'chat', q: 'اشرح لي فترة الاختبار للأطر في مدونة الشغل بالتفصيل', web: false });
const aiT = (r.b.data.blocks.find(x => x.k === 'ai') || {}).t || '';
ok(r.b.ok && !/أستاذ/.test(JSON.stringify(r.b.data.blocks)) && aiT.startsWith('أشرح لك: الأجير يكون تحت الاختبار') && /سؤال للتحقق: متى تنتهي؟/.test(aiT) && !/^\s*$/m.test(aiT.split('\n')[1] || 'x'),
   'عبارة «بصفتي أستاذاً…» و«أنا أستاذك…» تُحذف من الجواب وحدها، ويبقى الشرح وسؤال التحقق');
Q.groq.push(PREP(), { $text: "[[LIB]]\nLa période d'essai est de trois mois pour les cadres [labour:14].\n[[AI]]\nEn tant que votre professeur, je vous explique : chaque partie évalue l'autre.\n[[NEXT]]\nQ1 ?\nQ2 ?" });
r = await call(A, { kind: 'chat', q: "Explique-moi la période d'essai des cadres dans le code du travail", web: false });
ok(r.b.ok && !/professeur/i.test(JSON.stringify(r.b.data.blocks)) && /^Je vous explique : chaque partie évalue/.test(r.b.data.blocks.find(x => x.k === 'ai').t), 'وبالفرنسية: «En tant que votre professeur, …» تُحذف، وتبدأ الجملة بحرف كبير');

// ---------- 3) لا رقم من الخيال في قسم الشرح ----------
const BADAI = { $text: '[[LIB]]\nالمدة ثلاثة أشهر للأطر [labour:14].\n[[AI]]\nوتنص المادة 9999 من مدونة الشغل على تمديدها شهرين.\n[[NEXT]]\nسؤال؟\nسؤال آخر؟' };
Q.groq.push(PREP(), BADAI);
n0 = CALLS.length; r = await call(A, { kind: 'chat', q: 'هل يجوز تمديد فترة الاختبار للأطر في مدونة الشغل؟', web: false });
let cc = chats(n0);
ok(r.b.ok && cc.length === 2 && /«9999»/.test(userOf(cc[1])) && /أعد الجواب كاملاً دونه/.test(userOf(cc[1])) && r.b.data.aiGuard === true && r.b.data.guard === true
   && !/9999/.test(JSON.stringify(r.b.data.blocks)), 'مادة مخترعة في قسم الشرح (9999): يُعاد الجواب مرة بتنبيه يسمّيها، والإعادة السليمة هي الجواب');
Q.groq.push(PREP(), BADAI, BADAI);
n0 = CALLS.length; r = await call(A, { kind: 'chat', q: 'ما مدة تمديد فترة الاختبار للأطر في مدونة الشغل؟', web: false });
ok(r.b.ok && chats(n0).length === 2 && r.b.data.aiGuard === false && r.b.data.guard === true, 'وإن تكرر: يُعلَّم قسم الشرح وحده (aiGuard=false) فيُنبَّه الطالب');
n0 = CALLS.length; r = await call(A, { kind: 'chat', q: 'ما مدة تمديد فترة الاختبار للأطر في مدونة الشغل؟', web: false });
ok(r.b.ok && !r.b.cached && since(n0).length > 0, 'والجواب المعلَّم لا يُحفظ في الذاكرة');
Q.groq.push(PREP(), { $text: '[[LIB]]\nالمدة ثلاثة أشهر للأطر [labour:14].\n[[AI]]\nوالقاعدة العامة في العقود أن العقد شريعة المتعاقدين، كما يقرر الفصل 230 من قانون الالتزامات والعقود.\n[[NEXT]]\nسؤال؟\nسؤال آخر؟' });
n0 = CALLS.length; r = await call(A, { kind: 'chat', q: 'هل يلزم عقد الشغل طرفيه في فترة الاختبار للأطر؟', web: false });
ok(r.b.ok && chats(n0).length === 1 && r.b.data.aiGuard === true && r.b.data.articles.some(a => a.key === 'doc:230' && /تقوم مقام القانون/.test(a.text)),
   'مادة حقيقية يذكرها الشرح برقمها وقانونها (الفصل 230 من ق.ل.ع) يُتحقق منها في المكتبة دون إعادة، وتظهر بنصها تحت الجواب');
Q.groq.push({ $obj: { laws: [], terms: ['الماء'], refs: [] } }, { $text: '[[LIB]]\nلم أجد هذا في نصوص التطبيق.\n[[AI]]\nالمادة 77 من القانون 36.15 تتعلق بالملك العام المائي، ولا أعرف تفاصيلها يقيناً.\n[[NEXT]]\nسؤال؟\nسؤال آخر؟' });
n0 = CALLS.length; r = await call(A, { kind: 'chat', q: 'هل تنطبق المادة 77 من القانون 36.15 المتعلق بالماء على الآبار الخاصة؟', web: false });
ok(r.b.ok && chats(n0).length === 1 && r.b.data.aiGuard === true, 'رقم ورد في سؤال المستخدم نفسه ليس اختراعاً: لا إعادة');

// ---------- 4) المصادر الرسمية خارج التطبيق ثم الإنترنت (Tavily) ----------
delete ENV.QT_AI_WEB_FREE; ENV.TAVILY_API_KEY = 'tvly-dev-810'; await reset();
Q.groq.push(PREP(), { $text: '[[LIB]]\nالمدة ثلاثة أشهر للأطر [labour:14].\n[[WEB]]\n- 2026-10-22: مقال عن المستجدات (leseco.ma).\n[[AI]]\nشرح بسيط.\n[[OFF]]\n- 2026-10-20: مرسوم تطبيقي منشور في الجريدة الرسمية (نافذ) — sgg.gov.ma.\n[[NEXT]]\nسؤال؟\nسؤال آخر؟' });
n0 = CALLS.length; r = await call(A, { kind: 'chat', q: 'ما جديد فترة الاختبار للأطر في مدونة الشغل؟' });
const tv = since(n0).find(c => c.p === 'tavily'), tu = userOf(chats(n0)[0]);
ok(r.b.ok && tv && tv.body.include_domains_mode === 'prefer' && tv.body.include_domains.includes('sgg.gov.ma') && since(n0).filter(c => c.p === 'tavily').length === 1,
   'Tavily: بحث واحد يقدّم المواقع الرسمية المغربية (prefer) دون أن يقصره عليها');
ok(/أ\) من المصادر الرسمية المغربية خارج التطبيق \(لقسم \[\[OFF\]\]\):\n\(1\) الجريدة الرسمية: مرسوم تطبيقي/.test(tu) && /ب\) من مواقع أخرى على الإنترنت[^\n]*:\n\(2\) Code du travail/.test(tu),
   'النتائج إلى النموذج مجموعتين: الرسمية لقسم «المصادر الرسمية خارج التطبيق» ثم بقية الإنترنت');
ok(kinds(r.b.data) === 'lib,ai,web:off,web' && /مرسوم تطبيقي/.test(r.b.data.blocks[2].t) && /leseco/.test(r.b.data.blocks[3].t)
   && r.b.data.sources[0].off === true && r.b.data.sources[0].host === 'sgg.gov.ma' && !r.b.data.sources[1].off,
   'الأقسام بترتيب المصادر ولو كتبها النموذج بغيره: المكتبة، فالشرح، فالرسمي خارج التطبيق، فالإنترنت؛ والمصدر الرسمي أولاً ومعلَّماً');
Q.tavily.push({ $status: 400, $msg: 'Invalid value for include_domains_mode' });
Q.groq.push(PREP());
n0 = CALLS.length; r = await call(A, { kind: 'chat', q: 'ما آخر تعديل لمدونة الشغل في فترة الاختبار؟' });
let tvs = since(n0).filter(c => c.p === 'tavily');
ok(r.b.ok && tvs.length === 2 && tvs[0].body.include_domains_mode === 'prefer' && !('include_domains' in tvs[1].body) && r.b.data.searched === true,
   'Tavily يرفض «prefer» (400): يُعاد البحث نفسه عادياً، ولا يُفقد الجواب');
Q.groq.push(PREP());
n0 = CALLS.length; r = await call(A, { kind: 'chat', q: 'ما الجديد في مدونة الشغل بشأن الأجر؟' });
tvs = since(n0).filter(c => c.p === 'tavily');
ok(r.b.ok && tvs.length === 1 && !('include_domains' in tvs[0].body), 'ولا يُطلب «prefer» بعدها يوماً');
await reset();
// متابعة تطلب إعادة الشرح: لا بحث في الإنترنت لها
Q.groq.push(PREP(), { $text: '[[AI]]\nبعبارة أبسط: فترة الاختبار مهلة يتعرف فيها كل طرف على الآخر.\n[[NEXT]]\nسؤال؟\nسؤال آخر؟' });
n0 = CALLS.length; r = await call(A, { kind: 'chat', q: 'لم أفهم، اشرح ببساطة', hist: [{ r: 'u', t: QL }, { r: 'a', t: 'ثلاثة أشهر للأطر.' }] });
ok(r.b.ok && r.b.data.web === 'off' && !since(n0).some(c => c.p === 'tavily') && kinds(r.b.data) === 'ai' && /بعبارة أبسط/.test(r.b.data.blocks[0].t),
   '«لم أفهم، اشرح ببساطة»: إعادة شرح من المكتبة والمعرفة دون بحث في الإنترنت');

// ---------- 5) الباحث المستقل (بحث Google المجاني): الرسمي ثم الإنترنت، ولا قسم غير مؤسس ----------
delete ENV.TAVILY_API_KEY; await reset();
Q.gemini.push({ $text: '[[OFF]]\n- 2026-10-20: مرسوم تطبيقي في الجريدة الرسمية (نافذ) — الأمانة العامة للحكومة.\n[[WEB]]\n- 2026-10-21: تحليل منشور في موقع إخباري.' });
Q.groq.push(PREP(), { $text: '[[LIB]]\nالمدة ثلاثة أشهر [labour:14].\n[[AI]]\nشرح.\n[[OFF]]\n- مستجد كتبه الجواب دون بحث.\n[[NEXT]]\nسؤال؟\nسؤال آخر؟' });
n0 = CALLS.length; r = await call(A, { kind: 'chat', q: 'ما جديد فترة الاختبار في مدونة الشغل المغربية؟' });
const g25 = since(n0).find(c => c.p === 'gemini' && (c.body.tools || []).some(t => t.google_search));
ok(r.b.ok && g25 && /ابحث أولاً في المصادر الرسمية المغربية/.test(JSON.stringify(g25.body.systemInstruction)) && /\[\[OFF\]\] ما وجدته في المصادر الرسمية المغربية/.test(JSON.stringify(g25.body.contents)),
   'الباحث المستقل يبحث في المصادر الرسمية المغربية أولاً، ويكتب قسمين: الرسمي ثم بقية الإنترنت');
ok(kinds(r.b.data) === 'lib,ai,web:off,web' && /الأمانة العامة للحكومة/.test(r.b.data.blocks[2].t) && !/دون بحث/.test(JSON.stringify(r.b.data.blocks))
   && r.b.data.sources[0].host === 'sgg.gov.ma' && r.b.data.sources[0].off === true,
   'قسما الباحث بترتيبهما، وما كتبه الجواب نفسه في قسم المصادر الرسمية دون بحث يُحذف (لا مستجد غير مؤسس)، والمصدر الرسمي أولاً');
ENV.QT_AI_WEB_FREE = 'off';

console.log(fails.length ? `✗ ${fails.length} فشل` : '✓ TAHIRO AI v8.10 (ترتيب المصادر والصدق والأسلوب): كل الفحوص نجحت');
process.exit(fails.length ? 1 : 0);
