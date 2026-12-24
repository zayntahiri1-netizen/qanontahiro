\set ON_ERROR_STOP 1
-- v8.24: الصورة الشخصية (qt_avatar_set)، والتعليق بميزات المنشور (الإعجاب، والإهداء بحد يومي مشترك، والحفظ والمشاركة،
-- والاقتباس في منشور، والمرفق: سؤال أو مادة أو قرار) وبالردود (والرد على رد تحت التعليق نفسه)، والحذف بالردود، ومنشورات
-- المجموعات العامة والخاصة في الصفحة العامة (والخاصة تُقرأ دون تعليقاتها ولا تفاعل لغير أعضائها)، والحذف الكامل، والصلاحيات
create or replace function public.t_ok(c boolean, m text) returns void language plpgsql as $$
begin if c is not true then raise exception 'FAIL: %', m; end if; end $$;
grant execute on function public.t_ok(boolean,text) to anon, authenticated, service_role;
create or replace function public.t_as(p_uid text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', '{"sub":"' || p_uid || '","role":"authenticated"}', false); end $$;
grant execute on function public.t_as(text) to anon, authenticated, service_role;
create or replace function public.t_keep(k text, j jsonb) returns jsonb language sql as $$ select set_config('qt.' || k, j::text, false)::jsonb $$;
create or replace function public.t_id(k text) returns bigint language sql as $$ select (current_setting('qt.' || k)::jsonb->>'id')::bigint $$;
create or replace function public.t_has(j jsonb, p_id bigint) returns boolean language sql as $$
  select exists (select 1 from jsonb_array_elements(coalesce(j->'items', '[]'::jsonb)) e where (e->>'id')::bigint = p_id) $$;
create or replace function public.t_cmt(j jsonb, p_id bigint) returns jsonb language sql as $$
  select e from jsonb_array_elements(coalesce(j->'comments', '[]'::jsonb)) e where (e->>'id')::bigint = p_id limit 1 $$;
grant execute on function public.t_keep(text,jsonb), public.t_id(text), public.t_has(jsonb,bigint), public.t_cmt(jsonb,bigint) to anon, authenticated, service_role;
create table if not exists auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null, provider_id text not null, unique (provider, provider_id));

-- A أنس، وB بشرى، وC شيماء (عضوة في المجموعة الخاصة)، وD داود (ليس عضواً)، وP اسم مستعار
delete from qt_profiles where alias like 'cm824%';
delete from qt_tok_wallet where uid::text like '00000000-0000-0000-0000-000000824a%';
delete from qt_tok_ledger where uid::text like '00000000-0000-0000-0000-000000824a%';
delete from auth.users where id::text like '00000000-0000-0000-0000-000000824a%';
delete from qt_cm_rate;
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-000000824a01', false), ('00000000-0000-0000-0000-000000824a02', false),
  ('00000000-0000-0000-0000-000000824a03', false), ('00000000-0000-0000-0000-000000824a04', false), ('00000000-0000-0000-0000-000000824a05', true);
insert into auth.identities (user_id, provider, provider_id)
select ('00000000-0000-0000-0000-000000824a' || s)::uuid, 'google', 'sub-824-' || s from unnest(array['01', '02', '03', '04']) s;
insert into qt_profiles (alias, owner, seed, secret_hash) values ('cm824anas', '00000000-0000-0000-0000-000000824a01', 11111, 'x'),
  ('cm824bouchra', '00000000-0000-0000-0000-000000824a02', 22222, 'x'), ('cm824chaimae', '00000000-0000-0000-0000-000000824a03', 33333, 'x'),
  ('cm824daoud', '00000000-0000-0000-0000-000000824a04', 44444, 'x'), ('cm824pseudo', '00000000-0000-0000-0000-000000824a05', 55555, 'x');
