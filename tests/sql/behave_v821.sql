\set ON_ERROR_STOP 1
-- v8.21: «مجتمع القانونيين» — الطبقة الأولى للإشراف (مصطلحات القانون الجنائي وأرقام النصوص تمر، والسب والإعلان والاستشارة
-- والإحالة إلى المراجعة، والروابط والهواتف والبريد ترفض)، والأسماء (لا جهة رسمية ولا مهنة)، والاسم المستعار للقراءة وحده،
-- وموافقة القواعد، والنشر والفحص بالذكاء الاصطناعي والمخالفات والإيقاف التلقائي ورفعه، والتفاعل والتعليقات والهدايا والمتابعة
-- والأصدقاء والحظر من الطرفين والبلاغات (ولا يُخفي الاسم المستعار وحده) والاقتباس والمجموعات العامة والخاصة وأدوارها
-- وتحدي QCM بتصحيح الخادم، والحفظ والمشاركة، ولوحة المؤلف، وبصمة الإيقاف بعد حذف الحساب، والحذف ونقل الملكية، والصلاحيات
create or replace function public.t_ok(c boolean, m text) returns void language plpgsql as $$
begin if c is not true then raise exception 'FAIL: %', m; end if; end $$;
grant execute on function public.t_ok(boolean,text) to anon, authenticated, service_role;
create or replace function public.t_as(p_uid text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', '{"sub":"' || p_uid || '","role":"authenticated"}', false); end $$;
grant execute on function public.t_as(text) to anon, authenticated, service_role;
create or replace function public.t_keep(k text, j jsonb) returns jsonb language sql as $$ select set_config('qt.' || k, j::text, false)::jsonb $$;
create or replace function public.t_get(k text) returns jsonb language sql as $$ select current_setting('qt.' || k)::jsonb $$;
create or replace function public.t_id(k text) returns bigint language sql as $$ select (current_setting('qt.' || k)::jsonb->>'id')::bigint $$;
create or replace function public.t_has(j jsonb, p_id bigint) returns boolean language sql as $$
  select exists (select 1 from jsonb_array_elements(coalesce(j->'items', '[]'::jsonb)) e where (e->>'id')::bigint = p_id) $$;
create or replace function public.t_card(j jsonb, p_id bigint) returns jsonb language sql as $$
  select e from jsonb_array_elements(coalesce(j->'items', '[]'::jsonb)) e where (e->>'id')::bigint = p_id limit 1 $$;
grant execute on function public.t_keep(text,jsonb), public.t_get(text), public.t_id(text), public.t_has(jsonb,bigint), public.t_card(jsonb,bigint)
  to anon, authenticated, service_role;
-- هويات الدخول كما في Supabase (auth.identities): لبصمة الإيقاف
create table if not exists auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null, provider_id text not null, unique (provider, provider_id));
delete from qt_profiles where alias like 'cm821%' or alias = 'المحكمة الإدارية';
delete from qt_tok_wallet where uid::text like '00000000-0000-0000-0000-000000821a%';
delete from qt_tok_ledger where uid::text like '00000000-0000-0000-0000-000000821a%';
delete from auth.users where id::text like '00000000-0000-0000-0000-000000821a%';
delete from qt_cm_ban_keys; delete from qt_cm_rate; delete from qt_cm_moderation_logs;
-- A أمينة، وB بدر، وC شامة، وD إدريس، وE إلياس (المخالفات)، وP الاسم المستعار، وF اسمها المستعار جهة رسمية، وG غيثة،
-- وH حمزة (الإيقاف ثم حذف الحساب) وH2 حسابه الجديد بحساب Google نفسه، وK كريم (الحد اليومي)، وM منى (المبلِّغة الثالثة)
insert into auth.users(id, is_anonymous) values
  ('00000000-0000-0000-0000-000000821a01', false), ('00000000-0000-0000-0000-000000821a02', false),
  ('00000000-0000-0000-0000-000000821a03', false), ('00000000-0000-0000-0000-000000821a04', false),
  ('00000000-0000-0000-0000-000000821a05', false), ('00000000-0000-0000-0000-000000821a06', true),
  ('00000000-0000-0000-0000-000000821a07', false), ('00000000-0000-0000-0000-000000821a08', false),
  ('00000000-0000-0000-0000-000000821a09', false), ('00000000-0000-0000-0000-000000821a0b', false),
  ('00000000-0000-0000-0000-000000821a0c', false);
insert into auth.identities(user_id, provider, provider_id)
select ('00000000-0000-0000-0000-000000821a' || s)::uuid, 'google', 'sub-821-' || s from unnest(array['01','02','03','04','05','07','08','09','0b','0c']) s;
insert into qt_profiles(alias, owner, seed, secret_hash) values
  ('cm821amina', '00000000-0000-0000-0000-000000821a01', 1, 'x'), ('cm821badr', '00000000-0000-0000-0000-000000821a02', 2, 'x'),
  ('cm821chama', '00000000-0000-0000-0000-000000821a03', 3, 'x'), ('cm821driss', '00000000-0000-0000-0000-000000821a04', 4, 'x'),
  ('cm821elias', '00000000-0000-0000-0000-000000821a05', 5, 'x'), ('cm821pseudo', '00000000-0000-0000-0000-000000821a06', 6, 'x'),
  ('المحكمة الإدارية', '00000000-0000-0000-0000-000000821a07', 7, 'x'), ('cm821ghita', '00000000-0000-0000-0000-000000821a08', 8, 'x'),
  ('cm821hamza', '00000000-0000-0000-0000-000000821a09', 9, 'x'), ('cm821karim', '00000000-0000-0000-0000-000000821a0b', 11, 'x'),
  ('cm821mona', '00000000-0000-0000-0000-000000821a0c', 12, 'x');
select qt_tok_open(('00000000-0000-0000-0000-000000821a' || s)::uuid) from unnest(array['01','02','03','04','05','07','0b','0c']) s;
-- بنك تجريبي: 12 سؤالاً موثقاً في الالتزامات (الفردية جوابها [0]، والزوجية [1,2])، وثلاثة غير موثقة لا تدخل التحدي
delete from qt_kb where id like 'T821-%';
insert into qt_kb (id, branch, difficulty, type, conf, stem, options, correct, explain, law, ref, stamp)
select 'T821-' || lpad(g::text, 2, '0'), 'obligations', 1, 'knowledge', 'v', 'سؤال تجريبي ' || g, '["أ","ب","ج","د"]'::jsonb,
       case when g % 2 = 1 then '[0]'::jsonb else '[1,2]'::jsonb end, 'تعليل', 'ق.ل.ع', 'الفصل ' || g, 't821'
  from generate_series(1, 12) g
union all
select 'T821-R' || g, 't821raw', 1, 'knowledge', 'r', 'سؤال غير موثق ' || g, '["أ","ب"]'::jsonb, '[0]'::jsonb, '', '', '', 't821'
  from generate_series(1, 3) g;

-- 1) الطبقة الأولى: التطبيع، وما يمر وما يُراجع وما يُرفض
select t_ok(qt_cm_norm('حماااار   fuuuuck') = 'حمار fuck' and qt_cm_norm('الْقَانُونُ المدنيّ') = 'القانون المدني' and qt_cm_norm('الجنائيّة') = 'الجناييه'
            and qt_cm_wnorm('Contactez-MOI') = 'contactez moi', 'normalisation: stretched letters, spaces, diacritics; stored phrases as plain words');
select t_ok((select bool_and(qt_cm_l1(t)->>'act' = 'ok') from (values
  ('جريمة القتل العمد مع سبق الإصرار والترصد وعقوبتها الإعدام وفق الفصل 393'),
  ('أركان جريمة الاغتصاب وهتك العرض بالعنف في القانون الجنائي المغربي'),
  ('الفرق بين النصب والاحتيال وخيانة الأمانة والسرقة الموصوفة'),
  ('جريمة الرشوة واستغلال النفوذ والاتجار في المخدرات وغسل الأموال'),
  ('الدعارة والبغاء والفساد في مجموعة القانون الجنائي والعقوبات المقررة لها'),
  ('حجية رسائل الواتساب في الإثبات الجنائي'), ('نسب ولد الزنا في مدونة الأسرة'), ('لعن الله الراشي والمرتشي'),
  ('العرض الخاص والعرض العام في تكوين العقد'), ('الخصم في الدعوى وتخفيض العقوبة وأتعاب المحامي'),
  ('يتقاضى المحامي المعين في إطار المساعدة القضائية أتعاباً رمزية، وله المطالبة بأتعاب مناسبة'),
  ('هل يصح التبليغ إلى رقم الواتساب فقط؟ وخصم الأجر عن أيام الإضراب، والمطالب بالحق المدني خصم خاص'),
  ('Le contrat de vente et les intérêts de retard'), ('referral to the court and affiliate company'),
  ('المدعو XXX ضد شركة YYY')) x(t)), 'L1: academic criminal-law terms and legal topics that share words with abuse pass');
select t_ok((select bool_and(qt_cm_l1(t)->>'act' = 'ok') from (values
  ('غرامة من 1.200 إلى 5.000 درهم وفق القانون 103.13 والمرسوم 2.17.618'), ('الظهير الشريف رقم 1.58.250'),
  ('صدر بالجريدة الرسمية عدد 7533 بتاريخ 06/12/2026'), ('Loi n° 31.08 et décret 2.17.618'), ('cf. art.12.Il faut'),
  ('النصاب القانوني 1/3 و2/3'), ('==============================')) x(t)), 'L1: legal numbers, dates, references and separators pass');
select t_ok(qt_cm_l1('اقرأ على www.site.ma')->>'why' = 'link' and qt_cm_l1('bit.ly/x1')->>'why' = 'link' and qt_cm_l1('https://a.b')->>'why' = 'link'
            and qt_cm_l1('see example.org/page')->>'why' = 'link' and qt_cm_l1('t.me/law_ma')->>'why' = 'link',
            'L1: links, shorteners and domains are refused');
