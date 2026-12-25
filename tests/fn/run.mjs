// دالة النبض (Deno) تُشغَّل بشيفرتها نفسها في Node: Deno و fetch و supabase-js بدائل، والقاعدة Postgres حقيقي بدور service_role
import { sql, REMOVED } from './mock-sb.mjs';
const fails = []; const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails.push(m); };
const ENV = { ABLY_ROOT_KEY: 'appX.root01:SeCrEt', QT_ADMIN_SECRET: 'adm-123', SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'svc-legacy' };
let handler; globalThis.Deno = { env: { get: k => ENV[k] }, serve: h => { handler = h; } };
const pubs = []; globalThis.fetch = async (url, o) => { pubs.push({ url, auth: o.headers.Authorization, cid: o.headers['X-Ably-ClientId'], body: JSON.parse(o.body) }); return new Response('{}', { status: 201 }); };
await import('./fn.mts');
const call = (method, body, headers = {}) => handler(new Request('https://x.supabase.co/functions/v1/qt-pulse', { method, headers: { 'content-type': 'application/json', ...headers }, body }));
const j = async r => ({ s: r.status, b: await r.json().catch(() => null), h: r.headers });
ok(globalThis.__sbKey === 'svc-legacy', 'مفتاح الخادم من SUPABASE_SERVICE_ROLE_KEY');
let r = await handler(new Request('https://x/f', { method: 'OPTIONS', headers: { 'access-control-request-headers': 'authorization, x-supabase-api-version' } }));
ok(r.status === 200 && r.headers.get('access-control-allow-headers') === 'authorization, x-supabase-api-version', 'الفحص المسبق يقبل ترويسات العميل كما طلبها');
ok((await call('GET')).status === 405, 'GET مرفوض');
ok((await call('POST', '{bad')).status === 400, 'JSON فاسد مرفوض');
const day = new Date().toISOString().slice(0, 10);
r = await j(await call('POST', JSON.stringify({ type: 'daily', day })));
ok(r.s === 200 && r.b.ok === true && r.b.stats && r.b.stats.day === day, 'daily يعيد الإحصاء دون أن يطمس ok');
const p = pubs.at(-1);
ok(p && p.url === 'https://rest.ably.io/channels/qt%3Apulse/messages' && p.body.name === 'daily', 'البث إلى قناة qt:pulse عبر REST');
ok(p && p.auth === 'Basic ' + btoa('appX.root01:SeCrEt'), 'البث بمفتاح الجذر من أسرار الخادم (Basic)');
ok(p && p.cid === btoa('qt-server') && p.body.clientId === 'qt-server', 'البث بعميل معرَّف (ترويسة X-Ably-ClientId بـ base64 ومعرّف الرسالة نفسه): لا خطأ 40161 إن اشترطت القناة ذلك');
r = await j(await call('POST', JSON.stringify({ type: 'daily', day })));
ok(r.b.throttled === true && pubs.length === 1, 'تكرار daily خلال 8 ثوانٍ لا يبث مرة ثانية');
ok((await call('POST', JSON.stringify({ type: 'announce', ar: 'x' }))).status === 403, 'الإعلان دون سر المؤلف مرفوض');
ok((await call('POST', JSON.stringify({ type: 'announce', ar: 'x' }), { 'x-qt-admin': 'adm-12' })).status === 403, 'سر خاطئ مرفوض');
ok((await call('POST', JSON.stringify({ type: 'announce' }), { 'x-qt-admin': 'adm-123' })).status === 400, 'إعلان بلا نص عربي مرفوض');
r = await j(await call('POST', JSON.stringify({ type: 'announce', ar: 'صدر القانون '.repeat(60), url: 'javascript:alert(1)' }), { 'x-qt-admin': 'adm-123' }));
ok(r.s === 200 && r.b.id > 0, 'الإعلان يُحفظ ويُبث');
const row = JSON.parse(sql(`select to_jsonb(a) from qt_announcements a order by id desc limit 1`));
ok(row.ar.length <= 400 && row.url === '', 'النص يُقص إلى 400 حرف والرابط غير https يُحذف');
ok(pubs.at(-1).body.name === 'announce' && pubs.at(-1).body.data.id === r.b.id, 'بث الإعلان بمعرّفه');
sql(`insert into qt_reports(qid, why, note) values ('OBL-001','x','y')`);
r = await j(await call('POST', JSON.stringify({ type: 'reports' }), { 'x-qt-admin': 'adm-123' }));
ok(r.s === 200 && r.b.reports.length >= 1 && r.b.reports[0].qid === 'OBL-001', 'البلاغات للمؤلف فقط');
ok((await call('POST', JSON.stringify({ type: 'reports' }))).status === 403, 'البلاغات دون سر مرفوضة');
r = await j(await call('POST', JSON.stringify({ type: 'stats' }), { 'x-qt-admin': 'adm-123' }));
ok(r.s === 200 && typeof r.b.profiles === 'number' && r.b.ably === true, 'الأرقام العامة');
ok(r.b.ai && typeof r.b.ai.calls === 'number' && typeof r.b.ai.articles === 'number', 'أرقام المساعد وحجم مكتبة القوانين في الأرقام العامة');
sql(`reset role; insert into auth.users(id) values ('00000000-0000-0000-0000-0000000000aa') on conflict do nothing; insert into qt_profiles(alias, owner, secret_hash) values ('مخالف', '00000000-0000-0000-0000-0000000000aa', 'x') on conflict do nothing`);
ok((await call('POST', JSON.stringify({ type: 'hide', alias: 'مخالف' }))).status === 403, 'الإخفاء دون سر المؤلف مرفوض');
r = await j(await call('POST', JSON.stringify({ type: 'hide', alias: 'مخالف' }), { 'x-qt-admin': 'adm-123' }));
ok(r.s === 200 && sql(`select hidden from qt_profiles where alias = 'مخالف'`) === 't', 'إخفاء اسم مخالف من اللوحات');
r = await j(await call('POST', JSON.stringify({ type: 'hide', alias: 'مخالف', hidden: false }), { 'x-qt-admin': 'adm-123' }));
ok(sql(`select hidden from qt_profiles where alias = 'مخالف'`) === 'f', 'إعادة إظهاره');
// v8.19: رسائل «اتصل بنا» للمؤلف وحده، وحالتها وحذفها
sql(`delete from qt_contact; insert into qt_contact(name, email, topic, body, lang) values ('سلمى', 'salma@example.ma', 'app', 'لم يظهر لي سؤال اليوم', 'ar'), (null, 'b@b.ma', 'suggest', 'اقتراح وضع ليلي', 'fr')`);
ok((await call('POST', JSON.stringify({ type: 'contact' }))).status === 403, 'رسائل «اتصل بنا» دون سر المؤلف مرفوضة');
r = await j(await call('POST', JSON.stringify({ type: 'contact' }), { 'x-qt-admin': 'adm-123' }));
ok(r.s === 200 && r.b.messages.length === 2 && r.b.messages[0].email === 'b@b.ma' && r.b.messages[1].name === 'سلمى' && r.b.messages[1].status === 'new'
   && !('ip_hash' in r.b.messages[0]), 'رسائل «اتصل بنا» للمؤلف: الأحدث أولاً، بلا بصمة العنوان');