select qt_tok_open(('00000000-0000-0000-0000-000000824a' || s)::uuid) from unnest(array['01', '02', '03', '04']) s;
-- مكتبة تجريبية: مادة وقرار وسؤال
delete from qt_law_articles where slug = 't_obl'; delete from qt_laws where slug = 't_obl';
insert into qt_laws (slug, title, word, match, bank, stamp) values ('t_obl', 'قانون الالتزامات التجريبي', 'الفصل', 'الالتزامات التجريبي', 'قانون الالتزامات التجريبي', 't_obl');
insert into qt_law_articles (slug, n, ord, label, body, stamp) values
  ('t_obl', '573', 1, 'الفصل 573', 'كل دعوى ناشئة عن العيوب الموجبة للضمان يجب أن ترفع بالنسبة إلى الحيوانات خلال ثلاثين يوما بعد التسليم.', 't_obl'),
  ('t_obl', '9', 2, 'الفصل 9', '', 't_obl');
delete from qt_juris where id like '2098%';
insert into qt_juris (id, court, num, date, ch, topics, title, principle, body, src, srct, pub, stamp)
values ('20980101-1-1', 'محكمة النقض', '1/1', '2098-01-01', 'civil', '{}', 'ضمان عيوب الحيوانات', 'أجل الثلاثين يوماً أجل سقوط', 'نص القرار التجريبي.', 't', 't', '', 't824');
delete from qt_kb where id like 'T824-%';
insert into qt_kb (id, branch, difficulty, type, conf, stem, options, correct, explain, law, ref, stamp)
values ('T824-1', 'obligations', 1, 'knowledge', 'v', 'ما أجل دعوى ضمان عيوب الحيوانات؟', '["30 يوماً","سنة"]'::jsonb, '[0]'::jsonb, '', 'ق.ل.ع', 'الفصل 573', 't824');

set role authenticated;
select t_as('00000000-0000-0000-0000-000000824a01'); select qt_cm_me('cm824anas', 11111); select qt_cm_eula('2026-12-23');
select t_as('00000000-0000-0000-0000-000000824a02'); select qt_cm_me('cm824bouchra', 22222); select qt_cm_eula('2026-12-23');
select t_as('00000000-0000-0000-0000-000000824a03'); select qt_cm_me('cm824chaimae', 33333); select qt_cm_eula('2026-12-23');
select t_as('00000000-0000-0000-0000-000000824a04'); select qt_cm_me('cm824daoud', 44444); select qt_cm_eula('2026-12-23');

-- 1) الصورة الشخصية: رقمها بذرةٌ في اللوحة والمجتمع معاً، ولاسم صاحبه وحده
select t_as('00000000-0000-0000-0000-000000824a01');
select t_ok((qt_avatar_set('cm824anas', 3)->>'ok')::boolean and (qt_avatar_set('cm824anas', 3)->>'cm')::boolean, 'اختيار الصورة 3');
select t_ok(qt_avatar_set('cm824anas', -1)->>'why' = 'bad' and qt_avatar_set('cm824anas', 4294967296)->>'why' = 'bad'
            and qt_avatar_set('cm824anas', null)->>'why' = 'bad', 'بذرة خارج المجال مرفوضة');
select t_ok(qt_avatar_set('cm824bouchra', 5)->>'why' = 'alias', 'ولا يغيّر صورة اسم غيره (ولا ملفه في المجتمع)');
select t_as('00000000-0000-0000-0000-000000824a05');
select t_ok((qt_avatar_set('cm824pseudo', 2)->>'alias')::boolean and not (qt_avatar_set('cm824pseudo', 2)->>'cm')::boolean,
            'الاسم المستعار يختار صورته (ولا ملف له في المجتمع)');
reset role;
select t_ok((select seed from qt_profiles where alias = 'cm824anas') = 3 and (select seed from qt_profiles where alias = 'cm824bouchra') = 22222
            and (select seed from qt_cm_users where uid = '00000000-0000-0000-0000-000000824a01') = 3
            and (select seed from qt_profiles where alias = 'cm824pseudo') = 2, 'تُحفظ في الملفين');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000824a02');
select t_ok((qt_cm_user('00000000-0000-0000-0000-000000824a01')->'user'->>'seed')::int = 3, 'ويراها غيره في المجتمع');