select t_ok(qt_cm_l1('example.com?ref=12')->>'why' = 'referral' and qt_cm_l1('site.ma/?utm_source=fb')->>'why' = 'referral'
            and qt_cm_l1('رابط ?aff=99')->>'why' = 'referral' and qt_cm_l1('x tag=abc')->>'why' = 'referral', 'L1: referral parameters are refused');
select t_ok(qt_cm_l1('اتصل 0612345678')->>'why' = 'phone' and qt_cm_l1('٠٦١٢٣٤٥٦٧٨')->>'why' = 'phone' and qt_cm_l1('+212 612 345 678')->>'why' = 'phone'
            and qt_cm_l1('06 12 34 56 78')->>'why' = 'phone' and qt_cm_l1('06.12.34.56.78')->>'why' = 'phone',
            'L1: phone numbers, in Latin or Arabic digits, are refused');
select t_ok(qt_cm_l1('راسلني على a.b@gmail.com')->>'why' = 'email' and qt_cm_l1('تابعوني @law_ma')->>'why' = 'handle',
            'L1: e-mail addresses and account handles are refused');
select t_ok(qt_cm_l1('يا حماااار')->>'why' = 'insult' and qt_cm_l1('والقحبة')->>'why' = 'sexual' and qt_cm_l1('ZAMEL')->>'why' = 'insult'
            and qt_cm_l1('fuuuuck you')->>'why' = 'insult', 'L1: insults, with stretched letters, prefixes or Latin Darija, go to review');
select t_ok(qt_cm_l1('تواصل معي للاتفاق')->>'why' = 'ad' and qt_cm_l1('contactez-moi vite')->>'why' = 'ad'
            and qt_cm_l1('بغيت محامي مزيان فطنجة')->>'why' = 'consult' and qt_cm_l1('عندي قضية مع الجار')->>'why' = 'consult'
            and qt_cm_l1('رمز دعوتي K7MQ3P')->>'why' = 'referral', 'L1: ads, consultation requests and referral codes go to review');
select t_ok(qt_cm_l1('دروس الدعم، راسلني على الواتساب')->>'why' = 'ad' and qt_cm_l1('استفيدوا من خصم 30%')->>'why' = 'ad'
            and qt_cm_l1('كود خصم LAW30')->>'why' = 'referral' and qt_cm_l1('WhatsApp me')->>'why' = 'ad' and qt_cm_l1('الواتساب ديالي فالبروفايل')->>'why' = 'ad',
            'L1: explicit WhatsApp, discount and coupon promotion goes to review');

-- 2) الأسماء الظاهرة
select t_ok(qt_cm_name_err('المحكمة الإدارية', null) = 'official' and qt_cm_name_err('وكيل الملك', null) = 'official'
            and qt_cm_name_err('النيابة العامة', null) = 'official' and qt_cm_name_err('وزارة العدل', null) = 'official'
            and qt_cm_name_err('Admin', null) = 'official' and qt_cm_name_err('Tahiro Support', null) = 'official'
            and qt_cm_name_err('المحامي أحمد', null) = 'official' and qt_cm_name_err('مشرف', null) = 'official'
            and qt_cm_name_err('Juge Ali', null) = 'official' and qt_cm_name_err('هيئة المحامين', null) = 'official',
            'names: courts, ministries, prosecutors, the app, moderators, bodies and professions are refused');
select t_ok(qt_cm_name_err('a', null) = 'len' and qt_cm_name_err(repeat('ب', 31), null) = 'len' and qt_cm_name_err('أحمد<b>', null) = 'chars'
            and qt_cm_name_err('ahmed.com', null) = 'bad' and qt_cm_name_err('يا حمار', null) = 'bad', 'names: length, characters, links and insults');
select t_ok(qt_cm_name_err('أحمد الطالب', null) is null and qt_cm_name_err('Fatima Zahra', null) is null and qt_cm_name_err('سلمى-ب', null) is null,
            'names: ordinary names pass');

-- 3) الاسم المستعار: يقرأ، ولا يكتب
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a06');
select t_ok(qt_cm_me('cm821pseudo', 6)->>'auth' = 'pseudonym' and jsonb_typeof(qt_cm_me('cm821pseudo', 6)->'profile') = 'null'
            and jsonb_typeof(qt_cm_me('cm821pseudo', 6)->'need') = 'null', 'pseudonym: no community profile is created');
select t_ok(qt_cm_post_create('article', '', 'نص أكاديمي طويل بما يكفي للنشر')->>'why' = 'google'
            and qt_cm_comment_create(1, 'تعليق')->>'why' = 'google' and qt_cm_react(1, 'like')->>'why' = 'google'
            and qt_cm_gift(1)->>'why' = 'google' and qt_cm_follow('00000000-0000-0000-0000-000000821a01')->>'why' = 'google'
            and qt_cm_friend('00000000-0000-0000-0000-000000821a01', 'request')->>'why' = 'google'
            and qt_cm_group_create('مجموعة للقراءة', '', 'public')->>'why' = 'google' and qt_cm_group_join(1)->>'why' = 'google'
            and qt_cm_ch_create('00000000-0000-0000-0000-000000821a01', 'obligations', 5)->>'why' = 'google'
            and qt_cm_save(1)->>'why' = 'google' and qt_cm_share(1)->>'why' = 'google' and qt_cm_eula('2026-12-23')->>'why' = 'google'
            and qt_cm_profile_set('اسم جديد', '')->>'why' = 'google', 'pseudonym: posting, commenting, reacting, gifts, follows, friends, groups, challenges, saves and shares all need Google');
select t_ok((qt_cm_feed()->>'ok')::boolean and (qt_cm_groups()->>'ok')::boolean, 'pseudonym: reads the feed and the groups');

-- 4) حساب Google: الملف من الاسم المستعار، والقواعد، والاسم والصفة
select t_as('00000000-0000-0000-0000-000000821a01');
select t_ok(qt_cm_me('cm821amina', 1)->'profile'->>'name' = 'cm821amina' and qt_cm_me()->>'auth' = 'google'
            and not (qt_cm_me()->'profile'->>'eula')::boolean and (qt_cm_me()->>'bal')::int = 1000,
            'Google: the profile is created from the alias the device owns; the rules not yet accepted; the balance shown');
select t_ok(qt_cm_post_create('article', '', 'نص أكاديمي طويل بما يكفي للنشر')->>'why' = 'eula', 'no post before the community rules are accepted');
select t_ok(qt_cm_eula('2026-01-01')->>'why' = 'version', 'the rules: the current version only');
select t_ok((qt_cm_eula('2026-12-23')->>'ok')::boolean, 'accepted');
select t_ok((qt_cm_me()->'profile'->>'eula')::boolean, 'and remembered');
select t_ok(qt_cm_profile_set('Admin', 'student')->>'why' = 'official' and qt_cm_profile_set('أمينة', 'judge')->>'why' = 'title',
            'profile: official names and unknown titles are refused');
select t_ok(qt_cm_profile_set('أمينة ٨٢١', 'student', 1)->'profile'->>'ttl' = 'student', 'profile: a new name and the title «student»');
select t_ok(qt_cm_profile_set('أمينة ب', 'student')->>'why' = 'name_wait', 'one new name a day');
select t_ok(qt_cm_profile_set('أمينة ٨٢١', 'researcher')->'profile'->>'ttl' = 'researcher', 'the title changes any time');
select t_as('00000000-0000-0000-0000-000000821a08');
select t_ok(qt_cm_profile_set('CM821KARIM', '')->>'why' = 'taken', 'another user''s alias is not taken as community name');
select t_ok(qt_cm_me('cm821ghita', 8)->'profile'->>'name' = 'cm821ghita', 'G''s own alias');
select t_as('00000000-0000-0000-0000-000000821a07');
select t_ok(qt_cm_me('المحكمة الإدارية', 7)->>'need' = 'official' and jsonb_typeof(qt_cm_me()->'profile') = 'null',
            'an alias that names an official body is not used: the user must pick another');
select t_ok(qt_cm_profile_set('فدوى', 'interested', 7)->'profile'->>'name' = 'فدوى', 'and picks one');
select t_ok(qt_cm_profile_set('أمينة ٨٢١', '')->>'why' = 'taken', 'names are unique');
select qt_cm_eula('2026-12-23');
select t_as('00000000-0000-0000-0000-000000821a02'); select qt_cm_me('cm821badr', 2); select qt_cm_eula('2026-12-23');
select t_as('00000000-0000-0000-0000-000000821a03'); select qt_cm_me('cm821chama', 3); select qt_cm_eula('2026-12-23');
select t_as('00000000-0000-0000-0000-000000821a04'); select qt_cm_me('cm821driss', 4); select qt_cm_eula('2026-12-23');
select t_as('00000000-0000-0000-0000-000000821a05'); select qt_cm_me('cm821elias', 5); select qt_cm_eula('2026-12-23');
select t_as('00000000-0000-0000-0000-000000821a0b'); select qt_cm_me('cm821karim', 11); select qt_cm_eula('2026-12-23');
select t_as('00000000-0000-0000-0000-000000821a0c'); select qt_cm_me('cm821mona', 12);
select t_ok(qt_cm_comment_create(1, 'تعليق')->>'why' = 'eula', 'no comment before the rules either');

-- 5) النشر: الطبقة الأولى في الحال، ثم الذكاء الاصطناعي
select t_as('00000000-0000-0000-0000-000000821a01');
select t_ok(t_keep('p1', qt_cm_post_create('article', 'أركان جريمة القتل العمد',
  'يقوم القتل العمد على ركن مادي هو إزهاق روح إنسان حي وركن معنوي هو نية القتل، ويعاقب عليه الفصل 392 من مجموعة القانون الجنائي، وتشدد العقوبة مع سبق الإصرار أو الترصد (الفصل 393).'))->>'status' = 'checking',
  'A posts an article on murder: accepted, waiting for the AI check');
