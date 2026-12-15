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
   (supabase/bilsem-oral-teacher.sql). */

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
};
// Bir çalışmadaki sıra: kolay bir tekrar sorusuyla başlar (ilk başarı), sözlü türler dönüşümlü gelir. On iki türün her biri
// bir kez. Bedava planda 10 soru geldiği için baştaki sayı tekrarından sonrası her çalışma gününde bir kaydırılır
// (oralBuild): hiçbir tür hep dışarıda kalmaz.
const ORAL_ORDER = ['sayi', 'benzerlik', 'dinle', 'neden', 'ters', 'fark', 'sirala', 'anlat', 'dizi', 'deyim', 'benzetme', 'kelime'];
const ORAL_SESSION = 12;
const ORAL_RATING = { 2: 'Tam cümleyle anlattı', 1: 'Kısa cevap verdi', 0: 'Bugün olmadı' };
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
};
// Kelime tekrarı için birbirine bağlı olmayan, kolay söylenen kelimeler.
const ORAL_WORDS = ['masa', 'bulut', 'kalem', 'kedi', 'ekmek', 'deniz', 'saat', 'çiçek', 'kapı', 'elma', 'yıldız', 'araba', 'tavşan', 'defter', 'köprü',
  'balon', 'çorap', 'ırmak', 'tabak', 'kuş', 'limon', 'halı', 'gemi', 'kaşık', 'orman', 'şapka', 'pencere', 'top', 'arı', 'fener'];