-- 2) منشور ثم تعليق ورد، والرد على الرد تحت التعليق نفسه
select t_as('00000000-0000-0000-0000-000000824a01');
select t_keep('p1', qt_cm_post_create('discussion', 'ضمان عيوب الحيوانات', 'ما رأيكم في أجل الثلاثين يوماً لضمان عيوب الحيوانات؟'));
reset role; set role service_role; select qt_cm_mod_apply('post', t_id('p1'), 'SAFE'); reset role; set role authenticated;
select t_as('00000000-0000-0000-0000-000000824a02');
select t_ok(t_keep('c1', qt_cm_comment_create(t_id('p1'), 'أجل قصير لكنه يحمي استقرار المعاملات.'))->>'status' = 'checking', 'تعليق يمر بالفحص كما كان');
reset role; set role service_role;
select t_ok((qt_cm_mod_next('00000000-0000-0000-0000-000000824a02', 'comment', t_id('c1'))->'mine'->>'k') = 'comment', 'ويأخذه فحص TAHIRO AI');
select qt_cm_mod_apply('comment', t_id('c1'), 'SAFE'); reset role; set role authenticated;
select t_as('00000000-0000-0000-0000-000000824a03');
select t_ok((t_keep('r1', qt_cm_comment_create(t_id('p1'), 'أوافقك، والفصل صريح في ذلك.', t_id('c1')))->>'parent')::bigint = t_id('c1'), 'رد على التعليق');
reset role; set role service_role; select qt_cm_mod_apply('comment', t_id('r1'), 'SAFE'); reset role; set role authenticated;
select t_as('00000000-0000-0000-0000-000000824a01');
select t_ok((t_keep('r2', qt_cm_comment_create(t_id('p1'), 'شكراً لكما على التوضيح.', t_id('r1')))->>'parent')::bigint = t_id('c1'),
            'والرد على الرد يُعلَّق تحت التعليق نفسه');
reset role; set role service_role; select qt_cm_mod_apply('comment', t_id('r2'), 'SAFE'); reset role;
select t_ok((select reply_uid from qt_cm_comments where id = t_id('r2')) = '00000000-0000-0000-0000-000000824a03'
            and (select replies_count from qt_cm_comments where id = t_id('c1')) = 2 and (select comments_count from qt_cm_posts where id = t_id('p1')) = 3,
            'ويُذكر من رُدّ عليه، والعدّادان: ردّا التعليق وتعليقات المنشور الثلاثة');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000824a04');
select t_ok((select string_agg(e->>'id', ',' order by i) from jsonb_array_elements(qt_cm_post(t_id('p1'))->'comments') with ordinality x(e, i))
              = t_id('c1') || ',' || t_id('r1') || ',' || t_id('r2')
            and (t_cmt(qt_cm_post(t_id('p1')), t_id('r2'))->>'parent')::bigint = t_id('c1')
            and t_cmt(qt_cm_post(t_id('p1')), t_id('r2'))->'to'->>'name' = 'cm824chaimae'
            and t_cmt(qt_cm_post(t_id('p1')), t_id('r1'))->'to'->>'name' = 'cm824bouchra'
            and (t_cmt(qt_cm_post(t_id('p1')), t_id('c1'))->'n'->>'reply')::int = 2, 'المنشور: التعليق ثم ردوده، بمن رُدّ عليه وعدد الردود');
select t_ok(qt_cm_comment_create(t_id('p1'), 'رد على تعليق غائب', 999999999)->>'why' = 'gone' and qt_cm_comment_create(t_id('p1'), '')->>'why' = 'len'
            and (qt_cm_comment_create(t_id('p1'), repeat('ح', 3000))->>'ok')::boolean and qt_cm_comment_create(t_id('p1'), repeat('ح', 3001))->>'why' = 'len'
            and qt_cm_comment_create(t_id('p1'), 'رابط www.example.com')->>'why' = 'link',
            'رد على غائب، والطول (3000 حرف)، والطبقة الأولى كما كانت');

-- 3) التعليق كالمنشور: الإعجاب والإهداء والحفظ والمشاركة
select t_as('00000000-0000-0000-0000-000000824a01');
select t_ok(qt_cm_comment_react(t_id('c1'), 'like')->>'my' = 'like' and (qt_cm_comment_react(t_id('c1'), 'dislike')->>'dislike')::int = 1
            and qt_cm_comment_react(t_id('c1'), 'dislike')->>'my' is null and qt_cm_comment_react(t_id('c1'), 'like')->>'my' = 'like'
            and qt_cm_comment_react(t_id('r2'), 'like')->>'why' = 'own' and qt_cm_comment_react(t_id('c1'), 'love')->>'why' = 'bad',
            'أعجبني ولم يعجبني تبديلاً، ولا لتعليقه هو');
