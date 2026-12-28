\set ON_ERROR_STOP 1
-- v8.30: المشاركة دون كتابة (السؤال والمادة والاقتباس: التعليق اختياري، والمشاركة بلا كلمة تُنشر مباشرة، وما فيه نص يُفحص كما كان)،
-- ومتصدرو الترتيب كل يوم (منشور واحد للحساب الرسمي في اليوم بتوقيت المغرب، من اللوحة نفسها وبترتيبها، وأوائل الأسبوع، والمقارنة
-- بالمنشور السابق، والمخفي من الترتيب لا يظهر، والتزامن)، والصلاحيات
create or replace function public.t_ok(c boolean, m text) returns void language plpgsql as $$
begin if c is not true then raise exception 'FAIL: %', m; end if; end $$;
grant execute on function public.t_ok(boolean,text) to anon, authenticated, service_role;
create or replace function public.t_as(p_uid text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', '{"sub":"' || p_uid || '","role":"authenticated"}', false); end $$;
grant execute on function public.t_as(text) to anon, authenticated, service_role;
create or replace function public.t_keep(k text, j jsonb) returns jsonb language sql as $$ select set_config('qt.' || k, j::text, false)::jsonb $$;
create or replace function public.t_get(k text) returns jsonb language sql as $$ select current_setting('qt.' || k)::jsonb $$;
create or replace function public.t_id(k text) returns bigint language sql as $$ select (current_setting('qt.' || k)::jsonb ->> 'id')::bigint $$;
grant execute on function public.t_keep(text,jsonb), public.t_get(text), public.t_id(text) to anon, authenticated, service_role;
create table if not exists auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null, provider_id text not null, unique (provider, provider_id));

-- A أنس وB بشرى (Google)، وP اسم مستعار؛ ومادة وسؤال في مكتبة الخادم
delete from qt_cm_daily;
delete from qt_profiles where alias like 'p830%';
delete from auth.users where id::text like '00000000-0000-0000-0000-000000830a%';
delete from qt_cm_rate;
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-000000830a01', false), ('00000000-0000-0000-0000-000000830a02', false),
  ('00000000-0000-0000-0000-000000830a05', true);
insert into auth.identities (user_id, provider, provider_id)
select ('00000000-0000-0000-0000-000000830a' || s)::uuid, 'google', 'sub-830-' || s from unnest(array['01', '02']) s;
insert into qt_profiles (alias, owner, seed, secret_hash) values ('p830anas', '00000000-0000-0000-0000-000000830a01', 11, 'x'),
  ('p830bouchra', '00000000-0000-0000-0000-000000830a02', 22, 'x'), ('p830pseudo', '00000000-0000-0000-0000-000000830a05', 55, 'x');
delete from qt_law_articles where slug = 't_exp'; delete from qt_laws where slug = 't_exp';
insert into qt_laws (slug, title, word, match, bank, stamp) values ('t_exp', 'قانون تجريبي 830', 'المادة', 'قانون تجريبي 830', 'قانون تجريبي 830', 't830');
insert into qt_law_articles (slug, n, ord, label, path, body, stamp)
values ('t_exp', '7', 1, 'المادة 7', null, 'يجب أن يصدر مقرر التخلي في أجل سنتين ابتداء من تاريخ نشر مقرر إعلان المنفعة العامة.', 't_exp');
insert into qt_kb (id, branch, difficulty, type, conf, stem, options, correct, explain, law, ref, stamp)
values ('T830-1', 'administrative', 3, 'knowledge', 'v', 'ما أجل صدور مقرر التخلي؟', '["سنتان","سنة","ثلاث سنوات","ستة أشهر"]'::jsonb, '[0]'::jsonb, 'الفصل 7.', 'القانون 7.81', 'الفصل 7', 't_exp')
on conflict (id) do nothing;
set role authenticated;
select t_as('00000000-0000-0000-0000-000000830a01'); select qt_cm_me('p830anas', 11); select qt_cm_eula('2026-12-23');
select t_as('00000000-0000-0000-0000-000000830a02'); select qt_cm_me('p830bouchra', 22); select qt_cm_eula('2026-12-23');

-- 1) المشاركة دون كتابة
select t_as('00000000-0000-0000-0000-000000830a01');
select t_ok((t_keep('q0', qt_cm_post_create('qcm', '', '', null, 'T830-1'))->>'ok')::boolean and t_get('q0')->>'status' = 'published',
            'سؤال من البنك دون عنوان ولا تعليق: يُنشر مباشرة');
