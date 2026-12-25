\set ON_ERROR_STOP 1
-- v8.25: الصورة الشخصية المرفوعة (حجزها وتفعيلها وإزالتها وحذفها، وحارس البذرة لصاحبها وحده، وحدّها اليومي، ولحساب Google)،
-- ونوع المنشور «عادي» (وما يصل منه للنسخ القديمة)، والحساب الرسمي ومحتواه الأول (ولا يُهدى إليه)، والصلاحيات
create or replace function public.t_ok(c boolean, m text) returns void language plpgsql as $$
begin if c is not true then raise exception 'FAIL: %', m; end if; end $$;
grant execute on function public.t_ok(boolean,text) to anon, authenticated, service_role;
create or replace function public.t_as(p_uid text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', '{"sub":"' || p_uid || '","role":"authenticated"}', false); end $$;
grant execute on function public.t_as(text) to anon, authenticated, service_role;
create or replace function public.t_keep(k text, j jsonb) returns jsonb language sql as $$ select set_config('qt.' || k, j::text, false)::jsonb $$;
create or replace function public.t_get(k text) returns jsonb language sql as $$ select current_setting('qt.' || k)::jsonb $$;
grant execute on function public.t_keep(text,jsonb), public.t_get(text) to anon, authenticated, service_role;
create table if not exists auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null, provider_id text not null, unique (provider, provider_id));

-- A أمين وB بهية (Google)، وP اسم مستعار
delete from qt_profiles where alias like 'p825%';
delete from qt_photos where uid::text like '00000000-0000-0000-0000-000000825a%';
delete from qt_tok_wallet where uid::text like '00000000-0000-0000-0000-000000825a%';
delete from qt_tok_ledger where uid::text like '00000000-0000-0000-0000-000000825a%';
delete from auth.users where id::text like '00000000-0000-0000-0000-000000825a%';
delete from qt_cm_rate;
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-000000825a01', false), ('00000000-0000-0000-0000-000000825a02', false),
  ('00000000-0000-0000-0000-000000825a05', true);
insert into auth.identities (user_id, provider, provider_id)
select ('00000000-0000-0000-0000-000000825a' || s)::uuid, 'google', 'sub-825-' || s from unnest(array['01', '02']) s;
insert into qt_profiles (alias, owner, seed, secret_hash) values ('p825amine', '00000000-0000-0000-0000-000000825a01', 11, 'x'),
  ('p825amine2', '00000000-0000-0000-0000-000000825a01', 12, 'x'), ('p825bahia', '00000000-0000-0000-0000-000000825a02', 22, 'x'),
  ('p825pseudo', '00000000-0000-0000-0000-000000825a05', 55, 'x');
select qt_tok_open(('00000000-0000-0000-0000-000000825a' || s)::uuid) from unnest(array['01', '02']) s;
update qt_tok_wallet set bal = 50 where uid::text like '00000000-0000-0000-0000-000000825a%';
set role authenticated;
select t_as('00000000-0000-0000-0000-000000825a01'); select qt_cm_me('p825amine', 11); select qt_cm_eula('2026-12-23');
select t_as('00000000-0000-0000-0000-000000825a02'); select qt_cm_me('p825bahia', 22); select qt_cm_eula('2026-12-23');
reset role;

-- 1) الحساب الرسمي ومحتواه الأول
select t_ok(exists (select 1 from auth.users where id = qt_official() and not is_anonymous), 'الحساب الرسمي في auth.users، غير مجهول');
select t_ok((select name || '|' || seed || '|' || posts_count from qt_cm_users where uid = qt_official()) = 'فريق قانون تاهيرو|9|12', 'ملفه: الاسم وشارة التطبيق واثنا عشر منشوراً');
select t_ok(qt_cm_name_err('فريق قانون تاهيرو', '00000000-0000-0000-0000-000000825a01') is not null, 'واسمه لا يأخذه مستخدم');
select t_ok((select count(*) from qt_cm_groups g where g.owner_id = qt_official() and g.status = 'active' and g.visibility = 'public' and g.members_count = 1
              and exists (select 1 from qt_cm_group_members m where m.group_id = g.id and m.uid = qt_official() and m.role = 'owner')) = 6, 'ست مجموعات عامة نشطة يملكها');