select t_ok((qt_cm_comment_gift(t_id('c1'))->>'ok')::boolean and qt_cm_comment_gift(t_id('c1'))->>'why' = 'already'
            and qt_cm_comment_gift(t_id('r2'))->>'why' = 'self', 'إهداء توكن لصاحب التعليق مرة، ولا لنفسه');
reset role;
select t_ok((select ai_tokens_received from qt_cm_comments where id = t_id('c1')) = 1
            and (select bal from qt_tok_wallet where uid = '00000000-0000-0000-0000-000000824a02') = (select bal from qt_tok_wallet where uid = '00000000-0000-0000-0000-000000824a01') + 2
            and exists (select 1 from qt_tok_ledger where uid = '00000000-0000-0000-0000-000000824a02' and why = 'cm_gift_in' and ref = 'cmc:' || t_id('c1')),
            'نُقل التوكن بين المحفظتين بسجلّهما');
-- الحد اليومي واحد للمنشورات والتعليقات معاً (20): 19 هدية سابقة في المنشورات + هذه = الحد
insert into qt_cm_posts (uid, category, title, body, status, published_at)
select '00000000-0000-0000-0000-000000824a03', 'article', '', 'منشور للهدايا رقم ' || g, 'published', now() from generate_series(1, 19) g;
insert into qt_cm_token_gifts (post_id, sender, recipient)
select id, '00000000-0000-0000-0000-000000824a01', '00000000-0000-0000-0000-000000824a03' from qt_cm_posts where body like 'منشور للهدايا رقم %';
set role authenticated;
select t_as('00000000-0000-0000-0000-000000824a01');
select t_ok(qt_cm_comment_gift(t_id('r1'))->>'why' = 'limit' and qt_cm_gift(t_id('p1'))->>'why' in ('limit', 'self'), 'الحد اليومي مشترك');
reset role;
delete from qt_cm_posts where body like 'منشور للهدايا رقم %';
set role authenticated;
select t_as('00000000-0000-0000-0000-000000824a04');
select t_ok((qt_cm_comment_save(t_id('c1'))->>'saved')::boolean and (qt_cm_comment_share(t_id('c1'))->>'n')::int = 1
            and (qt_cm_comment_share(t_id('c1'))->>'n')::int = 1, 'الحفظ، والمشاركة تُعدّ مرة لكل حساب');
select t_ok(t_has(qt_cm_csaved(), t_id('c1')) and (select e->>'ptitle' from jsonb_array_elements(qt_cm_csaved()->'items') e limit 1) = 'ضمان عيوب الحيوانات',
            'تعليقاتي المحفوظة بعنوان منشورها');
select t_ok(not (qt_cm_comment_save(t_id('c1'))->>'saved')::boolean, 'وإلغاء الحفظ');
select t_ok(not t_has(qt_cm_csaved(), t_id('c1')), 'فيخرج من المحفوظات');
select t_ok((t_cmt(qt_cm_post(t_id('p1')), t_id('c1'))->'n'->>'like')::int = 1 and (t_cmt(qt_cm_post(t_id('p1')), t_id('c1'))->'n'->>'gift')::int = 1
            and (t_cmt(qt_cm_post(t_id('p1')), t_id('c1'))->'n'->>'share')::int = 1, 'عدادات التعليق في بطاقته');
select t_as('00000000-0000-0000-0000-000000824a01');
select t_ok(t_cmt(qt_cm_post(t_id('p1')), t_id('c1'))->'my'->>'react' = 'like' and (t_cmt(qt_cm_post(t_id('p1')), t_id('c1'))->'my'->>'gift')::boolean,
            'وتفاعلي أنا');
