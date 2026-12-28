-- =========================================================================
-- قانون تاهيرو v8.30 — حوافز النشر في «مجتمع القانونيين»
--
-- 1) المشاركة دون كتابة: المنشور الذي يرفق سؤالاً من بنك التطبيق أو مادة أو قراراً، أو يقتبس منشوراً أو تعليقاً، لا يشترط تعليقاً.
--    وإن لم يكن فيه عنوان ولا تعليق نُشر مباشرة: المرفق من مكتبة التطبيق أو منشور سبق فحصه، ولا نص لصاحبه يُفحص. وما فيه نص يُفحص
--    كما كان (الطبقة الأولى ثم TAHIRO AI). والمنشور الأصلي بلا مرفق يبقى عشرة أحرف على الأقل.
-- 2) متصدرو الترتيب كل يوم: أول جلسة تفتح المجتمع (أو بطاقته في الردهة) في يوم بتوقيت المغرب تُنشئ منشوراً واحداً للحساب الرسمي
--    «فريق قانون تاهيرو» بالخمسة الأوائل في الترتيب العام (اللوحة نفسها qt_board وبترتيبها، فلا يرى أحد غير ما في زر «الترتيب»)
--    وأوائل الأسبوع، مرة واحدة في اليوم مهما تزامن الفتح، وتحفظ القائمة ليُقارن بها المنشور التالي (▲ ▼ جديد). والأسماء هي الأسماء
--    المستعارة الظاهرة في الترتيب نفسه، والاسم المخفي من الترتيب لمخالفة لا يظهر. والمنشور يحمل القائمة (board) فترسمها النسخ الجديدة لوحةً،
--    والقديمة تقرأ نصها.
-- قابلة لإعادة التشغيل، وتُطبَّق بعد 20261225000000_qanoun_tahiro_v825.sql
-- =========================================================================

-- ---------- 1) المنشور: لوحة المتصدرين، ويوم المنشور اليومي ----------
alter table public.qt_cm_posts add column if not exists board jsonb;
create table if not exists public.qt_cm_daily (
  day        date primary key,
  post_id    bigint references public.qt_cm_posts(id) on delete set null,
  top        jsonb not null default '[]'::jsonb,       -- [{r, a, s, p, acc, d}] الخمسة الأوائل في الترتيب العام يومها
  week       jsonb not null default '[]'::jsonb,       -- أوائل الأسبوع يومها
  created_at timestamptz not null default now()
);
alter table public.qt_cm_daily enable row level security;
revoke all on public.qt_cm_daily from anon, authenticated;
grant all on public.qt_cm_daily to service_role;

