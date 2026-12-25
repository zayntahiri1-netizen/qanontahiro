\set ON_ERROR_STOP 1
-- v8.23: البحث الجديد في مصادر TAHIRO AI — المقطِّع (التطبيع، والكلمات الوظيفية، والتجذيع الخفيف، والأزواج)، والمشغّلات، والملء على
-- دفعات وتواتر الكلمات، والرجوع إلى البحث القديم قبل اكتماله، والبحث في القوانين (الحصر والترجيح، والمادة الفارغة لا تأتي، والتحية
-- لا تجلب شيئاً) والبنك (الموثق وحده، ورقم المادة) والقرارات والمكتبة الخاصة (مقطعان من المرجع)، و«مجتمع القانونيين» مصدراً
-- (الصفحة العامة وحدها، ولا المحجوز ولا الموقوف ولا المحظور)، والمشاركة بمرفق (مادة أو قرار، والتحقق منه، وعرضه من مكتبة الخادم)،
-- والصلاحيات
create or replace function public.t_ok(c boolean, m text) returns void language plpgsql as $$
begin if c is not true then raise exception 'FAIL: %', m; end if; end $$;
grant execute on function public.t_ok(boolean,text) to anon, authenticated, service_role;
create or replace function public.t_as(p_uid text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', '{"sub":"' || p_uid || '","role":"authenticated"}', false); end $$;
grant execute on function public.t_as(text) to anon, authenticated, service_role;
create or replace function public.t_keep(k text, j jsonb) returns jsonb language sql as $$ select set_config('qt.' || k, j::text, false)::jsonb $$;
create or replace function public.t_get(k text) returns jsonb language sql as $$ select current_setting('qt.' || k)::jsonb $$;
create or replace function public.t_id(k text) returns bigint language sql as $$ select (current_setting('qt.' || k)::jsonb->>'id')::bigint $$;
grant execute on function public.t_keep(text,jsonb), public.t_get(text), public.t_id(text) to anon, authenticated, service_role;
create table if not exists auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null, provider_id text not null, unique (provider, provider_id));

-- 1) المقطِّع: الصورتان بأداة التعريف ودونها جذع واحد (كان التطبيع قبل مُجذِّع Snowball يفرّقهما)، والسوابق، والكلمات الوظيفية، والأزواج
select t_ok(qt_toks('الحضانة') = qt_toks('حضانة') and qt_toks('حضانة') = array['حضان'], 'الحضانة = حضانة');
select t_ok(qt_toks('المسؤولية') = qt_toks('مسؤولية') and qt_toks('المسؤولية') = array['مسوول'], 'المسؤولية = مسؤولية (والهمزة على الواو)');
select t_ok(qt_toks('والرضا') = array['رضا'] and qt_toks('فالمشغل') = array['مشغل'] and qt_toks('للمحكمة') = array['محكم']
            and qt_toks('بالتعويض') = qt_toks('التعويض'), 'واو العطف وفاؤه وباء الجر ولام الجر مع أداة التعريف');
select t_ok(qt_toks('المشغلين') = qt_toks('المشغل') and qt_toks('الشركات') = qt_toks('الشركة') and qt_toks('القانونية') = qt_toks('القانون')
            and qt_toks('التأمينات') = qt_toks('التأمين') and qt_toks('الحضانة') = array['حضان'], 'لواحق الجمع والنسبة (ولاحقة جمع ثانية لا تأكل الجذع)');
select t_ok(qt_toks('الْعَقْدُ') = qt_toks('العقد') and qt_toks('إبطال') = qt_toks('ابطال') and qt_toks('دعوى') = qt_toks('الدعوى'),
            'التشكيل وصور الألف والألف المقصورة');
select t_ok(qt_toks('وكالة') && qt_toks('الوكالة') and qt_toks('التزامات') && qt_toks('الالتزامات'), 'الواو من الكلمة و«الت» منها: صورتان تلتقيان');
select t_ok('فتر_اختبار' = any (qt_toks('فترة الاختبار')) and 'فصل_تعسف' = any (qt_toks('الفصل التعسفي')), 'أزواج الكلمات المتجاورة');
select t_ok(cardinality(qt_toks('من في على التي يجب أن')) = 0 and not ('واش' = any (qt_toks('واش المشغل')))
            and qt_toks('واش المشغل') @> array['مشغل'], 'الكلمات الوظيفية بالفصحى والدارجة');