select t_as('00000000-0000-0000-0000-000000824a05');
select t_ok(qt_cm_comment_react(t_id('c1'), 'like')->>'why' = 'google' and qt_cm_comment_gift(t_id('c1'))->>'why' = 'google'
            and qt_cm_comment_create(t_id('p1'), 'من اسم مستعار')->>'why' = 'google', 'الاسم المستعار يقرأ وحده');

-- 4) المرفق في التعليق: سؤال من البنك، أو مادة، أو قرار
select t_as('00000000-0000-0000-0000-000000824a02');
select t_ok((t_keep('c2', qt_cm_comment_create(t_id('p1'), 'هذا سؤال للتدريب', null, 'T824-1'))->>'ok')::boolean
            and (t_keep('c3', qt_cm_comment_create(t_id('p1'), 'النص', null, null, 'law:t_obl:573'))->>'ok')::boolean
            and (t_keep('c4', qt_cm_comment_create(t_id('p1'), 'والقرار', null, null, 'ju:20980101-1-1'))->>'ok')::boolean,
            'التعليق بسؤال وبمادة وبقرار');
select t_ok(qt_cm_comment_create(t_id('p1'), 'سؤال غائب', null, 'T824-404')->>'why' = 'qid'
            and qt_cm_comment_create(t_id('p1'), 'مادة فارغة', null, null, 'law:t_obl:9')->>'why' = 'ref'
            and qt_cm_comment_create(t_id('p1'), 'مرفقان', null, 'T824-1', 'law:t_obl:573')->>'why' = 'bad',
            'المرفق يُتحقق منه، ومرفق واحد');
reset role; set role service_role;
select qt_cm_mod_apply('comment', t_id(k), 'SAFE') from unnest(array['c2', 'c3', 'c4']) k;
reset role; set role authenticated;
select t_as('00000000-0000-0000-0000-000000824a04');
select t_ok(t_cmt(qt_cm_post(t_id('p1')), t_id('c2'))->>'qid' = 'T824-1' and t_cmt(qt_cm_post(t_id('p1')), t_id('c3'))->'ref'->>'label' = 'الفصل 573'
            and t_cmt(qt_cm_post(t_id('p1')), t_id('c4'))->'ref'->>'num' = '1/1', 'والمرفق في بطاقة التعليق من مكتبة الخادم');

-- 5) اقتباس التعليق في منشور
select t_as('00000000-0000-0000-0000-000000824a04');
select t_ok((t_keep('q1', qt_cm_post_create('quote', '', 'تعليق جدير بالنقاش', null, null, null, null, t_id('c1')))->>'ok')::boolean, 'اقتباس تعليق');
select t_ok(qt_cm_post_create('quote', '', 'اقتباسان', null, null, t_id('p1'), null, t_id('c1'))->>'why' = 'bad'
            and qt_cm_post_create('quote', '', 'تعليق غائب', null, null, null, null, 999999999)->>'why' = 'state', 'اقتباس واحد، ولتعليق موجود');
reset role; set role service_role; select qt_cm_mod_apply('post', t_id('q1'), 'SAFE'); reset role; set role authenticated;
select t_as('00000000-0000-0000-0000-000000824a01');
select t_ok(qt_cm_post(t_id('q1'))->'post'->'quote'->>'kind' = 'comment' and (qt_cm_post(t_id('q1'))->'post'->'quote'->>'cid')::bigint = t_id('c1')
            and (qt_cm_post(t_id('q1'))->'post'->'quote'->>'id')::bigint = t_id('p1') and qt_cm_post(t_id('q1'))->'post'->'quote'->>'name' = 'cm824bouchra'
            and qt_cm_post(t_id('q1'))->'post'->'quote'->>'title' = 'ضمان عيوب الحيوانات'
            and (t_cmt(qt_cm_post(t_id('p1')), t_id('c1'))->'n'->>'quote')::int = 1, 'الاقتباس بصاحب التعليق وعنوان منشوره، وعدّاده');