-- بطاقة المنشور: ومعها board للنسخ الجديدة
create or replace function public.qt_cm_pj(p public.qt_cm_posts, me uuid, p_full boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'uid', p.uid, 'name', u.name, 'ttl', u.title, 'seed', u.seed,
    'at', coalesce(p.published_at, p.created_at), 'cat', case when p.category = 'general' then 'discussion' else p.category end,
    'gen', p.category = 'general', 'title', p.title,
    'body', case when p_full or char_length(p.body) <= 700 then p.body else left(p.body, 600) end,
    'long', not p_full and char_length(p.body) > 700,
    'qid', p.qid, 'ref', qt_cm_refj(p.ref_kind, p.ref_id), 'gid', p.group_id, 'gname', g.name, 'gvis', g.visibility,
    'lock', p.group_id is not null and g.visibility = 'private' and not qt_cm_gmem(p.group_id, me),
    'type', p.post_type, 'board', p.board,
    'quote', case when p.post_type <> 'quote' then null
                  when p.quoted_comment_id is not null then
                    case when oc.id is not null and oc.status = 'published' and not coalesce(ocu.is_banned, true) and not qt_cm_blocked(me, oc.uid)
                              and ocp.id is not null and qt_cm_pvis(ocp, me) and (ocp.group_id is null or ocg.visibility = 'public')
                      then jsonb_build_object('ok', true, 'kind', 'comment', 'cid', oc.id, 'id', oc.post_id, 'uid', oc.uid, 'name', ocu.name,
                             'ttl', ocu.title, 'seed', ocu.seed, 'cat', 'comment', 'title', coalesce(p.quote_snapshot->>'post_title', ''),
                             'excerpt', p.quote_snapshot->>'excerpt', 'at', oc.created_at)
                      else jsonb_build_object('ok', false) end
                  when o.id is not null and qt_cm_pvis(o, me)
                       and (o.group_id is null or (select gg.visibility from qt_cm_groups gg where gg.id = o.group_id) = 'public')
                    then jsonb_build_object('ok', true, 'kind', 'post', 'id', o.id, 'uid', o.uid, 'name', ou.name, 'ttl', ou.title, 'seed', ou.seed,
                           'cat', case when p.quote_snapshot->>'category' = 'general' then 'discussion' else p.quote_snapshot->>'category' end,
                           'gen', coalesce(p.quote_snapshot->>'category' = 'general', false), 'title', coalesce(p.quote_snapshot->>'title', ''),
                           'excerpt', p.quote_snapshot->>'excerpt', 'at', o.published_at)
                  else jsonb_build_object('ok', false) end,
    'n', jsonb_build_object('like', p.likes_count, 'dislike', p.dislikes_count, 'comment', p.comments_count, 'gift', p.ai_tokens_received,
                            'quote', p.quotes_count, 'share', p.shares_count),
    'my', case when me is null then null else jsonb_build_object(
            'react', (select r.kind from qt_cm_reactions r where r.post_id = p.id and r.uid = me),
            'gift', exists (select 1 from qt_cm_token_gifts x where x.post_id = p.id and x.sender = me),
            'ogift', case when o.id is not null then exists (select 1 from qt_cm_token_gifts x where x.post_id = o.id and x.sender = me)
                          when oc.id is not null then exists (select 1 from qt_cm_cgifts x where x.comment_id = oc.id and x.sender = me)
                          else false end,
            'saved', exists (select 1 from qt_cm_saves s where s.post_id = p.id and s.uid = me)) end,
    'rel', qt_cm_rel(me, p.uid),
    'own', case when p.uid = me then jsonb_build_object('status', p.status, 'reason', p.mod_reason, 'note', p.mod_note) else null end)
  from qt_cm_users u
  left join qt_cm_groups g on g.id = p.group_id
  left join qt_cm_posts o on o.id = p.quoted_post_id
  left join qt_cm_users ou on ou.uid = o.uid
  left join qt_cm_comments oc on oc.id = p.quoted_comment_id
  left join qt_cm_users ocu on ocu.uid = oc.uid
  left join qt_cm_posts ocp on ocp.id = oc.post_id
  left join qt_cm_groups ocg on ocg.id = ocp.group_id
  where u.uid = p.uid;
$$;

