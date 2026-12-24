-- =========================================================================
-- قانون تاهيرو v8.23 — بحث TAHIRO AI في مصادر التطبيق من جديد، و«مجتمع القانونيين» مصدراً، ومشاركة النصوص والقرارات فيه
--
-- لماذا: قِيس البحث القديم في مكتبة القوانين بأسئلة البنك نفسها (سؤال البنك دون رقم مادته، والمعيار أن تأتي مادته في النتائج):
--   وجد المادة الصحيحة في العشر الأولى لـ 9٪ من الأسئلة وحدها، وفي الأولى لـ 3٪، في ثانية تقريباً لكل بحث. وأسبابه ثلاثة:
--   1) التطبيع قبل التجذيع (qt_norm ثم مُجذِّع Snowball العربي) يغيّر الجذع: «الحضانة» ← «حضانه» و«حضانة» ← «حضان»، و«المسؤولية»
--      ← «مسووليه» و«مسؤولية» ← «مسوول»، فلا يلتقي سؤال الطالب بنص المادة؛ و«والرضا» و«فالمشغل» تبقى بسوابقها.
--   2) لا كلمات وظيفية في التهيئة العربية لـ Postgres: «من» و«في» و«التي» و«يجب» جذوع يطابقها كل نص، فتغلب على الكلمات المعبّرة.
--   3) الترتيب بكثافة التطابق دون وزن لندرة الكلمة.
--   والبحث الجديد على العينة نفسها (300 سؤال من الفروع كلها): المادة الصحيحة في العشر الأولى لـ 83٪، وفي الأولى لـ 63٪، في عُشر ثانية.
--
-- المقطِّع الجديد qt_toks: تطبيع (التشكيل والتطويل، وصور الألف والياء والتاء المربوطة والهمزة، والأرقام، والحروف اللاتينية بلا نبر)،
--   ثم حذف الكلمات الوظيفية (الفصحى والدارجة والفرنسية والإنجليزية)، ثم تجذيع خفيف على طريقة light10 (الواو، ثم أداة التعريف بسوابقها،
--   ثم الألف الأخيرة واللواحق الشائعة، ويبقى حرفان على الأقل؛ والكلمة التي تبدأ بواو أو بصيغة «الت» من الكلمة صورتان)، ثم أزواج الكلمات
--   المتجاورة («فتر_اختبار»، «فصل_تعسف»). الكلمات في عمود tk بفهرس GIN (للقوانين والبنك والقرارات والمنشورات)، وأزواج المواد والأسئلة
--   في عمود tb بلا فهرس: تُرجّح بها النصوص التي جلبتها الكلمات، ووزن الزوج مجموع وزني كلمتيه (قِيس: كالتواتر الحقيقي، 83٪ و63٪).
--   والحجم محسوب لخطة Supabase المجانية (500 م.ب): فهرس الأزواج وحده كان 70 م.ب؛ ولا جداول تواتر (يُعدّ تواتر كلمات السؤال ساعتها
--   من الفهرس، بسقف)، ولا أزواج لنصوص القرارات الطويلة، والمكتبة الخاصة (36 ألف مقطع) على فهرسها القديم نفسه بسؤال مُنقّى من الكلمات
--   الوظيفية. فالزيادة نحو 65 م.ب بالملء كما في الإنتاج؛ والملء يتوقف إن بلغت القاعدة 460 م.ب (فيبقى البحث القديم ولا تمتلئ القاعدة).
-- البحث (qt_law_find وqt_kb_find وqt_juris_find وqt_doc_find وqt_cm_find): مجموع وزن ندرة كلمات السؤال التي في النص، مقسوماً على
--   وزن كلمات السؤال كلها، مع جزاء يسير لطول النص، وترجيح القوانين المرجّحة (لا حصرها). والكلمات الشائعة جداً لا تجلب نصوصاً.
--   وقبل ملء الأعمدة (الخطوة 5هـ من أداة النشر، على دفعات) تعود كل دالة إلى البحث القديم، فلا ينقطع شيء.
--
-- «مجتمع القانونيين»:
--   • مصدر لـ TAHIRO AI بعد المكتبة الخاصة وقبل معرفته (qt_cm_find): المنشورات المنشورة في الصفحة العامة وحدها (لا المجموعات)،
--     من حساب غير موقوف، ولا حظر بينه وبين السائل؛ وتُعرض تحت الجواب بروابطها.
--   • مشاركة مادة من النصوص القانونية أو قرار لمحكمة النقض في منشور (ref_kind وref_id، وqt_cm_post_create بمعامل p_ref)؛ والسؤال من
--     البنك كما كان (qid). يُتحقق من وجود المرفق في مكتبة الخادم، ويُعرض في المنشور بنصه من المكتبة نفسها (لا مما يرسله العميل).
-- قابلة لإعادة التشغيل، وتُطبَّق بعد 20261223020000_qanoun_tahiro_v821.sql
-- =========================================================================

-- ---------- 1) المقطِّع ----------
create or replace function public.qt_n2(p text) returns text
language sql immutable parallel safe set search_path = public as $$
  select translate(regexp_replace(lower(coalesce(p, '')), '[ً-ٰٟـ]', '', 'g'),
                   'أإآٱىةؤئیکۀ٠١٢٣٤٥٦٧٨٩àâäéèêëîïôöùûüç', 'اااايهوييكه0123456789aaaeeeeiioouuuc')
$$;