// Dizi sorusunun başlangıç uzunluğu sınıfa göre; sonra son denemeye göre: doğruysa bir uzar, olmadıysa bir kısalır.
function oralLevel(kind, grade, rows) {
  const k = ORAL_KINDS[kind];
  const last = (rows || []).find((r) => r.kind === kind && r.level);
  const base = k.start[Math.min(3, Math.max(1, grade || 3)) - 1];
  if (!last) return base;
  return Math.min(k.max, Math.max(2, last.level + (last.rating === 2 ? 1 : last.rating === 0 ? -1 : 0)));
}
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
function oralBuild(n, grade, rows, rnd = Math.random) {
  const seen = {};
  for (const r of rows || []) { const key = `${r.kind}:${r.item_key}`; if (!(key in seen)) seen[key] = r.answered_at; } // en yeni
  const used = new Set();
  // Sıra, daha önce çalışılan gün sayısı kadar kayar (ilk soru hep sayı tekrarı): kısa çalışmada da türler sırayla gelir.
  const days = new Set((rows || []).map((r) => String(r.answered_at || '').slice(0, 10))).size;
  const tail = ORAL_ORDER.slice(1), off = days % tail.length;
  const order = [ORAL_ORDER[0], ...tail.slice(off), ...tail.slice(0, off)];
  return order.slice(0, Math.max(1, Math.min(order.length, n))).map((kind) => {
    if (ORAL_KINDS[kind].span) {
      const level = oralLevel(kind, grade, rows);
      const seq = kind === 'dizi' ? oralWords(level, rnd) : oralDigits(level, rnd);
      return { kind, key: kind, level, say: seq.join(' … '), good: (kind === 'ters' ? seq.slice().reverse() : seq).join(' – ') };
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
  }
  let short = null;
  for (const [kind, s] of Object.entries(by)) {
    if (ORAL_KINDS[kind]?.span || s.n < 3 || s[1] * 3 < s.n) continue;
    if (!short || s[1] / s.n > by[short][1] / by[short].n) short = kind;
  }
  return { by, short };
}

/* Sözlü çalışma: ekran */
const oralLoad = (id) => q(sb.from('bilsem_oral_answers').select('kind, item_key, rating, level, stranger, answered_at')
  .eq('student_id', id).order('answered_at', { ascending: false }).limit(3000));

const oralAdult = () => ['parent', 'teacher'].includes(state.profile?.role);
const oralTeacher = () => state.profile?.role === 'teacher';
// Velinin ve öğretmenin Rapor sayfasındaki kart; sözlü çalışma kapalıysa hiçbir şey.
function oralCard() {
  const p = state.student;
  if (!oralAdult() || !p || !oralOn(p)) return null;
  const line = h('p', { class: 'small muted' }, 'Soruyu siz sesli okursunuz, çocuk sesli cevaplar. Günde 10-15 dakika.');
  oralLoad(p.id).then((rows) => {
    const today = rows.filter((r) => r.answered_at >= dayStart()).length;
    line.textContent = t(today ? `Bugün ${today} soru yapıldı.` : 'Bugün henüz yapılmadı. Soruyu siz sesli okursunuz, çocuk sesli cevaplar; 10-15 dakika.');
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
        h('span', {}, ORAL_KINDS[k].name + (by[k].level ? ` (${by[k].level} uzunlukta)` : '')),
        h('span', { class: 'miss-track' }, [2, 1, 0].map((r) => (by[k][r]
          ? h('i', { style: `width: ${(by[k][r] / max) * 100}%; background: ${ORAL_COLOR[r]}`, title: `${ORAL_RATING[r]}: ${by[k][r]}` }) : null))),
        h('span', { class: 'num' }, by[k].n))),
      h('p', { class: 'small muted' }, 'Dizi sorularında (sayı, tersten sayı, kelime tekrarı) yeşil "doğru tekrar etti" demektir; doğru oldukça dizi bir uzar.'),
      short ? h('p', { class: 'note small oral-short' }, t(`En çok kısa kestiği tür: ${ORAL_KINDS[short].name}. Bu türde cevabı siz tamamlamayın; bir kez "Biraz daha anlatır mısın?" deyip bekleyin.`)) : null);
  };

  const intro = () => {
    const today = log.filter((r) => r.answered_at >= dayStart()).length;
    const left = cap == null ? ORAL_SESSION : Math.max(0, Math.min(ORAL_SESSION, cap - today));
    const weekAgo = addDays(localDate(), -6);
    const strangerDone = log.some((r) => r.stranger && localDate(new Date(r.answered_at)) >= weekAgo);
    fill(stage,
      h('section', { class: 'card stack oral-start', style: 'gap: 10px' },
        today ? h('p', { class: 'tag green', style: 'align-self: flex-start' }, t(`Bugün ${today} soru yapıldı`)) : null,
        left
          ? [h('div', { class: 'row' }, h('span', { class: 'big num' }, left), h('span', { class: 'muted' }, 'soru · 10-15 dakika')),
             teacher ? null : h('label', { class: 'row small' }, strangerBox, h('span', {}, 'Bu çalışmayı aileden olmayan bir yetişkin yaptırıyor (teyze, komşu, aile dostu).')),
             h('button', { class: 'primary go block oral-go', onclick: () => run(oralBuild(left, p.grade, log)) }, today ? 'Bir çalışma daha' : 'Başla')]
          : h('p', { class: 'muted quota-line' }, t(`Bugünlük bu kadar: bedava planda günde ${cap} sözlü soru. Yarın yenileri gelecek.`)),
        teacher ? h('p', { class: 'note small oral-teacher' },
          'Sonuçları yalnızca siz görürsünüz; veliye isterseniz siz anlatırsınız. Velinin evde yaptırdığı çalışmalar da burada görünmez.')
        : strangerDone ? null : h('p', { class: 'note small oral-stranger' },
          'Bu hafta bir kez, çocuğun az tanıdığı bir yetişkinle yapın: sınavda karşısında tanımadığı biri olacak. Telefonu ona verin, siz odadan çıkın.')),
      h('details', { class: 'card oral-how', open: !log.length || null },
        h('summary', {}, h('b', {}, 'Nasıl yapılır?')),
        h('div', { class: 'stack small', style: 'gap: 6px; margin-top: 8px' },
          h('p', {}, '1. Karşılıklı oturun; çocuk ekranı görmesin. Soruyu sakin bir sesle, bir kez okuyun.'),
          h('p', {}, '2. Cevap için 10 saniye kadar sessizce bekleyin. Sessizlik düşünme süresidir; araya girmeyin.'),
          h('p', {}, '3. Cevabı siz söylemeyin, düzeltmeyin. Kısa kestiyse yalnızca bir kez "Biraz daha anlatır mısın?" deyin.'),
          h('p', {}, '4. Doğruyu değil çabayı övün: "Güzel anlattın", "Düşünmen hoşuma gitti". "Yanlış" demeyin.'),
          h('p', {}, '5. Ekrandaki "iyi bir cevap" sizin içindir; kelimesi kelimesine aynı olması gerekmez. Mantıklı her açıklama tam cevaptır.'),
          h('p', {}, '6. Çocuk yorulduysa bırakın; yarın devam edersiniz. Her gün kısa çalışmak, haftada bir uzun çalışmaktan iyidir.'),
          h('p', { class: 'muted' }, 'Sorular bize aittir; gerçek sınav ya da zekâ testi sorusu değildir. Bu çalışma puanı yapay olarak yükseltmez: çocuğun bildiğini tanımadığı birine rahatça, tam cümleyle anlatmasına alıştırır.'))),
      summaryBox());
  };

  const run = (list) => {
    const stranger = teacher || strangerBox.checked; // öğretmen aileden değildir
    const got = [];
    let i = 0;
    const next = () => { i++; if (i >= list.length) finish(); else show(); };
    const rate = async (rating, buttons) => {
      const it = list[i];
      buttons.forEach((b) => { b.disabled = true; });
      const row = { student_id: p.id, kind: it.kind, item_key: it.key, rating, level: it.level || null, stranger, ...(teacher ? { by_teacher: true } : {}) };
      try { await q(sb.from('bilsem_oral_answers').insert(row)); }
      catch (e) { buttons.forEach((b) => { b.disabled = false; }); return toast('Kaydedilemedi, tekrar dene.'); }
      const saved = { ...row, answered_at: new Date().toISOString() };
      got.push(saved);
      log = [saved, ...log];
      next();
    };
    const show = () => {
      const it = list[i], k = ORAL_KINDS[it.kind];
      const opts = k.span ? [[2, 'Doğru tekrar etti'], [0, ORAL_RATING[0]]] : [[2, ORAL_RATING[2]], [1, ORAL_RATING[1]], [0, ORAL_RATING[0]]];
      const buttons = opts.map(([r, label]) => h('button', { class: 'block oral-rate', 'data-rating': r, style: `border-left: 6px solid ${ORAL_COLOR[r]}`,
        onclick: () => rate(r, buttons) }, label));
      fill(stage, h('section', { class: 'card stack oral-item', style: 'gap: 12px', 'data-kind': it.kind },
        h('div', { class: 'spread' }, h('span', { class: 'tag', style: '--subj: var(--c-bilsem)' }, k.name), h('span', { class: 'small muted num' }, `${i + 1} / ${list.length}`)),
        h('p', { class: 'label' }, k.span ? 'Yavaşça, bir kez okuyun' : 'Sesli okuyun'),
        h('p', { class: 'oral-say', style: 'font-size: 1.35rem; line-height: 1.4; font-weight: 600' }, it.say),
        h('div', { class: 'note small stack', style: 'gap: 4px' },
          h('p', {}, h('b', {}, k.span ? 'Doğru cevap: ' : 'İyi bir cevap: '), it.good),
          h('p', { class: 'muted' }, ORAL_TIP[it.kind])),
        buttons,
        h('div', { class: 'spread' },
          h('button', { class: 'ghost small oral-skip', onclick: next }, 'Bu soruyu geç'),
          h('button', { class: 'ghost small oral-stop', onclick: finish }, 'Bugünlük bitir')),
        // Soru ya da "iyi bir cevap" yanlışsa yetişkin bildirir (content_feedback); cevabı Rapor sayfasında görür.
        h('div', { class: 'stack oral-report', style: 'gap: 6px; align-items: flex-start' },
          contentReport({ source: 'oral', ref: it.key, part: it.kind, shown: `${it.say} || ${it.good}` },
            { doneText: 'Bildirdiniz. Kontrol edilecek; cevabı Rapor sayfasında görürsünüz.' }))));
      window.scrollTo(0, 0);
    };
    const finish = () => {
      const n = got.length, full = got.filter((r) => r.rating === 2).length, short = got.filter((r) => r.rating === 1).length;
      fill(stage,
        h('section', { class: 'card stack oral-done', style: 'gap: 8px' },
          h('h2', {}, n ? 'Bugünkü çalışma tamam' : 'Çalışma kapatıldı'),
          n ? h('p', {}, t(`${n} soru: ${full} tam cevap, ${short} kısa cevap, ${n - full - short} bugün olmadı.`)) : null,
          n ? h('p', { class: 'small muted' }, 'Çocuğa sonucu sayıyla söylemeyin; "Bugün güzel anlattın, yarın yine yapalım" demek yeter.') : null,
          h('button', { class: 'block', onclick: intro }, 'Tamam')),
        summaryBox());
      window.scrollTo(0, 0);
    };
    show();
  };

  render(head, stage);
  intro();
}
