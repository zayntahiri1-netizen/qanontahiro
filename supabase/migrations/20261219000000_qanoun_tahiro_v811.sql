-- =========================================================================
-- قانون تاهيرو v8.11 — مكتبة قرارات محكمة النقض (المجلس الأعلى سابقاً) التي يجيب منها TAHIRO AI
-- القرارات من data/juris/ (يولّدها tools/build_juris.py من مجموعات الاجتهاد المنشورة، وتحمّلها أداة النشر)، وهي نفسها
-- مكتبة القرارات في التطبيق (المعرّف واحد). TAHIRO AI لا يذكر رقم قرار إلا إن جلبه الخادم من هنا، أو ذكره المستخدم،
-- أو وُجد في المكتبة حين يتحقق منه الخادم؛ وإلا أُعيد الجواب أو عُلِّم.
-- كل شيء هنا للخادم وحده (service_role): لا يقرأ العميل الجدول ولا يستدعي الدوال (والتطبيق يقرأ نسخته المضمّنة).
-- قابلة لإعادة التشغيل، وتُطبَّق بعد 20261212200000_qanoun_tahiro_v89.sql
-- =========================================================================

create table if not exists public.qt_juris (
  id        text primary key,                       -- «20210512-821-1»: التاريخ ثم الرقم (معرّفه في التطبيق أيضاً)
  court     text not null,                          -- «محكمة النقض»، أو «المجلس الأعلى» قبل 26 أكتوبر 2011
  num       text not null,                          -- «821/1»
  num0      text generated always as (split_part(num, '/', 1)) stored,   -- الرقم دون القسم، للتحقق والبحث بالرقم
  date      date not null,
  file      text,
  ch        text,                                   -- civil | family | commercial | admin | social | criminal | ''
  topics    text[] not null default '{}',
  topict    text,                                   -- المواضيع نصاً واحداً (للبحث: array_to_string ليست ثابتة فلا تدخل عموداً مولَّداً)
  title     text,                                   -- الكلمات المفتاحية
  principle text,                                   -- القاعدة
  body      text not null default '',               -- النص
  src       text,                                   -- المجموعة التي نُقل منها
  srct      text,                                   -- عنوانها
  pub       text,                                   -- «منشور في …» إن ذكره المصدر
  stamp     text,
  tsv       tsvector generated always as (
              setweight(to_tsvector('arabic', public.qt_norm(coalesce(title, '') || ' ' || coalesce(principle, '') || ' ' || coalesce(topict, ''))), 'A') ||
              setweight(to_tsvector('arabic', public.qt_norm(left(body, 20000))), 'B')) stored
);
create index if not exists qt_juris_tsv  on public.qt_juris using gin (tsv);
create index if not exists qt_juris_num0 on public.qt_juris (num0);
-- تواتر كل جذر في القرارات (عدد القرارات التي فيها): الجذر النادر («الطرد»، «الشقاق») أثقل في الترتيب من الشائع («دعوى»، «حكم»)
create table if not exists public.qt_juris_df (word text primary key, ndoc int not null);
alter table public.qt_juris    enable row level security;
alter table public.qt_juris_df enable row level security;
revoke all on public.qt_juris, public.qt_juris_df from anon, authenticated;

-- تحميل دفعة قرارات (أداة النشر): يُكتب كل قرار فوق ما كان بالمعرّف نفسه
create or replace function public.qt_juris_load(p_rows jsonb, p_stamp text) returns int
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  insert into qt_juris (id, court, num, date, file, ch, topics, topict, title, principle, body, src, srct, pub, stamp)
  select r->>'id', coalesce(nullif(r->>'court', ''), 'محكمة النقض'), r->>'num', (r->>'date')::date, nullif(r->>'file', ''),
         coalesce(r->>'ch', ''),
         coalesce((select array_agg(x) from jsonb_array_elements_text(case when jsonb_typeof(r->'topics') = 'array' then r->'topics' else '[]' end) x), '{}'),
         (select string_agg(x, ' ') from jsonb_array_elements_text(case when jsonb_typeof(r->'topics') = 'array' then r->'topics' else '[]' end) x),
         nullif(r->>'title', ''), nullif(r->>'principle', ''), coalesce(r->>'text', ''), r->>'src', r->>'srct', nullif(r->>'pub', ''), p_stamp
    from jsonb_array_elements(case when jsonb_typeof(p_rows) = 'array' then p_rows else '[]'::jsonb end) r
   where coalesce(r->>'id', '') ~ '^[0-9]{8}-[0-9-]{1,24}$' and coalesce(r->>'num', '') <> '' and coalesce(r->>'date', '') ~ '^\d{4}-\d{2}-\d{2}$'
  on conflict (id) do update set court = excluded.court, num = excluded.num, date = excluded.date, file = excluded.file, ch = excluded.ch,
    topics = excluded.topics, topict = excluded.topict, title = excluded.title, principle = excluded.principle, body = excluded.body, src = excluded.src,
    srct = excluded.srct, pub = excluded.pub, stamp = excluded.stamp;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- نسخة المكتبة على الخادم (واحدة لكل القرارات، أو لا شيء): أداة النشر لا تعيد التحميل إن لم يتغير شيء
create or replace function public.qt_juris_stamp() returns text
language sql stable security definer set search_path = public as $$
  select min(stamp) from qt_juris having count(*) > 0 and count(distinct stamp) = 1;
$$;

