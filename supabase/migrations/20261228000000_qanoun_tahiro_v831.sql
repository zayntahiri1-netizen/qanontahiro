-- =========================================================================
-- قانون تاهيرو v8.31 — بحث TAHIRO AI في المكتبة بالمعنى لا برقم المادة وحده، وترتيب الخيارات الجديد في البنك
--
-- لماذا: قِيس بحث المكتبة (qt_law_find) بأسئلة طلبة كما يكتبونها، دون رقم مادة ولا اسم قانون غالباً، بالفصحى والدارجة والفرنسية
--   (tests/fn/bench-topics.json، 52 سؤالاً): وجد المادة الصحيحة في العشر الأولى لـ 33٪ منها وحدها، وفي الثلاث الأولى لـ 15٪، ولم يجد
--   سؤالاً فرنسياً واحداً. فإن تعذّر تحضير البحث بالنموذج (المهلة 12 ثانية) أو جاء بعبارات ضعيفة، قال TAHIRO AI «لم أجده في النصوص».
--   والسبب أن الطالب يكتب «طردني الباطرون» و«الكرا» و«licenciement» و«شحال مدة التجربة»، والنص يقول «فصل الأجير» و«المشغل»
--   و«الكراء» و«فترة الاختبار».
--
-- 1) معجم المرادفات qt_syn (تولّده tools/gen_syn.py من data/syn.json في الهجرة التالية): صور كلام الطالب ← المصطلح القانوني كما يرد في
--    النصوص، وqt_expand(نص) تعيد ما يُوسَّع به السؤال (ولا تحذف منه شيئاً).
-- 2) qt_law_hunt: البحث في المكتبة بخمس قوائم مدموجة بالرتب (مجموع الوزن ÷ (10 + الرتبة)):
--      أ) كلام الطالب كما هو (qt_law_find)؛ ب) مرادفاته من المعجم؛ ج) كلامه ومرادفاته معاً؛ د) عبارات تحضير النموذج إن وُجدت (p_terms):
--         كل عبارة وحدها ثم مجتمعة؛
--      هـ) أسئلة البنك القريبة من السؤال (qt_kb_find) جسراً إلى المواد التي تستند إليها (qt_kb.ls والأرقام في مرجعها): البنك عشرة آلاف بند
--         بلغة قانونية وشروح، فهو يصل كلام الطالب بالمادة حين لا يلتقيان مباشرة.
--    وما جاء في المراتب الست الأولى من البحث بكلام الطالب نفسه لا يُزاح من النتائج. والنتيجة بأعمدة qt_law_find نفسها، فتستعملها الدالة qt-ai مكانها (وتعود إلى qt_law_find إن غابت هذه الهجرة). على العينة نفسها:
--    المادة الصحيحة في العشر الأولى لـ 88٪ وفي الثلاث الأولى لـ 75٪، في نحو 0.2 ثانية، دون النموذج. وعلى العينة كاملة (86 سؤالاً):
--    87٪ و72٪ (كان البحث القديم 37٪ و19٪)، وفي 16 سؤالاً أضيفت بعد ضبط المعجم: 56٪ (القديم 44٪). والمعجم يضم أيضاً المقابلات الفرنسية
--    من «المصطلحات القانونية» (data/glossary.json).
-- 5) خطط الاستعلام المخصصة لدوال البحث (qt_kb_find كانت تبطؤ ثلاثين ضعفاً بعد خمس استدعاءات على الاتصال نفسه).
--    وqt_kb_hunt: أسئلة البنك كذلك بكلام الطالب ومرادفاته. والقرارات والمكتبة الخاصة تُبحث بالمرادفات من الدالة qt-ai (والمجتمع لا).
-- 3) qt_kb: عمودان: ls (نص المكتبة الذي يستند إليه السؤال، يضيفه build.py) وo (ترتيب الخيارات القديم بعد tools/rebalance.py:
--    o[الموضع الجديد] = القديم).
-- 4) qt_cm_ch_submit: أجوبة تحدي QCM من نسخة قديمة من التطبيق (لا ترسل "v": 2) تحمل مواضع الخيارات قبل إعادة ترتيبها، فتُحوَّل بـ o قبل
--    التصحيح، وتُحفظ الأجوبة بالمواضع الجديدة؛ فلا يُصحَّح جواب صحيح خطأً في انتقال المستخدمين إلى النسخة الجديدة.
-- قابلة لإعادة التشغيل، وتُطبَّق بعد 20261227000000_qanoun_tahiro_v830.sql
-- =========================================================================

