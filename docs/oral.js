/* BİLSEM sözlü çalışma (velinin isteği, 2026-12-07: "yazılıyı geçmişti ama sözlüyü bir türlü geçemiyor"; "Veli kısmına sözel
   kısmı eklersen, ve bunu veli açabilsin"; "BİLSEM'i açtığında bu bölümler görünsün"; "aynı şekilde sözlü kısmı da veli
   tarafından açılıp kapatılabilsin").
   Velinin ve (2026-12-11'den beri) öğretmenin ekranında: yetişkin soruyu sesli okur, çocuk ekrana bakmadan sesli cevaplar, veli cevabın nasıl olduğunu
   işaretler (2 = tam cümleyle anlattı / doğru tekrar etti, 1 = kısa cevap, 0 = bugün olmadı). Amaç doğru cevap değil,
   düşündüğünü sesli ve tam cümleyle anlatma alışkanlığı. Sorular bize aittir: gerçek zekâ testi maddesi yoktur ve
   konulmaz (o testler gizlidir; bilinen maddeleri buraya yazmak hem yanlış hem çocuğun aleyhine olur).
   Açık olması için: BİLSEM açık (Türkiye, 1-3. sınıf) ve profiles.bilsem_oral = true (oralOn, app.js). Bedava planda günde
   bilsem_day (10) soru (plan.js). Cevaplar bilsem_oral_answers tablosunda; çocuk okuyamaz (supabase/bilsem-oral.sql).
   Öğretmen (velinin isteği, 2026-12-11: "öğretmeninden rica etsek de mülakat yapsa? orada heyecanlanır, aynı sınavda olduğu
   gibi"; "sonuçları öğretmen görsün, veliye isterse söyler"): veli sözlü çalışmayı açtıysa çocuğun öğretmeni de kendi
   ekranından yaptırır. Öğretmenin sonuçlarını yalnızca o öğretmen görür, velininkileri öğretmen görmez
   (supabase/bilsem-oral-teacher.sql).
   Prova (velinin sözü, 2026-12-18: "Bilsem sözlü sınavı hiç de böyle değildi diyor İrfan, biraz araştırır mısın nasıl
   sorular soruyorlar mülakatlarda?"; ardından "Evet, yeniden kur"): MEB'e göre ikinci aşama mülakat değildir; Rehberlik
   Araştırma Merkezi'nde eğitimli bir uygulayıcı çocuğa bire bir standart bir ölçek uygular (2024-2025'te Türk Ulusal Zekâ
   Ölçeği, bilgisayar destekli). İçerik yayımlanmaz; görev türleri hazırlık kaynaklarının ve çocukların anlattıklarından
   derlendi: şifre (süreli), tanıma, resim sıralama, rakam dizisi (düz, ters), renk-kelime, labirent, genel bilgi, sözel
   benzetme, karışık kelimelerden cümle. Provada çocuk ekranın başına geçer, yetişkin uygulayıcı gibi yanında durur: yönergeyi
   söyler, yardım etmez, doğru yanlış demez. Ekran görevlerinin puanını uygulama yazar (2 = bizim koyduğumuz hedefe ulaştı,
   1 = yaklaştı, 0 = bugün olmadı; hedef sınavın ölçüsü değildir). Yalnızca görev TÜRÜ alınır: şekiller, diziler ve
   labirentler her seferinde yeniden üretilir, sorular bize aittir. Eski açık uçlu sorular "Konuşma çalışması" olarak durur.
   Değişen prova (velinin sözü, 2026-12-26: "sözlü sınav için başka soru tipi yok mu bilsem için hep aynı şeyler geliyor soru
   olarak"; "yok mu youtube'da falan?"): prova her gün aynı on görevi aynı sırayla getiriyordu. Bu yıl (2026) yayımlanan
   mülakat hazırlık videolarında geçen görev TÜRLERİ eklendi (yalnızca tür; sorular bize ait ya da üretilir): eş ve zıt
   anlam, karışık hecelerden kelime (sözlü); konum hafızası, görsel sayı hafızası, ayna görüntüsü, görsel ilişki, sayı dizisi
   (ekran). Dinleme, farklı olanı bulma, kelime tekrarı ve deyim de provaya girer. Prova artık iki havuzdan (11 sözlü, 10
   ekran) beşer görev seçer; en uzun süredir yapılmayan tür öne alınır (oralProva), böylece art arda iki prova aynı olmaz. */

/* Sözlü çalışma: saf kısım */
const ORAL_KINDS = {
  sayi: { name: 'Sayı tekrarı', span: true, start: [3, 4, 4], max: 8 },
  benzerlik: { name: 'Benzerlik' },
  kelime: { name: 'Kelime açıklama' },
  neden: { name: 'Neden soruları' },
  ters: { name: 'Tersten sayı', span: true, start: [2, 3, 3], max: 6 },
  fark: { name: 'Farklı olan ve nedeni' },
  benzetme: { name: 'Sözel benzetme' },
  anlat: { name: 'Anlatma' },
  dizi: { name: 'Kelime tekrarı', span: true, start: [3, 3, 4], max: 6 },
  // 2026-12-08 (velinin sorusu: "başka bulamadığın tarz var mı"): mülakat anlatımlarında geçen üç tür daha.
  dinle: { name: 'Dinleme' },
  sirala: { name: 'Olay sıralama' },
  deyim: { name: 'Deyim ve duygu' },
  // 2026-12-18 (prova): yetişkinin okuduğu iki tür (right: tek doğru cevabı olan soru, iki düğme) ve çocuğun ekranda yaptığı
  // beş görev (screen). secs: süre; base: sınıfa göre bizim hedefimiz (doğru sayısı); size: şifredeki şekil sayısı;
  // adapt: uzunluğu son denemeye göre değişir (dizi soruları gibi).
  bilgi: { name: 'Genel bilgi', right: 'Doğru söyledi' },
  cumle: { name: 'Karışık kelimelerden cümle', right: 'Anlamlı cümle kurdu' },
  sifre: { name: 'Şifre', screen: true, secs: 60, base: [10, 14, 18], size: [4, 5, 6] },
  tani: { name: 'Tanıma', screen: true, adapt: true, start: [3, 4, 4], max: 8 },
  resim: { name: 'Resim sıralama', screen: true },
  renk: { name: 'Renk-kelime', screen: true, secs: 45, base: [8, 11, 14] },
  labirent: { name: 'Labirent', screen: true, adapt: true, start: [5, 6, 7], min: 4, max: 10, secs: 120, fast: 60 },
  // 2026-12-26 ("hep aynı şeyler geliyor"; "yok mu youtube'da falan?"): bu yılın mülakat hazırlık videolarındaki türler.
  // İki sözlü tür ve beş ekran görevi. Şıklı süreli görevlerde (ayna, ilgi, oruntu) base yine bizim hedefimizdir.
  zit: { name: 'Eş ve zıt anlam', right: 'Doğru söyledi' },
  hece: { name: 'Karışık hecelerden kelime', right: 'Kelimeyi buldu' },
  konum: { name: 'Konum hafızası', screen: true, adapt: true, start: [3, 4, 4], max: 8 },
  sayigor: { name: 'Görsel sayı hafızası', screen: true, adapt: true, start: [3, 4, 4], max: 8 },
  ayna: { name: 'Ayna görüntüsü', screen: true, secs: 60, base: [4, 5, 6], grid: [3, 3, 4] },
  ilgi: { name: 'Görsel ilişki', screen: true, secs: 45, base: [6, 8, 10] },
  oruntu: { name: 'Sayı dizisi', screen: true, secs: 90, base: [3, 4, 5] },
};
// Bir çalışmadaki sıra: kolay bir tekrar sorusuyla başlar (ilk başarı), sözlü türler dönüşümlü gelir. On iki türün her biri
// bir kez. Bedava planda 10 soru geldiği için baştaki sayı tekrarından sonrası her çalışma gününde bir kaydırılır
// (oralBuild): hiçbir tür hep dışarıda kalmaz.
const ORAL_ORDER = ['sayi', 'benzerlik', 'dinle', 'neden', 'ters', 'fark', 'sirala', 'anlat', 'dizi', 'deyim', 'benzetme', 'kelime'];
const ORAL_SESSION = 12;
// Prova: sözlü görevle ekran görevi dönüşümlü; on görev (bedava planın günlük sınırı da 10).
// 2026-12-26: sabit on görev yerine iki havuz; her provada her havuzdan beşer tür seçilir (oralProva).
const ORAL_PROVA_TALK = ['sayi', 'benzetme', 'ters', 'bilgi', 'cumle', 'zit', 'hece', 'dinle', 'fark', 'dizi', 'deyim'];
const ORAL_PROVA_SCREEN = ['sifre', 'tani', 'resim', 'renk', 'labirent', 'konum', 'sayigor', 'ayna', 'ilgi', 'oruntu'];
const ORAL_PROVA_N = 10;
const ORAL_RATING = { 2: 'Tam cümleyle anlattı', 1: 'Kısa cevap verdi', 0: 'Bugün olmadı' };
const ORAL_SCREEN_RATING = { 2: 'Hedefe ulaştı', 1: 'Yaklaştı', 0: 'Bugün olmadı' };
// Ekran görevlerinin şekilleri ve renkleri (tanıma: 6 şekil × 6 renk = 36 ayrı şekil; şifre: tek renk).
const ORAL_SHAPES = ['daire', 'kare', 'ucgen', 'yildiz', 'arti', 'baklava'];
const ORAL_COLORS = { kirmizi: '#e5484d', mavi: '#3b82f6', yesil: '#2e9e5b', sari: '#eab308', mor: '#8e4ec6', turuncu: '#f08c2e' };
// Renk-kelime görevinin dört rengi: [yazı, mürekkep]. Sarı beyaz zeminde okunmadığı için yok.
const ORAL_INKS = [['KIRMIZI', '#e5484d'], ['MAVİ', '#3b82f6'], ['YEŞİL', '#2e9e5b'], ['TURUNCU', '#f08c2e']];
// Ekran görevinde çocuğa sesli söylenecek yönerge.
const ORAL_SAY = {
  sifre: 'Yukarıda her şeklin bir sayısı var. Aşağıda büyük bir şekil çıkacak; sen onun sayısına dokunacaksın. Süre bitene kadar hızlı ama dikkatli devam et.',
  tani: 'Şimdi birkaç şekil göreceksin. İyi bak, çünkü sonra kaybolacaklar. Ardından gelen şekillerin içinden az önce gördüklerine dokunacaksın.',
  resim: 'Bu dört kart bir olayı anlatıyor ama sırası karışık. En önce olana, sonra olana, en son olana diye sırayla dokun.',
  renk: 'Ekranda renk adları yazacak. Yazının ne dediğine değil, hangi renkle yazıldığına bak ve o renkteki yuvarlağa dokun. Hızlı ama dikkatli ol.',
  labirent: 'Yeşil noktadan yıldıza giden yolu bul. Parmağını yeşil noktaya koy ve duvarlardan geçmeden yıldıza kadar sürükle.',
  konum: 'Şimdi karelerin bazılarında yıldız göreceksin. Yerlerine iyi bak, çünkü sonra kaybolacaklar. Ardından yıldızların durduğu karelere dokunacaksın.',
  sayigor: 'Ekranda kısa bir süre bir sayı görünecek, sonra kaybolacak. Aklında tut; kaybolunca aynı sayıyı rakamlara dokunarak yaz.',
  ayna: 'Solda bir şekil var; ortadaki çizgi bir ayna. Şeklin aynadaki görüntüsü hangisiyse ona dokun. Süre bitene kadar hızlı ama dikkatli devam et.',
  ilgi: 'Üstte bir resim, altta dört resim çıkacak. Alttakilerden üstteki resimle en çok ilgisi olana dokun. Hızlı ama dikkatli ol.',
  oruntu: 'Sayılar bir kurala göre dizilmiş. Soru işaretinin yerine hangi sayı gelmeli? Kuralı bul ve doğru sayıya dokun. Sorular gittikçe zorlaşır; acele etme.',
};
const ORAL_COLOR = { 2: 'var(--green)', 1: 'var(--amber)', 0: 'var(--muted, #999)' };

// Türün veliye ipucu: çocuğa cevabı söylemeden nasıl destek olunur.
const ORAL_TIP = {
  benzerlik: 'Tek kelimeyle doğru söylediyse ("taşıt") bir kez "Biraz daha anlatır mısın?" deyin. Farkını söylerse "Peki benzer yanları ne?" diye sorun.',
  kelime: 'Örnek vermesi yetmez; "… bir …dır, şuna yarar" diye tanımlamasını bekleyin. Kısa kestiyse bir kez "Başka ne söyleyebilirsin?" deyin.',
  neden: 'Tek bir neden söylediyse "Başka bir nedeni var mı?" diye bir kez sorun. Cevabı siz tamamlamayın.',
  fark: 'Yalnızca kelimeyi söylediyse "Neden o?" diye sorun. Sizin düşündüğünüzden farklı ama mantıklı bir neden de tam cevaptır.',
  benzetme: 'Kelimeyi söyleyince "Nasıl buldun?" diye sorun; aradaki bağı cümleyle anlatması önemli.',
  anlat: 'Sözünü kesmeyin, düzeltmeyin. Durursa "Sonra ne oluyor?" deyin. Üç dört cümle ve bir sıra varsa tam cevaptır.',
  sayi: 'Saniyede bir sayı, düz bir sesle ve yalnızca bir kez okuyun. Siz bitirince çocuk aynı sırayla tekrar eder.',
  ters: 'Saniyede bir sayı, yalnızca bir kez okuyun. Çocuk sondan başa doğru söyler. Örnek: "2, 7" derseniz cevap "7, 2".',
  dizi: 'Saniyede bir kelime, düz bir sesle ve yalnızca bir kez okuyun. Siz bitirince çocuk aynı sırayla tekrar eder.',
  dinle: 'Metni sakin bir sesle, yalnızca bir kez okuyun; soruyu ise iki kez okuyabilirsiniz. Ayrıntıların hepsini tam cümleyle söylediyse tam cevaptır; biri eksikse "Başka ne hatırlıyorsun?" diye bir kez sorun.',
  sirala: 'Olayları yavaşça, bir kez okuyun. Çocuk sırayı kendi cümleleriyle anlatsın; yalnızca kelime sayarsa "Önce ne oldu, sonra ne oldu, anlatır mısın?" deyin.',
  deyim: 'Deyimi bilmiyorsa anlamını siz söyleyin ve bir örnek isteyin; bu da çalışmadır. Duygu sorularında doğru tek cevap yoktur: duyguyu adlandırması ve ne yapacağını cümleyle anlatması tam cevaptır.',
  bilgi: 'Soruyu bir kez okuyun, 10 saniye kadar bekleyin. Bilmiyorsa cevabı o an söylemeyin; çalışma bitince birlikte konuşursunuz. Aynı anlama gelen başka bir söyleyiş de doğrudur.',
  cumle: 'Kelimeleri aralarında kısa durarak bir kez okuyun. Bütün kelimeleri kullanan, anlamlı her cümle doğrudur; sıra buradakinden farklı olabilir.',
  sifre: 'Yönergeyi bir kez söyleyin, telefonu çocuğa verin. Süre boyunca konuşmayın, yardım etmeyin, doğru ya da yanlış demeyin. Yanlış dokunursa durmasın; devam etsin.',
  tani: 'Şekiller görünürken konuşmayın. Çocuk şekillerin adını kendi kendine fısıldayabilir; bu iyi bir yoldur, engel olmayın.',
  resim: 'Kartları çocuk okuyamıyorsa bir kez siz okuyun. Sırayı söylemeyin; "Baştan diz" ile fikrini değiştirebilir.',
  renk: 'İlk birkaç denemede yazıyı okuyup yanlış renge dokunması olağandır. Durdurmayın, düzeltmeyin; süre bitince geçin.',
  labirent: 'Çıkmaza girerse parmağını geri sürükleyerek dönebilir. Yolu göstermeyin. İki dakikada bitmezse görev kendiliğinden kapanır; bunu sorun etmeyin.',
  zit: 'Soruyu bir kez okuyun, 10 saniye kadar bekleyin. Aynı anlama gelen başka bir kelime de doğrudur. Bilmiyorsa cevabı o an söylemeyin; çalışma bitince birlikte konuşursunuz.',
  hece: 'Heceleri aralarında kısa durarak, düz bir sesle ve yalnızca bir kez okuyun. Çocuk heceleri aklında tutup doğru sıraya koyar; kâğıt kalem kullanmaz.',
  konum: 'Yıldızlar görünürken konuşmayın, parmağınızla göstermeyin. Çocuk yerleri parmağıyla havada izleyebilir; bu iyi bir yoldur.',
  sayigor: 'Sayı görünürken siz okumayın; çocuk kendi kendine fısıldayabilir. Yanlış yazdıysa "Sil" ile düzeltebilir.',
  ayna: 'Telefonu çevirmesine ya da elini ayna gibi tutmasına karışmayın. Durdurmayın, düzeltmeyin; süre bitince geçin.',
  ilgi: 'Resimlerin adını siz söylemeyin. Görev bitince bir ikisini "Neden onu seçtin?" diye sorabilirsiniz; aradaki bağı cümleyle anlatması iyi bir alıştırmadır.',
  oruntu: 'Kuralı söylemeyin, ipucu vermeyin. İlk sorular kolaydır, sonrakiler zorlaşır; hepsine yetişmesi beklenmez.',
};