select t_ok('65.99' = any (qt_toks('مدونة الشغل 65.99')) and not ('41' = any (qt_toks('المادة 41'))), 'رقم القانون يبقى، والرقم وحده لا');
select t_ok(qt_toks('licenciements abusifs') @> array['licenciement', 'abusif'] and cardinality(qt_toks('le la de des')) = 0, 'اللاتينية');
select t_ok(qt_toks(null) = '{}' and qt_toks('') = '{}' and qt_toks('!!! ؟؟') = '{}', 'النص الفارغ');

-- 2) القوانين: المشغّل يقطّع، والبحث القديم قبل الملء، ثم الجديد
delete from qt_law_articles where slug in ('t_lab', 't_fam'); delete from qt_laws where slug in ('t_lab', 't_fam');
delete from qt_tok_stat;
insert into qt_laws (slug, title, word, match, bank, stamp) values
  ('t_lab', 'مدونة الشغل التجريبية', 'المادة', 'الشغل التجريبيه', 'مدونة الشغل التجريبية', 't823'),
  ('t_fam', 'مدونة الأسرة التجريبية', 'المادة', 'الاسره التجريبيه', 'مدونة الأسرة التجريبية', 't823');
insert into qt_law_articles (slug, n, ord, label, path, body, stamp) values
  ('t_lab', '13', 1, 'المادة 13', 'الباب الأول: فترة الاختبار', 'فترة الاختبار هي الفترة التي يمكن خلالها لأحد الطرفين إنهاء عقد الشغل بإرادته دون أجل إخطار ولا تعويض.', 't823'),
  ('t_lab', '14', 2, 'المادة 14', 'الباب الأول: فترة الاختبار', 'تحدد فترة الاختبار بالنسبة للعقود غير المحددة المدة كما يلي: ثلاثة أشهر بالنسبة للأطر وأشباههم، وشهر ونصف بالنسبة للمستخدمين، وخمسة عشر يوما بالنسبة للعمال.', 't823'),
  ('t_lab', '41', 3, 'المادة 41', null, 'يحق للأجير الذي فصل عن الشغل لسبب يعتبره تعسفيا اللجوء إلى مسطرة الصلح التمهيدي أو إلى المحكمة المختصة للحصول على التعويض عن الفصل التعسفي.', 't823'),
  ('t_fam', '173', 1, 'المادة 173', 'الحضانة', 'من شروط الحاضن: الرشد القانوني لغير الأبوين، والاستقامة والأمانة، والقدرة على تربية المحضون وصيانته ورعايته دينا وصحة وخلقا.', 't823'),
  ('t_fam', '175', 2, 'المادة 175', 'الحضانة', 'زواج الحاضنة الأم لا يسقط حضانتها إذا كان المحضون صغيرا لم يتجاوز سبع سنوات، أو يلحقه ضرر من فراقها.', 't823'),
  ('t_fam', '100', 3, 'المادة 100', null, '', 't823');
insert into qt_law_articles (slug, n, ord, label, body, stamp)
select 't_fam', 'f' || g, 10 + g, 'المادة f' || g, 'يحدد بنص تنظيمي ما يتعلق بتطبيق مقتضيات هذا القانون في الباب ' || g || ' من الكتاب الثاني.', 't823'
  from generate_series(1, 40) g;
select t_ok((select tk from qt_law_articles where slug = 't_lab' and n = '14') @> array['فتر', 'اختبار', 'اطر']
            and (select tb from qt_law_articles where slug = 't_lab' and n = '14') @> array['فتر_اختبار']
            and not exists (select 1 from qt_law_articles a, unnest(a.tk) t where a.slug = 't_lab' and strpos(t, '_') > 0)
            and not exists (select 1 from qt_law_articles a, unnest(a.tb) t where a.slug = 't_lab' and strpos(t, '_') = 0)
            and (select tk from qt_law_articles where slug = 't_fam' and n = '100') = '{}' and (select tb from qt_law_articles where slug = 't_fam' and n = '100') = '{}',
            'المشغّل يقطّع المادة عند التحميل: الكلمات في tk (المفهرس) والأزواج في tb، والمادة الفارغة لا كلمات لها');
