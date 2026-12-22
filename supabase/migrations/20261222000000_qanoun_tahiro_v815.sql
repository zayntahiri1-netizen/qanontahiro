-- =========================================================================
-- قانون تاهيرو v8.15 — هدية الدخول اليومية مشروطة بتسجيل الدخول في يومها
--   1) qt_tok_daily: هدية 1000 توكن مرة في اليوم (اليوم بتوقيت المغرب، qt_tok_day، كمحطات «عروض التوكن»)، لمن سجّل الدخول
--      في ذلك اليوم وحده. اليوم الذي لا يدخل فيه المستخدم لا هدية له، ولا تُعوَّض الأيام الفائتة.
--      (كانت في v8.9: كل 24 ساعة، تُمنح عند أي قراءة للمحفظة أو طلب ذكاء اصطناعي أو مكافأة، فتصل والتطبيق مفتوح دون دخول)
--   2) qt_tok_login(): يستدعيها التطبيق عند تسجيل الدخول وحده (الاسم المستعار أو Google)، فتُفتح المحفظة (هدية الترحيب
--      أول مرة) وتُمنح هدية اليوم إن لم تُمنح بعد.
--   3) qt_tok_me() وqt_tok_hold() وqt_tok_award(): لا تمنح الهدية بعد الآن (قراءة المحفظة والطلبات والمكافآت ليست دخولاً).
--   4) qt_tok_view: next_gift = ثوانٍ حتى منتصف الليل بتوقيت المغرب إن أُخذت هدية اليوم، و0 إن لم تؤخذ؛
--      وlogin_gift = هدية اليوم لم تُمنح بعد، فتُمنح عند تسجيل الدخول. والمضاعفة كما كانت: للهدية الأخيرة في 24 ساعتها.
-- لا يغيّر جدولاً؛ قابلة لإعادة التشغيل، وتُطبَّق بعد 20261220000000_qanoun_tahiro_v812.sql (وما قبلها مطبَّق في الخادم فلا يُعدَّل)
-- =========================================================================

-- ثوانٍ حتى الهدية التالية: إن أُخذت هدية اليوم فحتى منتصف الليل بتوقيت المغرب، وإلا 0 (تنتظر تسجيل الدخول)
create or replace function public.qt_tok_next_gift(p_gift timestamptz) returns int
language sql stable set search_path = public as $$
  select case when p_gift is not null and (p_gift at time zone 'Africa/Casablanca')::date >= qt_tok_day()
              then greatest(0, ceil(extract(epoch from ((qt_tok_day() + 1)::timestamp at time zone 'Africa/Casablanca' - now())))::int)
              else 0 end;
$$;

-- هدية الدخول: 1000 توكن إن لم تُمنح هدية في هذا اليوم (بتوقيت المغرب)؛ والقفل نفسه الذي تأخذه المكافآت، فلا تُمنح مرتين
-- بدخولين متزامنين. لا يستدعيها إلا qt_tok_login.
create or replace function public.qt_tok_daily(p_uid uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_bal int;
begin
  if p_uid is null then return false; end if;
  perform pg_advisory_xact_lock(hashtext('qt_tok:' || p_uid::text));
  update qt_tok_wallet
     set bal = bal + 1000, gift_at = now(), dbl_at = null, seen = false, earned = earned + 1000, updated_at = now()
   where uid = p_uid and (gift_at is null or (gift_at at time zone 'Africa/Casablanca')::date < qt_tok_day())
  returning bal into v_bal;
  if v_bal is null then return false; end if;
  insert into qt_tok_ledger (uid, delta, bal, why, via) values (p_uid, 1000, v_bal, 'gift', 'server');
  return true;
end $$;

-- حال المحفظة كما يعرضها التطبيق: first (هدية الترحيب)، وnext_gift، وlogin_gift، وdbl لهدية الساعات الأربع والعشرين الجارية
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
    'next_gift', qt_tok_next_gift(w.gift_at),
    'login_gift', w.gift_at is null or (w.gift_at at time zone 'Africa/Casablanca')::date < v_day,
    'path', jsonb_build_object('day', v_day, 'n', coalesce(p.n, 0), 'rewards', jsonb_build_array(100, 250, 450, 700, 1000),
                               'next', case when coalesce(p.n, 0) < 5 then coalesce(p.n, 0) + 1 end, 'wait', v_wait,
                               'reset', ceil(extract(epoch from ((v_day + 1)::timestamp at time zone 'Africa/Casablanca' - now())))::int),
    'earned', w.earned, 'spent', w.spent, 'hist', v_hist);
end $$;

-- المكافآت كما في v8.9، دون هدية الدخول (المكافأة ليست دخولاً)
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

-- قراءة المحفظة: تُفتح أول مرة بهدية الترحيب، ولا تمنح هدية اليوم (القراءة ليست دخولاً)
create or replace function public.qt_tok_me() returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  perform qt_tok_open(me);
  return qt_tok_view(me);
end $$;

-- تسجيل الدخول: فتح المحفظة (هدية الترحيب أول مرة)، ثم هدية اليوم إن لم تُمنح بعد؛ وlogin يقول هل مُنحت الآن
create or replace function public.qt_tok_login() returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v boolean;
begin
  if me is null then return jsonb_build_object('ok', false, 'why', 'auth'); end if;
  perform qt_tok_open(me);
  v := qt_tok_daily(me);
  return qt_tok_view(me) || jsonb_build_object('login', v);
end $$;

-- الحجز قبل طلب الذكاء الاصطناعي، دون هدية الدخول (الطلب ليس دخولاً)؛ والرفض يحمل موعد الهدية التالية وهل تنتظر الدخول
create or replace function public.qt_tok_hold(p_uid uuid, p_amt int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v int; w qt_tok_wallet;
begin
  if p_uid is null or p_amt is null or p_amt < 0 or p_amt > 100000 then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
  perform qt_tok_open(p_uid);
  update qt_tok_wallet set bal = bal - p_amt, updated_at = now() where uid = p_uid and bal >= p_amt returning bal into v;
  if v is null then
    select * into w from qt_tok_wallet where uid = p_uid;
    return jsonb_build_object('ok', false, 'why', 'tokens', 'bal', w.bal, 'need', p_amt, 'next_gift', qt_tok_next_gift(w.gift_at),
                              'login_gift', w.gift_at is null or (w.gift_at at time zone 'Africa/Casablanca')::date < qt_tok_day());
  end if;
  return jsonb_build_object('ok', true, 'bal', v);
end $$;

-- ---------- الصلاحيات: التطبيق يقرأ محفظته ويسجّل دخوله بحسابه وحده، والبقية للخادم ----------
revoke execute on function public.qt_tok_next_gift(timestamptz), public.qt_tok_daily(uuid), public.qt_tok_view(uuid),
  public.qt_tok_award(uuid,text,int,text,text,date), public.qt_tok_me(), public.qt_tok_login(), public.qt_tok_hold(uuid,int)
  from public, anon, authenticated;
grant execute on function public.qt_tok_me(), public.qt_tok_login() to authenticated;
grant execute on function public.qt_tok_next_gift(timestamptz), public.qt_tok_daily(uuid), public.qt_tok_view(uuid),
  public.qt_tok_award(uuid,text,int,text,text,date), public.qt_tok_hold(uuid,int) to service_role;