select t_ok(qt_cm_post_create('discussion', '', 'للمزيد زوروا www.example.ma')->>'why' = 'link'
            and qt_cm_post_create('discussion', '', 'للاستفسار اتصلوا 0661234567')->>'why' = 'phone', 'links and phone numbers are refused at once');
reset role;
select t_ok((select count(*) from qt_cm_posts where uid = '00000000-0000-0000-0000-000000821a01') = 1, 'and nothing of them is saved');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a01');
select t_ok(t_keep('p2', qt_cm_post_create('discussion', '', 'هذا الرأي يقوله غير المتخصصين يا حمار'))->>'status' = 'pending_review'
            and t_get('p2')->>'why' = 'insult', 'an insult: kept for the author''s review, never published');
reset role;
select t_ok((select strikes_count from qt_cm_users where uid = '00000000-0000-0000-0000-000000821a01') = 0
            and (select mod_reason from qt_cm_posts where id = t_id('p2')) = 'L1:insult'
            and exists (select 1 from qt_cm_moderation_logs where target_kind = 'post' and target_id = t_id('p2') and action = 'l1_review'),
            'the word list sends to review without a strike, and logs it');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a01');
select t_ok(qt_cm_post_create('ad', '', 'نص طويل بما يكفي للنشر هنا')->>'why' = 'cat' and qt_cm_post_create('article', '', 'قصير')->>'why' = 'len',
            'categories are fixed (none for ads), and a post has a minimum length');
select t_ok(qt_cm_post_create('qcm', '', 'ما رأيكم في هذا السؤال عن الالتزامات؟', null, 'NOPE')->>'why' = 'qid'
            and qt_cm_post_create('article', '', 'ما رأيكم في هذا السؤال عن الالتزامات؟', null, 'T821-01')->>'why' = 'qid',
            'a QCM post links a real bank question, in the QCM category only');
select t_ok(t_keep('p3', qt_cm_post_create('qcm', '', 'ما رأيكم في هذا السؤال عن الالتزامات؟', null, 'T821-01'))->>'status' = 'checking',
            'a QCM post with its question');
select t_as('00000000-0000-0000-0000-000000821a02');
select t_ok(not t_has(qt_cm_feed(), t_id('p1')) and not t_has(qt_cm_feed(), t_id('p2')) and qt_cm_post(t_id('p1'))->>'why' = 'gone',
            'others see nothing before the check');
select t_as('00000000-0000-0000-0000-000000821a01');
select t_ok(qt_cm_post(t_id('p1'))->'post'->'own'->>'status' = 'checking' and t_has(qt_cm_mine('review'), t_id('p1'))
            and t_has(qt_cm_mine('review'), t_id('p2')) and not t_has(qt_cm_mine('published'), t_id('p1')), 'the author finds both under «under review»');
reset role;
set role service_role;
select t_ok((qt_cm_mod_next('00000000-0000-0000-0000-000000821a02', 'post', t_id('p1'))->'mine') = 'null'::jsonb, 'the check takes an item for its author only');
select t_ok((qt_cm_mod_next('00000000-0000-0000-0000-000000821a01', 'post', t_id('p1'))->'mine'->>'id')::bigint = t_id('p1'), 'the author''s item, with its text');
select t_ok((qt_cm_mod_next('00000000-0000-0000-0000-000000821a01', 'post', t_id('p1'))->'mine') = 'null'::jsonb, 'once: no double check');
select t_ok(qt_cm_mod_apply('post', t_id('p1'), 'SAFE', null, null, 'test')->>'status' = 'published', 'SAFE: published');
select t_ok(qt_cm_mod_apply('post', t_id('p1'), 'UNSAFE', 'INSULT', null, 'test')->>'status' = 'published', 'a late verdict changes nothing');
select t_ok(qt_cm_mod_apply('post', t_id('p3'), 'SAFE')->>'status' = 'published', 'the QCM post too');
reset role;
select t_ok((select posts_count = 2 and strikes_count = 0 from qt_cm_users where uid = '00000000-0000-0000-0000-000000821a01')
            and (select published_at is not null from qt_cm_posts where id = t_id('p1')), 'the counters: two published posts, no strike');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a02');
select t_ok(t_has(qt_cm_feed(), t_id('p1')) and t_has(qt_cm_feed('all', 'qcm'), t_id('p3')) and not t_has(qt_cm_feed('all', 'article'), t_id('p3'))
            and not t_has(qt_cm_feed(), t_id('p2')), 'the public feed: published posts, by category; the one under review stays out');
select t_ok(t_has(qt_cm_feed('all', '', 'القتل العمد'), t_id('p1')) and not t_has(qt_cm_feed('all', '', 'الكراء'), t_id('p1'))
            and t_has(qt_cm_feed('all', '', 'امينه'), t_id('p1')), 'search: the words of the post or the author''s name');
select t_ok(t_has(qt_cm_feed('user', '', '', 'new', null, '00000000-0000-0000-0000-000000821a01'), t_id('p1')), 'a user''s public posts');
select t_ok((select c->>'name' = 'أمينة ٨٢١' and c->>'ttl' = 'researcher' and c->>'cat' = 'article' and c->>'title' = 'أركان جريمة القتل العمد'
                    and (c->'n'->>'like')::int = 0 and c->'own' = 'null'::jsonb and c->'rel'->>'friend' = 'none' and not (c->'rel'->>'follow')::boolean
               from (select t_card(qt_cm_feed(), t_id('p1')) c) x), 'the card: author and title, category, counters, relation; no moderation data for others');
select t_as('00000000-0000-0000-0000-000000821a01');
select t_ok(t_keep('p4', qt_cm_post_create('discussion', '', 'نص سيحكم عليه الذكاء الاصطناعي بأنه تشهير بشخص حقيقي'))->>'status' = 'checking', 'a post the AI will judge unsafe');
reset role;
set role service_role;
select t_ok((select r->>'status' = 'pending_review' and (r->>'strikes')::int = 1 and not (r->>'banned')::boolean
               from (select qt_cm_mod_apply('post', t_id('p4'), 'UNSAFE', 'DEFAMATION', 'اتهام شخص مسمى', 'test') r) x), 'UNSAFE: kept for review, one strike');
reset role;
select t_ok((select mod_reason = 'AI:DEFAMATION' and mod_note = 'اتهام شخص مسمى' from qt_cm_posts where id = t_id('p4'))
            and exists (select 1 from qt_cm_moderation_logs where action = 'ai_flag' and target_id = t_id('p4')), 'the reason and note are kept, and logged');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a01');
select t_ok(t_card(qt_cm_mine('review'), t_id('p4'))->'own'->>'reason' = 'AI:DEFAMATION', 'the author sees why');
select t_ok(t_keep('p5', qt_cm_post_create('discussion', '', 'منشور سيتعذر فحصه ثلاث مرات متتالية'))->>'status' = 'checking', 'a post the AI cannot check');
reset role;
set role service_role;
select t_ok(qt_cm_mod_apply('post', t_id('p5'), 'ERROR')->>'status' = 'checking', 'the AI unavailable: still waiting');
select t_ok(qt_cm_mod_apply('post', t_id('p5'), 'ERROR')->>'status' = 'checking', 'twice');
select t_ok((select r->>'status' = 'pending_review' and r->>'reason' = 'AI_UNAVAILABLE' and (r->>'strikes')::int = 1
               from (select qt_cm_mod_apply('post', t_id('p5'), 'ERROR') r) x), 'the third time: to the author''s review, no strike (still one)');
reset role;
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a01');
select t_ok(t_keep('p6', qt_cm_post_create('update', 'صدور القانون 66.23', 'صدر بالجريدة الرسمية القانون رقم 66.23 المتعلق بتنظيم مهنة المحاماة'))->>'status' = 'checking',
            'a legislative update whose app closes before the check');
reset role;
update qt_cm_posts set created_at = now() - interval '5 minutes' where id = t_id('p6');
set role service_role;
select t_ok(exists (select 1 from jsonb_array_elements(qt_cm_mod_next('00000000-0000-0000-0000-000000821a02', 'comment', 0)->'more') e
                     where e->>'k' = 'post' and (e->>'id')::bigint = t_id('p6')), 'the next check, by anyone, takes the forgotten item');
select t_ok(qt_cm_mod_apply('post', t_id('p6'), 'SAFE')->>'status' = 'published', 'and publishes it');
reset role;
insert into qt_cm_rate (uid, act, win, n) values ('00000000-0000-0000-0000-000000821a01', 'post', to_char(qt_tok_day(), 'YYYYMMDD'), 15)
on conflict (uid, act) do update set n = 15, win = excluded.win;
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a01');
select t_ok(qt_cm_post_create('article', '', 'نص أكاديمي طويل بما يكفي للنشر')->>'why' = 'limit', 'fifteen posts a day');
reset role;
delete from qt_cm_rate where uid = '00000000-0000-0000-0000-000000821a01';

-- 6) المخالفات الثلاث توقف الحساب، واعتماد المؤلف يردّ المخالفة ويرفع الإيقاف التلقائي
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a05');
select t_keep('e1', qt_cm_post_create('article', '', 'مقال سليم ينشر قبل المخالفات الثلاث'));
select t_keep('e2', qt_cm_post_create('discussion', '', 'مخالفة أولى يحكم عليها الذكاء الاصطناعي'));
select t_keep('e3', qt_cm_post_create('discussion', '', 'مخالفة ثانية يحكم عليها الذكاء الاصطناعي'));
select t_keep('e4', qt_cm_post_create('discussion', '', 'مخالفة ثالثة يحكم عليها الذكاء الاصطناعي'));
reset role;
set role service_role;
select qt_cm_mod_apply('post', t_id('e1'), 'SAFE');
select qt_cm_mod_apply('post', t_id('e2'), 'UNSAFE', 'INSULT');
select qt_cm_mod_apply('post', t_id('e3'), 'UNSAFE', 'THREAT');
select t_ok((select (r->>'banned')::boolean and (r->>'strikes')::int = 3 from (select qt_cm_mod_apply('post', t_id('e4'), 'UNSAFE', 'HATE') r) x),
            'the third strike suspends the account in the community');