-- ---------- 1) معجم المرادفات ----------
create table if not exists public.qt_syn (k text primary key, v text not null);
alter table public.qt_syn enable row level security;
revoke all on public.qt_syn from anon, authenticated;
grant select, insert, update, delete on public.qt_syn to service_role;

-- السؤال مطبَّعاً كما يطبّع qt_n2، وكل ما ليس حرفاً أو رقماً مسافة، ثم كل صورة من المعجم وردت فيه كلمةً أو عبارةً كاملة
create or replace function public.qt_expand(p text) returns text
language sql stable security definer set search_path = public as $$
  with t as (select ' ' || regexp_replace(qt_n2(left(coalesce(p, ''), 4000)), '[^0-9a-zء-ي]+', ' ', 'g') || ' ' as s)
  select coalesce(string_agg(distinct s.v, ' '), '') from t, qt_syn s where strpos(t.s, ' ' || s.k || ' ') > 0
$$;

-- ---------- 2) البنك: نص المكتبة وترتيب الخيارات القديم ----------
alter table public.qt_kb add column if not exists ls text;
alter table public.qt_kb add column if not exists o jsonb;

create or replace function public.qt_kb_load(p_rows jsonb, p_stamp text) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into qt_kb (id, branch, difficulty, type, conf, stem, options, correct, explain, law, ref, stamp, ls, o)
  select r->>'id', r->>'branch', qt_int(r->>'difficulty'), r->>'type', r->>'conf', r->>'stem', r->'options', r->'correct',
         r->>'explain', r->'source'->>'law', r->'source'->>'ref', p_stamp, nullif(r->>'ls', ''),
         case when jsonb_typeof(r->'o') = 'array' and jsonb_array_length(r->'o') = 4 then r->'o' end
    from jsonb_array_elements(p_rows) r
  on conflict (id) do update set branch = excluded.branch, difficulty = excluded.difficulty, type = excluded.type,
    conf = excluded.conf, stem = excluded.stem, options = excluded.options, correct = excluded.correct,
    explain = excluded.explain, law = excluded.law, ref = excluded.ref, stamp = excluded.stamp, ls = excluded.ls, o = excluded.o;
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------- 3) البحث بالمعنى ----------
-- المواد التي يستند إليها سؤال من البنك: أرقام مرجعه في نص المكتبة ls («1-448» كما يُكتب في بعض المصادر = «448-1» في المكتبة)
create or replace function public.qt_kb_arts(p_ls text, p_ref text) returns table(s text, m text)
language sql stable security definer set search_path = public as $$
  select distinct a.slug, a.n
    from (select x[1] as num from regexp_matches(coalesce(p_ref, ''), '([0-9]+(?:-[0-9]+)*(?: مكرر)?)', 'g') x) r
    join qt_law_articles a on a.slug = p_ls and a.body <> ''
     and (a.n = r.num or (r.num ~ '^[0-9]-[0-9]+$' and a.n = split_part(r.num, '-', 2) || '-' || split_part(r.num, '-', 1)))
   where p_ls is not null
$$;

create or replace function public.qt_law_hunt(p_q text, p_limit int default 8, p_slugs text[] default null, p_prefer text[] default null,
                                              p_terms text[] default null)