select t_ok((t_keep('r0', qt_cm_post_create('discussion', '', '', null, null, null, 'law:t_exp:7'))->>'ok')::boolean and t_get('r0')->>'status' = 'published',
            'ومادة من النصوص دون تعليق');
select t_ok((t_keep('q1', qt_cm_post_create('qcm', '', 'ما رأيكم؟ أخطأت فيه مرتين', null, 'T830-1'))->>'ok')::boolean and t_get('q1')->>'status' = 'checking',
            'وبتعليق: يُفحص كما كان');
select t_ok((t_keep('q2', qt_cm_post_create('qcm', 'سؤال الأجل', '', null, 'T830-1'))->>'ok')::boolean and t_get('q2')->>'status' = 'checking',
            'والعنوان وحده نص يُفحص');
select t_ok(qt_cm_post_create('discussion', '', '')->>'why' = 'len' and qt_cm_post_create('general', '', 'قصير')->>'why' = 'len'
            and qt_cm_post_create('qcm', '', '')->>'why' = 'len',
            'والمنشور بلا مرفق يبقى عشرة أحرف على الأقل');
select t_ok(qt_cm_post_create('discussion', '', '', null, 'T830-1')->>'why' = 'qid' and qt_cm_post_create('qcm', '', '', null, 'NOPE-1')->>'why' = 'qid',
            'والسؤال المرفق في منشور «سؤال QCM» وفي البنك وحدهما');
select t_ok(qt_cm_post_create('discussion', '', '', null, null, null, 'law:t_exp:99')->>'why' = 'ref', 'والمادة الغائبة مرفوضة دون تعليق أيضاً');
reset role;
select t_ok((select status || '|' || mod_by || '|' || (published_at is not null)::text || '|' || body from qt_cm_posts where id = t_id('q0')) = 'published|bare|true|',
            'يُحفظ منشوراً بتاريخ نشره، والفاحص «bare»، والنص فارغ');
select t_ok((select posts_count from qt_cm_users where uid = '00000000-0000-0000-0000-000000830a01') = 2, 'ويُعدّ في منشورات صاحبه');
-- الاقتباس دون تعليق، للمنشور وللتعليق
update qt_cm_posts set status = 'published', published_at = now(), mod_by = 'ai' where id = t_id('q1');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000830a02');
select t_ok((t_keep('k0', qt_cm_post_create('quote', '', '', null, null, t_id('q1')))->>'ok')::boolean and t_get('k0')->>'status' = 'published',
            'اقتباس منشور دون تعليق: يُنشر مباشرة');
select t_ok((qt_cm_comment_create(t_id('q1'), 'الجواب سنتان من نشر مقرر إعلان المنفعة العامة.')->>'ok')::boolean, 'تعليق');
reset role;
update qt_cm_comments set status = 'published', mod_by = 'ai' where post_id = t_id('q1');
select t_keep('c1', jsonb_build_object('id', (select id from qt_cm_comments where post_id = t_id('q1') order by id limit 1)));
set role authenticated;
select t_as('00000000-0000-0000-0000-000000830a01');
select t_ok((t_keep('k1', qt_cm_post_create('quote', '', '', null, null, null, null, t_id('c1')))->>'ok')::boolean and t_get('k1')->>'status' = 'published',
            'واقتباس تعليق دون تعليق');
select t_ok(qt_cm_post_create('quote', '', repeat('ك', 2001), null, null, t_id('q1'))->>'why' = 'len', 'والحد الأعلى للتعليق كما كان');
reset role;
select t_ok((select quotes_count from qt_cm_posts where id = t_id('q1')) = 1
            and (select quotes_count from qt_cm_comments where post_id = t_id('q1') order by id limit 1) = 1, 'وعدّادات الاقتباس');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000830a05');
select t_ok(qt_cm_post_create('qcm', '', '', null, 'T830-1')->>'why' = 'google', 'والاسم المستعار وحده لا ينشر، بتعليق أو دونه');

-- 2) متصدرو الترتيب كل يوم
reset role;
delete from qt_progress where alias like 'p830%';
delete from qt_cm_rate;
insert into qt_profiles (alias, owner, seed, secret_hash) values
  ('p830s1', '00000000-0000-0000-0000-000000830a01', 31, 'x'), ('p830s2', '00000000-0000-0000-0000-000000830a01', 32, 'x'),
  ('p830s3', '00000000-0000-0000-0000-000000830a02', 33, 'x'), ('p830s4', '00000000-0000-0000-0000-000000830a02', 34, 'x'),
  ('p830s5', '00000000-0000-0000-0000-000000830a02', 35, 'x'), ('p830s6', '00000000-0000-0000-0000-000000830a02', 36, 'x'),
  ('p830hid', '00000000-0000-0000-0000-000000830a02', 37, 'x');