reset role;
select t_ok((select is_banned and ban_by = 'auto' and ban_why = 'strikes' from qt_cm_users where uid = '00000000-0000-0000-0000-000000821a05')
            and exists (select 1 from qt_cm_moderation_logs where action = 'auto_ban' and target_uid = '00000000-0000-0000-0000-000000821a05'),
            'automatically, and logged');
select t_ok(exists (select 1 from qt_cm_ban_keys where uid = '00000000-0000-0000-0000-000000821a05' and until = 'infinity'
                     and k = md5('qt_cm:google:sub-821-05')), 'the suspension keeps a fingerprint of the Google sign-in (not the identifier)');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a05');
select t_ok(qt_cm_post_create('article', '', 'نص أكاديمي طويل بما يكفي للنشر')->>'why' = 'banned' and qt_cm_react(t_id('p1'), 'like')->>'why' = 'banned'
            and qt_cm_gift(t_id('p1'))->>'why' = 'banned' and qt_cm_follow('00000000-0000-0000-0000-000000821a01')->>'why' = 'banned'
            and qt_cm_friend('00000000-0000-0000-0000-000000821a01', 'request')->>'why' = 'banned'
            and qt_cm_comment_create(t_id('p1'), 'تعليق')->>'why' = 'banned', 'suspended: no writing of any kind');
select t_ok((qt_cm_me()->'profile'->>'banned')::boolean and (qt_cm_feed()->>'ok')::boolean, 'it still reads, and knows it is suspended');
select t_as('00000000-0000-0000-0000-000000821a02');
select t_ok(not t_has(qt_cm_feed(), t_id('e1')), 'a suspended author''s posts leave the feed');
reset role;
set role service_role;
select t_ok((qt_cm_admin_act('approve', 'post', t_id('e4'))->>'ok')::boolean, 'the author approves the third post: the AI was wrong');
reset role;
select t_ok((select not is_banned and strikes_count = 2 from qt_cm_users where uid = '00000000-0000-0000-0000-000000821a05')
            and (select status from qt_cm_posts where id = t_id('e4')) = 'published'
            and not exists (select 1 from qt_cm_ban_keys where uid = '00000000-0000-0000-0000-000000821a05'),
            'its strike is returned, the automatic suspension lifted, the fingerprint erased');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a02');
select t_ok(t_has(qt_cm_feed(), t_id('e1')) and t_has(qt_cm_feed(), t_id('e4')), 'its posts return');

-- 7) أعجبني / لم يعجبني
select t_ok((select (r->>'like')::int = 1 and r->>'my' = 'like' from (select qt_cm_react(t_id('p1'), 'like') r) x), 'B likes');
select t_ok((select (r->>'like')::int = 0 and r->'my' = 'null'::jsonb from (select qt_cm_react(t_id('p1'), 'like') r) x), 'again: undone');
select t_ok((select (r->>'dislike')::int = 1 and (r->>'like')::int = 0 from (select qt_cm_react(t_id('p1'), 'dislike') r) x), 'B dislikes');
select t_ok((select (r->>'dislike')::int = 0 and (r->>'like')::int = 1 and r->>'my' = 'like' from (select qt_cm_react(t_id('p1'), 'like') r) x),
            'and switches to like: one or the other');
select t_as('00000000-0000-0000-0000-000000821a03');
select qt_cm_react(t_id('p1'), 'like');
select t_as('00000000-0000-0000-0000-000000821a01');
select t_ok(qt_cm_react(t_id('p1'), 'like')->>'why' = 'own' and qt_cm_react(t_id('p2'), 'like')->>'why' = 'gone',
            'not on one''s own post, nor on one under review');
reset role;
select t_ok((select likes_count = 2 and dislikes_count = 0 from qt_cm_posts where id = t_id('p1')), 'the counters follow the reactions');

-- 8) التعليقات
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a02');
select t_ok(t_keep('c1', qt_cm_comment_create(t_id('p1'), 'مداخلة: يميز الفقه بين سبق الإصرار والترصد'))->>'status' = 'checking', 'B comments');
select t_ok(qt_cm_comment_create(t_id('p2'), 'تعليق')->>'why' = 'gone' and qt_cm_comment_create(t_id('p1'), 'راسلني على 0612345678')->>'why' = 'phone',
            'not on a post under review; and the same filter');
select t_ok(t_keep('c2', qt_cm_comment_create(t_id('p1'), 'يا حمار'))->>'status' = 'pending_review', 'an insulting comment: to review');
reset role;
set role service_role;
select qt_cm_mod_apply('comment', t_id('c1'), 'SAFE');
reset role;
select t_ok((select comments_count from qt_cm_posts where id = t_id('p1')) = 1, 'comments are counted once published');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a03');
select t_ok(jsonb_array_length(qt_cm_post(t_id('p1'))->'comments') = 1, 'others see the published comment only');
select t_ok(qt_cm_comment_delete(t_id('c1'))->>'why' = 'gone', 'and cannot delete it');
select t_as('00000000-0000-0000-0000-000000821a02');
select t_ok(jsonb_array_length(qt_cm_post(t_id('p1'))->'comments') = 2, 'B sees its own under review too');
select t_as('00000000-0000-0000-0000-000000821a01');
select t_ok((qt_cm_comment_delete(t_id('c1'))->>'ok')::boolean, 'the post''s author may delete a comment on it');
reset role;
select t_ok((select comments_count from qt_cm_posts where id = t_id('p1')) = 0, 'and the counter follows');

-- 9) إهداء توكن TAHIRO AI
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a02');
select t_ok((select (r->>'ok')::boolean and (r->>'bal')::int = 999 and (r->>'n')::int = 1 from (select qt_cm_gift(t_id('p1')) r) x), 'B gives one token to A''s post');
reset role;
select t_ok((select bal from qt_tok_wallet where uid = '00000000-0000-0000-0000-000000821a01') = 1001
            and (select bal from qt_tok_wallet where uid = '00000000-0000-0000-0000-000000821a02') = 999, 'one token moves, from one wallet to the other');
select t_ok((select count(*) from qt_tok_ledger where uid = '00000000-0000-0000-0000-000000821a02' and why = 'cm_gift_out' and delta = -1 and ref = 'cm:' || t_id('p1')) = 1
            and (select count(*) from qt_tok_ledger where uid = '00000000-0000-0000-0000-000000821a01' and why = 'cm_gift_in' and delta = 1 and bal = 1001) = 1
            and (select count(*) from qt_cm_token_gifts where post_id = t_id('p1')) = 1, 'both ledgers and the gifts record');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a02');
select t_ok(qt_cm_gift(t_id('p1'))->>'why' = 'already', 'once per post');
select t_as('00000000-0000-0000-0000-000000821a01');
select t_ok(qt_cm_gift(t_id('p1'))->>'why' = 'self' and qt_cm_gift(t_id('e2'))->>'why' = 'gone', 'not to oneself; not to a post under review');
reset role;
update qt_tok_wallet set bal = 0 where uid = '00000000-0000-0000-0000-000000821a03';
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a03');
select t_ok((select r->>'why' = 'tokens' and (r->>'bal')::int = 0 from (select qt_cm_gift(t_id('p1')) r) x), 'no token left: a clear refusal with the balance');
reset role;
select t_ok((select ai_tokens_received from qt_cm_posts where id = t_id('p1')) = 1 and (select bal from qt_tok_wallet where uid = '00000000-0000-0000-0000-000000821a03') = 0,
            'and nothing moved');
update qt_tok_wallet set bal = 1000 where uid = '00000000-0000-0000-0000-000000821a03';
insert into qt_cm_posts (uid, category, body, status, published_at)
select '00000000-0000-0000-0000-000000821a0b', 'discussion', 'منشور للحد اليومي رقم ' || g, 'published', now() from generate_series(1, 20) g;
insert into qt_cm_token_gifts (post_id, sender, recipient)
select id, '00000000-0000-0000-0000-000000821a04', '00000000-0000-0000-0000-000000821a0b' from qt_cm_posts where uid = '00000000-0000-0000-0000-000000821a0b';
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a04');
select t_ok(qt_cm_gift(t_id('p1'))->>'why' = 'limit', 'twenty gifts a day');
reset role;
delete from qt_cm_posts where uid = '00000000-0000-0000-0000-000000821a0b';
select t_ok((select posts_count from qt_cm_users where uid = '00000000-0000-0000-0000-000000821a0b') = 0, 'deleting posts updates the counters');

-- 10) المتابعة
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a02');
select t_ok((select (r->>'ok')::boolean and (r->>'followers')::int = 1 from (select qt_cm_follow('00000000-0000-0000-0000-000000821a01') r) x), 'B follows A');
select t_ok(t_has(qt_cm_feed('following'), t_id('p1')) and not t_has(qt_cm_feed('following'), t_id('e1')), '«I follow them»: A''s posts only');
select t_ok(qt_cm_follow('00000000-0000-0000-0000-000000821a02')->>'why' = 'self', 'not oneself');
select t_ok(exists (select 1 from jsonb_array_elements(qt_cm_follow_list('following')->'items') e where e->>'uid' = '00000000-0000-0000-0000-000000821a01'),
            'the list of whom I follow');
select t_ok(t_card(qt_cm_feed(), t_id('p1'))->'rel'->>'follow' = 'true', 'the card says so');
reset role;
select t_ok((select followers_count from qt_cm_users where uid = '00000000-0000-0000-0000-000000821a01') = 1
            and (select following_count from qt_cm_users where uid = '00000000-0000-0000-0000-000000821a02') = 1, 'counted on both sides');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a01');
select t_ok(exists (select 1 from jsonb_array_elements(qt_cm_follow_list('followers')->'items') e where e->>'uid' = '00000000-0000-0000-0000-000000821a02'),
            'and A sees its followers');
