-- 07_mock2.sql — Mock imtihon 2-kun: ikki til (uz/ru), bir nechta imtihon (mock_config.id = imtihon raqami)
-- Savollar banki bu yerda YO'Q: admin sahifasidan mock_admin_load_bank2() bilan yuklanadi.

alter table public.mock_config drop constraint if exists mock_config_id_check;
alter table public.mock_config add column if not exists title text;
insert into public.mock_config (id, start_at, access_hash, load_hash, title)
values (2, '2026-12-16 21:00:00+05', '489af9ed7af04d2c9a789b66af91befa5f8a86cef01df3dd92116f4451e988fd', md5(random()::text), '2-kun (uz/ru)')
on conflict (id) do nothing;

alter table public.mock_items add column if not exists exam int not null default 1;
alter table public.mock_items add column if not exists stem_ru text;
alter table public.mock_items add column if not exists options_ru jsonb;
alter table public.mock_items add column if not exists answer_ru text;
alter table public.mock_items add column if not exists alts_ru jsonb;
create index if not exists mock_items_esp on public.mock_items (exam, subject, pos);

alter table public.mock_participants add column if not exists exam int not null default 1;
alter table public.mock_participants add column if not exists lang text not null default 'uz';

create or replace function public.mock_norm(s text) returns text language sql immutable as $$
  select btrim(regexp_replace(regexp_replace(
    translate(lower(coalesce(s, '')), '‘’ʻʼ`´ё', repeat('''', 6) || 'е'),
    '[.,;:!?"«»()]', ' ', 'g'), '\s+', ' ', 'g')) $$;

create or replace function public.mock_tr(lang text, uz text, ru text) returns text language sql immutable as $$
  select case when lang = 'ru' then ru else uz end $$;

create or replace function public.mock_name(k text) returns text language sql immutable as $$
  select case k when 'ona_tili' then 'Ona tili' when 'rus_tili' then 'Rus tili' when 'matematika' then 'Matematika'
    when 'tarix' then 'O''zbekiston tarixi' when 'huquq' then 'Huquq' when 'ingliz_tili' then 'Ingliz tili' end $$;

create or replace function public.mock_times(p public.mock_participants) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c public.mock_config; st timestamptz; dur interval; dl timestamptz;
begin
  select * into c from mock_config where id = p.exam;
  st := coalesce(p.start_override, c.start_at);
  dur := make_interval(mins => case when p.variant = 'huquq' then c.dur_huquq else c.dur_umumiy end);
  if p.started_at is not null then
    dl := least(p.started_at + dur, st + dur + make_interval(mins => c.late_min));
  end if;
  return jsonb_build_object('start', st, 'last_entry', st + make_interval(mins => c.late_min),
    'dur_min', (extract(epoch from dur) / 60)::int, 'deadline', dl);
end $$;

create or replace function public.mock_info(p_key text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c public.mock_config; ok boolean := true;
begin
  select * into c from mock_config where access_hash = mock_hash(p_key) order by id desc limit 1;
  if not found then ok := false; select * into c from mock_config order by id desc limit 1; end if;
  return jsonb_build_object('key_ok', ok, 'exam', c.id, 'start', c.start_at, 'now', now(),
    'last_entry', c.start_at + make_interval(mins => c.late_min), 'dur_umumiy', c.dur_umumiy, 'dur_huquq', c.dur_huquq);
end $$;

drop function if exists public.mock_register(text, text, text, text, text, jsonb);

create or replace function public.mock_register(p_key text, p_name text, p_phone text, p_tg text, p_variant text, p_certs jsonb, p_lang text default 'uz')
returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.mock_config; v text; lg text := case when p_lang = 'ru' then 'ru' else 'uz' end; certs jsonb := '[]'; x jsonb; pct numeric; code text; abc text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; i int;
begin
  select * into c from mock_config where access_hash = mock_hash(p_key) order by id desc limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'err', mock_tr(lg, 'Havola noto''g''ri. To''lovdan so''ng @Huquqologiya_admin yuborgan havoladan kiring.',
      'Неверная ссылка. Войдите по ссылке, которую прислал @Huquqologiya_admin после оплаты.'));
  end if;
  if now() > c.start_at + make_interval(mins => c.late_min) then
    return jsonb_build_object('ok', false, 'err', mock_tr(lg, 'Ro''yxatdan o''tish yakunlangan.', 'Регистрация завершена.'));
  end if;
  p_name := left(btrim(coalesce(p_name, '')), 80); p_phone := left(btrim(coalesce(p_phone, '')), 30);
  if length(p_name) < 3 or p_phone = '' then
    return jsonb_build_object('ok', false, 'err', mock_tr(lg, 'Ism familiya va telefon raqamini kiriting.', 'Введите имя, фамилию и номер телефона.'));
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
      insert into mock_participants (code, name, phone, telegram, variant, certs, cert_status, exam, lang)
      values (code, p_name, p_phone, nullif(left(btrim(coalesce(p_tg, '')), 40), ''), v, certs,
        case when jsonb_array_length(certs) > 0 then 'tekshirilmoqda' end, c.id, lg);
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
  if not found then return jsonb_build_object('ok', false, 'err', 'Kod topilmadi. Avval ro''yxatdan o''ting. / Код не найден.'); end if;
  t := mock_times(p);
  return jsonb_build_object('ok', true, 'name', p.name, 'variant', p.variant, 'lang', p.lang, 'exam', p.exam, 'submitted', p.submitted_at is not null,
    'started', p.started_at is not null, 'start', t->'start', 'last_entry', t->'last_entry', 'dur_min', t->'dur_min', 'now', now(),
    'certs', (select coalesce(jsonb_agg(jsonb_build_object('subject', mock_name(x->>'subject'), 'pct', x->'pct')), '[]')
              from jsonb_array_elements(p.certs) x),
    'result', case when p.submitted_at is not null then p.result end);
end $$;

drop function if exists public.mock_build_paper(text);
create or replace function public.mock_build_paper(e int, v text, lg text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare secs jsonb := '[]'; k text; items jsonb; n int;
begin
  foreach k in array case when v = 'huquq' then array['huquq']
      else array[case when lg = 'ru' then 'rus_tili' else 'ona_tili' end, 'matematika', 'tarix', 'huquq', 'ingliz_tili'] end loop
    if k = 'huquq' then
      n := case when v = 'huquq' then 45 else 30 end;
      select jsonb_agg(jsonb_build_object('id', q.id, 'perm', case when q.type = 'mc' then
               (select jsonb_agg(g order by random()) from generate_series(0, 3) g) end) order by q.pos)
        into items
        from (select distinct on (pos) id, pos, type from mock_items
              where exam = e and subject = 'huquq' and pos <= n order by pos, random()) q;
    else
      n := case when k = 'ingliz_tili' then 30 else 10 end;
      select jsonb_agg(jsonb_build_object('id', q.id, 'perm',
               (select jsonb_agg(g order by random()) from generate_series(0, 3) g)))
        into items
        from (select id from mock_items where exam = e and subject = k order by random() limit n) q;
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
  select * into p from mock_participants where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'err', 'Kod topilmadi. / Код не найден.'); end if;
  select * into c from mock_config where id = p.exam;
  if p.submitted_at is not null then return jsonb_build_object('ok', false, 'err', mock_tr(p.lang, 'Siz testni allaqachon topshirgansiz.', 'Вы уже сдали тест.')); end if;
  t := mock_times(p);
  if now() < (t->>'start')::timestamptz then return jsonb_build_object('ok', false, 'err', mock_tr(p.lang, 'Test hali boshlanmadi.', 'Тест ещё не начался.')); end if;
  if p.started_at is null then
    if now() > (t->>'last_entry')::timestamptz then
      return jsonb_build_object('ok', false, 'err', mock_tr(p.lang, 'Kirish vaqti tugagan (boshlanganidan ' || c.late_min || ' daqiqa o''tdi).', 'Время входа истекло (прошло ' || c.late_min || ' минут после начала).'));
    end if;
    p.started_at := now();
    p.paper := mock_build_paper(p.exam, p.variant, p.lang);
    update mock_participants set started_at = p.started_at, paper = p.paper where id = p.id;
    t := mock_times(p);
  end if;
  if now() > (t->>'deadline')::timestamptz + interval '1 minute' then
    return jsonb_build_object('ok', false, 'err', mock_tr(p.lang, 'Vaqt tugagan.', 'Время вышло.'));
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
      'items', (select jsonb_agg(jsonb_build_object('n', it.n, 'type', q.type, 'stem', case when p.lang = 'ru' and q.stem_ru is not null then q.stem_ru else q.stem end,
                  'options', case when q.type = 'mc' then
                    (select jsonb_agg((case when p.lang = 'ru' and q.options_ru is not null then q.options_ru else q.options end)->((pm.j)::int) order by pm.o) from jsonb_array_elements_text(it.e->'perm') with ordinality pm(j, o))
                    else '[]'::jsonb end) order by it.n)
                from jsonb_array_elements(s->'items') with ordinality it(e, n) join mock_items q on q.id = it.e->>'id'))
    order by so)
    into secs
    from jsonb_array_elements(p.paper) with ordinality ss(s, so);
  return jsonb_build_object('ok', true, 'variant', p.variant, 'lang', p.lang, 'name', p.name, 'deadline', t->'deadline', 'now', now(),
    'sections', secs, 'draft', coalesce(p.draft, '{}'));
end $$;

create or replace function public.mock_submit(p_code text, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.mock_participants; t jsonb; ans jsonb; v_late boolean; cp jsonb := '{}'; x jsonb; s jsonb; it record; q public.mock_items;
  a text; ok boolean; L int; correct int; n int; cred int; fin int; pt numeric; res jsonb := '{}'; v_plain numeric := 0; v_wc numeric := 0;
  hans jsonb := '{}'; has_cred boolean := false;
begin
  select * into p from mock_participants where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then return jsonb_build_object('ok', false, 'err', 'Kod topilmadi. / Код не найден.'); end if;
  if p.submitted_at is not null then return jsonb_build_object('ok', false, 'err', mock_tr(p.lang, 'Siz testni allaqachon topshirgansiz.', 'Вы уже сдали тест.')); end if;
  if p.started_at is null or p.paper is null then return jsonb_build_object('ok', false, 'err', mock_tr(p.lang, 'Test boshlanmagan.', 'Тест не начат.')); end if;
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
        if q.type = 'open' then ok := case when p.lang = 'ru' and q.answer_ru is not null then mock_open_ok(a, q.answer_ru, q.alts_ru) else mock_open_ok(a, q.answer, q.alts) end;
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

-- 2-kun formatidagi bankni yuklash (faqat admin). Fan pullari IDsi oldiga 'D<imtihon>_' qo'shiladi.
create or replace function public.mock_admin_load_bank2(p_exam int, p_bank jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare b text; k text; q jsonb; cnt int := 0; L jsonb; v_id text; mainl text;
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  if not exists (select 1 from mock_config where id = p_exam) then raise exception 'imtihon % yo''q', p_exam; end if;
  for b in select jsonb_object_keys(p_bank->'huquq_bloklar') loop
    for q in select * from jsonb_array_elements(p_bank->'huquq_bloklar'->b) loop
      insert into mock_items (id, subject, block, pos, type, stem, options, answer, alts, exam, stem_ru, options_ru, answer_ru, alts_ru)
      values (q->>'id', 'huquq', b, (q->>'n')::int, q->>'type', q->'uz'->>'stem_html', coalesce(q->'uz'->'options', '[]'),
        case when q->>'type' = 'open' then q->'answer_uz'->>0 else q->>'answer' end,
        case when q->>'type' = 'open' then coalesce(q->'answer_uz', '[]') else '[]' end,
        p_exam, q->'ru'->>'stem_html', q->'ru'->'options',
        case when q->>'type' = 'open' then q->'answer_ru'->>0 end,
        case when q->>'type' = 'open' then coalesce(q->'answer_ru', '[]') end)
      on conflict (id) do update set subject = excluded.subject, block = excluded.block, pos = excluded.pos, type = excluded.type,
        stem = excluded.stem, options = excluded.options, answer = excluded.answer, alts = excluded.alts, exam = excluded.exam,
        stem_ru = excluded.stem_ru, options_ru = excluded.options_ru, answer_ru = excluded.answer_ru, alts_ru = excluded.alts_ru;
      cnt := cnt + 1;
    end loop;
  end loop;
  for k in select jsonb_object_keys(p_bank->'pullar') loop
    for q in select * from jsonb_array_elements(p_bank->'pullar'->k) loop
      mainl := case when q ? 'uz' then 'uz' when q ? 'en' then 'en' else 'ru' end;
      L := q->mainl;
      v_id := 'D' || p_exam || '_' || (q->>'id');
      insert into mock_items (id, subject, block, pos, type, stem, options, answer, alts, exam, stem_ru, options_ru)
      values (v_id, k, null, (q->>'n')::int, coalesce(q->>'type', 'mc'), L->>'stem_html', coalesce(L->'options', '[]'), q->>'answer', '[]',
        p_exam, q->'ru'->>'stem_html', q->'ru'->'options')
      on conflict (id) do update set subject = excluded.subject, pos = excluded.pos, type = excluded.type, stem = excluded.stem,
        options = excluded.options, answer = excluded.answer, exam = excluded.exam, stem_ru = excluded.stem_ru, options_ru = excluded.options_ru;
      cnt := cnt + 1;
    end loop;
  end loop;
  return jsonb_build_object('ok', true, 'items', cnt, 'exam', p_exam);
end $$;

revoke all on function public.mock_build_paper(int, text, text) from public, anon, authenticated;
grant execute on function public.mock_register(text, text, text, text, text, jsonb, text) to anon, authenticated;
grant execute on function public.mock_admin_load_bank2(int, jsonb) to authenticated;