returns table(slug text, n text, label text, path text, body text, notes jsonb, title text, word text, stale jsonb, score real)
language plpgsql stable security definer set search_path = public set plan_cache_mode = force_custom_plan as $$
#variable_conflict use_column
declare v_q text := left(coalesce(p_q, ''), 4000); v_x text; v_tt text;
        v_k int := least(greatest(coalesce(p_limit, 8), 1), 20);
        v_only text[] := nullif(p_slugs, '{}');
        v_terms text[] := array(select left(btrim(t), 120) from unnest(coalesce(p_terms, '{}')) with ordinality u(t, i)
                                 where btrim(coalesce(t, '')) <> '' order by i limit 8);
begin
  if not exists (select 1 from qt_tok_stat s where s.what = 'law') then
    return query select * from qt_law_find(p_q, p_limit, p_slugs, p_prefer);
    return;
  end if;
  v_tt := array_to_string(v_terms, ' ');
  v_x := qt_expand(v_q || ' ' || v_tt);
  return query
  with raw as (
    select f.s0 as s, f.m0 as m, f.rk from qt_law_find(v_q, 20, v_only, p_prefer) with ordinality as f(s0, m0, l0, p0, b0, n0, t0, wd0, st0, sc0, rk)
  ), r as (
    select raw.s, raw.m, 1.0 / (10 + raw.rk) as w from raw
    union all
    select f.s0, f.m0, 0.9 / (10 + f.rk)
      from qt_law_find(v_x, 20, v_only, p_prefer) with ordinality as f(s0, m0, l0, p0, b0, n0, t0, wd0, st0, sc0, rk) where v_x <> ''
    union all
    select f.s0, f.m0, 0.8 / (10 + f.rk)
      from qt_law_find(v_q || ' ' || v_x, 20, v_only, p_prefer) with ordinality as f(s0, m0, l0, p0, b0, n0, t0, wd0, st0, sc0, rk) where v_x <> ''
    union all                                    -- عبارات التحضير: كل عبارة بحثٌ وحدها (العبارات مجتمعة تُغرق ما يطابق عبارة واحدة)
    select f.s0, f.m0, 0.7 / (10 + f.rk)
      from unnest(v_terms) t(term)
      cross join lateral qt_law_find(t.term, 10, v_only, p_prefer) with ordinality as f(s0, m0, l0, p0, b0, n0, t0, wd0, st0, sc0, rk)
    union all
    select f.s0, f.m0, 0.8 / (10 + f.rk)
      from qt_law_find(v_tt, 20, v_only, p_prefer) with ordinality as f(s0, m0, l0, p0, b0, n0, t0, wd0, st0, sc0, rk) where v_tt <> ''
    union all                                    -- أسئلة البنك القريبة جسراً إلى موادها
    select a.s, a.m, 1.0 / (10 + k.rk)
      from qt_kb_find(v_q || ' ' || v_x || ' ' || v_tt, 8, null) with ordinality as k(i0, b0, l0, r0, st0, o0, c0, e0, sc0, rk)
      join qt_kb kb on kb.id = k.i0
      cross join lateral qt_kb_arts(kb.ls, k.r0) a
     where v_only is null or a.s = any (v_only)
  ), g as (
    select r.s, r.m, sum(r.w) as sc from r group by r.s, r.m
  ), top as (
    select g.s, g.m, g.sc, row_number() over (order by g.sc desc, g.s, g.m) as rn from g
  ), must as (                                   -- ما في المراتب الست الأولى من البحث بكلام الطالب نفسه لا يُزاح من النتائج
    select top.s, top.m, top.sc from top join raw on raw.s = top.s and raw.m = top.m where raw.rk <= least(6, v_k)
  ), rest as (
    select top.s, top.m, top.sc, row_number() over (order by top.sc desc, top.s, top.m) as rn2
      from top where not exists (select 1 from must where must.s = top.s and must.m = top.m)
  ), f as (
    select must.s, must.m, must.sc from must
    union all
    select rest.s, rest.m, rest.sc from rest where rest.rn2 <= v_k - (select count(*) from must)
  )
  select a.slug, a.n, a.label, a.path, a.body, a.notes, l.title, l.word, l.stale, f.sc::real
    from f join qt_law_articles a on a.slug = f.s and a.n = f.m join qt_laws l on l.slug = a.slug
   order by f.sc desc, a.slug, a.ord;
