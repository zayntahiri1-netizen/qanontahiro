\set ON_ERROR_STOP 1
-- v8.31: البحث بالمعنى (معجم المرادفات qt_syn وqt_expand، وqt_law_hunt بقوائمه المدموجة وجسر البنك، وqt_kb_hunt، والعودة إلى البحث
-- السابق حين لا تواتر)، وعمودا البنك ls وo، وتحدي QCM: أجوبة النسخ القديمة بمواضعها القديمة، وخطط الاستعلام المخصصة، والصلاحيات
create or replace function public.t_ok(c boolean, m text) returns void language plpgsql as $$
begin if c is not true then raise exception 'FAIL: %', m; end if; end $$;
grant execute on function public.t_ok(boolean,text) to anon, authenticated, service_role;
create or replace function public.t_as(p_uid text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', '{"sub":"' || p_uid || '","role":"authenticated"}', false); end $$;
grant execute on function public.t_as(text) to anon, authenticated, service_role;
create table if not exists auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null, provider_id text not null, unique (provider, provider_id));

-- 1) المعجم: صور كاملة (كلمة أو عبارة) بعد التطبيع، بسوابقها، ولا جزء من كلمة
select t_ok((select count(*) from qt_syn) > 1000, 'المعجم محمَّل من هجرته');
select t_ok(strpos(qt_expand('طردني الباطرون بلا سبب، شنو حقي؟'), 'المشغل') > 0
            and strpos(qt_expand('طردني الباطرون بلا سبب، شنو حقي؟'), 'فصل الأجير') > 0, 'الدارجة ← المصطلح: «الباطرون» المشغل و«طردني» فصل الأجير');
select t_ok(strpos(qt_expand('Licenciement ABUSIF'), 'الفصل التعسفي') > 0 and strpos(qt_expand('Garde à vue'), 'الحراسة النظرية') > 0,
            'الفرنسية بحروفها الكبيرة ونبرها');
select t_ok(strpos(qt_expand('ما حكم بالطلاق؟'), 'التطليق') > 0 and strpos(qt_expand('للكراء'), 'المكتري') > 0, 'السوابق: «بالطلاق» و«للكراء»');
select t_ok(qt_expand('الكراءات المتنوعة') = '' and qt_expand('') = '' and qt_expand(null) = '', 'لا يطابق جزء كلمة، ولا شيء لنص فارغ');

-- 2) البنك: ls وo
reset role;
delete from qt_kb where id like 'T831-%';
delete from qt_law_articles where slug = 't_831'; delete from qt_laws where slug = 't_831';
insert into qt_laws (slug, title, word, match, bank, stamp) values ('t_831', 'قانون تجريبي 831', 'المادة', 'قانون تجريبي 831', 'قانون تجريبي 831', 't831');
insert into qt_law_articles (slug, n, ord, label, path, body, stamp) values
  ('t_831', '7', 1, 'المادة 7', null, 'يجب أن يصدر مقرر التخلي في أجل سنتين ابتداء من تاريخ نشر مقرر إعلان المنفعة العامة.', 't831'),
  ('t_831', '7-1', 2, 'المادة 7-1', null, 'تودع نسخة من مقرر التخلي بالمحافظة العقارية داخل أجل ثلاثة أشهر من صدوره.', 't831'),
  ('t_831', '9', 3, 'المادة 9', null, 'تحدد لجنة إدارية مبلغ التعويض المقترح عن نزع الملكية.', 't831');
-- نصوص حشو كي تكون للكلمات ندرة كما في المكتبة الحقيقية (الكلمة التي في أكثر من عُشر النصوص لا تجلب نصاً)
insert into qt_law_articles (slug, n, ord, label, body, stamp)
select 't_831', 'f' || g, 10 + g, 'المادة f' || g, 'يحدد بنص تنظيمي ما يتعلق بتطبيق مقتضيات هذا القانون في الباب ' || g || ' من الكتاب الثاني.', 't831'
  from generate_series(1, 40) g;
