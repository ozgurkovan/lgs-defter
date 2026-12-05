-- Konu anlatımı (velinin isteği, 2026-12-05: "bu konuların anlatımı da olsa"; "konu anlatımı yaparken arada sorular
-- sorarak"; "interaktif istiyorum, özellikle küçük çocuklar için"; "çocuğa basit kavramları soralım, bilmiyorsa eğitimi
-- daha başa yönlendirelim"). Her konu için ortak bir anlatım: bir kez yazılır, o konuyu çalışan her çocuk okur
-- (job/KONU-ANLATIMI.md; en güçlü modelle yazılır). Kişiye özel kısa anlatım (topic_status.lesson) ayrıdır ve durur.
--   topic_lessons.pre   : ön bilgi soruları [{ ask, brush, topic_id? }]; bilemezse "brush" (temelin yeniden anlatımı)
--                         gösterilir, topic_id'nin anlatımı varsa önce o önerilir.
--   topic_lessons.cards : kartlar [{ text, fig?, ask?, extra? }]; ask türleri: choice, multi, sort, order, number;
--                         extra: ayrıntı kartı (kısa yolda atlanır).
--   verified            : ikinci bir okumayla denetlendi; çocuklar yalnızca verified ve active olanı görür.
--   lesson_runs         : çocuğun anlatımı açması ve bitirmesi (konu başına bir satır, son durum).
-- Çalıştır: node tools/sb.mjs sql supabase/topic-lessons.sql

create table if not exists public.topic_lessons (
  topic_id text primary key references public.topics(id) on delete cascade,
  summary text not null check (char_length(summary) between 1 and 200),
  pre jsonb not null default '[]'::jsonb check (jsonb_typeof(pre) = 'array'),
  cards jsonb not null check (jsonb_typeof(cards) = 'array' and jsonb_array_length(cards) between 1 and 12),
  model text check (model is null or char_length(model) <= 60),
  written_by text check (written_by is null or written_by in ('routine', 'writer', 'book', 'manual')),
  verified boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.topic_lessons enable row level security;
drop policy if exists lessons_read on public.topic_lessons;
create policy lessons_read on public.topic_lessons for select to authenticated
  using (active and verified and public.is_member());
revoke all on public.topic_lessons from anon, authenticated;
grant select on public.topic_lessons to authenticated;
grant all on public.topic_lessons to service_role;

create table if not exists public.lesson_runs (
  student_id uuid not null references public.profiles(id) on delete cascade,
  topic_id text not null references public.topics(id) on delete cascade,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  pre_missed smallint not null default 0 check (pre_missed between 0 and 10),   -- bilemediği ön bilgi sorusu
  ask_wrong smallint not null default 0 check (ask_wrong between 0 and 200),    -- ara sorulardaki yanlış denemeler
  opens int not null default 1 check (opens >= 1),
  primary key (student_id, topic_id)
);

alter table public.lesson_runs enable row level security;
drop policy if exists lesson_runs_read on public.lesson_runs;
create policy lesson_runs_read on public.lesson_runs for select to authenticated
  using (public.can_see_student(student_id));
drop policy if exists lesson_runs_insert on public.lesson_runs;
create policy lesson_runs_insert on public.lesson_runs for insert to authenticated
  with check (student_id = auth.uid());
drop policy if exists lesson_runs_update on public.lesson_runs;
create policy lesson_runs_update on public.lesson_runs for update to authenticated
  using (student_id = auth.uid()) with check (student_id = auth.uid());
revoke all on public.lesson_runs from anon, authenticated;
grant select, insert, update on public.lesson_runs to authenticated;
grant all on public.lesson_runs to service_role;

-- Hangi yoldan bitirdi (velinin isteği, 2026-12-05: "iyi öğrenciye daha az detaylı anlatım, kötü öğrenciye detaylı
-- anlatım"): 'short' yalnızca ana kartlar, 'full' ayrıntı kartlarıyla (topic_lessons.cards[].extra).
alter table public.lesson_runs add column if not exists path text check (path is null or path in ('short', 'full'));