-- الكلمات الوظيفية بصورتها بعد التطبيع (كائن jsonb: بحث ثنائي في مفاتيحه)
create or replace function public.qt_stop() returns jsonb
language sql immutable parallel safe as $$
  select '{"من":1,"في":1,"علي":1,"الي":1,"عن":1,"ان":1,"انه":1,"انها":1,"لا":1,"ما":1,"هل":1,"هي":1,"هو":1,"هم":1,"هن":1,"هما":1,
    "التي":1,"الذي":1,"الذين":1,"اللذان":1,"اللتان":1,"اللواتي":1,"اللاتي":1,"اللتين":1,"اللذين":1,"هذا":1,"هذه":1,"هذان":1,"هاتان":1,"ذلك":1,
    "تلك":1,"هولاء":1,"اولئك":1,"او":1,"ام":1,"ثم":1,"كل":1,"بعض":1,"غير":1,"قد":1,"لم":1,"لن":1,"كان":1,"كانت":1,"يكون":1,"تكون":1,"يكن":1,
    "تكن":1,"كانوا":1,"يجب":1,"يمكن":1,"كيف":1,"متي":1,"اين":1,"لماذا":1,"ماذا":1,"اي":1,"اذا":1,"حتي":1,"بين":1,"عند":1,"مع":1,"بعد":1,
    "قبل":1,"حيث":1,"لكن":1,"بل":1,"عليه":1,"عليها":1,"عليهم":1,"فيه":1,"فيها":1,"فيهم":1,"منه":1,"منها":1,"منهم":1,"له":1,"لها":1,"لهم":1,
    "به":1,"بها":1,"بهم":1,"ذات":1,"ذو":1,"ذوي":1,"مثل":1,"كما":1,"اما":1,"الا":1,"ليس":1,"ليست":1,"جميع":1,"ضمن":1,"لدي":1,"نحو":1,"خلال":1,
    "فقط":1,"ايضا":1,"هناك":1,"هنا":1,"وهو":1,"وهي":1,"وفي":1,"ومن":1,"وما":1,"ولا":1,"واذا":1,"وان":1,"فان":1,"بان":1,"لان":1,"كانه":1,
    "اذ":1,"اذن":1,"عما":1,"مما":1,"فيما":1,"بما":1,"لما":1,"كلما":1,"سواء":1,"وكل":1,"السوال":1,"سوال":1,"الجواب":1,"جواب":1,"اجب":1,
    "اشرح":1,"عرف":1,"وضح":1,"شرح":1,"حسب":1,"وفق":1,"وفقا":1,"طبقا":1,"بمقتضي":1,"بموجب":1,"نص":1,"ينص":1,"تنص":1,"المذكور":1,
    "المذكوره":1,"الفرق":1,"يا":1,"شكرا":1,"واش":1,"شنو":1,"شنوه":1,"شنا":1,"علاش":1,"كيفاش":1,"فين":1,"ديال":1,"ديالي":1,"ديالو":1,
    "دابا":1,"بزاف":1,"واخا":1,"مزيان":1,"راه":1,"راني":1,"كاين":1,"كاينه":1,"ماشي":1,"غادي":1,"باش":1,"حيت":1,"شي":1,"هاد":1,"هادي":1,
    "هادا":1,"هادو":1,"بغيت":1,"عافاك":1,"هادشي":1,"داكشي":1,"لي":1,"اللي":1,"كي":1,"فاش":1,
    "le":1,"la":1,"les":1,"de":1,"des":1,"du":1,"un":1,"une":1,"et":1,"ou":1,"en":1,"est":1,"que":1,"qui":1,"quoi":1,"quel":1,"quelle":1,
    "quels":1,"quelles":1,"pour":1,"par":1,"sur":1,"dans":1,"au":1,"aux":1,"avec":1,"ce":1,"cette":1,"ces":1,"son":1,"sa":1,"ses":1,"il":1,
    "elle":1,"ils":1,"elles":1,"je":1,"tu":1,"nous":1,"vous":1,"ne":1,"pas":1,"se":1,"sont":1,"qu":1,"comment":1,"quand":1,"the":1,"an":1,
    "of":1,"to":1,"in":1,"on":1,"for":1,"and":1,"or":1,"is":1,"are":1,"what":1,"which":1,"who":1,"how":1,"when":1,"does":1,"do":1,"can":1,
    "be":1,"by":1,"with":1,"as":1,"at":1,"from":1,"that":1,"this":1,"it":1,"its":1,"was":1,"were":1,"under":1,"about":1}'::jsonb
$$;

-- كلمة مطبَّعة ← جذعها: أداة التعريف بسوابقها (وال، بال، كال، فال، ال، لل) إن بقي حرفان، ثم الألف الأخيرة إن بقيت أربعة، ثم أطول
-- لاحقة من (ها، ان، ات، ون، ين، يه، ه، ي) إن بقي حرفان، ثم لاحقة جمع ثانية (ات، ون، ين، ان) إن بقيت ثلاثة: فـ«القانونية» و«القانون»
-- جذع واحد، و«التأمينات» و«التأمين» كذلك (قِيس على أسئلة البنك: لا نقص، واتساق أكثر). والكلمة اللاتينية بلا s/x الجمع، والرقم كما هو.
create or replace function public.qt_stem1(w text) returns text
language sql immutable parallel safe as $$
  select case when w ~ '^[a-z]' then regexp_replace(w, '^(.{4,}?)(s|x)$', '\1')
              when w ~ '^[0-9]' then w
              else regexp_replace(regexp_replace(regexp_replace(regexp_replace(w, '^(وال|بال|كال|فال|ال|لل)(..)', '\2'),
                                                                '^(....+)ا$', '\1'),
                                                 '^(..+?)(ها|ان|ات|ون|ين|يه|ه|ي)$', '\1'),
                                  '^(...+?)(ات|ون|ين|ان)$', '\1') end
$$;

-- نص ← كلماته المجذَّعة وأزواجها المتجاورة، دون تكرار. الواو الأولى عطفٌ في «والعقد» ومن الكلمة في «وكالة»: تُحذف ويُبقى معها جذع
-- الكلمة كاملة؛ و«ال» أداة تعريف في «التعويض» ومن الكلمة في «التزام» و«التماس» و«التحاق» (صيغة افتعل من جذر أوله لام): للثانية
-- الصورتان (ولا تُكرَّر الأولى فيُحسب وزنها مرتين). والأرقام وحدها لا تدخل، والأرقام المنقوطة (أرقام القوانين: 65.99) تدخل.
drop function if exists public.qt_toks(text);
create or replace function public.qt_toks(p text, p_pairs boolean default true) returns text[]
language sql immutable parallel safe set search_path = public as $$
  with t as (
    select x.m[1] as w, x.i from regexp_matches(qt_n2(p), '[0-9]+(?:[./][0-9]+)+|[a-z]{2,}|[ء-ي]{2,}', 'g') with ordinality as x(m, i)
  ), k as (
    select t.i, t.w from t where not (qt_stop() ? t.w) and t.w !~ '^[0-9]+$'
  ), s as (
    select k.i, qt_stem1(case when k.w ~ '^و...' then substr(k.w, 2) else k.w end) as st,
           case when k.w ~ '^و...' then qt_stem1(k.w)
                when k.w ~ '^الت(زام|ماس|حاق|قاط|باس|فات|يام)' then regexp_replace(regexp_replace(k.w, '^(....+)ا$', '\1'), '^(..+?)(ها|ان|ات|ون|ين|يه|ه|ي)$', '\1') end as alt
      from k
  ), r as (
    select s.st, s.alt, lead(s.st) over (order by s.i) as nx from s where length(s.st) >= 2
  ), u as (
    select r.st as tok from r
    union select r.alt from r where r.alt is not null and length(r.alt) >= 2
    union select r.st || '_' || r.nx from r where p_pairs and r.nx is not null
  )
  select coalesce(array_agg(u.tok order by u.tok), '{}') from u
