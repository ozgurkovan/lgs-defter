-- Müfredat aileleri (velinin isteği, 2026-12-05: "diğer state'ler için de planlayalım"). Bir eyaletin konularının çoğu
-- öbür eyaletlerle ortaktır (Common Core matematik ve ELA, NGSS'e dayalı fen). Sosyal bilgiler paylaşılmaz: eyaletlerin
-- standartları ayrıdır ve Pennsylvania bilgisi o dersin konularına dağılmıştır; her eyaletin kendi konuları olur. Soruları eyalet
-- başına yeniden yazmamak için konular paylaşılır: bir müfredat, kendi konularına ek olarak "includes" içindeki ortak
-- kümelerin konularını da kullanır. Sorular, anlatımlar, takip ve tekrarlar konuya bağlı olduğundan hiçbiri değişmez.
--   curricula.id       : profiles.curriculum / topics.curriculum değeri ('tr', 'us-pa', ortak kümeler: 'us-math' ...)
--   curricula.includes : bu müfredatın ayrıca kullandığı ortak kümeler
--   curricula.signup   : aileler bu müfredatla kayıt olabilir mi (ortak kümelerde false: onlar yalnızca konu taşır)
-- curriculum_set(cur) : öğrencinin konularının gelebileceği müfredatların listesi (kendisi + ortak kümeler).
-- Çalıştır: node tools/sb.mjs sql supabase/curricula.sql   (sonra activate-topics-first-day.sql, set-student-grade.sql)
create table if not exists public.curricula (
  id text primary key check (id ~ '^[a-z]{2}(-[a-z0-9]{1,12}){0,2}$'),
  name text not null check (char_length(name) between 1 and 80),
  includes text[] not null default '{}',
  signup boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.curricula enable row level security;
drop policy if exists curricula_read on public.curricula;
create policy curricula_read on public.curricula for select to authenticated using (true);
revoke all on public.curricula from anon, authenticated;
grant select on public.curricula to authenticated;
grant all on public.curricula to service_role;

insert into public.curricula (id, name, includes, signup) values
  ('tr', 'Türkiye', '{}', true),
  ('us-math', 'US shared: Math (Common Core)', '{}', false),
  ('us-ela', 'US shared: English Language Arts (Common Core)', '{}', false),
  ('us-sci', 'US shared: Science (NGSS-based)', '{}', false),
  ('us-pa', 'Pennsylvania', '{us-math,us-ela,us-sci}', true)
on conflict (id) do nothing;

create or replace function public.curriculum_set(cur text) returns text[]
language sql stable security definer set search_path = public as $$
  select array[coalesce(cur, 'tr')] || coalesce((select includes from curricula where id = coalesce(cur, 'tr')), '{}');
$$;
revoke all on function public.curriculum_set(text) from public, anon;
grant execute on function public.curriculum_set(text) to authenticated, service_role;

-- Davet kodunun müfredatı: sabit liste yerine kayıt olunabilen bir müfredat olmalı.
alter table public.invite_codes drop constraint if exists invite_codes_curriculum_check;
alter table public.invite_codes drop constraint if exists invite_codes_curriculum_fkey;
alter table public.invite_codes add constraint invite_codes_curriculum_fkey
  foreign key (curriculum) references public.curricula(id);
create or replace function public.guard_invite_curriculum() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from curricula c where c.id = new.curriculum and c.signup) then
    raise exception 'invite_curriculum' using hint = 'Bu müfredatla kayıt açılamaz.';
  end if;
  return new;
end $$;
drop trigger if exists guard_invite_curriculum on public.invite_codes;
create trigger guard_invite_curriculum before insert or update of curriculum on public.invite_codes
  for each row execute function public.guard_invite_curriculum();