// [anahtar, sesli okunacak soru, iyi bir cevapta ne olur]
const ORAL_BANK = {
  benzerlik: [
    ['otobus-tramvay', 'Otobüs ile tramvay hangi yönden birbirine benzer?', 'İkisi de taşıttır; çok sayıda insanı bir yerden bir yere götürür.'],
    ['kasik-catal', 'Kaşık ile çatal hangi yönden birbirine benzer?', 'İkisi de yemek yerken kullandığımız araçlardır.'],
    ['kalem-tebesir', 'Kalem ile tebeşir hangi yönden birbirine benzer?', 'İkisiyle de yazı yazılır, resim çizilir.'],
    ['serce-kartal', 'Serçe ile kartal hangi yönden birbirine benzer?', 'İkisi de kuştur; kanatları vardır, uçarlar.'],
    ['kazak-mont', 'Kazak ile mont hangi yönden birbirine benzer?', 'İkisi de giysidir; bizi soğuktan korur.'],
    ['gul-papatya', 'Gül ile papatya hangi yönden birbirine benzer?', 'İkisi de çiçektir (bitkidir).'],
    ['masa-sandalye', 'Masa ile sandalye hangi yönden birbirine benzer?', 'İkisi de ev eşyasıdır (mobilyadır).'],
    ['davul-flut', 'Davul ile flüt hangi yönden birbirine benzer?', 'İkisi de çalgıdır; müzik yapmaya yarar.'],
    ['cilek-kiraz', 'Çilek ile kiraz hangi yönden birbirine benzer?', 'İkisi de meyvedir.'],
    ['havuc-ispanak', 'Havuç ile ıspanak hangi yönden birbirine benzer?', 'İkisi de sebzedir.'],
    ['goz-kulak', 'Göz ile kulak hangi yönden birbirine benzer?', 'İkisi de duyu organıdır; çevremizi onlarla algılarız.'],
    ['kis-yaz', 'Kış ile yaz hangi yönden birbirine benzer?', 'İkisi de mevsimdir.'],
    ['pazartesi-cuma', 'Pazartesi ile cuma hangi yönden birbirine benzer?', 'İkisi de haftanın günüdür.'],
    ['futbol-yuzme', 'Futbol ile yüzme hangi yönden birbirine benzer?', 'İkisi de spordur.'],
    ['doktor-ogretmen', 'Doktor ile öğretmen hangi yönden birbirine benzer?', 'İkisi de meslektir; insanlara yardım ederler.'],
    ['saat-takvim', 'Saat ile takvim hangi yönden birbirine benzer?', 'İkisi de zamanı gösterir.'],
    ['gemi-kayik', 'Gemi ile kayık hangi yönden birbirine benzer?', 'İkisi de suda giden taşıtlardır.'],
    ['ari-kelebek', 'Arı ile kelebek hangi yönden birbirine benzer?', 'İkisi de böcektir; uçarlar, çiçeklere konarlar.'],
    ['nehir-deniz', 'Nehir ile deniz hangi yönden birbirine benzer?', 'İkisi de sudur; içlerinde canlılar yaşar.'],
    ['gunes-soba', 'Güneş ile soba hangi yönden birbirine benzer?', 'İkisi de ısı verir, ısıtır.'],
    ['kitap-gazete', 'Kitap ile gazete hangi yönden birbirine benzer?', 'İkisi de okunur; kâğıda basılır, bilgi verir.'],
    ['terazi-cetvel', 'Terazi ile cetvel hangi yönden birbirine benzer?', 'İkisi de ölçme aracıdır.'],
    ['merdiven-asansor', 'Merdiven ile asansör hangi yönden birbirine benzer?', 'İkisi de yukarı çıkmamızı, aşağı inmemizi sağlar.'],
    ['semsiye-cati', 'Şemsiye ile çatı hangi yönden birbirine benzer?', 'İkisi de bizi yağmurdan korur.'],
    ['buz-buhar', 'Buz ile buhar hangi yönden birbirine benzer?', 'İkisi de suyun başka bir hâlidir.'],
    ['sevinc-korku', 'Sevinç ile korku hangi yönden birbirine benzer?', 'İkisi de duygudur.'],
    ['kare-ucgen', 'Kare ile üçgen hangi yönden birbirine benzer?', 'İkisi de şekildir; kenarları ve köşeleri vardır.'],
    ['altin-demir', 'Altın ile demir hangi yönden birbirine benzer?', 'İkisi de madendir (metaldir).'],
    ['harita-pusula', 'Harita ile pusula hangi yönden birbirine benzer?', 'İkisi de yolumuzu, yönümüzü bulmaya yarar.'],
    ['tohum-yumurta', 'Tohum ile yumurta hangi yönden birbirine benzer?', 'İkisinden de yeni bir canlı çıkar.'],
    ['kopru-tunel', 'Köprü ile tünel hangi yönden birbirine benzer?', 'İkisi de bir engeli aşıp karşıya geçmemizi sağlar.'],
    ['sut-peynir', 'Süt ile peynir hangi yönden birbirine benzer?', 'İkisi de yiyecektir; peynir de sütten yapılır.'],
    ['ayakkabi-eldiven', 'Ayakkabı ile eldiven hangi yönden birbirine benzer?', 'İkisi de giyilir; biri ayağı, biri eli korur.'],
    ['balina-inek', 'Balina ile inek hangi yönden birbirine benzer?', 'İkisi de hayvandır; ikisi de yavrusunu sütle besler.'],
    ['gozluk-durbun', 'Gözlük ile dürbün hangi yönden birbirine benzer?', 'İkisi de daha iyi görmemizi sağlar; camları vardır.'],
    ['siir-sarki', 'Şiir ile şarkı hangi yönden birbirine benzer?', 'İkisinin de sözleri vardır; duyguları anlatır.'],
    ['tencere-tava', 'Tencere ile tava hangi yönden birbirine benzer?', 'İkisi de mutfak eşyasıdır; içlerinde yemek pişer.'],
    ['cadir-ev', 'Çadır ile ev hangi yönden birbirine benzer?', 'İkisinin de içinde barınılır; bizi yağmurdan, soğuktan korur.'],
    ['sabah-aksam', 'Sabah ile akşam hangi yönden birbirine benzer?', 'İkisi de günün bir bölümüdür.'],
    ['karinca-ari', 'Karınca ile arı hangi yönden birbirine benzer?', 'İkisi de böcektir; topluluk hâlinde yaşar, çok çalışırlar.'],
  ],
  kelime: [
    ['semsiye', '"Şemsiye" ne demek? Bana anlatır mısın?', 'Yağmurda ıslanmamak (ya da güneşten korunmak) için başımızın üstünde tuttuğumuz, açılıp kapanan bir eşya.'],
    ['pusula', '"Pusula" ne demek? Bana anlatır mısın?', 'Yönleri gösteren bir araç; ibresi hep kuzeyi gösterir, yolumuzu bulmaya yarar.'],
    ['cesaret', '"Cesaret" ne demek? Bana anlatır mısın?', 'Korksak bile zor ya da doğru olan bir şeyi yapabilmek.'],
    ['komsu', '"Komşu" ne demek? Bana anlatır mısın?', 'Evimizin yanında ya da yakınında oturan kişi.'],
    ['mevsim', '"Mevsim" ne demek? Bana anlatır mısın?', 'Yılın, havası birbirine benzeyen dört bölümünden her biri: ilkbahar, yaz, sonbahar, kış.'],
    ['ada', '"Ada" ne demek? Bana anlatır mısın?', 'Dört yanı suyla çevrili kara parçası.'],
    ['muze', '"Müze" ne demek? Bana anlatır mısın?', 'Eski ya da değerli eserlerin korunduğu ve insanlara gösterildiği yer.'],
    ['sabir', '"Sabır" ne demek? Bana anlatır mısın?', 'Bir şeyi acele etmeden, sinirlenmeden bekleyebilmek.'],
    ['takvim', '"Takvim" ne demek? Bana anlatır mısın?', 'Yılın günlerini, haftalarını ve aylarını gösteren çizelge.'],
    ['yolcu', '"Yolcu" ne demek? Bana anlatır mısın?', 'Bir taşıtla bir yerden bir yere giden kişi.'],
    ['kutuphane', '"Kütüphane" ne demek? Bana anlatır mısın?', 'Kitapların durduğu, okunabildiği ve ödünç alınabildiği yer.'],
    ['durust', '"Dürüst" ne demek? Bana anlatır mısın?', 'Yalan söylemeyen, doğruyu söyleyen ve kimseyi kandırmayan kişi.'],
    ['icat', '"İcat" ne demek? Bana anlatır mısın?', 'Daha önce olmayan yeni bir şeyi düşünüp yapmak; yapılan o yeni şey.'],
    ['pilot', '"Pilot" ne demek? Bana anlatır mısın?', 'Uçağı kullanan kişi.'],
    ['orman', '"Orman" ne demek? Bana anlatır mısın?', 'Çok sayıda ağacın bir arada olduğu, içinde hayvanların yaşadığı geniş yer.'],
    ['hediye', '"Hediye" ne demek? Bana anlatır mısın?', 'Birini sevindirmek için karşılık beklemeden verilen şey.'],
    ['misafir', '"Misafir" ne demek? Bana anlatır mısın?', 'Evimize bir süreliğine, ziyaret için gelen kişi.'],
    ['tasarruf', '"Tasarruf" ne demek? Bana anlatır mısın?', 'Bir şeyi boşa harcamamak, dikkatli kullanıp biriktirmek (su, elektrik, para).'],
    ['kopru', '"Köprü" ne demek? Bana anlatır mısın?', 'Bir nehrin ya da yolun üstünden karşıya geçmeyi sağlayan yapı.'],
    ['merak', '"Merak" ne demek? Bana anlatır mısın?', 'Bir şeyi öğrenmeyi, anlamayı çok istemek.'],
    ['harita', '"Harita" ne demek? Bana anlatır mısın?', 'Bir yerin, kuş bakışı küçültülerek kâğıda çizilmiş resmi; yerleri ve yolları gösterir.'],
    ['ciftci', '"Çiftçi" ne demek? Bana anlatır mısın?', 'Toprağı ekip biçen, sebze meyve ya da tahıl yetiştiren kişi.'],
    ['deprem', '"Deprem" ne demek? Bana anlatır mısın?', 'Yerin sarsılması, sallanması.'],
    ['paylasmak', '"Paylaşmak" ne demek? Bana anlatır mısın?', 'Elindeki bir şeyi başkalarıyla bölüşmek, birlikte kullanmak.'],
    ['golge', '"Gölge" ne demek? Bana anlatır mısın?', 'Işığın önüne bir şey geçince arkasında oluşan karanlık şekil.'],
    ['mikrop', '"Mikrop" ne demek? Bana anlatır mısın?', 'Gözle görülmeyecek kadar küçük, bazıları hastalık yapan canlı.'],
    ['sozluk', '"Sözlük" ne demek? Bana anlatır mısın?', 'Kelimelerin anlamlarını sırayla açıklayan kitap.'],
    ['fener', '"Fener" ne demek? Bana anlatır mısın?', 'Karanlıkta yolu görmek için elde taşınan ışık; denizde gemilere yol gösteren ışıklı kule.'],
    ['kahraman', '"Kahraman" ne demek? Bana anlatır mısın?', 'Zor bir durumda cesurca davranıp başkalarına yardım eden kişi; bir hikâyenin baş kişisi.'],
    ['toren', '"Tören" ne demek? Bana anlatır mısın?', 'Önemli bir gün için insanların toplanıp belli bir düzenle yaptığı kutlama ya da anma.'],
    ['kiyi', '"Kıyı" ne demek? Bana anlatır mısın?', 'Denizin, gölün ya da nehrin karayla birleştiği yer.'],
    ['aliskanlik', '"Alışkanlık" ne demek? Bana anlatır mısın?', 'Sık sık yaptığımız için artık düşünmeden yaptığımız şey.'],
    ['sorumluluk', '"Sorumluluk" ne demek? Bana anlatır mısın?', 'Üzerimize düşen işi yapmak ve yaptıklarımızın sonucunu üstlenmek.'],
    ['goc', '"Göç" ne demek? Bana anlatır mısın?', 'İnsanların ya da hayvanların yaşamak için bir yerden başka bir yere gitmesi.'],
    ['ipucu', '"İpucu" ne demek? Bana anlatır mısın?', 'Bir şeyi bulmamıza, çözmemize yardım eden küçük bilgi.'],
    ['yanki', '"Yankı" ne demek? Bana anlatır mısın?', 'Sesin bir yere çarpıp geri dönmesiyle yeniden duyulması.'],
    ['teleskop', '"Teleskop" ne demek? Bana anlatır mısın?', 'Gökyüzündeki yıldızları ve gezegenleri yakından görmeye yarayan araç.'],
    ['ortak', '"Ortak" ne demek? Bana anlatır mısın?', 'Birden çok kişinin birlikte kullandığı ya da birlikte sahip olduğu şey; birlikte iş yapan kişi.'],
    ['yetenek', '"Yetenek" ne demek? Bana anlatır mısın?', 'Bir işi kolayca ve iyi yapabilme gücü.'],
    ['gozlem', '"Gözlem" ne demek? Bana anlatır mısın?', 'Bir şeyi anlamak için dikkatle ve uzun süre izlemek.'],
  ],
  neden: [
    ['karsiya-gecmek', 'Karşıdan karşıya geçerken neden sağa sola bakarız?', 'Araba geliyor mu diye görmek için; yoksa araba çarpabilir. Güvenli olunca geçeriz.'],
    ['el-yikamak', 'Yemekten önce neden ellerimizi yıkarız?', 'Ellerimizde mikrop olabilir; yıkamazsak yemekle ağzımıza girer ve hasta oluruz.'],
    ['emniyet-kemeri', 'Arabada neden emniyet kemeri takarız?', 'Araba aniden durursa ya da kaza olursa öne fırlamayalım, yaralanmayalım diye.'],
    ['kalin-giyinmek', 'Kışın neden kalın giyiniriz?', 'Hava soğuk olduğu için; üşümemek ve hasta olmamak için.'],
    ['dis-fircalamak', 'Dişlerimizi neden fırçalarız?', 'Yemek artıkları dişleri çürütür; fırçalayınca dişler temiz ve sağlam kalır.'],
    ['kutuphane-sessiz', 'Kütüphanede neden sessiz oluruz?', 'Oradaki insanlar kitap okuyor, ders çalışıyor; ses olursa dikkatleri dağılır.'],
    ['sira-beklemek', 'Markette ya da kantinde neden sıraya gireriz?', 'Herkesin sırası gelsin, haksızlık ve karışıklık olmasın diye.'],
    ['bitki-sulamak', 'Bitkileri neden sularız?', 'Bitkiler canlıdır, yaşamak ve büyümek için suya ihtiyaçları vardır; sulamazsak kururlar.'],
    ['uyumak', 'Geceleri neden uyuruz?', 'Vücudumuz ve beynimiz dinlensin, büyüyelim ve ertesi gün enerjimiz olsun diye.'],
    ['trafik-isigi', 'Yollarda neden trafik ışıkları vardır?', 'Arabalar ve yayalar sırayla geçsin, kaza olmasın diye.'],
    ['odunc', 'Ödünç aldığımız bir şeyi neden geri veririz?', 'O bizim değildir, sahibinin ihtiyacı olabilir; geri verirsek bize bir daha güvenir.'],
    ['okul', 'Neden okula gideriz?', 'Okumayı, yazmayı ve yeni şeyler öğrenmek için; arkadaş edinmek, birlikte yaşamayı öğrenmek için.'],
    ['cop', 'Çöpleri neden çöp kutusuna atarız?', 'Çevre temiz kalsın, mikrop ve kötü koku olmasın, hayvanlar zarar görmesin diye.'],
    ['kask', 'Bisiklete binerken neden kask takarız?', 'Düşersek başımızı korusun diye; baş çok önemli ve kolay yaralanır.'],
    ['soz-tutmak', 'Söz verince neden sözümüzü tutarız?', 'İnsanlar bize güvensin diye; tutmazsak karşımızdaki üzülür ve bir daha inanmaz.'],
    ['isik-kapatmak', 'Odadan çıkarken neden ışığı kapatırız?', 'Elektrik boşa harcanmasın diye; hem para hem doğa için tasarruf olur.'],
    ['ilac', 'İlaçları neden yalnızca büyükler verir?', 'Yanlış ilaç ya da fazla ilaç zarar verir; ne kadar alınacağını büyükler ve doktor bilir.'],
    ['kural', 'Oyunlarda neden kurallar vardır?', 'Herkes aynı şekilde oynasın, haksızlık olmasın ve oyun eğlenceli olsun diye.'],
    ['yabanci-yiyecek', 'Tanımadığımız birinin verdiği yiyeceği neden almayız?', 'O kişiyi tanımıyoruz, niyetini ve yiyeceğin içinde ne olduğunu bilemeyiz; önce ailemize sorarız.'],
    ['uzgun-arkadas', 'Bir arkadaşımız üzgünken neden yanına gideriz?', 'Yalnız olmadığını bilsin, derdini anlatsın ve kendini daha iyi hissetsin diye.'],
    ['su-israf', 'Musluğu neden açık bırakmayız?', 'Su boşa akmasın diye; temiz su sınırlıdır ve herkesin ihtiyacı vardır.'],
    ['doktor', 'Hasta olunca neden doktora gideriz?', 'Doktor hastalığın ne olduğunu bulur ve iyileşmemiz için doğru tedaviyi söyler.'],
    ['saat', 'İnsanlar neden saat kullanır?', 'Zamanı bilmek için; okula, işe, otobüse geç kalmamak ve buluşmaları ayarlamak için.'],
    ['kus-goc', 'Bazı kuşlar kışın neden sıcak yerlere göç eder?', 'Kışın hava soğur ve yiyecek bulmak zorlaşır; sıcak yerlerde yiyecek bulabilirler.'],
    ['kitap-kapak', 'Kitapların neden kapağı vardır?', 'Sayfaları korur; üzerinde adı ve yazarı yazar, hangi kitap olduğunu anlarız.'],
    ['parmak-kaldirmak', 'Sınıfta söz almak için neden parmak kaldırırız?', 'Herkes aynı anda konuşursa kimse anlaşılmaz; sırayla konuşunca herkes dinlenir.'],
    ['kahvalti', 'Sabahları neden kahvaltı yaparız?', 'Gece boyunca bir şey yemedik; kahvaltı bize güne başlamak ve dersleri dinlemek için enerji verir.'],
    ['isim-yazmak', 'Defterimize neden adımızı yazarız?', 'Kaybolursa ya da karışırsa kime ait olduğu anlaşılsın diye.'],
    ['kalem-dustu', 'Arkadaşının kalemi yere düştü ama o görmedi. Ne yaparsın, neden?', 'Kalemi alıp ona veririm ya da haber veririm; çünkü kalem onun, kaybolursa üzülür ve derste lazım olur.'],
    ['kayip-cocuk', 'Parkta küçük bir çocuk ağlıyor, annesini bulamıyor. Ne yaparsın, neden?', 'Yanındaki bir büyüğe (kendi anneme, görevliye) haber veririm; çünkü çocuk küçük, tek başına annesini bulamaz, bir büyük yardım edebilir.'],
    ['su-tasti', 'Banyoda suyun taştığını gördün. Ne yaparsın, neden?', 'Musluğu kapatırım ve hemen bir büyüğe haber veririm; çünkü su eve zarar verir, yer kayar.'],
    ['oyuncak-kirildi', 'Oynarken yanlışlıkla arkadaşının oyuncağını kırdın. Ne yaparsın, neden?', 'Ona söylerim ve özür dilerim, onarmaya ya da telafi etmeye çalışırım; çünkü saklamak dürüst olmaz, arkadaşım bana güvenmez.'],
    ['soruyu-anlamadim', 'Öğretmenin sorduğu soruyu anlamadın. Ne yaparsın, neden?', 'Parmak kaldırıp bir daha anlatmasını isterim; çünkü anlamadan cevap veremem, sormak ayıp değildir.'],
    ['top-kacti', 'Topun komşunun bahçesine kaçtı. Ne yaparsın, neden?', 'Kapıyı çalıp izin isterim; çünkü orası başkasının yeri, izinsiz girilmez.'],
    ['yeni-arkadas', 'Sınıfa yeni bir öğrenci geldi ve teneffüste tek başına duruyor. Ne yaparsın, neden?', 'Yanına gidip tanışırım, oyuna çağırırım; çünkü kimseyi tanımıyor, yalnız kalmak onu üzer.'],
    ['canta-buldum', 'Okul bahçesinde sahipsiz bir beslenme çantası buldun. Ne yaparsın, neden?', 'Öğretmene ya da nöbetçiye götürürüm; çünkü sahibi arıyordur, öğretmen kimin olduğunu bulabilir.'],
    ['kural-bozdu', 'Oyunda arkadaşın kuralı bozdu ama kimse fark etmedi. Ne yaparsın, neden?', 'Ona kuralı kibarca hatırlatırım; çünkü kurala uyulmazsa oyun herkes için adil olmaz.'],
    ['kardes-odev', 'Küçük kardeşin sen ders çalışırken oyun oynamak istiyor. Ne yaparsın, neden?', 'Dersim bitince oynayacağımı söylerim, o sırada ona yapacak bir şey veririm; çünkü hem ödevim bitmeli hem o üzülmemeli.'],
    ['yagmur-semsiye', 'Okuldan çıkarken yağmur başladı, şemsiyen yok. Ne yaparsın, neden?', 'Kapüşonumu takarım, bir saçağın altında beklerim ya da bir büyüğü ararım; çünkü ıslanırsam üşür, hasta olabilirim.'],
    ['kitap-yirtildi', 'Kütüphaneden aldığın kitabın bir sayfası yırtıldı. Ne yaparsın, neden?', 'Görevliye söylerim; çünkü kitap herkesin, onarılması gerekir ve saklamak doğru olmaz.'],
  ],
  fark: [
    ['havuc', 'Şu kelimeleri dinle: elma, armut, havuç, muz. Hangisi diğerlerine uymuyor? Neden?', 'Havuç; çünkü o sebze, diğerleri meyve.'],
    ['serce', 'Şu kelimeleri dinle: kedi, köpek, serçe, inek. Hangisi diğerlerine uymuyor? Neden?', 'Serçe; çünkü o kuş, uçar; diğerleri dört ayaklı.'],
    ['tabak', 'Şu kelimeleri dinle: kalem, silgi, defter, tabak. Hangisi diğerlerine uymuyor? Neden?', 'Tabak; çünkü diğerleri okul eşyası.'],
    ['gemi', 'Şu kelimeleri dinle: araba, otobüs, kamyon, gemi. Hangisi diğerlerine uymuyor? Neden?', 'Gemi; çünkü o suda gider, diğerleri karada.'],
    ['buyuk', 'Şu kelimeleri dinle: kırmızı, mavi, büyük, sarı. Hangisi diğerlerine uymuyor? Neden?', 'Büyük; çünkü diğerleri renk.'],
    ['mart', 'Şu kelimeleri dinle: pazartesi, salı, mart, cuma. Hangisi diğerlerine uymuyor? Neden?', 'Mart; çünkü o ay, diğerleri gün.'],
    ['ayakkabi', 'Şu kelimeleri dinle: göz, kulak, burun, ayakkabı. Hangisi diğerlerine uymuyor? Neden?', 'Ayakkabı; çünkü diğerleri vücudumuzun parçası (duyu organı).'],
    ['sabah', 'Şu kelimeleri dinle: kış, yaz, sabah, sonbahar. Hangisi diğerlerine uymuyor? Neden?', 'Sabah; çünkü diğerleri mevsim.'],
    ['yastik', 'Şu kelimeleri dinle: çekiç, testere, tornavida, yastık. Hangisi diğerlerine uymuyor? Neden?', 'Yastık; çünkü diğerleri tamir aleti.'],
    ['cam', 'Şu kelimeleri dinle: gül, lale, çam, papatya. Hangisi diğerlerine uymuyor? Neden?', 'Çam; çünkü o ağaç, diğerleri çiçek.'],
    ['kare', 'Şu kelimeleri dinle: üç, yedi, kare, dokuz. Hangisi diğerlerine uymuyor? Neden?', 'Kare; çünkü o şekil, diğerleri sayı.'],
    ['hastane', 'Şu kelimeleri dinle: doktor, hemşire, öğretmen, hastane. Hangisi diğerlerine uymuyor? Neden?', 'Hastane; çünkü o bir yer, diğerleri meslek.'],
    ['ekmek', 'Şu kelimeleri dinle: süt, ayran, su, ekmek. Hangisi diğerlerine uymuyor? Neden?', 'Ekmek; çünkü o yenir, diğerleri içilir.'],
    ['uyumak', 'Şu kelimeleri dinle: koşmak, yürümek, zıplamak, uyumak. Hangisi diğerlerine uymuyor? Neden?', 'Uyumak; çünkü diğerlerinde hareket ederiz.'],
    ['uzun', 'Şu kelimeleri dinle: mutlu, üzgün, kızgın, uzun. Hangisi diğerlerine uymuyor? Neden?', 'Uzun; çünkü diğerleri duygu.'],
    ['tencere', 'Şu kelimeleri dinle: kaşık, çatal, bıçak, tencere. Hangisi diğerlerine uymuyor? Neden?', 'Tencere; çünkü onunla yemek pişirilir, diğerleriyle yemek yenir.'],
    ['tavuk', 'Şu kelimeleri dinle: balık, yunus, ahtapot, tavuk. Hangisi diğerlerine uymuyor? Neden?', 'Tavuk; çünkü diğerleri denizde yaşar.'],
    ['bulut', 'Şu kelimeleri dinle: güneş, ay, yıldız, bulut. Hangisi diğerlerine uymuyor? Neden?', 'Bulut; çünkü diğerleri uzaydadır (gök cismidir), bulut havadaki su damlalarıdır.'],
    ['davul', 'Şu kelimeleri dinle: keman, gitar, saz, davul. Hangisi diğerlerine uymuyor? Neden?', 'Davul; çünkü diğerleri tellidir, davula vurularak çalınır.'],
    ['sapka', 'Şu kelimeleri dinle: çorap, ayakkabı, terlik, şapka. Hangisi diğerlerine uymuyor? Neden?', 'Şapka; çünkü o başa takılır, diğerleri ayağa giyilir.'],
    ['turkiye', 'Şu kelimeleri dinle: İzmir, Ankara, Türkiye, Bursa. Hangisi diğerlerine uymuyor? Neden?', 'Türkiye; çünkü o ülke, diğerleri şehir.'],
    ['tatli', 'Şu kelimeleri dinle: sıcak, soğuk, ılık, tatlı. Hangisi diğerlerine uymuyor? Neden?', 'Tatlı; çünkü o bir tat, diğerleri sıcaklık anlatır.'],
    ['tahta', 'Şu kelimeleri dinle: altın, gümüş, demir, tahta. Hangisi diğerlerine uymuyor? Neden?', 'Tahta; çünkü o ağaçtan gelir, diğerleri maden.'],
    ['k-harfi', 'Şu harfleri dinle: A, E, K, O. Hangisi diğerlerine uymuyor? Neden?', 'K; çünkü o sessiz (ünsüz) harf, diğerleri sesli.'],
    ['saat', 'Şu kelimeleri dinle: dün, bugün, yarın, saat. Hangisi diğerlerine uymuyor? Neden?', 'Saat; çünkü diğerleri gün anlatır (ya da: saat bir eşyadır).'],
    ['buzdolabi', 'Şu kelimeleri dinle: soba, fırın, ocak, buzdolabı. Hangisi diğerlerine uymuyor? Neden?', 'Buzdolabı; çünkü o soğutur, diğerleri ısıtır.'],
    ['kitap', 'Şu kelimeleri dinle: top, ip, salıncak, kitap. Hangisi diğerlerine uymuyor? Neden?', 'Kitap; çünkü diğerleriyle oyun oynanır, kitap okunur.'],
    ['nehir', 'Şu kelimeleri dinle: dağ, tepe, nehir, yokuş. Hangisi diğerlerine uymuyor? Neden?', 'Nehir; çünkü o su, diğerleri yüksek yerler.'],
    ['fisildamak', 'Şu kelimeleri dinle: bağırmak, haykırmak, fısıldamak, çığlık atmak. Hangisi diğerlerine uymuyor? Neden?', 'Fısıldamak; çünkü o kısık sesle yapılır, diğerleri yüksek sesle.'],
    ['kardes', 'Şu kelimeleri dinle: anne, baba, kardeş, komşu. Hangisi diğerlerine uymuyor? Neden?', 'Komşu; çünkü diğerleri ailemizdendir.'],
  ],
  benzetme: [
    ['balik', 'Cümleyi tamamla: Kuş uçar, balık …', 'Yüzer. Kuş havada uçarak, balık suda yüzerek ilerler.'],
    ['ay', 'Cümleyi tamamla: Gündüz gökyüzünde güneş görünür, gece …', 'Ay (ve yıldızlar).'],
    ['corap', 'Cümleyi tamamla: Ele eldiven giyilir, ayağa …', 'Çorap (ya da ayakkabı). İkisi de giyildiği yeri korur.'],
    ['sut', 'Cümleyi tamamla: Arı bal verir, inek …', 'Süt verir. Hayvan ve bize verdiği yiyecek.'],
    ['keser', 'Cümleyi tamamla: Kalem yazar, makas …', 'Keser. Eşya ve yaptığı iş.'],
    ['kisa', 'Cümleyi tamamla: Sıcağın tersi soğuk, uzunun tersi …', 'Kısa. Zıt anlamlı kelimeler.'],
    ['gemi', 'Cümleyi tamamla: Pilot uçağı kullanır, kaptan …', 'Gemiyi kullanır. Kişi ve kullandığı taşıt.'],
    ['duymak', 'Cümleyi tamamla: Gözle görürüz, kulakla …', 'Duyarız (işitiriz). Organ ve görevi.'],
    ['miyavlar', 'Cümleyi tamamla: Köpek havlar, kedi …', 'Miyavlar. Hayvan ve çıkardığı ses.'],
    ['elbise', 'Cümleyi tamamla: Fırıncı ekmek yapar, terzi …', 'Elbise (giysi) diker. Meslek ve yaptığı şey.'],
    ['dal', 'Cümleyi tamamla: Parmak elin parçasıdır, yaprak …', 'Dalın (ağacın) parçasıdır. Parça ve bütün.'],
    ['okul', 'Cümleyi tamamla: Doktor hastanede çalışır, öğretmen …', 'Okulda çalışır. Meslek ve çalıştığı yer.'],
    ['agac', 'Cümleyi tamamla: Bebek büyür çocuk olur, fidan büyür …', 'Ağaç olur. Küçüğü ve büyümüş hâli.'],
    ['ray', 'Cümleyi tamamla: Araba yolda gider, tren …', 'Rayda gider. Taşıt ve üzerinde gittiği yer.'],
    ['aksam-yemegi', 'Cümleyi tamamla: Sabah kahvaltı yaparız, akşam …', 'Akşam yemeği yeriz. Günün zamanı ve öğünü.'],
    ['ay-yil', 'Cümleyi tamamla: Haftanın parçaları günlerdir, yılın parçaları …', 'Aylardır (mevsimlerdir de denebilir). Bütün ve parçaları.'],
    ['sali', 'Cümleyi tamamla: Birden sonra iki gelir, pazartesiden sonra …', 'Salı gelir. Sıradaki.'],
    ['kovan', 'Cümleyi tamamla: Kuş yuvada yaşar, arı …', 'Kovanda yaşar. Hayvan ve evi.'],
    ['su', 'Cümleyi tamamla: Acıkınca yemek yeriz, susayınca …', 'Su içeriz. İhtiyaç ve onu gideren şey.'],
    ['deniz', 'Cümleyi tamamla: Uçak gökyüzünde gider, gemi …', 'Denizde gider.'],
    ['koku', 'Cümleyi tamamla: Kulakla sesi duyarız, burunla …', 'Kokuyu alırız. Organ ve algıladığı şey.'],
    ['testere', 'Cümleyi tamamla: Ressam fırça kullanır, marangoz …', 'Testere (çekiç) kullanır. Meslek ve aleti.'],
    ['kuzu', 'Cümleyi tamamla: Tavuğun yavrusu civciv, koyunun yavrusu …', 'Kuzu. Hayvan ve yavrusu.'],
    ['sicak', 'Cümleyi tamamla: Buz soğuktur, ateş …', 'Sıcaktır. Nesne ve özelliği.'],
    ['kitaplik', 'Cümleyi tamamla: Giysiler dolapta durur, kitaplar …', 'Kitaplıkta (rafta) durur. Eşya ve konduğu yer.'],
    ['karanlik', 'Cümleyi tamamla: Gündüz aydınlıktır, gece …', 'Karanlıktır. Zıtlık.'],
    ['kanat', 'Cümleyi tamamla: Balık yüzgeçleriyle yüzer, kuş …', 'Kanatlarıyla uçar. Hayvan, organı ve hareketi.'],
    ['tarla', 'Cümleyi tamamla: Balıkçı denizde çalışır, çiftçi …', 'Tarlada çalışır. Meslek ve yeri.'],
    ['un', 'Cümleyi tamamla: Peynir sütten yapılır, ekmek …', 'Undan yapılır. Yiyecek ve yapıldığı şey.'],
    ['sayfa', 'Cümleyi tamamla: Evin odaları vardır, kitabın …', 'Sayfaları vardır. Bütün ve parçaları.'],
  ],
  anlat: [
    ['okul-gunu', 'Bugün okulda neler yaptın? Sabahtan başlayıp sırayla anlat.', 'En az üç dört cümle; "önce, sonra, en son" gibi bir sıra.'],
    ['dis-fircalama', 'Diş nasıl fırçalanır? Hiç bilmeyen birine sırayla anlat.', 'Adımları sırayla söyler: macun, fırçalama, çalkalama.'],
    ['sevdigin-oyun', 'En sevdiğin oyunu, kurallarını hiç bilmeyen birine anlat.', 'Oyunun adı, kaç kişiyle oynandığı, ne yapıldığı ve nasıl kazanıldığı.'],
    ['sandvic', 'Bir sandviç nasıl hazırlanır? Sırayla anlat.', 'Malzemeler ve adımlar sırayla.'],
    ['sevdigin-hayvan', 'En sevdiğin hayvan hangisi? Nasıl bir hayvan olduğunu ve neden sevdiğini anlat.', 'Hayvanın özellikleri (nerede yaşar, ne yer) ve en az bir neden.'],
    ['okul-yolu', 'Evden okula nasıl gidiyorsun? Yolu tarif et.', 'Yolun başından sonuna sırayla; nereden dönüldüğü, neyin yanından geçildiği.'],
    ['tohum', 'Bir tohum nasıl çiçek olur? Sırayla anlat.', 'Toprağa ekilir, sulanır, filizlenir, büyür, çiçek açar.'],
    ['sihirli-kalem', 'Çizdiği her şey gerçek olan sihirli bir kalemin olsa ne çizerdin? Neden?', 'Ne çizeceği ve nedeni; doğru yanlış yok.'],
    ['hayvanla-konusmak', 'Bir gün hayvanlarla konuşabilsen hangisine ne sorardın? Neden?', 'Bir hayvan, bir soru ve nedeni.'],
    ['kitap-anlat', 'En son okuduğun kitabı ya da izlediğin çizgi filmi, hiç bilmeyen birine anlat.', 'Kimler var, ne oluyor, nasıl bitiyor.'],
    ['yagmur', 'Yağmur nasıl yağar? Bildiğin kadarıyla anlat.', 'Su buharlaşır, bulut olur, damlalar ağırlaşınca yağar. Eksik olabilir; anlatması önemli.'],
    ['meslek', 'Büyüyünce ne olmak istiyorsun? Neden?', 'Meslek, o meslekte ne yapıldığı ve en az bir neden.'],
    ['surpriz', 'Bir arkadaşına doğum günü sürprizi hazırlasan neler yapardın?', 'Sırayla bir plan: kimi çağırır, ne hazırlar, nasıl saklar.'],
    ['yeni-kural', 'Okulunuza yeni bir kural koyabilsen ne olurdu? Neden?', 'Kural ve kimin işine yarayacağı.'],
    ['ada', 'Issız bir adaya üç şey götürebilsen neler götürürdün? Neden?', 'Üç şey ve her biri için bir neden.'],
    ['kis-yaz', 'Kışı mı yazı mı daha çok seversin? Nedenlerini anlat.', 'Seçimi ve en az iki neden.'],
    ['robot', 'Bir robotun olsa ona hangi işleri yaptırırdın? Hangilerini yaptırmazdın?', 'Birkaç iş ve nedenleri.'],
    ['kuculmek', 'Bir sabah uyandığında bir karınca kadar küçülmüş olsan neler değişirdi?', 'En az üç değişiklik; hayal gücü serbest.'],
    ['limonata', 'Limonata nasıl yapılır? Sırayla anlat.', 'Limon sıkılır, su ve şeker eklenir, karıştırılır, soğutulur.'],
    ['okul-tanit', 'Sınıfa yeni gelen bir arkadaşına okulunu nasıl tanıtırdın?', 'Sınıf, bahçe, kantin, kurallar gibi birkaç yer ve bilgi.'],
    ['iki-resim', 'Bir kedi ile bir köpeği düşün. Aralarındaki üç farkı anlat.', 'Üç ayrı fark, her biri cümleyle.'],
    ['gorunmez', 'Bir günlüğüne görünmez olsan neler yapardın?', 'Sırayla birkaç şey ve neden.'],
    ['tatil', 'Unutamadığın bir günü anlat: neredeydin, kimler vardı, ne oldu?', 'Yer, kişiler ve olay sırasıyla.'],
    ['icat', 'İnsanların işini kolaylaştıracak bir şey icat etsen ne olurdu? Nasıl çalışırdı?', 'İcadın ne işe yaradığı ve nasıl çalıştığı.'],
  ],
  // Dinleme (2026-12-08, velinin sorusu: "başka bulamadığın tarz var mı"): kısa metin bir kez okunur, ayrıntı sorulur.
  dinle: [
    ['elif-fidan', 'Kısa bir metin okuyacağım, iyi dinle. "Elif cumartesi sabahı dedesiyle bahçeye üç fidan dikti: bir elma, bir kiraz, bir de ceviz. En çok suyu ceviz fidanına verdi, çünkü en küçüğü oydu." Elif kaç fidan dikti? En çok suyu hangisine verdi, neden?', 'Üç fidan dikti. En çok suyu ceviz fidanına verdi, çünkü en küçüğü oydu.'],
    ['kerem-ucurtma', 'Kısa bir metin okuyacağım, iyi dinle. "Kerem kırmızı uçurtmasını tepeye götürdü. Rüzgâr önce hiç esmedi, Kerem bekledi. Öğleden sonra rüzgâr çıkınca uçurtma ağaçlardan bile yükseğe çıktı." Uçurtma ne renkti? Kerem neden bekledi?', 'Kırmızıydı. Rüzgâr esmediği için bekledi; uçurtma rüzgârsız uçmaz.'],
    ['firin-simit', 'Kısa bir metin okuyacağım, iyi dinle. "Fırıncı Hasan Usta her sabah saat beşte kalkar. Önce simitleri, sonra ekmekleri pişirir. Simitleri önce pişirir, çünkü okula giden çocuklar erkenden gelir." Hasan Usta saat kaçta kalkar? Neden önce simit pişirir?', 'Saat beşte kalkar. Okula giden çocuklar erkenden geldiği için önce simit pişirir.'],
    ['kedi-yagmur', 'Kısa bir metin okuyacağım, iyi dinle. "Gri bir kedi yağmurdan kaçıp bir arabanın altına girdi. Zeynep ona bir kutu ve eski bir havlu getirdi. Kedi kutuya girince mırlamaya başladı." Kedi nereye saklanmıştı? Zeynep ona neler getirdi?', 'Arabanın altına saklanmıştı. Zeynep bir kutu ve eski bir havlu getirdi.'],
    ['kutuphane-kart', 'Kısa bir metin okuyacağım, iyi dinle. "Ali kütüphaneden iki kitap aldı: biri uzayla, öteki balinalarla ilgiliydi. Kitapları on beş gün sonra geri vermesi gerekiyordu. Ali önce balina kitabını okudu." Ali kaç kitap aldı, konuları neydi? Kaç gün sonra geri verecekti?', 'İki kitap: biri uzay, biri balinalar. On beş gün sonra geri verecekti.'],
    ['pazar-domates', 'Kısa bir metin okuyacağım, iyi dinle. "Annem pazardan iki kilo domates, bir kilo biber ve bir demet maydanoz aldı. Eve gelince torbanın yırtıldığını gördü ama hiçbir şey düşmemişti." Annem pazardan neler aldı? Eve gelince ne gördü?', 'İki kilo domates, bir kilo biber, bir demet maydanoz. Torbanın yırtıldığını gördü ama bir şey düşmemişti.'],
    ['karinca-yuva', 'Kısa bir metin okuyacağım, iyi dinle. "Karıncalar yaz boyunca yuvalarına yiyecek taşır. Kışın dışarı çıkmazlar, biriktirdiklerini yerler. Bir karınca kendi ağırlığından çok daha ağır bir şeyi taşıyabilir." Karıncalar yazın ne yapar? Kışın neden dışarı çıkmazlar?', 'Yazın yuvaya yiyecek taşırlar. Kışın soğukta dışarı çıkmaz, biriktirdiklerini yerler.'],
    ['tren-istasyon', 'Kısa bir metin okuyacağım, iyi dinle. "Tren istasyona on dakika geç geldi. Defne ile babası üçüncü vagona bindi. Defne cam kenarına oturdu, çünkü yol boyunca gölü görmek istiyordu." Tren kaç dakika geç geldi? Defne neden cam kenarına oturdu?', 'On dakika geç geldi. Defne yol boyunca gölü görmek istediği için cam kenarına oturdu.'],
    ['kardan-adam', 'Kısa bir metin okuyacağım, iyi dinle. "Çocuklar bahçede bir kardan adam yaptı. Burnuna havuç, gözlerine iki düğme koydular, boynuna yeşil bir atkı sardılar. Ertesi gün güneş çıkınca kardan adam küçüldü." Kardan adamın burnu, gözleri ve atkısı nasıldı? Ertesi gün neden küçüldü?', 'Burnu havuç, gözleri iki düğme, atkısı yeşildi. Güneş çıkınca kar eridiği için küçüldü.'],
    ['okul-gezi', 'Kısa bir metin okuyacağım, iyi dinle. "Sınıfımız perşembe günü müzeye gitti. Otobüste yirmi dört öğrenci ve iki öğretmen vardı. En çok ilgi çeken şey eski bir geminin maketiydi." Gezi hangi gündü? Otobüste kimler vardı? En çok neyi beğendiler?', 'Perşembe günü. Yirmi dört öğrenci ve iki öğretmen vardı. En çok eski bir geminin maketini beğendiler.'],
    ['ari-bal', 'Kısa bir metin okuyacağım, iyi dinle. "Arılar çiçeklerden bal özü toplar ve kovana taşır. Bir kavanoz bal için binlerce çiçeğe konmaları gerekir. Arılar çiçekten çiçeğe gezerken bitkilerin meyve vermesine de yardım eder." Arılar çiçeklerden ne toplar? Bitkilere nasıl yardım ederler?', 'Bal özü toplarlar. Çiçekten çiçeğe gezerken bitkilerin meyve vermesine yardım ederler.'],
    ['bisiklet-lastik', 'Kısa bir metin okuyacağım, iyi dinle. "Mert\'in bisikletinin arka lastiği patladı. Mert bisikleti eve kadar elinde götürdü. Akşam ablasıyla birlikte lastiği yamadılar, sabah yeniden bindi." Hangi lastik patladı? Mert bisikleti eve nasıl götürdü? Lastiği kiminle yamadı?', 'Arka lastik patladı. Bisikleti elinde götürdü. Ablasıyla birlikte yamadı.'],
    ['balikci-ag', 'Kısa bir metin okuyacağım, iyi dinle. "Balıkçı Osman sabah erkenden denize açıldı. Ağına yedi balık takıldı ama en küçük ikisini denize geri bıraktı. Büyüsünler diye böyle yaptığını söyledi." Ağa kaç balık takıldı? Osman kaçını geri bıraktı, neden?', 'Yedi balık takıldı. En küçük ikisini büyüsünler diye geri bıraktı.'],
    ['dogum-gunu', 'Kısa bir metin okuyacağım, iyi dinle. "Selin\'in doğum gününe altı arkadaşı geldi. Pasta çilekliydi. Selin hediyeler içinde en çok yapbozu sevdi ve o akşam yarısını tamamladı." Doğum gününe kaç kişi geldi? Pasta nasıldı? Selin en çok hangi hediyeyi sevdi?', 'Altı arkadaşı geldi. Pasta çilekliydi. En çok yapbozu sevdi.'],
    ['yildiz-gece', 'Kısa bir metin okuyacağım, iyi dinle. "Köyde geceleri gökyüzünde şehirdekinden çok daha fazla yıldız görünür. Çünkü şehrin ışıkları gökyüzünü aydınlatır ve sönük yıldızlar seçilmez. Yıldızlar gündüz de yerindedir ama güneş ışığı yüzünden görünmez." Köyde neden daha çok yıldız görünür? Yıldızlar gündüz nerededir?', 'Şehir ışıkları olmadığı için sönük yıldızlar da görünür. Yıldızlar gündüz de yerindedir; güneş ışığı yüzünden görünmez.'],
    ['corba-tuz', 'Kısa bir metin okuyacağım, iyi dinle. "Babam mercimek çorbası yaptı. İçine soğan, havuç ve patates koydu ama tuz atmayı unuttu. Sofrada herkes çorbasına kendi tuzunu ekledi." Çorbanın içinde neler vardı? Babam neyi unuttu?', 'Mercimek, soğan, havuç ve patates vardı. Tuz atmayı unuttu.'],
    ['kopek-top', 'Kısa bir metin okuyacağım, iyi dinle. "Karabaş adlı köpek parkta sarı bir top buldu. Topu ağzına alıp sahibine götürdü. Sahibi topu üç kez attı, Karabaş üçünde de geri getirdi." Köpeğin adı neydi? Top ne renkti? Sahibi topu kaç kez attı?', 'Adı Karabaş\'tı. Top sarıydı. Sahibi üç kez attı.'],
    ['yaprak-sonbahar', 'Kısa bir metin okuyacağım, iyi dinle. "Sonbaharda bazı ağaçların yaprakları sararır ve dökülür. Ağaç böylece kışın daha az su harcar. Çam gibi ağaçların yaprakları ise kışın da yeşil kalır." Yapraklar hangi mevsimde dökülür? Ağaca ne faydası olur? Hangi ağaç kışın da yeşil kalır?', 'Sonbaharda dökülür. Ağaç kışın daha az su harcar. Çam kışın da yeşil kalır.'],
    ['mektup-posta', 'Kısa bir metin okuyacağım, iyi dinle. "Ece, başka şehirde yaşayan kuzenine bir mektup yazdı. Zarfın içine bir de kendi çizdiği resmi koydu. Mektup dört gün sonra kuzenine ulaştı." Ece kime mektup yazdı? Zarfa başka ne koydu? Mektup kaç günde ulaştı?', 'Başka şehirde yaşayan kuzenine. Zarfa kendi çizdiği resmi koydu. Dört günde ulaştı.'],
    ['kaplumbaga-yol', 'Kısa bir metin okuyacağım, iyi dinle. "Yolun ortasında bir kaplumbağa duruyordu. Emre onu iki eliyle tutup gittiği yöndeki çimenlere bıraktı. Geldiği yöne bıraksaydı kaplumbağa yeniden yola çıkardı." Emre kaplumbağayı nereye bıraktı? Neden geldiği yöne bırakmadı?', 'Gittiği yöndeki çimenlere bıraktı. Geldiği yöne bıraksaydı yeniden yola çıkardı.'],
    ['gokkusagi', 'Kısa bir metin okuyacağım, iyi dinle. "Yağmur dinip güneş açınca gökyüzünde gökkuşağı belirdi. Gökkuşağını görmek için güneşi arkamıza almamız gerekir. Yedi rengi vardır; en üstte kırmızı durur." Gökkuşağı ne zaman belirdi? Görmek için nasıl durmalıyız? En üstteki renk hangisidir?', 'Yağmur dinip güneş açınca. Güneşi arkamıza almalıyız. En üstte kırmızı vardır.'],
    ['sinema-bilet', 'Kısa bir metin okuyacağım, iyi dinle. "Ailece sinemaya gittik. Dört bilet aldık, film saat ikide başladı. Kardeşim filmin ortasında uyuyakaldı, sonunu ona eve dönerken ben anlattım." Kaç bilet aldık? Film saat kaçta başladı? Kardeşime ne oldu?', 'Dört bilet. Film saat ikide başladı. Kardeşim filmin ortasında uyuyakaldı.'],
    ['kus-yuva', 'Kısa bir metin okuyacağım, iyi dinle. "Balkonumuzdaki saksının arkasına bir kumru yuva yaptı. Yuvada iki yumurta vardı. Yavrular çıkana kadar balkona çok az çıktık, çünkü anne kuşu korkutmak istemedik." Kuş yuvayı nereye yaptı? Kaç yumurta vardı? Balkona neden az çıktık?', 'Saksının arkasına yaptı. İki yumurta vardı. Anne kuşu korkutmamak için az çıktık.'],
    ['deniz-kabuk', 'Kısa bir metin okuyacağım, iyi dinle. "Deniz kıyısında yürürken Nil beş deniz kabuğu topladı. En büyüğünü kulağına dayayınca uğultu duydu. Kabukların üçünü anneannesine götürdü." Nil kaç kabuk topladı? En büyüğüyle ne yaptı? Kaçını anneannesine götürdü?', 'Beş kabuk topladı. En büyüğünü kulağına dayayıp uğultu duydu. Üçünü anneannesine götürdü.'],
  ],
  // Olay sıralama: karışık söylenen olayları oluş sırasına koyar ve nedenini söyler.
  sirala: [
    ['ekmek', 'Olayları karışık söyleyeceğim; sen oluş sırasına göre anlat. "Ekmek fırında pişti. Hamur yoğruldu. Buğday değirmende un oldu. Ekmek sofraya geldi."', 'Buğday un oldu, hamur yoğruldu, ekmek fırında pişti, sofraya geldi.'],
    ['fidan', 'Olayları karışık söyleyeceğim; sen oluş sırasına göre anlat. "Ağaç meyve verdi. Tohum toprağa ekildi. Fidan büyüyüp ağaç oldu. Tohum filizlendi."', 'Tohum ekildi, filizlendi, fidan büyüyüp ağaç oldu, ağaç meyve verdi.'],
    ['sabah', 'Olayları karışık söyleyeceğim; sen oluş sırasına göre anlat. "Okula vardım. Kahvaltı ettim. Uyandım. Evden çıktım."', 'Uyandım, kahvaltı ettim, evden çıktım, okula vardım.'],
    ['yagmur', 'Olayları karışık söyleyeceğim; sen oluş sırasına göre anlat. "Yerde su birikintileri oluştu. Gökyüzü bulutlandı. Yağmur yağdı. Güneş açınca birikintiler kurudu."', 'Gökyüzü bulutlandı, yağmur yağdı, su birikintileri oluştu, güneş açınca kurudu.'],
    ['mektup', 'Olayları karışık söyleyeceğim; sen oluş sırasına göre anlat. "Postacı mektubu getirdi. Mektubu zarfa koydum. Mektubu yazdım. Zarfı posta kutusuna attım."', 'Mektubu yazdım, zarfa koydum, posta kutusuna attım, postacı götürüp teslim etti.'],
    ['kelebek', 'Olayları karışık söyleyeceğim; sen oluş sırasına göre anlat. "Tırtıl koza ördü. Kelebek kozadan çıktı. Yumurtadan tırtıl çıktı. Tırtıl yaprak yiyerek büyüdü."', 'Yumurtadan tırtıl çıktı, yaprak yiyerek büyüdü, koza ördü, kozadan kelebek çıktı.'],
    ['corba', 'Olayları karışık söyleyeceğim; sen oluş sırasına göre anlat. "Çorbayı kâselere koyduk. Sebzeleri doğradık. Tencereyi ocağa koyup pişirdik. Sebzeleri yıkadık."', 'Sebzeleri yıkadık, doğradık, tencerede pişirdik, kâselere koyduk.'],
    ['dis', 'Olayları karışık söyleyeceğim; sen oluş sırasına göre anlat. "Ağzımı çalkaladım. Fırçaya macun sürdüm. Dişlerimi fırçaladım. Fırçayı yıkayıp yerine koydum."', 'Macun sürdüm, dişlerimi fırçaladım, ağzımı çalkaladım, fırçayı yıkayıp yerine koydum.'],
    ['kardan-adam', 'Olayları karışık söyleyeceğim; sen oluş sırasına göre anlat. "Kardan adam eridi. Kar yağdı. Kardan adama havuçtan burun taktık. Kartopunu yuvarlayıp büyüttük."', 'Kar yağdı, kartopunu yuvarlayıp büyüttük, havuçtan burun taktık, sonra kardan adam eridi.'],
    ['kitap', 'Olayları karışık söyleyeceğim; sen oluş sırasına göre anlat. "Kitabı kütüphaneye geri verdim. Rafları gezip bir kitap seçtim. Kitabı evde okudum. Görevli kitabı adıma kaydetti."', 'Kitabı seçtim, görevli kaydetti, evde okudum, geri verdim.'],
    ['pasta', 'Olayları karışık söyleyeceğim; sen oluş sırasına göre anlat. "Mumları üfledim. Pastayı fırından çıkardık. Pastayı kesip dağıttık. Pastanın üstüne mum diktik."', 'Pastayı fırından çıkardık, mum diktik, mumları üfledim, kesip dağıttık.'],
    ['civciv', 'Olayları karışık söyleyeceğim; sen oluş sırasına göre anlat. "Civciv büyüyüp tavuk oldu. Yumurta çatladı. Tavuk yumurtanın üstüne yattı. Civciv yumurtadan çıktı."', 'Tavuk yumurtaya yattı, yumurta çatladı, civciv çıktı, büyüyüp tavuk oldu.'],
    ['camasir', 'Olayları karışık söyleyeceğim; sen oluş sırasına göre anlat. "Çamaşırları katlayıp dolaba koyduk. Çamaşırları ipe astık. Kirli çamaşırları makineye attık. Çamaşırlar kurudu."', 'Makineye attık, ipe astık, kurudu, katlayıp dolaba koyduk.'],
    ['bisiklet', 'Olayları karışık söyleyeceğim; sen oluş sırasına göre anlat. "Dizime yara bandı yapıştırdım. Bisikletten düştüm. Dizimi suyla yıkadım. Bisiklete binip hızlandım."', 'Bisiklete bindim, düştüm, dizimi yıkadım, yara bandı yapıştırdım.'],
    ['alisveris', 'Olayları karışık söyleyeceğim; sen oluş sırasına göre anlat. "Kasada parayı ödedik. Alacaklarımızı sepete koyduk. Evde alışveriş listesi yazdık. Poşetleri eve taşıdık."', 'Liste yazdık, alacaklarımızı sepete koyduk, kasada ödedik, poşetleri eve taşıdık.'],
    ['resim', 'Olayları karışık söyleyeceğim; sen oluş sırasına göre anlat. "Resmi duvara astık. Kurşun kalemle çizdim. Boyaların kurumasını bekledim. Resmi boyadım."', 'Kalemle çizdim, boyadım, kurumasını bekledim, duvara astık.'],
    ['cay', 'Olayları karışık söyleyeceğim; sen oluş sırasına göre anlat. "Çay demlendi. Su kaynadı. Çaydanlığa su koyduk. Çayı bardaklara doldurduk."', 'Su koyduk, su kaynadı, çay demlendi, bardaklara doldurduk.'],
    ['gun', 'Olayları karışık söyleyeceğim; sen oluş sırasına göre anlat. "Yıldızlar göründü. Güneş doğdu. Güneş battı. Öğle oldu, güneş tepeye çıktı."', 'Güneş doğdu, öğle oldu, güneş battı, yıldızlar göründü.'],
    ['mac', 'Olayları karışık söyleyeceğim; sen oluş sırasına göre anlat. "Hakem bitiş düdüğünü çaldı. Takımlar sahaya çıktı. İlk gol atıldı. Oyuncular birbirini tebrik etti."', 'Takımlar sahaya çıktı, gol atıldı, hakem bitiş düdüğünü çaldı, oyuncular tebrik etti.'],
    ['ev', 'Olayları karışık söyleyeceğim; sen oluş sırasına göre anlat. "Çatı yapıldı. Temel kazıldı. Aile eve taşındı. Duvarlar örüldü."', 'Temel kazıldı, duvarlar örüldü, çatı yapıldı, aile taşındı.'],
    ['doktor', 'Olayları karışık söyleyeceğim; sen oluş sırasına göre anlat. "Doktor ilaç yazdı. Boğazım ağrımaya başladı. İlacı içince iyileştim. Doktor boğazıma baktı."', 'Boğazım ağrıdı, doktor baktı, ilaç yazdı, ilacı içince iyileştim.'],
    ['kazak', 'Olayları karışık söyleyeceğim; sen oluş sırasına göre anlat. "Yün iplik oldu. Koyunun yünü kırkıldı. Kazağı giydim. İplikten kazak örüldü."', 'Koyunun yünü kırkıldı, yün iplik oldu, kazak örüldü, kazağı giydim.'],
    ['yolculuk', 'Olayları karışık söyleyeceğim; sen oluş sırasına göre anlat. "Otobüs yola çıktı. Bavulumuzu hazırladık. Dedemlerin evine vardık. Otobüs bileti aldık."', 'Bavulu hazırladık, bilet aldık, otobüs yola çıktı, dedemlerin evine vardık.'],
    ['bal', 'Olayları karışık söyleyeceğim; sen oluş sırasına göre anlat. "Balı kavanoza koyduk. Arı çiçeğe kondu. Arıcı peteği kovandan aldı. Arı bal özünü kovana taşıdı."', 'Arı çiçeğe kondu, bal özünü kovana taşıdı, arıcı peteği aldı, balı kavanoza koyduk.'],
  ],
  // Deyim ve duygu: bir deyimin anlamını kendi sözleriyle açıklar ya da bir durumda kişinin ne hissettiğini söyler.
  deyim: [
    ['kulak-kabartmak', '"Kulak kabartmak" ne demektir? Bir cümle içinde kullan.', 'Belli etmeden dikkatle dinlemek. Örnek: "Yan odadaki konuşmaya kulak kabarttım."'],
    ['goz-atmak', '"Göz atmak" ne demektir? Bir cümle içinde kullan.', 'Kısaca, çabucak bakmak. Örnek: "Ödevime bir göz atar mısın?"'],
    ['etekleri-zil', '"Etekleri zil çalmak" ne demektir? Sen en son ne zaman böyle oldun?', 'Çok sevinmek. Kendi yaşadığı sevinçli bir anı anlatır.'],
    ['burnu-havada', '"Burnu havada" biri nasıl davranır?', 'Kendini beğenir, başkalarını küçük görür.'],
    ['pabucu-dama', '"Pabucu dama atılmak" ne demektir? Bir örnek ver.', 'Yerine başkası sevilince gözden düşmek. Örnek: yeni oyuncak gelince eskisinin unutulması.'],
    ['kulagi-delik', '"Kulağı delik" biri nasıl biridir?', 'Olan biteni herkesten önce duyan kişidir.'],
    ['dort-gozle', '"Dört gözle beklemek" ne demektir? Sen neyi dört gözle beklersin?', 'Çok isteyerek, sabırsızlıkla beklemek. Kendi beklediği bir şeyi söyler.'],
    ['ipe-un', '"İpe un sermek" ne demektir? Bir örnek ver.', 'Bir işi yapmamak için bahane bulmak. Örnek: odasını toplamamak için hep başka iş çıkarmak.'],
    ['agzi-kulak', '"Ağzı kulaklarına varmak" ne demektir?', 'Çok sevindiği için yüzünün kocaman gülmesi.'],
    ['kafa-patlat', '"Kafa patlatmak" ne demektir? Sen neye kafa patlattın?', 'Bir şeyi çözmek için çok düşünmek. Kendi uğraştığı bir soruyu ya da işi anlatır.'],
    ['el-ele', '"El ele vermek" ne demektir? Bir örnek ver.', 'Bir işi birlikte, yardımlaşarak yapmak. Örnek: sınıfça el ele verip bahçeyi temizlemek.'],
    ['goz-kulak', '"Göz kulak olmak" ne demektir? Sen kime ya da neye göz kulak oldun?', 'Birini ya da bir şeyi korumak, ona dikkat etmek. Kendi örneğini verir (kardeşi, çiçek, evcil hayvan).'],
    ['kulak-asmamak', '"Kulak asmamak" ne demektir? Bir cümle içinde kullan.', 'Söyleneni önemsememek, dinlememek. Örnek: "Uyarılara kulak asmadı, üşüttü."'],
    ['dilinin-ucunda', '"Dilimin ucunda" dediğimizde ne anlatmak isteriz?', 'Bildiğimiz bir şeyi o an hatırlayamadığımızı, söylemek üzere olduğumuzu.'],
    ['oyuncak-kirildi', 'Arkadaşının en sevdiği oyuncağı kırıldı ve gözleri doldu. Sence ne hissediyor? Sen yanında olsan ne yapardın?', 'Üzgün olduğunu söyler; teselli etmek, onarmayı denemek, kendi oyuncağını paylaşmak gibi bir davranış anlatır.'],
    ['yeni-ogrenci', 'Sınıfa yeni bir öğrenci geldi, teneffüste tek başına duruyor. Sence ne hissediyor? Sen ne yapardın?', 'Çekingen ya da yalnız hissettiğini söyler; yanına gitmek, oyuna çağırmak gibi bir davranış anlatır.'],
    ['yarisma-kaybetti', 'Bir çocuk çok çalıştığı yarışmayı kazanamadı. Sence ne hissediyor? Ona ne söylerdin?', 'Üzgün ya da kırgın olduğunu söyler; çabasını öven, yeniden denemeye yüreklendiren bir söz söyler.'],
    ['surpriz', 'Okuldan geldin, masanın üstünde senin için hazırlanmış bir sürpriz var. Ne hissedersin? Nasıl belli olur?', 'Şaşkınlık ve sevinç. Yüzünden, sesinden, davranışından nasıl anlaşılacağını anlatır.'],
    ['sirasini-aldi', 'Kaydırakta sıranı beklerken biri önüne geçti. Ne hissedersin? Ne yaparsın?', 'Kızgınlık ya da haksızlık duygusu. Sakin kalıp sırayı hatırlatmak, gerekirse bir büyüğe söylemek gibi bir çözüm anlatır.'],
    ['kardes-agliyor', 'Küçük bir çocuk markette annesini bulamıyor ve ağlıyor. Sence ne hissediyor? Sen ne yapardın?', 'Korktuğunu söyler; yanında kalmak, bir görevliye ya da kendi büyüğüne haber vermek gibi bir davranış anlatır.'],
    ['yanlis-anlasilma', 'Arkadaşın, yapmadığın bir şeyi senin yaptığını sanıyor ve sana küsmüş. Ne hissedersin? Ne yaparsın?', 'Üzüntü ya da haksızlık duygusu. Sakin bir şekilde konuşup olanı anlatmayı önerir.'],
    ['sahne', 'Bir çocuk birazdan sahneye çıkıp şiir okuyacak; elleri terliyor. Sence ne hissediyor? Ona ne önerirdin?', 'Heyecanlı ya da gergin olduğunu söyler; derin nefes almak, bildiğini hatırlamak gibi bir öneri verir.'],
    ['yardim-etti', 'Yaşlı bir komşunun poşetlerini taşımasına yardım ettin, sana teşekkür etti. Ne hissedersin? Neden?', 'Mutluluk, gurur. Birine yararlı olmanın iyi hissettirdiğini kendi sözleriyle anlatır.'],
    ['odunc-kalem', 'Arkadaşın ödünç aldığı kalemini kaybetmiş ve sana söylemeye çekiniyor. Sence ne hissediyor? Sen ona ne derdin?', 'Mahcup ya da kaygılı olduğunu söyler; "olabilir, birlikte arayalım" gibi rahatlatan bir cevap verir.'],
  ],
  // Genel bilgi (prova, 2026-12-18): tek ve kısa cevabı olan, 1-3. sınıf çocuğunun günlük hayattan ve okuldan bildiği
  // sorular. Bilinen zekâ ölçeklerinin bilgi sorularına benzeyenler (haftanın günleri, mevsimler, yönler) bilerek yok.
  bilgi: [
    ['baskent', 'Türkiye\'nin başkenti neresidir?', 'Ankara.'],
    ['bayrak', 'Türk bayrağında hangi iki şekil vardır?', 'Ay (hilal) ve yıldız.'],
    ['bal', 'Bal yapan böcek hangisidir?', 'Arı.'],
    ['ucgen', 'Bir üçgenin kaç kenarı vardır?', 'Üç.'],
    ['buz', 'Su çok soğuyunca neye dönüşür?', 'Buza; donar.'],
    ['solungac', 'Balıklar suyun içinde neyle nefes alır?', 'Solungaçlarıyla.'],
    ['gokkusagi', 'Gökkuşağını ne zaman görürüz?', 'Yağmur yağarken ya da yağmurdan hemen sonra güneş açınca.'],
    ['penguen', 'Penguenler nasıl bir yerde yaşar?', 'Soğuk, buzlu yerlerde.'],
    ['kok', 'Bitkiler suyu topraktan hangi bölümleriyle alır?', 'Kökleriyle.'],
    ['gezegen', 'Üzerinde yaşadığımız gezegenin adı nedir?', 'Dünya.'],
    ['kalp', 'Vücudumuzda kanı pompalayan organ hangisidir?', 'Kalp.'],
    ['itfaiye', 'Yangını söndüren görevlilere ne denir?', 'İtfaiyeci.'],
    ['akrep-yelkovan', 'Saatin kısa kolu neyi gösterir?', 'Saati; uzun kol dakikayı gösterir.'],
    ['kirmizi-isik', 'Trafik ışığında hangi renk "dur" demektir?', 'Kırmızı.'],
    ['horguc', 'Devenin sırtındaki çıkıntıya ne denir?', 'Hörgüç.'],
    ['koza', 'Tırtılın kelebek olmadan önce içine girdiği örtüye ne denir?', 'Koza.'],
    ['alfabe', 'Alfabemizde kaç harf vardır?', 'Yirmi dokuz.'],
    ['ataturk', 'Türkiye Cumhuriyeti\'ni kim kurdu?', 'Mustafa Kemal Atatürk.'],
    ['yirmi-uc-nisan', '23 Nisan\'da hangi bayramı kutlarız?', 'Ulusal Egemenlik ve Çocuk Bayramı.'],
    ['pusula', 'Yönümüzü bulmak için kullandığımız ibreli araca ne denir?', 'Pusula.'],
    ['istanbul', 'Türkiye\'nin en kalabalık şehri hangisidir?', 'İstanbul.'],
    ['agac-kabugu', 'Ağaçların gövdesini saran sert dış tabakaya ne denir?', 'Kabuk.'],
    ['miknatis', 'Mıknatıs nasıl eşyaları çeker?', 'Demirden yapılmış eşyaları: ataş, çivi, toplu iğne.'],
    ['kis-uykusu', 'Kış uykusuna yatan bir hayvan söyle.', 'Ayı, kirpi, yarasa ya da sincap.'],
    ['deniz-suyu', 'Deniz suyunun tadı nasıldır?', 'Tuzludur.'],
    ['yazar', 'Kitap yazan kişiye ne denir?', 'Yazar.'],
    ['ilk-harf', 'Alfabemizin ilk harfi hangisidir?', 'A.'],
    ['yaprak-dokumu', 'Ağaçların yaprakları en çok hangi mevsimde dökülür?', 'Sonbaharda.'],
  ],
  // Karışık kelimelerden cümle (prova, 2026-12-18): kelimeler karışık okunur, çocuk anlamlı bir cümle kurar.
  cumle: [
    ['ali-okul', 'Şu kelimelerle bir cümle kur: okula … Ali … gitti … sabah', 'Ali sabah okula gitti.'],
    ['kedi-sut', 'Şu kelimelerle bir cümle kur: sütü … kedi … içti … tabaktaki', 'Kedi tabaktaki sütü içti.'],
    ['kar', 'Şu kelimelerle bir cümle kur: yağıyor … dışarıda … kar … bugün', 'Bugün dışarıda kar yağıyor.'],
    ['iki-kitap', 'Şu kelimelerle bir cümle kur: kitap … kütüphaneden … aldım … iki', 'Kütüphaneden iki kitap aldım.'],
    ['cicek-sulama', 'Şu kelimelerle bir cümle kur: çiçekleri … annem … suladı … balkondaki', 'Annem balkondaki çiçekleri suladı.'],
    ['ucurtma', 'Şu kelimelerle bir cümle kur: uçurtma … gökyüzünde … kırmızı … uçuyor … bir', 'Gökyüzünde kırmızı bir uçurtma uçuyor.'],
    ['dis-fircala', 'Şu kelimelerle bir cümle kur: dişlerimi … yatmadan … fırçalarım … önce', 'Yatmadan önce dişlerimi fırçalarım.'],
    ['bahcede-top', 'Şu kelimelerle bir cümle kur: top … bahçede … çocuklar … oynuyor', 'Çocuklar bahçede top oynuyor.'],
    ['dedem-balik', 'Şu kelimelerle bir cümle kur: pişirdi … dedem … balık … akşam', 'Dedem akşam balık pişirdi.'],
    ['kopek-park', 'Şu kelimelerle bir cümle kur: köpeğimiz … seviyor … koşmayı … parkta', 'Köpeğimiz parkta koşmayı seviyor.'],
    ['otobus-gec', 'Şu kelimelerle bir cümle kur: geç … otobüs … kaldı … bugün', 'Otobüs bugün geç kaldı.'],
    ['resim-duvar', 'Şu kelimelerle bir cümle kur: resmi … duvara … astık … çizdiğim', 'Çizdiğim resmi duvara astık.'],
    ['yildizlar', 'Şu kelimelerle bir cümle kur: yıldızlar … gece … parlıyor … gökyüzünde', 'Gece gökyüzünde yıldızlar parlıyor.'],
    ['kardes-uyku', 'Şu kelimelerle bir cümle kur: kardeşim … uyudu … erkenden … dün', 'Kardeşim dün erkenden uyudu.'],
    ['sepet-elma', 'Şu kelimelerle bir cümle kur: elma … ağaçtan … topladık … sepet … bir', 'Ağaçtan bir sepet elma topladık.'],
    ['masal', 'Şu kelimelerle bir cümle kur: öğretmenimiz … masal … bize … okudu … bir', 'Öğretmenimiz bize bir masal okudu.'],
    ['lastik', 'Şu kelimelerle bir cümle kur: bisikletimin … patladı … lastiği … yolda', 'Bisikletimin lastiği yolda patladı.'],
    ['kus-yuva', 'Şu kelimelerle bir cümle kur: kuşlar … yuva … ağaca … yaptı', 'Kuşlar ağaca yuva yaptı.'],
    ['denizde', 'Şu kelimelerle bir cümle kur: yüzdük … denizde … yazın … her gün', 'Yazın her gün denizde yüzdük.'],
    ['sicak-corba', 'Şu kelimelerle bir cümle kur: çorba … sıcak … kışın … içeriz', 'Kışın sıcak çorba içeriz.'],
    ['anahtar', 'Şu kelimelerle bir cümle kur: anahtarını … babam … evde … unuttu', 'Babam anahtarını evde unuttu.'],
    ['uc-yavru', 'Şu kelimelerle bir cümle kur: kedinin … var … yavrusu … üç', 'Kedinin üç yavrusu var.'],
    ['tren', 'Şu kelimelerle bir cümle kur: tren … istasyona … yaklaşıyor … yavaşça', 'Tren istasyona yavaşça yaklaşıyor.'],
    ['taze-domates', 'Şu kelimelerle bir cümle kur: pazardan … aldık … domates … taze', 'Pazardan taze domates aldık.'],
    ['hediye', 'Şu kelimelerle bir cümle kur: arkadaşıma … hediye … bir … hazırladım', 'Arkadaşıma bir hediye hazırladım.'],
    ['ruzgar', 'Şu kelimelerle bir cümle kur: rüzgâr … yaprakları … savurdu … kuru', 'Rüzgâr kuru yaprakları savurdu.'],
  ],
  // Eş ve zıt anlam (2026-12-26): bu yılın mülakat hazırlık videolarında ayrı ayrı işlenen iki tür; kelimeler 1-3. sınıf düzeyi.
  zit: [
    ['zit-sicak', '"Sıcak" kelimesinin zıt anlamlısı nedir?', 'Soğuk.'],
    ['zit-uzun', '"Uzun" kelimesinin zıt anlamlısı nedir?', 'Kısa.'],
    ['zit-erken', '"Erken" kelimesinin zıt anlamlısı nedir?', 'Geç.'],
    ['zit-agir', '"Ağır" kelimesinin zıt anlamlısı nedir?', 'Hafif.'],
    ['zit-dolu', '"Dolu" kelimesinin zıt anlamlısı nedir?', 'Boş.'],
    ['zit-temiz', '"Temiz" kelimesinin zıt anlamlısı nedir?', 'Kirli (pis).'],
    ['zit-hizli', '"Hızlı" kelimesinin zıt anlamlısı nedir?', 'Yavaş.'],
    ['zit-yukari', '"Yukarı" kelimesinin zıt anlamlısı nedir?', 'Aşağı.'],
    ['zit-islak', '"Islak" kelimesinin zıt anlamlısı nedir?', 'Kuru.'],
    ['zit-genis', '"Geniş" kelimesinin zıt anlamlısı nedir?', 'Dar.'],
    ['zit-kalin', '"Kalın" kelimesinin zıt anlamlısı nedir?', 'İnce.'],
    ['zit-zor', '"Zor" kelimesinin zıt anlamlısı nedir?', 'Kolay.'],
    ['zit-eski', '"Eski" kelimesinin zıt anlamlısı nedir?', 'Yeni.'],
    ['zit-cesur', '"Cesur" kelimesinin zıt anlamlısı nedir?', 'Korkak.'],
    ['zit-comert', '"Cömert" kelimesinin zıt anlamlısı nedir?', 'Cimri.'],
    ['zit-uzak', '"Uzak" kelimesinin zıt anlamlısı nedir?', 'Yakın.'],
    ['es-okul', '"Okul" kelimesiyle aynı anlama gelen başka bir kelime söyle.', 'Mektep.'],
    ['es-cevap', '"Cevap" kelimesiyle aynı anlama gelen başka bir kelime söyle.', 'Yanıt.'],
    ['es-siyah', '"Siyah" kelimesiyle aynı anlama gelen başka bir kelime söyle.', 'Kara.'],
    ['es-beyaz', '"Beyaz" kelimesiyle aynı anlama gelen başka bir kelime söyle.', 'Ak.'],
    ['es-hediye', '"Hediye" kelimesiyle aynı anlama gelen başka bir kelime söyle.', 'Armağan.'],
    ['es-doktor', '"Doktor" kelimesiyle aynı anlama gelen başka bir kelime söyle.', 'Hekim.'],
    ['es-misafir', '"Misafir" kelimesiyle aynı anlama gelen başka bir kelime söyle.', 'Konuk.'],
    ['es-yil', '"Yıl" kelimesiyle aynı anlama gelen başka bir kelime söyle.', 'Sene.'],
    ['es-kelime', '"Kelime" kelimesiyle aynı anlama gelen başka bir kelime söyle.', 'Sözcük.'],
    ['es-yasli', '"Yaşlı" kelimesiyle aynı anlama gelen başka bir kelime söyle.', 'İhtiyar.'],
    ['es-zengin', '"Zengin" kelimesiyle aynı anlama gelen başka bir kelime söyle.', 'Varlıklı (varsıl).'],
    ['es-kalp', '"Kalp" kelimesiyle aynı anlama gelen başka bir kelime söyle.', 'Yürek.'],
    ['es-ruzgar', '"Rüzgâr" kelimesiyle aynı anlama gelen başka bir kelime söyle.', 'Yel.'],
    ['es-hikaye', '"Hikâye" kelimesiyle aynı anlama gelen başka bir kelime söyle.', 'Öykü.'],
  ],
  // Karışık hecelerden kelime (2026-12-26): heceler karışık sırayla okunur; cevapta kelime ve doğru hece sırası durur.
  hece: [
    ['kelebek', 'Şu heceleri birleştir, hangi kelime oluyor: bek … ke … le', 'kelebek (ke-le-bek)'],
    ['pencere', 'Şu heceleri birleştir, hangi kelime oluyor: re … pen … ce', 'pencere (pen-ce-re)'],
    ['tebesir', 'Şu heceleri birleştir, hangi kelime oluyor: be … şir … te', 'tebeşir (te-be-şir)'],
    ['karinca', 'Şu heceleri birleştir, hangi kelime oluyor: ca … ka … rın', 'karınca (ka-rın-ca)'],
    ['portakal', 'Şu heceleri birleştir, hangi kelime oluyor: ta … kal … por', 'portakal (por-ta-kal)'],
    ['merdiven', 'Şu heceleri birleştir, hangi kelime oluyor: ven … mer … di', 'merdiven (mer-di-ven)'],
    ['bisiklet', 'Şu heceleri birleştir, hangi kelime oluyor: sik … let … bi', 'bisiklet (bi-sik-let)'],
    ['ogretmen', 'Şu heceleri birleştir, hangi kelime oluyor: men … öğ … ret', 'öğretmen (öğ-ret-men)'],
    ['domates', 'Şu heceleri birleştir, hangi kelime oluyor: ma … tes … do', 'domates (do-ma-tes)'],
    ['ucurtma', 'Şu heceleri birleştir, hangi kelime oluyor: çurt … ma … u', 'uçurtma (u-çurt-ma)'],
    ['dondurma', 'Şu heceleri birleştir, hangi kelime oluyor: ma … don … dur', 'dondurma (don-dur-ma)'],
    ['cekirge', 'Şu heceleri birleştir, hangi kelime oluyor: kir … ge … çe', 'çekirge (çe-kir-ge)'],
    ['zurafa', 'Şu heceleri birleştir, hangi kelime oluyor: fa … zü … ra', 'zürafa (zü-ra-fa)'],
    ['papatya', 'Şu heceleri birleştir, hangi kelime oluyor: pat … ya … pa', 'papatya (pa-pat-ya)'],
    ['semsiye', 'Şu heceleri birleştir, hangi kelime oluyor: ye … şem … si', 'şemsiye (şem-si-ye)'],
    ['hastane', 'Şu heceleri birleştir, hangi kelime oluyor: ta … ne … has', 'hastane (has-ta-ne)'],
    ['oyuncak', 'Şu heceleri birleştir, hangi kelime oluyor: cak … o … yun', 'oyuncak (o-yun-cak)'],
    ['yumurta', 'Şu heceleri birleştir, hangi kelime oluyor: mur … ta … yu', 'yumurta (yu-mur-ta)'],
    ['kardelen', 'Şu heceleri birleştir, hangi kelime oluyor: len … kar … de', 'kardelen (kar-de-len)'],
    ['fotograf', 'Şu heceleri birleştir, hangi kelime oluyor: toğ … raf … fo', 'fotoğraf (fo-toğ-raf)'],
    ['cikolata', 'Şu heceleri birleştir, hangi kelime oluyor: la … çi … ta … ko', 'çikolata (çi-ko-la-ta)'],
    ['helikopter', 'Şu heceleri birleştir, hangi kelime oluyor: kop … he … ter … li', 'helikopter (he-li-kop-ter)'],
    ['kutuphane', 'Şu heceleri birleştir, hangi kelime oluyor: ha … kü … ne … tüp', 'kütüphane (kü-tüp-ha-ne)'],
    ['televizyon', 'Şu heceleri birleştir, hangi kelime oluyor: viz … te … yon … le', 'televizyon (te-le-viz-yon)'],
    ['kaplumbaga', 'Şu heceleri birleştir, hangi kelime oluyor: ba … kap … ğa … lum', 'kaplumbağa (kap-lum-ba-ğa)'],
    ['salatalik', 'Şu heceleri birleştir, hangi kelime oluyor: ta … sa … lık … la', 'salatalık (sa-la-ta-lık)'],
    ['ayakkabi', 'Şu heceleri birleştir, hangi kelime oluyor: ka … a … bı … yak', 'ayakkabı (a-yak-ka-bı)'],
    ['bilgisayar', 'Şu heceleri birleştir, hangi kelime oluyor: sa … bil … yar … gi', 'bilgisayar (bil-gi-sa-yar)'],
    ['limonata', 'Şu heceleri birleştir, hangi kelime oluyor: na … li … ta … mo', 'limonata (li-mo-na-ta)'],
    ['gokkusagi', 'Şu heceleri birleştir, hangi kelime oluyor: şa … gök … ğı … ku', 'gökkuşağı (gök-ku-şa-ğı)'],
  ],
};
// Görsel ilişki (prova, 2026-12-26): [üstteki resim, onunla ilgili olan, ilgisiz üç resim]. Çiftler bize aittir; şıklar
// üsttekiyle ilgisi olmayan resimlerden seçildi (tek doğru kalsın diye). Yalnızca eski telefonlarda da görünen emojiler.
const ORAL_PAIRS = [
  ['🐝', '🍯', '🥛', '🥚', '🧀'], ['🐔', '🥚', '🍯', '🧶', '🍎'], ['🐄', '🥛', '🥚', '🍯', '🍇'], ['🌧️', '☂️', '🕶️', '🧤', '👒'],
  ['☀️', '🕶️', '☂️', '🧣', '🧤'], ['❄️', '⛄', '🌵', '🌴', '🌻'], ['🔑', '🔒', '📚', '⚽', '🥄'], ['✏️', '📓', '🥄', '🔨', '⚽'],
  ['🦶', '👟', '🧤', '🎩', '👓'], ['✋', '🧤', '👟', '🎩', '🧦'], ['👀', '👓', '🧤', '👟', '🎧'], ['👂', '🎧', '👓', '🧤', '👟'],
  ['🐟', '🎣', '🏀', '🎨', '🎻'], ['🕷️', '🕸️', '🍯', '🥚', '🌰'], ['🐒', '🍌', '🥕', '🦴', '🧀'], ['🐰', '🥕', '🍌', '🦴', '🐟'],
  ['🐶', '🦴', '🥕', '🍌', '🌰'], ['🐭', '🧀', '🦴', '🍌', '🥕'], ['🐿️', '🌰', '🦴', '🧀', '🐟'], ['🚗', '⛽', '⚓', '🛤️', '🎈'],
  ['🚂', '🛤️', '⚓', '🌊', '☁️'], ['⛵', '⚓', '🛤️', '⛽', '🚦'], ['📬', '✉️', '🔑', '🥄', '✂️'], ['🎻', '🎵', '🎨', '⚽', '📖'],
  ['🖌️', '🎨', '🎵', '⚽', '🔔'], ['⚽', '🥅', '🎨', '🎣', '🎵'], ['🍞', '🌾', '🍇', '🌵', '🍄'], ['🍎', '🌳', '🌵', '🌾', '🌷'],
  ['🔥', '🚒', '🚜', '🚲', '⛵'], ['🤒', '🌡️', '🔨', '📏', '🔔'], ['🌙', '🛏️', '🍽️', '🎒', '⚽'], ['🍽️', '🥄', '✂️', '🔑', '✏️'],
  ['✂️', '📄', '🥣', '🔔', '🧱'], ['🧱', '🏠', '🚗', '⛵', '🎈'], ['🎒', '🏫', '⛱️', '🎡', '🏥'], ['🚿', '🧼', '🧀', '🔨', '📏'],
  ['🌷', '💧', '🔥', '⚡', '🧲'], ['🧲', '📎', '📄', '🧶', '🍃'], ['🦋', '🐛', '🐟', '🐢', '🐌'], ['📷', '🖼️', '🎵', '🥄', '🔔'],
  ['🔦', '🔋', '💧', '🧶', '🍃'], ['🎂', '🕯️', '🔦', '🔨', '🧲'], ['🏥', '🚑', '🚜', '🚲', '⛵'], ['🧵', '👕', '🥄', '🔔', '📏'],
];
// Resim sıralama (prova, 2026-12-18): [anahtar, olayın dört adımı oluş sırasıyla]. Ekranda karışık durur, çocuk sırayla dokunur.
const ORAL_STORY = [
  ['ekmek', ['🌾 Buğday un oldu', '🥣 Hamur yoğruldu', '🔥 Ekmek fırında pişti', '🍞 Ekmek sofraya geldi']],
  ['fidan', ['🌰 Tohum toprağa ekildi', '🌱 Tohum filizlendi', '🌳 Fidan ağaç oldu', '🍎 Ağaç meyve verdi']],
  ['sabah', ['⏰ Uyandım', '🥐 Kahvaltı ettim', '🚪 Evden çıktım', '🏫 Okula vardım']],
  ['yagmur', ['☁️ Gökyüzü bulutlandı', '🌧️ Yağmur yağdı', '💧 Su birikintileri oluştu', '☀️ Güneş açtı, yer kurudu']],
  ['mektup', ['✏️ Mektubu yazdım', '✉️ Zarfa koydum', '📮 Posta kutusuna attım', '🚲 Postacı mektubu götürdü']],
  ['kelebek', ['🥚 Yumurtadan tırtıl çıktı', '🐛 Tırtıl yiyip büyüdü', '🧶 Tırtıl koza ördü', '🦋 Kozadan kelebek çıktı']],
  ['corba', ['🚿 Sebzeleri yıkadık', '🔪 Sebzeleri doğradık', '🍲 Tencerede pişirdik', '🥄 Kâselere koyduk']],
  ['dis', ['🧴 Fırçaya macun sürdüm', '😁 Dişlerimi fırçaladım', '💦 Ağzımı çalkaladım', '🧼 Fırçayı yıkayıp kaldırdım']],
  ['kardan-adam', ['❄️ Kar yağdı', '⚪ Kartopunu büyüttük', '🥕 Havuçtan burun taktık', '☀️ Kardan adam eridi']],
  ['kitap', ['📚 Raftan bir kitap seçtim', '🖊️ Görevli adıma kaydetti', '📖 Kitabı evde okudum', '↩️ Kitabı geri verdim']],
  ['pasta', ['🎂 Pasta fırından çıktı', '🕯️ Üstüne mum diktik', '🌬️ Mumları üfledim', '🍰 Pastayı kesip dağıttık']],
  ['civciv', ['🐔 Tavuk yumurtaya yattı', '🥚 Yumurta çatladı', '🐣 Civciv dışarı çıktı', '🐓 Civciv büyüyüp tavuk oldu']],
  ['camasir', ['🧺 Kirlileri makineye attık', '🧦 Çamaşırları ipe astık', '🌤️ Çamaşırlar kurudu', '👕 Katlayıp dolaba koyduk']],
  ['bisiklet', ['🚲 Bisiklete binip hızlandım', '💥 Bisikletten düştüm', '💧 Dizimi suyla yıkadım', '🩹 Yara bandı yapıştırdım']],
  ['alisveris', ['📝 Alışveriş listesi yazdık', '🛒 Alacakları sepete koyduk', '💳 Kasada ödedik', '🏠 Poşetleri eve taşıdık']],
  ['resim', ['✏️ Kalemle çizdim', '🎨 Resmi boyadım', '⏳ Kurumasını bekledim', '📌 Resmi duvara astık']],
  ['cay', ['🚰 Çaydanlığa su koyduk', '♨️ Su kaynadı', '🍵 Çay demlendi', '☕ Bardaklara doldurduk']],
  ['gun', ['🌅 Güneş doğdu', '🌞 Öğle oldu', '🌇 Güneş battı', '✨ Yıldızlar göründü']],
  ['mac', ['👟 Takımlar sahaya çıktı', '⚽ İlk gol atıldı', '📣 Bitiş düdüğü çaldı', '🤝 Oyuncular tokalaştı']],
  ['ev', ['⛏️ Temel kazıldı', '🧱 Duvarlar örüldü', '🏠 Çatı yapıldı', '📦 Aile eve taşındı']],
  ['doktor', ['🤒 Boğazım ağrıdı', '👀 Doktor boğazıma baktı', '📋 Doktor ilaç yazdı', '🙂 İlacı içip iyileştim']],
  ['kazak', ['🐑 Koyunun yünü kırkıldı', '🧵 Yün iplik oldu', '🧶 İplikten kazak örüldü', '🧥 Kazağı giydim']],
  ['yolculuk', ['🧳 Bavulu hazırladık', '🎫 Bilet aldık', '🚌 Otobüs yola çıktı', '🏡 Dedemlere vardık']],
  ['bal', ['🌼 Arı çiçeğe kondu', '🐝 Bal özünü kovana taşıdı', '🧤 Arıcı peteği aldı', '🍯 Balı kavanoza koyduk']],
];
// Kelime tekrarı için birbirine bağlı olmayan, kolay söylenen kelimeler.
const ORAL_WORDS = ['masa', 'bulut', 'kalem', 'kedi', 'ekmek', 'deniz', 'saat', 'çiçek', 'kapı', 'elma', 'yıldız', 'araba', 'tavşan', 'defter', 'köprü',
  'balon', 'çorap', 'ırmak', 'tabak', 'kuş', 'limon', 'halı', 'gemi', 'kaşık', 'orman', 'şapka', 'pencere', 'top', 'arı', 'fener'];

