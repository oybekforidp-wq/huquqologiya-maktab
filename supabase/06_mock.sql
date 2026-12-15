-- 06_mock.sql — Mock imtihon (huquqologiya.uz/mock)
-- Savollar banki bu faylda YO'Q: u mock_load_bank() orqali alohida yuklanadi.
-- To'g'ri javoblar hech qachon brauzerga yuborilmaydi: baholash faqat shu yerdagi funksiyalarda.

create table if not exists public.mock_config (
  id int primary key default 1 check (id = 1),
  start_at timestamptz not null,
  late_min int not null default 30,
  dur_umumiy int not null default 180,
  dur_huquq int not null default 90,
  access_hash text not null,
  load_hash text not null
);
insert into public.mock_config (id, start_at, access_hash, load_hash) values (1, '2026-12-15 20:00:00+05',
  '04fdd1c495d2cfc6d990e67622b4cd0749da86f0c29333610cd3c596235a275e',
  '129c3255e29ca12735fe7921cf6f91300d627af3a973ea4a9efefac7a57cc073')
on conflict (id) do nothing;

create table if not exists public.mock_items (
  id text primary key,
  subject text not null,          -- huquq | ona_tili | matematika | tarix | ingliz_tili
  block text,                     -- huquq uchun: 09..16
  pos int not null,
  type text not null,             -- mc | open
  stem text not null,
  options jsonb not null default '[]',
  answer text not null,
  alts jsonb not null default '[]'
);
create index if not exists mock_items_sp on public.mock_items (subject, pos);

create table if not exists public.mock_participants (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  created_at timestamptz not null default now(),
  name text not null,
  phone text not null,
  telegram text,
  variant text not null check (variant in ('umumiy', 'huquq')),
  certs jsonb not null default '[]',
  cert_status text,
  start_override timestamptz,     -- faqat sinov uchun (admin SQL orqali)
  started_at timestamptz,
  submitted_at timestamptz,
  paper jsonb,                    -- shaxsiy variant: [{key, items:[{id, perm}]}]
  draft jsonb,
  draft_at timestamptz,
  result jsonb,
  plain numeric,
  with_cert numeric,
  huquq_raw int,
  huquq_ans jsonb,
  spent_min numeric,
  late boolean
);

alter table public.mock_config enable row level security;
alter table public.mock_items enable row level security;
alter table public.mock_participants enable row level security;
drop policy if exists mock_cfg_admin on public.mock_config;
create policy mock_cfg_admin on public.mock_config for select using (public.is_admin());
drop policy if exists mock_p_admin on public.mock_participants;
create policy mock_p_admin on public.mock_participants for select using (public.is_admin());

-- Sertifikat rasmlari: yopiq bucket, hamma faqat 'sert/' ichiga yuklay oladi, ko'rish faqat admin.
insert into storage.buckets (id, name, public, file_size_limit) values ('mock', 'mock', false, 10485760)
on conflict (id) do nothing;
drop policy if exists mock_s_ins on storage.objects;
create policy mock_s_ins on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'mock' and (storage.foldername(name))[1] = 'sert');
drop policy if exists mock_s_read on storage.objects;
create policy mock_s_read on storage.objects for select using (bucket_id = 'mock' and public.is_admin());

-- ---------- yordamchilar ----------
create or replace function public.mock_hash(t text) returns text language sql immutable as $$
  select encode(sha256(convert_to(coalesce(t, ''), 'UTF8')), 'hex') $$;

