-- Kitap kataloğu testi: katalogdaki sorular çocuğun kitabına sayfa aralığına göre ve hikâye sırasıyla verilir, aynı soru
-- iki kez verilmez, kitap kataloğa bağlanır; sonraki sayfalar yüklenince kalan sorular gelir; kapalı soru verilmez;
-- çocuğun "soruda sorun var" dediği soru katalogdan da kapanır; yönetici kitapları görür ve onaylar; veli ve çocuk
-- katalog tablolarını okuyamaz, onaylayamaz; saatlik sıra kitap görevine bırakılan gönderimi vermez.
-- Sonuç hata mesajıyla döner; her şey geri alınır.
-- beklenen: {"ilk":2,"sira":"1,2","bagli":true,"tekrar":0,"devami":2,"kapali_verilmedi":true,"bildirince_kapandi":true,"ikinci_cocuk":3,"veli_goremez":0,"veli_onaylayamaz":false,"tablo_kapali":true,"yonetici_gorur":true,"cocuk_sayisi":2,"onay":true,"onaylandi":true,"sirada_yok":true}
do $$
declare
  kid uuid := (select id from public.profiles where display_name = 'test4.sinif' and role = 'student');
  kid2 uuid := (select id from public.profiles where display_name = 'IrfTest' and role = 'student');
  parent uuid := (select id from public.profiles where display_name = 'Test Veli' and role = 'parent');
  admin_parent uuid := (select id from public.profiles where display_name = 'ABD Veli' and role = 'parent');
  cat uuid; bk uuid; bk2 uuid; sub uuid; qid uuid;
  r jsonb := '{}';
  n int;
  closed boolean := false;
begin
  delete from public.app_admins;
  insert into public.app_admins (user_id) values (admin_parent);
  insert into public.book_catalog (title, author, grade, pages_to) values ('Test Kitabı', 'Test Yazar', 4, 40) returning id into cat;
  insert into public.book_catalog_questions (catalog_id, seq, page_from, page_to, stem, choices, answer) values
    (cat, 1, 5, 6, 'test kitap soru 1', '{"A":"1","B":"2","C":"3"}', 'A'),
    (cat, 2, 12, 12, 'test kitap soru 2', '{"A":"1","B":"2","C":"3"}', 'B'),
    (cat, 3, 25, 27, 'test kitap soru 3', '{"A":"1","B":"2","C":"3"}', 'C'),
    (cat, 4, 30, 30, 'test kitap soru 4', '{"A":"1","B":"2","C":"3"}', 'A'),
    (cat, 5, 38, 39, 'test kitap soru 5 (kapalı)', '{"A":"1","B":"2","C":"3"}', 'A');
  update public.book_catalog_questions set active = false where catalog_id = cat and seq = 5;
  insert into public.books (student_id, title, created_by) values (kid, 'test kitabı', kid) returning id into bk;

  -- İlk yükleme: 1-20. sayfalar
  r := r || jsonb_build_object('ilk', public.book_catalog_apply(bk, cat, 1, 20));
  r := r || jsonb_build_object('sira', (select string_agg(right(stem, 1), ',' order by created_at) from public.questions where book_id = bk),
    'bagli', (select catalog_id = cat from public.books where id = bk));
  r := r || jsonb_build_object('tekrar', public.book_catalog_apply(bk, cat, 1, 20));
  -- Sonraki yükleme: kitabın kalanı
  r := r || jsonb_build_object('devami', public.book_catalog_apply(bk, cat, 21, 100));
  r := r || jsonb_build_object('kapali_verilmedi', not exists (select 1 from public.questions where book_id = bk and stem like '%kapalı%'));

  -- Çocuk bir soruyu bildirir: katalogdaki soru kapanır, sonraki çocuğa verilmez
  select id into qid from public.questions where book_id = bk and stem = 'test kitap soru 2';
  insert into public.question_feedback (student_id, question_id, kind) values (kid, qid, 'cevap_yanlis');
  r := r || jsonb_build_object('bildirince_kapandi', (select not active from public.book_catalog_questions where catalog_id = cat and seq = 2));
  insert into public.books (student_id, title, created_by) values (kid2, 'Test Kitabi', kid2) returning id into bk2;
  r := r || jsonb_build_object('ikinci_cocuk', public.book_catalog_apply(bk2, cat, 1, 100));

  -- Saatlik sıra kitap görevine bırakılan gönderimi vermez
  insert into public.submissions (kind, student_id, uploaded_by, book_id, status, submitted_at, route)
    values ('okuma', kid, kid, bk, 'submitted', now(), 'kitap') returning id into sub;
  r := r || jsonb_build_object('sirada_yok', not (public.upload_queue()->'ids' ? sub::text));

  -- Veli: göremez, onaylayamaz
  perform set_config('request.jwt.claims', json_build_object('sub', parent, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  r := r || jsonb_build_object('veli_goremez', jsonb_array_length(public.admin_books()), 'veli_onaylayamaz', public.admin_book_verify(cat, true));
  begin perform 1 from public.book_catalog_questions limit 1; exception when others then closed := true; end;
  r := r || jsonb_build_object('tablo_kapali', closed);

  -- Yönetici
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', admin_parent, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  r := r || jsonb_build_object('yonetici_gorur', public.admin_books() @> jsonb_build_array(jsonb_build_object('id', cat, 'questions', 3, 'closed', 2)),
    'cocuk_sayisi', (select (x->>'children')::int from jsonb_array_elements(public.admin_books()) x where x->>'id' = cat::text));
  r := r || jsonb_build_object('onay', public.admin_book_verify(cat, true));
  perform set_config('role', 'postgres', true);
  r := r || jsonb_build_object('onaylandi', (select verified and verified_at is not null from public.book_catalog where id = cat));
  raise exception 'SONUC %', r;
end $$;