end $$;

-- أسئلة البنك بالمعنى كذلك: كلام الطالب ومعه مرادفاته، مدموجين بالرتب (تُرفق بجواب TAHIRO AI وتُستعمل جسراً في qt_law_hunt)
create or replace function public.qt_kb_hunt(p_q text, p_limit int default 6, p_branch text default null)
returns table(id text, branch text, law text, ref text, stem text, options jsonb, correct jsonb, explain text, score real)
language plpgsql stable security definer set search_path = public set plan_cache_mode = force_custom_plan as $$
#variable_conflict use_column
declare v_q text := left(coalesce(p_q, ''), 4000); v_x text; v_k int := least(greatest(coalesce(p_limit, 6), 1), 12);
begin
  v_x := qt_expand(v_q);
  if v_x = '' then
    return query select * from qt_kb_find(v_q, v_k, p_branch);
    return;
  end if;
  return query
  with r as (
    select k.i0, 1.0 / (10 + k.rk) as w from qt_kb_find(v_q, 12, p_branch) with ordinality as k(i0, b0, l0, r0, st0, o0, c0, e0, sc0, rk)
    union all
    select k.i0, 0.9 / (10 + k.rk) from qt_kb_find(v_q || ' ' || v_x, 12, p_branch) with ordinality as k(i0, b0, l0, r0, st0, o0, c0, e0, sc0, rk)
  ), g as (
    select r.i0, sum(r.w) as sc from r group by r.i0 order by 2 desc, 1 limit v_k
  )
  select kb.id, kb.branch, kb.law, kb.ref, kb.stem, kb.options, kb.correct, kb.explain, g.sc::real
    from g join qt_kb kb on kb.id = g.i0
   order by g.sc desc, kb.id;
end $$;

-- ---------- 4) تحدي QCM: أجوبة النسخ القديمة بمواضعها القديمة ----------
-- الأجوبة تُصحَّح من البنك نفسه (qt_kb.correct) كما كانت؛ والجديد أن جواب البند الذي أُعيد ترتيب خياراته (qt_kb.o) ممن لا يرسل "v": 2
-- (نسخة قبل v8.31) يُحوَّل من المواضع القديمة إلى الجديدة: الموضع القديم s هو o[الموضع الجديد]. وتُحفظ الأجوبة بالمواضع الجديدة.
create or replace function public.qt_cm_ch_submit(p_id bigint, p_ans jsonb, p_secs int default 0) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_err text := qt_cm_can(false); c qt_cm_qcm_challenges; v_score int; v_side text; v_norm jsonb;
begin
  if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
  select * into c from qt_cm_qcm_challenges where id = p_id and (challenger_id = me or opponent_id = me) for update;
  if not found then return jsonb_build_object('ok', false, 'why', 'gone'); end if;
  if c.status not in ('pending', 'accepted') or c.expires_at <= now() then return jsonb_build_object('ok', false, 'why', 'state'); end if;
  v_side := case when c.challenger_id = me then 'challenger' else 'opponent' end;
  if (v_side = 'challenger' and c.challenger_score is not null) or (v_side = 'opponent' and c.opponent_score is not null) then
    return jsonb_build_object('ok', false, 'why', 'done');
  end if;
  if jsonb_typeof(coalesce(p_ans, 'null'::jsonb)) <> 'array' or jsonb_array_length(p_ans) > 50 then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
  with a as (
    select distinct on (x->>'id') x->>'id' as id,
           (select coalesce(array_agg(distinct v::int order by v::int), '{}'::int[]) from jsonb_array_elements_text(case when jsonb_typeof(x->'sel') = 'array' then x->'sel' else '[]'::jsonb end) v
             where v ~ '^[0-9]$') as sel,
           coalesce((x->>'v') ~ '^[0-9]+$' and (x->>'v')::int >= 2, false) as cur
      from jsonb_array_elements(p_ans) with ordinality y(x, i) where jsonb_typeof(x) = 'object' and jsonb_typeof(x->'id') = 'string'
     order by x->>'id', i
  ), m as (
    select a.id,
           case when a.cur or k.o is null then a.sel
                else (select coalesce(array_agg(distinct (array_position(oo.arr, s) - 1) order by (array_position(oo.arr, s) - 1)), '{}'::int[])
                        from unnest(a.sel) s,
                             (select array(select e::int from jsonb_array_elements_text(k.o) with ordinality t(e, j) order by j) as arr) oo
                       where array_position(oo.arr, s) is not null) end as sel
      from a left join qt_kb k on k.id = a.id
  )
  select (select count(*) from unnest(c.question_ids) q(id) join qt_kb k on k.id = q.id join m on m.id = q.id
           where m.sel = (select coalesce(array_agg(distinct v::int order by v::int), '{}'::int[]) from jsonb_array_elements_text(k.correct) v)),
         coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'sel', to_jsonb(m.sel), 'v', 2) order by m.id) from m), '[]'::jsonb)
    into v_score, v_norm;
  if v_side = 'challenger' then
    update qt_cm_qcm_challenges set challenger_score = v_score, challenger_ans = v_norm, challenger_secs = least(greatest(coalesce(p_secs, 0), 0), 36000),
           challenger_at = now() where id = p_id returning * into c;
  else
    update qt_cm_qcm_challenges set opponent_score = v_score, opponent_ans = v_norm, opponent_secs = least(greatest(coalesce(p_secs, 0), 0), 36000),
           opponent_at = now(), status = case when status = 'pending' then 'accepted' else status end where id = p_id returning * into c;
  end if;
  if c.challenger_score is not null and c.opponent_score is not null then
    update qt_cm_qcm_challenges set status = 'completed' where id = p_id returning * into c;
  end if;
  return jsonb_build_object('ok', true, 'score', v_score, 'n', c.n, 'ch', qt_cm_chj(c, me));