$$;

-- حجم كل مصدر ومتوسط طول نصوصه (لوزن الندرة وجزاء الطول)؛ وصفّه علامة أن أعمدته مُلئت كلها
create table if not exists public.qt_tok_stat (what text primary key, n int not null, av real not null, at timestamptz not null default now());
alter table public.qt_tok_stat enable row level security;
revoke all on public.qt_tok_stat from anon, authenticated;

-- ---------- 2) الأعمدة والمشغّلات والفهارس ----------
alter table public.qt_law_articles add column if not exists tk text[];
alter table public.qt_law_articles add column if not exists tb text[];         -- أزواج الكلمات المتجاورة (بلا فهرس)
alter table public.qt_kb           add column if not exists tk text[];
alter table public.qt_kb           add column if not exists tb text[];
alter table public.qt_juris        add column if not exists tk text[];
alter table public.qt_juris        add column if not exists tka text[];         -- العنوان والقاعدة والمواضيع (وزنها ضعف النص)
alter table public.qt_cm_posts     add column if not exists tk text[];
alter table public.qt_cm_posts     add column if not exists ref_kind text;
alter table public.qt_cm_posts     add column if not exists ref_id text;
do $$ begin
  alter table public.qt_cm_posts add constraint qt_cm_posts_ref check (
    (ref_kind is null and ref_id is null) or (ref_kind in ('law', 'ju') and char_length(ref_id) between 3 and 80));
exception when duplicate_object then null; end $$;


-- نص كل مصدر كما يُقطَّع
create or replace function public.qt_kb_text(r public.qt_kb) returns text
language sql immutable parallel safe as $$
  select coalesce(r.stem, '') || ' ' || coalesce((select string_agg(x, ' ') from jsonb_array_elements_text(
           case when jsonb_typeof(r.options) = 'array' then r.options else '[]'::jsonb end) x), '') || ' ' ||
         coalesce(r.explain, '') || ' ' || coalesce(r.law, '')
$$;

-- كلمات المقطِّع ← مفرداتها (p_bi = false) أو أزواجها (p_bi = true)
create or replace function public.qt_tk_part(p text[], p_bi boolean) returns text[]
language sql immutable parallel safe as $$
  select coalesce(array_agg(t order by t), '{}') from unnest(p) t where (strpos(t, '_') > 0) = p_bi
$$;

create or replace function public.qt_tk_law() returns trigger
language plpgsql set search_path = public as $$
declare v text[];
begin
  if tg_op = 'INSERT' or new.tk is null or new.body is distinct from old.body or new.path is distinct from old.path then
    v := case when coalesce(new.body, '') = '' then '{}'::text[] else qt_toks(new.body || ' ' || coalesce(new.path, '')) end;
    new.tk := qt_tk_part(v, false);
    new.tb := qt_tk_part(v, true);
  end if;
  return new;
end $$;
drop trigger if exists qt_tk_law on public.qt_law_articles;
create trigger qt_tk_law before insert or update on public.qt_law_articles for each row execute function public.qt_tk_law();

create or replace function public.qt_tk_kb() returns trigger
language plpgsql set search_path = public as $$
declare v text[];
begin
  if tg_op = 'INSERT' or new.tk is null or new.stem is distinct from old.stem or new.options is distinct from old.options
     or new.explain is distinct from old.explain or new.law is distinct from old.law then
    v := qt_toks(qt_kb_text(new));
    new.tk := qt_tk_part(v, false);
    new.tb := qt_tk_part(v, true);
  end if;
  return new;
end $$;
drop trigger if exists qt_tk_kb on public.qt_kb;
create trigger qt_tk_kb before insert or update on public.qt_kb for each row execute function public.qt_tk_kb();

create or replace function public.qt_tk_juris() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.tk is null or new.title is distinct from old.title or new.principle is distinct from old.principle
     or new.topict is distinct from old.topict or new.body is distinct from old.body then
    new.tka := qt_toks(coalesce(new.title, '') || ' ' || coalesce(new.principle, '') || ' ' || coalesce(new.topict, ''));
    new.tk := (select coalesce(array_agg(distinct x), '{}') from unnest(new.tka || qt_toks(left(new.body, 20000), false)) x);
  end if;
  return new;
end $$;
drop trigger if exists qt_tk_juris on public.qt_juris;
create trigger qt_tk_juris before insert or update on public.qt_juris for each row execute function public.qt_tk_juris();


-- المنشور: النص المُطبَّع للفلترة (كما في v8.21) وكلماته للبحث، عند كل تغيير في العنوان أو النص
create or replace function public.qt_cm_t_post_b() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.title is distinct from old.title or new.body is distinct from old.body then
    new.norm := qt_cm_norm(new.title || ' ' || new.body);
    new.tk := qt_toks(new.title || ' ' || new.body);
  elsif new.tk is null then
    new.tk := qt_toks(new.title || ' ' || new.body);
  end if;
  -- حُذف المنشور الأصلي: لا يبقى في الاقتباس شيء من نصه ولا اسم كاتبه
  if tg_op = 'UPDATE' and new.post_type = 'quote' and new.quoted_post_id is null and old.quoted_post_id is not null then
    new.quote_snapshot := null;
  end if;
  return new;
end $$;

create index if not exists qt_law_articles_tk on public.qt_law_articles using gin (tk);
create index if not exists qt_kb_tk           on public.qt_kb using gin (tk);
create index if not exists qt_juris_tk        on public.qt_juris using gin (tk);
create index if not exists qt_cm_posts_tk     on public.qt_cm_posts using gin (tk) where status = 'published' and group_id is null;
-- ما لم يُقطَّع بعد (يفرغ بعد الخطوة 1ب)
create index if not exists qt_law_articles_tk0 on public.qt_law_articles (slug) where tk is null;
create index if not exists qt_kb_tk0           on public.qt_kb (id) where tk is null;
create index if not exists qt_juris_tk0        on public.qt_juris (id) where tk is null;
create index if not exists qt_cm_posts_tk0     on public.qt_cm_posts (id) where tk is null;