select t_ok((select string_agg(category || ':' || n, ',' order by category) from (select category, count(*) n from qt_cm_posts where uid = qt_official() and status = 'published' group by category) x)
            = 'article:3,discussion:2,general:1,qcm:5,update:1', 'المنشورات الاثنا عشر بأنواعها، منشورة');
select t_ok((select count(*) from qt_cm_posts where uid = qt_official() and group_id is not null) = 6
            and (select count(distinct group_id) from qt_cm_posts where uid = qt_official() and group_id is not null) = 6, 'منشور في كل مجموعة، والباقي في الصفحة العامة');
select t_ok((select count(*) from qt_cm_comments where uid = qt_official() and status = 'published') = 6
            and (select sum(comments_count) from qt_cm_posts where uid = qt_official()) = 6, 'ست تعليقات منه، وعدّاداتها');
select t_ok((select string_agg(ref_kind || ':' || ref_id, ',' order by id) from qt_cm_posts where uid = qt_official() and ref_kind is not null)
            = 'law:doc:573,law:labour:14,law:doc:306,law:criminal:114', 'مراجع المنشورات بصيغتها');
select t_ok((select string_agg(qid, ',' order by id) from qt_cm_posts where uid = qt_official() and qid is not null) = 'LAB-240,FAM-481,PEN-054,CON-220,OBL-623', 'وأسئلتها من البنك');
select t_ok((select count(*) from qt_cm_comments where uid = qt_official() and ref_kind = 'ju' and ref_id = '20110609-818') = 1, 'وتعليق بقرار من مكتبة القرارات');
select t_ok((select count(*) from qt_cm_posts where uid = qt_official() and cardinality(tk) > 20) = 12, 'وكلماتها مقطّعة للبحث');
select t_ok(not exists (select 1 from qt_cm_find('أجل دعوى ضمان العيوب في الحيوانات ثلاثون يوماً من التسليم', null, 6) f where f.name = 'فريق قانون تاهيرو')
            and not exists (select 1 from qt_cm_find('متى تسقط حضانة الأم إذا تزوجت؟', null, 6) f where f.name = 'فريق قانون تاهيرو'),
            'ولا تُعرض تحت جواب TAHIRO AI مصدراً من المجتمع (مصدرها المكتبة نفسها)');
select t_keep('op', jsonb_build_object('id', (select id from qt_cm_posts where uid = qt_official() order by id limit 1),
                                       'cid', (select id from qt_cm_comments where uid = qt_official() order by id limit 1)));
set role authenticated;
select t_as('00000000-0000-0000-0000-000000825a01');
select t_keep('feed', qt_cm_feed('user', '', '', 'new', null, 'a0000000-0000-4000-8000-000000000001', 0, 30));
select t_ok(jsonb_array_length(t_get('feed')->'items') = 12 and (t_get('feed')->'items'->0->>'title') = 'مرحباً بكم في «مجتمع القانونيين»'
            and (t_get('feed')->'items'->0->>'id')::bigint = (t_get('op')->>'id')::bigint, 'الترحيب أحدث منشوراته');
select t_ok((t_get('feed')->'items'->0->>'cat') = 'discussion' and (t_get('feed')->'items'->0->>'gen')::boolean
            and not (t_get('feed')->'items'->1->>'gen')::boolean, '«عادي» يصل النسخ القديمة نقاشاً، ومعه gen للجديدة');
select t_ok((select count(*) from jsonb_array_elements(t_get('feed')->'items') e where (e->>'gid') is not null and e->>'gvis' = 'public' and not (e->>'lock')::boolean) = 6,
            'ومنشورات مجموعاته مفتوحة للقراءة والتفاعل');
