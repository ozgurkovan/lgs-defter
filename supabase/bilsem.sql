-- BİLSEM alıştırma bölümü (velinin isteği, 2026-12-07: "Bilsem alıştırma bölümü hazırlayacağız, LGS tarzı olacak…
-- veli portalından açılıp kapatılabilecek"; "benzerlerini yapalım yine, diğer çocuklar da kullanabilsin").
-- BİLSEM ayrı bir derstir ('bilsem'): konuları 'tr-bilsem' müfredatında durur, hiçbir çocuğa kendiliğinden açılmaz.
-- Veli Günlük plan'dan açınca uygulama çocuğun sınıfındaki BİLSEM konularını takibe alır ve günlük soru sayısını
-- daily_by_subject.bilsem'e yazar (0 = kapalı; bu alanı öğrenci değiştiremez, guard_profile_update). Kapatınca konular
-- ve geçmiş silinmez, yalnızca soru gelmez. Sorular bizim yazdığımız özgün sorulardır (tools/bilsem-gen.mjs); gerçek
-- sınav sorusu yoktur.
-- Çalıştır: node tools/sb.mjs sql supabase/bilsem.sql   (yeniden çalıştırılabilir)

alter table public.topics drop constraint if exists topics_subject_check;
alter table public.topics add constraint topics_subject_check
  check (subject = any (array['turkce', 'matematik', 'fen', 'inkilap', 'din', 'ingilizce', 'hayat', 'sosyal', 'ela', 'bilsem']));

-- Ortak küme gibi: kayıt olunamaz, yalnızca konu taşır. Hiçbir müfredatın includes listesinde değildir.
insert into public.curricula (id, name, includes, signup) values ('tr-bilsem', 'BİLSEM hazırlık', '{}', false)
on conflict (id) do nothing;

-- Konular: 1, 2 ve 3. sınıf için aynı 16 başlık (BİLSEM'e bu sınıflar girer). planned_start boş: yıllık plana bağlı değil.
insert into public.topics (id, subject, unit, name, kazanim, grade, curriculum, sort)
select 'bilsem.g' || g || '.' || t.slug, 'bilsem', t.unit, t.name, t.kazanim, g, 'tr-bilsem', t.sort
from generate_series(1, 3) g,
(values
  ('sekil-oruntusu',  'Görsel',  'Şekil örüntüleri',          'Bir şekil dizisindeki kuralı bulur, sıradaki şekli seçer.', 1),
  ('matris',          'Görsel',  'Şekil matrisleri',          'Satır ve sütunlardaki kuralı bulur, tablodaki eksik şekli seçer.', 2),
  ('dondurme',        'Görsel',  'Döndürme',                  'Bir şeklin çeyrek ya da yarım tur döndürülmüş hâlini bulur.', 3),
  ('ayna',            'Görsel',  'Ayna görüntüsü',            'Bir şeklin aynadaki görüntüsünü bulur.', 4),
  ('ust-uste',        'Görsel',  'Üst üste gelen şekiller',   'İki saydam kart üst üste konunca oluşan görüntüyü bulur.', 5),
  ('kup-sayma',       'Görsel',  'Küp sayma',                 'Üst üste dizilmiş küplerden oluşan yapıda kaç küp olduğunu bulur.', 6),
  ('farkli-sekil',    'Görsel',  'Farklı olanı bulma',        'Bir grup şekil içinde kurala uymayanı bulur.', 7),
  ('gorsel-dikkat',   'Görsel',  'Görsel dikkat',             'Karışık şekiller arasında isteneni sayar, aynısını bulur.', 8),
  ('sayi-oruntusu',   'Sayısal', 'Sayı örüntüleri',           'Bir sayı dizisindeki kuralı bulur, eksik sayıyı tamamlar.', 9),
  ('sekil-sayi',      'Sayısal', 'Şekil ve sayı bilmeceleri', 'Şekillerin yerine geçen sayıları verilen eşitliklerden bulur.', 10),
  ('islem-makinesi',  'Sayısal', 'Kural makinesi',            'Giren ve çıkan sayılardan kuralı bulur, yeni sayıya uygular.', 11),
  ('terazi',          'Sayısal', 'Terazi ve denge',           'Dengedeki terazilerden nesnelerin ağırlık ilişkisini bulur.', 12),
  ('sifreleme',       'Mantık',  'Şifreleme',                 'Verilen şifre anahtarıyla kelime ya da sayı şifreler, şifre çözer.', 13),
  ('siralama',        'Mantık',  'Sıralama ve akıl yürütme',  'Verilen ipuçlarından sırayı ve doğru sonucu çıkarır.', 14),
  ('sozel-benzetme',  'Sözel',   'Sözel benzetme',            'İki kelime arasındaki ilişkiyi bulur, aynı ilişkiyi başka bir çifte uygular.', 15),
  ('farkli-kelime',   'Sözel',   'Farklı olan kelime',        'Bir grup kelime içinde ötekilerle aynı gruba girmeyeni bulur.', 16)
) as t(slug, unit, name, kazanim, sort)
on conflict (id) do nothing;

-- 2026-12-08 (velinin sorusu: "başka bulamadığın tarz var mı acaba?"): kaynak listeleriyle karşılaştırınca eksik kalan dokuz
-- başlık. Görsel hafıza sorularında şekiller 10 saniye gösterilir, sonra kaybolur (app.js, bilsemIsMemory).
insert into public.topics (id, subject, unit, name, kazanim, grade, curriculum, sort)
select 'bilsem.g' || g || '.' || t.slug, 'bilsem', t.unit, t.name, t.kazanim, g, 'tr-bilsem', t.sort
from generate_series(1, 3) g,
(values
  ('eksik-parca',  'Görsel', 'Eksik parça',     'Bir desenin eksik kalan parçasını seçenekler arasından bulur.', 17),
  ('golge',        'Görsel', 'Gölge',           'Bir şeklin gölgesini (siyah görüntüsünü) bulur.', 18),
  ('cark',         'Görsel', 'Çark döndürme',   'Dönen bir çarkta şekillerin yeni yerini bulur.', 19),
  ('ustten',       'Görsel', 'Üstten görünüm',  'Küplerden yapılmış bir yapının üstten görünümünü bulur.', 20),
  ('kup-acinimi',  'Görsel', 'Küp açınımı',     'Açık hâli verilen küpte karşılıklı yüzleri bulur.', 21),
  ('katlama',      'Görsel', 'Kâğıt katlama',   'Katlanıp delinen kâğıdın açılmış hâlini bulur.', 22),
  ('sekil-sayma',  'Görsel', 'Şekil sayma',     'İç içe çizilmiş bir şekilde kaç üçgen, kare ya da dikdörtgen olduğunu bulur.', 23),
  ('aynisi',       'Görsel', 'Aynısını bulma',  'Birbirine çok benzeyen şekiller arasında örnekle aynı olanı bulur.', 24),
  ('hafiza',       'Hafıza', 'Görsel hafıza',   'Kısa süre gösterilen şekilleri aklında tutar, kaybolduktan sonra sorulanı hatırlar.', 25)
) as t(slug, unit, name, kazanim, sort)
on conflict (id) do nothing;
-- 2026-12-09 (velinin isteği: "yayınlanma yılı bu yıl ise aradığımız sorular bunlar, benzerlerini yapalım"): bu yılın tablet
-- sınavı hazırlık videolarında geçen, bizde olmayan iki tür. Sorular alınmaz; yalnızca tür örnek alınır.
insert into public.topics (id, subject, unit, name, kazanim, grade, curriculum, sort)
select 'bilsem.g' || g || '.' || t.slug, 'bilsem', t.unit, t.name, t.kazanim, g, 'tr-bilsem', t.sort
from generate_series(1, 3) g,
(values
  ('sekil-benzetme', 'Görsel', 'Şekil benzetme',           'İki şekil arasındaki değişimi bulur, aynı değişimi başka bir şekle uygular.', 26),
  ('yandan',         'Görsel', 'Önden ve yandan görünüm',  'Küplerden yapılmış bir yapının önden ya da yandan görünümünü bulur.', 27)
) as t(slug, unit, name, kazanim, sort)
on conflict (id) do nothing;
-- 2026-12-09 (velinin onayı: "Evet, yaz"): bu yılın videolarında görülen üç tür daha.
insert into public.topics (id, subject, unit, name, kazanim, grade, curriculum, sort)
select 'bilsem.g' || g || '.' || t.slug, 'bilsem', t.unit, t.name, t.kazanim, g, 'tr-bilsem', t.sort
from generate_series(1, 3) g,
(values
  ('acinim-kup',    'Görsel', 'Açınımdan küp',  'Açık hâli verilen küpün katlanınca nasıl görüneceğini bulur.', 28),
  ('kup-dondurme',  'Görsel', 'Küp döndürme',   'Çevrilen bir küpte yüzlerin yeni yerini bulur.', 29),
  ('islem-matrisi', 'Görsel', 'Kural tablosu',  'İki kartın üçüncü kartı hangi kurala göre oluşturduğunu bulur, yeni satıra uygular.', 30)
) as t(slug, unit, name, kazanim, sort)
on conflict (id) do nothing;