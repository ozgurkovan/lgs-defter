-- Pennsylvania konularının ortak kümelere taşınması (supabase/curricula.sql; velinin isteği, 2026-12-05).
-- DİKKAT: Bu dosya, curriculumSet kullanan uygulama sürümü yayına girdikten ve aileler o sürüme geçtikten SONRA
-- çalıştırılır. Eski sürüm konuları yalnızca "curriculum = us-pa" ile okur; önce çalıştırılırsa Pennsylvania
-- öğrencilerinin Konular ve Rapor sayfalarında Matematik, ELA ve Fen konuları görünmez olur (tekrarlar etkilenmez).
-- Ne yapar:
--   1. Pennsylvania'nın Matematik, ELA ve Fen konuları ortak kümelere geçer (kimlikleri "pa." ile kalır; sorular,
--      anlatımlar, takip ve tekrarlar konuya bağlı olduğundan hiçbiri değişmez). Sosyal bilgiler us-pa'da kalır.
--   2. California: 2026-11-26'da Pennsylvania'dan kopyalanan Matematik, ELA ve Fen konuları (221 konu, soruları birebir
--      kopya) 'us-ca-old' altına park edilir; hiçbir şey silinmez, hiçbir öğrenciye gelmez. California'ya özgü 56 Sosyal
--      konusu us-ca'da kalır. us-ca müfredatı ortak kümeleri kullanır.
-- Geri almak: update topics set curriculum = 'us-pa' where curriculum in ('us-math','us-ela','us-sci');
--             update topics set curriculum = 'us-ca' where curriculum = 'us-ca-old';
-- Çalıştır: node tools/sb.mjs sql supabase/us-shared-topics.sql
begin;
insert into public.curricula (id, name, includes, signup) values
  ('us-ca', 'California', '{us-math,us-ela,us-sci}', false),
  ('us-ca-old', 'California: parked copies of the shared topics (2026-11-26)', '{}', false)
on conflict (id) do nothing;
update public.topics set curriculum = case subject when 'matematik' then 'us-math' when 'ela' then 'us-ela' else 'us-sci' end
  where curriculum = 'us-pa' and subject in ('matematik', 'ela', 'fen');
update public.topics set curriculum = 'us-ca-old'
  where curriculum = 'us-ca' and subject in ('matematik', 'ela', 'fen');
commit;
select curriculum, subject, count(*) from public.topics where curriculum like 'us%' group by 1, 2 order by 1, 2;