-- ---------- 3) التواتر والملء على دفعات ----------
create or replace function public.qt_tok_df(p_what text) returns int
language plpgsql security definer set search_path = public as $$
begin
  -- حجم المصدر ومتوسط عدد كلماته وحدهما (التواتر يُعدّ ساعة البحث من الفهرس)؛ ومصدر فارغ لا علامة له فيبقى البحث القديم
  if p_what = 'law' then
    insert into qt_tok_stat (what, n, av, at) select 'law', count(*), coalesce(avg(cardinality(tk) + coalesce(cardinality(tb), 0)), 0), now()
      from qt_law_articles where body <> ''
      on conflict (what) do update set n = excluded.n, av = excluded.av, at = excluded.at;
  elsif p_what = 'kb' then
    insert into qt_tok_stat (what, n, av, at) select 'kb', count(*), coalesce(avg(cardinality(tk) + coalesce(cardinality(tb), 0)), 0), now() from qt_kb
      on conflict (what) do update set n = excluded.n, av = excluded.av, at = excluded.at;
  elsif p_what = 'juris' then
    insert into qt_tok_stat (what, n, av, at) select 'juris', count(*), coalesce(avg(cardinality(tk)), 0), now() from qt_juris
      on conflict (what) do update set n = excluded.n, av = excluded.av, at = excluded.at;
  else
    return 0;
  end if;
  delete from qt_tok_stat where what = p_what and n = 0;
  return (select coalesce(max(n), 0) from qt_tok_stat where what = p_what);
end $$;

-- الملء: ما لم يُقطَّع من مصدرٍ، حتى p_n صفاً في الطلب؛ وحين لا يبقى شيء يُحسب حجم المصدر. تكرره أداة النشر حتى left = 0.
-- ولا يملأ شيئاً إن بلغت القاعدة 460 م.ب (full): يبقى البحث القديم، ولا تقترب القاعدة من حد الخطة المجانية (500 م.ب).
-- p_what = status: ما بقي في كل مصدر، وحجم القاعدة (mb)، دون ملء
create or replace function public.qt_tok_fill(p_what text, p_n int default 500) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_n int := 0; v_left int := 0; v_lim int := least(greatest(coalesce(p_n, 500), 1), 5000); v_df int;
        v_mb int := (pg_database_size(current_database()) / 1048576)::int;
begin
  if p_what = 'status' then
    return jsonb_build_object(
      'law', (select count(*) from qt_law_articles where tk is null), 'kb', (select count(*) from qt_kb where tk is null),
      'juris', (select count(*) from qt_juris where tk is null), 'cm', (select count(*) from qt_cm_posts where tk is null),
      'ready', coalesce((select jsonb_object_agg(what, n) from qt_tok_stat), '{}'::jsonb), 'mb', v_mb);
  end if;
  if v_mb >= 460 and p_what in ('law', 'kb', 'juris') then
    return jsonb_build_object('what', p_what, 'done', 0, 'full', true, 'mb', v_mb, 'ready', exists (select 1 from qt_tok_stat where what = p_what));
  end if;
  if p_what = 'law' then
    update qt_law_articles a set tk = qt_tk_part(x.v, false), tb = qt_tk_part(x.v, true)
      from (select y.slug, y.n, case when y.body = '' then '{}'::text[] else qt_toks(y.body || ' ' || coalesce(y.path, '')) end as v
              from qt_law_articles y where y.tk is null limit v_lim) x
     where a.slug = x.slug and a.n = x.n;
    get diagnostics v_n = row_count;
    select count(*) into v_left from qt_law_articles where tk is null;
  elsif p_what = 'kb' then
    update qt_kb k set tk = qt_tk_part(x.v, false), tb = qt_tk_part(x.v, true)
      from (select y.id, qt_toks(qt_kb_text(y)) as v from qt_kb y where y.tk is null limit v_lim) x
     where k.id = x.id;
    get diagnostics v_n = row_count;
    select count(*) into v_left from qt_kb where tk is null;
  elsif p_what = 'juris' then
    update qt_juris j set tka = qt_toks(coalesce(j.title, '') || ' ' || coalesce(j.principle, '') || ' ' || coalesce(j.topict, '')),
                          tk = (select coalesce(array_agg(distinct x), '{}') from unnest(
                                  qt_toks(coalesce(j.title, '') || ' ' || coalesce(j.principle, '') || ' ' || coalesce(j.topict, ''))
                                  || qt_toks(left(j.body, 20000), false)) x)
     where j.id in (select x.id from qt_juris x where x.tk is null limit v_lim);
    get diagnostics v_n = row_count;
    select count(*) into v_left from qt_juris where tk is null;
  elsif p_what = 'cm' then
    update qt_cm_posts p set tk = qt_toks(p.title || ' ' || p.body) where p.id in (select x.id from qt_cm_posts x where x.tk is null limit v_lim);
    get diagnostics v_n = row_count;
    select count(*) into v_left from qt_cm_posts where tk is null;
    return jsonb_build_object('what', p_what, 'done', v_n, 'left', v_left);
  else
    return jsonb_build_object('what', p_what, 'error', 'what');
  end if;
  if v_left = 0 and (v_n > 0 or not exists (select 1 from qt_tok_stat where what = p_what)) then
    v_df := qt_tok_df(p_what);
    delete from qt_ai_cache where kind in ('chat', 'ask', 'map', 'explain', 'compare', 'cards', 'essay');   -- بُنيت على البحث القديم
  end if;
  return jsonb_build_object('what', p_what, 'done', v_n, 'left', v_left, 'ready', exists (select 1 from qt_tok_stat where what = p_what), 'mb', v_mb);
end $$;

