-- BİLSEM yetki testi: günlük BİLSEM sayısını (daily_by_subject.bilsem) öğrenci kendisi açamaz, veli açar; veli çocuğuna
-- BİLSEM konularını takibe alabilir; BİLSEM konuları Türkiye müfredatına kendiliğinden girmez (yıllık plan açmaz); her
-- sınıfta 16 konu vardır. Sonuç hata mesajıyla döner; her şey geri alınır.
-- beklenen: {"cocuk_acamaz":"reddedildi","veli_acti":80,"veli_konu_acti":16,"kendiliginden_acilmaz":true,"konu_sayisi":"16/16/16"}
do $$
declare
  kid uuid := (select id from public.profiles where display_name = 'test4.sinif' and role = 'student');
  parent uuid := (select parent_id from public.family_links where student_id = kid and relation = 'parent' limit 1);
  r jsonb := '{}';
begin
  -- Öğrenci açamaz
  perform set_config('request.jwt.claims', json_build_object('sub', kid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  begin update public.profiles set daily_by_subject = '{"bilsem": 80}' where id = kid; r := r || '{"cocuk_acamaz": "degisti"}';
  exception when others then r := r || jsonb_build_object('cocuk_acamaz', 'reddedildi'); end;

  -- Veli açar ve konuları takibe alır
  perform set_config('request.jwt.claims', json_build_object('sub', parent, 'role', 'authenticated')::text, true);
  update public.profiles set daily_by_subject = coalesce(daily_by_subject, '{}') || '{"bilsem": 80}' where id = kid;
  r := r || jsonb_build_object('veli_acti', (select (daily_by_subject->>'bilsem')::int from public.profiles where id = kid));
  insert into public.topic_status (student_id, topic_id, status)
    select kid, id, 'active' from public.topics where curriculum = 'tr-bilsem' and grade = 3
    on conflict (student_id, topic_id) do nothing;
  insert into public.items (student_id, track, topic_id, step, interval_days, due_date)
    select kid, 'topic', t.id, 0, 1, current_date from public.topics t where t.curriculum = 'tr-bilsem' and t.grade = 3
      and not exists (select 1 from public.items i where i.student_id = kid and i.track = 'topic' and i.topic_id = t.id);
  r := r || jsonb_build_object('veli_konu_acti', (select count(*) from public.items i join public.topics t on t.id = i.topic_id
    where i.student_id = kid and i.track = 'topic' and t.subject = 'bilsem'));

  perform set_config('role', 'postgres', true);
  r := r || jsonb_build_object('kendiliginden_acilmaz', not ('tr-bilsem' = any (public.curriculum_set('tr'))),
    'konu_sayisi', (select string_agg(n::text, '/' order by g) from (select grade g, count(*) n from public.topics where curriculum = 'tr-bilsem' group by grade) x));
  raise exception 'SONUC %', r;
end $$;