select t_as('00000000-0000-0000-0000-000000821a02');
select qt_cm_follow('00000000-0000-0000-0000-000000821a01', false);
reset role;
select t_ok((select followers_count from qt_cm_users where uid = '00000000-0000-0000-0000-000000821a01') = 0, 'unfollow');

-- 11) الأصدقاء
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a02');
select t_ok(qt_cm_friend('00000000-0000-0000-0000-000000821a01', 'request')->>'state' = 'out', 'B asks A');
select t_ok(qt_cm_friend('00000000-0000-0000-0000-000000821a01', 'request')->>'state' = 'out', 'asking again keeps one request');
select t_as('00000000-0000-0000-0000-000000821a01');
select t_ok((qt_cm_me()->'badge'->>'req')::int = 1 and exists (select 1 from jsonb_array_elements(qt_cm_requests()->'in') e where e->>'uid' = '00000000-0000-0000-0000-000000821a02')
            and qt_cm_user('00000000-0000-0000-0000-000000821a02')->'rel'->>'friend' = 'in', 'A sees the request');
select t_ok(qt_cm_friend('00000000-0000-0000-0000-000000821a02', 'request')->>'state' = 'friends', 'A asks back: that accepts');
reset role;
select t_ok((select friends_count from qt_cm_users where uid = '00000000-0000-0000-0000-000000821a01') = 1
            and (select friends_count from qt_cm_users where uid = '00000000-0000-0000-0000-000000821a02') = 1, 'friends, counted on both');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a03');
select t_ok(exists (select 1 from jsonb_array_elements(qt_cm_user('00000000-0000-0000-0000-000000821a01')->'friends') e
                     where e->>'uid' = '00000000-0000-0000-0000-000000821a02'), 'others see A''s friends');
select t_as('00000000-0000-0000-0000-000000821a02');
select t_ok(qt_cm_friend('00000000-0000-0000-0000-000000821a01', 'remove')->>'state' = 'none', 'B removes the friendship');
reset role;
select t_ok((select friends_count from qt_cm_users where uid = '00000000-0000-0000-0000-000000821a01') = 0, 'and the counters follow');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a02');
select qt_cm_friend('00000000-0000-0000-0000-000000821a01', 'request');
select t_as('00000000-0000-0000-0000-000000821a01');
select t_ok(qt_cm_friend('00000000-0000-0000-0000-000000821a02', 'reject')->>'state' = 'none', 'A rejects');
select t_as('00000000-0000-0000-0000-000000821a02');
select t_ok(qt_cm_friend('00000000-0000-0000-0000-000000821a01', 'request')->>'why' = 'cooldown', 'B waits a week before asking again');
select t_as('00000000-0000-0000-0000-000000821a03');
select t_ok(qt_cm_friend('00000000-0000-0000-0000-000000821a01', 'request')->>'state' = 'out', 'C asks');
select t_ok(qt_cm_friend('00000000-0000-0000-0000-000000821a01', 'cancel')->>'state' = 'none', 'and cancels');
select t_ok(qt_cm_friend('00000000-0000-0000-0000-000000821a01', 'request')->>'state' = 'out', 'and asks again');
select t_as('00000000-0000-0000-0000-000000821a01');
select t_ok(qt_cm_friend('00000000-0000-0000-0000-000000821a03', 'accept')->>'state' = 'friends', 'A accepts C');
select t_ok(qt_cm_friend('00000000-0000-0000-0000-000000821a03', 'accept')->>'why' = 'gone', 'accepting twice does nothing');
select t_as('00000000-0000-0000-0000-000000821a02');
select qt_cm_friend('00000000-0000-0000-0000-000000821a03', 'request');
select t_as('00000000-0000-0000-0000-000000821a03');
select t_ok(qt_cm_friend('00000000-0000-0000-0000-000000821a02', 'accept')->>'state' = 'friends', 'B and C become friends');

-- 12) الحظر من الطرفين
select t_as('00000000-0000-0000-0000-000000821a04');
select t_keep('d1', qt_cm_post_create('article', '', 'مقال للطالب إدريس عن المسؤولية التقصيرية في القانون المغربي'));
reset role;
set role service_role;
select qt_cm_mod_apply('post', t_id('d1'), 'SAFE');
reset role;
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a04');
select qt_cm_follow('00000000-0000-0000-0000-000000821a01');
select qt_cm_friend('00000000-0000-0000-0000-000000821a01', 'request');
select t_as('00000000-0000-0000-0000-000000821a01');
select t_ok((qt_cm_block('00000000-0000-0000-0000-000000821a04')->>'blocked')::boolean, 'A blocks D');
select t_ok(not t_has(qt_cm_feed(), t_id('d1')) and (qt_cm_user('00000000-0000-0000-0000-000000821a04')->>'blocked')::boolean,
            'A no longer sees D''s posts; D''s profile shows only the unblock button');
select t_ok(exists (select 1 from jsonb_array_elements(qt_cm_blocks()->'items') e where e->>'uid' = '00000000-0000-0000-0000-000000821a04'), 'A''s blocked list');
select t_as('00000000-0000-0000-0000-000000821a04');
select t_ok(not t_has(qt_cm_feed(), t_id('p1')) and qt_cm_user('00000000-0000-0000-0000-000000821a01')->>'why' = 'gone'
            and qt_cm_post(t_id('p1'))->>'why' = 'gone', 'nor does D see A''s: both ways');
select t_ok(qt_cm_friend('00000000-0000-0000-0000-000000821a01', 'request')->>'why' = 'blocked' and qt_cm_gift(t_id('p1'))->>'why' = 'blocked'
            and qt_cm_follow('00000000-0000-0000-0000-000000821a01')->>'why' = 'blocked'
            and qt_cm_comment_create(t_id('p1'), 'تعليق')->>'why' = 'blocked'
            and qt_cm_post_create('quote', '', 'اقتباس ومناقشة', null, null, t_id('p1'))->>'why' = 'blocked',
            'no friend request, gift, follow, comment or quote between them');
reset role;
select t_ok(not exists (select 1 from qt_cm_follows where follower = '00000000-0000-0000-0000-000000821a04' and followee = '00000000-0000-0000-0000-000000821a01')
            and not exists (select 1 from qt_cm_friend_requests where from_uid = '00000000-0000-0000-0000-000000821a04' and status = 'pending'),
            'the block cut the follow and the pending request');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a01');
select qt_cm_block('00000000-0000-0000-0000-000000821a04', false);
select t_ok(t_has(qt_cm_feed(), t_id('d1')), 'unblocked: visible again');
select t_as('00000000-0000-0000-0000-000000821a06');
select t_ok((qt_cm_block('00000000-0000-0000-0000-000000821a04')->>'blocked')::boolean, 'a pseudonym reader may block (to hide what it does not want to see)');
select t_ok(not t_has(qt_cm_feed(), t_id('d1')), 'and no longer sees it');
select qt_cm_block('00000000-0000-0000-0000-000000821a04', false);

-- 13) البلاغات
select t_as('00000000-0000-0000-0000-000000821a02');
select t_ok(qt_cm_report('post', t_id('d1'), null, 'nonsense')->>'why' = 'reason', 'a reason from the list');
select t_ok(not (qt_cm_report('post', t_id('d1'), null, 'user_ad', 'إعلان عن مكتب')->>'hidden')::boolean, 'one report: nothing hidden');
select t_ok((qt_cm_report('post', t_id('d1'), null, 'spam')->>'dup')::boolean, 'one report per reporter');
select t_as('00000000-0000-0000-0000-000000821a06');
select t_ok(not (qt_cm_report('post', t_id('d1'), null, 'consultation')->>'hidden')::boolean, 'a pseudonym reader reports too');
select t_as('00000000-0000-0000-0000-000000821a03');
select t_ok(not (qt_cm_report('post', t_id('d1'), null, 'referral')->>'hidden')::boolean,
            'two Google reports and one pseudonym: still visible (anonymous sessions are cheap)');
select t_as('00000000-0000-0000-0000-000000821a04');
select t_ok(qt_cm_report('post', t_id('d1'), null, 'spam')->>'why' = 'own', 'not one''s own post');
select t_as('00000000-0000-0000-0000-000000821a0c');
select t_ok((qt_cm_report('post', t_id('d1'), null, 'insult')->>'hidden')::boolean, 'the third Google reporter: hidden at once');
reset role;
select t_ok((select status = 'hidden' and mod_reason = 'reports' and reports_count = 3 from qt_cm_posts where id = t_id('d1'))
            and exists (select 1 from qt_cm_moderation_logs where action = 'report_hide' and target_id = t_id('d1')), 'hidden by reports, and logged');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a02');
select t_ok(not t_has(qt_cm_feed(), t_id('d1')), 'gone from the feed');
select t_as('00000000-0000-0000-0000-000000821a04');
select t_ok(t_has(qt_cm_mine('hidden'), t_id('d1')), 'its author finds it under «hidden»');
reset role;
set role service_role;
select t_ok(jsonb_array_length(t_card(jsonb_build_object('items', qt_cm_admin_queue()->'items'), t_id('d1'))->'reports') = 4,
            'the author''s queue: the hidden post with its four reports');
select t_ok((qt_cm_admin_act('dismiss', 'post', t_id('d1'))->>'ok')::boolean, 'the author dismisses the reports');
reset role;
select t_ok((select status = 'published' from qt_cm_posts where id = t_id('d1'))
            and not exists (select 1 from qt_cm_reports where target_kind = 'post' and target_id = t_id('d1') and status = 'open'), 'the post returns; the reports are closed');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a02');
select t_ok((qt_cm_report('user', null, '00000000-0000-0000-0000-000000821a05', 'impersonation', 'ينتحل صفة أستاذ')->>'ok')::boolean, 'reporting a user');
reset role;
set role service_role;
select t_ok(exists (select 1 from jsonb_array_elements(qt_cm_admin_queue()->'reported') e where e->>'k' = 'user' and e->>'uid' = '00000000-0000-0000-0000-000000821a05'),
            'reported users wait in the author''s queue');
reset role;