-- 6) منشورات المجموعات في الصفحة العامة، والخاصة دون تفاعل لغير أعضائها
select t_as('00000000-0000-0000-0000-000000824a03');
select t_keep('g1', qt_cm_group_create('حلقة الالتزامات الخاصة', 'مجموعة خاصة للتجربة', 'private'));
select t_keep('g2', qt_cm_group_create('حلقة الالتزامات العامة', 'مجموعة عامة للتجربة', 'public'));
reset role; set role service_role; select qt_cm_mod_apply('group', t_id('g1'), 'SAFE'); select qt_cm_mod_apply('group', t_id('g2'), 'SAFE'); reset role;
set role authenticated;
select t_as('00000000-0000-0000-0000-000000824a03');
select t_keep('gp1', qt_cm_post_create('article', 'ملخص خاص', 'ملخص محاضرة في ضمان العيوب لأعضاء الحلقة.', t_id('g1')));
select t_keep('gp2', qt_cm_post_create('article', 'ملخص عام', 'ملخص محاضرة في ضمان العيوب للجميع.', t_id('g2')));
reset role; set role service_role; select qt_cm_mod_apply('post', t_id('gp1'), 'SAFE'); select qt_cm_mod_apply('post', t_id('gp2'), 'SAFE'); reset role;
set role authenticated;
select t_as('00000000-0000-0000-0000-000000824a03');
select t_ok((t_keep('gc1', qt_cm_comment_create(t_id('gp1'), 'تعليق عضوة في الحلقة'))->>'ok')::boolean, 'العضوة تعلّق');
reset role; set role service_role; select qt_cm_mod_apply('comment', t_id('gc1'), 'SAFE'); reset role; set role authenticated;
select t_as('00000000-0000-0000-0000-000000824a04');
select t_ok(t_has(qt_cm_feed(), t_id('gp1')) and t_has(qt_cm_feed(), t_id('gp2'))
            and t_has(qt_cm_feed('user', '', '', 'new', null, '00000000-0000-0000-0000-000000824a03'), t_id('gp1'))
            and t_has(qt_cm_feed('group', '', '', 'new', t_id('g1')), t_id('gp1')),
            'منشورات المجموعتين في الصفحة العامة وفي ملف صاحبتها وفي المجموعة');
select t_ok(((select e from jsonb_array_elements(qt_cm_feed()->'items') e where (e->>'id')::bigint = t_id('gp1'))->>'lock')::boolean
            and not ((select e from jsonb_array_elements(qt_cm_feed()->'items') e where (e->>'id')::bigint = t_id('gp2'))->>'lock')::boolean
            and (select e from jsonb_array_elements(qt_cm_feed()->'items') e where (e->>'id')::bigint = t_id('gp1'))->>'gvis' = 'private',
            'بطاقة الخاصة مقفلة لغير العضو، والعامة لا');
select t_ok(qt_cm_post(t_id('gp1'))->'post'->>'body' = 'ملخص محاضرة في ضمان العيوب لأعضاء الحلقة.' and (qt_cm_post(t_id('gp1'))->>'locked')::boolean
            and jsonb_array_length(qt_cm_post(t_id('gp1'))->'comments') = 0 and (qt_cm_post(t_id('gp1'))->'post'->'n'->>'comment')::int = 1,
            'يقرأ المنشور كاملاً، ويرى عدد تعليقاته دونها');
select t_ok(qt_cm_comment_create(t_id('gp1'), 'تعليق غير عضو')->>'why' = 'locked' and qt_cm_react(t_id('gp1'), 'like')->>'why' = 'locked'
            and qt_cm_gift(t_id('gp1'))->>'why' = 'locked' and qt_cm_save(t_id('gp1'))->>'why' = 'locked' and qt_cm_share(t_id('gp1'))->>'why' = 'locked'
            and qt_cm_comment_react(t_id('gc1'), 'like')->>'why' = 'locked' and qt_cm_comment_gift(t_id('gc1'))->>'why' = 'locked'
            and qt_cm_comment_save(t_id('gc1'))->>'why' = 'locked'
            and qt_cm_post_create('quote', '', 'اقتباس من الخاصة', null, null, t_id('gp1'))->>'why' = 'private',
            'ولا تعليق ولا تفاعل ولا اقتباس');
select t_ok((qt_cm_report('post', t_id('gp1'), null, 'spam')->>'ok')::boolean, 'لكنه يبلّغ عنه');
select t_ok((qt_cm_comment_create(t_id('gp2'), 'تعليق في المجموعة العامة')->>'ok')::boolean and (qt_cm_react(t_id('gp2'), 'like')->>'ok')::boolean,
            'والعامة يتفاعل معها كل أحد');
