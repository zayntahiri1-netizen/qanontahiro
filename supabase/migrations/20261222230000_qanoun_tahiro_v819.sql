-- =========================================================================
-- قانون تاهيرو v8.19 — نموذج «اتصل بنا» في الموقع (‎/contact)
--   • qt_contact: رسائل الزوار (الاسم اختياري، والبريد للرد، والموضوع، والنص، واللغة)، مغلقة أمام القراءة والكتابة المباشرة؛
--     يقرؤها المؤلف وحده من لوحته عبر دالة النبض (qt-pulse، بسر المؤلف ودور الخادم)
--   • qt_contact_send: الإرسال من الموقع بالمفتاح العام، بحدود تمنع الإغراق: فخ للروبوتات (حقل مخفي، وإرسال قبل ثلاث ثوان
--     من فتح النموذج: يبدو ناجحاً ولا يُحفظ)، وثلاث رسائل في الساعة وثماني في اليوم من العنوان الواحد أو البريد الواحد،
--     و300 في اليوم كلها، والنص نفسه مرة واحدة في اليوم. وعنوان IP لا يُحفظ: بصمته وحدها (SHA-256)، للحدود
--   • الحفظ: سنة، ثم تُحذف الرسالة تلقائياً (عند كل إرسال جديد)؛ ويحذفها المؤلف قبل ذلك من لوحته
-- =========================================================================
create table if not exists public.qt_contact (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  name text,
  email text not null,
  topic text not null,
  body text not null,
  lang text,
  ip_hash text,
  status text not null default 'new' check (status in ('new', 'read', 'done', 'spam'))
);
alter table public.qt_contact enable row level security;
revoke all on public.qt_contact from anon, authenticated;
create index if not exists qt_contact_at on public.qt_contact (created_at desc);
create index if not exists qt_contact_ip on public.qt_contact (ip_hash, created_at) where ip_hash is not null;
create index if not exists qt_contact_mail on public.qt_contact (email, created_at);

create or replace function public.qt_contact_send(p_name text, p_email text, p_topic text, p_body text,
                                                  p_lang text default 'ar', p_hp text default '', p_ms int default 0)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare h jsonb; ip text; ih text; v_email text; v_body text; v_name text; n int;
begin
  -- فخ الروبوتات: الحقل المخفي لا يملؤه إنسان، والإنسان لا يكتب رسالة في أقل من ثلاث ثوان: يبدو ناجحاً ولا يُحفظ شيء
  if coalesce(p_hp, '') <> '' or coalesce(p_ms, 0) < 3000 then return jsonb_build_object('ok', true); end if;
  v_body := btrim(coalesce(p_body, ''));
  v_email := lower(btrim(coalesce(p_email, '')));
  v_name := nullif(btrim(coalesce(p_name, '')), '');
  if char_length(v_body) < 10 or char_length(v_body) > 4000 then return jsonb_build_object('ok', false, 'why', 'body'); end if;
  if char_length(v_email) > 200 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:].]{2,}$' then
    return jsonb_build_object('ok', false, 'why', 'email');
  end if;
  if coalesce(p_topic, '') not in ('app', 'question', 'suggest', 'data', 'ads', 'other') then return jsonb_build_object('ok', false, 'why', 'topic'); end if;
  if char_length(coalesce(v_name, '')) > 80 then return jsonb_build_object('ok', false, 'why', 'name'); end if;
  -- بصمة عنوان المرسِل من ترويسات الطلب (Supabase يمررها إلى PostgREST)، لا العنوان نفسه
  begin h := nullif(current_setting('request.headers', true), '')::jsonb; exception when others then h := null; end;
  ip := btrim(coalesce(nullif(h ->> 'cf-connecting-ip', ''), nullif(split_part(coalesce(h ->> 'x-forwarded-for', ''), ',', 1), ''), h ->> 'x-real-ip', ''));
  ih := case when ip <> '' then encode(digest('qt-contact|' || ip, 'sha256'), 'hex') end;
  perform pg_advisory_xact_lock(hashtext('qt_contact'));
  select count(*) into n from qt_contact
   where created_at > now() - interval '1 hour' and ((ih is not null and ip_hash = ih) or email = v_email);
  if n >= 3 then return jsonb_build_object('ok', false, 'why', 'rate'); end if;
  select count(*) into n from qt_contact
   where created_at > now() - interval '1 day' and ((ih is not null and ip_hash = ih) or email = v_email);
  if n >= 8 then return jsonb_build_object('ok', false, 'why', 'rate'); end if;
  select count(*) into n from qt_contact where created_at > now() - interval '1 day';
  if n >= 300 then return jsonb_build_object('ok', false, 'why', 'busy'); end if;
  if exists (select 1 from qt_contact where body = v_body and created_at > now() - interval '1 day') then
    return jsonb_build_object('ok', true, 'dup', true);
  end if;
  insert into qt_contact (name, email, topic, body, lang, ip_hash)
  values (v_name, v_email, p_topic, v_body, left(coalesce(p_lang, ''), 5), ih);
  delete from qt_contact where created_at < now() - interval '365 days';
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.qt_contact_send(text, text, text, text, text, text, int) from public;
grant execute on function public.qt_contact_send(text, text, text, text, text, text, int) to anon, authenticated;
