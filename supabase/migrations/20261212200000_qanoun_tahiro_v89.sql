-- =========================================================================
-- قانون تاهيرو v8.9 — هدية 1000 توكن كل 24 ساعة، ومضاعفتها بإعلان مكافأة
--   1) qt_tok_daily: تُمنح الهدية عند الدخول إذا مضت 24 ساعة على السابقة (gift_at)، فيُعاد إشعارها (seen = false)
--      وتُفتح مضاعفتها من جديد (dbl_at = null). الأولى عند فتح المحفظة كما في v8.8 (qt_tok_open).
--   2) تُستدعى عند قراءة التطبيق محفظته (qt_tok_me)، وعند كل حجز لطلب ذكاء اصطناعي (qt_tok_hold) فتصل الهدية
--      حتى إلى نسخ التطبيق السابقة التي لا تعرض المحفظة، وعند كل مكافأة (qt_tok_award).
--   3) المضاعفة لهدية الساعات الأربع والعشرين الجارية وحدها، ومرة واحدة لكل هدية.
--   4) جمع محفظتين عند استرداد الاسم المستعار: موعد الهدية التالية من أحدث هديتيهما، ولا مضاعفة إن ضوعفت إحداهما.
--   5) qt_law_prune: تحميل نسخة جديدة من مكتبة القوانين يُبطل أيضاً أجوبة الدردشة المحفوظة والخرائط الذهنية.
-- لا يغيّر جدولاً؛ قابلة لإعادة التشغيل، وتُطبَّق بعد 20261212000000_qanoun_tahiro_v88.sql (المطبَّقة في الخادم فلا تُعدَّل)
-- =========================================================================

-- الهدية الدورية: 1000 توكن إذا مضت 24 ساعة على السابقة (القفل نفسه الذي تأخذه المكافآت، فلا تُمنح مرتين بطلبين متزامنين)
create or replace function public.qt_tok_daily(p_uid uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_bal int;
begin
  if p_uid is null then return false; end if;
  perform pg_advisory_xact_lock(hashtext('qt_tok:' || p_uid::text));
  update qt_tok_wallet
     set bal = bal + 1000, gift_at = now(), dbl_at = null, seen = false, earned = earned + 1000, updated_at = now()
   where uid = p_uid and (gift_at is null or gift_at <= now() - interval '24 hours')
  returning bal into v_bal;
  if v_bal is null then return false; end if;
  insert into qt_tok_ledger (uid, delta, bal, why, via) values (p_uid, 1000, v_bal, 'gift', 'server');
  return true;
end $$;

-- حال المحفظة كما يعرضها التطبيق، ومعها: first (هدية الترحيب: لم يُكسب قبلها شيء)، وnext_gift (ثوانٍ حتى الهدية التالية)،
-- وdbl لهدية الساعات الأربع والعشرين الجارية وحدها
create or replace function public.qt_tok_view(p_uid uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w qt_tok_wallet; p qt_tok_path; v_day date := qt_tok_day(); v_wait int := 0; v_hist jsonb;
begin
  select * into w from qt_tok_wallet where uid = p_uid;
  if not found then return jsonb_build_object('ok', false, 'why', 'none'); end if;
  select * into p from qt_tok_path where uid = p_uid and day = v_day;
  if found and p.last_at is not null then
    v_wait := greatest(0, 20 - floor(extract(epoch from (now() - p.last_at)))::int);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('at', l.at, 'd', l.delta, 'why', l.why) order by l.at desc), '[]'::jsonb) into v_hist
    from (select at, delta, why from qt_tok_ledger where uid = p_uid order by at desc, id desc limit 8) l;
  return jsonb_build_object(
    'ok', true, 'bal', w.bal,
    'gift', w.gift_at is not null and not w.seen,
    'first', w.gift_at is not null and w.earned <= 1000,
    'dbl', w.gift_at is not null and w.dbl_at is null and w.gift_at > now() - interval '24 hours',
    'next_gift', case when w.gift_at is null then 0
                      else greatest(0, ceil(extract(epoch from (w.gift_at + interval '24 hours' - now())))::int) end,
    'path', jsonb_build_object('day', v_day, 'n', coalesce(p.n, 0), 'rewards', jsonb_build_array(100, 250, 450, 700, 1000),
                               'next', case when coalesce(p.n, 0) < 5 then coalesce(p.n, 0) + 1 end, 'wait', v_wait,
                               'reset', ceil(extract(epoch from ((v_day + 1)::timestamp at time zone 'Africa/Casablanca' - now())))::int),
    'earned', w.earned, 'spent', w.spent, 'hist', v_hist);
