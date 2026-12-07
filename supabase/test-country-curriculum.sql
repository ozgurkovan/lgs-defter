-- Ülke ve müfredat ayrımı testi: başka müfredatın konusu (aynı sınıf, haftası gelmiş) Türk öğrenciye açılmaz; öğrencinin
-- müfredatı değişince ona açılır; müfredatı çocuk değiştiremez, veli değiştirir; geçersiz kimlik reddedilir. Sonuç hata
-- mesajıyla döner; her şey geri alınır.
-- Ortak kümeler (supabase/curricula.sql, 2026-12-05): 'us-math' gibi ortak bir kümenin konusu Türk öğrenciye açılmaz,
-- o kümeyi kullanan eyaletin (us-pa) öğrencisine açılır; ortak kümeyle davet kodu açılamaz.
-- beklenen: {"varsayilan":"tr","baska_mufredat":0,"ortak_tr":0,"kendi_mufredati":1,"ortak_abd":1,"ortak_davet":"reddedildi","cocuk_ayar":"reddedildi","veli_ayar":"us-pa","gecersiz":"reddedildi","tr_konulari_tr":true,"karisik_takip":0}
do $$
declare
  kid uuid := (select id from public.profiles where display_name = 'IrfTest' and role = 'student');
  parent uuid := (select parent_id from public.family_links where student_id = kid and relation = 'parent' limit 1);
  g int := (select grade from public.profiles where id = kid);
  r jsonb := '{}';
begin
  r := r || jsonb_build_object('varsayilan', (select curriculum from public.profiles where id = kid),
    -- ABD konuları eyalet kısaltmasıyla başlar (pa.g4..., ca.g2...) ve müfredatı us- ile başlar; geri kalan her konu tr. Hiçbir Türk öğrencinin takibinde ABD
    -- konusu, hiçbir ABD öğrencisinin takibinde Türk konusu yok.
    'tr_konulari_tr', (select bool_and((id ~ '^[a-z]{2}[.]g[0-9]') = (curriculum like 'us-%')) from public.topics),
    'karisik_takip', (select count(*) from public.topic_status ts join public.profiles p on p.id = ts.student_id
      join public.topics t on t.id = ts.topic_id where not (t.curriculum = any (public.curriculum_set(p.curriculum)))
        -- BİLSEM konuları (supabase/bilsem.sql) Türk öğrenciye velisi açınca girer; müfredat kümesinde değildir, karışıklık sayılmaz.
        and not (t.curriculum = 'tr-bilsem' and coalesce(p.curriculum, 'tr') = 'tr')));
  -- Aynı sınıfın, haftası gelmiş bir ABD konusu: Türk öğrenciye açılmaz
  insert into public.topics (id, subject, name, grade, planned_start, curriculum)
    values ('zz-test.us-pa.math', 'matematik', 'Test topic', g, current_date - 7, 'us-pa'),
           ('zz-test.us-math.shared', 'matematik', 'Shared test topic', g, current_date - 7, 'us-math');
  perform public.activate_planned_topics();
  r := r || jsonb_build_object('baska_mufredat', (select count(*) from public.topic_status where topic_id = 'zz-test.us-pa.math'),
    'ortak_tr', (select count(*) from public.topic_status where topic_id = 'zz-test.us-math.shared'));
  begin insert into public.invite_codes (code, curriculum, max_uses) values ('ZZORTAK', 'us-math', 1); r := r || '{"ortak_davet": "kabul edildi"}';
  exception when others then r := r || jsonb_build_object('ortak_davet', 'reddedildi'); end;

  -- Çocuk müfredatını değiştiremez; veli değiştirir
  perform set_config('request.jwt.claims', json_build_object('sub', kid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  begin update public.profiles set curriculum = 'us-pa' where id = kid; r := r || '{"cocuk_ayar": "degisti"}';
  exception when others then r := r || jsonb_build_object('cocuk_ayar', 'reddedildi'); end;
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', parent, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  update public.profiles set curriculum = 'us-pa' where id = kid;
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
  r := r || jsonb_build_object('veli_ayar', (select curriculum from public.profiles where id = kid));

  -- Müfredatı değişen öğrenciye konu açılır (yalnızca ona)
  perform public.activate_planned_topics();
  r := r || jsonb_build_object('kendi_mufredati', (select count(*) from public.topic_status where topic_id = 'zz-test.us-pa.math'),
    'ortak_abd', (select count(*) from public.topic_status where topic_id = 'zz-test.us-math.shared'));

  begin update public.profiles set curriculum = 'ABD!' where id = kid; r := r || '{"gecersiz": "kabul edildi"}';
  exception when others then r := r || jsonb_build_object('gecersiz', 'reddedildi'); end;

  raise exception 'SONUC %', r;
end $$;