-- ---------- 4) البحث ----------
-- وزن الكلمة: ln(1 + (N − df + 0.5) / (df + 0.5))، ووزن الزوج المتجاور 0.6 من مجموع وزني كلمتيه (يُرجَّح به أعلى 150 نصاً جلبته
-- الكلمات، والأزواج بلا فهرس)؛ والكلمة التي في أكثر من عُشر النصوص لا تجلب نصاً
-- (ولا تُستبعد إن كان السؤال كله كلمات شائعة: ثلاثة أعشار حينها). الدرجة = وزن ما في النص ÷ وزن كلمات السؤال المفردة،
-- مقسومةً على (1 + 0.3 × ln(1 + طول النص ÷ المتوسط))، وفي 1.3 للقوانين المرجّحة (p_prefer)؛ ولا يُقبل نص دون خُمس وزن السؤال.
-- p_slugs حصرٌ (كما في qt_law_search)، وp_prefer ترجيحٌ دون حصر.
create or replace function public.qt_law_find(p_q text, p_limit int default 8, p_slugs text[] default null, p_prefer text[] default null)
returns table(slug text, n text, label text, path text, body text, notes jsonb, title text, word text, stale jsonb, score real)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare v_n real; v_av real; v_lim int;
begin
  select s.n, s.av into v_n, v_av from qt_tok_stat s where s.what = 'law';
  if v_n is null then
    return query select * from qt_law_search(p_q, p_limit, coalesce(nullif(p_slugs, '{}'), nullif(p_prefer, '{}')));
    return;
  end if;
  v_lim := ceil(0.3 * v_n)::int + 1;                  -- التواتر يُعدّ من الفهرس حتى ثلاثة أعشار المصدر (وما فوقها شائع لا يجلب نصاً)
  return query
  with q as (select distinct x.t from unnest(qt_toks(left(coalesce(p_q, ''), 4000))) x(t)
  ), w as (
    select z.t, z.df, ln(1 + (v_n - z.df + 0.5) / (z.df + 0.5)) as idf
      from (select q.t, (select count(*) from (select 1 from qt_law_articles a where a.tk @> array[q.t] limit v_lim) c)::real as df
              from q where strpos(q.t, '_') = 0) z
     where z.df > 0
  ), wb as (
    select q.t, 0.6 * (w1.idf + w2.idf) as idf
      from q join w w1 on w1.t = split_part(q.t, '_', 1) join w w2 on w2.t = split_part(q.t, '_', 2)
     where strpos(q.t, '_') > 0
  ), cap as (
    select case when count(*) filter (where w.df <= 0.1 * v_n) >= 3 then 0.1 else 0.3 end * v_n as c from w
  ), tot as (
    select coalesce(sum(w.idf), 0) as s from w
  ), h as (
    select a.slug as s0, a.n as n0, sum(w.idf) as sc
      from w, cap, qt_law_articles a
     where w.df <= cap.c and a.tk @> array[w.t] and a.body <> ''
       and (p_slugs is null or cardinality(p_slugs) = 0 or a.slug = any (p_slugs))
     group by a.slug, a.n
     order by 3 desc limit 150
  ), h2 as (
    select h.s0, h.n0, h.sc + coalesce((select sum(wb.idf) from wb where a.tb @> array[wb.t]), 0) as sc
      from h join qt_law_articles a on a.slug = h.s0 and a.n = h.n0
  )
  select a.slug, a.n, a.label, a.path, a.body, a.notes, l.title, l.word, l.stale,
         (h2.sc / greatest(tot.s, 0.001) / (1 + 0.3 * ln(1 + (cardinality(a.tk) + coalesce(cardinality(a.tb), 0)) / greatest(v_av, 1)))
           * case when a.slug = any (coalesce(p_prefer, '{}')) then 1.3 else 1 end)::real
    from h2 join qt_law_articles a on a.slug = h2.s0 and a.n = h2.n0 join qt_laws l on l.slug = a.slug, tot
   where h2.sc >= 0.2 * tot.s
   order by 10 desc, a.slug, a.ord
   limit least(greatest(coalesce(p_limit, 8), 1), 20);
end $$;

-- بنك الأسئلة: كذلك، مع ترجيح السؤال الذي يذكر مرجعه رقماً ورد في كلام المستخدم (كما في qt_kb_search)
create or replace function public.qt_kb_find(p_q text, p_limit int default 6, p_branch text default null)
returns table(id text, branch text, law text, ref text, stem text, options jsonb, correct jsonb, explain text, score real)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare v_n real; v_av real; v_nums text[]; v_lim int;
begin
  select s.n, s.av into v_n, v_av from qt_tok_stat s where s.what = 'kb';
  if v_n is null then return query select * from qt_kb_search(p_q, p_limit, p_branch); return; end if;
  v_nums := array(select m[1] from regexp_matches(coalesce(p_q, ''), '(\d+(?:[.\-]\d+)?)', 'g') m);
  v_lim := ceil(0.3 * v_n)::int + 1;
  return query
  with q as (select distinct x.t from unnest(qt_toks(left(coalesce(p_q, ''), 4000))) x(t)
  ), w as (
    select z.t, z.df, ln(1 + (v_n - z.df + 0.5) / (z.df + 0.5)) as idf
      from (select q.t, (select count(*) from (select 1 from qt_kb k where k.tk @> array[q.t] limit v_lim) c)::real as df
              from q where strpos(q.t, '_') = 0) z
     where z.df > 0
  ), wb as (
    select q.t, 0.6 * (w1.idf + w2.idf) as idf
      from q join w w1 on w1.t = split_part(q.t, '_', 1) join w w2 on w2.t = split_part(q.t, '_', 2)
     where strpos(q.t, '_') > 0
  ), cap as (
    select case when count(*) filter (where w.df <= 0.1 * v_n) >= 3 then 0.1 else 0.3 end * v_n as c from w
  ), tot as (
    select coalesce(sum(w.idf), 0) as s from w
  ), h as (
    select k.id as i0, sum(w.idf) as sc
      from w, cap, qt_kb k
     where w.df <= cap.c and k.tk @> array[w.t] and coalesce(k.conf, '') <> 'r' and (p_branch is null or k.branch = p_branch)
     group by k.id
     order by 2 desc limit 150
  ), h2 as (
    select h.i0, h.sc + coalesce((select sum(wb.idf) from wb where k.tb @> array[wb.t]), 0) as sc
      from h join qt_kb k on k.id = h.i0
  )
  select k.id, k.branch, k.law, k.ref, k.stem, k.options, k.correct, k.explain,
         (h2.sc / greatest(tot.s, 0.001) / (1 + 0.3 * ln(1 + (cardinality(k.tk) + coalesce(cardinality(k.tb), 0)) / greatest(v_av, 1)))
           + case when exists (select 1 from unnest(v_nums) x where k.ref ~ ('(^|[^0-9.])' || replace(x, '.', '\.') || '([^0-9.]|$)')) then 0.3 else 0 end)::real
    from h2 join qt_kb k on k.id = h2.i0, tot
   where h2.sc >= 0.25 * tot.s
   order by 9 desc, k.id
   limit least(greatest(coalesce(p_limit, 6), 1), 12);
end $$;

-- قرارات محكمة النقض: ما في العنوان والقاعدة والمواضيع وزنه ضعف ما في النص، ولا يُقبل قرار دون كلمة من السؤال في عنوانه أو قاعدته
-- وكلمتين منه على الأقل، و0.6 من وزنه
create or replace function public.qt_juris_find(p_q text, p_limit int default 4, p_ch text default null)
returns table(id text, court text, num text, date date, file text, ch text, topics text[], title text, principle text, body text,
              srct text, pub text, score real)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare v_n real; v_av real; v_lim int;