-- 14) الاقتباس
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a03');
select t_ok(t_keep('q1', qt_cm_post_create('quote', '', 'أتفق مع التمييز بين سبق الإصرار والترصد وأضيف رأي محكمة النقض', null, null, t_id('p1')))->>'status' = 'checking',
            'C quotes A''s post with an analysis');
select t_ok(qt_cm_post_create('quote', '', 'اقتباس منشور قيد المراجعة', null, null, t_id('p2'))->>'why' = 'state', 'only a published original');
reset role;
select t_ok((select quote_snapshot->>'author_name' = 'أمينة ٨٢١' and quote_snapshot->>'author_id' = '00000000-0000-0000-0000-000000821a01'
                    and quote_snapshot->>'category' = 'article' and post_type = 'quote' and category = 'quote' from qt_cm_posts where id = t_id('q1')),
            'the quote keeps a snapshot: author, category, excerpt');
set role service_role;
select qt_cm_mod_apply('post', t_id('q1'), 'SAFE');
reset role;
select t_ok((select quotes_count from qt_cm_posts where id = t_id('p1')) = 1, 'the original counts its quotes');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a02');
select t_ok((select (c->'quote'->>'ok')::boolean and (c->'quote'->>'id')::bigint = t_id('p1') and c->'quote'->>'name' = 'أمينة ٨٢١'
               from (select t_card(qt_cm_feed(), t_id('q1')) c) x), 'the quote card shows the original inside');
select t_ok((qt_cm_gift(t_id('q1'))->>'ok')::boolean, 'a gift on the quote goes to its writer');
select t_ok(qt_cm_gift(t_id('q1'), 'original')->>'why' = 'already', 'or to the original''s author (B already gave that post one)');
select t_as('00000000-0000-0000-0000-000000821a07');
select t_ok((select (r->>'ok')::boolean and (r->>'post')::bigint = t_id('p1') from (select qt_cm_gift(t_id('q1'), 'original') r) x), 'F chooses the original''s author');
reset role;
select t_ok((select ai_tokens_received from qt_cm_posts where id = t_id('p1')) = 2 and (select ai_tokens_received from qt_cm_posts where id = t_id('q1')) = 1
            and (select bal from qt_tok_wallet where uid = '00000000-0000-0000-0000-000000821a03') = 1001, 'each post counts its own gifts');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a03');
select t_keep('q2', qt_cm_post_create('quote', '', 'تعليق على صدور القانون الجديد لمهنة المحاماة', null, null, t_id('p6')));
reset role;
set role service_role;
select qt_cm_mod_apply('post', t_id('q2'), 'SAFE');
reset role;
select set_config('qt.na', (select posts_count from qt_cm_users where uid = '00000000-0000-0000-0000-000000821a01')::text, false);
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a01');
select t_ok((qt_cm_post_delete(t_id('p6'))->>'ok')::boolean, 'A deletes the quoted original');
reset role;
select t_ok((select quoted_post_id is null and quote_snapshot is null from qt_cm_posts where id = t_id('q2')), 'the quote keeps nothing of the deleted text');
select t_ok((select posts_count from qt_cm_users where uid = '00000000-0000-0000-0000-000000821a01') = current_setting('qt.na')::int - 1, 'A''s counter follows');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a02');
select t_ok(qt_cm_post(t_id('q2'))->'post'->'quote'->>'ok' = 'false', '«the original post is no longer available»');

-- 15) المجموعات
select t_as('00000000-0000-0000-0000-000000821a01');
select t_ok(t_keep('g1', qt_cm_group_create('نادي القانون الجنائي', 'نقاش أكاديمي في القانون الجنائي', 'public'))->>'status' = 'checking',
            'A creates a public group: checked like posts');
select t_ok(qt_cm_group_create('نادي القانون الجنائي', '', 'public')->>'why' = 'taken'
            and qt_cm_group_create('مجموعة للتواصل', 'هاتفي 0612345678', 'public')->>'why' = 'phone'
            and qt_cm_group_create('ن', '', 'public')->>'why' = 'len' and qt_cm_group_create('مجموعة سرية', '', 'secret')->>'why' = 'bad',
            'unique names, the same filters, a known kind');
reset role;
set role service_role;
select qt_cm_mod_apply('group', t_id('g1'), 'SAFE');
reset role;
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a02');
select t_ok(qt_cm_group_join(t_id('g1'))->>'state' = 'member', 'a public group: joined at once');
select t_ok((qt_cm_group(t_id('g1'))->'group'->>'members')::int = 2 and qt_cm_group(t_id('g1'))->'group'->>'role' = 'member', 'two members; B a member');
select t_ok(t_keep('gp1', qt_cm_post_create('discussion', '', 'سؤال للنقاش داخل المجموعة عن الظروف المشددة', t_id('g1')))->>'status' = 'checking', 'B posts in the group');
reset role;
set role service_role;
select qt_cm_mod_apply('post', t_id('gp1'), 'SAFE');
reset role;
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a03');
select t_ok(t_has(qt_cm_feed('group', '', '', 'new', t_id('g1')), t_id('gp1')) and t_has(qt_cm_feed(), t_id('gp1')),
            'a public group''s posts: in the group, and (v8.24) in the public feed');
select t_ok(qt_cm_post_create('discussion', '', 'محاولة نشر في مجموعة لست عضواً فيها', t_id('g1'))->>'why' = 'group', 'only members post in it');
select t_as('00000000-0000-0000-0000-000000821a01');
select t_keep('g2', qt_cm_group_create('حلقة بحث الماستر', 'مجموعة خاصة لطلبة الماستر', 'private'));
reset role;
set role service_role;
select qt_cm_mod_apply('group', t_id('g2'), 'SAFE');
reset role;
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a03');
select t_ok(qt_cm_group_join(t_id('g2'))->>'state' = 'pending' and not (qt_cm_group(t_id('g2'))->>'see')::boolean,
            'a private group: a join request; its members list stays hidden (v8.24: its posts are readable)');
select t_ok(exists (select 1 from jsonb_array_elements(qt_cm_groups()->'items') e where (e->>'id')::bigint = t_id('g2')), 'its name is in the directory, to ask to join');
select t_as('00000000-0000-0000-0000-000000821a01');
select t_ok((qt_cm_me()->'badge'->>'grp')::int = 1
            and exists (select 1 from jsonb_array_elements(qt_cm_group_reqs(t_id('g2'))->'items') e where e->>'uid' = '00000000-0000-0000-0000-000000821a03'),
            'the owner sees the request');
select t_ok((qt_cm_group_decide(t_id('g2'), '00000000-0000-0000-0000-000000821a03', true)->>'ok')::boolean, 'and accepts it');
select t_as('00000000-0000-0000-0000-000000821a03');
select t_ok(t_keep('gp2', qt_cm_post_create('article', '', 'ملخص محاضرة القانون الجنائي الخاص للأعضاء فقط', t_id('g2')))->>'status' = 'checking', 'C posts in the private group');
reset role;
set role service_role;
select qt_cm_mod_apply('post', t_id('gp2'), 'SAFE');
reset role;
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a02');
select t_ok(t_has(qt_cm_feed('group', '', '', 'new', t_id('g2')), t_id('gp2')) and t_has(qt_cm_feed(), t_id('gp2'))
            and (qt_cm_post(t_id('gp2'))->>'locked')::boolean and jsonb_array_length(qt_cm_post(t_id('gp2'))->'comments') = 0
            and (qt_cm_post(t_id('gp2'))->'post'->>'lock')::boolean
            and qt_cm_post_create('quote', '', 'اقتباس من مجموعة خاصة', null, null, t_id('gp2'))->>'why' = 'private'
            and qt_cm_comment_create(t_id('gp2'), 'تعليق من غير عضو')->>'why' = 'locked' and qt_cm_react(t_id('gp2'), 'like')->>'why' = 'locked'
            and qt_cm_gift(t_id('gp2'))->>'why' = 'locked' and qt_cm_save(t_id('gp2'))->>'why' = 'locked',
            'non-members (v8.24): read a private group''s posts in the public feed and the group, without its comments, interaction or quoting');
select t_as('00000000-0000-0000-0000-000000821a03');
select t_ok(t_has(qt_cm_feed('group', '', '', 'new', t_id('g2')), t_id('gp2')), 'members read them');
select t_ok(qt_cm_post_create('quote', '', 'اقتباس من مجموعة خاصة', null, null, t_id('gp2'))->>'why' = 'private', 'members cannot carry them outside');
select t_as('00000000-0000-0000-0000-000000821a01');
select t_ok((qt_cm_group_member(t_id('g2'), '00000000-0000-0000-0000-000000821a03', 'mod')->>'ok')::boolean, 'the owner makes C a moderator');
select t_as('00000000-0000-0000-0000-000000821a04');
select qt_cm_group_join(t_id('g2'));
select t_as('00000000-0000-0000-0000-000000821a03');
select t_ok((qt_cm_group_decide(t_id('g2'), '00000000-0000-0000-0000-000000821a04', true)->>'ok')::boolean, 'a moderator accepts requests');
select t_ok(qt_cm_group_member(t_id('g2'), '00000000-0000-0000-0000-000000821a01', 'remove')->>'why' = 'role'
            and qt_cm_group_member(t_id('g2'), '00000000-0000-0000-0000-000000821a04', 'mod')->>'why' = 'role',
            'a moderator cannot remove the owner, nor appoint moderators');
select t_ok((qt_cm_group_member(t_id('g2'), '00000000-0000-0000-0000-000000821a04', 'remove')->>'ok')::boolean, 'but removes a member');
select t_as('00000000-0000-0000-0000-000000821a01');
select t_ok(qt_cm_group_leave(t_id('g2'))->>'why' = 'owner', 'the owner cannot just leave');
select t_ok(qt_cm_group_create('مجموعة ثالثة اليوم', '', 'public')->>'why' = 'limit', 'two new groups a day');
reset role;
delete from qt_cm_rate where uid = '00000000-0000-0000-0000-000000821a01';
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a01');
select t_keep('g3', qt_cm_group_create('مجموعة ثالثة', '', 'public'));
select t_ok(qt_cm_group_create('مجموعة رابعة', '', 'public')->>'why' = 'owned', 'three groups per owner');

