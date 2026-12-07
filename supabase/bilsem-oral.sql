-- BİLSEM sözlü çalışma (velinin isteği, 2026-12-07: "Veli kısmına sözel kısmı eklersen, ve bunu veli açabilsin";
-- "aynı şekilde sözlü kısmı da veli tarafından açılıp kapatılabilsin"; "BİLSEM'i açtığında bu bölümler görünsün").
-- Veli soruyu sesli okur, çocuk sesli cevaplar; veli cevabın nasıl olduğunu işaretler. Çocuğun ekranında bir şey yok.
--   profiles.bilsem_oral : true = sözlü çalışma açık (yalnızca BİLSEM açıkken görünür); boş ya da false = kapalı.
--                          Veli değiştirir, öğrenci değiştiremez.
--   bilsem_oral_answers  : her sözlü soru için bir satır. rating: 2 = tam cümleyle anlattı (dizilerde: doğru tekrar etti),
--                          1 = kısa cevap, 0 = bugün olmadı. level: dizi sorularında uzunluk. stranger: çalışmayı
--                          aileden olmayan bir yetişkin yaptırdı (sınav yabancı biriyle yapılır).
-- Bedava planda BİLSEM günde 10 soru (velinin isteği, 2026-12-07: "bedava ise günlük 10 soru ile limitli olsun"):
-- sayı plan-limits.sql'deki plan_caps'te (bilsem_day); sözlü çalışma da aynı sayıyla sınırlı.
-- Çalıştır: node tools/sb.mjs sql supabase/bilsem-oral.sql   (ardından: node tools/sb.mjs sql supabase/plan-limits.sql)

alter table public.profiles add column if not exists bilsem_oral boolean;

-- Koruma: ayrı tetikleyici (guard_profile_update'in sonraki tanımları bu korumayı silmesin).
create or replace function public.guard_bilsem_oral() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if new.id = auth.uid() and old.role <> 'parent' and new.bilsem_oral is distinct from old.bilsem_oral then
    raise exception 'Bu ayarı veli değiştirir' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists guard_bilsem_oral on public.profiles;
create trigger guard_bilsem_oral before update on public.profiles
  for each row execute function public.guard_bilsem_oral();

create table if not exists public.bilsem_oral_answers (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  asked_by uuid default auth.uid() references public.profiles(id) on delete set null,
  kind text not null check (char_length(kind) between 1 and 20),
  item_key text not null check (char_length(item_key) between 1 and 60),
  rating smallint not null check (rating between 0 and 2),
  level smallint check (level is null or level between 1 and 12),
  stranger boolean not null default false,
  answered_at timestamptz not null default now()
);
create index if not exists bilsem_oral_answers_student_idx on public.bilsem_oral_answers(student_id, answered_at desc);
alter table public.bilsem_oral_answers enable row level security;

-- Okuyan ve yazan: çocuğun velisi (çocuğun kendisi ve öğretmen değil). Satır değiştirilmez; veli kendi yazdığını silebilir.
drop policy if exists oral_read on public.bilsem_oral_answers;
create policy oral_read on public.bilsem_oral_answers for select to authenticated
  using (student_id <> auth.uid() and public.is_parent() and public.can_edit_student(student_id));
drop policy if exists oral_insert on public.bilsem_oral_answers;
create policy oral_insert on public.bilsem_oral_answers for insert to authenticated
  with check (asked_by = auth.uid() and student_id <> auth.uid() and public.is_parent() and public.can_edit_student(student_id));
drop policy if exists oral_delete on public.bilsem_oral_answers;
create policy oral_delete on public.bilsem_oral_answers for delete to authenticated using (asked_by = auth.uid());

revoke all on public.bilsem_oral_answers from anon;
revoke all on public.bilsem_oral_answers from authenticated;
grant select, insert, delete on public.bilsem_oral_answers to authenticated;
grant all on public.bilsem_oral_answers to service_role;
