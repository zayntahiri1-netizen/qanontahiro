\set ON_ERROR_STOP 1
-- v8.15: هدية الدخول اليومية (1000 توكن) مشروطة بتسجيل الدخول في يومها، بتوقيت المغرب:
-- تُمنح عند qt_tok_login وحدها، مرة في اليوم؛ ولا تمنحها قراءة المحفظة ولا طلب الذكاء الاصطناعي ولا المكافأة؛
-- واليوم الذي لا يدخل فيه المستخدم لا هدية له، ولا تُعوَّض الأيام الفائتة؛ والحد منتصف الليل لا 24 ساعة؛ والصلاحيات
create or replace function public.t_ok(c boolean, m text) returns void language plpgsql as $$
begin if c is not true then raise exception 'FAIL: %', m; end if; end $$;
grant execute on function public.t_ok(boolean,text) to anon, authenticated, service_role;
create or replace function public.t_as(p_uid text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', '{"sub":"' || p_uid || '","role":"authenticated"}', false); end $$;
grant execute on function public.t_as(text) to anon, authenticated, service_role;
delete from qt_tok_wallet; delete from qt_tok_ledger; delete from qt_tok_path; delete from qt_tok_tx;
insert into auth.users(id, is_anonymous) values
  ('00000000-0000-0000-0000-000000815c01', true), ('00000000-0000-0000-0000-000000815c02', true) on conflict (id) do nothing;

-- 1) أول دخول: هدية الترحيب وحدها في يومها، ودخول ثانٍ في اليوم نفسه لا يزيد شيئاً، وموعد التالية منتصف الليل
set role authenticated;
select t_as('00000000-0000-0000-0000-000000815c01');
select t_ok((qt_tok_login()->>'login')::boolean is false and (qt_tok_me()->>'bal')::int = 1000 and (qt_tok_me()->>'first')::boolean,
            'first login: the welcome gift only');
select t_ok((qt_tok_login()->>'login')::boolean is false and (qt_tok_me()->>'bal')::int = 1000, 'a second login the same day: nothing more');
select t_ok(not (qt_tok_me()->>'login_gift')::boolean, 'today''s gift taken: login_gift is false');
select qt_tok_seen();
reset role;
select t_ok((qt_tok_view('00000000-0000-0000-0000-000000815c01')->>'next_gift')::int
            = ceil(extract(epoch from ((qt_tok_day() + 1)::timestamp at time zone 'Africa/Casablanca' - now())))::int,
            'the next gift at midnight, Morocco time');

-- 2) يوم جديد: قراءة المحفظة وطلب الذكاء الاصطناعي والمكافأة لا تمنح الهدية؛ والدخول يمنحها مرة واحدة بإشعارها
update qt_tok_wallet set gift_at = (qt_tok_day()::timestamp at time zone 'Africa/Casablanca') - interval '1 minute'
 where uid = '00000000-0000-0000-0000-000000815c01';
set role authenticated;
select t_as('00000000-0000-0000-0000-000000815c01');
select t_ok((qt_tok_me()->>'bal')::int = 1000 and (qt_tok_me()->>'login_gift')::boolean and (qt_tok_me()->>'next_gift')::int = 0
            and not (qt_tok_me()->>'gift')::boolean, 'new day, reading the wallet: no gift, it awaits a login');
reset role;
select t_ok((qt_tok_hold('00000000-0000-0000-0000-000000815c01', 10)->>'bal')::int = 990, 'new day, an AI request: no gift');
select t_ok((qt_tok_ssv('00000000-0000-0000-0000-000000815c01', 'path', 1, null, 'v815-p1')->>'got')::int = 100, 'new day, a reward: granted');
select t_ok((select bal from qt_tok_wallet where uid = '00000000-0000-0000-0000-000000815c01') = 1090, 'new day, a reward: no gift with it');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000815c01');
select t_ok((qt_tok_login()->>'login')::boolean and (qt_tok_me()->>'bal')::int = 2090 and (qt_tok_me()->>'gift')::boolean
            and not (qt_tok_me()->>'login_gift')::boolean, 'the login of the new day: +1000 and its popup');
select t_ok((qt_tok_login()->>'login')::boolean is false and (qt_tok_me()->>'bal')::int = 2090, 'a second login that day: nothing');
reset role;
select t_ok((select count(*) from qt_tok_ledger where uid = '00000000-0000-0000-0000-000000815c01' and why = 'gift') = 2,
            'history: the welcome gift and one login gift');

-- 3) لا تعويض عن الأيام التي لا يدخل فيها: غياب أسبوع = هدية واحدة عند العودة
update qt_tok_wallet set gift_at = now() - interval '7 days' where uid = '00000000-0000-0000-0000-000000815c01';
set role authenticated;
select t_as('00000000-0000-0000-0000-000000815c01');
select t_ok((qt_tok_login()->>'login')::boolean and (qt_tok_me()->>'bal')::int = 3090, 'back after a week: one gift, not seven');
reset role;

-- 4) الحد منتصف الليل لا 24 ساعة: هدية أمس في آخر دقيقة منه لا تمنع هدية اليوم
update qt_tok_wallet set gift_at = (qt_tok_day()::timestamp at time zone 'Africa/Casablanca') - interval '1 minute'
 where uid = '00000000-0000-0000-0000-000000815c01';
set role authenticated;
select t_as('00000000-0000-0000-0000-000000815c01');
select t_ok((qt_tok_login()->>'login')::boolean and (qt_tok_me()->>'bal')::int = 4090, 'yesterday''s gift at 23:59: today''s login gets one');
reset role;

-- 5) دخولان متزامنان لا يمنحان هديتين (القفل)، ولا يُكتب في السجل إلا واحدة
update qt_tok_wallet set gift_at = now() - interval '2 days' where uid = '00000000-0000-0000-0000-000000815c01';
select t_ok(qt_tok_daily('00000000-0000-0000-0000-000000815c01') and not qt_tok_daily('00000000-0000-0000-0000-000000815c01'),
            'the daily gift twice in a row: granted once');

-- 6) الصلاحيات: الدخول للمستخدم بحسابه وحده، والهدية ومساعدها للخادم
set role anon;
select set_config('request.jwt.claims', '', false);
do $$ begin perform qt_tok_login(); raise exception 'FAIL: anon logs in'; exception when insufficient_privilege then null; end $$;
reset role;
set role authenticated;
select t_as('00000000-0000-0000-0000-000000815c02');
do $$ begin perform qt_tok_daily('00000000-0000-0000-0000-000000815c02'); raise exception 'FAIL: client grants itself a gift'; exception when insufficient_privilege then null; end $$;
do $$ begin perform qt_tok_next_gift(now()); raise exception 'FAIL: client calls a server helper'; exception when insufficient_privilege then null; end $$;
select set_config('request.jwt.claims', '{"role":"authenticated"}', false);
select t_ok(qt_tok_login()->>'why' = 'auth', 'no user in the session: no login');
reset role;
select t_ok((select count(*) from qt_tok_wallet where uid = '00000000-0000-0000-0000-000000815c02') = 0, 'and nothing was opened for it');

delete from qt_tok_wallet; delete from qt_tok_ledger; delete from qt_tok_path; delete from qt_tok_tx;
delete from auth.users where id in ('00000000-0000-0000-0000-000000815c01', '00000000-0000-0000-0000-000000815c02');
select 'ALL V8.15 CHECKS PASSED' as result;
