-- Kitap kataloğu (velinin isteği, 2026-11-30: "kitapları ve sorularını tutmalıyız, verify ettik mi aynı soruları sorarız";
-- "Haiku bunları text yapsa sonra Sonnet okusa"). Bir kitap bir kez işlenir; soruları ve bizim yazdığımız hikâye özeti
-- saklanır. Aynı kitabı yükleyen sonraki çocuk hazır soruları alır: yeniden yazılmaz.
--   book_catalog           : kitap (ad, yazar, yayınevi, dizi), bizim özetimiz, eşleştirme için içindekiler, doğrulandı mı.
--   book_catalog_questions : kitabın soruları, hikâye sırasıyla (seq), sayfa aralığıyla. Kitabın metni SAKLANMAZ.
--   books.catalog_id       : çocuğun kitabı katalogdaki hangi kitap.
--   questions.catalog_q_id : çocuğa verilen soru katalogdaki hangi sorudan kopyalandı.
-- Kitap yüklemesi iki adımda işlenir: saatlik görev (küçük model) sayfaları yazıya döker ve gönderimi kitap görevine
-- bırakır (submissions.route = 'kitap'); kitap görevi (güçlü model) yazıyı okur, soruları yazar. Yazı yalnızca yerelde,
-- geçici dosyada durur. Tablolar yalnızca görevlere (gizli anahtar) açıktır; ekip panelden RPC ile görür ve doğrular.
-- Çalıştır: node tools/sb.mjs sql supabase/book-catalog.sql

alter table public.submissions drop constraint if exists submissions_route_check;
alter table public.submissions add constraint submissions_route_check check (route is null or route in ('yazim', 'kitap'));

create table if not exists public.book_catalog (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  author text,
  publisher text,
  series text,                               -- dizi adı ve numarası, varsa
  curriculum text not null default 'tr',
  grade int,                                 -- ilk yükleyen çocuğun sınıfı (soruların düzeyi)
  pages_to int,                              -- soruların kapsadığı son sayfa
  complete boolean not null default false,   -- kitabın sonu da işlendi mi
  fingerprint jsonb,                         -- eşleştirme: bölüm başlıkları, ana kişiler (kendi sözümüzle)
  summary text,                              -- hikâyenin özeti, bizim sözlerimizle
  verified boolean not null default false,   -- ekip onayladı
  verified_at timestamptz,
  first_submission_id uuid references public.submissions(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists book_catalog_title_idx on public.book_catalog(curriculum, lower(title));

create table if not exists public.book_catalog_questions (
  id uuid primary key default gen_random_uuid(),
  catalog_id uuid not null references public.book_catalog(id) on delete cascade,
  seq int not null,                          -- hikâye sırası
  page_from int not null,
  page_to int not null,
  kind text,                                 -- olay | neden | karakter | baglanti | kelime | ana_fikir
  stem text not null,
  choices jsonb not null,
  answer text not null,
  hint text,
  solution text,
  active boolean not null default true,      -- hatalı bulunan soru kapatılır
  created_at timestamptz not null default now(),
  unique (catalog_id, seq)
);
alter table public.book_catalog enable row level security;
alter table public.book_catalog_questions enable row level security;
revoke all on public.book_catalog, public.book_catalog_questions from anon, authenticated;
grant all on public.book_catalog, public.book_catalog_questions to service_role;

alter table public.books add column if not exists catalog_id uuid references public.book_catalog(id) on delete set null;
alter table public.questions add column if not exists catalog_q_id uuid references public.book_catalog_questions(id) on delete set null;
create index if not exists questions_catalog_q_idx on public.questions(catalog_q_id) where catalog_q_id is not null;

-- Katalogdaki soruları çocuğun kitabına verir: p_from–p_to sayfa aralığındaki (çocuğun yüklediği kısım), açık ve bu
-- kitaba daha önce verilmemiş sorular, hikâye sırasıyla (created_at birer saniye arayla: uygulama o sırayla sorar).
-- Kitabı kataloğa bağlar. Kaç soru verildiğini döndürür. Yalnızca görevler çağırır.
create or replace function public.book_catalog_apply(book uuid, cat uuid, p_from int, p_to int, sub uuid default null) returns int
language plpgsql security definer set search_path to 'public' as $$
declare n int; g int; kid uuid;
begin
  select b.student_id into kid from books b where b.id = book;
  if kid is null then raise exception 'book_not_found'; end if;
  select p.grade into g from profiles p where p.id = kid;
  update books set catalog_id = cat where id = book and catalog_id is distinct from cat;
  insert into questions (source, book_id, submission_id, subject, topic_id, styles, stem, choices, answer, hint, solution,
                         source_note, target_seconds, verified, catalog_q_id, created_at)
  select 'okuma', book, sub, 'turkce', 'g' || least(greatest(coalesce(g, 3), 1), 4) || '.turkce.kitap-okuma', array['okuma'],
         c.stem, c.choices, c.answer, c.hint, c.solution,
         case when c.page_from = c.page_to then 'Sayfa ' || c.page_from else 'Sayfa ' || c.page_from || '–' || c.page_to end,
         60, true, c.id,
         now() + (row_number() over (order by c.seq)) * interval '1 second'
  from book_catalog_questions c
  where c.catalog_id = cat and c.active and c.page_from >= coalesce(p_from, 0) and c.page_from <= coalesce(p_to, 100000)
    and not exists (select 1 from questions q where q.book_id = book and q.catalog_q_id = c.id);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.book_catalog_apply(uuid, uuid, int, int, uuid) from public, anon, authenticated;
grant execute on function public.book_catalog_apply(uuid, uuid, int, int, uuid) to service_role;

-- Ekip paneli: katalogdaki kitaplar; soru sayısı, kaç çocuğun yüklediği, sorularına gelen bildirim sayısı.
create or replace function public.admin_books() returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select case when not public.is_admin() then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'author', c.author, 'publisher', c.publisher,
        'pages_to', c.pages_to, 'complete', c.complete, 'verified', c.verified, 'created_at', c.created_at,
        'questions', (select count(*) from book_catalog_questions x where x.catalog_id = c.id and x.active),
        'closed', (select count(*) from book_catalog_questions x where x.catalog_id = c.id and not x.active),
        'children', (select count(*) from books b where b.catalog_id = c.id),
        'reports', (select count(*) from question_feedback f join questions q on q.id = f.question_id
                    join book_catalog_questions x on x.id = q.catalog_q_id where x.catalog_id = c.id))
      order by c.verified, c.created_at desc)
    from book_catalog c), '[]'::jsonb) end;