update qt_law_articles set body = body || ' ويمكن تجديدها مرة واحدة.' where slug = 't_lab' and n = '14';
select t_ok((select tk from qt_law_articles where slug = 't_lab' and n = '14') @> array['تجديد'], 'وتغيير النص يعيد تقطيعه');
select t_ok(not exists (select 1 from qt_tok_stat where what = 'law') and (select count(*) from qt_law_find('فترة الاختبار', 5)) >= 0,
            'قبل حساب التواتر: البحث القديم مكانه، دون خطأ');
select t_ok((qt_tok_fill('law', 1000)->>'left')::int = 0
            and (qt_tok_fill('status', 0)->'ready'->>'law')::int = (select count(*) from qt_law_articles where body <> ''),
            'الملء (لا شيء بقي) يحسب التواتر، فيُفعَّل البحث الجديد للقوانين');
select t_ok((select f.slug || ':' || f.n from qt_law_find('ما مدة فترة الاختبار بالنسبة للأطر؟', 3, array['t_lab', 't_fam']) f limit 1) = 't_lab:14',
            'البحث الجديد: مادة فترة الاختبار للأطر أولاً');
select t_ok((select f.slug || ':' || f.n from qt_law_find('متى تسقط حضانة الأم بزواجها؟', 3, array['t_lab', 't_fam']) f limit 1) = 't_fam:175',
            '«حضانة» في السؤال تجد «الحضانة» و«حضانتها» في النص');
select t_ok((select f.slug || ':' || f.n from qt_law_find('واش المشغل يقدر يفصل الأجير تعسفيا بلا تعويض', 3, array['t_lab', 't_fam']) f limit 1) = 't_lab:41',
            'وبالدارجة');
select t_ok(not exists (select 1 from qt_law_find('فترة الاختبار', 5, array['t_fam']) f where f.slug = 't_lab'), 'p_slugs حصرٌ');
select t_ok((select f.score from qt_law_find('الفصل التعسفي', 20, array['t_lab', 't_fam'], array['t_lab']) f where f.slug = 't_lab' and f.n = '41')
            > (select f.score from qt_law_find('الفصل التعسفي', 20, array['t_lab', 't_fam']) f where f.slug = 't_lab' and f.n = '41'), 'p_prefer ترجيحٌ');
select t_ok(not exists (select 1 from qt_law_find('مقتضيات هذا القانون', 20) f where f.body = ''), 'المادة الفارغة لا تأتي');
select t_ok((select count(*) from qt_law_find('مرحبا كيف حالك', 5, array['t_lab', 't_fam'])) = 0 and (select count(*) from qt_law_find('', 5)) = 0,
            'التحية والفراغ لا يجلبان شيئاً');

-- 3) البنك والقرارات والمكتبة الخاصة
delete from qt_kb where id like 'T823-%';
insert into qt_kb (id, branch, difficulty, type, conf, stem, options, correct, explain, law, ref, stamp) values
  ('T823-1', 'labour', 1, 'knowledge', 'v', 'ما مدة فترة الاختبار بالنسبة للأطر في العقد غير المحدد المدة؟', '["ثلاثة أشهر","شهر ونصف","خمسة عشر يوما","سنة"]', '[0]', 'المادة 14 تحدد فترة الاختبار للأطر بثلاثة أشهر.', 'مدونة الشغل التجريبية', 'المادة 14', 't823'),
  ('T823-2', 'family', 1, 'knowledge', 'v', 'هل يسقط زواج الحاضنة الأم حضانتها إذا كان المحضون دون سبع سنوات؟', '["نعم","لا","بإذن المحكمة","حسب الأب"]', '[1]', 'المادة 175: لا يسقط زواج الأم حضانتها للصغير دون سبع سنوات.', 'مدونة الأسرة التجريبية', 'المادة 175', 't823'),
  ('T823-3', 'labour', 1, 'knowledge', 'r', 'فترة الاختبار للأطر في سؤال غير موثق', '["أ","ب"]', '[0]', '', 'مدونة الشغل التجريبية', 'المادة 14', 't823');
