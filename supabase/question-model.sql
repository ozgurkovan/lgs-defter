-- Soruyu hangi modelin yazdığı (velinin isteği, 2026-12-05: "soruları hangi modelin ürettiğini de db'de tutabilir miyiz?
-- ona göre sorgulayabiliriz"). Görev yazdığı her soruya kendi model kimliğini ve rolünü koyar; kalite, beğeni ve hata
-- bildirimi modele göre karşılaştırılır.
--   questions.model      : yazan modelin kimliği (örn. 'claude-opus-5-5'); boş = bilinmiyor (bu sütundan önce yazılanlar)
--   questions.written_by : hangi görev yazdı: 'routine' (saatlik), 'writer' (yazım), 'book' (kitap), 'manual' (elle, oturumda)
--   book_catalog_questions.model : katalogdaki kitap sorusunu yazan model; çocuğa verilirken questions.model'e kopyalanır.
-- Çalıştır: node tools/sb.mjs sql supabase/question-model.sql

alter table public.questions add column if not exists model text check (model is null or char_length(model) <= 60);
alter table public.questions add column if not exists written_by text
  check (written_by is null or written_by in ('routine', 'writer', 'book', 'manual'));
alter table public.book_catalog_questions add column if not exists model text check (model is null or char_length(model) <= 60);
create index if not exists questions_model_idx on public.questions(model) where model is not null;

-- Katalogdan çocuğa verilen soru, katalogdaki sorunun modelini taşır.
create or replace function public.book_catalog_apply(book uuid, cat uuid, p_from int, p_to int, sub uuid default null) returns int
language plpgsql security definer set search_path to 'public' as $$
declare n int; g int; kid uuid;
begin
  select b.student_id into kid from books b where b.id = book;
  if kid is null then raise exception 'book_not_found'; end if;
  select p.grade into g from profiles p where p.id = kid;
  update books set catalog_id = cat where id = book and catalog_id is distinct from cat;
  insert into questions (source, book_id, submission_id, subject, topic_id, styles, stem, choices, answer, hint, solution,
                         source_note, target_seconds, verified, catalog_q_id, model, written_by, created_at)
  select 'okuma', book, sub, 'turkce', 'g' || least(greatest(coalesce(g, 3), 1), 4) || '.turkce.kitap-okuma', array['okuma'],
         c.stem, c.choices, c.answer, c.hint, c.solution,
         case when c.page_from = c.page_to then 'Sayfa ' || c.page_from else 'Sayfa ' || c.page_from || '–' || c.page_to end,
         60, true, c.id, c.model, 'book',
         now() + (row_number() over (order by c.seq)) * interval '1 second'
  from book_catalog_questions c
  where c.catalog_id = cat and c.active and c.page_from >= coalesce(p_from, 0) and c.page_from <= coalesce(p_to, 100000)
    and not exists (select 1 from questions q where q.book_id = book and q.catalog_q_id = c.id);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.book_catalog_apply(uuid, uuid, int, int, uuid) from public, anon, authenticated;
grant execute on function public.book_catalog_apply(uuid, uuid, int, int, uuid) to service_role;

-- Modele ve role göre özet (yalnızca yönetim ve görevler): kaç soru, kaçı kapatıldı, beğeni, yıldız, hata bildirimi.
create or replace view public.question_model_stats as
  with q as (select id, coalesce(model, 'bilinmiyor') as model, coalesce(written_by, 'bilinmiyor') as written_by, source, active
             from public.questions),
  v as (select question_id, count(*) filter (where vote = 1) as up, count(*) filter (where vote = -1) as down,
               sum(stars) as star_sum, count(stars) as star_n
        from public.question_votes group by question_id),
  f as (select question_id, count(*) filter (where verdict = 'soru_hatali') as wrong
        from public.question_feedback group by question_id)
  select q.model, q.written_by, q.source,
         count(*) as questions,
         count(*) filter (where not q.active) as closed,
         coalesce(sum(v.up), 0) as up,
         coalesce(sum(v.down), 0) as down,
         round(sum(v.star_sum)::numeric / nullif(sum(v.star_n), 0), 2) as avg_stars,
         coalesce(sum(f.wrong), 0) as proven_wrong
  from q left join v on v.question_id = q.id left join f on f.question_id = q.id
  group by q.model, q.written_by, q.source;
revoke all on public.question_model_stats from anon, authenticated;
grant select on public.question_model_stats to service_role;