create or replace function public.mock_norm(s text) returns text language sql immutable as $$
  select btrim(regexp_replace(regexp_replace(
    translate(lower(coalesce(s, '')), '‘’ʻʼ`´', repeat('''', 6)),
    '[.,;:!?"«»()]', ' ', 'g'), '\s+', ' ', 'g')) $$;

create or replace function public.mock_digits(s text) returns text language sql immutable as $$
  select coalesce(array_to_string(array(select (regexp_matches(coalesce(s, ''), '\d+', 'g'))[1]), ' '), '') $$;

create or replace function public.mock_open_ok(given text, ans text, alts jsonb) returns boolean
language plpgsql immutable as $$
declare g text := public.mock_norm(given); dg text; a text; d text;
begin
  if g = '' then return false; end if;
  for a in select public.mock_norm(x) from (select ans as x union all select jsonb_array_elements_text(coalesce(alts, '[]'))) t loop
    if a = g then return true; end if;
  end loop;
  dg := public.mock_digits(g);
  if dg = '' then return false; end if;
  for a in select x from (select ans as x union all select jsonb_array_elements_text(coalesce(alts, '[]'))) t loop
    d := public.mock_digits(public.mock_norm(a));
    if d <> '' and d = dg then return true; end if;
  end loop;
  return false;
end $$;

create or replace function public.mock_name(k text) returns text language sql immutable as $$
  select case k when 'ona_tili' then 'Ona tili' when 'matematika' then 'Matematika' when 'tarix' then 'O''zbekiston tarixi'
    when 'huquq' then 'Huquq' when 'ingliz_tili' then 'Ingliz tili' end $$;

-- vaqtlar (epoch ms): start, last_entry, dur, deadline
create or replace function public.mock_times(p public.mock_participants) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c public.mock_config; st timestamptz; dur interval; dl timestamptz;
begin
  select * into c from mock_config where id = 1;
  st := coalesce(p.start_override, c.start_at);
  dur := make_interval(mins => case when p.variant = 'huquq' then c.dur_huquq else c.dur_umumiy end);
  if p.started_at is not null then
    dl := least(p.started_at + dur, st + dur + make_interval(mins => c.late_min));
  end if;
  return jsonb_build_object('start', st, 'last_entry', st + make_interval(mins => c.late_min),
    'dur_min', (extract(epoch from dur) / 60)::int, 'deadline', dl);
end $$;

-- ---------- ochiq API (kalit yoki shaxsiy kod bilan) ----------
create or replace function public.mock_info(p_key text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c public.mock_config;
begin
  select * into c from mock_config where id = 1;
  return jsonb_build_object('key_ok', mock_hash(p_key) = c.access_hash, 'start', c.start_at, 'now', now(),
    'last_entry', c.start_at + make_interval(mins => c.late_min), 'dur_umumiy', c.dur_umumiy, 'dur_huquq', c.dur_huquq);
end $$;

create or replace function public.mock_register(p_key text, p_name text, p_phone text, p_tg text, p_variant text, p_certs jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.mock_config; v text; certs jsonb := '[]'; x jsonb; pct numeric; code text; abc text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; i int;
begin
  select * into c from mock_config where id = 1;
  if mock_hash(p_key) <> c.access_hash then
    return jsonb_build_object('ok', false, 'err', 'Havola noto''g''ri. To''lovdan so''ng @Huquqologiya_admin yuborgan havoladan kiring.');
  end if;
  if now() > c.start_at + make_interval(mins => c.late_min) then
    return jsonb_build_object('ok', false, 'err', 'Ro''yxatdan o''tish yakunlangan.');
  end if;
  p_name := left(btrim(coalesce(p_name, '')), 80); p_phone := left(btrim(coalesce(p_phone, '')), 30);
  if length(p_name) < 3 or p_phone = '' then
    return jsonb_build_object('ok', false, 'err', 'Ism familiya va telefon raqamini kiriting.');
  end if;
  v := case when p_variant = 'huquq' then 'huquq' else 'umumiy' end;
  if v = 'umumiy' and jsonb_typeof(p_certs) = 'array' then
    for x in select * from jsonb_array_elements(p_certs) limit 5 loop
      if mock_name(x->>'subject') is null then continue; end if;
      begin pct := greatest(0, least(100, (x->>'pct')::numeric)); exception when others then pct := 0; end;
      if pct <= 0 or coalesce(x->>'file', '') not like 'sert/%' then continue; end if;
      certs := certs || jsonb_build_object('subject', x->>'subject', 'pct', pct, 'number', left(coalesce(x->>'number', ''), 40),
        'file', left(x->>'file', 200), 'status', 'tekshirilmoqda');
    end loop;
  end if;
  loop
    code := 'M';
    for i in 1..5 loop code := code || substr(abc, 1 + floor(random() * 32)::int, 1); end loop;
    begin
      insert into mock_participants (code, name, phone, telegram, variant, certs, cert_status)
      values (code, p_name, p_phone, nullif(left(btrim(coalesce(p_tg, '')), 40), ''), v, certs,
        case when jsonb_array_length(certs) > 0 then 'tekshirilmoqda' end);
      exit;
    exception when unique_violation then null;
    end;
  end loop;
  return jsonb_build_object('ok', true, 'code', code);
end $$;

create or replace function public.mock_login(p_code text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare p public.mock_participants; t jsonb;
begin
  select * into p from mock_participants where code = upper(btrim(coalesce(p_code, '')));
  if not found then return jsonb_build_object('ok', false, 'err', 'Kod topilmadi. Avval ro''yxatdan o''ting.'); end if;
  t := mock_times(p);
  return jsonb_build_object('ok', true, 'name', p.name, 'variant', p.variant, 'submitted', p.submitted_at is not null,
    'started', p.started_at is not null, 'start', t->'start', 'last_entry', t->'last_entry', 'dur_min', t->'dur_min', 'now', now(),
    'certs', (select coalesce(jsonb_agg(jsonb_build_object('subject', mock_name(x->>'subject'), 'pct', x->'pct')), '[]')
              from jsonb_array_elements(p.certs) x),
    'result', case when p.submitted_at is not null then p.result end);
end $$;

create or replace function public.mock_build_paper(v text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare secs jsonb := '[]'; k text; items jsonb; n int;
begin
  foreach k in array case when v = 'huquq' then array['huquq'] else array['ona_tili', 'matematika', 'tarix', 'huquq', 'ingliz_tili'] end loop
    if k = 'huquq' then
      n := case when v = 'huquq' then 45 else 30 end;
      -- har bir pozitsiya uchun 8 blokdan tasodifiy biri
      select jsonb_agg(jsonb_build_object('id', q.id, 'perm', case when q.type = 'mc' then
               (select jsonb_agg(g order by random()) from generate_series(0, 3) g) end) order by q.pos)
        into items
        from (select distinct on (pos) id, pos, type from mock_items
              where subject = 'huquq' and pos <= n order by pos, random()) q;
    else
      n := case when k = 'ingliz_tili' then 30 else 10 end;
      select jsonb_agg(jsonb_build_object('id', q.id, 'perm',
               (select jsonb_agg(g order by random()) from generate_series(0, 3) g)))
        into items
        from (select id from mock_items where subject = k order by random() limit n) q;
    end if;
    if items is null or jsonb_array_length(items) < n then raise exception 'Savollar banki yuklanmagan (%).', k; end if;
    secs := secs || jsonb_build_object('key', k, 'items', items);
  end loop;
  return secs;
end $$;

create or replace function public.mock_start(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.mock_participants; t jsonb; c public.mock_config; credited jsonb := '{}'; x jsonb; secs jsonb;
begin
  select * into c from mock_config where id = 1;
  select * into p from mock_participants where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'err', 'Kod topilmadi.'); end if;
  if p.submitted_at is not null then return jsonb_build_object('ok', false, 'err', 'Siz testni allaqachon topshirgansiz.'); end if;
  t := mock_times(p);
  if now() < (t->>'start')::timestamptz then return jsonb_build_object('ok', false, 'err', 'Test hali boshlanmadi.'); end if;
  if p.started_at is null then
    if now() > (t->>'last_entry')::timestamptz then
      return jsonb_build_object('ok', false, 'err', 'Kirish vaqti tugagan (boshlanganidan ' || c.late_min || ' daqiqa o''tdi).');
    end if;
    p.started_at := now();
    p.paper := mock_build_paper(p.variant);
    update mock_participants set started_at = p.started_at, paper = p.paper where id = p.id;
    t := mock_times(p);
  end if;
  if now() > (t->>'deadline')::timestamptz + interval '1 minute' then
    return jsonb_build_object('ok', false, 'err', 'Vaqt tugagan.');
  end if;
  for x in select * from jsonb_array_elements(p.certs) loop
    credited := credited || jsonb_build_object(x->>'subject', greatest(coalesce((credited->>(x->>'subject'))::numeric, 0), (x->>'pct')::numeric));
  end loop;
  select jsonb_agg(jsonb_build_object(
      'key', s->>'key', 'title', mock_name(s->>'key'),
      'block', case when p.variant = 'huquq' then 'Milliy sertifikat namunasi'
                    when s->>'key' = 'huquq' then 'Asosiy blok — 1-fan'
                    when s->>'key' = 'ingliz_tili' then 'Asosiy blok — 2-fan' else 'Majburiy blok' end,
      'cert_pct', coalesce((credited->>(s->>'key'))::numeric, 0),
      'items', (select jsonb_agg(jsonb_build_object('n', it.n, 'type', q.type, 'stem', q.stem,
                  'options', case when q.type = 'mc' then
                    (select jsonb_agg(q.options->((pm.j)::int) order by pm.o) from jsonb_array_elements_text(it.e->'perm') with ordinality pm(j, o))
                    else '[]'::jsonb end) order by it.n)
                from jsonb_array_elements(s->'items') with ordinality it(e, n) join mock_items q on q.id = it.e->>'id'))
    order by so)
    into secs
    from jsonb_array_elements(p.paper) with ordinality ss(s, so);
  return jsonb_build_object('ok', true, 'variant', p.variant, 'name', p.name, 'deadline', t->'deadline', 'now', now(),
    'sections', secs, 'draft', coalesce(p.draft, '{}'));
end $$;

create or replace function public.mock_clean(a jsonb) returns jsonb language sql immutable as $$
  select coalesce(jsonb_object_agg(k, left(v, 150)), '{}') from (
    select key k, case when jsonb_typeof(value) = 'string' then value #>> '{}' else value::text end v
    from jsonb_each(case when jsonb_typeof(a) = 'object' then a else '{}' end)
    where key ~ '^[a-z_]+_\d{1,2}$' and jsonb_typeof(value) <> 'null' limit 200) t $$;

create or replace function public.mock_save(p_code text, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.mock_participants; t jsonb;
begin
  select * into p from mock_participants where code = upper(btrim(coalesce(p_code, '')));
  if not found or p.submitted_at is not null or p.started_at is null then return jsonb_build_object('ok', false); end if;
  t := mock_times(p);
  if now() > (t->>'deadline')::timestamptz + interval '1 minute' then return jsonb_build_object('ok', false); end if;
  update mock_participants set draft = mock_clean(p_answers), draft_at = now() where id = p.id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.mock_submit(p_code text, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.mock_participants; t jsonb; ans jsonb; v_late boolean; cp jsonb := '{}'; x jsonb; s jsonb; it record; q public.mock_items;
  a text; ok boolean; L int; correct int; n int; cred int; fin int; pt numeric; res jsonb := '{}'; v_plain numeric := 0; v_wc numeric := 0;
  hans jsonb := '{}'; has_cred boolean := false;
begin
  select * into p from mock_participants where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'err', 'Kod topilmadi.'); end if;
  if p.submitted_at is not null then return jsonb_build_object('ok', false, 'err', 'Siz testni allaqachon topshirgansiz.'); end if;
  if p.started_at is null or p.paper is null then return jsonb_build_object('ok', false, 'err', 'Test boshlanmagan.'); end if;
  ans := mock_clean(p_answers);
  t := mock_times(p);
  v_late := now() > (t->>'deadline')::timestamptz + interval '2 minutes';
  for x in select * from jsonb_array_elements(p.certs) loop
    cp := cp || jsonb_build_object(x->>'subject', greatest(coalesce((cp->>(x->>'subject'))::numeric, 0), (x->>'pct')::numeric));
  end loop;
  for s in select * from jsonb_array_elements(p.paper) loop
    correct := 0; n := 0;
    for it in select e, o from jsonb_array_elements(s->'items') with ordinality z(e, o) loop
      n := n + 1;
      select * into q from mock_items where id = it.e->>'id';
      a := ans->>((s->>'key') || '_' || it.o);
      ok := false;
      if not v_late and a is not null and a <> '' then
        if q.type = 'open' then ok := mock_open_ok(a, q.answer, q.alts);
        else
          L := case when length(a) = 1 then strpos('ABCD', upper(a)) - 1 else -1 end;
          ok := L >= 0 and substr('ABCD', 1 + ((it.e->'perm'->>L)::int), 1) = q.answer;
        end if;
      end if;
      if ok then correct := correct + 1; end if;
      if s->>'key' = 'huquq' then hans := hans || jsonb_build_object(q.id, case when ok then 1 else 0 end); end if;
    end loop;
    cred := case when p.variant = 'umumiy' and cp ? (s->>'key') then round(n * (cp->>(s->>'key'))::numeric / 100) else 0 end;
    if cred > 0 then has_cred := true; end if;
    fin := greatest(correct, cred);
    pt := case s->>'key' when 'huquq' then 3.1 when 'ingliz_tili' then 2.1 else 1.1 end;
    res := res || jsonb_build_object(s->>'key', jsonb_build_object('title', mock_name(s->>'key'), 'correct', correct,
      'credited', cred, 'final', fin, 'of', n, 'points', round(fin * pt, 1), 'points_plain', round(correct * pt, 1)));
    v_plain := v_plain + correct * pt; v_wc := v_wc + fin * pt;
  end loop;
  v_plain := round(v_plain, 1); v_wc := round(v_wc, 1);
  update mock_participants set submitted_at = now(), draft = ans, late = v_late,
    result = jsonb_build_object('variant', p.variant, 'res', res, 'plain', v_plain, 'with_cert', v_wc, 'late', v_late, 'cert_pending', has_cred),
    plain = case when p.variant = 'umumiy' then v_plain end, with_cert = case when p.variant = 'umumiy' then v_wc end,
    huquq_raw = (res->'huquq'->>'correct')::int, huquq_ans = case when p.variant = 'huquq' then hans end,
    spent_min = round(extract(epoch from now() - p.started_at) / 60, 2)
  where id = p.id;
  return jsonb_build_object('ok', true, 'variant', p.variant, 'res', res, 'plain', v_plain, 'total', v_wc, 'late', v_late, 'cert_pending', has_cred);
end $$;

-- ---------- admin ----------
create or replace function public.mock_admin_verify(p_id uuid, p_subject text, p_status text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p public.mock_participants; v_certs jsonb; overall text;
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  if p_status not in ('tasdiqlandi', 'rad', 'tekshirilmoqda') then raise exception 'bad status'; end if;
  select * into p from mock_participants where id = p_id for update;
  select jsonb_agg(case when x->>'subject' = p_subject then x || jsonb_build_object('status', p_status, 'note', p_note) else x end)
    into v_certs from jsonb_array_elements(p.certs) x;
  overall := case when exists (select 1 from jsonb_array_elements(v_certs) x where x->>'status' = 'tekshirilmoqda') then 'tekshirilmoqda'
                  when exists (select 1 from jsonb_array_elements(v_certs) x where x->>'status' = 'rad') then 'qisman rad'
                  else 'tasdiqlandi' end;
  update mock_participants set certs = v_certs, cert_status = overall where id = p_id;
  return jsonb_build_object('ok', true, 'overall', overall);
end $$;

-- Savollar bankini yuklash (bir martalik maxfiy so'z bilan; savollar ochiq repoga tushmaydi)
create or replace function public.mock_load_bank(p_secret text, p_bank jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c public.mock_config; b text; k text; q jsonb; cnt int := 0;
begin
  select * into c from mock_config where id = 1;
  if mock_hash(p_secret) <> c.load_hash then raise exception 'forbidden'; end if;
  for b in select jsonb_object_keys(p_bank->'huquq_bloklar') loop
    for q in select * from jsonb_array_elements(p_bank->'huquq_bloklar'->b) loop
      insert into mock_items values (q->>'id', 'huquq', b, (q->>'n')::int, q->>'type', q->>'stem_html',
        coalesce(q->'options', '[]'), q->>'answer', coalesce(q->'answer_alts', '[]'))
      on conflict (id) do update set subject = excluded.subject, block = excluded.block, pos = excluded.pos, type = excluded.type,
        stem = excluded.stem, options = excluded.options, answer = excluded.answer, alts = excluded.alts;
      cnt := cnt + 1;
    end loop;
  end loop;
  for k in select jsonb_object_keys(p_bank->'pullar') loop
    for q in select * from jsonb_array_elements(p_bank->'pullar'->k) loop
      insert into mock_items values (q->>'id', k, null, (q->>'n')::int, coalesce(q->>'type', 'mc'), q->>'stem_html',
        coalesce(q->'options', '[]'), q->>'answer', coalesce(q->'answer_alts', '[]'))
      on conflict (id) do update set subject = excluded.subject, pos = excluded.pos, type = excluded.type,
        stem = excluded.stem, options = excluded.options, answer = excluded.answer, alts = excluded.alts;
      cnt := cnt + 1;
    end loop;
  end loop;
  return jsonb_build_object('ok', true, 'items', cnt);
end $$;

revoke all on function public.mock_times(public.mock_participants) from public, anon, authenticated;
revoke all on function public.mock_build_paper(text) from public, anon, authenticated;
grant execute on function public.mock_info(text), public.mock_register(text, text, text, text, text, jsonb), public.mock_login(text),
  public.mock_start(text), public.mock_save(text, jsonb), public.mock_submit(text, jsonb), public.mock_load_bank(text, jsonb)
  to anon, authenticated;
grant execute on function public.mock_admin_verify(uuid, text, text, text) to authenticated;

-- Admin sahifasidan savollar bankini yuklash (faqat admin sessiyasi)
create or replace function public.mock_admin_load_bank(p_bank jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c public.mock_config; tmp text := gen_random_uuid()::text; r jsonb;
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  select * into c from mock_config where id = 1;
  update mock_config set load_hash = mock_hash(tmp) where id = 1;
  r := mock_load_bank(tmp, p_bank);
  update mock_config set load_hash = c.load_hash where id = 1;
  return r;
end $$;
grant execute on function public.mock_admin_load_bank(jsonb) to authenticated;