// Dizi sorusunun başlangıç uzunluğu sınıfa göre; sonra son denemeye göre: doğruysa bir uzar, olmadıysa bir kısalır.
function oralLevel(kind, grade, rows) {
  const k = ORAL_KINDS[kind];
  const last = (rows || []).find((r) => r.kind === kind && r.level);
  const base = k.start[Math.min(3, Math.max(1, grade || 3)) - 1];
  if (!last) return base;
  return Math.min(k.max, Math.max(k.min || 2, last.level + (last.rating === 2 ? 1 : last.rating === 0 ? -1 : 0)));
}
const oralGrade = (grade) => Math.min(3, Math.max(1, grade || 3)) - 1;
const oralShuffle = (list, rnd = Math.random) => {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
/* Ekran görevleri (prova): üreteçler. Hepsi her seferinde yeniden üretilir; ezberlenecek soru yoktur. */
// Şifre: anahtar (şekil → sırası + 1 sayısı) ve n şekillik sıra; aynı şekil art arda gelmez.
function oralCode(size, n, rnd = Math.random) {
  const key = oralShuffle(ORAL_SHAPES, rnd).slice(0, size), seq = [];
  while (seq.length < n) { const d = Math.floor(rnd() * size); if (d !== seq[seq.length - 1]) seq.push(d); }
  return { key, seq };
}
// Tanıma: level şekil gösterilir; sonra iki katı şekil içinden onlar seçilir. Şekil kimliği 'şekil:renk'.
function oralRecall(level, rnd = Math.random) {
  const all = oralShuffle(ORAL_SHAPES.flatMap((s) => Object.keys(ORAL_COLORS).map((c) => `${s}:${c}`)), rnd);
  return { targets: all.slice(0, level), grid: oralShuffle(all.slice(0, level * 2), rnd) };
}
// Renk-kelime: [yazının sırası, mürekkebin sırası]. Dört denemenin üçünde yazı ile renk farklıdır; aynı renk art arda gelmez.
function oralStroop(n, rnd = Math.random) {
  const out = [], k = ORAL_INKS.length;
  while (out.length < n) {
    const ink = Math.floor(rnd() * k);
    if (out.length && ink === out[out.length - 1][1]) continue;
    const word = out.length % 4 === 3 ? ink : (ink + 1 + Math.floor(rnd() * (k - 1))) % k;
    out.push([word, ink]);
  }
  return out;
}
// Labirent: n × n, her hücreden her hücreye tek yol (derinlik öncelikli kazma). right[i]: i ile sağındaki arası açık;
// down[i]: i ile altındaki arası açık. Giriş sol üst (0), çıkış sağ alt (n*n - 1).
function oralMaze(n, rnd = Math.random) {
  const right = Array(n * n).fill(false), down = Array(n * n).fill(false), seen = Array(n * n).fill(false), stack = [0];
  seen[0] = true;
  while (stack.length) {
    const cur = stack[stack.length - 1], r = Math.floor(cur / n), c = cur % n;
    const next = [c > 0 && cur - 1, c < n - 1 && cur + 1, r > 0 && cur - n, r < n - 1 && cur + n].filter((x) => x !== false && !seen[x]);
    if (!next.length) { stack.pop(); continue; }
    const to = next[Math.floor(rnd() * next.length)];
    if (to === cur + 1) right[cur] = true; else if (to === cur - 1) right[to] = true; else if (to === cur + n) down[cur] = true; else down[to] = true;
    seen[to] = true;
    stack.push(to);
  }
  return { n, right, down };
}
function oralMazeOpen(m, a, b) {
  const lo = Math.min(a, b), d = Math.abs(a - b);
  if (a < 0 || b < 0 || Math.max(a, b) >= m.n * m.n) return false;
  return d === 1 ? lo % m.n !== m.n - 1 && m.right[lo] : d === m.n ? m.down[lo] : false;
}
// Girişten çıkışa kaç adım (yol yoksa -1): test için.
function oralMazeSteps(m) {
  const dist = Array(m.n * m.n).fill(-1), queue = [0];
  dist[0] = 0;
  for (const cur of queue) for (const to of [cur - 1, cur + 1, cur - m.n, cur + m.n]) {
    if (oralMazeOpen(m, cur, to) && dist[to] < 0) { dist[to] = dist[cur] + 1; queue.push(to); }
  }
  return dist[m.n * m.n - 1];
}
/* 2026-12-26: yeni ekran görevlerinin üreteçleri. */
// Konum hafızası: 4 × 4 karede level hücrede yıldız durur.
function oralSpots(level, rnd = Math.random) {
  return { size: 4, cells: oralShuffle(Array.from({ length: 16 }, (_, i) => i), rnd).slice(0, level).sort((a, b) => a - b) };
}
// Ayna görüntüsü: size × size karede boyalı hücreler ('1' boyalı). Dört şık: aynadaki görüntü (doğru), şeklin kendisi,
// baş aşağı hali, yarım tur dönmüş hali; dördü birbirinden farklıdır. n deneme döner.
function oralMirror(size, n, rnd = Math.random) {
  const out = [];
  while (out.length < n) {
    const cells = Array.from({ length: size * size }, () => rnd() < 0.42);
    const on = cells.filter(Boolean).length;
    if (on < size + 1 || on > size * size - size) continue;
    const make = (f) => Array.from({ length: size * size }, (_, i) => (f(Math.floor(i / size), i % size) ? 1 : 0)).join('');
    const at = (r, c) => cells[r * size + c];
    const all = [make((r, c) => at(r, size - 1 - c)), make(at), make((r, c) => at(size - 1 - r, c)), make((r, c) => at(size - 1 - r, size - 1 - c))];
    if (new Set(all).size < 4) continue;
    const order = oralShuffle([0, 1, 2, 3], rnd);
    out.push({ size, q: all[1], opts: order.map((i) => all[i]), ok: order.indexOf(0) });
  }
  return out;
}
// Görsel ilişki: çiftler karışık sırayla; her denemede üstteki resim, dört şık ve doğru şıkkın sırası.
function oralPairs(rnd = Math.random) {
  return oralShuffle(ORAL_PAIRS, rnd).map(([q, ok, ...rest]) => {
    const opts = oralShuffle([ok, ...rest], rnd);
    return { q, opts, ok: opts.indexOf(ok) };
  });
}
// Sayı dizisi: basamak 1-5; { seq: görünen sayılar, next: sıradaki, rule: kuralın sözle anlatımı }.
// 1: sabit artış; 2: büyük sabit artış ya da azalış; 3: artış her seferinde bir büyür; 4: iki katı ya da iki artış
// dönüşümlü; 5: artış ikişer büyür ya da iki dizi iç içe.
function oralSeries(level, rnd = Math.random) {
  const R = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const run = (s, steps) => steps.reduce((acc, d) => [...acc, acc[acc.length - 1] + d], [s]);
  const cut = (all, rule) => ({ seq: all.slice(0, -1), next: all[all.length - 1], rule });
  if (level <= 1) { const k = R(2, 5); return cut(run(R(1, 9), [k, k, k, k]), `Her seferinde ${k} artıyor.`); }
  if (level === 2) {
    if (rnd() < 0.5) { const k = R(6, 9); return cut(run(R(2, 15), [k, k, k, k]), `Her seferinde ${k} artıyor.`); }
    const k = R(3, 7); return cut(run(R(40, 60), [-k, -k, -k, -k]), `Her seferinde ${k} azalıyor.`);
  }
  if (level === 3) { const d = R(1, 3); return cut(run(R(1, 9), [d, d + 1, d + 2, d + 3, d + 4]), `Artış her seferinde bir büyüyor: ${d}, ${d + 1}, ${d + 2}, ${d + 3}; sıradaki artış ${d + 4}.`); }
  if (level === 4) {
    if (rnd() < 0.5) { const s = R(1, 5); return cut([s, s * 2, s * 4, s * 8, s * 16], 'Her sayı bir öncekinin iki katı.'); }
    const a = R(1, 4), b = a + R(2, 5); return cut(run(R(1, 9), [a, b, a, b, a]), `Bir ${a}, bir ${b} artıyor; sıradaki artış ${a}.`);
  }
  if (rnd() < 0.5) { const d = R(1, 4); return cut(run(R(1, 9), [d, d + 2, d + 4, d + 6, d + 8]), `Artış her seferinde iki büyüyor: ${d}, ${d + 2}, ${d + 4}, ${d + 6}; sıradaki artış ${d + 8}.`); }
  const a = R(1, 9), b = R(20, 40), k = R(2, 4), m = R(5, 9);
  return cut([a, b, a + k, b + m, a + 2 * k, b + 2 * m, a + 3 * k], `İki dizi iç içe: ${a}, ${a + k}, ${a + 2 * k} dizisi ${k} artıyor; öteki ${m} artıyor.`);
}
// Sayı dizisi görevi: n soru, basamaklar kolaydan zora (1, 1, 2, 2, … 5, 5, 5 …). Şıklar: doğru sayı ve ona yakın üç sayı.
function oralSeriesSet(n, rnd = Math.random) {
  return Array.from({ length: n }, (_, i) => {
    const s = oralSeries(Math.min(5, 1 + Math.floor(i / 2)), rnd);
    const near = oralShuffle([-3, -2, -1, 1, 2, 3].map((d) => s.next + d).filter((x) => x > 0), rnd).slice(0, 3);
    const opts = oralShuffle([s.next, ...near], rnd);
    return { q: s.seq, opts, ok: opts.indexOf(s.next), rule: s.rule };
  });
}
// Ekran görevinin verisi: (level, sınıf sırası, rnd). level: uzunluğu değişen görevde o günkü uzunluk.
const ORAL_MAKE = {
  sifre: (level, g, rnd) => oralCode(level, 90, rnd),
  tani: (level, g, rnd) => oralRecall(level, rnd),
  renk: (level, g, rnd) => oralStroop(70, rnd),
  labirent: (level, g, rnd) => oralMaze(level, rnd),
  konum: (level, g, rnd) => oralSpots(level, rnd),
  sayigor: (level, g, rnd) => oralDigits(level, rnd),
  ayna: (level, g, rnd) => oralMirror(ORAL_KINDS.ayna.grid[g], 30, rnd),
  ilgi: (level, g, rnd) => oralPairs(rnd),
  oruntu: (level, g, rnd) => oralSeriesSet(14, rnd),
};
// Bir provanın tür sırası: n görev, yarısı sözlü yarısı ekran (tek sayıda fazlası sözlü), dönüşümlü. Her havuzdan en uzun
// süredir yapılmayan (hiç yapılmayan en önce) türler seçilir; eşitlikte rastgele. Sayı tekrarı seçildiyse başa gelir
// (kolay bir başlangıç). rows: çocuğun önceki cevapları (yeniden eskiye).
function oralProva(n, rows, rnd = Math.random) {
  const last = {};
  for (const r of rows || []) if (!(r.kind in last)) last[r.kind] = String(r.answered_at || '');
  const pick = (pool, m) => oralShuffle(pool, rnd)
    .sort((a, b) => ((last[a] || '') < (last[b] || '') ? -1 : (last[a] || '') > (last[b] || '') ? 1 : 0)).slice(0, m);
  const total = Math.max(1, Math.min(ORAL_PROVA_N, n));
  const talk = pick(ORAL_PROVA_TALK, Math.ceil(total / 2)), screen = pick(ORAL_PROVA_SCREEN, Math.floor(total / 2));
  const first = talk.indexOf('sayi');
  if (first > 0) talk.unshift(talk.splice(first, 1)[0]);
  return talk.flatMap((kind, i) => (screen[i] ? [kind, screen[i]] : [kind]));
}
/* Ekran görevinin puanı (0-2). Hedefler bizimdir, sınavın ölçüsü değildir; yalnızca ilerlemeyi göstermek içindir.
   şifre, renk: res { right, wrong }: hedef kadar doğru ve en az onda dokuzu doğruysa 2; hedefin yarısı ve onda yedisiyse 1.
   tanıma: res { hits }: hepsi 2, biri eksik 1. resim: res { wrong } yanlış yerdeki kart: 0 ise 2, 2 ise (tek yer değişimi) 1.
   labirent: res { ok, secs }: bir dakikada çıktıysa 2, daha geç çıktıysa 1. */
function oralScreenRate(kind, grade, res, level) {
  const k = ORAL_KINDS[kind];
  if (k.base) { // şifre, renk-kelime ve şıklı süreli görevler (ayna, görsel ilişki, sayı dizisi)
    const base = k.base[oralGrade(grade)], all = res.right + res.wrong, acc = all ? res.right / all : 0;
    return res.right >= base && acc >= 0.9 ? 2 : res.right * 2 >= base && acc >= 0.7 ? 1 : 0;
  }
  // tanıma, konum hafızası, görsel sayı hafızası: res { hits } doğru bulunan (sayıda: yerinde yazılan rakam)
  if (kind === 'tani' || kind === 'konum' || kind === 'sayigor') return res.hits >= level ? 2 : level >= 3 && res.hits === level - 1 ? 1 : 0;
  if (kind === 'resim') return res.wrong === 0 ? 2 : res.wrong === 2 ? 1 : 0;
  if (kind === 'labirent') return !res.ok ? 0 : res.secs <= k.fast ? 2 : 1;
  return 0;
}
// Süreli görevin sonucu satırın anahtarında saklanır ('sifre-18-1': 18 doğru, 1 yanlış): tabloya yeni sütun gerekmez.
const oralScoreKey = (kind, res) => `${kind}-${Math.min(999, res.right)}-${Math.min(999, res.wrong)}`;
const oralScoreOf = (key) => { const m = /^(?:sifre|renk|ayna|ilgi|oruntu)-(\d+)-(\d+)$/.exec(key || ''); return m ? { right: +m[1], wrong: +m[2] } : null; };
// n sayılık dizi: 1-9, yan yana aynı sayı yok, ardışık sayma (3-4-5 gibi) yok.
function oralDigits(n, rnd = Math.random) {
  const out = [];
  while (out.length < n) {
    const d = 1 + Math.floor(rnd() * 9), a = out[out.length - 1], b = out[out.length - 2];
    if (d === a || (n <= 8 && out.includes(d))) continue;
    if (a !== undefined && Math.abs(d - a) === 1 && b !== undefined && a - b === d - a) continue;
    out.push(d);
  }
  return out;
}
function oralWords(n, rnd = Math.random) {
  const pool = ORAL_WORDS.slice(), out = [];
  while (out.length < n) out.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  return out;
}
/* Bir çalışmanın soruları. rows: çocuğun önceki cevapları (yeniden eskiye). Sözlü türlerde önce hiç sorulmamış soru,
   hepsi sorulduysa en eski sorulan gelir. */
function oralBuild(n, grade, rows, rnd = Math.random, base = ORAL_ORDER) {
  const seen = {};
  for (const r of rows || []) { const key = `${r.kind}:${r.item_key}`; if (!(key in seen)) seen[key] = r.answered_at; } // en yeni
  const used = new Set();
  // Sıra, daha önce çalışılan gün sayısı kadar kayar (ilk soru hep sayı tekrarı): kısa çalışmada da türler sırayla gelir.
  const days = new Set((rows || []).map((r) => String(r.answered_at || '').slice(0, 10))).size;
  // Tam çalışmada (sıranın hepsi geliyorsa) kaydırma yoktur: provada sözlü görevle ekran görevi hep dönüşümlü kalır.
  const tail = base.slice(1), off = n >= base.length ? 0 : days % tail.length;
  const order = [base[0], ...tail.slice(off), ...tail.slice(0, off)];
  return order.slice(0, Math.max(1, Math.min(order.length, n))).map((kind) => {
    const k = ORAL_KINDS[kind];
    if (k.span) {
      const level = oralLevel(kind, grade, rows);
      const seq = kind === 'dizi' ? oralWords(level, rnd) : oralDigits(level, rnd);
      return { kind, key: kind, level, say: seq.join(' … '), good: (kind === 'ters' ? seq.slice().reverse() : seq).join(' – ') };
    }
    if (k.screen && kind !== 'resim') {
      const level = k.adapt ? oralLevel(kind, grade, rows) : kind === 'sifre' ? k.size[oralGrade(grade)] : null;
      return { kind, key: kind, level, say: ORAL_SAY[kind], task: ORAL_MAKE[kind](level, oralGrade(grade), rnd) };
    }
    if (kind === 'resim') {
      const fresh = ORAL_STORY.filter(([key]) => !(`resim:${key}` in seen));
      const [key, steps] = fresh.length ? fresh[Math.floor(rnd() * fresh.length)]
        : ORAL_STORY.slice().sort((a, b) => (seen[`resim:${a[0]}`] < seen[`resim:${b[0]}`] ? -1 : 1))[0];
      let order4 = oralShuffle([0, 1, 2, 3], rnd);
      if (order4.every((x, i) => x === i)) order4 = [1, 0, 3, 2]; // hazır sırada gelmesin
      return { kind, key, say: ORAL_SAY.resim, task: { steps, order: order4 } };
    }
    const bank = ORAL_BANK[kind].filter(([key]) => !used.has(`${kind}:${key}`));
    const fresh = bank.filter(([key]) => !(`${kind}:${key}` in seen));
    const pick = fresh.length ? fresh[Math.floor(rnd() * fresh.length)]
      : bank.slice().sort((a, b) => (seen[`${kind}:${a[0]}`] < seen[`${kind}:${b[0]}`] ? -1 : 1))[0];
    used.add(`${kind}:${pick[0]}`);
    return { kind, key: pick[0], say: pick[1], good: pick[2] };
  });
}
// Türlere göre özet: { kind: { n, 0, 1, 2 } } ve sözlü türlerde en çok kısa kestiği tür (en az 3 cevap, en az üçte biri kısa).
function oralSummary(rows) {
  const by = {};
  for (const r of rows || []) {
    const s = by[r.kind] = by[r.kind] || { n: 0, 0: 0, 1: 0, 2: 0, level: null };
    s.n++; s[r.rating]++;
    if (r.level && s.level == null) s.level = r.level; // en yeni dizi uzunluğu
    if (s.score === undefined) s.score = oralScoreOf(r.item_key); // en yeni süreli görev sonucu (şifre, renk-kelime)
  }
  let short = null;
  for (const [kind, s] of Object.entries(by)) {
    const k = ORAL_KINDS[kind];
    if (!k || k.span || k.screen || k.right || s.n < 3 || s[1] * 3 < s.n) continue; // yalnızca açık uçlu sözlü türler
    if (!short || s[1] / s.n > by[short][1] / by[short].n) short = kind;
  }
  return { by, short };
}

/* Sözlü çalışma: ekran */
const oralLoad = (id) => q(sb.from('bilsem_oral_answers').select('kind, item_key, rating, level, stranger, answered_at')
  .eq('student_id', id).order('answered_at', { ascending: false }).limit(3000));

/* Ekran görevleri (prova): çizim ve oynatma. Çocuğun gördüğü ekranda puan, doğru ya da yanlış yazmaz. */
const ORAL_SHAPE_NAME = { daire: 'daire', kare: 'kare', ucgen: 'üçgen', yildiz: 'yıldız', arti: 'artı', baklava: 'baklava' };
const ORAL_COLOR_NAME = { kirmizi: 'kırmızı', mavi: 'mavi', yesil: 'yeşil', sari: 'sarı', mor: 'mor', turuncu: 'turuncu' };
function oralShape(kind, color, size) {
  const poly = (pts) => `<polygon points="${pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')}" fill="${color}"/>`;
  const star = () => Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 19 : 45;
    return [50 + r * Math.cos(a), 53 + r * Math.sin(a)];
  });
  const body = kind === 'daire' ? `<circle cx="50" cy="50" r="40" fill="${color}"/>`
    : kind === 'kare' ? `<rect x="12" y="12" width="76" height="76" rx="6" fill="${color}"/>`
    : kind === 'ucgen' ? poly([[50, 10], [92, 86], [8, 86]])
    : kind === 'yildiz' ? poly(star())
    : kind === 'arti' ? poly([[36, 10], [64, 10], [64, 36], [90, 36], [90, 64], [64, 64], [64, 90], [36, 90], [36, 64], [10, 64], [10, 36], [36, 36]])
    : poly([[50, 6], [88, 50], [50, 94], [12, 50]]);
  return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true">${body}</svg>`;
}
const oralSvg = (html, style = '') => { const s = h('span', { style: 'display: inline-flex; ' + style }); s.innerHTML = html; return s; };
// Azalan süre çubuğu. Süre bitince onEnd; sayfa değiştiyse kendiliğinden durur.
function oralTimer(secs, onEnd) {
  const bar = h('i', { style: 'display: block; height: 100%; width: 100%; border-radius: 4px; background: var(--c-bilsem)' });
  const node = h('div', { class: 'oral-timer', style: 'height: 8px; border-radius: 4px; background: rgba(128, 128, 128, 0.25); overflow: hidden' }, bar);
  const t0 = performance.now();
  const tm = setInterval(() => {
    const left = 1 - (performance.now() - t0) / (secs * 1000);
    bar.style.width = `${Math.max(0, left) * 100}%`;
    if (left <= 0 || !node.isConnected) { clearInterval(tm); if (node.isConnected) onEnd(); }
  }, 100);
  return { node, stop: () => clearInterval(tm), secs: () => (performance.now() - t0) / 1000 };
}
const ORAL_TILE = 'border: 1px solid rgba(128, 128, 128, 0.4); border-radius: 10px; background: #fff; padding: 6px; display: flex; align-items: center; justify-content: center';
// Her görev: (it, k, done, reg) → ekran. done(sonuç) bir kez çağrılır; reg(durdur) süreyi durduracak işlevi verir.
const ORAL_PLAY = {
  // Şifre: üstte anahtar durur, ortada bir şekil; çocuk o şeklin sayısına dokunur. Yanlışta da sıradaki şekil gelir.
  sifre(it, k, done, reg) {
    const { key, seq } = it.task;
    let at = 0, right = 0, wrong = 0;
    const big = h('div', { class: 'oral-sym', style: 'display: flex; justify-content: center; padding: 6px 0; color: #334155' });
    const paint = () => { big.innerHTML = oralShape(key[seq[at]], 'currentColor', 104); big.dataset.digit = seq[at] + 1; };
    const timer = oralTimer(k.secs, () => done({ right, wrong }));
    reg(timer.stop);
    const tap = (d) => {
      if (d === seq[at]) right++; else wrong++;
      at++;
      if (at >= seq.length) { timer.stop(); return done({ right, wrong }); }
      paint();
    };
    paint();
    return h('section', { class: 'card stack oral-task', 'data-kind': 'sifre', style: 'gap: 12px' },
      timer.node,
      h('div', { class: 'oral-key', style: 'display: flex; justify-content: center; gap: 6px; flex-wrap: wrap; color: #334155' },
        key.map((s, d) => h('div', { style: ORAL_TILE + '; flex-direction: column; min-width: 46px; gap: 2px' },
          oralSvg(oralShape(s, 'currentColor', 30)), h('b', { class: 'num', style: 'color: #111' }, d + 1)))),
      big,
      h('div', { style: 'display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px' },
        key.map((_, d) => h('button', { class: 'oral-digit', 'data-digit': d + 1, style: 'font-size: 1.6rem; font-weight: 700; padding: 14px 0', onclick: () => tap(d) }, d + 1))));
  },
  // Tanıma: şekiller birkaç saniye görünür, kaybolur; sonra iki katı şekil içinden onlar seçilir.
  tani(it, k, done, reg) {
    const { targets, grid } = it.task, n = targets.length;
    const tile = (id, size) => { const [s, c] = id.split(':'); return oralSvg(oralShape(s, ORAL_COLORS[c], size)); };
    const name = (id) => { const [s, c] = id.split(':'); return `${ORAL_COLOR_NAME[c]} ${ORAL_SHAPE_NAME[s]}`; };
    const box = h('section', { class: 'card stack oral-task', 'data-kind': 'tani', style: 'gap: 12px' });
    const ask = () => {
      const picked = new Set();
      const ok = h('button', { class: 'primary block oral-ok', disabled: true,
        onclick: () => done({ hits: [...picked].filter((id) => targets.includes(id)).length }) }, 'Tamam');
      const cells = grid.map((id) => {
        const b = h('button', { class: 'oral-pick', 'data-id': id, 'aria-label': name(id), 'aria-pressed': 'false', style: ORAL_TILE + '; padding: 8px' }, tile(id, 52));
        b.onclick = () => {
          if (picked.has(id)) picked.delete(id); else if (picked.size < n) picked.add(id); else return;
          const on = picked.has(id);
          b.setAttribute('aria-pressed', String(on));
          b.style.outline = on ? '4px solid var(--c-bilsem)' : 'none';
          ok.disabled = picked.size !== n;
        };
        return b;
      });
      fill(box, h('p', { class: 'label' }, `Az önce gördüğün ${n} şekle dokun`),
        h('div', { class: 'oral-grid', style: 'display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px' }, cells), ok);
    };
    const timer = oralTimer(3 + n, ask);
    reg(timer.stop);
    fill(box, timer.node, h('p', { class: 'label' }, 'İyi bak, birazdan kaybolacak'),
      h('div', { class: 'oral-show', style: 'display: flex; justify-content: center; gap: 10px; flex-wrap: wrap; padding: 10px 0' },
        targets.map((id) => h('span', { style: ORAL_TILE, 'data-id': id }, tile(id, 64)))));
    return box;
  },
  // Resim sıralama: dört kart karışık durur; çocuk oluş sırasıyla dokunur, kartlara 1-4 yazılır.
  resim(it, k, done) {
    const { steps, order } = it.task;
    let chosen = [];
    const ok = h('button', { class: 'primary block oral-ok', disabled: true,
      onclick: () => done({ wrong: chosen.filter((si, i) => si !== i).length }) }, 'Tamam');
    const cards = order.map((si) => {
      const badge = h('b', { class: 'num', style: 'flex: none; width: 30px; height: 30px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; border: 2px solid var(--c-bilsem)' });
      const b = h('button', { class: 'block oral-step', 'data-step': si, style: 'display: flex; gap: 10px; align-items: center; text-align: left; padding: 12px; font-size: 1.05rem' },
        badge, h('span', {}, steps[si]));
      b.onclick = () => { if (!chosen.includes(si)) { chosen.push(si); paint(); } };
      return { si, b, badge };
    });
    const paint = () => {
      for (const c of cards) {
        const at = chosen.indexOf(c.si);
        c.badge.textContent = at < 0 ? '' : String(at + 1);
        c.badge.style.background = at < 0 ? 'transparent' : 'var(--c-bilsem)';
        c.badge.style.color = at < 0 ? 'inherit' : '#fff';
      }
      ok.disabled = chosen.length !== steps.length;
    };
    paint();
    return h('section', { class: 'card stack oral-task', 'data-kind': 'resim', style: 'gap: 10px' },
      h('p', { class: 'label' }, 'Önce ne oldu? Sırayla dokun'),
      cards.map((c) => c.b),
      h('button', { class: 'ghost small oral-reset', style: 'align-self: flex-start', onclick: () => { chosen = []; paint(); } }, 'Baştan diz'),
      ok);
  },
  // Renk-kelime: renk adı başka bir renkle yazılır; çocuk yazının rengine dokunur.
  renk(it, k, done, reg) {
    const trials = it.task;
    let at = 0, right = 0, wrong = 0;
    const word = h('p', { class: 'oral-word', style: 'text-align: center; font-size: 2.6rem; font-weight: 800; letter-spacing: 0.04em; margin: 18px 0' });
    const paint = () => { word.textContent = ORAL_INKS[trials[at][0]][0]; word.style.color = ORAL_INKS[trials[at][1]][1]; word.dataset.ink = trials[at][1]; };
    const timer = oralTimer(k.secs, () => done({ right, wrong }));
    reg(timer.stop);
    const tap = (c) => {
      if (c === trials[at][1]) right++; else wrong++;
      at++;
      if (at >= trials.length) { timer.stop(); return done({ right, wrong }); }
      paint();
    };
    paint();
    return h('section', { class: 'card stack oral-task', 'data-kind': 'renk', style: 'gap: 12px' },
      timer.node, h('p', { class: 'label' }, 'Yazı hangi renkle yazılmış?'), word,
      h('div', { style: 'display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px' },
        ORAL_INKS.map(([label, color], c) => h('button', { class: 'oral-ink', 'data-ink': c, 'aria-label': label.toLocaleLowerCase('tr'),
          style: `height: 64px; border-radius: 50%; aspect-ratio: 1; justify-self: center; background: ${color}; border: 3px solid rgba(0, 0, 0, 0.15)`, onclick: () => tap(c) }))));
  },
  // Labirent: parmak yeşil noktadan yıldıza sürüklenir; duvardan geçilmez, geri sürükleyince yol geri alınır.
  labirent(it, k, done, reg) {
    const m = it.task, n = m.n, S = 300, c = S / n, goal = n * n - 1, path = [0];
    let over = false, down = false;
    const wrap = h('div', { class: 'oral-maze', style: 'touch-action: none; user-select: none; -webkit-user-select: none; width: 100%; max-width: 360px; margin: 0 auto' });
    const xy = (cell) => [((cell % n) + 0.5) * c, (Math.floor(cell / n) + 0.5) * c];
    const draw = () => {
      let walls = '';
      for (let i = 0; i < n * n; i++) {
        const x = (i % n) * c, y = Math.floor(i / n) * c;
        if (i % n < n - 1 && !m.right[i]) walls += `M${x + c} ${y}V${y + c}`;
        if (i < n * (n - 1) && !m.down[i]) walls += `M${x} ${y + c}H${x + c}`;
      }
      const [gx, gy] = xy(goal), [hx, hy] = xy(path[path.length - 1]);
      wrap.innerHTML = `<svg viewBox="-4 -4 ${S + 8} ${S + 8}" style="display: block; width: 100%; height: auto" role="img" aria-label="Labirent">`
        + `<rect x="0" y="0" width="${S}" height="${S}" rx="4" fill="#fff" stroke="#334155" stroke-width="4"/>`
        + `<path d="${walls}" stroke="#334155" stroke-width="3" stroke-linecap="round" fill="none"/>`
        + `<polyline points="${path.map((p) => xy(p).join(',')).join(' ')}" fill="none" stroke="#2e9e5b" stroke-width="${c * 0.34}" stroke-linecap="round" stroke-linejoin="round" opacity="0.5"/>`
        + `<text x="${gx}" y="${gy}" font-size="${c * 0.62}" text-anchor="middle" dominant-baseline="central">⭐</text>`
        + `<circle cx="${hx}" cy="${hy}" r="${c * 0.27}" fill="#2e9e5b"/></svg>`;
      wrap.dataset.head = path[path.length - 1];
    };
    const end = (ok) => { if (over) return; over = true; timer.stop(); done({ ok, secs: timer.secs() }); };
    const timer = oralTimer(k.secs, () => end(false));
    reg(timer.stop);
    // Parmağın altındaki hücreye, baştaki hücreyle aynı satır ya da sütundaysa ve arada duvar yoksa gidilir.
    const move = (cell) => {
      let head = path[path.length - 1];
      if (over || cell < 0 || cell === head) return;
      const row = Math.floor(cell / n) === Math.floor(head / n), col = cell % n === head % n;
      if (!row && !col) return;
      const d = Math.sign(cell - head) * (row ? 1 : n);
      let moved = false;
      while (head !== cell && oralMazeOpen(m, head, head + d)) {
        const to = head + d;
        if (path.length > 1 && path[path.length - 2] === to) path.pop(); else if (path.includes(to)) break; else path.push(to);
        head = to; moved = true;
        if (head === goal) break;
      }
      if (!moved) return;
      draw();
      if (head === goal) end(true);
    };
    const cellAt = (ev) => {
      const r = wrap.firstChild.getBoundingClientRect();
      const x = (((ev.clientX - r.left) / r.width) * (S + 8) - 4) / c, y = (((ev.clientY - r.top) / r.height) * (S + 8) - 4) / c;
      return x < 0 || y < 0 || x >= n || y >= n ? -1 : Math.floor(y) * n + Math.floor(x);
    };
    wrap.addEventListener('pointerdown', (ev) => { down = true; try { wrap.setPointerCapture(ev.pointerId); } catch (e) { /* önemli değil */ } move(cellAt(ev)); ev.preventDefault(); });
    wrap.addEventListener('pointermove', (ev) => { if (down) move(cellAt(ev)); });
    for (const name of ['pointerup', 'pointercancel']) wrap.addEventListener(name, () => { down = false; });
    draw();
    const box = h('section', { class: 'card stack oral-task', 'data-kind': 'labirent', style: 'gap: 10px' },
      timer.node, h('p', { class: 'label' }, 'Yeşil noktayı yıldıza götür'), wrap,
      h('button', { class: 'ghost small oral-pass', style: 'align-self: flex-end', onclick: () => end(false) }, 'Geç'));
    return box;
  },
  // Konum hafızası (2026-12-26): yıldızlar birkaç saniye görünür, kaybolur; çocuk durdukları karelere dokunur.
  konum(it, k, done, reg) {
    const { size, cells } = it.task, n = cells.length;
    const box = h('section', { class: 'card stack oral-task', 'data-kind': 'konum', style: 'gap: 12px' });
    const board = (cell) => h('div', { class: 'oral-board', style: `display: grid; grid-template-columns: repeat(${size}, 1fr); gap: 6px; width: 100%; max-width: 320px; margin: 0 auto` },
      Array.from({ length: size * size }, (_, i) => cell(i)));
    const ask = () => {
      const picked = new Set();
      const ok = h('button', { class: 'primary block oral-ok', disabled: true,
        onclick: () => done({ hits: [...picked].filter((i) => cells.includes(i)).length }) }, 'Tamam');
      fill(box, h('p', { class: 'label' }, `Yıldızların durduğu ${n} kareye dokun`), board((i) => {
        const b = h('button', { class: 'oral-cell', 'data-cell': i, 'aria-label': `${Math.floor(i / size) + 1}. satır, ${(i % size) + 1}. kare`, 'aria-pressed': 'false',
          style: ORAL_TILE + '; aspect-ratio: 1; padding: 0; min-height: 0' });
        b.onclick = () => {
          if (picked.has(i)) picked.delete(i); else if (picked.size < n) picked.add(i); else return;
          const on = picked.has(i);
          b.setAttribute('aria-pressed', String(on));
          b.style.background = on ? 'var(--c-bilsem)' : '#fff';
          ok.disabled = picked.size !== n;
        };
        return b;
      }), ok);
    };
    const timer = oralTimer(2 + n, ask);
    reg(timer.stop);
    fill(box, timer.node, h('p', { class: 'label' }, 'Yıldızların yerine iyi bak, birazdan kaybolacak'),
      board((i) => h('span', { class: 'oral-spot', 'data-cell': i, 'data-on': cells.includes(i) ? '1' : '0', style: ORAL_TILE + '; aspect-ratio: 1; padding: 4px' },
        cells.includes(i) ? oralSvg(oralShape('yildiz', ORAL_COLORS.turuncu, 44)) : null)));
    return box;
  },
  // Görsel sayı hafızası (2026-12-26): sayı kısa süre görünür, kaybolur; çocuk rakamlara dokunarak yazar.
  sayigor(it, k, done, reg) {
    const digits = it.task, n = digits.length;
    const box = h('section', { class: 'card stack oral-task', 'data-kind': 'sayigor', style: 'gap: 12px' });
    const ask = () => {
      const typed = [];
      const out = h('p', { class: 'oral-typed num', style: 'text-align: center; font-size: 2.2rem; font-weight: 800; letter-spacing: 0.18em; min-height: 1.3em; margin: 6px 0' });
      const ok = h('button', { class: 'primary block oral-ok', disabled: true,
        onclick: () => done({ hits: digits.filter((d, i) => typed[i] === d).length }) }, 'Tamam');
      const paint = () => { out.textContent = typed.join('') + '·'.repeat(n - typed.length); ok.disabled = typed.length !== n; };
      paint();
      fill(box, h('p', { class: 'label' }, 'Gördüğün sayıyı yaz'), out,
        h('div', { style: 'display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px' },
          [1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => h('button', { class: 'oral-num', 'data-digit': d, style: 'font-size: 1.6rem; font-weight: 700; padding: 12px 0',
            onclick: () => { if (typed.length < n) { typed.push(d); paint(); } } }, d))),
        h('button', { class: 'ghost small oral-del', style: 'align-self: flex-start', onclick: () => { typed.pop(); paint(); } }, 'Sil'), ok);
    };
    const timer = oralTimer(1.5 + n * 0.6, ask);
    reg(timer.stop);
    fill(box, timer.node, h('p', { class: 'label' }, 'Sayıya iyi bak, birazdan kaybolacak'),
      h('p', { class: 'oral-number num', 'data-number': digits.join(''), style: 'text-align: center; font-size: 3.2rem; font-weight: 800; letter-spacing: 0.08em; margin: 24px 0' }, digits.join('')));
    return box;
  },
  // Ayna görüntüsü (2026-12-26): solda şekil, ortada ayna çizgisi; dört şıktan aynadaki görüntü seçilir.
  ayna: oralChoice('ayna', 'Aynadaki görüntüsü hangisi?',
    (r) => h('div', { style: 'display: flex; align-items: center; gap: 12px' },
      oralSvg(oralCells(r.q, r.size, 104)),
      h('span', { style: 'width: 0; height: 124px; border-left: 4px dashed #64748b' }),
      h('span', { style: ORAL_TILE + '; width: 104px; height: 104px; font-size: 2.4rem; font-weight: 800; color: #64748b' }, '?')),
    (o, r) => oralSvg(oralCells(o, r.size, 72))),
  // Görsel ilişki (2026-12-26): üstte bir resim; alttaki dört resimden onunla ilgili olan seçilir.
  ilgi: oralChoice('ilgi', 'Hangisi üstteki resimle ilgili?',
    (r) => h('span', { class: 'oral-emoji', style: 'font-size: 4.4rem; line-height: 1.2' }, r.q),
    (o) => h('span', { style: 'font-size: 2.7rem; line-height: 1.2' }, o)),
  // Sayı dizisi (2026-12-26): sayılar kutularda, sonda soru işareti; dört şıktan sıradaki sayı seçilir. Sorular kolaydan zora.
  oruntu: oralChoice('oruntu', 'Soru işaretinin yerine hangi sayı gelmeli?',
    // Kutular eşit sütunlarda durur: yedi kutu da (iç içe iki dizi) dar telefonda tek satıra sığar.
    (r) => h('div', { style: `display: grid; grid-template-columns: repeat(${r.q.length + 1}, minmax(0, 1fr)); gap: 4px; width: 100%; max-width: ${(r.q.length + 1) * 58}px; margin: 0 auto` },
      r.q.map((x) => h('b', { class: 'num', style: ORAL_TILE + '; min-width: 0; padding: 10px 0; font-size: 1.15rem; color: #111' }, x)),
      h('b', { style: ORAL_TILE + '; min-width: 0; padding: 10px 0; font-size: 1.15rem; color: var(--c-bilsem); border-style: dashed' }, '?')),
    (o) => h('b', { class: 'num', style: 'font-size: 1.7rem' }, o)),
};
// Boyalı hücrelerden şekil ('1' boyalı): ayna görüntüsü görevinin çizimi.
function oralCells(key, size, px) {
  const c = 100 / size;
  let body = '';
  for (let i = 0; i < size * size; i++) {
    body += `<rect x="${((i % size) * c + 1.5).toFixed(1)}" y="${(Math.floor(i / size) * c + 1.5).toFixed(1)}" width="${(c - 3).toFixed(1)}" height="${(c - 3).toFixed(1)}" rx="3" fill="${key[i] === '1' ? '#3b82f6' : '#e2e8f0'}"/>`;
  }
  return `<svg viewBox="0 0 100 100" width="${px}" height="${px}" aria-hidden="true">${body}</svg>`;
}
// Şıklı süreli görev (ayna görüntüsü, görsel ilişki, sayı dizisi): üstte soru, altta dört şık; dokununca sıradaki gelir.
// Yanlışta da sıradaki soru gelir; ekranda doğru ya da yanlış yazmaz. head(deneme) soruyu, face(şık, deneme) şıkkı çizer.
function oralChoice(kind, label, head, face) {
  return (it, k, done, reg) => {
    const rounds = it.task;
    let at = 0, right = 0, wrong = 0;
    const top = h('div', { class: 'oral-q', 'data-at': 0, style: 'display: flex; justify-content: center; align-items: center; min-height: 128px' });
    const grid = h('div', { class: 'oral-opts', style: 'display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px' });
    const timer = oralTimer(k.secs, () => done({ right, wrong }));
    reg(timer.stop);
    const tap = (i) => {
      if (i === rounds[at].ok) right++; else wrong++;
      at++;
      if (at >= rounds.length) { timer.stop(); return done({ right, wrong }); }
      paint();
    };
    const paint = () => {
      const r = rounds[at];
      top.dataset.at = at;
      fill(top, head(r));
      fill(grid, r.opts.map((o, i) => h('button', { class: 'oral-opt', 'data-ok': i === r.ok ? '1' : '0',
        style: ORAL_TILE + '; min-height: 84px; color: #111', onclick: () => tap(i) }, face(o, r))));
    };
    paint();
    return h('section', { class: 'card stack oral-task', 'data-kind': kind, style: 'gap: 12px' }, timer.node, h('p', { class: 'label' }, label), top, grid);
  };
}
// Ekran görevinin sonucu, çalışma sonunda yetişkine gösterilen satır için.
function oralResultText(kind, res, level) {
  if (res.right !== undefined) return `${res.right} doğru, ${res.wrong} yanlış`;
  if (kind === 'tani') return `${level} şekilden ${res.hits} tanesini buldu`;
  if (kind === 'konum') return `${level} yıldızdan ${res.hits} tanesinin yerini buldu`;
  if (kind === 'sayigor') return res.hits >= level ? `${level} rakamlı sayıyı doğru yazdı` : `${level} rakamdan ${res.hits} tanesi yerinde`;
  if (kind === 'resim') return res.wrong ? `4 karttan ${4 - res.wrong} tanesi yerinde` : 'sıra doğru';
  return res.ok ? `${Math.round(res.secs)} saniyede çıktı` : 'çıkışa varmadı';
}

