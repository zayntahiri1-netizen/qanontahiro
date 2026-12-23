\set ON_ERROR_STOP 1
-- v8.19: نموذج «اتصل بنا» — الإرسال بالمفتاح العام (anon)، والتحقق من الحقول، وفخ الروبوتات، وحدود الإغراق (العنوان والبريد
-- وكل الرسائل)، والنص المكرر، وبصمة العنوان دون العنوان، والحذف بعد سنة، والجدول مغلق أمام العميل
create or replace function public.t_ok(c boolean, m text) returns void language plpgsql as $$
begin if c is not true then raise exception 'FAIL: %', m; end if; end $$;
grant execute on function public.t_ok(boolean,text) to anon, authenticated, service_role;
create or replace function public.t_hdr(p_ip text) returns void language plpgsql as $$
begin perform set_config('request.headers', case when p_ip is null then '' else json_build_object('x-forwarded-for', p_ip || ', 10.0.0.1')::text end, false); end $$;
grant execute on function public.t_hdr(text) to anon, authenticated, service_role;
delete from qt_contact;

set role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', false);
select t_hdr('203.0.113.7');
-- 1) رسالة صحيحة تُحفظ ببريد بحروف صغيرة، وبصمة العنوان لا العنوان
select t_ok(qt_contact_send(' سلمى ', ' Salma@Example.MA ', 'app', 'السلام عليكم، لم يظهر لي سؤال اليوم.', 'ar', '', 5000)->>'ok' = 'true', 'a valid message is accepted');
do $$ begin perform 1 from qt_contact limit 1; raise exception 'FAIL: anon reads the contact table'; exception when insufficient_privilege then null; end $$;
do $$ begin insert into qt_contact(email, topic, body) values ('x@y.ma', 'app', 'direct insert'); raise exception 'FAIL: anon writes the contact table'; exception when insufficient_privilege then null; end $$;
reset role;
select t_ok((select count(*) from qt_contact) = 1, 'one message stored');
select t_ok((select name = 'سلمى' and email = 'salma@example.ma' and topic = 'app' and lang = 'ar' and status = 'new' from qt_contact),
            'name trimmed, email lower-cased, topic and language kept, status new');
select t_ok((select ip_hash = encode(extensions.digest('qt-contact|203.0.113.7', 'sha256'), 'hex') and ip_hash !~ '203\.0' from qt_contact),
            'only a hash of the first forwarded address is stored, never the address');

set role anon;
-- 2) التحقق من الحقول
select t_ok(qt_contact_send('', 'a@b.ma', 'app', 'قصير', 'ar', '', 5000)->>'why' = 'body', 'a body under 10 characters is refused');
select t_ok(qt_contact_send('', 'a@b.ma', 'app', repeat('م', 4001), 'ar', '', 5000)->>'why' = 'body', 'a body over 4000 characters is refused');
select t_ok(qt_contact_send('', 'not-an-email', 'app', 'رسالة طويلة بما يكفي للاختبار', 'ar', '', 5000)->>'why' = 'email', 'a malformed email is refused');
select t_ok(qt_contact_send('', '', 'app', 'رسالة طويلة بما يكفي للاختبار', 'ar', '', 5000)->>'why' = 'email', 'an empty email is refused');
select t_ok(qt_contact_send('', 'a@b.ma', 'hack', 'رسالة طويلة بما يكفي للاختبار', 'ar', '', 5000)->>'why' = 'topic', 'an unknown topic is refused');
select t_ok(qt_contact_send(repeat('س', 81), 'a@b.ma', 'app', 'رسالة طويلة بما يكفي للاختبار', 'ar', '', 5000)->>'why' = 'name', 'a name over 80 characters is refused');
-- 3) فخ الروبوتات: يبدو ناجحاً ولا يُحفظ
select t_ok(qt_contact_send('bot', 'bot@spam.io', 'other', 'buy cheap things now please', 'en', 'http://spam', 5000)->>'ok' = 'true', 'honeypot filled: looks accepted');
select t_ok(qt_contact_send('bot', 'bot2@spam.io', 'other', 'buy cheap things fast please', 'en', '', 800)->>'ok' = 'true', 'sent within 3 seconds: looks accepted');
reset role;
select t_ok((select count(*) from qt_contact) = 1 and not exists (select 1 from qt_contact where email like 'bot%'), 'nothing from the bot traps is stored');