insert into qt_kb (id, branch, difficulty, type, conf, stem, options, correct, explain, law, ref, stamp)
select 'T823-F' || g, 'admin', 1, 'knowledge', 'v', 'سؤال إداري عام رقم ' || g || ' عن تطبيق المقتضيات التنظيمية', '["أ","ب","ج","د"]', '[0]', 'تعليل عام', 'قانون', 'المادة ' || g, 't823'
  from generate_series(1, 30) g;
delete from qt_juris where id like '2099%';
insert into qt_juris (id, court, num, date, ch, title, principle, body, stamp) values
  ('20990101-1-1', 'محكمة النقض', '1/1', '2099-01-01', 'family', 'حضانة - سقوطها - زواج الأم', 'زواج الحاضنة الأم بغير محرم للمحضون يسقط حضانتها إذا تجاوز المحضون سبع سنوات.', 'وحيث إن المحكمة ردت طلب إسقاط الحضانة...', 't823'),
  ('20990102-2-1', 'محكمة النقض', '2/1', '2099-01-02', 'social', 'فصل تعسفي - تعويض', 'الفصل دون سبب مقبول يخول الأجير التعويض عن الفصل التعسفي.', 'وحيث إن المشغل لم يثبت الخطأ الجسيم...', 't823');
insert into qt_juris (id, court, num, date, ch, title, principle, body, stamp)
select '20990201-' || (100 + g) || '-1', 'محكمة النقض', (100 + g) || '/1', '2099-02-01', 'civil', 'مسطرة - تبليغ', 'التبليغ الصحيح شرط لسريان الأجل رقم ' || g, 'وحيث إن الطاعن لم يبلغ بالحكم...', 't823'
  from generate_series(1, 20) g;
delete from qt_doc where id like 't823%'; delete from qt_doc_src where doc like 't823%';
insert into qt_doc (id, doc, lang, body, stamp) values
  ('t823a-1', 't823a', 'ar', 'يرى بعض الفقه أن سقوط الحضانة بزواج الأم يراعى فيه دائما مصلحة المحضون قبل كل شيء، فلا يسقط الحق إلا بضرر.', 't823'),
  ('t823a-2', 't823a', 'ar', 'وفي الحضانة كذلك يراعى سن المحضون وحاجته إلى أمه، وزواج الحاضنة لا يسقط حضانتها بقوة القانون.', 't823'),
  ('t823a-3', 't823a', 'ar', 'وتستمر الحضانة إلى سن الرشد، وسقوط الحضانة بزواج الأم ليس آلياً متى كان المحضون صغيراً.', 't823'),
  ('t823b-1', 't823b', 'ar', 'فترة الاختبار مرحلة يتعرف فيها المشغل على كفاءة الأجير قبل استقرار عقد الشغل بينهما.', 't823');
insert into qt_doc (id, doc, lang, body, stamp)
select 't823c-' || g, 't823c', 'ar', 'مقطع عام عن تنظيم المرافق والإدارة رقم ' || g || ' لا علاقة له بالسؤال في شيء من موضوعه.', 't823' from generate_series(1, 30) g;
select t_ok((select tb from qt_kb where id = 'T823-1') @> array['فتر_اختبار'] and (select tk from qt_kb where id = 'T823-1') @> array['فتر', 'اختبار']
            and (select tka from qt_juris where id = '20990101-1-1') @> array['حضان']
            and not exists (select 1 from qt_juris where id = '20990102-2-1' and tk @> array['مشغل_لم']) and (select tk from qt_juris where id = '20990102-2-1') @> array['مشغل']
            and not exists (select 1 from information_schema.columns where table_name = 'qt_doc' and column_name = 'tk'),
            'مشغّلا البنك والقرارات (نص القرار دون أزواج، والقاعدة بأزواجها)، والمكتبة الخاصة على فهرسها القديم (لا عمود جديد)');
select t_ok((qt_tok_fill('kb', 500)->>'ready')::boolean and (qt_tok_fill('juris', 500)->>'ready')::boolean and to_regclass('public.qt_law_tdf') is null,
            'تفعيل البنك والقرارات، ولا جداول تواتر (يُعدّ من الفهرس)');
