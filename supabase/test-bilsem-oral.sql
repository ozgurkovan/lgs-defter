-- BİLSEM sözlü çalışma yetki testi: sözlü çalışmayı (profiles.bilsem_oral) öğrenci kendisi açamaz, veli açar; sözlü cevabı
-- veli yazar ve okur; çocuk kendi satırlarını ne yazabilir ne okuyabilir; başka aile okuyamaz ve yazamaz; bedava planda
-- BİLSEM günde 10 soru, hediye abonelikte sınır yok. Sonuç hata mesajıyla döner; her şey geri alınır.
-- beklenen: {"cocuk_acamaz":"reddedildi","veli_acti":true,"veli_yazdi":2,"veli_okudu":2,"cocuk_yazamaz":"reddedildi","cocuk_okuyamaz":0,"baska_veli_yazamaz":"reddedildi","baska_veli_okuyamaz":0,"bedava_bilsem":10,"hediye_bilsem":null}
do $$
declare
  kid uuid := (select id from public.profiles where display_name = 'test4.sinif' and role = 'student');
  parent uuid := (select parent_id from public.family_links where student_id = kid and relation = 'parent' limit 1);
  other_parent uuid := (select id from public.profiles where display_name = 'ABD Veli' and role = 'parent');
  r jsonb := '{}';
begin
  update public.profiles set bilsem_oral = null where id = kid;
  delete from public.bilsem_oral_answers where student_id = kid;

  -- Öğrenci açamaz, yazamaz
  perform set_config('request.jwt.claims', json_build_object('sub', kid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  begin update public.profiles set bilsem_oral = true where id = kid; r := r || '{"cocuk_acamaz": "degisti"}';
  exception when others then r := r || jsonb_build_object('cocuk_acamaz', 'reddedildi'); end;
  begin insert into public.bilsem_oral_answers (student_id, kind, item_key, rating) values (kid, 'neden', 'test', 2);
    r := r || '{"cocuk_yazamaz": "yazdi"}';
  exception when others then r := r || jsonb_build_object('cocuk_yazamaz', 'reddedildi'); end;

  -- Veli açar, yazar, okur
  perform set_config('request.jwt.claims', json_build_object('sub', parent, 'role', 'authenticated')::text, true);
  update public.profiles set bilsem_oral = true where id = kid;
  r := r || jsonb_build_object('veli_acti', (select bilsem_oral from public.profiles where id = kid));
  insert into public.bilsem_oral_answers (student_id, kind, item_key, rating) values (kid, 'neden', 'test-1', 2);
  insert into public.bilsem_oral_answers (student_id, kind, item_key, rating, level, stranger) values (kid, 'sayi', 'sayi', 0, 4, true);
  r := r || jsonb_build_object('veli_yazdi', (select count(*) from public.bilsem_oral_answers where student_id = kid and asked_by = parent));
  r := r || jsonb_build_object('veli_okudu', (select count(*) from public.bilsem_oral_answers where student_id = kid));

  -- Çocuk okuyamaz
  perform set_config('request.jwt.claims', json_build_object('sub', kid, 'role', 'authenticated')::text, true);
  r := r || jsonb_build_object('cocuk_okuyamaz', (select count(*) from public.bilsem_oral_answers where student_id = kid));

  -- Başka aile okuyamaz, yazamaz
  perform set_config('request.jwt.claims', json_build_object('sub', other_parent, 'role', 'authenticated')::text, true);
  begin insert into public.bilsem_oral_answers (student_id, kind, item_key, rating) values (kid, 'neden', 'test-2', 1);
    r := r || '{"baska_veli_yazamaz": "yazdi"}';
  exception when others then r := r || jsonb_build_object('baska_veli_yazamaz', 'reddedildi'); end;
  r := r || jsonb_build_object('baska_veli_okuyamaz', (select count(*) from public.bilsem_oral_answers where student_id = kid));

  perform set_config('role', 'postgres', true);
  r := r || jsonb_build_object('bedava_bilsem', (public.plan_caps(null)->>'bilsem_day')::int,
    'hediye_bilsem', (select (public.plan_caps(s.parent_id)->>'bilsem_day')::int from public.subscriptions s
      where s.source = 'gift' and s.starts_at <= now() and (s.ends_at is null or s.ends_at > now()) limit 1));
  raise exception 'SONUC %', r;
end $$;