const oralAdult = () => ['parent', 'teacher'].includes(state.profile?.role);
const oralTeacher = () => state.profile?.role === 'teacher';
// Velinin ve öğretmenin Rapor sayfasındaki kart; sözlü çalışma kapalıysa hiçbir şey.
function oralCard() {
  const p = state.student;
  if (!oralAdult() || !p || !oralOn(p)) return null;
  const line = h('p', { class: 'small muted' }, 'İkinci aşamanın provası: çocuk ekranda ve sözlü görevler yapar, siz yanında durursunuz. Günde 12-15 dakika.');
  oralLoad(p.id).then((rows) => {
    const today = rows.filter((r) => r.answered_at >= dayStart()).length;
    line.textContent = t(today ? `Bugün ${today} görev yapıldı.` : 'Bugün henüz yapılmadı. İkinci aşamanın provası: çocuk ekranda ve sözlü görevler yapar, siz yanında durursunuz; 12-15 dakika.');
  }, () => {});
  return h('section', { class: 'card stack oral-card', style: 'gap: 8px; border-left: 4px solid var(--c-bilsem)' },
    h('div', { class: 'spread' }, h('p', { class: 'label' }, 'BİLSEM sözlü çalışma'), h('button', { class: 'primary small', onclick: () => go('sozlu') }, '🗣️ Aç')),
    line);
}