end $$;

-- ---------- 5) خطط الاستعلام: مخصصة لكل سؤال ----------
-- plpgsql يحفظ خطة عامة لاستعلامات الدالة بعد خمس استدعاءات في الجلسة نفسها؛ وخطة qt_kb_find العامة أبطأ بثلاثين ضعفاً (قِيس: نحو
-- 30 م.ث للسؤال في الاستدعاءات الخمسة الأولى ثم 600 م.ث)، والدالة qt-ai تستدعيها على اتصالات تبقى مفتوحة. فالخطة هنا تُعدّ لكل سؤال.
alter function public.qt_law_find(text,int,text[],text[]) set plan_cache_mode = force_custom_plan;
alter function public.qt_kb_find(text,int,text) set plan_cache_mode = force_custom_plan;
alter function public.qt_juris_find(text,int,text) set plan_cache_mode = force_custom_plan;
alter function public.qt_doc_find(text,int) set plan_cache_mode = force_custom_plan;
alter function public.qt_cm_find(text,uuid,int) set plan_cache_mode = force_custom_plan;

-- ---------- 6) الأجوبة المحفوظة بُنيت على البحث السابق ----------
delete from public.qt_ai_cache where kind in ('chat', 'ask', 'map', 'explain', 'compare', 'cards', 'essay', 'why', 'twin');

-- ---------- 7) الصلاحيات: للخادم وحده؛ والتحدي لحساب مسجّل كما كان ----------
revoke execute on function public.qt_expand(text), public.qt_kb_load(jsonb,text), public.qt_kb_arts(text,text),
  public.qt_law_hunt(text,int,text[],text[],text[]), public.qt_kb_hunt(text,int,text) from public, anon, authenticated;
grant execute on function public.qt_expand(text), public.qt_kb_load(jsonb,text), public.qt_kb_arts(text,text),
  public.qt_law_hunt(text,int,text[],text[],text[]), public.qt_kb_hunt(text,int,text) to service_role;
revoke execute on function public.qt_cm_ch_submit(bigint,jsonb,int) from public, anon;
grant execute on function public.qt_cm_ch_submit(bigint,jsonb,int) to authenticated;
