-- Velinin kendi hesabını açması (velinin isteği, 2026-11-30: "kendileri login oluşturabilsinler… biraz kısıtlasak baştan,
-- feedback için"). Kayıt davet koduyla olur: kod bir gruba verilir, sınırlı sayıda aile kullanır, ülkesi (müfredatı) vardır.
-- Hesabı sunucu işlevi açar (supabase/functions/family, action 'signup'); Supabase'in açık kaydı kapalı kalır.
--   invite_codes : kodlar. max_uses dolunca ya da active = false olunca kod kapanır.
--   signups      : kim, hangi kodla, hangi onay metnini kabul ederek kayıt oldu.
-- Tablolar yalnızca sunucuya (gizli anahtar) açıktır; ekip kodları panelden RPC ile görür ve açar.
-- Çalıştır: node tools/sb.mjs sql supabase/signup.sql

create table if not exists public.invite_codes (
  code text primary key check (code = upper(code) and code ~ '^[A-Z0-9]{4,20}$'),
  curriculum text not null default 'tr', -- kayıt olunabilen bir müfredat (supabase/curricula.sql)
  max_uses int not null check (max_uses between 1 and 10000),
  used int not null default 0,
  active boolean not null default true,
  note text check (note is null or char_length(note) <= 200),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.signups (
  parent_id uuid primary key references public.profiles(id) on delete cascade,
  code text references public.invite_codes(code) on delete set null,
  consent_version text not null,
  created_at timestamptz not null default now()
);
alter table public.invite_codes enable row level security;
alter table public.signups enable row level security;
revoke all on public.invite_codes, public.signups from anon, authenticated;
grant all on public.invite_codes, public.signups to service_role;

-- Kodu kullanır: yer varsa sayacı bir artırır ve kodun müfredatını döndürür; kod yoksa, kapalıysa ya da dolduysa null.
-- Tek cümlede yapılır: aynı anda gelen iki kayıt son yeri birlikte alamaz.
create or replace function public.invite_use(c text) returns text
language sql security definer set search_path to 'public' as $$
  update invite_codes set used = used + 1
    where code = upper(btrim(coalesce(c, ''))) and active and used < max_uses
    returning curriculum;
$$;
-- Hesap açılamadıysa kullanılan yer geri verilir.
create or replace function public.invite_release(c text) returns void
language sql security definer set search_path to 'public' as $$
  update invite_codes set used = greatest(0, used - 1) where code = upper(btrim(coalesce(c, '')));
$$;
revoke all on function public.invite_use(text) from public, anon, authenticated;
revoke all on function public.invite_release(text) from public, anon, authenticated;
grant execute on function public.invite_use(text) to service_role;
grant execute on function public.invite_release(text) to service_role;

-- Ekip paneli: kodlar ve kullanımları. Yönetici değilse boş.
create or replace function public.admin_invites() returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select case when not public.is_admin() then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('code', i.code, 'curriculum', i.curriculum, 'max_uses', i.max_uses, 'used', i.used,
             'active', i.active, 'note', i.note, 'created_at', i.created_at) order by i.created_at desc)
    from invite_codes i), '[]'::jsonb) end;
$$;
revoke all on function public.admin_invites() from public, anon;
grant execute on function public.admin_invites() to authenticated;

-- Ekip paneli: yeni kod açar ya da var olan kodun sayısını, notunu ve açık/kapalı durumunu değiştirir.
-- Kullanılmış yer sayısının altına inilemez. Yönetici değilse false.
create or replace function public.admin_invite_save(c text, cur text, uses int, memo text, is_active boolean) returns boolean
language plpgsql security definer set search_path to 'public' as $$
declare k text := upper(btrim(coalesce(c, '')));
begin
  if not public.is_admin() then return false; end if;
  if k !~ '^[A-Z0-9]{4,20}$' then raise exception 'invite_code_format' using hint = 'Kod 4-20 harf ya da rakam olmalı.'; end if;
  insert into invite_codes (code, curriculum, max_uses, note, active, created_by)
    values (k, coalesce(nullif(cur, ''), 'tr'), uses, nullif(btrim(coalesce(memo, '')), ''), coalesce(is_active, true), auth.uid())
  on conflict (code) do update set
    max_uses = greatest(excluded.max_uses, invite_codes.used),
    note = excluded.note,
    active = excluded.active;
  return true;
end $$;
revoke all on function public.admin_invite_save(text, text, int, text, boolean) from public, anon;
grant execute on function public.admin_invite_save(text, text, int, text, boolean) to authenticated;
