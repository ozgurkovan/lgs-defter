-- Konu anlatımı yetki testi: öğrenci denetlenmiş anlatımı görür, denetlenmemişi ve kapalıyı görmez, anlatımı değiştiremez;
-- kendi anlatım kaydını açar ve bitirir, başkası adına açamaz; veli çocuğun kaydını görür ama yazamaz; aileye bağlı
-- olmayan biri ne anlatımı ne kaydı görür. Sonuç hata mesajıyla döner; her şey geri alınır.
-- beklenen: {"denetlenmis":1,"denetlenmemis":0,"kapali":0,"ogrenci_degistiremez":"reddedildi","kayit_acti":1,"bitirdi":true,"baskasi_adina":"reddedildi","veli_goruyor":1,"veli_yazamaz":"reddedildi","yabanci_anlatim":0,"yabanci_kayit":0}
do $$
declare
  kid uuid := (select id from public.profiles where display_name = 'IrfTest' and role = 'student');
  parent uuid := (select parent_id from public.family_links where student_id = kid and relation = 'parent' limit 1);
  other uuid := (select id from public.profiles where role = 'student' and id <> kid order by created_at limit 1);
  t1 text; t2 text; t3 text;
  r jsonb := '{}';
  n int; b boolean;
begin
  select id into t1 from public.topics t where not exists (select 1 from public.topic_lessons l where l.topic_id = t.id) order by id limit 1;
  select id into t2 from public.topics t where not exists (select 1 from public.topic_lessons l where l.topic_id = t.id) and id <> t1 order by id limit 1;
  select id into t3 from public.topics t where not exists (select 1 from public.topic_lessons l where l.topic_id = t.id) and id not in (t1, t2) order by id limit 1;
  insert into public.topic_lessons (topic_id, summary, cards, verified, active) values
    (t1, 'test', '[{"text":"test"}]', true, true), (t2, 'test', '[{"text":"test"}]', false, true), (t3, 'test', '[{"text":"test"}]', true, false);
  delete from public.lesson_runs where topic_id in (t1, t2, t3);

  perform set_config('request.jwt.claims', json_build_object('sub', kid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into n from public.topic_lessons where topic_id = t1; r := r || jsonb_build_object('denetlenmis', n);
  select count(*) into n from public.topic_lessons where topic_id = t2; r := r || jsonb_build_object('denetlenmemis', n);
  select count(*) into n from public.topic_lessons where topic_id = t3; r := r || jsonb_build_object('kapali', n);
  begin update public.topic_lessons set summary = 'x' where topic_id = t1; r := r || '{"ogrenci_degistiremez": "degistirdi"}';
  exception when others then r := r || jsonb_build_object('ogrenci_degistiremez', 'reddedildi'); end;
  insert into public.lesson_runs (student_id, topic_id) values (kid, t1);
  select count(*) into n from public.lesson_runs where student_id = kid and topic_id = t1; r := r || jsonb_build_object('kayit_acti', n);
  update public.lesson_runs set finished_at = now(), pre_missed = 1, ask_wrong = 2, path = 'short' where student_id = kid and topic_id = t1;
  select finished_at is not null into b from public.lesson_runs where student_id = kid and topic_id = t1; r := r || jsonb_build_object('bitirdi', b);
  begin insert into public.lesson_runs (student_id, topic_id) values (other, t1); r := r || '{"baskasi_adina": "acti"}';
  exception when others then r := r || jsonb_build_object('baskasi_adina', 'reddedildi'); end;

  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', parent, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into n from public.lesson_runs where student_id = kid and topic_id = t1; r := r || jsonb_build_object('veli_goruyor', n);
  update public.lesson_runs set ask_wrong = 0 where student_id = kid and topic_id = t1;
  get diagnostics n = row_count; r := r || jsonb_build_object('veli_yazamaz', case when n = 0 then 'reddedildi' else 'yazdi' end);

  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select count(*) into n from public.topic_lessons where topic_id = t1; r := r || jsonb_build_object('yabanci_anlatim', n);
  select count(*) into n from public.lesson_runs where topic_id = t1; r := r || jsonb_build_object('yabanci_kayit', n);

  perform set_config('role', 'postgres', true);
  raise exception 'SONUC %', r;
end $$;