const mid = r.b.messages[1].id;
r = await j(await call('POST', JSON.stringify({ type: 'contact_set', id: mid, status: 'done' }), { 'x-qt-admin': 'adm-123' }));
ok(r.s === 200 && sql(`select status from qt_contact where id = ${mid}`) === 'done', 'تغيير حالة رسالة (تمت)');
ok((await call('POST', JSON.stringify({ type: 'contact_set', id: mid, status: 'bogus' }), { 'x-qt-admin': 'adm-123' })).status === 400
   && (await call('POST', JSON.stringify({ type: 'contact_set', id: 'x', status: 'read' }), { 'x-qt-admin': 'adm-123' })).status === 400, 'حالة أو معرّف غير صالح مرفوض');
ok((await call('POST', JSON.stringify({ type: 'contact_set', id: mid, status: 'delete' }))).status === 403, 'الحذف دون سر مرفوض');
r = await j(await call('POST', JSON.stringify({ type: 'contact_set', id: mid, status: 'delete' }), { 'x-qt-admin': 'adm-123' }));
ok(r.s === 200 && r.b.deleted === true && sql(`select count(*) from qt_contact`) === '1', 'حذف رسالة');
r = await j(await call('POST', JSON.stringify({ type: 'stats' }), { 'x-qt-admin': 'adm-123' }));
ok(r.b.contact === 1, 'عدد رسائل «اتصل بنا» في الأرقام العامة');
sql(`delete from qt_contact`);
// v8.21: «مجتمع القانونيين» — لوحة الإشراف للمؤلف وحده
const U1 = '00000000-0000-0000-0000-000000821f01', U2 = '00000000-0000-0000-0000-000000821f02', ADMH = { 'x-qt-admin': 'adm-123' };
sql(`reset role; insert into auth.users(id, is_anonymous) values ('${U1}', false), ('${U2}', false) on conflict do nothing;
     insert into qt_cm_users(uid, name, name_norm) values ('${U1}', 'سلمى ب', 'سلمى ب'), ('${U2}', 'ياسين', 'ياسين') on conflict do nothing;
     insert into qt_cm_posts(uid, category, body, status, mod_reason, mod_by) values ('${U1}', 'discussion', 'نص محجوز للمراجعة', 'pending_review', 'AI:INSULT', 'ai');
     update qt_cm_users set strikes_count = 1 where uid = '${U1}'`);