async function viewOral() {
  const p = state.student;
  if (!oralAdult() || !p) return go(rootTab(), 'replace');
  const teacher = oralTeacher();
  const head = h('header', { class: 'stack', style: 'gap: 4px' },
    h('p', { class: 'label' }, 'BİLSEM sözlü çalışma'), h('h1', {}, p.display_name ? `${p.display_name} ile sözlü çalışma` : 'Sözlü çalışma'));
  if (!oralOn(p)) {
    return render(head, h('section', { class: 'card stack oral-off' },
      h('p', {}, 'Sözlü çalışma bu çocukta kapalı.'),
      teacher ? h('p', { class: 'small muted' }, 'Sözlü çalışmayı çocuğun velisi açar: velinin Ayarlar sayfasında, Günlük plan\'daki BİLSEM alıştırmalarının altında.')
        : [h('p', { class: 'small muted' }, 'Ayarlar → Günlük plan → BİLSEM alıştırmaları açıkken altındaki "Sözlü çalışma (veliyle)" kutusunu işaretleyip Kaydet\'e basın.'),
           h('button', { class: 'block', onclick: () => go('settings') }, 'Ayarları aç')]));
  }
  loading();
  const [rows, info] = await Promise.all([oralLoad(p.id), planInfo()]);
  const cap = info.bilsem_day; // bedava planda günlük sınır; yoksa null
  const stage = h('div', { class: 'stack oral-stage' });
  const strangerBox = h('input', { type: 'checkbox', 'aria-label': 'Çalışmayı aileden olmayan bir yetişkin yaptırıyor' });
  let log = rows.slice(); // yeniden eskiye

  const summaryBox = () => {
    const from = addDays(localDate(), -13) + 'T00:00:00';
    const recent = log.filter((r) => localDate(new Date(r.answered_at)) >= from.slice(0, 10));
    const { by, short } = oralSummary(recent);
    const kinds = Object.keys(ORAL_KINDS).filter((k) => by[k]);
    if (!kinds.length) return null;
    const max = Math.max(...kinds.map((k) => by[k].n));
    return h('section', { class: 'card stack oral-summary', style: 'gap: 8px' },
      h('h2', {}, 'Son 14 gün'),
      h('div', { class: 'legend' }, [2, 1, 0].map((r) => h('span', { style: `--c: ${ORAL_COLOR[r]}` }, ORAL_RATING[r]))),
      kinds.map((k) => h('div', { class: 'miss-row', 'data-kind': k },
        h('span', {}, ORAL_KINDS[k].name + (by[k].score ? ` (son: ${by[k].score.right} doğru)` : !by[k].level ? ''
          : k === 'tani' ? ` (${by[k].level} şekil)` : k === 'labirent' ? ` (${by[k].level} × ${by[k].level})`
          : k === 'konum' ? ` (${by[k].level} yıldız)` : k === 'sayigor' ? ` (${by[k].level} rakam)` : ` (${by[k].level} uzunlukta)`)),
        h('span', { class: 'miss-track' }, [2, 1, 0].map((r) => (by[k][r]
          ? h('i', { style: `width: ${(by[k][r] / max) * 100}%; background: ${ORAL_COLOR[r]}`, title: `${ORAL_RATING[r]}: ${by[k][r]}` }) : null))),
        h('span', { class: 'num' }, by[k].n))),
      h('p', { class: 'small muted' }, 'Dizi sorularında (sayı, tersten sayı, kelime tekrarı) yeşil "doğru tekrar etti" demektir; doğru oldukça dizi bir uzar.'),
      kinds.some((k) => ORAL_KINDS[k].screen) ? h('p', { class: 'small muted oral-goal' },
        'Ekran görevlerinde (şifre, tanıma, labirent, ayna görüntüsü gibi çocuğun ekranda yaptıkları) yeşil "bizim koyduğumuz hedefe ulaştı", sarı "yaklaştı" demektir. Bu hedefler sınavın ölçüsü değildir; yalnızca çocuğun kendi ilerlemesini görmek içindir.') : null,
      short ? h('p', { class: 'note small oral-short' }, t(`En çok kısa kestiği tür: ${ORAL_KINDS[short].name}. Bu türde cevabı siz tamamlamayın; bir kez "Biraz daha anlatır mısın?" deyip bekleyin.`)) : null);
  };

  const intro = () => {
    const today = log.filter((r) => r.answered_at >= dayStart()).length;
    const room = cap == null ? Infinity : Math.max(0, cap - today); // bedava planda bugün kalan
    const left = Math.min(ORAL_SESSION, room), leftProva = Math.min(ORAL_PROVA_N, room);
    const weekAgo = addDays(localDate(), -6);
    const strangerDone = log.some((r) => r.stranger && localDate(new Date(r.answered_at)) >= weekAgo);
    fill(stage,
      h('section', { class: 'card stack oral-start', style: 'gap: 10px' },
        today ? h('p', { class: 'tag green', style: 'align-self: flex-start' }, t(`Bugün ${today} görev yapıldı`)) : null,
        left
          ? [h('p', { class: 'note small oral-why' },
               'İkinci aşama bir mülakat değildir: Rehberlik Araştırma Merkezi\'nde bir uygulayıcı çocuğa bire bir, bir kısmı ekranda ve süreli olan görevler yaptırır. Prova bu görev türlerini çalıştırır.'),
             h('div', { class: 'row' }, h('span', { class: 'big num' }, leftProva), h('span', { class: 'muted' }, 'görev · 12-15 dakika')),
             teacher ? null : h('label', { class: 'row small' }, strangerBox, h('span', {}, 'Bu çalışmayı aileden olmayan bir yetişkin yaptırıyor (teyze, komşu, aile dostu).')),
             // 2026-12-26 ("hep aynı şeyler geliyor"): tür sırası her provada yeniden seçilir (oralProva).
             h('p', { class: 'small muted oral-mix' }, t(`Her provada görevler değişir: ${ORAL_PROVA_TALK.length + ORAL_PROVA_SCREEN.length} görev türünden en uzun süredir yapılmayanlar gelir.`)),
             h('button', { class: 'primary go block oral-go', onclick: () => run(oralBuild(leftProva, p.grade, log, Math.random, oralProva(leftProva, log)), true) }, today ? 'Bir prova daha' : 'Provayı başlat'),
             // Eski açık uçlu sorular kaldırılmadı (2026-12-18): ikinci düğmede durur.
             h('button', { class: 'block oral-talk', onclick: () => run(oralBuild(left, p.grade, log), false) }, t(`Konuşma çalışması (${left} soru)`)),
             h('p', { class: 'small muted' }, 'Konuşma çalışması sınavın biçimi değildir: benzerlik, neden, anlatma gibi açık uçlu sorularla çocuğu düşündüğünü tam cümleyle anlatmaya alıştırır.')]
          : h('p', { class: 'muted quota-line' }, t(`Bugünlük bu kadar: bedava planda günde ${cap} görev. Yarın yenileri gelecek.`)),
        teacher ? h('p', { class: 'note small oral-teacher' },
          'Sonuçları yalnızca siz görürsünüz; veliye isterseniz siz anlatırsınız. Velinin evde yaptırdığı çalışmalar da burada görünmez.')
        : strangerDone ? null : h('p', { class: 'note small oral-stranger' },
          'Bu hafta bir kez, çocuğun az tanıdığı bir yetişkinle yapın: sınavda karşısında tanımadığı biri olacak. Telefonu ona verin, siz odadan çıkın.')),
      h('details', { class: 'card oral-how', open: !log.length || null },
        h('summary', {}, h('b', {}, 'Nasıl yapılır?')),
        h('div', { class: 'stack small', style: 'gap: 6px; margin-top: 8px' },
          h('p', {}, '1. Provada çocuk ekranın karşısına oturur, siz yanında oturursunuz; sınavda uygulayıcı da böyle oturur. Sessiz bir oda seçin.'),
          h('p', {}, '2. Sözlü görevde soruyu siz bir kez okursunuz, çocuk sesli cevaplar, siz işaretlersiniz. Ekran görevinde yönergeyi söyleyip telefonu çocuğa verirsiniz; sonucu uygulama yazar.'),
          h('p', {}, '3. Yardım etmeyin, cevabı söylemeyin, "doğru" ya da "yanlış" demeyin. Uygulayıcı da demez; çocuk buna alışsın.'),
          h('p', {}, '4. Süreli görevlerde yalnızca "hızlı ama dikkatli" deyin. Cevap beklerken 10 saniye kadar sessiz kalın; sessizlik düşünme süresidir.'),
          h('p', {}, '5. Doğruyu değil çabayı övün: "Güzel uğraştın", "Düşünmen hoşuma gitti". Sonucu sayıyla söylemeyin.'),
          h('p', {}, '6. Çocuk yorulduysa bırakın; yarın devam edersiniz. Her gün kısa çalışmak, haftada bir uzun çalışmaktan iyidir.'),
          h('p', {}, '7. Konuşma çalışmasında karşılıklı oturun, çocuk ekranı görmesin; ekrandaki "iyi bir cevap" sizin içindir, mantıklı her açıklama tam cevaptır.'),
          h('p', { class: 'muted' }, 'Görev türleri MEB\'in açıklamalarına, hazırlık kaynaklarına, bu yıl yayımlanan hazırlık videolarına ve sınava giren çocukların anlattıklarına dayanır. Sınavın içeriği yayımlanmaz; bu yüzden prova sınavın aynısı değildir, yalnızca biçimine alıştırır. Sorular bize aittir, gerçek sınav ya da zekâ testi sorusu yoktur. Şekil örüntüsü, eksik parça, parça birleştirme ve döndürme görevleri günlük BİLSEM sorularında çalışılır.'))),
      summaryBox());
  };

  const run = (list, prova) => {
    const stranger = teacher || strangerBox.checked; // öğretmen aileden değildir
    const got = [];
    let i = 0, halt = null; // halt: süren ekran görevinin süresini durdurur
    const stop = () => { if (halt) { halt(); halt = null; } };
    const next = () => { stop(); i++; if (i >= list.length) finish(); else show(); };
    // Satırı yazar; detail yalnızca bu çalışmanın sonundaki özette görünür (tabloya gitmez).
    const save = async (it, rating, key, detail) => {
      const row = { student_id: p.id, kind: it.kind, item_key: key, rating, level: it.level || null, stranger, ...(teacher ? { by_teacher: true } : {}) };
      await q(sb.from('bilsem_oral_answers').insert(row));
      const saved = { ...row, answered_at: new Date().toISOString() };
      got.push({ ...saved, detail });
      log = [saved, ...log];
    };
    const rate = async (rating, buttons) => {
      const it = list[i];
      buttons.forEach((b) => { b.disabled = true; });
      try { await save(it, rating, it.key); }
      catch (e) { buttons.forEach((b) => { b.disabled = false; }); return toast('Kaydedilemedi, tekrar dene.'); }
      next();
    };
    const top = (it, k) => h('div', { class: 'spread' }, h('span', { class: 'tag', style: '--subj: var(--c-bilsem)' }, k.name), h('span', { class: 'small muted num' }, `${i + 1} / ${list.length}`));
    const foot = (it, shown) => [
      h('div', { class: 'spread' },
        h('button', { class: 'ghost small oral-skip', onclick: next }, prova ? 'Bu görevi geç' : 'Bu soruyu geç'),
        h('button', { class: 'ghost small oral-stop', onclick: finish }, 'Bugünlük bitir')),
      // Soru ya da "iyi bir cevap" yanlışsa yetişkin bildirir (content_feedback); cevabı Rapor sayfasında görür.
      h('div', { class: 'stack oral-report', style: 'gap: 6px; align-items: flex-start' },
        contentReport({ source: 'oral', ref: it.key, part: it.kind, shown },
          { doneText: 'Bildirdiniz. Kontrol edilecek; cevabı Rapor sayfasında görürsünüz.' }))];
    // Ekran görevi: önce yetişkine yönerge kartı, sonra çocuğun ekranı, sonra "telefonu büyüğüne ver" kartı.
    const brief = (it, k) => {
      fill(stage, h('section', { class: 'card stack oral-item oral-brief', style: 'gap: 12px', 'data-kind': it.kind },
        top(it, k),
        h('p', { class: 'label' }, 'Çocuğa sesli söyleyin'),
        h('p', { class: 'oral-say', style: 'font-size: 1.2rem; line-height: 1.45; font-weight: 600' }, it.say),
        h('div', { class: 'note small stack', style: 'gap: 4px' },
          k.secs && it.kind !== 'labirent' ? h('p', {}, h('b', {}, 'Süre: '), `${k.secs} saniye. Süre bitince görev kendiliğinden kapanır.`) : null,
          h('p', { class: 'muted' }, ORAL_TIP[it.kind])),
        h('button', { class: 'primary go block oral-play', onclick: () => play(it, k) }, 'Çocuk hazır: Başla'),
        foot(it, `${k.name} || ${it.task.steps ? it.task.steps.join(' → ') : it.say}`)));
      window.scrollTo(0, 0);
    };
    const play = (it, k) => {
      let over = false;
      const done = (res) => {
        if (over) return;
        over = true; stop();
        const rating = oralScreenRate(it.kind, p.grade, res, it.level);
        const key = res.right !== undefined ? oralScoreKey(it.kind, res) : it.key;
        const go = h('button', { class: 'primary block oral-next' }, 'Devam');
        go.onclick = async () => {
          go.disabled = true;
          try { await save(it, rating, key, oralResultText(it.kind, res, it.level)); }
          catch (e) { go.disabled = false; return toast('Kaydedilemedi, tekrar dene.'); }
          next();
        };
        // Çocuğun gördüğü son ekran: sonuç yazmaz.
        fill(stage, h('section', { class: 'card stack oral-back', style: 'gap: 12px; text-align: center', 'data-kind': it.kind, 'data-rating': rating },
          h('p', { style: 'font-size: 2.4rem; margin: 0' }, '👏'), h('h2', {}, 'Bu görev bitti'),
          h('p', {}, 'Telefonu büyüğüne ver.'), go));
        window.scrollTo(0, 0);
      };
      fill(stage, ORAL_PLAY[it.kind](it, k, done, (fn) => { halt = fn; }));
      window.scrollTo(0, 0);
    };
    const show = () => {
      const it = list[i], k = ORAL_KINDS[it.kind];
      if (k.screen) return brief(it, k);
      const opts = k.span ? [[2, 'Doğru tekrar etti'], [0, ORAL_RATING[0]]] : k.right ? [[2, k.right], [0, ORAL_RATING[0]]]
        : [[2, ORAL_RATING[2]], [1, ORAL_RATING[1]], [0, ORAL_RATING[0]]];
      const buttons = opts.map(([r, label]) => h('button', { class: 'block oral-rate', 'data-rating': r, style: `border-left: 6px solid ${ORAL_COLOR[r]}`,
        onclick: () => rate(r, buttons) }, label));
      fill(stage, h('section', { class: 'card stack oral-item', style: 'gap: 12px', 'data-kind': it.kind },
        top(it, k),
        h('p', { class: 'label' }, k.span ? 'Yavaşça, bir kez okuyun' : 'Sesli okuyun'),
        h('p', { class: 'oral-say', style: 'font-size: 1.35rem; line-height: 1.4; font-weight: 600' }, it.say),
        h('div', { class: 'note small stack', style: 'gap: 4px' },
          h('p', {}, h('b', {}, k.span || k.right ? 'Doğru cevap: ' : 'İyi bir cevap: '), it.good),
          h('p', { class: 'muted' }, ORAL_TIP[it.kind])),
        buttons,
        foot(it, `${it.say} || ${it.good}`)));
      window.scrollTo(0, 0);
    };
    const finish = () => {
      stop();
      const n = got.length, full = got.filter((r) => r.rating === 2).length, short = got.filter((r) => r.rating === 1).length;
      // Provada her görevin sonucu satır satır (yetişkin için): sözlüde verdiği işaret, ekran görevinde uygulamanın saydığı.
      const lines = prova ? got.map((r) => {
        const k = ORAL_KINDS[r.kind];
        const mark = k.screen ? ORAL_SCREEN_RATING[r.rating] : r.rating === 2 ? (k.span ? 'Doğru tekrar etti' : k.right || ORAL_RATING[2]) : ORAL_RATING[r.rating];
        return h('div', { class: 'spread small', 'data-kind': r.kind, style: `border-left: 4px solid ${ORAL_COLOR[r.rating]}; padding-left: 8px` },
          h('span', {}, k.name), h('span', { class: 'muted', style: 'text-align: right' }, r.detail ? `${mark}: ${r.detail}` : mark));
      }) : null;
      fill(stage,
        h('section', { class: 'card stack oral-done', style: 'gap: 8px' },
          h('h2', {}, n ? (prova ? 'Bugünkü prova tamam' : 'Bugünkü çalışma tamam') : 'Çalışma kapatıldı'),
          n && !prova ? h('p', {}, t(`${n} soru: ${full} tam cevap, ${short} kısa cevap, ${n - full - short} bugün olmadı.`)) : null,
          n && prova ? [h('p', {}, t(`${n} görev yapıldı.`)), h('div', { class: 'stack oral-lines', style: 'gap: 6px' }, lines)] : null,
          n ? h('p', { class: 'small muted' }, prova ? 'Çocuğa sonucu sayıyla söylemeyin; "Bugün güzel uğraştın, yarın yine yapalım" demek yeter. Hedefler bizimdir, sınavın ölçüsü değildir.'
            : 'Çocuğa sonucu sayıyla söylemeyin; "Bugün güzel anlattın, yarın yine yapalım" demek yeter.') : null,
          h('button', { class: 'block', onclick: intro }, 'Tamam')),
        summaryBox());
      window.scrollTo(0, 0);
    };
    show();
  };

  render(head, stage);
  intro();
}