$$;
revoke all on function public.admin_books() from public, anon;
grant execute on function public.admin_books() to authenticated;

-- Ekip bir kitabın sorularını onaylar ya da onayı geri alır. Yönetici değilse false.
create or replace function public.admin_book_verify(cat uuid, ok boolean) returns boolean
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then return false; end if;
  update book_catalog set verified = coalesce(ok, false), verified_at = case when ok then now() else null end where id = cat;
  return found;
end $$;
revoke all on function public.admin_book_verify(uuid, boolean) from public, anon;
grant execute on function public.admin_book_verify(uuid, boolean) to authenticated;

-- Ekip paneli: bir kitabın soruları (onaylamadan önce okumak için). Yönetici değilse boş.
create or replace function public.admin_book_questions(cat uuid) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select case when not public.is_admin() then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('seq', x.seq, 'page_from', x.page_from, 'page_to', x.page_to, 'kind', x.kind,
        'stem', x.stem, 'choices', x.choices, 'answer', x.answer, 'active', x.active) order by x.seq)
    from book_catalog_questions x where x.catalog_id = cat), '[]'::jsonb) end;
$$;
revoke all on function public.admin_book_questions(uuid) from public, anon;
grant execute on function public.admin_book_questions(uuid) to authenticated;

-- Çocuğun "Soruda sorun var" dediği (cevap yanlış, soru hatalı, anlaşılmıyor, konu dışı) soru katalogdan da kapanır:
-- sonraki çocuklara verilmez. Saatlik görev bildirimi inceleyip soruyu doğru bulursa katalogdaki soruyu yeniden açar.
create or replace function public.feedback_close_catalog() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if new.kind in ('cevap_yanlis', 'soru_hatali', 'anlasilmiyor', 'konu_disi') then
    update book_catalog_questions c set active = false
      from questions q where q.id = new.question_id and c.id = q.catalog_q_id;
  end if;
  return new;
end $$;
drop trigger if exists feedback_close_catalog on public.question_feedback;
create trigger feedback_close_catalog after insert on public.question_feedback
  for each row execute function public.feedback_close_catalog();