const pid = +sql(`select max(id) from qt_cm_posts`);
ok((await call('POST', JSON.stringify({ type: 'cm_queue' }))).status === 403 && (await call('POST', JSON.stringify({ type: 'cm_act', act: 'ban', uid: U2 }))).status === 403,
   'لوحة المجتمع وأفعالها دون سر المؤلف مرفوضة');
r = await j(await call('POST', JSON.stringify({ type: 'cm_queue' }), ADMH));
ok(r.s === 200 && r.b.items.some(i => i.k === 'post' && i.id === pid && i.reason === 'AI:INSULT' && i.name === 'سلمى ب' && i.strikes === 1)
   && r.b.stats && r.b.stats.users >= 2 && Array.isArray(r.b.banned) && Array.isArray(r.b.reported), 'المجتمع للمؤلف: ما ينتظر المراجعة بسببه وصاحبه ومخالفاته، والموقوفون، والأرقام');
r = await j(await call('POST', JSON.stringify({ type: 'cm_act', act: 'approve', kind: 'post', id: pid }), ADMH));
ok(r.s === 200 && r.b.ok === true && sql(`select status from qt_cm_posts where id = ${pid}`) === 'published'
   && sql(`select strikes_count from qt_cm_users where uid = '${U1}'`) === '0', 'اعتماد منشور ونشره، ورد مخالفة الذكاء الاصطناعي');