select t_ok(exists (select 1 from qt_kb_find('مدة فترة الاختبار للأطر في العقد غير المحدد المدة', 3, 'labour') k where k.id = 'T823-1')
            and not exists (select 1 from qt_kb_find('فترة الاختبار للأطر', 12, null) k where k.id = 'T823-3'), 'البنك: الموثق وحده');
select t_ok((select k.score from qt_kb_find('فترة الاختبار المادة 14', 3, null) k where k.id = 'T823-1')
            > (select k.score from qt_kb_find('فترة الاختبار', 3, null) k where k.id = 'T823-1'), 'ورقم المادة في السؤال يرجّح سؤالها');
select t_ok(exists (select 1 from qt_juris_find('متى تسقط حضانة الأم إذا تزوجت', 3, 'family') j where j.id = '20990101-1-1')
            and not exists (select 1 from qt_juris_find('متى تسقط حضانة الأم إذا تزوجت', 10, 'social') j where j.id = '20990101-1-1'), 'القرارات، والغرفة حصرٌ');
select qt_doc_prune('t823');
select t_ok((select count(*) from qt_doc_find('ما هي حالات سقوط الحضانة بزواج الأم التي يجب أن تعرف؟', 6) d where d.doc = 't823a') = 2,
            'المكتبة الخاصة: السؤال دون كلماته الوظيفية على الفهرس القديم، ومقطعان على الأكثر من المرجع');
select t_ok((select count(*) from qt_doc_find('مرحبا', 3)) = 0, 'والتحية لا تجلب شيئاً');

-- 4) «مجتمع القانونيين» مصدراً والمشاركة بمرفق
delete from qt_profiles where alias like 'cm823%';
delete from auth.users where id::text like '00000000-0000-0000-0000-000000823a%';
delete from qt_cm_rate;
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-000000823a01', false), ('00000000-0000-0000-0000-000000823a02', false),
  ('00000000-0000-0000-0000-000000823a03', false), ('00000000-0000-0000-0000-000000823a04', true);
insert into auth.identities (user_id, provider, provider_id)
select ('00000000-0000-0000-0000-000000823a' || s)::uuid, 'google', 'sub-823-' || s from unnest(array['01', '02', '03']) s;
insert into qt_profiles (alias, owner, seed, secret_hash) values ('cm823amal', '00000000-0000-0000-0000-000000823a01', 1, 'x'),
  ('cm823bilal', '00000000-0000-0000-0000-000000823a02', 2, 'x'), ('cm823chaimae', '00000000-0000-0000-0000-000000823a03', 3, 'x'),
  ('cm823pseudo', '00000000-0000-0000-0000-000000823a04', 4, 'x');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000823a01'); select qt_cm_me('cm823amal', 1); select qt_cm_eula('2026-12-23');
select t_as('00000000-0000-0000-0000-000000823a02'); select qt_cm_me('cm823bilal', 2); select qt_cm_eula('2026-12-23');
select t_as('00000000-0000-0000-0000-000000823a03'); select qt_cm_me('cm823chaimae', 3); select qt_cm_eula('2026-12-23');
-- المشاركة: مادة من النصوص، وقرار، والتحقق منهما
select t_as('00000000-0000-0000-0000-000000823a01');
select t_ok((t_keep('s1', qt_cm_post_create('discussion', 'فترة الاختبار للأطر', 'هل تجدد؟', null, null, null, 'law:t_lab:14'))->>'ok')::boolean,
            'نشر مادة من النصوص مع تعليق قصير');
select t_ok((t_keep('s2', qt_cm_post_create('discussion', '', 'قرار مهم في سقوط الحضانة بزواج الأم يستحق النقاش.', null, null, null, 'ju:20990101-1-1'))->>'ok')::boolean,
            'ونشر قرار لمحكمة النقض');