update qt_profiles set hidden = true where alias = 'p830hid';
insert into qt_progress (alias, data, points, answered, correct, week, week_points)
select a, '{}'::jsonb, p, 100, 80, to_char(qt_tok_day(), 'IYYY-"W"IW'), w from (values ('p830s1', 9000, 50), ('p830s2', 8000, 700), ('p830s3', 7000, 30),
  ('p830s4', 6000, 0), ('p830s5', 5000, 10), ('p830s6', 100, 900), ('p830hid', 99999, 9999)) v(a, p, w);
-- لا يعرف الاختبار غير هؤلاء في اللوحة
delete from qt_progress where alias not like 'p830%';
select t_ok((select string_agg(alias, ',' order by rank, alias) from qt_board('all', '', 5)) = 'p830s1,p830s2,p830s3,p830s4,p830s5', 'اللوحة: الخمسة الأوائل');
select t_keep('day', jsonb_build_object('d', qt_tok_day()::text));
set role authenticated;
select t_as('00000000-0000-0000-0000-000000830a05');
select t_keep('d1', qt_cm_daily());
select t_ok((t_get('d1')->>'ok')::boolean and (t_get('d1')->>'new')::boolean and t_get('d1')->>'day' = t_get('day')->>'d',
            'أول فتح في اليوم (ولو باسم مستعار): منشور اليوم');
select t_ok((qt_cm_daily()->>'new')::boolean is false and (qt_cm_daily()->>'ok')::boolean, 'والثاني لا ينشئ شيئاً');
select t_as('00000000-0000-0000-0000-000000830a01');
select t_ok((qt_cm_daily()->>'new')::boolean is false, 'ولا جلسة أخرى في اليوم نفسه');
reset role;
select t_ok((select count(*) from qt_cm_posts where uid = qt_official() and mod_by = 'daily') = 1
            and (select post_id from qt_cm_daily where day = qt_tok_day()) = t_id('d1'), 'منشور واحد للحساب الرسمي، ويومه محفوظ');
select t_keep('dp', (select to_jsonb(p) from qt_cm_posts p where id = t_id('d1')));
select t_ok(t_get('dp')->>'status' = 'published' and t_get('dp')->>'category' = 'general' and (t_get('dp')->>'group_id') is null
            and t_get('dp')->>'title' like 'متصدرو الترتيب — %', 'منشور «عادي» منشور في الصفحة العامة، وعنوانه بيومه');
select t_ok((select string_agg(e->>'a', ',' order by (e->>'r')::int) from jsonb_array_elements(t_get('dp')->'board'->'all') e)
              = 'p830s1,p830s2,p830s3,p830s4,p830s5'
            and (select string_agg(e->>'p', ',' order by (e->>'r')::int) from jsonb_array_elements(t_get('dp')->'board'->'all') e) = '9000,8000,7000,6000,5000',
            'القائمة من اللوحة نفسها وبترتيبها ونقاطها، والمخفي من الترتيب لا يظهر');
select t_ok((select string_agg(e->>'a', ',' order by (e->>'r')::int) from jsonb_array_elements(t_get('dp')->'board'->'week') e)
              = 'p830s6,p830s2,p830s1,p830s3,p830s5', 'وأوائل الأسبوع بنقاط الأسبوع (ولا من نقاطه هذا الأسبوع صفر)');
select t_ok(position('🥇 1. p830s1 — 9000 نقطة' in t_get('dp')->>'body') > 0 and position('5. p830s5 — 5000 نقطة' in t_get('dp')->>'body') > 0
            and position('وأوائل هذا الأسبوع:' in t_get('dp')->>'body') > 0 and position('p830hid' in t_get('dp')->>'body') = 0
            and position('(جديد)' in t_get('dp')->>'body') = 0 and not (t_get('dp')->'board'->>'cmp')::boolean,
            'ونصه للنسخ القديمة بالأسماء والنقاط، ولا مقارنة في أول منشور');
select t_ok((select top from qt_cm_daily where day = qt_tok_day()) = t_get('dp')->'board'->'all', 'ويُحفظ اليوم بقائمته');
select t_ok((select posts_count from qt_cm_users where uid = qt_official()) = 13, 'ويُعدّ في منشورات الحساب الرسمي');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000830a01');
select t_keep('df', qt_cm_feed('all', '', '', 'new', null, null, 0, 5));
select t_ok((t_get('df')->'items'->0->>'id')::bigint = t_id('d1') and t_get('df')->'items'->0->'board'->'all'->0->>'a' = 'p830s1'
            and t_get('df')->'items'->0->>'name' = 'فريق قانون تاهيرو', 'في أعلى الصفحة العامة، بالحساب الرسمي وقائمته (board)');