set role anon;
-- 4) حدود الإغراق: ثلاث في الساعة من العنوان نفسه (ولو اختلف البريد)، ومن البريد نفسه (ولو اختلف العنوان)
select t_ok(qt_contact_send('', 'b@b.ma', 'suggest', 'اقتراح أول: وضع ليلي أوضح', 'ar', '', 4000)->>'ok' = 'true', 'second message from the same address');
select t_ok(qt_contact_send('', 'c@b.ma', 'suggest', 'اقتراح ثان: خط أكبر للمواد', 'ar', '', 4000)->>'ok' = 'true', 'third message from the same address');
select t_ok(qt_contact_send('', 'd@b.ma', 'suggest', 'اقتراح ثالث: تصدير الملاحظات', 'ar', '', 4000)->>'why' = 'rate', 'a fourth message within the hour from the same address is refused');
select t_hdr('198.51.100.9');
select t_ok(qt_contact_send('', 'salma@example.ma', 'app', 'رسالة ثانية من البريد نفسه', 'ar', '', 4000)->>'ok' = 'true', 'another address, the same email: still within its limit');
select t_ok(qt_contact_send('', 'SALMA@example.ma', 'app', 'رسالة ثالثة من البريد نفسه', 'ar', '', 4000)->>'ok' = 'true', 'the same email (any case): third in the hour');
select t_ok(qt_contact_send('', 'salma@example.ma', 'app', 'رسالة رابعة من البريد نفسه', 'ar', '', 4000)->>'why' = 'rate', 'the same email: a fourth within the hour is refused');
-- 5) النص نفسه مرة واحدة في اليوم (يبدو ناجحاً ولا يتكرر)
select t_hdr('192.0.2.44');
select t_ok(qt_contact_send('', 'e@b.ma', 'question', 'السلام عليكم، لم يظهر لي سؤال اليوم.', 'ar', '', 4000)->>'dup' = 'true', 'the same text again within a day is not stored twice');
-- 6) دون ترويسات (لا عنوان): يُحفظ بلا بصمة، والبريد وحده يحده
select t_hdr(null);
select t_ok(qt_contact_send('', 'f@b.ma', 'data', 'أريد حذف بياناتي من فضلكم', 'fr', '', 4000)->>'ok' = 'true', 'no forwarded address: accepted');
reset role;
select t_ok((select ip_hash is null and lang = 'fr' and topic = 'data' from qt_contact where email = 'f@b.ma'), 'stored without an address hash');
select t_ok((select count(*) from qt_contact) = 6, 'six messages stored in all');
-- 7) اليوم: ثماني من العنوان نفسه أو البريد نفسه، و300 كلها
update qt_contact set created_at = now() - interval '2 hours';
set role anon;
select t_hdr('203.0.113.7');
select t_ok(qt_contact_send('', 'g@b.ma', 'other', 'رسالة رابعة اليوم من العنوان الأول', 'ar', '', 4000)->>'ok' = 'true', 'an hour later: the address may send again');
select t_ok(qt_contact_send('', 'h@b.ma', 'other', 'رسالة خامسة اليوم من العنوان الأول', 'ar', '', 4000)->>'ok' = 'true', 'fifth from the address today');
reset role;
update qt_contact set created_at = now() - interval '3 hours' where email in ('g@b.ma', 'h@b.ma');
insert into qt_contact(email, topic, body, ip_hash, created_at)
select 'x' || g || '@b.ma', 'other', 'filler ' || g, encode(extensions.digest('qt-contact|203.0.113.7', 'sha256'), 'hex'), now() - interval '5 hours'
  from generate_series(1, 3) g;
set role anon;
select t_ok(qt_contact_send('', 'i@b.ma', 'other', 'رسالة تاسعة اليوم من العنوان الأول', 'ar', '', 4000)->>'why' = 'rate', 'a ninth message in a day from the same address is refused');
reset role;
insert into qt_contact(email, topic, body, created_at)
select 'z' || g || '@b.ma', 'other', 'busy ' || g, now() - interval '6 hours' from generate_series(1, 300) g;
set role anon;
select t_hdr('192.0.2.99');
select t_ok(qt_contact_send('', 'j@b.ma', 'other', 'رسالة بعد امتلاء اليوم', 'ar', '', 4000)->>'why' = 'busy', 'over 300 messages in a day: the form pauses');
reset role;
-- 8) الحفظ سنة: الأقدم يُحذف عند الإرسال التالي
delete from qt_contact where body like 'busy %';
insert into qt_contact(email, topic, body, created_at) values ('old@b.ma', 'other', 'رسالة قديمة جداً', now() - interval '400 days');
set role anon;
select t_hdr('192.0.2.100');
select t_ok(qt_contact_send('', 'k@b.ma', 'ads', 'سؤال عن الإعلانات في الموقع', 'en', '', 4000)->>'ok' = 'true', 'a later message');
reset role;
select t_ok(not exists (select 1 from qt_contact where email = 'old@b.ma'), 'messages older than a year are deleted');
-- 9) العميل المسجل كذلك يرسل، ولا يقرأ
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000819a01","role":"authenticated"}', false);
select t_hdr('192.0.2.101');
select t_ok(qt_contact_send('', 'l@b.ma', 'app', 'رسالة من مستخدم مسجل', 'ar', '', 4000)->>'ok' = 'true', 'a signed-in client may send');
do $$ begin perform 1 from qt_contact limit 1; raise exception 'FAIL: authenticated reads the contact table'; exception when insufficient_privilege then null; end $$;
reset role;
select set_config('request.headers', '', false);
delete from qt_contact;
drop function public.t_hdr(text);
select 'ALL V8.19 CHECKS PASSED' as result;
