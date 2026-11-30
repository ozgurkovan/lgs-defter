-- Davet kodu testi: kod sayılıdır (yer bitince null döner), kapalı ve olmayan kod kullanılmaz, büyük/küçük harf ve boşluk
-- fark etmez, geri verilen yer yeniden kullanılır; yönetici kod açar, sayısını kullanılanın altına indiremez, kapatır;
-- veli ve çocuk kodları göremez, açamaz, kullanamaz. Sonuç hata mesajıyla döner; her şey geri alınır.
-- beklenen: {"ilk":"tr","ikinci":"tr","dolu":null,"geri_verince":"tr","kapali":null,"olmayan":null,"veli_goremez":0,"veli_acamaz":false,"veli_kullanamaz":true,"tablo_kapali":true,"yonetici_acti":true,"liste":true,"abd_kodu":"us-pa","alta_inmez":2,"bicim":"reddedildi"}
do $$
declare
  parent uuid := (select id from public.profiles where display_name = 'Test Veli' and role = 'parent');
  admin_parent uuid := (select id from public.profiles where display_name = 'ABD Veli' and role = 'parent');
  r jsonb := '{}';
  closed boolean := false;
  blocked boolean := false;
begin
  delete from public.app_admins;
  insert into public.app_admins (user_id) values (admin_parent);
  delete from public.invite_codes where code in ('TESTKOD2', 'TESTKAPALI', 'TESTABD', 'TESTYENI');
  insert into public.invite_codes (code, max_uses) values ('TESTKOD2', 2);
  insert into public.invite_codes (code, max_uses, active) values ('TESTKAPALI', 5, false);

  r := r || jsonb_build_object('ilk', public.invite_use(' testkod2 '));
  r := r || jsonb_build_object('ikinci', public.invite_use('TESTKOD2'));
  r := r || jsonb_build_object('dolu', public.invite_use('TESTKOD2'));
  perform public.invite_release('TESTKOD2');
  r := r || jsonb_build_object('geri_verince', public.invite_use('TESTKOD2'));
  r := r || jsonb_build_object('kapali', public.invite_use('TESTKAPALI'), 'olmayan', public.invite_use('YOKBOYLEKOD'));

  -- Veli: göremez, açamaz, kullanamaz
  perform set_config('request.jwt.claims', json_build_object('sub', parent, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  r := r || jsonb_build_object('veli_goremez', jsonb_array_length(public.admin_invites()),
    'veli_acamaz', public.admin_invite_save('TESTYENI', 'tr', 5, null, true));
  begin perform public.invite_use('TESTKOD2'); exception when others then blocked := true; end;
  begin perform 1 from public.invite_codes limit 1; exception when others then closed := true; end;
  r := r || jsonb_build_object('veli_kullanamaz', blocked, 'tablo_kapali', closed);

  -- Yönetici
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', admin_parent, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  r := r || jsonb_build_object('yonetici_acti', public.admin_invite_save('testyeni', 'tr', 5, 'test', true));
  r := r || jsonb_build_object('liste', public.admin_invites() @> '[{"code": "TESTYENI", "max_uses": 5, "used": 0}]'::jsonb);
  perform public.admin_invite_save('TESTABD', 'us-pa', 3, null, true);
  perform public.admin_invite_save('TESTKOD2', 'tr', 1, null, true);
  begin perform public.admin_invite_save('a b', 'tr', 3, null, true); r := r || '{"bicim": "kabul"}';
  exception when others then r := r || '{"bicim": "reddedildi"}'; end;

  perform set_config('role', 'postgres', true);
  r := r || jsonb_build_object('abd_kodu', public.invite_use('TESTABD'),
    'alta_inmez', (select max_uses from public.invite_codes where code = 'TESTKOD2'));
  raise exception 'SONUC %', r;
end $$;