select t_ok(qt_cm_post_create('discussion', '', 'تعليق يكفي طوله', null, null, null, 'law:t_lab:9999')->>'why' = 'ref'
            and qt_cm_post_create('discussion', '', 'تعليق يكفي طوله', null, null, null, 'law:t_fam:100')->>'why' = 'ref'
            and qt_cm_post_create('discussion', '', 'تعليق يكفي طوله', null, null, null, 'ju:20990101-9-9')->>'why' = 'ref'
            and qt_cm_post_create('discussion', '', 'تعليق يكفي طوله', null, null, null, 'http://x.ma')->>'why' = 'ref'
            and qt_cm_post_create('qcm', '', 'تعليق يكفي طوله', null, 'T823-1', null, 'law:t_lab:14')->>'why' = 'bad'
            and qt_cm_post_create('discussion', '', 'قص')->>'why' = 'len',
            'المرفق يُتحقق منه في مكتبة الخادم (لا مادة فارغة ولا غائبة)، ومرفق واحد، والنص القصير دون مرفق مرفوض كما كان');
select t_ok(qt_cm_post(t_id('s1'))->'post'->'ref'->>'label' = 'المادة 14' and qt_cm_post(t_id('s1'))->'post'->'ref'->>'law' = 'مدونة الشغل التجريبية'
            and position('ثلاثة أشهر بالنسبة للأطر' in qt_cm_post(t_id('s1'))->'post'->'ref'->>'ex') > 0
            and qt_cm_post(t_id('s2'))->'post'->'ref'->>'num' = '1/1' and qt_cm_post(t_id('s2'))->'post'->'ref'->>'k' = 'ju',
            'المرفق في المنشور من مكتبة الخادم نفسها');
reset role;
select t_ok((select ref_kind || ':' || ref_id from qt_cm_posts where id = t_id('s1')) = 'law:t_lab:14'
            and (select ref_kind || ':' || ref_id from qt_cm_posts where id = t_id('s2')) = 'ju:20990101-1-1', 'يُحفظ نوعه ومعرّفه وحدهما');
update qt_cm_posts set status = 'published', published_at = now() where id in (t_id('s1'), t_id('s2'));
-- منشورات للبحث: عامة منشورة، وفي مجموعة، وقيد المراجعة، ومن موقوف
insert into qt_cm_groups (owner_id, name, name_norm, visibility, status) values ('00000000-0000-0000-0000-000000823a02', 'مجموعة اختبار 823', 'مجموعه اختبار 823', 'private', 'active');
insert into qt_cm_posts (uid, group_id, category, title, body, status, published_at)
values ('00000000-0000-0000-0000-000000823a02', null, 'article', 'التعويض عن الفصل التعسفي', 'التعويض عن الفصل التعسفي يحسب بحسب الأقدمية، ويحق للأجير اللجوء إلى الصلح التمهيدي قبل المحكمة.', 'published', now()),
       ('00000000-0000-0000-0000-000000823a02', (select id from qt_cm_groups where name = 'مجموعة اختبار 823'), 'article', 'الفصل التعسفي في المجموعة', 'التعويض عن الفصل التعسفي في نقاش داخل مجموعة خاصة.', 'published', now()),
       ('00000000-0000-0000-0000-000000823a02', null, 'article', 'الفصل التعسفي قيد المراجعة', 'التعويض عن الفصل التعسفي منشور لم يُراجع بعد.', 'pending_review', null),
       ('00000000-0000-0000-0000-000000823a03', null, 'article', 'الفصل التعسفي من موقوف', 'التعويض عن الفصل التعسفي من حساب سيوقف.', 'published', now());
update qt_cm_users set is_banned = true where uid = '00000000-0000-0000-0000-000000823a03';
select t_ok((select tk from qt_cm_posts where title = 'التعويض عن الفصل التعسفي') @> array['فصل_تعسف'], 'كلمات المنشور عند نشره');
select t_ok((select count(*) from qt_cm_find('التعويض عن الفصل التعسفي', null, 5) c where c.title like '%الفصل التعسفي%') = 1
            and (select c.name from qt_cm_find('التعويض عن الفصل التعسفي', null, 5) c where c.title = 'التعويض عن الفصل التعسفي') = 'cm823bilal',
            'المصدر: المنشور في الصفحة العامة وحده (لا المجموعة، ولا قيد المراجعة، ولا الموقوف)، باسم صاحبه');