select t_ok(qt_kb_load('[{"id":"T831-1","branch":"administrative","difficulty":3,"type":"knowledge","conf":"v","stem":"ما أجل صدور مقرر التخلي بعد إعلان المنفعة العامة؟",
  "options":["سنتان","سنة","ثلاث سنوات","ستة أشهر"],"correct":[0],"explain":"المادة 7.","source":{"law":"قانون تجريبي 831","ref":"المادة 7"},"ls":"t_831"},
 {"id":"T831-2","branch":"administrative","difficulty":3,"type":"knowledge","conf":"v","stem":"أين تودع نسخة مقرر التخلي؟",
  "options":["بالمحافظة العقارية","بالبلدية","بالعمالة","بالبنك"],"correct":[1],"explain":"المادة 1-7.","source":{"law":"قانون تجريبي 831","ref":"المادة 1-7"},
  "ls":"t_831","o":[2,0,1,3]},
 {"id":"T831-3","branch":"administrative","difficulty":3,"type":"knowledge","conf":"v","stem":"سؤال بترتيب فاسد","options":["أ","ب","ج","د"],"correct":[0],
  "explain":"-","source":{"law":"x","ref":"y"},"o":[1,0,2]}]'::jsonb, 't831') = 3, 'التحميل بالعمودين الجديدين');
insert into qt_kb (id, branch, difficulty, type, conf, stem, options, correct, explain, law, ref, stamp)
select 'T831-f' || g, 'civil', 2, 'knowledge', 'v', 'سؤال حشو رقم ' || g || ' عن مقتضيات تنظيمية في الكتاب الثاني', '["أ","ب","ج","د"]'::jsonb, '[0]'::jsonb,
       'تعليل حشو.', 'قانون آخر', 'المادة 1', 't831' from generate_series(1, 30) g;
select t_ok((select ls = 't_831' and o is null from qt_kb where id = 'T831-1') and (select o = '[2,0,1,3]'::jsonb from qt_kb where id = 'T831-2')
            and (select ls is null and o is null from qt_kb where id = 'T831-3'), 'ls وo كما في البنك، والترتيب الفاسد لا يُحفظ');
select t_ok((select array_agg(m order by m) from qt_kb_arts('t_831', 'المادة 7')) = array['7']
            and (select array_agg(m order by m) from qt_kb_arts('t_831', 'المادة 1-7')) = array['7-1']
            and not exists (select 1 from qt_kb_arts(null, 'المادة 7')) and not exists (select 1 from qt_kb_arts('t_831', 'المادة 70')),
            'مواد سؤال البنك: الرقم كما هو، و«1-7» = «7-1»، ولا شيء دون نص');

-- 3) البحث بالمعنى
-- قبل حساب التواتر (لا صف law في qt_tok_stat) تعود qt_law_hunt إلى qt_law_find ثم إلى البحث القديم، فلا ينقطع شيء
delete from qt_tok_stat where what in ('law', 'kb');
set role service_role;
select t_ok((select count(*) from qt_law_hunt('مقرر التخلي', 5)) >= 0, 'دون تواتر: لا خطأ');
reset role;
select qt_tok_df('law'); select qt_tok_df('kb');
insert into qt_syn (k, v) values ('abandon', 'مقرر التخلي'), ('تنازل الادارة', 'مقرر التخلي') on conflict (k) do update set v = excluded.v;
set role service_role;
select t_ok((select bool_or(slug = 't_831' and n = '7') from qt_law_hunt('مقرر التخلي أجل سنتين', 5)), 'كلام مطابق: المادة نفسها');
select t_ok((select bool_or(slug = 't_831' and n = '7') from qt_law_hunt('délai abandon', 5)), 'كلام بلا كلمة من النص: المادة بمرادفاته');
select t_ok((select bool_or(slug = 't_831') from qt_law_hunt('سؤال', 5, null, null, array['مقرر التخلي'])), 'عبارات التحضير وحدها تجد المادة');
select t_ok((select bool_or(slug = 't_831' and n = '7-1') from qt_law_hunt('أين تودع نسخة مقرر التخلي؟', 8)), 'جسر البنك: سؤال قريب يجلب مادته (7-1)');
select t_ok(not exists (select 1 from qt_law_hunt('مقرر التخلي', 5, array['doc'])), 'الحصر في قوانين بأعيانها يبقى حصراً');
select t_ok((select count(*) from qt_law_hunt('مقرر التخلي', 2)) <= 2 and (select count(*) from qt_law_hunt('', 5)) = 0, 'الحد الأعلى، ولا شيء لسؤال فارغ');
select t_ok((select bool_or(id = 'T831-1') from qt_kb_hunt('abandon délai', 5)), 'أسئلة البنك بالمرادفات (qt_kb_hunt)');
select t_ok((select bool_or(id = 'T831-1') from qt_kb_hunt('أجل صدور مقرر التخلي', 5)), 'وبالكلام نفسه');
reset role;
delete from qt_syn where k in ('abandon', 'تنازل الادارة');