r = await j(await call('POST', JSON.stringify({ type: 'cm_act', act: 'ban', uid: U2, note: 'إعلانات متكررة' }), ADMH));
ok(r.b.ok === true && sql(`select is_banned from qt_cm_users where uid = '${U2}'`) === 't', 'إيقاف مستخدم في المجتمع');
r = await j(await call('POST', JSON.stringify({ type: 'cm_queue' }), ADMH));
ok(r.b.banned.some(x => x.uid === U2 && x.by === 'admin'), 'الموقوفون في اللوحة');
r = await j(await call('POST', JSON.stringify({ type: 'cm_act', act: 'unban', uid: U2 }), ADMH));
ok(r.b.ok === true && sql(`select is_banned from qt_cm_users where uid = '${U2}'`) === 'f', 'ورفع الإيقاف');
r = await j(await call('POST', JSON.stringify({ type: 'cm_act', act: 'word_add', kind: 'insult', note: 'كلمةتجريبية' }), ADMH));
ok(r.b.ok === true && r.b.word === 'كلمهتجريبيه', 'إضافة لفظ إلى القائمة');
r = await j(await call('POST', JSON.stringify({ type: 'cm_words' }), ADMH));
ok(r.s === 200 && r.b.items.some(w => w.word === 'كلمهتجريبيه' && w.cls === 'insult') && r.b.items.length > 100, 'قائمة الألفاظ');
r = await j(await call('POST', JSON.stringify({ type: 'cm_act', act: 'word_del', note: 'كلمةتجريبية' }), ADMH));
ok(r.b.ok === true && r.b.deleted === true, 'وحذفه');
r = await j(await call('POST', JSON.stringify({ type: 'cm_act', act: 'delete', kind: 'post', id: pid }), ADMH));
ok(r.b.ok === true && sql(`select count(*) from qt_cm_posts where id = ${pid}`) === '0', 'حذف منشور نهائياً');
ok((await call('POST', JSON.stringify({ type: 'cm_act', act: 'nuke' }), ADMH)).status === 400
   && (await call('POST', JSON.stringify({ type: 'cm_act', act: 'ban', uid: 'x; drop table' }), ADMH)).status === 400
   && (await call('POST', JSON.stringify({ type: 'cm_act', act: 'delete', kind: 'post', id: -1 }), ADMH)).status === 400
   && (await call('POST', JSON.stringify({ type: 'cm_act', act: 'delete', kind: 'table', id: 1 }), ADMH)).status === 400, 'فعل أو معرّف أو نوع غير صالح مرفوض');
// v8.25: إزالة صورة شخصية مرفوعة من لوحة المؤلف، وحذفها من الحاوية
const PB = 1099511627776, PID = 777001;
sql(`reset role; insert into qt_photos (pid, uid, status, src, mime, bytes) values (${PID}, '${U1}', 'live', 'upload', 'image/webp', 5000);
     update qt_cm_users set seed = ${PB + PID} where uid = '${U1}'`);
ok(sql(`select seed from qt_cm_users where uid = '${U1}'`) === String(PB + PID), 'صورته المرفوعة بذرةً في ملفه');
ok((await call('POST', JSON.stringify({ type: 'cm_act', act: 'photo', uid: U1 }))).status === 403
   && (await call('POST', JSON.stringify({ type: 'cm_act', act: 'photo' }), ADMH)).status === 400
   && (await call('POST', JSON.stringify({ type: 'cm_act', act: 'photo', uid: 'x; drop' }), ADMH)).status === 400, 'إزالة الصورة: دون سر المؤلف أو دون uid صالح مرفوضة');
r = await j(await call('POST', JSON.stringify({ type: 'cm_act', act: 'photo', uid: U1 }), ADMH));
ok(r.s === 200 && r.b.ok === true && r.b.dropped === 1 && r.b.swept === 1 && REMOVED.includes('qt-avatars/p/' + PID.toString(36))
   && sql(`select seed from qt_cm_users where uid = '${U1}'`) === String(1 + PID % 5)
   && sql(`select status || '|' || (swept_at is not null) from qt_photos where pid = ${PID}`) === 'gone|true', 'وبها تعود صورته أيقونة، ويُحذف الملف من الحاوية');
r = await j(await call('POST', JSON.stringify({ type: 'cm_act', act: 'photo', uid: U1 }), ADMH));
ok(r.b.ok === true && r.b.dropped === 0 && r.b.swept === 0, 'ومن لا صورة له: لا شيء');
r = await j(await call('POST', JSON.stringify({ type: 'stats' }), ADMH));
ok(r.b.cm && typeof r.b.cm.users === 'number' && typeof r.b.cm.posts === 'number', 'أرقام المجتمع في الأرقام العامة');
sql(`reset role; delete from auth.users where id in ('${U1}', '${U2}'); delete from qt_cm_moderation_logs`);
ok((await call('POST', JSON.stringify({ type: 'nope' }), { 'x-qt-admin': 'adm-123' })).status === 400, 'نوع مجهول مرفوض');
console.log(fails.length ? `✗ ${fails.length} فشل` : '✓ دالة النبض: كل الفحوص نجحت');
process.exit(fails.length ? 1 : 0);