select t_ok((select c.ref_kind || ':' || c.ref_id from qt_cm_find('فترة الاختبار للأطر هل تجدد', null, 3) c limit 1) = 'law:t_lab:14',
            'ومنشور المشاركة بمرفقه');
insert into qt_cm_blocks (blocker, blocked) values ('00000000-0000-0000-0000-000000823a01', '00000000-0000-0000-0000-000000823a02');
select t_ok((select count(*) from qt_cm_find('التعويض عن الفصل التعسفي', '00000000-0000-0000-0000-000000823a01', 5) c where c.name = 'cm823bilal') = 0
            and (select count(*) from qt_cm_find('التعويض عن الفصل التعسفي', '00000000-0000-0000-0000-000000823a04', 5) c where c.name = 'cm823bilal') = 1,
            'ولا منشور بين السائل وصاحبه حظر');
select t_ok((select count(*) from qt_cm_find('مرحبا', null, 3) c where c.name <> 'فريق قانون تاهيرو') = 0, 'والتحية لا تجلب شيئاً (سوى منشور الترحيب الرسمي، v8.25)');
select t_ok((qt_tok_fill('cm', 100)->>'left')::int = 0 and (qt_tok_fill('status', 0)->>'cm')::int = 0, 'المنشورات لا يبقى منها ما لم يُقطَّع');

-- 5) الصلاحيات: البحث والتقطيع والملء للخادم وحده، والنشر بمرفق لحساب مسجّل، ولا بقاء للتوقيع القديم
select t_ok(not has_function_privilege('anon', 'public.qt_law_find(text,integer,text[],text[])', 'execute')
            and not has_function_privilege('authenticated', 'public.qt_law_find(text,integer,text[],text[])', 'execute')
            and not has_function_privilege('authenticated', 'public.qt_cm_find(text,uuid,integer)', 'execute')
            and not has_function_privilege('authenticated', 'public.qt_tok_fill(text,integer)', 'execute')
            and not has_function_privilege('authenticated', 'public.qt_toks(text,boolean)', 'execute')
            and has_function_privilege('service_role', 'public.qt_law_find(text,integer,text[],text[])', 'execute')
            and has_function_privilege('service_role', 'public.qt_cm_find(text,uuid,integer)', 'execute')
            and has_function_privilege('service_role', 'public.qt_tok_fill(text,integer)', 'execute')
            and has_function_privilege('authenticated', 'public.qt_cm_post_create(text,text,text,bigint,text,bigint,text,bigint)', 'execute')
            and not has_function_privilege('anon', 'public.qt_cm_post_create(text,text,text,bigint,text,bigint,text,bigint)', 'execute')
            and to_regprocedure('public.qt_cm_post_create(text,text,text,bigint,text,bigint)') is null,
            'الصلاحيات');
select t_ok(not has_table_privilege('authenticated', 'public.qt_tok_stat', 'select') and not has_table_privilege('anon', 'public.qt_tok_stat', 'select'),
            'جدول حجم المصادر مغلق أمام التطبيق');
-- الأعمدة الجديدة لا تصل إلى العميل في المنشور (لا tk)
select t_ok((select qt_cm_pj(p, '00000000-0000-0000-0000-000000823a02', false) from qt_cm_posts p where id = t_id('s1')) ? 'ref'
            and not ((select qt_cm_pj(p, '00000000-0000-0000-0000-000000823a02', false) from qt_cm_posts p where id = t_id('s1')) ? 'tk'),
            'المنشور يحمل مرفقه دون كلماته');

-- تنظيف
delete from qt_cm_blocks where blocker::text like '00000000-0000-0000-0000-000000823a%';
delete from qt_cm_groups where name = 'مجموعة اختبار 823';
delete from qt_profiles where alias like 'cm823%';
delete from auth.users where id::text like '00000000-0000-0000-0000-000000823a%';
delete from qt_kb where id like 'T823-%'; delete from qt_juris where id like '2099%'; delete from qt_doc where id like 't823%';
delete from qt_law_articles where slug in ('t_lab', 't_fam'); delete from qt_laws where slug in ('t_lab', 't_fam');
delete from qt_tok_stat;
delete from qt_cm_rate;
drop table if exists auth.identities;
select 'ALL V8.23 CHECKS PASSED' as result;
