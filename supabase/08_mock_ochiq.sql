-- 08_mock_ochiq.sql — imtihonni hamma uchun ochiq va muddatsiz qilish (kalitsiz kirish)
alter table public.mock_config add column if not exists is_open boolean not null default false;
update public.mock_config set is_open = true, late_min = 525600 where id = 2;

create or replace function public.mock_info(p_key text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c public.mock_config; ok boolean := true;
begin
  select * into c from mock_config where access_hash = mock_hash(p_key) order by id desc limit 1;
  if not found then select * into c from mock_config where is_open order by id desc limit 1; end if;
  if not found then ok := false; select * into c from mock_config order by id desc limit 1; end if;
  return jsonb_build_object('key_ok', ok, 'exam', c.id, 'open', c.is_open, 'start', c.start_at, 'now', now(),
    'last_entry', c.start_at + make_interval(mins => c.late_min), 'dur_umumiy', c.dur_umumiy, 'dur_huquq', c.dur_huquq);
end $$;

create or replace function public.mock_register(p_key text, p_name text, p_phone text, p_tg text, p_variant text, p_certs jsonb, p_lang text default 'uz')
returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.mock_config; v text; lg text := case when p_lang = 'ru' then 'ru' else 'uz' end; certs jsonb := '[]'; x jsonb; pct numeric; code text; abc text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; i int;
begin
  select * into c from mock_config where access_hash = mock_hash(p_key) order by id desc limit 1;
  if not found then select * into c from mock_config where is_open order by id desc limit 1; end if;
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

select id, is_open, late_min from mock_config order by id;