begin
  select s.n, s.av into v_n, v_av from qt_tok_stat s where s.what = 'juris';
  if v_n is null then return query select * from qt_juris_search(p_q, p_limit, p_ch); return; end if;
  v_lim := ceil(0.4 * v_n)::int + 1;
  return query
  with q as (select distinct x.t from unnest(qt_toks(left(coalesce(p_q, ''), 4000))) x(t)
  ), w as (
    select z.t, z.bi, z.df, ln(1 + (v_n - z.df + 0.5) / (z.df + 0.5)) * case when z.bi then 0.6 else 1.0 end as idf
      from (select q.t, strpos(q.t, '_') > 0 as bi,
                   (select count(*) from (select 1 from qt_juris j where j.tk @> array[q.t] limit v_lim) c)::real as df from q) z
     where z.df > 0
  ), cap as (
    select case when count(*) filter (where not w.bi and w.df <= 0.15 * v_n) >= 3 then 0.15 else 0.4 end * v_n as c from w
  ), tot as (
    select coalesce(sum(w.idf) filter (where not w.bi), 0) as s, count(*) filter (where not w.bi) as nu from w
  ), h as (
    select j.id as i0, sum(w.idf * case when j.tka @> array[w.t] then 2.0 else 1.0 end) as sc,
           count(*) filter (where j.tka @> array[w.t] and not w.bi) as ha, count(*) filter (where not w.bi) as hu
      from w, cap, qt_juris j
     where w.df <= cap.c and j.tk @> array[w.t] and (p_ch is null or p_ch = '' or j.ch = p_ch)
     group by j.id
  )
  select j.id, j.court, j.num, j.date, j.file, j.ch, j.topics, j.title, j.principle, left(j.body, 2500), j.srct, j.pub,
         (h.sc / greatest(2 * tot.s, 0.001) / (1 + 0.2 * ln(1 + cardinality(j.tk) / greatest(v_av, 1))))::real
    from h join qt_juris j on j.id = h.i0, tot
   where h.ha >= 1 and h.hu >= least(2, tot.nu) and h.sc >= 0.6 * tot.s
   order by 13 desc, j.date desc
   limit least(greatest(coalesce(p_limit, 4), 1), 10);
end $$;

-- المكتبة الخاصة (36 ألف مقطع): فهرسها القديم نفسه (بلا عمود ولا فهرس جديد، حفظاً لحجم القاعدة)، بسؤال مُنقّى من الكلمات الوظيفية
-- (كانت «من» و«في» و«التي» تطابق كل مقطع فتغلب على الكلمات المعبّرة وتبطئ البحث)؛ ومقطعان على الأكثر من المرجع الواحد كما كان
create or replace function public.qt_doc_find(p_q text, p_limit int default 3)
returns table(id text, doc text, body text, score real)
language sql stable security definer set search_path = public as $$
  select * from qt_doc_search(coalesce((
    select string_agg(x.m[1], ' ') from regexp_matches(qt_n2(left(coalesce(p_q, ''), 4000)), '[a-z]{2,}|[ء-ي]{2,}', 'g') x(m)
     where not (qt_stop() ? x.m[1])), ''), p_limit)
$$;

-- «مجتمع القانونيين» مصدراً: المنشور في الصفحة العامة وحدها، من حساب غير موقوف، ولا حظر بين صاحبه والسائل (p_uid)؛
-- والتواتر يُحسب ساعتها (المنشورات تتغير كل يوم)؛ ولا يُقبل منشور دون نصف وزن السؤال وكلمتين منه.
create or replace function public.qt_cm_find(p_q text, p_uid uuid default null, p_limit int default 3)
returns table(id bigint, title text, body text, cat text, name text, at timestamptz, ref_kind text, ref_id text, qid text, score real)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare v_n real; v_av real;
begin
  select count(*), coalesce(avg(cardinality(p.tk)), 50) into v_n, v_av from qt_cm_posts p
   where p.status = 'published' and p.group_id is null and p.tk is not null;
  if coalesce(v_n, 0) = 0 then return; end if;
  return query
  with q0 as (select distinct x.t from unnest(qt_toks(left(coalesce(p_q, ''), 2000))) x(t)),
  w0 as (select q0.t, strpos(q0.t, '_') > 0 as bi,
                (select count(*) from qt_cm_posts p where p.status = 'published' and p.group_id is null and p.tk @> array[q0.t]) as df
           from q0),
  w as (select w0.t, w0.bi, w0.df, ln(1 + (v_n - w0.df + 0.5) / (w0.df + 0.5)) * case when w0.bi then 0.6 else 1.0 end as idf
          from w0 where w0.df > 0),
  tot as (select coalesce(sum(w.idf) filter (where not w.bi), 0) as s, count(*) filter (where not w.bi) as nu from w),
  h as (
    select p.id as i0, sum(w.idf) as sc, count(*) filter (where not w.bi) as hu
      from w, qt_cm_posts p
     where p.status = 'published' and p.group_id is null and p.tk @> array[w.t] and (w.df <= 0.2 * v_n or v_n < 20)
     group by p.id
  )
  select p.id, p.title, left(p.body, 1500), p.category, u.name, p.published_at, p.ref_kind, p.ref_id, p.qid,
         (h.sc / greatest(tot.s, 0.001) / (1 + 0.3 * ln(1 + cardinality(p.tk) / greatest(v_av, 1))))::real
    from h join qt_cm_posts p on p.id = h.i0 join qt_cm_users u on u.uid = p.uid, tot
   where h.sc >= 0.5 * tot.s and h.hu >= least(2, tot.nu) and not u.is_banned
     and (p_uid is null or not qt_cm_blocked(p_uid, p.uid))
   order by 10 desc, p.published_at desc
   limit least(greatest(coalesce(p_limit, 3), 1), 6);
end $$;