select t_ok((t_get('feed')->'items'->0->>'seed')::bigint = 9 and (t_get('feed')->'items'->0->>'name') = 'فريق قانون تاهيرو', 'باسمه وشارته');
select t_ok((qt_cm_gift((t_get('op')->>'id')::bigint, 'author')->>'why') = 'official', 'لا يُهدى توكن إلى منشوره');
select t_ok((qt_cm_comment_gift((t_get('op')->>'cid')::bigint)->>'why') = 'official', 'ولا إلى تعليقه');
select t_ok((qt_cm_comment_create((t_get('op')->>'id')::bigint, 'شكراً على هذا الترحيب، بدأت بمجموعة الالتزامات.')->>'ok')::boolean,
            'ويُعلَّق على منشوراته');
select t_ok((qt_cm_follow('a0000000-0000-4000-8000-000000000001', true)->>'ok')::boolean, 'ويُتابع');

-- 2) نوع المنشور «عادي»
select t_keep('g1', qt_cm_post_create('general', '', 'تجربتي اليوم مع أسئلة الالتزامات كانت مفيدة جداً للمراجعة.', null, null, null, null, null));
select t_ok((t_get('g1')->>'ok')::boolean, 'منشور عادي دون عنوان');
reset role;
select t_ok((select category || '|' || title from qt_cm_posts where id = (t_get('g1')->>'id')::bigint) = 'general|', 'يُحفظ بنوعه «general»');
update qt_cm_posts set status = 'published', published_at = now() where id = (t_get('g1')->>'id')::bigint;
set role authenticated;
select t_ok((select count(*) from jsonb_array_elements(qt_cm_feed('all', 'general', '', 'new', null, null, 0, 30)->'items') e where (e->>'gen')::boolean) = 2,
            'وتصفية الصفحة العامة بالنوع «عادي»');
select t_ok(qt_cm_post_create('news', 'x', 'نوع غير موجود في التطبيق للتجربة.', null, null, null, null, null)->>'why' = 'cat', 'ونوع غير معروف مرفوض');

-- 3) الصورة الشخصية: الحصة ولحساب Google
reset role;
set role service_role;
select t_ok((qt_photo_quota('00000000-0000-0000-0000-000000825a05')->>'why') = 'google', 'الاسم المستعار لا يرفع صورة');
select t_ok((qt_photo_quota('00000000-0000-0000-0000-000000825a01')->>'left')::int = 6, 'ست صور في اليوم');
select t_keep('n1', qt_photo_new('00000000-0000-0000-0000-000000825a01', 'upload', 'image/webp', 12000, 'cf:llama'));
select t_ok((t_get('n1')->>'ok')::boolean and (t_get('n1')->>'pid')::bigint between 1 and 4294967295, 'رقم محجوز');
reset role;
select t_ok((select status from qt_photos where pid = (t_get('n1')->>'pid')::bigint) = 'pending', 'محجوز قبل الرفع');
-- حارس البذرة: صورة لم تُفعَّل بعد لا تُكتب، ولا صورة غير صاحبها، ولا شارة التطبيق
update qt_profiles set seed = 1099511627776 + (t_get('n1')->>'pid')::bigint where alias = 'p825amine';
select t_ok((select seed from qt_profiles where alias = 'p825amine') = 11, 'صورة لم تُفعَّل لا تصير بذرة');
set role service_role;
select t_keep('s1', qt_photo_set('00000000-0000-0000-0000-000000825a01', (t_get('n1')->>'pid')::bigint, 'p825amine'));
reset role;
select t_ok((t_get('s1')->>'ok')::boolean and (t_get('s1')->>'seed')::bigint = 1099511627776 + (t_get('n1')->>'pid')::bigint
            and (t_get('s1')->>'alias')::boolean and (t_get('s1')->>'cm')::boolean, 'الصورة صارت بذرته');
select t_ok((select seed from qt_profiles where alias = 'p825amine') = (t_get('s1')->>'seed')::bigint
            and (select seed from qt_cm_users where uid = '00000000-0000-0000-0000-000000825a01') = (t_get('s1')->>'seed')::bigint
            and (select seed from qt_profiles where alias = 'p825amine2') = 12, 'في اسمه المستعار وملفه في المجتمع (واسمه الآخر كما هو)');