-- 16) تحدي QCM بين صديقين
select t_as('00000000-0000-0000-0000-000000821a02');
select t_ok(qt_cm_ch_create('00000000-0000-0000-0000-000000821a04', 'obligations', 5)->>'why' = 'friends'
            and qt_cm_ch_create('00000000-0000-0000-0000-000000821a03', 'obligations', 7)->>'why' = 'bad'
            and qt_cm_ch_create('00000000-0000-0000-0000-000000821a03', 'nope', 5)->>'why' = 'cat'
            and qt_cm_ch_create('00000000-0000-0000-0000-000000821a02', 'obligations', 5)->>'why' = 'self',
            'friends only; 5 or 10 questions; a real branch');
select t_ok((t_keep('ch1', qt_cm_ch_create('00000000-0000-0000-0000-000000821a03', 'obligations', 5))->>'ok')::boolean, 'B challenges C: five questions on obligations');
reset role;
select t_ok((select cardinality(question_ids) = 5 and status = 'pending'
                    and question_ids <@ array(select id from qt_kb where branch = 'obligations' and conf is distinct from 'r')
               from qt_cm_qcm_challenges where id = t_id('ch1')), 'five verified questions, chosen by the server');
-- أجوبة B كلها صحيحة، ومعها جواب خاطئ مكرر لأول سؤال، وسؤال ليس في التحدي، وعناصر فاسدة؛ وأجوبة C: ثلاثة صحيحة واثنان خاطئان
select set_config('qt.ansB', (select (jsonb_agg(jsonb_build_object('id', q.id, 'sel', k.correct) order by q.i)
                                       || jsonb_build_array(jsonb_build_object('id', c.question_ids[1], 'sel', '[3]'::jsonb),
                                                            jsonb_build_object('id', 'T821-99', 'sel', '[0]'::jsonb),
                                                            jsonb_build_object('id', 'X', 'sel', '"0"'::jsonb), '"junk"'::jsonb))::text
                                from qt_cm_qcm_challenges c, unnest(c.question_ids) with ordinality q(id, i) join qt_kb k on k.id = q.id
                               where c.id = t_id('ch1') group by c.question_ids), false);
select set_config('qt.ansC', (select jsonb_agg(jsonb_build_object('id', q.id, 'sel', case when q.i <= 3 then k.correct else '[3]'::jsonb end))::text
                                from qt_cm_qcm_challenges c, unnest(c.question_ids) with ordinality q(id, i) join qt_kb k on k.id = q.id
                               where c.id = t_id('ch1')), false);
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a02');
select t_ok((select (r->>'score')::int = 5 and r->'ch'->'theirs' = 'null'::jsonb and not (r->'ch'->>'they_done')::boolean
               from (select qt_cm_ch_submit(t_id('ch1'), current_setting('qt.ansB')::jsonb, 40) r) x),
            'B answers: graded by the server from the bank (5/5); repeated, extra and broken answers count nothing; C''s score hidden');
select t_ok(qt_cm_ch_submit(t_id('ch1'), current_setting('qt.ansB')::jsonb)->>'why' = 'done', 'one submission per side');
select t_as('00000000-0000-0000-0000-000000821a03');
select t_ok((qt_cm_me()->'badge'->>'ch')::int >= 1
            and (select e->>'status' = 'pending' and e->'theirs' = 'null'::jsonb and (e->>'they_done')::boolean
                   from jsonb_array_elements(qt_cm_ch_list()->'items') e where (e->>'id')::bigint = t_id('ch1')),
            'C sees the challenge and that B is done, without B''s score');
select t_ok(qt_cm_ch_respond(t_id('ch1'), true)->>'status' = 'accepted', 'C accepts');
select t_ok(jsonb_array_length(qt_cm_ch_get(t_id('ch1'))->'ids') = 5, 'and gets the same five questions');
select t_ok((select (r->>'score')::int = 3 and r->'ch'->>'status' = 'completed' and (r->'ch'->>'theirs')::int = 5 and (r->'ch'->>'mine')::int = 3
               from (select qt_cm_ch_submit(t_id('ch1'), current_setting('qt.ansC')::jsonb, 55) r) x), 'C answers 3/5: completed, both scores shown');
select t_ok(qt_cm_ch_submit(t_id('ch1'), current_setting('qt.ansB')::jsonb)->>'why' = 'state', 'closed');
select t_as('00000000-0000-0000-0000-000000821a02');
select t_ok((select (e->>'theirs')::int = 3 and (e->>'mine')::int = 5 and (e->>'their_secs')::int = 55
               from jsonb_array_elements(qt_cm_ch_list()->'items') e where (e->>'id')::bigint = t_id('ch1')), 'B sees the result');
select t_as('00000000-0000-0000-0000-000000821a04');
select t_ok(qt_cm_ch_get(t_id('ch1'))->>'why' = 'gone' and qt_cm_ch_submit(t_id('ch1'), '[]')->>'why' = 'gone', 'nobody else reads or answers it');
select t_as('00000000-0000-0000-0000-000000821a02');
select t_ok((t_keep('ch2', qt_cm_ch_create('00000000-0000-0000-0000-000000821a03', 'obligations', 5,
             array['T821-01','T821-02','T821-03','T821-04','T821-05','T821-06']))->>'ok')::boolean, 'the app offers its own questions of the branch');
reset role;
select t_ok((select question_ids <@ array['T821-01','T821-02','T821-03','T821-04','T821-05','T821-06'] from qt_cm_qcm_challenges where id = t_id('ch2')),
            'the server picks five of them');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a03');
select t_ok(qt_cm_ch_respond(t_id('ch2'), false)->>'status' = 'declined', 'C declines');
select t_as('00000000-0000-0000-0000-000000821a02');
select t_ok(qt_cm_ch_submit(t_id('ch2'), current_setting('qt.ansB')::jsonb)->>'why' = 'state', 'a declined challenge is closed');
select t_ok(qt_cm_ch_create('00000000-0000-0000-0000-000000821a03', 'obligations', 5, array['T821-01'])->>'why' = 'bank', 'too few questions: refused');
select t_keep('ch3', qt_cm_ch_create('00000000-0000-0000-0000-000000821a03', 'mixed', 5));
reset role;
update qt_cm_qcm_challenges set expires_at = now() - interval '1 minute' where id = t_id('ch3');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a02');
select t_ok(qt_cm_ch_submit(t_id('ch3'), current_setting('qt.ansB')::jsonb)->>'why' = 'state'
            and (select e->>'status' = 'expired' from jsonb_array_elements(qt_cm_ch_list()->'items') e where (e->>'id')::bigint = t_id('ch3')),
            'after seven days: expired');

-- 17) الحفظ والمشاركة والأكثر تفاعلاً
select t_ok((qt_cm_save(t_id('p1'))->>'saved')::boolean, 'B saves A''s post');
select t_ok(t_has(qt_cm_feed('saved'), t_id('p1')), 'it is under «saved»');
select t_ok(not (qt_cm_save(t_id('p1'))->>'saved')::boolean, 'and unsaves it');
select t_ok(not t_has(qt_cm_feed('saved'), t_id('p1')), 'gone from «saved»');
select t_ok((qt_cm_share(t_id('p1'))->>'n')::int = 1, 'a share is counted');
select t_ok((qt_cm_share(t_id('p1'))->>'n')::int = 1, 'once per account');
select t_ok((qt_cm_feed('all', '', '', 'top')->'items'->0->>'id')::bigint = t_id('p1'), '«most interactive» puts the most liked, gifted and quoted post first');

-- 18) لوحة المؤلف
reset role;
set role service_role;
select t_ok((qt_cm_admin_act('ban', null, null, '00000000-0000-0000-0000-000000821a04', 'إعلانات متكررة')->>'ok')::boolean, 'the author bans D');
reset role;
select t_ok((select is_banned and ban_by = 'admin' from qt_cm_users where uid = '00000000-0000-0000-0000-000000821a04'), 'suspended by the author');
set role service_role;
select t_ok((qt_cm_admin_act('unban', null, null, '00000000-0000-0000-0000-000000821a04')->>'ok')::boolean, 'and lifts it');
reset role;
select t_ok((select not is_banned and strikes_count = 0 from qt_cm_users where uid = '00000000-0000-0000-0000-000000821a04'), 'strikes reset');
set role service_role;
select t_ok(qt_cm_admin_act('word_add', 'insult', null, null, 'تجربةمحظورة')->>'word' = 'تجربهمحظوره', 'the author adds a word');
select t_ok(qt_cm_l1('نص فيه تجربةمحظورة')->>'why' = 'insult', 'the filter applies it at once');
select t_ok((qt_cm_admin_act('word_del', null, null, null, 'تجربةمحظورة')->>'deleted')::boolean, 'and removes it');
select t_ok(qt_cm_l1('نص فيه تجربةمحظورة')->>'act' = 'ok', 'gone');
select t_ok((qt_cm_admin_act('delete', 'post', t_id('p2'))->>'ok')::boolean, 'the author deletes a post for good');
select qt_cm_admin_act('approve', 'comment', t_id('c2'));
select t_ok((qt_cm_admin_queue()->'stats'->>'users')::int >= 9 and jsonb_array_length(qt_cm_admin_words()->'items') > 100, 'the author''s numbers and word list');
reset role;
select t_ok(not exists (select 1 from qt_cm_posts where id = t_id('p2')) and exists (select 1 from qt_cm_moderation_logs where action = 'delete' and target_id = t_id('p2')),
            'gone; the log keeps the decision without the text');
select t_ok((select status from qt_cm_comments where id = t_id('c2')) = 'published' and (select strikes_count from qt_cm_users where uid = '00000000-0000-0000-0000-000000821a02') = 0,
            'approving a word-list review publishes it, with no strike to return');