select t_ok((t_get('df')->'items'->1->'board') = 'null'::jsonb, 'وغيره بلا قائمة');
select t_ok((qt_cm_gift(t_id('d1'), 'author')->>'why') = 'official', 'ولا يُهدى إليه');
select t_ok((qt_cm_comment_create(t_id('d1'), 'هنيئاً للمتصدرين، سألحق بكم هذا الأسبوع إن شاء الله.')->>'ok')::boolean, 'ويُعلَّق عليه');
-- اليوم التالي: المقارنة بالمنشور السابق (▲ ▼ جديد)
reset role;
update qt_cm_daily set day = day - 1 where day = qt_tok_day();
update qt_progress set points = 9500 where alias = 'p830s3';      -- p830s3 من الثالث إلى الأول
update qt_progress set points = 5500 where alias = 'p830s6';      -- p830s6 يدخل الخمسة
set role authenticated;
select t_as('00000000-0000-0000-0000-000000830a02');
select t_keep('d2', qt_cm_daily());
select t_ok((t_get('d2')->>'new')::boolean and t_id('d2') <> t_id('d1'), 'يوم جديد: منشور جديد');
reset role;
select t_keep('dq', (select to_jsonb(p) from qt_cm_posts p where id = t_id('d2')));
select t_ok((select string_agg(e->>'a' || ':' || coalesce(e->>'d', 'new'), ',' order by (e->>'r')::int) from jsonb_array_elements(t_get('dq')->'board'->'all') e)
              = 'p830s3:2,p830s1:-1,p830s2:-1,p830s4:0,p830s6:new' and (t_get('dq')->'board'->>'cmp')::boolean,
            'القائمة الجديدة بفرق المرتبة عن المنشور السابق، والجديد بلا فرق');
select t_ok(position('🥇 1. p830s3 — 9500 نقطة (▲2)' in t_get('dq')->>'body') > 0 and position('2. p830s1 — 9000 نقطة (▼1)' in t_get('dq')->>'body') > 0
            and position('4. p830s4 — 6000 نقطة' || E'\n' in t_get('dq')->>'body') > 0 and position('5. p830s6 — 5500 نقطة (جديد)' in t_get('dq')->>'body') > 0,
            'وفي نصه ▲ و▼ و«جديد»، ولا علامة لمن بقي في مرتبته');
-- لا أحد في اللوحة: لا منشور، ويُحفظ اليوم
delete from qt_cm_daily where day = qt_tok_day(); delete from qt_cm_rate;
update qt_profiles set hidden = true where alias like 'p830s%';
set role authenticated;
select t_as('00000000-0000-0000-0000-000000830a01');
select t_ok((qt_cm_daily()->>'empty')::boolean and (qt_cm_daily()->>'new')::boolean is false, 'لوحة فارغة: لا منشور');
reset role;
select t_ok((select post_id is null and top = '[]'::jsonb from qt_cm_daily where day = qt_tok_day())
            and (select count(*) from qt_cm_posts where uid = qt_official() and mod_by = 'daily') = 2, 'ويُحفظ يومه بلا منشور، فلا يُعاد الحساب');
update qt_profiles set hidden = false where alias like 'p830s%';

-- 3) الصلاحيات
set role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', false);
do $$ begin
  begin perform public.qt_cm_daily(); raise exception 'FAIL: anon qt_cm_daily';
  exception when insufficient_privilege then null; end;
end $$;
set role authenticated;
do $$ begin
  begin perform 1 from public.qt_cm_daily; raise exception 'FAIL: authenticated reads qt_cm_daily';
  exception when insufficient_privilege then null; end;
  begin perform public.qt_cm_pj((select p from public.qt_cm_posts p limit 1), null, false); raise exception 'FAIL: authenticated qt_cm_pj';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select t_ok(has_function_privilege('authenticated', 'public.qt_cm_daily()', 'execute')
            and not has_function_privilege('anon', 'public.qt_cm_daily()', 'execute')
            and has_function_privilege('authenticated', 'public.qt_cm_post_create(text,text,text,bigint,text,bigint,text,bigint)', 'execute')
            and not has_function_privilege('anon', 'public.qt_cm_post_create(text,text,text,bigint,text,bigint,text,bigint)', 'execute')
            and not has_table_privilege('authenticated', 'public.qt_cm_daily', 'select'), 'الصلاحيات');
select 'ALL V8.30 CHECKS PASSED';