update qt_profiles set seed = (t_get('s1')->>'seed')::bigint where alias = 'p825bahia';
update qt_cm_users set seed = (t_get('s1')->>'seed')::bigint where uid = '00000000-0000-0000-0000-000000825a02';
select t_ok((select seed from qt_profiles where alias = 'p825bahia') = 22 and (select seed from qt_cm_users where uid = '00000000-0000-0000-0000-000000825a02') = 22,
            'ولا يأخذ صورته غيره (لا في اللوحة ولا في المجتمع)');
update qt_profiles set seed = 9 where alias = 'p825bahia';
select t_ok((select seed from qt_profiles where alias = 'p825bahia') = 22, 'وشارة التطبيق للحساب الرسمي وحده');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000825a02');
select t_ok(qt_avatar_set('p825bahia', 9)->>'why' = 'bad', 'ولا تُختار أيقونةً');
select t_ok((qt_cm_profile_set('p825bahia', '', (t_get('s1')->>'seed')::bigint)->>'ok')::boolean
            and (select (qt_cm_me()->'profile'->>'seed')::bigint) = 22, 'ولا عبر ملف المجتمع');
select t_as('00000000-0000-0000-0000-000000825a01');
select t_ok((qt_cm_profile_set('p825amine', '', (t_get('s1')->>'seed')::bigint)->>'ok')::boolean
            and (select (qt_cm_me()->'profile'->>'seed')::bigint) = (t_get('s1')->>'seed')::bigint, 'وصاحبها يبقيها في ملفه');
select t_ok(((qt_cm_user('00000000-0000-0000-0000-000000825a01')->'user'->>'seed')::bigint) = (t_get('s1')->>'seed')::bigint, 'ويراها غيره');
reset role;
-- صورة ثانية: الأولى للحذف، واسمه الآخر الذي حملها يأخذ الجديدة
update qt_profiles set seed = (t_get('s1')->>'seed')::bigint where alias = 'p825amine2';
select t_ok((select seed from qt_profiles where alias = 'p825amine2') = (t_get('s1')->>'seed')::bigint, 'وله أن يضعها في اسمه الآخر');
set role service_role;
select t_keep('n2', qt_photo_new('00000000-0000-0000-0000-000000825a01', 'google', 'image/jpeg', 18000, 'gemini'));
select t_keep('s2', qt_photo_set('00000000-0000-0000-0000-000000825a01', (t_get('n2')->>'pid')::bigint, 'p825amine'));
reset role;
select t_ok((select status from qt_photos where pid = (t_get('n1')->>'pid')::bigint) = 'gone'
            and (select status from qt_photos where pid = (t_get('n2')->>'pid')::bigint) = 'live'
            and (select src from qt_photos where pid = (t_get('n2')->>'pid')::bigint) = 'google'
            and (t_get('s2')->'old') @> to_jsonb(array[(t_get('n1')->>'pid')::bigint]), 'الصورة الجديدة تحل محل القديمة');
select t_ok((select count(*) from qt_profiles where owner = '00000000-0000-0000-0000-000000825a01' and seed = (t_get('s2')->>'seed')::bigint) = 2,
            'في كل اسم حمل القديمة');
set role service_role;
select t_ok(qt_photo_due(20) @> to_jsonb(array[(t_get('n1')->>'pid')::bigint]) and not (qt_photo_due(20) @> to_jsonb(array[(t_get('n2')->>'pid')::bigint])),
            'القديمة في قائمة الحذف، والحالية لا');
select t_ok(qt_photo_purge(array[(t_get('n1')->>'pid')::bigint, (t_get('n2')->>'pid')::bigint]) = 1, 'بعد حذفها من الحاوية: القديمة وحدها');
select t_ok(not (qt_photo_due(100) @> to_jsonb(array[(t_get('n1')->>'pid')::bigint])) and qt_photo_purge(array[(t_get('n1')->>'pid')::bigint]) = 0,
            'ولا تعود إلى قائمة الحذف');