-- 19) الإيقاف لا يُتجاوز بحذف الحساب
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a09');
select qt_cm_me('cm821hamza', 9);
reset role;
set role service_role;
select qt_cm_admin_act('ban', null, null, '00000000-0000-0000-0000-000000821a09', 'انتحال صفة');
reset role;
select t_ok(exists (select 1 from qt_cm_ban_keys where uid = '00000000-0000-0000-0000-000000821a09' and k = md5('qt_cm:google:sub-821-09')), 'the ban keeps the fingerprint');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a09');
select t_ok(qt_forget('cm821hamza')->>'account' = 'deleted', 'H deletes the whole account');
reset role;
select t_ok(not exists (select 1 from qt_cm_users where uid = '00000000-0000-0000-0000-000000821a09')
            and (select uid is null and until < now() + interval '366 days' and until > now() + interval '364 days' from qt_cm_ban_keys where k = md5('qt_cm:google:sub-821-09')),
            'its data is gone; the fingerprint alone stays, one year');
insert into auth.users(id, is_anonymous) values ('00000000-0000-0000-0000-000000821a0a', false);
insert into auth.identities(user_id, provider, provider_id) values ('00000000-0000-0000-0000-000000821a0a', 'google', 'sub-821-09');
insert into qt_profiles(alias, owner, seed, secret_hash) values ('cm821hamza2', '00000000-0000-0000-0000-000000821a0a', 10, 'x');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a0a');
select t_ok((qt_cm_me('cm821hamza2', 10)->'profile'->>'banned')::boolean, 'the same Google account comes back as a new account: still suspended');
reset role;
select t_ok((select ban_why = 'evasion' from qt_cm_users where uid = '00000000-0000-0000-0000-000000821a0a')
            and exists (select 1 from qt_cm_ban_keys where uid = '00000000-0000-0000-0000-000000821a0a' and until = 'infinity'), 'as an evasion');
set role service_role;
select qt_cm_admin_act('unban', null, null, '00000000-0000-0000-0000-000000821a0a');
reset role;
select t_ok(not exists (select 1 from qt_cm_ban_keys where k = md5('qt_cm:google:sub-821-09')), 'lifting the ban erases the fingerprint');

-- 20) حذف بيانات المجتمع، ونقل ملكية المجموعات، والحذف الكامل
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a04');
select t_ok(not (qt_cm_forget()->>'kept_ban')::boolean, 'D deletes its community data');
reset role;
select t_ok(not exists (select 1 from qt_cm_users where uid = '00000000-0000-0000-0000-000000821a04')
            and not exists (select 1 from qt_cm_posts where uid = '00000000-0000-0000-0000-000000821a04')
            and not exists (select 1 from qt_cm_follows where follower = '00000000-0000-0000-0000-000000821a04' or followee = '00000000-0000-0000-0000-000000821a04')
            and not exists (select 1 from qt_cm_group_members where uid = '00000000-0000-0000-0000-000000821a04')
            and not exists (select 1 from qt_cm_reports where target_uid = '00000000-0000-0000-0000-000000821a04'),
            'profile, posts, follows, memberships, reports about it: all gone');
select t_ok(exists (select 1 from qt_tok_wallet where uid = '00000000-0000-0000-0000-000000821a04') and exists (select 1 from qt_profiles where alias = 'cm821driss'),
            'the app account and wallet stay');
set role service_role;
select qt_cm_admin_act('ban', null, null, '00000000-0000-0000-0000-000000821a0b', 'test');
reset role;
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a0b');
select t_ok((qt_cm_forget()->>'kept_ban')::boolean, 'a suspended user deletes its data: the suspension alone stays');
reset role;
select t_ok((select is_banned and name like 'deleted %' and posts_count = 0 and eula_v is null from qt_cm_users where uid = '00000000-0000-0000-0000-000000821a0b'),
            'nothing else of it');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a01');
select qt_cm_forget();
reset role;
select t_ok((select owner_id = '00000000-0000-0000-0000-000000821a02' from qt_cm_groups where id = t_id('g1'))
            and (select role = 'owner' from qt_cm_group_members where group_id = t_id('g1') and uid = '00000000-0000-0000-0000-000000821a02'),
            'A''s public group passes to its oldest member');
select t_ok((select owner_id = '00000000-0000-0000-0000-000000821a03' from qt_cm_groups where id = t_id('g2'))
            and (select role = 'owner' from qt_cm_group_members where group_id = t_id('g2') and uid = '00000000-0000-0000-0000-000000821a03'),
            'the private one to its moderator');
select t_ok(not exists (select 1 from qt_cm_groups where id = t_id('g3')), 'a group with nobody left is deleted');
select t_ok(not exists (select 1 from qt_cm_posts where uid = '00000000-0000-0000-0000-000000821a01')
            and (select quoted_post_id is null and quote_snapshot is null from qt_cm_posts where id = t_id('q1')), 'A''s posts are gone, and quotes of them keep nothing');
select t_ok((select bal from qt_tok_wallet where uid = '00000000-0000-0000-0000-000000821a01') = 1002, 'the tokens A received stay in its wallet');
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a02');
select t_ok(qt_forget('cm821badr')->>'account' = 'deleted', 'B (Google) deletes the whole account');
reset role;
select t_ok(not exists (select 1 from qt_cm_users where uid = '00000000-0000-0000-0000-000000821a02')
            and not exists (select 1 from qt_cm_groups where id = t_id('g1'))
            and not exists (select 1 from qt_cm_qcm_challenges where challenger_id = '00000000-0000-0000-0000-000000821a02')
            and not exists (select 1 from qt_cm_friends where a = '00000000-0000-0000-0000-000000821a02' or b = '00000000-0000-0000-0000-000000821a02')
            and (select count(*) from qt_cm_reports where reporter = '00000000-0000-0000-0000-000000821a02') = 0,
            'its community data go with it (its last group too), and its reports lose its name');
select t_ok((select friends_count from qt_cm_users where uid = '00000000-0000-0000-0000-000000821a03') = 0, 'its friend''s counter follows');

-- 21) الصلاحيات: الجداول مغلقة، والإشراف ولوحة المؤلف للخادم وحده
set role anon;
select set_config('request.jwt.claims', '', false);
do $$ begin perform qt_cm_feed(); raise exception 'FAIL: anon reads the feed'; exception when insufficient_privilege then null; end $$;
do $$ begin perform qt_cm_post_create('article', '', 'x'); raise exception 'FAIL: anon posts'; exception when insufficient_privilege then null; end $$;
reset role;
set role authenticated;
select t_as('00000000-0000-0000-0000-000000821a03');
do $$ begin perform 1 from qt_cm_posts limit 1; raise exception 'FAIL: client reads the posts table'; exception when insufficient_privilege then null; end $$;
do $$ begin update qt_cm_users set strikes_count = 0, is_banned = false where uid = auth.uid(); raise exception 'FAIL: client edits its strikes'; exception when insufficient_privilege then null; end $$;
do $$ begin update qt_cm_posts set likes_count = 999; raise exception 'FAIL: client edits counters'; exception when insufficient_privilege then null; end $$;
do $$ begin update qt_tok_wallet set bal = 99999 where uid = auth.uid(); raise exception 'FAIL: client edits its balance'; exception when insufficient_privilege then null; end $$;
do $$ begin update qt_cm_qcm_challenges set opponent_score = 10; raise exception 'FAIL: client edits a score'; exception when insufficient_privilege then null; end $$;
do $$ begin perform 1 from qt_cm_ban_keys limit 1; raise exception 'FAIL: client reads fingerprints'; exception when insufficient_privilege then null; end $$;
do $$ begin perform 1 from qt_cm_words limit 1; raise exception 'FAIL: client reads the word list'; exception when insufficient_privilege then null; end $$;
do $$ begin perform qt_cm_mod_apply('post', 1, 'SAFE'); raise exception 'FAIL: client publishes'; exception when insufficient_privilege then null; end $$;
do $$ begin perform qt_cm_mod_next(auth.uid(), 'post', 1); raise exception 'FAIL: client takes items to check'; exception when insufficient_privilege then null; end $$;
do $$ begin perform qt_cm_admin_act('unban', null, null, auth.uid()); raise exception 'FAIL: client acts as the author'; exception when insufficient_privilege then null; end $$;
do $$ begin perform qt_cm_admin_queue(); raise exception 'FAIL: client reads the queue'; exception when insufficient_privilege then null; end $$;
do $$ begin perform qt_cm_wipe(auth.uid(), false); raise exception 'FAIL: client calls the wipe helper'; exception when insufficient_privilege then null; end $$;
do $$ begin perform qt_cm_hit('post', 999); raise exception 'FAIL: client calls the rate helper'; exception when insufficient_privilege then null; end $$;
do $$ begin perform qt_cm_l1('x'); raise exception 'FAIL: client probes the filter'; exception when insufficient_privilege then null; end $$;
do $$ begin perform qt_cm_idkeys(auth.uid()); raise exception 'FAIL: client reads fingerprints'; exception when insufficient_privilege then null; end $$;
select set_config('request.jwt.claims', '{"role":"authenticated"}', false);
select t_ok(qt_cm_me()->>'why' = 'auth' and qt_cm_feed()->>'why' = 'auth' and qt_cm_forget()->>'why' = 'auth', 'no user in the session: nothing');
reset role;

delete from qt_profiles where alias like 'cm821%' or alias = 'المحكمة الإدارية';
delete from qt_tok_wallet where uid::text like '00000000-0000-0000-0000-000000821a%';
delete from qt_tok_ledger where uid::text like '00000000-0000-0000-0000-000000821a%';
delete from auth.users where id::text like '00000000-0000-0000-0000-000000821a%';
delete from qt_kb where id like 'T821-%';
delete from qt_cm_ban_keys; delete from qt_cm_rate; delete from qt_cm_moderation_logs;
drop table if exists auth.identities;
select 'ALL V8.21 CHECKS PASSED' as result;