select t_ok(not (qt_cm_group(t_id('g1'))->>'see')::boolean and (qt_cm_group(t_id('g1'))->>'read')::boolean
            and not (qt_cm_group(t_id('g1'))->>'act')::boolean and jsonb_array_length(qt_cm_group(t_id('g1'))->'members') = 0,
            'صفحة المجموعة الخاصة: منشوراتها تُقرأ، وأعضاؤها لأعضائها');
select t_as('00000000-0000-0000-0000-000000824a03');
select t_ok(not (qt_cm_post(t_id('gp1'))->>'locked')::boolean and jsonb_array_length(qt_cm_post(t_id('gp1'))->'comments') = 1
            and not (qt_cm_post(t_id('gp1'))->'post'->>'lock')::boolean
            and qt_cm_post_create('quote', '', 'اقتباس تعليق الخاصة', null, null, null, null, t_id('gc1'))->>'why' = 'private',
            'والعضوة ترى التعليقات، ولا يُقتبس تعليق الخاصة خارجها');

-- 7) الحذف: التعليق بردوده وبلاغاتها، والاقتباس «لم يعد متاحاً» دون نصه
select t_as('00000000-0000-0000-0000-000000824a04');
select qt_cm_report('comment', t_id('r1'), null, 'spam');
select t_as('00000000-0000-0000-0000-000000824a02');
select t_ok((qt_cm_comment_delete(t_id('c1'))->>'ok')::boolean, 'صاحبة التعليق تحذفه');
reset role;
select t_ok(not exists (select 1 from qt_cm_comments where id in (t_id('c1'), t_id('r1'), t_id('r2')))
            and not exists (select 1 from qt_cm_reports where target_kind = 'comment' and target_id = t_id('r1'))
            and (select comments_count from qt_cm_posts where id = t_id('p1')) = 3
            and (select quote_snapshot from qt_cm_posts where id = t_id('q1')) is null and (select quoted_comment_id from qt_cm_posts where id = t_id('q1')) is null,
            'حُذف بردّيه وبلاغهما، ونقص العدّاد، ومُحي نص الاقتباس');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000824a01');
select t_ok(not (qt_cm_post(t_id('q1'))->'post'->'quote'->>'ok')::boolean, 'الاقتباس: لم يعد متاحاً');

-- 7ب) المؤلف يحذف تعليقاً له رد مُبلَّغ عنه: يُحذف الرد معه، ويُغلق بلاغه (لا يبقى مفتوحاً دون هدف في لوحة الإشراف)
select t_as('00000000-0000-0000-0000-000000824a02');
select t_keep('ca', qt_cm_comment_create(t_id('p1'), 'تعليق سيحذفه المؤلف لأنه خارج الموضوع تماماً.'));
reset role; set role service_role; select qt_cm_mod_apply('comment', t_id('ca'), 'SAFE'); reset role; set role authenticated;
select t_as('00000000-0000-0000-0000-000000824a03');
select t_keep('ra', qt_cm_comment_create(t_id('p1'), 'رد على التعليق الخارج عن الموضوع.', t_id('ca')));
reset role; set role service_role; select qt_cm_mod_apply('comment', t_id('ra'), 'SAFE'); reset role; set role authenticated;
select t_as('00000000-0000-0000-0000-000000824a04');
select t_ok((qt_cm_report('comment', t_id('ra'), null, 'spam')->>'ok')::boolean, 'بلاغ عن الرد');
reset role; set role service_role;
select t_ok((qt_cm_admin_act('delete', 'comment', t_id('ca'))->>'ok')::boolean, 'المؤلف يحذف التعليق');
reset role;
select t_ok(not exists (select 1 from qt_cm_comments where id in (t_id('ca'), t_id('ra')))
            and (select status from qt_cm_reports where target_kind = 'comment' and target_id = t_id('ra')) = 'actioned'
            and (select comments_count from qt_cm_posts where id = t_id('p1')) = 3,
            'يُحذف رده معه، ويُغلق بلاغ الرد ولا يبقى مفتوحاً دون هدف، والعدّاد كما كان');