reset role;
select t_ok((select swept_at is not null from qt_photos where pid = (t_get('n1')->>'pid')::bigint), 'ويبقى صفها ليُحسب في حد اليوم');
set role service_role;
reset role;
-- اختيار أيقونة يُزيل الصورة
set role authenticated;
select t_as('00000000-0000-0000-0000-000000825a01');
select t_ok((qt_avatar_set('p825amine', 4)->>'ok')::boolean, 'اختار أيقونة');
reset role;
select t_ok((select status from qt_photos where pid = (t_get('n2')->>'pid')::bigint) = 'gone'
            and (select seed from qt_profiles where alias = 'p825amine') = 4 and (select seed from qt_profiles where alias = 'p825amine2') = 4
            and (select seed from qt_cm_users where uid = '00000000-0000-0000-0000-000000825a01') = 4, 'فتُزال الصورة، وأسماؤه وملفه بالأيقونة');
-- الحجز الذي لم يكتمل، والحد اليومي، وصورة حساب محذوف
set role service_role;
select t_keep('n3', qt_photo_new('00000000-0000-0000-0000-000000825a01', 'upload', 'image/png', 9000, null));
select qt_photo_fail((t_get('n3')->>'pid')::bigint);
reset role;
select t_ok((select status from qt_photos where pid = (t_get('n3')->>'pid')::bigint) = 'gone', 'تعذّر الرفع: الحجز للحذف');
set role service_role;
select qt_photo_new('00000000-0000-0000-0000-000000825a01', 'upload', 'image/webp', 9000, null) from generate_series(1, 3);
select t_ok((qt_photo_new('00000000-0000-0000-0000-000000825a01', 'upload', 'image/webp', 9000, null)->>'why') = 'limit', 'ست صور في اليوم، ثم «limit»');
select t_ok((qt_photo_quota('00000000-0000-0000-0000-000000825a01')->>'why') = 'limit', 'والحذف من الحاوية لا يعيد الحد');
reset role;
update qt_photos set swept_at = now() - interval '3 days' where pid = (t_get('n1')->>'pid')::bigint;
set role service_role;
select qt_photo_purge('{}'::bigint[]);
reset role;
select t_ok(not exists (select 1 from qt_photos where pid = (t_get('n1')->>'pid')::bigint), 'وبعد يومين يُحذف الصف');
set role service_role;
select t_keep('nb', qt_photo_new('00000000-0000-0000-0000-000000825a02', 'upload', 'image/webp', 9000, null));
select qt_photo_set('00000000-0000-0000-0000-000000825a02', (t_get('nb')->>'pid')::bigint, 'p825bahia');
reset role;
delete from auth.users where id = '00000000-0000-0000-0000-000000825a02';
set role service_role;
select t_ok(qt_photo_due(100) @> to_jsonb(array[(t_get('nb')->>'pid')::bigint]), 'صورة حساب حُذف في قائمة الحذف');
reset role;

-- 4) الصلاحيات
select t_ok(not has_table_privilege('authenticated', 'public.qt_photos', 'select') and not has_table_privilege('anon', 'public.qt_photos', 'select'), 'جدول الصور للخادم وحده');
select t_ok(not has_function_privilege('authenticated', 'public.qt_photo_set(uuid,bigint,text)', 'execute')
            and not has_function_privilege('authenticated', 'public.qt_photo_new(uuid,text,text,integer,text)', 'execute')
            and not has_function_privilege('authenticated', 'public.qt_photo_drop(uuid,bigint)', 'execute')
            and not has_function_privilege('anon', 'public.qt_photo_quota(uuid)', 'execute')
            and has_function_privilege('service_role', 'public.qt_photo_set(uuid,bigint,text)', 'execute')
            and has_function_privilege('authenticated', 'public.qt_avatar_set(text,bigint)', 'execute'), 'دوال الصور للخادم، واختيار الأيقونة للمستخدم');
select t_ok(exists (select 1 from pg_constraint where conname = 'qt_cm_posts_category_check' and pg_get_constraintdef(oid) like '%general%'), 'قيد النوع يقبل «general»');

select 'ALL V8.25 CHECKS PASSED';