-- ---------- 2) النشر: المشاركة دون كتابة ----------
create or replace function public.qt_cm_post_create(p_cat text, p_title text, p_body text, p_gid bigint default null,
  p_qid text default null, p_quote bigint default null, p_ref text default null, p_qcomment bigint default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_err text := qt_cm_can(true); v_title text := btrim(coalesce(p_title, ''));
  v_body text := btrim(coalesce(p_body, '')); v_cat text := coalesce(p_cat, ''); o qt_cm_posts; ou qt_cm_users; oc qt_cm_comments; l jsonb;
  v_status text; v_reason text; v_id bigint; v_snap jsonb; v_rk text; v_ri text; v_r text[]; v_bare boolean;
begin
  if v_err is not null then return jsonb_build_object('ok', false, 'why', v_err); end if;
  if p_qcomment is not null and (p_quote is not null or p_qid is not null or p_ref is not null) then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
  if p_ref is not null then
    if p_quote is not null or p_qid is not null then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
    v_r := qt_cm_refparse(p_ref);
    if cardinality(v_r) <> 2 then return jsonb_build_object('ok', false, 'why', 'ref'); end if;
    v_rk := v_r[1]; v_ri := v_r[2];
  end if;
  if p_qcomment is not null then
    v_cat := 'quote';
    select * into oc from qt_cm_comments where id = p_qcomment;
    if not found or oc.status <> 'published' then return jsonb_build_object('ok', false, 'why', 'state'); end if;
    if qt_cm_blocked(me, oc.uid) then return jsonb_build_object('ok', false, 'why', 'blocked'); end if;
    if exists (select 1 from qt_cm_users u where u.uid = oc.uid and u.is_banned) then return jsonb_build_object('ok', false, 'why', 'state'); end if;
    select * into o from qt_cm_posts where id = oc.post_id;
    if not found or not qt_cm_pint(o, me) then return jsonb_build_object('ok', false, 'why', 'state'); end if;
    if o.group_id is not null and (select g.visibility from qt_cm_groups g where g.id = o.group_id) = 'private' then
      return jsonb_build_object('ok', false, 'why', 'private');
    end if;
    if p_gid is not null then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
    select * into ou from qt_cm_users where uid = oc.uid;
    v_snap := jsonb_build_object('kind', 'comment', 'comment_id', oc.id, 'author_id', oc.uid, 'author_name', ou.name, 'category', 'comment',
                                 'excerpt', left(oc.body, 280), 'post_id', o.id,
                                 'post_title', coalesce(nullif(o.title, ''), left(regexp_replace(o.body, '\s+', ' ', 'g'), 90)));
    if char_length(v_body) > 2000 then return jsonb_build_object('ok', false, 'why', 'len'); end if;      -- v8.30: التعليق اختياري
  elsif p_quote is not null then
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
    if char_length(v_body) > 2000 then return jsonb_build_object('ok', false, 'why', 'len'); end if;      -- v8.30: التعليق اختياري
  else
    if v_cat not in ('general', 'article', 'discussion', 'qcm', 'update') then return jsonb_build_object('ok', false, 'why', 'cat'); end if;
    -- منشور يشارك مادة أو قراراً أو سؤالاً من البنك لا يشترط تعليقاً (المرفق هو المحتوى، v8.30)، وغيره عشرة أحرف على الأقل
    if char_length(v_body) < (10 * (v_rk is null and p_qid is null)::int) or char_length(v_body) > 6000 then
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
  -- مشاركة بلا كلمة من صاحبها (لا عنوان ولا تعليق): المرفق من مكتبة التطبيق أو منشور سبق فحصه، فتُنشر مباشرة ولا نص يُفحص
  v_bare := v_body = '' and v_title = '' and (p_qid is not null or v_rk is not null or p_quote is not null or p_qcomment is not null);
  if v_bare then v_status := 'published';
  elsif l->>'act' = 'review' then v_status := 'pending_review'; v_reason := 'L1:' || (l->>'why'); else v_status := 'checking'; end if;
  insert into qt_cm_posts (uid, group_id, post_type, category, title, body, qid, quoted_post_id, quoted_comment_id, quote_snapshot, ref_kind, ref_id,
                           status, mod_reason, mod_by, mod_at, published_at)
  values (me, p_gid, case when p_quote is null and p_qcomment is null then 'original' else 'quote' end, v_cat, v_title, v_body, p_qid,
          p_quote, p_qcomment, v_snap, v_rk, v_ri,
          v_status, v_reason, case when v_bare then 'bare' when v_reason is not null then 'l1' end,
          case when v_bare or v_reason is not null then now() end, case when v_bare then now() end)
  returning id into v_id;
  if v_reason is not null then
    insert into qt_cm_moderation_logs (actor, action, target_kind, target_id, target_uid, reason) values ('system', 'l1_review', 'post', v_id, me, l->>'why');
  end if;
  return jsonb_build_object('ok', true, 'id', v_id, 'status', v_status, 'why', l->>'why');
end $$;

-- ---------- 3) متصدرو الترتيب كل يوم ----------
create or replace function public.qt_cm_daily() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_day date := qt_tok_day(); v_wk text := to_char(qt_tok_day(), 'IYYY-"W"IW');
  v_prev jsonb; v_all jsonb; v_week jsonb; v_id bigint; v_title text; v_body text; v_l text := ''; v_w text := ''; r record;
  v_m text[] := array['يناير', 'فبراير', 'مارس', 'أبريل', 'ماي', 'يونيو', 'يوليوز', 'غشت', 'شتنبر', 'أكتوبر', 'نونبر', 'دجنبر'];
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  if exists (select 1 from qt_cm_daily where day = v_day) then return jsonb_build_object('ok', true, 'day', v_day, 'new', false); end if;
  if not exists (select 1 from qt_cm_users where uid = qt_official()) then return jsonb_build_object('ok', false, 'why', 'official'); end if;
  -- اليوم لمن سبق: صف واحد لكل يوم، ومن تزامن معه ينتظر التزامه ثم يجده
  insert into qt_cm_daily (day) values (v_day) on conflict (day) do nothing;
  if not found then return jsonb_build_object('ok', true, 'day', v_day, 'new', false); end if;
  select d.top into v_prev from qt_cm_daily d where d.day < v_day and d.post_id is not null order by d.day desc limit 1;
  select coalesce(jsonb_agg(jsonb_build_object('r', b.rank, 'a', b.alias, 's', b.seed, 'p', b.points, 'acc', b.acc,
           'd', (select (e->>'r')::int - b.rank from jsonb_array_elements(coalesce(v_prev, '[]'::jsonb)) e where e->>'a' = b.alias limit 1))
           order by b.rank, b.alias), '[]'::jsonb)
    into v_all from qt_board('all', '', 5) b;
  select coalesce(jsonb_agg(jsonb_build_object('r', b.rank, 'a', b.alias, 's', b.seed, 'p', b.week_points) order by b.rank, b.alias), '[]'::jsonb)
    into v_week from qt_board('week', v_wk, 5) b;
  if jsonb_array_length(v_all) = 0 then
    update qt_cm_daily set top = v_all, week = v_week where day = v_day;
    return jsonb_build_object('ok', true, 'day', v_day, 'new', false, 'empty', true);
  end if;
  for r in select e from jsonb_array_elements(v_all) e loop
    v_l := v_l || case (r.e->>'r')::int when 1 then '🥇' when 2 then '🥈' when 3 then '🥉' else '🏅' end || ' ' || (r.e->>'r') || '. '
           || (r.e->>'a') || ' — ' || (r.e->>'p') || ' نقطة'
           || case when v_prev is null then ''
                   when jsonb_typeof(r.e->'d') is distinct from 'number' then ' (جديد)'
                   when (r.e->>'d')::int > 0 then ' (▲' || (r.e->>'d') || ')'
                   when (r.e->>'d')::int < 0 then ' (▼' || abs((r.e->>'d')::int) || ')' else '' end || E'\n';
  end loop;
  for r in select e from jsonb_array_elements(v_week) e loop
    v_w := v_w || (r.e->>'r') || '. ' || (r.e->>'a') || ' — ' || (r.e->>'p') || ' نقطة' || E'\n';
  end loop;
  v_title := 'متصدرو الترتيب — ' || extract(day from v_day)::int || ' ' || v_m[extract(month from v_day)::int] || ' ' || extract(year from v_day)::int;
  v_body := 'الخمسة الأوائل في الترتيب العام لـ«قانون تاهيرو» اليوم:' || E'\n\n' || v_l
         || case when v_w <> '' then E'\n' || 'وأوائل هذا الأسبوع:' || E'\n' || v_w else '' end
         || E'\n' || 'هنيئاً للمتصدرين! النقاط من الأجوبة الصحيحة، والترتيب نفسه في زر «الترتيب» داخل التطبيق، ويتجدد هذا المنشور كل يوم.'
         || E'\n' || 'وأنتم: شاركوا سؤالاً استوقفكم بزر «المجتمع» في صفحة السؤال، بتعليق أو دونه.';
  insert into qt_cm_posts (uid, group_id, post_type, category, title, body, board, status, mod_by, mod_at, published_at)
  values (qt_official(), null, 'original', 'general', v_title, v_body,
          jsonb_build_object('v', 1, 'day', v_day, 'wk', v_wk, 'all', v_all, 'week', v_week, 'cmp', v_prev is not null),
          'published', 'daily', now(), now())
  returning id into v_id;
  update qt_cm_daily set post_id = v_id, top = v_all, week = v_week where day = v_day;
  return jsonb_build_object('ok', true, 'day', v_day, 'new', true, 'id', v_id);
end $$;

-- ---------- 4) الصلاحيات ----------
revoke execute on function public.qt_cm_daily(), public.qt_cm_pj(public.qt_cm_posts, uuid, boolean),
  public.qt_cm_post_create(text, text, text, bigint, text, bigint, text, bigint) from public, anon, authenticated;
grant execute on function public.qt_cm_daily(), public.qt_cm_post_create(text, text, text, bigint, text, bigint, text, bigint) to authenticated;