set role authenticated;

-- 8) حذف بيانات المجتمع: تفاعلات التعليقات وحفظها ومشاركاتها تُمحى، والهدية تبقى في العدّاد دون اسم مرسلها
select t_as('00000000-0000-0000-0000-000000824a04');
select qt_cm_comment_react(t_id('c3'), 'like'); select qt_cm_comment_save(t_id('c3')); select qt_cm_comment_share(t_id('c3')); select qt_cm_comment_gift(t_id('c3'));
reset role;
select t_ok((select likes_count + saves_count + shares_count + ai_tokens_received from qt_cm_comments where id = t_id('c3')) = 4, 'قبل الحذف');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000824a04');
select qt_cm_forget();
reset role;
select t_ok((select likes_count + saves_count + shares_count from qt_cm_comments where id = t_id('c3')) = 0
            and (select ai_tokens_received from qt_cm_comments where id = t_id('c3')) = 1
            and exists (select 1 from qt_cm_cgifts where comment_id = t_id('c3') and sender is null)
            and not exists (select 1 from qt_cm_creactions where uid = '00000000-0000-0000-0000-000000824a04'),
            'بعد الحذف');

-- 9) الصلاحيات
select t_ok(has_function_privilege('authenticated', 'public.qt_avatar_set(text,bigint)', 'execute')
            and has_function_privilege('authenticated', 'public.qt_cm_comment_create(bigint,text,bigint,text,text)', 'execute')
            and has_function_privilege('authenticated', 'public.qt_cm_comment_react(bigint,text)', 'execute')
            and has_function_privilege('authenticated', 'public.qt_cm_comment_gift(bigint)', 'execute')
            and has_function_privilege('authenticated', 'public.qt_cm_comment_save(bigint)', 'execute')
            and has_function_privilege('authenticated', 'public.qt_cm_comment_share(bigint)', 'execute')
            and has_function_privilege('authenticated', 'public.qt_cm_csaved(integer)', 'execute')
            and has_function_privilege('authenticated', 'public.qt_cm_post_create(text,text,text,bigint,text,bigint,text,bigint)', 'execute')
            and not has_function_privilege('anon', 'public.qt_cm_comment_create(bigint,text,bigint,text,text)', 'execute')
            and not has_function_privilege('anon', 'public.qt_avatar_set(text,bigint)', 'execute')
            and not has_function_privilege('authenticated', 'public.qt_cm_cj(public.qt_cm_comments,uuid,uuid)', 'execute')
            and not has_function_privilege('authenticated', 'public.qt_cm_pint(public.qt_cm_posts,uuid)', 'execute')
            and not has_function_privilege('authenticated', 'public.qt_cm_cact(bigint,uuid)', 'execute')
            and to_regprocedure('public.qt_cm_comment_create(bigint,text)') is null
            and to_regprocedure('public.qt_cm_post_create(text,text,text,bigint,text,bigint,text)') is null,
            'الدوال: للتطبيق ما يحتاجه، والداخلية مغلقة، والصيغ القديمة محذوفة');
select t_ok(not has_table_privilege('authenticated', 'public.qt_cm_creactions', 'select') and not has_table_privilege('authenticated', 'public.qt_cm_cgifts', 'select')
            and not has_table_privilege('anon', 'public.qt_cm_csaves', 'select') and not has_table_privilege('authenticated', 'public.qt_cm_cshares', 'insert'),
            'الجداول الجديدة مغلقة أمام التطبيق');

-- تنظيف
delete from qt_cm_groups where name like 'حلقة الالتزامات%';
delete from qt_profiles where alias like 'cm824%';
delete from qt_tok_ledger where uid::text like '00000000-0000-0000-0000-000000824a%';
delete from auth.users where id::text like '00000000-0000-0000-0000-000000824a%';
delete from qt_kb where id like 'T824-%'; delete from qt_juris where id like '2098%';
delete from qt_law_articles where slug = 't_obl'; delete from qt_laws where slug = 't_obl';
delete from qt_cm_rate;
drop table if exists auth.identities;
select 'ALL V8.24 CHECKS PASSED' as result;