end $$;

-- المكافآت كما في v8.8، والهدية الدورية تُمنح أولاً إن حان موعدها؛ والمضاعفة لهدية اليوم الجارية وحدها
create or replace function public.qt_tok_award(p_uid uuid, p_what text, p_n int, p_tx text, p_via text, p_day date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare w qt_tok_wallet; p qt_tok_path; v_day date := coalesce(p_day, qt_tok_day()); r int := 0; v_bal int;
begin
  if p_uid is null or p_what is null or p_what not in ('path', 'double') or p_via not in ('client', 'ssv')
     or (p_tx is not null and length(p_tx) not between 1 and 200) then
    return jsonb_build_object('ok', false, 'why', 'bad');
  end if;
  if v_day not in (qt_tok_day(), qt_tok_day() - 1) then return jsonb_build_object('ok', false, 'why', 'old'); end if;
  perform pg_advisory_xact_lock(hashtext('qt_tok:' || p_uid::text));
  perform qt_tok_open(p_uid);
  perform qt_tok_daily(p_uid);
  select * into w from qt_tok_wallet where uid = p_uid;
  if p_tx is not null and exists (select 1 from qt_tok_tx where tx = p_tx) then
    return qt_tok_view(p_uid) || jsonb_build_object('ok', true, 'dup', true, 'got', 0);
  end if;
  if p_what = 'double' then
    if w.dbl_at is not null then return qt_tok_view(p_uid) || jsonb_build_object('ok', true, 'dup', true, 'got', 0); end if;
    if p_via = 'client' and w.gift_at > now() - interval '8 seconds' then
      return qt_tok_view(p_uid) || jsonb_build_object('ok', false, 'why', 'soon');
    end if;
    r := 1000;
    update qt_tok_wallet set bal = bal + r, dbl_at = now(), earned = earned + r, updated_at = now() where uid = p_uid returning bal into v_bal;
    insert into qt_tok_ledger (uid, delta, bal, why, via, ref) values (p_uid, r, v_bal, 'gift2', p_via, left(p_tx, 120));
  else
    if p_n is null or p_n < 1 or p_n > 5 then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
    insert into qt_tok_path (uid, day) values (p_uid, v_day) on conflict (uid, day) do nothing;
    select * into p from qt_tok_path where uid = p_uid and day = v_day for update;
    if p_n <= p.n then return qt_tok_view(p_uid) || jsonb_build_object('ok', true, 'dup', true, 'got', 0); end if;
    if p_n <> p.n + 1 then return qt_tok_view(p_uid) || jsonb_build_object('ok', false, 'why', 'order'); end if;
    if p_via = 'client' and p.last_at is not null and p.last_at > now() - interval '20 seconds' then
      return qt_tok_view(p_uid) || jsonb_build_object('ok', false, 'why', 'soon');
    end if;
    r := qt_tok_reward(p_n);
    update qt_tok_path set n = p_n, last_at = now() where uid = p_uid and day = v_day;
    update qt_tok_wallet set bal = bal + r, earned = earned + r, updated_at = now() where uid = p_uid returning bal into v_bal;
    insert into qt_tok_ledger (uid, delta, bal, why, via, ref) values (p_uid, r, v_bal, 'ad' || p_n, p_via, left(p_tx, 120));
  end if;
  if p_tx is not null then insert into qt_tok_tx (tx, uid) values (p_tx, p_uid) on conflict (tx) do nothing; end if;
  return qt_tok_view(p_uid) || jsonb_build_object('ok', true, 'got', r);
end $$;

-- ما يستدعيه التطبيق عند الدخول: فتح المحفظة (هدية الترحيب)، ثم الهدية الدورية إن حان موعدها
create or replace function public.qt_tok_me() returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  perform qt_tok_open(me);
  perform qt_tok_daily(me);
  return qt_tok_view(me);
end $$;

-- الحجز قبل طلب الذكاء الاصطناعي، والهدية الدورية قبله إن حان موعدها
create or replace function public.qt_tok_hold(p_uid uuid, p_amt int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  if p_uid is null or p_amt is null or p_amt < 0 or p_amt > 100000 then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
  perform qt_tok_open(p_uid);
  perform qt_tok_daily(p_uid);
  update qt_tok_wallet set bal = bal - p_amt, updated_at = now() where uid = p_uid and bal >= p_amt returning bal into v;
  if v is null then
    return jsonb_build_object('ok', false, 'why', 'tokens', 'bal', (select bal from qt_tok_wallet where uid = p_uid), 'need', p_amt,
                              'next_gift', (select greatest(0, ceil(extract(epoch from (gift_at + interval '24 hours' - now())))::int)
                                              from qt_tok_wallet where uid = p_uid));
  end if;
  return jsonb_build_object('ok', true, 'bal', v);
end $$;

-- نقل المحفظة مع الاسم المستعار (كما في v8.8)، والجمع: موعد الهدية التالية من أحدث الهديتين، ولا مضاعفة إن ضوعفت إحداهما
create or replace function public.qt_tok_move(p_from uuid, p_to uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a qt_tok_wallet; b qt_tok_wallet;
begin
  if p_from is null or p_to is null or p_from = p_to then return; end if;
  perform pg_advisory_xact_lock(hashtext('qt_tok:' || least(p_from::text, p_to::text)));
  perform pg_advisory_xact_lock(hashtext('qt_tok:' || greatest(p_from::text, p_to::text)));
  select * into a from qt_tok_wallet where uid = p_from for update;
  if not found then return; end if;
  select * into b from qt_tok_wallet where uid = p_to for update;
  if not found then
    insert into qt_tok_wallet (uid, bal, gift_at, dbl_at, seen, earned, spent, created_at, updated_at)
    values (p_to, a.bal, a.gift_at, a.dbl_at, true, a.earned, a.spent, a.created_at, now());
  else
    update qt_tok_wallet
       set bal = b.bal + a.bal, gift_at = greatest(a.gift_at, b.gift_at), dbl_at = greatest(a.dbl_at, b.dbl_at), seen = true,
           earned = b.earned + a.earned, spent = b.spent + a.spent, updated_at = now()
     where uid = p_to;
  end if;
  update qt_tok_wallet set bal = 0, gift_at = coalesce(gift_at, now()), dbl_at = coalesce(dbl_at, now()), seen = true,
                           earned = 0, spent = 0, updated_at = now()
   where uid = p_from;
  update qt_tok_ledger set uid = p_to where uid = p_from;
  insert into qt_tok_path (uid, day, n, last_at)
    select p_to, day, n, last_at from qt_tok_path where uid = p_from
  on conflict (uid, day) do update set n = greatest(qt_tok_path.n, excluded.n),
                                       last_at = greatest(qt_tok_path.last_at, excluded.last_at);
  delete from qt_tok_path where uid = p_from;
end $$;

-- ---------- الصلاحيات (كما في v8.8، ومعها الدالة الجديدة للخادم وحده) ----------
revoke execute on function public.qt_tok_daily(uuid), public.qt_tok_view(uuid), public.qt_tok_award(uuid,text,int,text,text,date),
  public.qt_tok_me(), public.qt_tok_hold(uuid,int), public.qt_tok_move(uuid,uuid) from public, anon, authenticated;
grant execute on function public.qt_tok_me() to authenticated;
grant execute on function public.qt_tok_daily(uuid), public.qt_tok_view(uuid), public.qt_tok_award(uuid,text,int,text,text,date),
  public.qt_tok_hold(uuid,int), public.qt_tok_move(uuid,uuid) to service_role;

-- ---------- مكتبة القوانين (v8.9): تحميل نسخة جديدة منها يُبطل أيضاً أجوبة الدردشة المحفوظة والخرائط الذهنية ----------
-- (أُضيفتا في v8.2 وv8.8 بعد آخر تعريف لهذه الدالة في v8، فبقي جواب قديم يُعاد أسبوعاً بعد تغيّر نص المادة، كالقانون 041.25)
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
  return jsonb_build_object('articles_removed', a, 'laws_removed', l,
                            'laws', (select count(*) from qt_laws), 'articles', (select count(*) from qt_law_articles));
end $$;
revoke execute on function public.qt_law_prune(text) from public, anon, authenticated;
grant execute on function public.qt_law_prune(text) to service_role;