-- بعد تحميل كل القرارات: حذف ما لم يعد في المكتبة، وإبطال أجوبة الدردشة المحفوظة (قد تستشهد بقرار تغيّر)
create or replace function public.qt_juris_prune(p_stamp text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d int;
begin
  delete from qt_juris where stamp is distinct from p_stamp;
  get diagnostics d = row_count;
  delete from qt_juris_df;
  insert into qt_juris_df (word, ndoc) select word, ndoc from ts_stat('select tsv from public.qt_juris');
  delete from qt_ai_cache where kind = 'chat';
  return jsonb_build_object('removed', d, 'juris', (select count(*) from qt_juris));
end $$;

-- البحث: جذور الكلمات على نص مُطبَّع (كمكتبة القوانين)، وترتيب بوزن ندرة كل جذر (IDF): ما يطابقه القرار من جذور السؤال، والنادر منها
-- أثقل، والمطابق في العنوان والقاعدة والمواضيع (الوزن A) بضعف المطابق في النص. ولا يُقبل قرار إلا إن طابق ثلث وزن السؤال على الأقل
-- وفي عنوانه أو قاعدته جذر منه. يُعاد مطلع النص وحده (2500 حرف): يكفي النموذجَ، والتطبيق يعرض النص كاملاً من نسخته.
create or replace function public.qt_juris_search(p_q text, p_limit int default 4, p_ch text default null)
returns table(id text, court text, num text, date date, file text, ch text, topics text[], title text, principle text, body text,
              srct text, pub text, score real)
language sql stable security definer set search_path = public as $$
  with q as (
    select lx, case when cardinality(lx) > 0
                    then to_tsquery('arabic', (select string_agg(quote_literal(l), ' | ') from unnest(lx) l)) end as tq
      from (select tsvector_to_array(to_tsvector('arabic', qt_norm(left(coalesce(p_q, ''), 4000)))) as lx) t
  ), w as (
    select l, ln(1 + ((select count(*) from qt_juris) - coalesce(d.ndoc, 0) + 0.5) / (coalesce(d.ndoc, 0) + 0.5)) as idf
      from q, unnest(q.lx) l left join qt_juris_df d on d.word = l
  ), c0 as (
    select j.id, j.court, j.num, j.date, j.file, j.ch, j.topics, j.title, j.principle, j.body, j.srct, j.pub, j.tsv
      from qt_juris j, q
     where q.tq is not null and j.tsv @@ q.tq and (p_ch is null or p_ch = '' or j.ch = p_ch)
     order by ts_rank_cd('{0.05, 0.1, 0.25, 1.0}', j.tsv, q.tq, 1) desc
     limit 400
  ), c as (
    select c0.*,
           (select coalesce(sum(w.idf * case when c0.tsv @@ to_tsquery('arabic', quote_literal(w.l) || ':A') then 2.0
                                             when c0.tsv @@ to_tsquery('arabic', quote_literal(w.l)) then 1.0 else 0 end), 0) from w) as sc,
           (select coalesce(sum(w.idf), 0) from w) as tot,
           (select count(*) from w where c0.tsv @@ to_tsquery('arabic', quote_literal(w.l) || ':A'))::int as hitsa
      from c0
  )
  select c.id, c.court, c.num, c.date, c.file, c.ch, c.topics, c.title, c.principle, left(c.body, 2500), c.srct, c.pub,
         (c.sc / greatest(c.tot, 0.001))::real as score
    from c
   where c.sc >= 0.6 * c.tot and c.hitsa >= 1
   order by score desc, c.date desc
   limit least(greatest(coalesce(p_limit, 4), 1), 10);
$$;

-- قرارات بأعيانها (معرّفاتها) بالترتيب المطلوب
create or replace function public.qt_juris_get(p_ids text[])
returns table(id text, court text, num text, date date, file text, ch text, topics text[], title text, principle text, body text,
              srct text, pub text)
language sql stable security definer set search_path = public as $$
  select j.id, j.court, j.num, j.date, j.file, j.ch, j.topics, j.title, j.principle, left(j.body, 2500), j.srct, j.pub
    from unnest(coalesce(p_ids, '{}')) with ordinality r(v, i)
    join qt_juris j on j.id = r.v
   order by r.i
   limit 12;
$$;

-- قرارات بأرقامها (الرقم دون القسم، ومعه السنة إن عُرفت): ليتحقق الخادم من رقم ذكره الجواب أو السؤال
create or replace function public.qt_juris_num(p_refs jsonb)
returns table(id text, court text, num text, date date, file text, ch text, topics text[], title text, principle text, body text,
              srct text, pub text, ref text)
language sql stable security definer set search_path = public as $$
  select j.id, j.court, j.num, j.date, j.file, j.ch, j.topics, j.title, j.principle, left(j.body, 2500), j.srct, j.pub, r.v->>'num'
    from jsonb_array_elements(case when jsonb_typeof(p_refs) = 'array' then p_refs else '[]'::jsonb end) with ordinality r(v, i)
    join qt_juris j on j.num0 = split_part(r.v->>'num', '/', 1)
                   and (coalesce(r.v->>'year', '') = '' or extract(year from j.date)::text = r.v->>'year')
   order by r.i, j.date desc
   limit 24;
$$;

revoke execute on function public.qt_juris_load(jsonb,text), public.qt_juris_stamp(), public.qt_juris_prune(text),
  public.qt_juris_search(text,int,text), public.qt_juris_get(text[]), public.qt_juris_num(jsonb) from public, anon, authenticated;
grant select, insert, update, delete on public.qt_juris, public.qt_juris_df to service_role;
grant execute on function public.qt_juris_load(jsonb,text), public.qt_juris_stamp(), public.qt_juris_prune(text),
  public.qt_juris_search(text,int,text), public.qt_juris_get(text[]), public.qt_juris_num(jsonb) to service_role;