-- 4) تحدي QCM: أجوبة النسخة القديمة (دون "v") بالمواضع القديمة تُحوَّل بـ o، وأجوبة الجديدة ("v": 2) كما هي
delete from qt_cm_qcm_challenges where challenger_id::text like '00000000-0000-0000-0000-000000831a%';
delete from qt_profiles where alias like 'p831%';
delete from auth.users where id::text like '00000000-0000-0000-0000-000000831a%';
delete from qt_cm_rate;
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-000000831a01', false), ('00000000-0000-0000-0000-000000831a02', false);
insert into auth.identities (user_id, provider, provider_id)
select ('00000000-0000-0000-0000-000000831a' || s)::uuid, 'google', 'sub-831-' || s from unnest(array['01', '02']) s;
insert into qt_profiles (alias, owner, seed, secret_hash) values ('p831old', '00000000-0000-0000-0000-000000831a01', 31, 'x'),
  ('p831new', '00000000-0000-0000-0000-000000831a02', 32, 'x');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000831a01'); select qt_cm_me('p831old', 31); select qt_cm_eula('2026-12-23');
select t_as('00000000-0000-0000-0000-000000831a02'); select qt_cm_me('p831new', 32); select qt_cm_eula('2026-12-23');
reset role;
insert into qt_cm_qcm_challenges (challenger_id, opponent_id, category, n, question_ids)
values ('00000000-0000-0000-0000-000000831a01', '00000000-0000-0000-0000-000000831a02', 'administrative', 5, array['T831-1', 'T831-2']);
select set_config('qt.ch831', (select id::text from qt_cm_qcm_challenges where challenger_id = '00000000-0000-0000-0000-000000831a01'), false);
set role authenticated;
-- النسخة القديمة: T831-2 صحيحه القديم 0 (o[1] = 0)، وT831-1 بلا o
select t_as('00000000-0000-0000-0000-000000831a01');
select t_ok((qt_cm_ch_submit(current_setting('qt.ch831')::bigint, '[{"id":"T831-1","sel":[0]},{"id":"T831-2","sel":[0]}]'::jsonb, 30)->>'score')::int = 2,
            'النسخة القديمة: الجوابان الصحيحان بمواضعهما القديمة صحيحان');
-- النسخة الجديدة: الموضع الجديد 1 صحيح، وجواب خاطئ في T831-1
select t_as('00000000-0000-0000-0000-000000831a02');
select t_ok((qt_cm_ch_submit(current_setting('qt.ch831')::bigint, '[{"id":"T831-1","sel":[3],"v":2},{"id":"T831-2","sel":[1],"v":2}]'::jsonb, 30)->>'score')::int = 1,
            'النسخة الجديدة: المواضع الجديدة كما هي');
reset role;
select t_ok((select challenger_ans = '[{"id":"T831-1","sel":[0],"v":2},{"id":"T831-2","sel":[1],"v":2}]'::jsonb
                    and opponent_ans = '[{"id":"T831-1","sel":[3],"v":2},{"id":"T831-2","sel":[1],"v":2}]'::jsonb and status = 'completed'
               from qt_cm_qcm_challenges where id = current_setting('qt.ch831')::bigint), 'الأجوبة محفوظة بالمواضع الجديدة');

-- 5) خطط الاستعلام المخصصة، والصلاحيات
select t_ok((select bool_and(coalesce(p.proconfig, '{}') @> array['plan_cache_mode=force_custom_plan'])
               from pg_proc p where p.proname in ('qt_law_find', 'qt_kb_find', 'qt_juris_find', 'qt_doc_find', 'qt_cm_find', 'qt_law_hunt', 'qt_kb_hunt')
                and p.pronamespace = 'public'::regnamespace), 'دوال البحث بخطط مخصصة لكل سؤال');
select t_ok(not has_function_privilege('anon', 'public.qt_expand(text)', 'execute')
            and not has_function_privilege('authenticated', 'public.qt_law_hunt(text,int,text[],text[],text[])', 'execute')
            and not has_function_privilege('authenticated', 'public.qt_kb_hunt(text,int,text)', 'execute')
            and not has_function_privilege('authenticated', 'public.qt_kb_arts(text,text)', 'execute')
            and has_function_privilege('service_role', 'public.qt_law_hunt(text,int,text[],text[],text[])', 'execute')
            and has_function_privilege('authenticated', 'public.qt_cm_ch_submit(bigint,jsonb,int)', 'execute')
            and not has_function_privilege('anon', 'public.qt_cm_ch_submit(bigint,jsonb,int)', 'execute')
            and not has_table_privilege('authenticated', 'public.qt_syn', 'select'), 'الصلاحيات');
delete from qt_kb where id like 'T831-%';
delete from qt_law_articles where slug = 't_831'; delete from qt_laws where slug = 't_831';
select 'ALL V8.31 CHECKS PASSED';