-- ---------- 5) التحميل الكامل يحسب التواتر من جديد ----------
create or replace function public.qt_law_prune(p_stamp text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a int; l int;
begin
  delete from qt_law_articles where stamp is distinct from p_stamp;
  get diagnostics a = row_count;
  delete from qt_laws where stamp is distinct from p_stamp;
  get diagnostics l = row_count;
  update qt_laws set articles = (select count(*) from qt_law_articles x where x.slug = qt_laws.slug);
  delete from qt_ai_cache where kind in ('ask', 'why', 'explain', 'compare', 'cards', 'essay', 'chat', 'map');
  if not exists (select 1 from qt_law_articles where tk is null) then perform qt_tok_df('law'); end if;
  return jsonb_build_object('articles_removed', a, 'laws_removed', l,
                            'laws', (select count(*) from qt_laws), 'articles', (select count(*) from qt_law_articles));
end $$;
create or replace function public.qt_kb_prune(p_stamp text) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from qt_kb where stamp is distinct from p_stamp;
  get diagnostics n = row_count;
  delete from qt_ai_cache where kind in ('why', 'twin', 'ask', 'chat');      -- ذاكرة الشروح تتبع نسخة البنك (والدردشة تستشهد بأسئلته)
  if not exists (select 1 from qt_kb where tk is null) then perform qt_tok_df('kb'); end if;
  return n;
end $$;
create or replace function public.qt_juris_prune(p_stamp text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d int;
begin
  delete from qt_juris where stamp is distinct from p_stamp;
  get diagnostics d = row_count;
  delete from qt_juris_df;
  insert into qt_juris_df (word, ndoc) select word, ndoc from ts_stat('select tsv from public.qt_juris');
  delete from qt_ai_cache where kind = 'chat';
  if not exists (select 1 from qt_juris where tk is null) then perform qt_tok_df('juris'); end if;
  return jsonb_build_object('removed', d, 'juris', (select count(*) from qt_juris));
end $$;
create or replace function public.qt_doc_prune(p_stamp text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d int;
begin
  delete from qt_doc where stamp is distinct from p_stamp;
  get diagnostics d = row_count;
  delete from qt_doc_src where stamp is distinct from p_stamp;
  delete from qt_doc_df;
  insert into qt_doc_df (word, ndoc) select word, ndoc from ts_stat('select tsv from public.qt_doc');
  delete from qt_ai_cache where kind = 'chat';
  return jsonb_build_object('removed', d, 'chunks', (select count(*) from qt_doc), 'docs', (select count(distinct doc) from qt_doc));
end $$;

-- ---------- 6) المشاركة في «مجتمع القانونيين»: مادة من النصوص أو قرار مرفق بمنشور ----------
-- المرفق في المنشور من مكتبة الخادم نفسها: عنوان المادة وقانونها ومطلع نصها، أو محكمة القرار ورقمه وتاريخه ومطلع قاعدته؛
-- وإن لم يعد في المكتبة: {k, gone: true}
create or replace function public.qt_cm_refj(p_kind text, p_id text) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when p_kind is null then null
    else coalesce(
      case when p_kind = 'law' then (
        select jsonb_build_object('k', 'law', 'slug', a.slug, 'n', a.n, 'label', a.label, 'law', l.title,
                                  'ex', left(regexp_replace(a.body, '\s+', ' ', 'g'), 320), 'more', char_length(a.body) > 320)
          from qt_law_articles a join qt_laws l on l.slug = a.slug
         where a.slug = split_part(p_id, ':', 1) and a.n = substr(p_id, strpos(p_id, ':') + 1) and a.body <> '')
      when p_kind = 'ju' then (
        select jsonb_build_object('k', 'ju', 'id', j.id, 'court', j.court, 'num', j.num, 'date', j.date, 'ch', j.ch,
                                  'ex', left(regexp_replace(coalesce(nullif(j.principle, ''), nullif(j.title, ''), j.body), '\s+', ' ', 'g'), 320))
          from qt_juris j where j.id = p_id)
      end, jsonb_build_object('k', p_kind, 'gone', true)) end
$$;

create or replace function public.qt_cm_pj(p public.qt_cm_posts, me uuid, p_full boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'uid', p.uid, 'name', u.name, 'ttl', u.title, 'seed', u.seed,
    'at', coalesce(p.published_at, p.created_at), 'cat', p.category, 'title', p.title,
    'body', case when p_full or char_length(p.body) <= 700 then p.body else left(p.body, 600) end,
    'long', not p_full and char_length(p.body) > 700,
    'qid', p.qid, 'ref', qt_cm_refj(p.ref_kind, p.ref_id), 'gid', p.group_id, 'gname', g.name, 'type', p.post_type,
    'quote', case when p.post_type <> 'quote' then null
                  when o.id is not null and qt_cm_pvis(o, me)
                       and (o.group_id is null or (select gg.visibility from qt_cm_groups gg where gg.id = o.group_id) = 'public')
                    then jsonb_build_object('ok', true, 'id', o.id, 'uid', o.uid, 'name', ou.name, 'ttl', ou.title, 'seed', ou.seed,
                           'cat', p.quote_snapshot->>'category', 'title', coalesce(p.quote_snapshot->>'title', ''),
                           'excerpt', p.quote_snapshot->>'excerpt', 'at', o.published_at)
                  else jsonb_build_object('ok', false) end,
    'n', jsonb_build_object('like', p.likes_count, 'dislike', p.dislikes_count, 'comment', p.comments_count, 'gift', p.ai_tokens_received,
                            'quote', p.quotes_count, 'share', p.shares_count),
    'my', case when me is null then null else jsonb_build_object(
            'react', (select r.kind from qt_cm_reactions r where r.post_id = p.id and r.uid = me),
            'gift', exists (select 1 from qt_cm_token_gifts x where x.post_id = p.id and x.sender = me),
            'ogift', case when o.id is not null then exists (select 1 from qt_cm_token_gifts x where x.post_id = o.id and x.sender = me) else false end,
            'saved', exists (select 1 from qt_cm_saves s where s.post_id = p.id and s.uid = me)) end,
    'rel', qt_cm_rel(me, p.uid),
    'own', case when p.uid = me then jsonb_build_object('status', p.status, 'reason', p.mod_reason, 'note', p.mod_note) else null end)
  from qt_cm_users u
  left join qt_cm_groups g on g.id = p.group_id
  left join qt_cm_posts o on o.id = p.quoted_post_id
  left join qt_cm_users ou on ou.uid = o.uid
  where u.uid = p.uid;
$$;

-- النشر بمرفق: p_ref = 'law:<القانون>:<رقم المادة>' أو 'ju:<معرّف القرار>' (مرفق واحد: لا مع سؤال ولا مع اقتباس)
drop function if exists public.qt_cm_post_create(text, text, text, bigint, text, bigint);
create or replace function public.qt_cm_post_create(p_cat text, p_title text, p_body text, p_gid bigint default null,
  p_qid text default null, p_quote bigint default null, p_ref text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_err text := qt_cm_can(true); v_title text := btrim(coalesce(p_title, ''));
  v_body text := btrim(coalesce(p_body, '')); v_cat text := coalesce(p_cat, ''); o qt_cm_posts; ou qt_cm_users; l jsonb;
  v_status text; v_reason text; v_id bigint; v_snap jsonb; v_rk text; v_ri text;
begin
  if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
  if p_ref is not null then
    if p_quote is not null or p_qid is not null then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
    if p_ref ~ '^law:[a-z_]{2,40}:[^:]{1,30}$' then
      v_rk := 'law'; v_ri := substr(p_ref, 5);
      if not exists (select 1 from qt_law_articles a where a.slug = split_part(v_ri, ':', 1) and a.n = substr(v_ri, strpos(v_ri, ':') + 1)
                       and a.body <> '') then return jsonb_build_object('ok', false, 'why', 'ref'); end if;
    elsif p_ref ~ '^ju:[0-9]{8}-[0-9-]{1,24}$' then
      v_rk := 'ju'; v_ri := substr(p_ref, 4);
      if not exists (select 1 from qt_juris j where j.id = v_ri) then return jsonb_build_object('ok', false, 'why', 'ref'); end if;
    else
      return jsonb_build_object('ok', false, 'why', 'ref');
    end if;
  end if;
  if p_quote is not null then
    v_cat := 'quote';
    select * into o from qt_cm_posts where id = p_quote;
    if not found then return jsonb_build_object('ok', false, 'why', 'state'); end if;
    if qt_cm_blocked(me, o.uid) then return jsonb_build_object('ok', false, 'why', 'blocked'); end if;
    if not qt_cm_pvis(o, me) then return jsonb_build_object('ok', false, 'why', 'state'); end if;
    if o.group_id is not null and (select g.visibility from qt_cm_groups g where g.id = o.group_id) = 'private' then
      return jsonb_build_object('ok', false, 'why', 'private');
    end if;
    if p_gid is not null then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
    select * into ou from qt_cm_users where uid = o.uid;
    v_snap := jsonb_build_object('author_id', o.uid, 'author_name', ou.name, 'category', o.category, 'title', o.title, 'excerpt', left(o.body, 280));
    if char_length(v_body) < 2 or char_length(v_body) > 2000 then return jsonb_build_object('ok', false, 'why', 'len'); end if;
  else
    if v_cat not in ('article', 'discussion', 'qcm', 'update') then return jsonb_build_object('ok', false, 'why', 'cat'); end if;
    -- منشور يشارك مادة أو قراراً يكفيه تعليق قصير (المرفق هو المحتوى)
    if char_length(v_body) < (2 + 8 * (v_rk is null)::int) or char_length(v_body) > 6000 then
      return jsonb_build_object('ok', false, 'why', 'len');
    end if;
  end if;
  if char_length(v_title) > 120 then return jsonb_build_object('ok', false, 'why', 'len'); end if;
  if p_qid is not null and (v_cat <> 'qcm' or not exists (select 1 from qt_kb k where k.id = p_qid)) then
    return jsonb_build_object('ok', false, 'why', 'qid');
  end if;
  if p_gid is not null and not exists (select 1 from qt_cm_group_members m join qt_cm_groups g on g.id = m.group_id
                                        where m.group_id = p_gid and m.uid = me and g.status = 'active') then
    return jsonb_build_object('ok', false, 'why', 'group');
  end if;
  l := qt_cm_l1(v_title || E'\n' || v_body);
  if l->>'act' = 'reject' then return jsonb_build_object('ok', false, 'why', l->>'why'); end if;
  if not qt_cm_hit('post', qt_cm_lim('posts_day')) then return jsonb_build_object('ok', false, 'why', 'limit'); end if;
  if l->>'act' = 'review' then v_status := 'pending_review'; v_reason := 'L1:' || (l->>'why'); else v_status := 'checking'; end if;
  insert into qt_cm_posts (uid, group_id, post_type, category, title, body, qid, quoted_post_id, quote_snapshot, ref_kind, ref_id,
                           status, mod_reason, mod_by, mod_at)
  values (me, p_gid, case when p_quote is null then 'original' else 'quote' end, v_cat, v_title, v_body, p_qid, p_quote, v_snap, v_rk, v_ri,
          v_status, v_reason, case when v_reason is not null then 'l1' end, case when v_reason is not null then now() end)
  returning id into v_id;
  if v_reason is not null then
    insert into qt_cm_moderation_logs (actor, action, target_kind, target_id, target_uid, reason) values ('system', 'l1_review', 'post', v_id, me, l->>'why');
  end if;
  return jsonb_build_object('ok', true, 'id', v_id, 'status', v_status, 'why', l->>'why');
end $$;

-- المنشورات الموجودة قبل هذه الهجرة: كلماتها الآن (قليلة؛ والمصادر الكبيرة تملؤها الخطوة 1ب على دفعات)
update public.qt_cm_posts set tk = qt_toks(title || ' ' || body) where tk is null;
-- الأجوبة المحفوظة بُنيت على البحث القديم (والشرح والمقارنة والبطاقات والموضوع تستعين بمواده القريبة)
delete from public.qt_ai_cache where kind in ('chat', 'ask', 'map', 'explain', 'compare', 'cards', 'essay');

-- ---------- 7) الصلاحيات: للخادم وحده، والنشر لحساب مسجّل كما كان ----------
revoke all on public.qt_tok_stat from anon, authenticated;
grant select, insert, update, delete on public.qt_tok_stat to service_role;
revoke execute on function public.qt_n2(text), public.qt_stop(), public.qt_stem1(text), public.qt_toks(text,boolean), public.qt_tk_part(text[],boolean),
  public.qt_kb_text(public.qt_kb),
  public.qt_tk_law(), public.qt_tk_kb(), public.qt_tk_juris(), public.qt_cm_t_post_b(),
  public.qt_tok_df(text), public.qt_tok_fill(text,int), public.qt_law_find(text,int,text[],text[]), public.qt_kb_find(text,int,text),
  public.qt_juris_find(text,int,text), public.qt_doc_find(text,int), public.qt_cm_find(text,uuid,int), public.qt_cm_refj(text,text),
  public.qt_cm_pj(public.qt_cm_posts,uuid,boolean), public.qt_law_prune(text), public.qt_kb_prune(text), public.qt_juris_prune(text),
  public.qt_doc_prune(text), public.qt_cm_post_create(text,text,text,bigint,text,bigint,text)
  from public, anon, authenticated;
grant execute on function public.qt_n2(text), public.qt_stop(), public.qt_stem1(text), public.qt_toks(text,boolean), public.qt_tk_part(text[],boolean),
  public.qt_kb_text(public.qt_kb),
  public.qt_tok_df(text), public.qt_tok_fill(text,int), public.qt_law_find(text,int,text[],text[]), public.qt_kb_find(text,int,text),
  public.qt_juris_find(text,int,text), public.qt_doc_find(text,int), public.qt_cm_find(text,uuid,int), public.qt_cm_refj(text,text),
  public.qt_law_prune(text), public.qt_kb_prune(text), public.qt_juris_prune(text), public.qt_doc_prune(text) to service_role;
grant execute on function public.qt_cm_post_create(text,text,text,bigint,text,bigint,text) to authenticated;
