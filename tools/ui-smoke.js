// Arayüz duman testi. Giriş yapılmış bir TEST hesabıyla (IrfTest, test4.sinif, test velisi ya da test öğretmeni) uygulama sayfasında çalışır:
// tarayıcı bölmesinin JavaScript aracına bu dosyanın içeriği verilir ya da tarayıcı konsoluna yapıştırılır.
// Rolün bütün sayfalarını açar; hata kutusu, eksik bölüm, eksik ya da fazladan "← Geri" ve geri tuşu davranışını
// raporlar. Veritabanına hiçbir şey yazmaz: soru cevaplamaz, kaydetmez; açtığı deneme telefondan silinir.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function settle() {
    await wait(250);
    for (let i = 0; i < 80 && document.querySelector('#app .boot'); i++) await wait(150);
    await wait(500);
  }
  const pageText = () => document.getElementById('app').innerText.toLocaleLowerCase('tr');
  const errors = [];
  const onErr = (e) => errors.push(String(e.message || e.reason?.message || e.reason || e));
  window.addEventListener('error', onErr);
  window.addEventListener('unhandledrejection', onErr);
  const realConfirm = window.confirm;
  window.confirm = () => true; // geri tuşunun "çıkılsın mı?" sorusuna evet
  const results = [];
  const check = (name, ok, detail = '') => results.push(`${ok ? 'OK  ' : 'HATA'} ${name}${detail ? ` (${detail})` : ''}`);
  const realPlanInfo = window.planInfo;
  const setPlan = (p) => {
    window.planInfo = async () => planNorm(p);
    state.planCache = { id: state.student?.id, by: state.user?.id, at: Date.now(), info: planNorm(p) }; // sekmeler ve kahraman (planHas)
  };
  try {
    const role = state.profile.role;
    // Yalnızca test hesaplarıyla (velinin isteği, 2026-11-10): giriş yapan hesap bir test hesabı, sayfaları açılacak çocuk
    // (öğrencide kendisi, veli ve öğretmende seçili çocuk) bir test çocuğu değilse test hiçbir sayfa açmadan durur. Test
    // öğretmeni gerçek bir çocuğa da bağlı; o seçiliyken onun sayfaları açılıp okunurdu. Kimlikler tools/test-accounts.mjs'teki
    // TEST_ACCOUNTS ile aynı (regression.mjs denetler).
    const TEST_KIDS = ['dbdb25a7-5944-49b6-94b0-fcd855a205ed', 'c16864e7-684c-42fb-bb5e-f99c05b2a219', // irftest, test4
      '543d12a4-a7c8-464a-92ce-1bd23d37eec5', '6d0357bd-35f9-4a55-b8ab-ceb6dcd4e6d1', // abd4, abd7
      '04015894-64ef-4d4a-b868-c18090967b82']; // abd2
    const TEST_ADULTS = ['eac9fc92-6e78-4e48-a81b-409aff6678c9', '0502e009-7d69-40a9-b7c6-ceedaad1012f', // testveli, testogretmen
      '39be86d3-9683-41f6-8e2a-a6621594803f']; // abdveli
    const kidId = role === 'student' ? state.profile.id : state.student?.id;
    if (!(role === 'student' ? TEST_KIDS : TEST_ADULTS).includes(state.profile.id) || !TEST_KIDS.includes(kidId)) {
      check('Yalnızca test hesabıyla ve test çocuğuyla', false,
        `test durdu, hiçbir sayfa açılmadı: ${role === 'student' ? 'bir test öğrencisiyle gir' : 'test hesabıyla gir, bir test çocuğu seç'}`);
      return results.join('\n');
    }
    // Plan (plan.js): test hesapları bedava plandadır. Öbür kontroller sınırsız planla çalışır (yükleme sayfaları, denemeler
    // açık kalsın); plan sınırlarının kendi kontrolleri en sonda, plan taklit edilerek yapılır. Veritabanına bakılmaz.
    setPlan(PLAN_OPEN);
    // ABD hesabı (velinin isteği, 2026-11-10: "ABD öğrencilerine Türkçe hiçbir şey gösteremeyiz"): her sayfa açılır, görünen
    // yazıda, düğme etiketlerinde ve yer tutucularda tek bir Türkçe yazı yok; dersler ELA, Matematik, Fen, Sosyal; kelime kartları ve
    // LGS yok; şakalar, fabllar ve şiirler İngilizce. Türkçe hesapların kontrolleri burada çalışmaz (yazılar İngilizce).
    if (typeof LANG !== 'undefined' && LANG === 'en') {
      const TR = /[çğıöşüÇĞİÖŞÜ]/;
      const visibleTurkish = () => {
        // Kişi adları (translate="no", ör. test velisinin adı "ABD Veli") yazı sayılmaz; görünen öbür bütün metin taranır.
        const texts = [];
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          const el = n.parentElement;
          if (!el || el.closest('[translate="no"], script, style, [hidden]') || !el.getClientRects().length) continue;
          texts.push(n.nodeValue);
        }
        const lines = texts.flatMap((s) => s.split('\n')).map((s) => s.trim()).filter((s) => s && (TR.test(s) || looksTurkish(s)));
        const attrs = [...document.querySelectorAll('[aria-label],[placeholder],[title]')].filter((el) => el.offsetParent !== null || el === document.activeElement)
          .flatMap((el) => ['aria-label', 'placeholder', 'title'].map((a) => el.getAttribute(a)).filter(Boolean)).filter((v) => TR.test(v) || looksTurkish(v));
        return [...new Set([...lines, ...attrs])];
      };
      const bad = {};
      for (const tab of allowedTabs().filter((x) => !['konu', 'reasons'].includes(x))) {
        go(tab); await settle();
        if (tab === 'report') {
          for (const c of [...document.querySelectorAll('#app .report-bar .chip')]) {
            c.click(); await wait(250);
            const l = visibleTurkish();
            if (l.length) bad[`report:${c.dataset.tab}`] = l.slice(0, 3);
          }
          [...document.querySelectorAll('#app .report-bar .chip')].find((c) => c.dataset.tab === 'gun')?.click();
        } else {
          if (tab === 'settings') { document.querySelectorAll('#app details').forEach((d) => { d.open = true; }); await wait(300); }
          const l = visibleTurkish();
          if (l.length) bad[tab] = l.slice(0, 3);
        }
        if (state.tab !== tab || /something went wrong|bir şey ters gitti/i.test(pageText())) bad[tab] = [...(bad[tab] || []), 'sayfa açılmadı'];
      }
      check('ABD hesabı: hiçbir sayfada Türkçe yazı yok', !Object.keys(bad).length,
        Object.entries(bad).map(([k, v]) => `${k}: ${v.join(' / ').slice(0, 120)}`).join(' | ') || `${allowedTabs().length} sayfa`);
      go('topics'); await settle();
      const subjects = studentSubjects(state.student);
      // Dersler (2026-11-10): İngilizce Dil Sanatları, Matematik, Fen, Sosyal; Konular sayfasında dördü de, Türk dersi ve LGS yok.
      const tp = pageText();
      check('ABD: dersler ELA, Matematik, Fen, Sosyal; konular Pennsylvania müfredatından', subjects.join() === 'ela,matematik,fen,sosyal'
        && ['english language arts', 'math', 'science', 'social studies'].every((w) => tp.includes(w)) && !/turkish|lgs|history of the turkish/.test(tp), subjects.join());
      check('ABD: İngilizce kelime kartları yok', !allowedTabs().includes('words') && wordsPerDay(state.student) === 0);
      let cardTr = null;
      // Kart sayfaya eklenince çevrilir (docs/i18n.js sayfadaki yazıyı çevirir); bu yüzden önce eklenir, sonra okunur.
      try {
        for (let i = 0; i < 40 && !cardTr; i++) {
          const c = jokeCard();
          document.getElementById('app').append(c); await wait(0);
          if (TR.test(c.textContent)) cardTr = c.textContent.slice(0, 60);
          c.remove();
        }
      } catch (e) { cardTr = e.message; }
      check('ABD: şakalar, bilmeceler, fabllar ve şiirler İngilizce', !cardTr, cardTr || '');
      check('ABD: tarih İngilizce', LOCALE === 'en-US' && /monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|may|june|july|august|september|october|november|december/i
        .test(new Date().toLocaleDateString(LOCALE, { weekday: 'long', month: 'long' })));
      go(rootTab()); await settle();
      check('Sayfada yakalanmamış hata yok', !errors.length, errors.slice(0, 3).join(' | '));
      return results.join('\n');
    }
    const root = rootTab();
    const pages = role === 'student'
      ? { home: ['hata tekrarı', 'konu tekrarı'], upload: ['deneme çöz', 'karma deneme'], send: ['soru ekle', 'kâğıt deneme'],
          topics: ['hangi konuyu çalışmak istersin', 'işlendi'],
          ask: ['yapamadığım sorular', 'beğendiğim sorular', 'kalemle'], paper: ['hangi deneme?'], settings: [], together: ['birlikte bakılacaklar'] }
      : role === 'parent'
        ? { report: ['gün gün çalışma', 'denemeler', 'mesaj'], questions: [], topics: [], upload: ['hangi deneme?', 'kitap sayfası ekle'],
            book: ['kitap sayfası ekle', 'sayfalar'], settings: ['günlük plan', 'aile', 'kelime kartları', 'klavye dersleri', 'kelime kahramanı', 'kahramanı besleme', 'açlığı dondur', 'forma numarası', 'tatilde günlük soru'], together: ['birlikte bakılacaklar'] }
        : { report: ['gün gün çalışma', 'denemeler'], questions: [], topics: [], settings: [], together: ['birlikte bakılacaklar'] };
    if (role === 'student' && wordsPerDay(state.student) > 0) {
      pages.words = ['kelime kartları', 'güç', 'mağaza'];
      pages.shop = ['mağaza', 'kelime altını', 'yolculuk araçları', 'dünyanı süsle'];
    }
    // Kahramanı besleme: açık olan öğrencide (7. sınıfa kadar açık gelir) kahramanın sayfası.
    const feeding = role === 'student' && feedOn(state.student);
    if (feeding) pages.hero = ['kahramanın', 'yemekler', 'tokluk', 'bronz nasıl kazanılır'];
    // Klavye dersleri: klavyeli cihazda (bu tarayıcı bölmesi) sekmesi olan öğrencide.
    const typingTab = role === 'student' && typingPerDay(state.student) > 0 && hasKeyboard();
    if (typingTab) pages.typing = ['on parmak klavye', 'orta sıra', 'kelimeler ve cümleler', 'başla: ders', 'kelime roketi'];
    // İlkokul: okuduğu kitabın sayfaları Yükle sekmesinden gönderilir.
    if (role === 'student' && (state.student?.grade || 8) <= 4) {
      pages.send = [...pages.send, 'okuduğum kitap'];
      pages.read = ['kitap sayfalarını gönder', 'hangi kitap?', 'kitabın sayfaları'];
    }
    // Öğretmen mesaj bırakamaz, aileyi yönetemez.
    if (role === 'teacher') {
      go('report'); await settle();
      check('Öğretmende mesaj kutusu yok', !pageText().includes('mesaj bırak') && !document.getElementById('msg-body')
        && ![...document.querySelectorAll('#app .report-bar .chip')].some((c) => c.dataset.tab === 'mesaj'));
    }
    for (const [tab, must] of Object.entries(pages)) {
      go(tab); await settle();
      const t = pageText();
      const broken = t.includes('bir şey ters gitti');
      const missing = must.filter((m) => !t.includes(m));
      const back = !!document.querySelector('.topbar .back');
      const wantBack = tab !== root || navDepth() > 0;
      check(`Sayfa: ${tab}`, state.tab === tab && !broken && !missing.length && back === wantBack,
        [state.tab !== tab && `açılan ${state.tab}`, broken && 'hata kutusu', missing.length && 'eksik: ' + missing.join(', '),
          back !== wantBack && (back ? 'fazladan Geri' : 'Geri yok')].filter(Boolean).join('; '));
    }

    // Öğrencinin Konular sekmesi salt okunur (konuları veli işaretler, yıllık plana göre kendiliğinden de açılır):
    // işaret kutusu yok. İşlenen bir konuya girip yalnızca o konudan soru çözer; geri tuşu konunun sayfasına döner.
    // Soru cevaplanmadığı için hiçbir şey yazılmaz.
    if (role === 'student') {
      const tabs = [...document.querySelectorAll('nav.tabs button')].map((x) => x.textContent.trim());
      go('topics'); await settle();
      const boxes = document.querySelectorAll('#app input[type=checkbox]').length;
      check('Konular öğrencide salt okunur, Yükle\'nin sağında', tabs.indexOf('Konular') === tabs.indexOf('Yükle') + 1 && !boxes,
        `${tabs.join(', ')}${boxes ? `; ${boxes} işaret kutusu` : ''}`);
      const first = document.querySelector('button.topic-row.go');
      if (first) {
        first.click(); await settle();
        const start = [...document.querySelectorAll('button')].find((x) => /^Bu konudan \d+ soru çöz$/.test(x.textContent));
        if (start) {
          const topicId = state.topicId;
          start.click(); await settle();
          const only = !!state.session && state.session.track === 'practice' && state.session.entries.every((en) => en.question.topic_id === topicId);
          history.back(); await settle();
          check('Konu çalışması: yalnızca o konudan sorular, geri tuşu konuya döner', only && !state.session && state.tab === 'konu' && !history.state?.overlay,
            `açılan ${state.tab}`);
        } else check('Konu çalışması', state.tab === 'konu' && !pageText().includes('bir şey ters gitti'), 'konuda soru yok, oturum atlandı');
      } else check('Konu çalışması', true, 'işlenen konu yok, atlandı');
    }

    // Kahramanı besleme (velinin isteği, 2026-11-09). Açıkken: ana sayfada selamın altında kahramanın kartı (çizim, söz,
    // tokluk çubuğu, bronz, düğme; düğme kahramanın sayfasını açar); sayfada kahraman, altı yemekli raf, tokluk ve bronz;
    // İngilizce sayfasındaki kahramanın altında tokluk ve "Besle". Kapalıyken kart görünmez, sayfa "kapalı" der. Yemeğe
    // dokunulmaz: hiçbir şey yazılmaz.
    if (role === 'student') {
      go('home'); await settle();
      { // BİLSEM kartı (2026-12-07, "BİLSEM sorularını bulamadım"): açık çocukta ana sayfada, kapalıda yok; sorular başka karta karışmaz.
        const bOn = bilsemPerDay(state.student) > 0, bCard = document.querySelector('#app section.task[data-track="bilsem"]');
        const mixed = ['topic', 'extra'].some((k) => (state.cache?.[k]?.entries || []).some((e) => e.question?.subject === 'bilsem'));
        check('BİLSEM kartı: açık çocukta ana sayfada ayrı kart, kapalıda yok', bOn ? !!bCard && /BİLSEM/.test(bCard.textContent) && !mixed : !bCard,
          `BİLSEM ${bOn ? 'açık' : 'kapalı'}, kart ${bCard ? 'var' : 'yok'}, ${state.cache?.bilsem?.entries?.length ?? 0} soru`);
      }
      for (let i = 0; i < 40 && feeding && document.querySelector('.feed-home')?.hidden; i++) await wait(150);
      const card = document.querySelector('.feed-home');
      if (feeding) {
        const btn = card?.querySelector('button');
        const drawn = !!card && !card.hidden && !!card.querySelector('.feed-face svg.hero') && !!card.querySelector('.feed-bar i')
          && (card.querySelector('.feed-say')?.textContent.length || 0) > 10 && /🥉 \d+/.test(card.textContent);
        const above = !!card && !!document.querySelector('#app section.task') && !!(card.compareDocumentPosition(document.querySelector('#app section.task')) & 4);
        btn?.click(); await settle();
        const foods = [...document.querySelectorAll('.feed-shelf .feed-food')];
        const page = state.tab === 'hero' && foods.length === FEED_FOODS.length && foods.every((x) => /🥉 \d+/.test(x.textContent))
          && !!document.querySelector('.feed-hero .hero-scene svg.hero') && !!document.querySelector('.feed-hero .feed-say.bubble')
          && /Tokluk: /.test(document.getElementById('app').textContent);
        check('Kahramanı besleme: ana sayfada kahramanın kartı (selamın altında), düğmesi kahramanın sayfasını açar: kahraman, yemek rafı, tokluk, bronz',
          drawn && above && page, [!drawn && 'kart eksik', !above && 'kart tekrarların altında', !page && `sayfa eksik (açılan ${state.tab}, ${foods.length} yemek)`].filter(Boolean).join('; '));
        const faces = ['mutlu', 'iyi', 'ac', 'cokac'].map((key, i) => heroSvg(state.student.avatar, 3, state.student.hero_look, { key, form: [1, 0.8, 0.5, 0.2][i] }));
        check('Kahramanı besleme: tok, iyi, aç ve çok aç kahraman farklı çizilir; besleme dışında çizim değişmez',
          new Set(faces).size === 4 && heroSvg(state.student.avatar, 3, state.student.hero_look) === heroSvg(state.student.avatar, 3, state.student.hero_look, undefined));
        if (wordsPerDay(state.student) > 0) {
          go('words'); await settle();
          check('Kahramanı besleme: İngilizce sayfasında kahramanın altında tokluk ve "Besle"',
            !!document.querySelector('.feed-strip .feed-bar') && [...document.querySelectorAll('.feed-strip button')].some((x) => x.textContent === 'Besle'));
        }
      } else if (!armyOn(state.student)) {
        go('hero'); await settle();
        check('Kahramanı besleme kapalıyken ana sayfada kart yok, kahramanın sayfası "kapalı" der',
          (!card || card.hidden) && pageText().includes('kahramanı besleme kapalı') && !document.querySelector('.feed-shelf'));
      }
    }
    // Asker kahraman (velinin isteği, 2026-11-13). Açıkken: kahramanın kartında numara ya da rütbe satırı, kahraman
    // numarasıyla ya da üniformasıyla çizilir; kahramanın sayfasında asker kartı. Kol seçilmez: hiçbir şey yazılmaz.
    if (role === 'student' && armyOn(state.student)) {
      go('home'); await settle();
      for (let i = 0; i < 40 && document.querySelector('.feed-home')?.hidden; i++) await wait(150);
      const card = document.querySelector('.feed-home');
      const line = !!card && !card.hidden && !!card.querySelector('.army-line') && /numara|Forma|100/i.test(card.querySelector('.army-line').textContent)
        && /numara \d+/.test(card.querySelector('.feed-face svg.hero')?.getAttribute('aria-label') || '');
      document.querySelector('.party button')?.click(); // kutlama açıldıysa kapat (yalnızca bu cihazdaki kayıt değişir)
      go('hero'); await settle();
      const ac = document.querySelector('.army-card');
      // Madalya rafı (2026-11-14): on madalya; kazanılanlar numaraya uyar (asker değilken; kol seçme töreninde raf yok).
      const tiles = ac ? ac.querySelectorAll('.army-medals .army-medal-tile') : [];
      const earned = ac ? ac.querySelectorAll('.army-medal-tile.earned').length : -1, pts = armyCache.get(state.student.id)?.points ?? 0;
      const medalsOk = ac?.querySelector('.army-corps') ? true : tiles.length === 10 && earned === armyMedals(pts);
      check('Asker kahraman: kartta numara satırı, kahraman numarasıyla çizili; kahramanın sayfasında asker kartı ve madalya rafı',
        line && !!ac && /Asker kahraman|Askerlik töreni|Numara \d+/.test(ac.textContent) && !!ac.querySelector('.feed-bar, .army-corps, .army-badge') && medalsOk,
        [!line && 'kart satırı ya da numara eksik', !ac && 'asker kartı yok', !medalsOk && `madalya rafı (${tiles.length} madalya, ${earned} kazanılmış, numara ${pts})`].filter(Boolean).join('; '));
      document.querySelector('.party button')?.click();
      // Uzaylı savaşı (ikinci aşama): asker olmayan çocukta oturum sonu kartı gizli kalır. Oyunun kendisi sayfada kurulup
      // oynanır (asker gibi davranan sahte profil; hiçbir şey yazılmaz): başlangıç kartı, mermi sayısı, başını çıkaran
      // uzaylıya dokununca mermi azalır, "Atla" sonu yazar.
      const st = await loadArmy().catch(() => null);
      const bc = battleCard(5, 1, 0);
      document.body.append(bc);
      await wait(2500);
      const hiddenOk = armyCorps(st?.corps) ? !bc.hidden : bc.hidden;
      bc.remove();
      const game = battleGame(battleSetup(8, 2, 1, 'session', state.student.grade), { ...state.student, hero_corps: 'kara' }, 3, {});
      game.style.cssText = 'position: fixed; left: 0; top: 0; width: 360px; z-index: 99';
      document.body.append(game);
      const startOk = /Uzaylılar geldi/.test(game.textContent) && game.querySelector('.battle-hud b')?.textContent === '7';
      game.start();
      const box = game.querySelector('.battle'), els = [...box.querySelectorAll('.battle-trooper')];
      let shot = false;
      for (let i = 0; i < 50 && !shot; i++) {
        await wait(100);
        const k = game.peekState().aliens.indexOf('up');
        if (k < 0) continue;
        const r = els[k].getBoundingClientRect();
        box.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + 14 }));
        shot = game.peekState().bullets === 6;
      }
      game.querySelector('.battle-under button').click();
      const endOk = /Savaşı atladın/.test(game.querySelector('.battle-banner')?.textContent || '') && game.peekState().over;
      game.remove();
      check('Uzaylı savaşı: asker değilken oturum sonu kartı gizli; oyun başlar, uzaylıya dokununca mermi azalır, "Atla" biter',
        hiddenOk && startOk && shot && endOk, [!hiddenOk && 'kart görünürlüğü yanlış', !startOk && 'başlangıç kartı', !shot && 'atış', !endOk && 'atla'].filter(Boolean).join('; '));
      // Antrenman (2026-11-16): asker olmayan çocukta cevabın altındaki sahne. Sahte oturumla kurulur (cevap yazılmaz): doğruda
      // eldiven ve "POF", yanlışta düşüp kalkar, "Hadi bir daha deneyelim!"; 70'ten sonra torba yerine uzaylı. Askerse ya da
      // hareket azaltılmışsa yer boş kalır. Düşüş sahnesinin animasyonları ileri sarılır (bölme gizliyken animasyon ilerlemez).
      const t1 = trainSlot({ streak: 1 }, true), t2 = trainSlot({ streak: 0, falls: 1 }, false);
      t1.style.cssText = 'position: fixed; left: 0; top: 0; width: 360px; z-index: 99';
      t2.style.cssText = 'position: fixed; left: 0; top: 150px; width: 360px; z-index: 99';
      document.body.append(t1, t2);
      const noTrain = reduceMotion() || armyCorps(st?.corps) || (st?.points ?? 0) >= ARMY_SOLDIER;
      let glove = false, fallSay = '';
      for (let i = 0; i < 50 && !noTrain && !(glove && fallSay); i++) {
        await wait(100);
        glove ||= !!t1.querySelector('.train-glove, .train-pow');
        t2.getAnimations({ subtree: true }).forEach((a) => { try { a.finish(); } catch (e) { /* bitmiş */ } });
        fallSay = t2.querySelector('.train-say.on')?.textContent || '';
      }
      const partnerOk = noTrain || !!t1.querySelector(st.points >= TRAIN_ALIEN_AT ? '.train-alien' : '.train-bag');
      const trainOk = noTrain ? !t1.firstChild && !t2.firstChild
        : !!t1.querySelector('.train-hero svg') && glove && partnerOk && /Hadi bir daha deneyelim|Let's try again/.test(fallSay);
      t1.remove(); t2.remove();
      check('Antrenman: asker olana kadar cevabın altında; doğruda yumruk, yanlışta düşüp "Hadi bir daha deneyelim!", 70\'ten sonra uzaylı',
        trainOk, noTrain ? 'asker ya da hareket azaltılmış: sahne yok' : [!glove && 'yumruk yok', !partnerOk && 'partner yanlış', !fallSay && 'düşüş sözü yok'].filter(Boolean).join('; '));
      // Kombolar ve eski torba (2026-11-18): yeni kombolar kendi sporunun salonunda (köşede sporun adı), vuruşlar sayılır;
      // oturumun sonuna doğru torba yamalı ve bantlı, yırtıktan kum akar, vuruşta yığın büyür, kum ilk dökülünce "Eyvah, kum
      // dökülüyor!". Uzaylıda kum yok. Sahneler sayfada kurulur, animasyonlar ileri sarılır (cevap yazılmaz).
      if (!reduceMotion()) {
        const moves = ['onetwo', 'uppercut', 'knee', 'front', 'axe', 'back', 'lowkick', 'double', 'tornado', 'flying'];
        const scs = moves.map((m, i) => trainScene(m, 3, state.student, 1, { partner: i % 5 === 4 ? 'alien' : 'bag', wear: { stage: 3, spill: 2 }, sand: 1 }));
        scs.forEach((s, i) => { s.style.cssText = `position: fixed; left: 0; top: ${(i % 5) * 136}px; width: 360px; z-index: 99`; document.body.append(s); });
        const done = scs.map(() => false);
        scs.forEach((s, i) => s.play().then(() => { done[i] = true; }));
        for (let i = 0; i < 160 && !done.every(Boolean); i++) {
          await wait(50);
          scs.forEach((s) => s.getAnimations({ subtree: true }).forEach((a) => { try { a.finish(); } catch (e) { /* bitmiş */ } }));
        }
        await wait(1200); // ileri sarılan sahnelerde son vuruşlar zamanlayıcıyla gelir
        const bad = scs.map((s, i) => {
          const bag = !s.classList.contains('train-alien');
          const sportOk = !!s.querySelector('.train-sport')?.textContent && [...s.classList].some((c) => c.startsWith('s-'));
          const countOk = /×[2-9]/.test(s.querySelector('.train-count')?.textContent || '');
          const sandOk = bag ? !!s.querySelector('.train-sand.pour') && Number(s.querySelector('.train-pile')?.style.scale) > 0.32 : !s.querySelector('.train-sand, .train-pile');
          const sayOk = !bag || /Eyvah, kum dökülüyor|Uh-oh, the sand is spilling/.test(s.querySelector('.train-say.on')?.textContent || '');
          return sportOk && countOk && sandOk && sayOk ? null : `${moves[i]}:${[!sportOk && 'spor', !countOk && 'sayı', !sandOk && 'kum', !sayOk && 'söz'].filter(Boolean).join('+')}`;
        }).filter(Boolean);
        scs.forEach((s) => s.remove());
        // Oturumun sonunda (son soru) cevap sahnesi: torba kum döker; kombo sırası sayılır.
        const ssEnd = { streak: 2, entries: Array(10).fill(0), index: 9 };
        const t3 = trainSlot(ssEnd, true);
        t3.style.cssText = 'position: fixed; left: 0; top: 0; width: 360px; z-index: 99';
        document.body.append(t3);
        for (let i = 0; i < 30 && !noTrain && !t3.querySelector('.train'); i++) await wait(100);
        const kumBag = !!t3.querySelector('.train-bag');
        const endOk = noTrain ? !t3.firstChild : ssEnd.trainSeen?.[1] === 0 && ssEnd.bagN === 1 && ssEnd.sandN === 1 && !!t3.querySelector('.train')
          && (!kumBag || (!!t3.querySelector('.train-sand.pour') && !!t3.querySelector('.train-pile') && !!t3.querySelector('.train-sport')));
        t3.remove();
        check('Antrenman kombolar ve eski torba: her kombo kendi sporunun salonunda, vuruşlar sayılır; oturum sonunda torbadan kum akar, yığın büyür, "Eyvah, kum dökülüyor!"',
          !bad.length && endOk, [bad.join(', '), !endOk && 'oturum sonu sahnesi'].filter(Boolean).join('; '));
      }
      // Bale (2026-11-18): sahne sayfada kurulur (kahramanın görünüşüyle): yalnızken bar, piruet; uzaylıyla sıçrama ve düşüşte
      // "Hihi!", kalkınca "Hadi bir daha deneyelim!". Dans oyunu: uzaylı gösterir, yanlış tuşta yeniden gösterir, yön tuşlarıyla
      // doğru sıra turu bitirir. Hiçbir şey yazılmaz; çocuğun kendi dans kartı 70'ten önce ya da kum torbasında gizli.
      if (!reduceMotion()) {
        const b1 = balletScene('spin', 1, state.student, { partner: 'solo' }), b2 = balletScene('fall', 0, state.student, { partner: 'alien', n: 0 });
        const b3 = balletScene('leap', 3, state.student, { partner: 'alien' });
        [b1, b2, b3].forEach((b, i) => { b.style.cssText = `position: fixed; left: 0; top: ${i * 140}px; width: 360px; z-index: 99`; document.body.append(b); b.play(); });
        let hihi = false, spun = false;
        for (let i = 0; i < 60 && !/Hadi bir daha deneyelim|Let's try again/.test(b2.querySelector('.train-say.on')?.textContent || ''); i++) {
          await wait(100);
          hihi ||= b2.querySelector('.train-say')?.textContent === 'Hihi!';
          spun ||= !!b1.querySelector('.ballet-spark');
        }
        const sceneOk = !!b1.querySelector('.ballet-hero svg') && !!b1.querySelector('.ballet-barre svg') && spun && hihi
          && /Hadi bir daha deneyelim|Let's try again/.test(b2.querySelector('.train-say')?.textContent || '') && /Büyük sıçrama|Grand jeté/.test(b3.querySelector('.train-say')?.textContent || '');
        [b1, b2, b3].forEach((b) => b.remove());
        const vals = [0.1, 0.6, 0.3];
        const dg = danceGame(danceSetup(3, 4), state.student, { speed: 0.05, rnd: (() => { let k = 0; return () => vals[k++ % 3]; })() });
        dg.style.cssText = 'position: fixed; left: 0; top: 0; width: 360px; z-index: 99; background: #fff';
        document.body.append(dg);
        const startOk = /3 hareket|tur var|round/.test(dg.textContent) && dg.querySelectorAll('.dance-pad:disabled').length === 4;
        const until = async (f, n = 150) => { for (let i = 0; i < n && !f(); i++) await wait(100); return f(); };
        dg.start();
        const played = await until(() => dg.peekState().phase === 'play');
        const seq = dg.peekState().seq, wrongKey = ['left', 'up', 'down', 'right'].find((m) => m !== seq[0]);
        dg.querySelector(`.dance-pad[data-m="${wrongKey}"]`).click();
        const retried = await until(() => dg.peekState().tries === 1 && dg.peekState().phase === 'play');
        const key = { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown' };
        for (const m of seq) document.dispatchEvent(new KeyboardEvent('keydown', { key: key[m], bubbles: true, cancelable: true }));
        const finished = await until(() => dg.peekState().over);
        const endOk = finished && dg.peekState().won === 1 && /Hepsini yaptın|did them all/.test(dg.querySelector('.dance-banner').textContent);
        dg.remove();
        const card = danceCard(5);
        document.body.append(card);
        await wait(1500);
        const stNow = armyCache.get(state.student.id);
        const cardOk = trainStyle(state.student) === 'balerin' && (stNow?.points ?? 0) >= TRAIN_ALIEN_AT && trainOn(state.student, stNow) ? !card.hidden : card.hidden;
        card.remove();
        check('Bale: piruet ve bar, uzaylıyla düşüşte "Hihi!" ve "Hadi bir daha deneyelim!"; dans oyunu yanlışta yeniden gösterir, yön tuşlarıyla tur biter; kart yalnız balerinde 70\'ten sonra',
          sceneOk && startOk && played && retried && endOk && cardOk,
          [!sceneOk && 'sahne', !startOk && 'başlangıç', !played && 'gösteri bitmedi', !retried && 'yanlışta yeniden gösterme', !endOk && `tur (${JSON.stringify(dg.peekState())})`, !cardOk && 'kart görünürlüğü'].filter(Boolean).join('; '));
      }
    } else if (role === 'student') {
      go('hero'); await settle();
      check('Asker kahraman kapalıyken asker kartı yok', !document.querySelector('.army-card, .army-line'));
    }
    // Kim çözüyor (velinin isteği, 2026-11-16): velinin ya da öğretmenin ekranındaki Birlikte çöz kartında şıkka dokununca
    // sorulur; veli denerse hiçbir şey kaydedilmez, öğrenci çözerse cevap öğrencinin adına kaydedilir. Kayıt sahte: sb.from
    // test boyunca taklit edilir, veritabanına hiçbir şey gitmez.
    if ((role === 'parent' || role === 'teacher') && state.student) {
      const realFrom = sb.from, writes = [], savedSolver = state.solver;
      sb.from = (t) => ({ insert: (row) => { writes.push([t, row]); return Promise.resolve({ data: null, error: null }); } });
      const mk = () => studyCard({ content: h('p', {}, 'Örnek soru'), choices: { A: '1', B: '2' }, answer: 'B', chosen: 'A', questionId: '00000000-0000-0000-0000-000000000000' }, null);
      try {
        state.solver = null;
        const c1 = mk();
        document.body.append(c1);
        c1.querySelector('.choice[data-k="B"]').click();
        await wait(150);
        const dlg = document.querySelector('.ask');
        const asked = !!dlg && /kim çözüyor/i.test(dlg.textContent) && /Öğrenci \(/.test(dlg.textContent) && /(Veli|Öğretmen) deniyor/.test(dlg.textContent);
        [...(dlg?.querySelectorAll('button') || [])].find((b) => /deniyor/.test(b.textContent))?.click();
        await wait(250);
        const adultOk = writes.length === 0 && /kaydedilmedi/.test(c1.textContent) && /Çözen: (veli|öğretmen)/.test(c1.textContent);
        c1.remove();
        state.solver = null;
        const c2 = mk();
        document.body.append(c2);
        c2.querySelector('.choice[data-k="A"]').click();
        await wait(150);
        [...document.querySelectorAll('.ask button')].find((b) => /Öğrenci/.test(b.textContent))?.click();
        await wait(250);
        const studentOk = writes.length === 1 && writes[0][0] === 'reviews' && writes[0][1].track === 'check' && writes[0][1].student_id === sid();
        c2.remove();
        check('Kim çözüyor: Birlikte çöz kartında şıkka dokununca sorar; veli denerse kaydedilmez, öğrenci çözerse öğrencinin adına kaydedilir',
          asked && adultOk && studentOk, [!asked && 'soru çıkmadı', !adultOk && 'veli denemesi', !studentOk && `öğrenci cevabı (${writes.length} kayıt)`].filter(Boolean).join('; '));
      } finally {
        sb.from = realFrom;
        state.solver = savedSolver;
        document.querySelector('.ask')?.remove();
      }
    }
    // Kahramanın türü (velinin isteği, 2026-11-18): velinin Günlük plan → "Kahraman" satırında Kapalı / Asker / Balerin;
    // seçili gelen çocuğun şimdiki ayarı (kız kahramanda balerin), altında seçilenin açıklaması. Değiştirince kaydedilecek
    // değerler hero_army ve train_style. Kaydetmeden denenir.
    if (role === 'parent' && state.student) {
      const s = state.student, row = armySetting(s);
      const sel = row.querySelector('select[aria-label]'), about = () => row.querySelector('p')?.textContent || '';
      const pick = (v) => { sel.value = v; sel.dispatchEvent(new Event('change')); return row.value(); };
      const def = !!sel && sel.value === heroKind(s) && !Object.keys(row.value()).length && about().length > 20;
      const was = about();
      const other = sel && (heroKind(s) === 'balerin' ? 'asker' : 'balerin');
      const up = sel ? pick(other) : {};
      const changed = !!sel && up.train_style === (other === 'balerin' ? 'balerin' : 'torba') && (armyOn(s) ? !('hero_army' in up) : up.hero_army === true) && about() !== was;
      const off = sel ? pick('kapali') : {};
      const closed = !!sel && (armyOn(s) ? off.hero_army === false : !('hero_army' in off)) && !('train_style' in off);
      if (sel) pick(heroKind(s));
      check('Kahraman: velinin satırında Kapalı / Asker / Balerin; seçili gelen şimdiki ayar, açıklama seçime göre, değişince kaydedilir', def && changed && closed,
        [!sel && 'seçim yok', sel && !def && 'varsayılan yanlış', sel && !changed && 'tür değişikliği kaydedilmiyor', sel && !closed && 'kapatma yanlış'].filter(Boolean).join('; '));
    }
    // Soru beğenisi (velinin isteği, 2026-11-16): öğrencide cevaptan sonra "Bu soru nasıldı? 👍 👎"; dokununca kaydedilir,
    // değiştirilebilir, 👎'de neden kutusu açılır ve "Gönder" nedeni yazar. Veli ve öğretmende yok. Kayıt sahte: sb.from test
    // boyunca taklit edilir, veritabanına hiçbir şey gitmez.
    {
      const realFrom = sb.from, writes = [];
      sb.from = (t) => ({ upsert: (row) => { writes.push([t, row]); return Promise.resolve({ data: null, error: null }); } });
      const qid = '00000000-0000-0000-0000-000000000000';
      try {
        const vr = voteRow(qid);
        if (role !== 'student') check('Soru beğenisi veli ve öğretmende yok', vr === null);
        else {
          document.body.append(vr);
          const [up, down] = vr.querySelectorAll('button.chip');
          const why = vr.querySelector('textarea')?.parentElement;
          const startOk = /Bu soru nasıldı/.test(vr.textContent) && !!up && !!down && why?.hidden;
          up.click(); await wait(150);
          const upOk = writes.length === 1 && writes[0][0] === 'question_votes' && writes[0][1].vote === 1 && writes[0][1].note === null
            && writes[0][1].student_id === sid() && writes[0][1].question_id === qid && up.getAttribute('aria-pressed') === 'true'
            && !vr.querySelector('span.small.muted[hidden]') && why.hidden;
          // 👍'den sonra yıldız satırı açılır (velinin isteği, 2026-12-04): 6 yıldız, dokunulan sayı kadar dolar ve kaydedilir.
          const starRow = vr.querySelector('.vote-stars'), starBtns = [...vr.querySelectorAll('button.vote-star')];
          const starsShown = !!starRow && !starRow.hidden && starBtns.length === 6 && writes[0][1].stars === null;
          starBtns[3]?.click(); await wait(150);
          const starOk = starsShown && writes.length === 2 && writes[1][1].vote === 1 && writes[1][1].stars === 4
            && starBtns.filter((b) => b.getAttribute('aria-pressed') === 'true').length === 4;
          down.click(); await wait(150);
          const downOk = writes.length === 3 && writes[2][1].vote === -1 && writes[2][1].stars === null && !why.hidden && starRow.hidden
            && down.getAttribute('aria-pressed') === 'true' && up.getAttribute('aria-pressed') === 'false';
          vr.querySelector('textarea').value = '  çok uzundu  ';
          [...vr.querySelectorAll('button')].find((b) => b.textContent === 'Gönder')?.click(); await wait(150);
          const noteOk = writes.length === 4 && writes[3][1].vote === -1 && writes[3][1].note === 'çok uzundu';
          vr.remove();
          check('Soru beğenisi: 👍 hemen kaydedilir, yıldız satırı açılır ve 6 yıldızdan seçilen kaydedilir; 👎\'ye değiştirilince yıldızlar kapanır, neden kutusu açılır ve "Gönder" nedeni yazar',
            startOk && upOk && starOk && downOk && noteOk, [!startOk && 'başlangıç', !upOk && '👍', !starOk && 'yıldız', !downOk && '👎', !noteOk && `neden (${writes.length} kayıt)`].filter(Boolean).join('; '));
        }
      } finally {
        sb.from = realFrom;
      }
    }
    // Adım adım çözüm (velinin isteği, 2026-11-16): kısa çözümün altında "Adım adım anlat"; adımlar tek tek açılır, şekil
    // çizilir, sonda "Baştan anlat". Adımlar sayfada verilir (veritabanına bir şey gitmez). Her rolde.
    {
      const box = solutionBox('Kısa çözüm', null, { steps: [{ text: 'Birinci adım.' }, { text: 'İkinci adım.', fig: { type: 'numberline', from: 0, to: 10, jumps: [{ from: 0, to: 5, label: '+5' }] } }] });
      document.body.append(box);
      const open = box.querySelector('.steps-open');
      open?.click();
      const first = box.querySelectorAll('.step').length === 1 && /Adım 1 \/ 2/.test(box.textContent);
      [...box.querySelectorAll('button')].find((b) => /Sonraki adım/.test(b.textContent))?.click();
      const second = box.querySelectorAll('.step').length === 2 && !!box.querySelector('.step.now .step-svg') && /Baştan anlat/.test(box.textContent);
      box.remove();
      check('Adım adım çözüm: kısa çözümün altında düğme, adımlar tek tek açılır, şekil çizilir, sonda "Baştan anlat"', !!open && first && second,
        [!open && 'düğme yok', !first && 'ilk adım', !second && 'ikinci adım ya da şekil'].filter(Boolean).join('; '));
    }
    // Konu anlatımı (velinin isteği, 2026-12-05; lesson.js): ön bilgi sorusu bilinmezse temel yeniden anlatılır ve o
    // temelin anlatımı önerilir; kartlar tek tek açılır, ara soru çözülmeden sonraki karta geçilmez; beş soru türü
    // (şık, hepsini işaretle, kutulara ayır, sırala, sayı yaz) dokunarak çözülür; üç yanlışta doğrusu gösterilir.
    // Anlatım sayfada verilir (veritabanına bir şey gitmez). Her rolde.
    {
      const ask = (kind, more) => ({ kind, q: 'Soru?', yes: 'Evet, doğru.', no: 'İpucu.', ...more });
      const L = lessonClean({ topic_id: 'g4.test.konu', summary: 'Özet.',
        pre: [{ ask: ask('multi', { items: ['taş', 'su', 'sevinç', 'hava'], right: [0, 1, 3] }), brush: 'Temel anlatım.', fig: { type: 'pie', parts: 4, taken: 1, label: '4 dilimden 1 dilim' }, topic_id: 'g3.test.temel' }],
        cards: [
          { text: 'Kart bir.', ask: ask('choice', { choices: { A: 'a', B: 'b', C: 'c', D: 'd' }, answer: 'B' }) },
          { text: 'Kart iki.', fig: { type: 'table', head: ['Hâl', 'Örnek'], rows: [['Katı', 'taş']] }, ask: ask('sort', { buckets: ['Katı', 'Sıvı'], items: [{ t: 'buz', b: 0 }, { t: 'süt', b: 1 }, { t: 'taş', b: 0 }, { t: 'ayran', b: 1 }] }) },
          { text: 'Kart üç.', ask: ask('order', { items: ['1 g', '1 kg', '1 ton'] }) },
          { text: 'Kart dört.', ask: ask('number', { answer: 300, unit: 'cm' }) },
          { text: 'Aklında kalsın.' }] });
      const seen = { pre: null, done: false, prog: null };
      const box = lessonView(L, { preLesson: () => 'Temel konu', onPre: (t, stage) => { seen.pre = [t, stage]; }, onDone: () => { seen.done = true; }, onProgress: (p) => { seen.prog = p; } });
      document.body.append(box);
      const btn = (text) => [...box.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(text));
      const msg = () => box.querySelector('.lesson-msg')?.textContent || '';
      // Ön bilgi: eksik seçim yanlış sayılır; temel anlatılır, "Önce bunu öğrenelim" çıkar.
      btn('taş')?.click(); btn('Kontrol et')?.click();
      const preOk = !!box.querySelector('.lesson-brush .step-fig svg') && box.querySelectorAll('.lesson-brush .step-fig svg path').length >= 4 && box.querySelectorAll('.lesson-chip.right').length === 3 && !!btn('📖 Önce bunu öğrenelim: Temel konu');
      btn('📖 Önce')?.click();
      const preGo = seen.pre?.[0] === 'g3.test.temel' && seen.pre?.[1] === 1;
      btn('Devam')?.click();
      // Şık: soru çözülmeden "Sonraki" kapalı; yanlışta ipucu, doğruda neden.
      const locked = btn('Sonraki')?.disabled === true;
      btn('A')?.click(); const hint = msg() === 'İpucu.';
      btn('B')?.click(); const choiceOk = locked && hint && msg() === 'Evet, doğru.' && btn('Sonraki')?.disabled === false;
      btn('Sonraki')?.click();
      // Kutulara ayır: her madde doğru kutuya; şekil (tablo) çizilir.
      const figOk = !!box.querySelector('.step-table');
      for (let k = 0; k < 8 && box.querySelector('.lesson-item'); k++) {
        const t = box.querySelector('.lesson-item').textContent;
        box.querySelectorAll('.lesson-bucket')[L.cards[1].ask.items.find((i) => i.t === t).b].click();
      }
      const sortOk = figOk && box.querySelectorAll('.lesson-placed').length === 4 && box.querySelector('.lesson-ask').classList.contains('done');
      btn('Sonraki')?.click();
      // Sırala: üç yanlışta doğru sıra gösterilir.
      for (let k = 0; k < 3; k++) [...box.querySelectorAll('.lesson-chips .lesson-chip')].find((b) => b.textContent === '1 ton')?.click();
      const orderOk = [...box.querySelectorAll('.lesson-ordered li')].map((x) => x.textContent).join('<') === '1 g<1 kg<1 ton' && /Birlikte bakalım/.test(msg());
      btn('Sonraki')?.click();
      // Sayı yaz.
      const num = box.querySelector('.lesson-num');
      if (num) { num.value = '30'; btn('Kontrol et')?.click(); }
      const numHint = msg() === 'İpucu.';
      if (num) { num.value = '300'; btn('Kontrol et')?.click(); }
      const numOk = numHint && msg() === 'Evet, doğru.';
      btn('Sonraki')?.click(); btn('Bitir')?.click();
      const endOk = /Anlatımı bitirdin/.test(box.textContent) && seen.prog?.finished === true && seen.prog?.preMissed === 1 && seen.prog?.askWrong === 5;
      btn('Bu konudan soru çöz')?.click();
      box.remove();
      check('Konu anlatımı: ön bilgi bilinmezse temel anlatılır ve temelin anlatımı önerilir; kartlar tek tek, soru çözülmeden geçilmez; şık, kutulara ayırma, sıralama (üç yanlışta doğrusu), sayı yazma; bitişte "soru çöz"',
        preOk && preGo && choiceOk && sortOk && orderOk && numOk && endOk && seen.done,
        [!preOk && 'ön bilgi', !preGo && 'temele yönlendirme', !choiceOk && 'şık', !sortOk && 'kutulara ayırma ya da şekil', !orderOk && 'sıralama', !numOk && 'sayı', !endOk && `bitiş (${JSON.stringify(seen.prog)})`, !seen.done && 'bitiş düğmesi'].filter(Boolean).join('; '));
    }
    // Şekil tablosu dar ekranda kartın dışına taşmaz: uzun hücre alt satıra geçer (v152).
    if (typeof stepFigure === 'function') {
      const wrap = document.createElement('div');
      wrap.style.cssText = 'position:absolute;left:-9999px;top:0;width:280px';
      wrap.innerHTML = `<div class="step-fig">${stepFigure({ type: 'table', head: ['Neye göre?', '1. grup', '2. grup'], rows: [['Rengine göre', 'kırmızı top, kırmızı kalem', 'mavi top, mavi kalem']] }, true)}</div>`;
      document.body.appendChild(wrap);
      const fig = wrap.firstChild, wide = fig.scrollWidth, room = fig.clientWidth;
      wrap.remove();
      check('Şekil tablosu dar ekranda kartın dışına taşmaz', wide <= room + 1, `tablo ${wide}, kart ${room}`);
    }
    // Konu anlatımının iki yolu (velinin isteği, 2026-12-05: "iyi öğrenciye daha az detaylı, kötü öğrenciye detaylı"):
    // iyi giden çocuk yalnızca ana kartları görür; o derste zayıf giden baştan bütün kartları; kısa yoldaki çocuk ara
    // sorularda ikinci yanlışında ya da "Daha ayrıntılı anlat" deyince ayrıntı kartlarını da görür. Her rolde.
    {
      const ask = { kind: 'choice', q: 'Soru?', choices: { A: 'a', B: 'b', C: 'c', D: 'd' }, answer: 'B', yes: 'Evet.', no: 'İpucu.' };
      const L = lessonClean({ topic_id: 'g4.test.yol', summary: 'Özet.', pre: [],
        cards: [{ text: 'Ana bir.', ask }, { text: 'Ayrıntı bir.', extra: true }, { text: 'Ana iki.', ask }, { text: 'Ayrıntı iki.', extra: true }, { text: 'Aklında kalsın.' }] });
      const open = (opts) => { const box = lessonView(L, opts); document.body.append(box); return box; };
      const btn = (box, text) => [...box.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(text));
      const label = (box) => box.querySelector('.label')?.textContent || '';
      // İyi giden: kısa yol, üç kart.
      let prog = null;
      let box = open({ recent: { n: 30, right: 28 }, onProgress: (p) => { prog = p; } });
      const shortStart = /Kart 1 \/ 3/.test(label(box)) && !!btn(box, 'Daha ayrıntılı anlat');
      btn(box, 'B')?.click(); btn(box, 'Sonraki')?.click();
      const skipped = /Ana iki/.test(box.textContent) && /Kart 2 \/ 3/.test(label(box));
      // İki yanlış deneme: ayrıntılı yola döner, sonraki ayrıntı kartı gelir.
      btn(box, 'A')?.click(); btn(box, 'C')?.click(); btn(box, 'B')?.click();
      btn(box, 'Sonraki')?.click();
      const widened = /Ayrıntı iki/.test(box.textContent) && /\/ 5/.test(label(box)) && prog?.path === 'full';
      box.remove();
      // "Daha ayrıntılı anlat": hemen bütün kartlar.
      box = open({ recent: null });
      btn(box, 'Daha ayrıntılı anlat')?.click();
      const asked = /Kart 1 \/ 5/.test(label(box)) && !btn(box, 'Daha ayrıntılı anlat');
      box.remove();
      // O derste zayıf giden ve "Anlamadım" diyen: baştan ayrıntılı.
      box = open({ recent: { n: 30, right: 12 } });
      const weak = /Kart 1 \/ 5/.test(label(box));
      box.remove();
      box = open({ recent: { n: 30, right: 30 }, detail: true });
      const detail = /Kart 1 \/ 5/.test(label(box));
      box.remove();
      // Kısa yoldan bitiren: "Ayrıntılı anlat" bütün kartlarla baştan başlatır.
      box = open({ recent: null });
      btn(box, 'B')?.click(); btn(box, 'Sonraki')?.click(); btn(box, 'B')?.click(); btn(box, 'Sonraki')?.click(); btn(box, 'Bitir')?.click();
      const endShort = /Anlatımı bitirdin/.test(box.textContent) && !!btn(box, 'Ayrıntılı anlat');
      btn(box, 'Ayrıntılı anlat')?.click();
      const again = /Kart 1 \/ 5/.test(label(box));
      box.remove();
      check('Konu anlatımının iki yolu: iyi giden kısa yoldan (ayrıntı kartları atlanır), ikinci yanlış denemede ve "Daha ayrıntılı anlat"ta bütün kartlar; zayıf giden ve "Anlamadım" diyen baştan ayrıntılı; kısa yolun sonunda "Ayrıntılı anlat"',
        shortStart && skipped && widened && asked && weak && detail && endShort && again,
        [!shortStart && 'kısa yol başlamadı', !skipped && 'ayrıntı kartı atlanmadı', !widened && 'yanlışlarda genişlemedi', !asked && 'düğmeyle genişlemedi', !weak && 'zayıf giden kısa yolda', !detail && 'detail kısa yolda', !endShort && 'bitişte düğme yok', !again && 'ayrıntılı baştan başlamadı'].filter(Boolean).join('; '));
    }
    // Öğrenci: anlatımı olan bir konunun sayfasında "Anlatımı aç" durur ve anlatım sayfası açılır (anlatım yoksa atlanır).
    if (role === 'student') {
      const withLesson = [...(await lessonIndex())];
      const mine = withLesson.length ? (await sb.from('topics').select('id').in('id', withLesson.slice(0, 200)).eq('grade', state.student.grade).eq('curriculum', studentCurriculum(state.student)).limit(1)).data?.[0]?.id : null;
      if (mine) {
        const realFrom = sb.from.bind(sb);
        // Açılış kaydı (lesson_runs) yazılmaz.
        sb.from = (t) => (t === 'lesson_runs' ? { select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { message: 'test' } }) }) }) }) } : realFrom(t));
        try {
          state.topicId = mine; go('konu'); await settle();
          const open = [...document.querySelectorAll('#app button')].find((b) => /Anlatımı aç/.test(b.textContent));
          open?.click(); await settle();
          const shown = !!document.querySelector('#app .lesson') && state.tab === 'anlatim';
          check('Konu anlatımı: anlatımı olan konunun sayfasında "Anlatımı aç", anlatım sayfası açılır', !!open && shown, [!open && 'düğme yok', !shown && 'sayfa açılmadı'].filter(Boolean).join('; '));
          history.back(); await settle();
        } finally { sb.from = realFrom; }
      }
    }
    // Veli: Günlük planda "Kahramanı besleme" ve "Açlığı dondur" kutuları (kaydedilmez).
    if (role === 'parent' && state.student) {
      go('settings'); await settle();
      for (let i = 0; i < 40 && !document.querySelector('#app input[aria-label="Kahramanı besleme açık"]'); i++) await wait(150);
      const on = document.querySelector('#app input[aria-label="Kahramanı besleme açık"]'), pause = document.querySelector('#app input[aria-label="Açlığı dondur"]');
      check('Kahramanı besleme: velinin Günlük planında açma kutusu ve "Açlığı dondur"; kapalıyken dondurma seçilemez',
        !!on && !!pause && on.checked === feedOn(state.student) && pause.disabled === !on.checked);
      const army = document.querySelector('#app select[aria-label="Kahraman"]');
      check('Kahraman: velinin Günlük planında Kapalı / Asker / Balerin seçimi (çocuğun şimdiki ayarıyla)', !!army && army.value === heroKind(state.student));
    }

    // Klavye sekmesi yalnızca dersleri açık öğrencide (ilkokulda varsayılan açık, sonrasında veli açar).
    if (role === 'student' && !typingTab) {
      check('Klavye sekmesi kapalıyken görünmez', ![...document.querySelectorAll('nav.tabs button')].some((x) => x.textContent.trim() === 'Klavye'));
    }

    // Okuduğum kitap yalnızca ilkokulda.
    if (role === 'student' && (state.student?.grade || 8) > 4) {
      go('send'); await settle();
      check('İlkokul dışında "Okuduğum kitap" görünmez', !pageText().includes('okuduğum kitap'));
    }

    // Kelime kahramanı İngilizce sayfasında çizilir, altında yolculuk çubuğu. Araçların pencereleri sayfaya eklenmeden
    // çizilir; aracı yoksa pencere yok. Büyük ödül kutlaması açılır, "Yola çık!" kapatır. Hiçbir şey yazılmaz.
    if (role === 'student' && wordsPerDay(state.student) > 0) {
      go('words'); await settle();
      check('Kelime kahramanı ve yolculuk çubuğu çizilir', !!document.querySelector('.hero-scene svg.hero') && !!document.querySelector('.trip .trip-road'));
      const all = new Set(HERO_RIDES.map(([id]) => id));
      const seen = [[2, new Set(['araba'])], [5, new Set(['araba', 'denizalti'])], [7, new Set(['araba', 'denizalti', 'hovercraft'])], [8, all], [9, all], [10, all]]
        .map(([lv, own]) => rideWindow(lv, own)?.className.replace('ride-window ride-', '') || 'yok');
      check('Araç pencereleri sırayla', seen.join() === 'araba,denizalti,hovercraft,ucak,roket,roket' && rideWindow(2, new Set()) === null, seen.join(', '));
      rideParty(HERO_SHOP[0], 3, 4); await wait(50);
      const party = !!document.querySelector('.party .party-ride');
      document.querySelector('.party button')?.click(); await settle();
      check('Büyük ödül kutlaması açılır ve kapanır', party && !document.querySelector('.party') && state.tab === 'words');
    }

    // Kelime kartlarının sekmesi "İngilizce" adıyla Ayarlar'ın hemen solunda (velinin isteği).
    if (role === 'student' && wordsPerDay(state.student) > 0) {
      go(root); await settle();
      const labels = [...document.querySelectorAll('nav.tabs button')].map((x) => x.textContent.trim());
      check('İngilizce sekmesi Ayarlar\'ın solunda', labels.at(-2) === 'İngilizce' && labels.at(-1) === 'Ayarlar', labels.join(', '));
      if (typingTab) check('Klavye sekmesi İngilizce\'nin solunda', labels.at(-3) === 'Klavye', labels.join(', '));
    }

    // Kelime roketi rekoru veritabanından (velinin isteği, 2026-11-16: her cihazda aynı): Klavye sayfası açılınca okunan
    // rekor, oyun satırlarının en yüksek puanı (son 'oyun-sifir' satırından sonra); cihazdaki eski rekor silinmiş. Salt okunur.
    if (typingTab) {
      go('typing'); await settle();
      const s = sid();
      const reset = (await sb.from('typing_results').select('created_at').eq('student_id', s).eq('lesson', 'oyun-sifir').order('created_at', { ascending: false }).limit(1)).data?.[0]?.created_at;
      let qb = sb.from('typing_results').select('score').eq('student_id', s).eq('lesson', 'oyun').not('score', 'is', null).order('score', { ascending: false }).limit(1);
      if (reset) qb = qb.gt('created_at', reset);
      const direct = (await qb).data?.[0]?.score || 0;
      let local = null;
      try { local = localStorage.getItem(`defter.typingGameBest.${s}`); } catch (e) { local = null; }
      check('Kelime roketi rekoru veritabanından: her cihazda aynı, cihazdaki eski rekor silinmiş', gameBest() === direct && local === null,
        `sayfadaki ${gameBest()}, veritabanı ${direct}${local !== null ? ', cihazda eski kayıt var' : ''}`);
    }

    // Klavye dersi: ders soru çözme gibi açılır (alt menü gizli), ekranda bütün tuşlar ve eller. F ve J'ye basınca yeni
    // tuşlar tanıtılır; doğru harf alttaki satırda yanar; yanlışta ⌫ yanıp söner, sağ serçe parmak ona uzanır; ⌫ siler.
    // Geri tuşu önce sorar, Klavye sayfasına döner. Ders bitmediği için hiçbir şey yazılmaz.
    if (typingTab) {
      go('typing'); await settle();
      [...document.querySelectorAll('#app button.primary')].find((x) => x.textContent.startsWith('Başla: Ders'))?.click(); await wait(200);
      const r = state.session;
      const key = (k, c) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: c, bubbles: true, cancelable: true }));
      const opened = r?.track === 'typing' && history.state?.overlay === 'session' && !document.querySelector('nav.tabs')
        && document.querySelectorAll('.kb .k').length === 62 && /F ve J/.test(document.querySelector('.ty-guide')?.textContent || '');
      key('f', 'KeyF'); key('j', 'KeyJ');
      const intro = r?.phase === 'intro';
      while (r && r.phase === 'intro') { const ch = r.intro[r.ii]; key(ch, TQ_KEY[ch]); }
      for (let i = 0; i < 3 && r; i++) { const ch = r.lines[0][r.pos]; key(ch, TQ_KEY[ch]); }
      const lit = document.querySelectorAll('.ty-typed .lit').length === 3;
      const wrong = r && [...'qzx'].find((c) => c !== r.lines[0][r.pos]);
      key(wrong, TQ_KEY[wrong]);
      const erase = !!document.querySelector('.kb .k.erase') && /⌫/.test(document.querySelector('.ty-guide')?.textContent || '') && !!document.querySelector('.ty-typed .bad');
      key('Backspace', 'Backspace');
      const cleared = !r?.err && !document.querySelector('.kb .k.erase');
      history.back(); await settle();
      check('Klavye dersi: tuşlar ve eller, F-J ile başlar, doğru harf yanar, yanlışta ⌫ gösterilir, geri tuşu Klavye sayfasına döner',
        opened && intro && lit && erase && cleared && !state.session && state.tab === 'typing' && !history.state?.overlay,
        [!opened && 'açılmadı', !intro && 'tanıtım yok', !lit && 'satır yanmadı', !erase && '⌫ yok', !cleared && 'silinmedi'].filter(Boolean).join('; '));

      // Kelime roketi: yazılan kelimeyi çatıdan kalkan roket vurur, puan artar; çatıya değen kelime çatıyı hırpalar.
      // Geri tuşu önce sorar, Klavye sayfasına döner. Oyun bitince sonucu kaydedilir (bronz için); bu denetim oyunu bitirmez,
      // bir şey kaydetmez.
      go('typing'); await settle();
      [...document.querySelectorAll('#app button')].find((x) => x.textContent === 'Oyna')?.click(); await wait(200);
      const g = state.session;
      let shot = false, bonk = false, reset = false, swap = false, fixed = false, armed = false, stacked = false, held = false, frozen = false,
        calm = false, boom = false, guard = false, iceOn = false, sprayed = false, melted = false, moved = false, lost = false,
        clear = false, turned = false, fair = false, thrifty = false, burst = false;
      if (g?.track === 'game') {
        g.paused = false;
        const w = g.spawn();
        for (const ch of w.text) key(ch, TQ_KEY[ch]);
        await wait(1200); // roketin uçuşu (arka plandaki sayfada zamanlayıcı yavaşlar)
        shot = g.hits === 1 && g.score > 0 && !g.list.includes(w);
        // Patlama kelimenin yerinde kalır: simge kendi ortasında büyüyüp söner (velinin isteği, 2026-11-09: simge soldan sağa
        // kayıyordu); halka yayılır, kıvılcımlar dört yana saçılır. Animasyon zamanı elle ileri sarılır (arka planda da çalışsın).
        const lay = g.view.layer.getBoundingClientRect(), px = lay.width * 0.8, py = lay.height * 0.4;
        gameBurst(g, px, py, '💥');
        const puff = [...g.view.layer.querySelectorAll('.tg-puff')].pop(), sparks = [...g.view.layer.querySelectorAll('.tg-spark')];
        const mid = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2 - lay.left, r.top + r.height / 2 - lay.top]; };
        const seek = (el, k) => el.getAnimations().forEach((a) => { a.pause(); a.currentTime = k * a.effect.getComputedTiming().duration; });
        const spots = puff ? [0.05, 0.4, 0.9].map((k) => { seek(puff, k); return mid(puff); }) : [];
        if (sparks[0]) seek(sparks[0], 1);
        const flew = sparks[0] ? Math.hypot(mid(sparks[0])[0] - px, mid(sparks[0])[1] - py) : 0;
        burst = spots.length === 3 && spots.every(([x, y]) => Math.abs(x - px) < 3 && Math.abs(y - py) < 3)
          && (reduceMotion() || (sparks.length >= 8 && !!g.view.layer.querySelector('.tg-ring') && flew > 20));
        const w2 = g.spawn(), roofs = g.roofs.reduce((a, b) => a + b, 0);
        w2.y = w2.ground;
        g.paused = false; // test sırasında tarayıcı bölmesi odağı kaybedince oyun durabilir
        g.tick(0.016);
        bonk = g.roofs.reduce((a, b) => a + b, 0) === roofs - 1 && !g.list.includes(w2);
        // Yanlış harf yarım kelimeyi bırakır (yazılanlar silinir); başka kelimenin ilk harfi o kelimeye geçirir.
        [...g.list].forEach((x) => gameRemove(g, x));
        const a1 = g.spawn(), a2 = g.spawn();
        if (a1 && a2) {
          a1.text = 'fjf'; a2.text = 'kdk'; gamePaintWord(a1); gamePaintWord(a2);
          g.paused = false;
          key('f', 'KeyF'); key('d', 'KeyD'); // a1'de sıradaki harf j; d ile başlayan kelime yok
          reset = !g.target && a1.pos === 0 && /baştan/.test(document.querySelector('.ty-guide')?.textContent || '');
          key('f', 'KeyF'); key('k', 'KeyK'); // a1 yeniden hedef, sonra k ile a2'ye geçer
          swap = g.target === a2 && a2.pos === 1 && a1.pos === 0;
        }
        // Yeni seviyede bir çatı onarılır: önce uçmuş olan.
        [...g.list].forEach((x) => gameRemove(g, x));
        g.roofs = [0, 1, 2, 2, 2];
        g.roofs.forEach((hp, i) => { g.view.houses[i].dataset.hp = hp; });
        g.hits = 5; g.level = 1; g.paused = false;
        const w3 = g.spawn('');
        if (w3) for (const ch of w3.text) key(ch, TQ_KEY[ch]);
        await wait(1200);
        fixed = g.level === 2 && g.roofs.join() === '2,1,2,2,2' && g.view.houses[0].dataset.hp === '2';
        // Renkli süper kelime süper silah verir; Ctrl'ye art arda iki basınca ekrandaki bütün kelimeler patlar, araya başka
        // tuş girerse patlamaz.
        [...g.list].forEach((x) => gameRemove(g, x));
        g.paused = false;
        const s = g.spawn('super');
        if (s) for (const ch of s.text) key(ch, TQ_KEY[ch]);
        await wait(1200);
        const ready = () => g.view.pads.filter((p) => p.classList.contains('on')).length;
        armed = !!s?.super && s.el.classList.contains('super') && s.text.length >= 5 && g.power === 1 && !g.view.power.hidden && ready() === 1;
        // Silahlar birikir: ikinci süper kelimeyle iki tane olur, evlerin arasında iki hazır roket durur.
        [...g.list].forEach((x) => gameRemove(g, x));
        g.paused = false;
        const s2 = g.spawn('super');
        if (s2) for (const ch of s2.text) key(ch, TQ_KEY[ch]);
        await wait(1200);
        stacked = g.power === 2 && ready() === 2 && /2 süper silah/.test(g.view.power.textContent);
        [...g.list].forEach((x) => gameRemove(g, x));
        const b1 = g.spawn(''), b2 = g.spawn(''), hits0 = g.hits;
        g.paused = false;
        key('Control', 'ControlLeft'); key('1', 'Digit1'); key('Control', 'ControlLeft');
        held = g.list.length === 2 && g.power === 2;
        // Kelimeler donar, roketler çatısına en yakın kelimeden başlayıp sırayla vurur (b2 aşağıda, önce o patlar). Roketler
        // yoldayken yeni kelime düşmez, basılan harf yanlış sayılmaz.
        if (b1 && b2) { b1.y = 20; b2.y = b2.ground - 40; }
        const popped = [];
        const seen = new MutationObserver((ms) => ms.forEach((m) => m.removedNodes.forEach((n) => n.classList?.contains('tg-word') && popped.push(n))));
        seen.observe(g.view.layer, { childList: true });
        const errors0 = g.errors; // yukarıdaki "1" yanlış sayıldı
        key('Control', 'ControlLeft');
        frozen = g.list.length === 2 && g.list.every((x) => x.locked) && !!g.volley && g.power === 1 && !g.view.power.hidden && ready() === 1;
        key('k', 'KeyK'); g.spawnIn = 0; g.tick(0.016);
        calm = g.errors === errors0 && g.list.length === 2;
        g.spawnIn = 99; // beklerken yeni kelime düşmesin
        for (let i = 0; i < 50 && g.volley; i++) await wait(100); // arka plandaki sayfada zamanlayıcı yavaşlar
        seen.disconnect();
        boom = !!b1 && !!b2 && !g.volley && g.list.length === 0 && g.hits === hits0 + 2 && popped[0] === b2.el && popped[1] === b1.el;
        // Son çatı kalınca ona çok yaklaşan kelime bir süper silahı kendiliğinden ateşler; çatı sağlam kalır.
        [...g.list].forEach((x) => gameRemove(g, x));
        g.roofs = [0, 0, 1, 0, 0];
        g.roofs.forEach((hp, i) => { g.view.houses[i].dataset.hp = hp; });
        g.paused = false; g.spawnIn = 99;
        const d = g.spawn(''), power0 = g.power;
        if (d) { d.y = d.ground - 4; g.tick(0.016); }
        const fired = !!d && power0 > 0 && d.locked && !!g.volley && g.power === power0 - 1 && /Son çatı/.test(g.view.banner.textContent);
        for (let i = 0; i < 50 && g.volley; i++) await wait(100);
        guard = fired && !g.list.includes(d) && g.roofs.join() === '0,0,1,0,0' && !g.over;
        // Roketlerin vurduğu süper ya da buzlu kelime bir şey kazandırmaz (süper silah ve makine yalnızca yazana); süper silah
        // ateşlenince sonraki 10 kelimede özel kelime gelmez (velinin isteği, 2026-11-03: patlamadan hemen sonra yeni silah ya
        // da su sıkıcı geliyor, oyun hiç bitmiyordu).
        [...g.list].forEach((x) => gameRemove(g, x));
        g.roofs = [2, 2, 2, 2, 2];
        g.roofs.forEach((hp, i) => { g.view.houses[i].dataset.hp = hp; });
        gamePower(g, 1);
        g.paused = false; g.spawnIn = 99;
        const f1 = g.spawn('super'), f2 = g.spawn('ice'), f3 = g.spawn('');
        g.superIn = 0; g.iceIn = 0;
        key('Control', 'ControlLeft'); key('Control', 'ControlLeft');
        const fired2 = !!g.volley;
        for (let i = 0; i < 50 && g.volley; i++) await wait(100);
        fair = fired2 && !!f1 && !!f2 && !!f3 && !g.volley && !g.list.length && g.power === 0 && !g.ice
          && g.superIn === GAME_CALM && g.iceIn === GAME_CALM;
        // Buz makinesi: buzlu kelimeyi vuranın çatısına makine takılır; iki sütununa düşen kelimelere kendiliğinden, sırayla buzlu
        // su püskürtür (yarı hız, ❄️), öbür sütunlara dokunmaz; su kelimelerin arkasında kalır. Buzu bitince erir, çatısı uçarsa gider.
        [...g.list].forEach((x) => gameRemove(g, x));
        g.roofs = [2, 2, 2, 2, 2];
        g.roofs.forEach((hp, i) => { g.view.houses[i].dataset.hp = hp; });
        g.hits = 12; g.level = 3; g.paused = false; g.spawnIn = 99;
        const c = g.spawn('ice');
        if (c) for (const ch of c.text) key(ch, TQ_KEY[ch]);
        await wait(1200);
        const ice = g.ice;
        iceOn = !!c?.ice && c.el.classList.contains('ice') && c.text.length >= 7 && !!ice && ice.house === c.house && ice.cols.length === 2
          && ice.cols.includes(c.house) && g.view.houses[c.house].querySelector('.tg-ice') === ice.el && ice.band.isConnected
          && /Buz makinesi/.test(g.view.banner.textContent);
        if (ice) {
          const p = g.spawn(''), p2 = g.spawn(''), r = g.spawn('');
          if (p && p2 && r) {
            p.house = ice.cols[1]; p.y = p.ground * 0.5; p2.house = ice.cols[0]; p2.y = p2.ground * 0.4;
            r.house = [0, 1, 2, 3, 4].find((i) => !ice.cols.includes(i)); r.y = r.ground * 0.6;
            const speed0 = p.speed, shots0 = ice.shots;
            g.paused = false; g.tick(0.016);
            const jet = g.view.layer.querySelector('.tg-spray');
            sprayed = p.iced && p.el.classList.contains('iced') && Math.abs(p.speed - speed0 * GAME_ICE_SLOW) < 1e-9 && !p2.iced
              && ice.shots === shots0 - 1 && !!jet && getComputedStyle(jet).zIndex === '-1';
            g.tick(0.016); // makine soğumadan ikinci kelimeye püskürtmez
            sprayed &&= !p2.iced;
            g.tick(GAME_ICE_COOL);
            sprayed &&= p2.iced && !r.iced && ice.shots === shots0 - 2;
          }
          [...g.list].forEach((x) => gameRemove(g, x));
          for (let i = 0; i < 2 * GAME_ICE_SHOTS && g.ice; i++) {
            const x = g.spawn('');
            if (!x) break;
            x.house = ice.cols[i % 2]; x.y = x.ground * 0.5;
            g.paused = false; g.tick(GAME_ICE_COOL + 0.01);
            gameRemove(g, x);
          }
          melted = !g.ice && !ice.band.isConnected && g.iceIn > 0 && /buzu bitti/.test(g.view.banner.textContent);
          for (let i = 0; i < 30 && ice.el.isConnected; i++) await wait(100);
          melted &&= !ice.el.isConnected;
        }
        // Sıradaki buzlu kelime bir önceki makinenin evine düşmez (velinin isteği: makine hep aynı sütuna geliyordu).
        [...g.list].forEach((x) => gameRemove(g, x));
        g.paused = false;
        const c2 = g.spawn('ice');
        moved = !!c && !!c2 && c2.house !== c.house;
        if (c2) for (const ch of c2.text) key(ch, TQ_KEY[ch]);
        await wait(1200);
        const at = g.ice?.house;
        if (at != null) {
          g.roofs[at] = 1; g.view.houses[at].dataset.hp = 1;
          const z = g.spawn('');
          if (z) { z.house = at; z.y = z.ground; g.paused = false; g.tick(0.016); }
        }
        lost = at != null && !g.ice && g.roofs[at] === 0 && !g.over && /buz makinesi de gitti/.test(g.view.banner.textContent);
        // Süper ya da buzlu kelime düşerken onun sütununa başka kelime düşmez; özel kelime öbürlerinin, yazılan kelime hepsinin
        // üstünde görünür (velinin isteği, 2026-11-03: arkadan gelen hızlı kelimeler özel kelimenin üstünü örtüyordu).
        [...g.list].forEach((x) => gameRemove(g, x));
        g.roofs = [2, 2, 2, 2, 2];
        g.roofs.forEach((hp, i) => { g.view.houses[i].dataset.hp = hp; });
        g.paused = false; g.spawnIn = 99;
        const zOf = (x) => getComputedStyle(x.el).zIndex;
        const s3 = g.spawn('super'), after3 = Array.from({ length: 20 }, () => g.spawn(''));
        clear = !!s3 && after3.every((x) => x && x.house !== s3.house) && zOf(s3) === '1' && zOf(after3[0]) === 'auto';
        if (clear) { after3[0].el.classList.add('target'); clear = zOf(after3[0]) === '2'; }
        [...g.list].forEach((x) => gameRemove(g, x));
        const i3 = g.spawn('ice'), after4 = Array.from({ length: 20 }, () => g.spawn(''));
        clear &&= !!i3 && after4.every((x) => x && x.house !== i3.house) && zOf(i3) === '1';
        // Buz makinesinin yanındaki çatı uçunca makine öbür yandaki çatıya döner, şerit oraya kayar (velinin isteği, 2026-11-03).
        [...g.list].forEach((x) => gameRemove(g, x));
        g.paused = false; g.spawnIn = 99;
        const c3 = g.spawn('ice');
        if (c3) { c3.house = 2; for (const ch of c3.text) key(ch, TQ_KEY[ch]); }
        await wait(1200);
        const ice3 = g.ice;
        if (ice3?.house === 2) {
          const side = ice3.cols.find((i) => i !== 2), left0 = ice3.band.style.left;
          g.roofs[side] = 1; g.view.houses[side].dataset.hp = 1;
          const y = g.spawn('');
          if (y) { y.house = side; y.y = y.ground; g.paused = false; g.spawnIn = 99; g.tick(0.016); }
          turned = g.ice === ice3 && g.roofs[side] === 0 && ice3.cols.join() === [2, 4 - side].sort((a, b) => a - b).join()
            && ice3.band.isConnected && ice3.band.style.left !== left0 && /öbür yana/.test(g.view.banner.textContent);
          // Öbür yan da uçarsa dönecek yer yok, makine yerinde kalır; uçmuş çatıya düşen (zararsız) kelimeye buz harcamaz.
          const far = ice3.cols.find((i) => i !== 2);
          g.roofs[far] = 1; g.view.houses[far].dataset.hp = 1;
          const y2 = g.spawn('');
          if (y2) { y2.house = far; y2.y = y2.ground; g.paused = false; g.spawnIn = 99; g.tick(0.016); }
          const q = g.spawn(''), k = g.spawn('');
          if (q && k && g.ice === ice3) {
            q.house = far; q.y = q.ground * 0.6; k.house = 2; k.y = k.ground * 0.3;
            const shots1 = ice3.shots;
            g.paused = false; g.spawnIn = 99; g.tick(GAME_ICE_COOL + 0.01);
            g.paused = false; g.tick(GAME_ICE_COOL + 0.01);
            thrifty = g.roofs[far] === 0 && ice3.cols.includes(far) && k.iced && !q.iced && ice3.shots === shots1 - 1;
          }
        }
      }
      history.back(); await settle();
      check('Kelime roketi: patlama kelimenin yerinde kalır (simge kaymaz), halka yayılır, kıvılcımlar saçılır', burst,
        burst ? '' : 'simge kaydı ya da halka ve kıvılcım yok');
      check('Kelime roketi: yazılan kelimeyi roket vurur, çatıya değen kelime çatıyı hırpalar, geri tuşu Klavye sayfasına döner',
        g?.track === 'game' && shot && bonk && !state.session && state.tab === 'typing' && !history.state?.overlay,
        [g?.track !== 'game' && 'açılmadı', !shot && 'vurmadı', !bonk && 'çatı hırpalanmadı', state.tab !== 'typing' && `açılan ${state.tab}`].filter(Boolean).join('; '));
      check('Kelime roketi: yanlış harf kelimeyi baştan başlatır, başka kelimenin ilk harfi ona geçirir', reset && swap,
        [!reset && 'yanlışta bırakılmadı', !swap && 'başka kelimeye geçmedi'].filter(Boolean).join('; '));
      check('Kelime roketi: yeni seviyede bir çatı onarılır (önce uçmuş olan)', fixed, g ? `seviye ${g.level}, çatılar ${g.roofs.join()}` : '');
      check('Kelime roketi: renkli kelime süper silah verir, silahlar birikir ve evlerin arasında hazır durur; Ctrl\'ye art arda iki basınca '
        + 'biri ateşlenir, roketler en alttaki kelimeden başlayıp hepsini sırayla vurur',
        armed && stacked && held && frozen && calm && boom,
        [!armed && 'süper silah gelmedi', !stacked && 'silahlar birikmedi', !held && 'araya tuş girince de patladı', !frozen && 'kelimeler donmadı ya da silah azalmadı',
          !calm && 'roketler yoldayken harf sayıldı ya da kelime düştü', !boom && 'hepsi sırayla patlamadı'].filter(Boolean).join('; '));
      check('Kelime roketi: son çatı kalınca ona çok yaklaşan kelime bir süper silahı kendiliğinden ateşler, çatı sağlam kalır', guard,
        g ? `silah ${g.power}, çatılar ${g.roofs.join()}` : '');
      check('Kelime roketi: buzlu kelime çatıya buz makinesi takar; makine iki sütununa düşen kelimelere kendiliğinden, sırayla buzlu su '
        + 'püskürtür (yarı hız), su kelimelerin arkasında kalır', iceOn && sprayed,
        [!iceOn && 'makine takılmadı', !sprayed && 'püskürtmedi, yanlış kelimeye püskürttü ya da su öne geçti'].filter(Boolean).join('; '));
      check('Kelime roketi: buz makinesi buzu bitince erir, sıradaki buzlu kelime başka eve düşer, çatısı uçan makine gider', melted && moved && lost,
        [!melted && 'buzu bitince erimedi', !moved && 'yeni buzlu kelime aynı eve düştü', !lost && 'çatı uçunca gitmedi'].filter(Boolean).join('; '));
      check('Kelime roketi: süper ya da buzlu kelimenin sütununa başka kelime düşmez; özel kelime öbürlerinin, yazılan kelime hepsinin üstünde',
        clear, clear ? '' : 'özel kelimenin sütununa kelime düştü ya da kelimeler yanlış sırada');
      check('Kelime roketi: buz makinesinin yanındaki çatı uçunca makine öbür yana döner, şerit oraya kayar; dönecek yer yoksa yerinde kalır, '
        + 'uçmuş çatıya düşen kelimeye buz harcamaz', turned && thrifty,
        [!turned && 'öbür yana dönmedi', !thrifty && 'uçmuş çatıya düşen kelimeye buz harcadı',
          g?.ice ? `sütunlar ${g.ice.cols.join()}, çatılar ${g.roofs.join()}` : 'makine yok'].filter(Boolean).join('; '));
      check('Kelime roketi: süper silahın roketlerinin vurduğu süper ya da buzlu kelime bir şey kazandırmaz; ateşlenince 10 kelime özel kelime gelmez',
        fair, fair ? '' : 'roketlerin vurduğu özel kelime silah ya da makine verdi, ya da sonraki özel kelime ertelenmedi');
    }

    // Günlük plan: İngilizce ve Klavye'yi aile açar (açma düğmeleri).
    if (role === 'parent') {
      go('settings'); await settle();
      let sw = [];
      for (let i = 0; i < 40 && (sw = ['Kelime kartları (İngilizce sekmesi) açık', 'Klavye dersleri (Klavye sekmesi) açık']
        .map((l) => document.querySelector(`input[aria-label="${l}"]`))).some((x) => !x); i++) await wait(150);
      check('Günlük plan: İngilizce ve Klavye açma düğmeleri', sw.every(Boolean), sw.map((x) => (x ? (x.checked ? 'açık' : 'kapalı') : 'yok')).join(', '));
      // BİLSEM alıştırmaları (velinin isteği, 2026-12-07): açma kutusu yalnızca Türkiye'de 1-3. sınıftaki çocukta görünür
      // (kaydedilmez). Açık çocukta 'bilsem' dersler arasındadır, kapalıda değildir.
      const bRow = document.querySelector('.bilsem-setting'), bBox = document.querySelector('input[aria-label="BİLSEM alıştırmaları açık"]');
      const bOk = bilsemAllowed(state.student);
      check('Günlük plan: BİLSEM alıştırmaları satırı yalnızca 1-3. sınıfta (Türkiye) görünür; açıkken BİLSEM dersler arasında',
        !!bRow && !!bBox && bRow.hidden === !bOk && bBox.checked === (bilsemPerDay(state.student) > 0)
          && studentSubjects(state.student).includes('bilsem') === (bilsemPerDay(state.student) > 0),
        `${state.student.grade}. sınıf, satır ${bRow ? (bRow.hidden ? 'gizli' : 'görünür') : 'yok'}, günde ${bilsemPerDay(state.student)}`);
      // Sözlü çalışma (velinin isteği, 2026-12-07: "BİLSEM'i açtığında bu bölümler görünsün… sözlü kısmı da veli tarafından
      // açılıp kapatılabilsin"): kutu BİLSEM kutusu işaretliyken görünür (kaydedilmez); kapalı çocukta rapor kartı yok,
      // sayfa "kapalı" der.
      const oRow = document.querySelector('.oral-setting'), oBox = document.querySelector('input[aria-label="Sözlü çalışma açık"]');
      const flip = (v) => { bBox.checked = v; bBox.dispatchEvent(new Event('change')); return oRow ? !oRow.hidden : null; };
      const bWas = !!bBox?.checked, oShown = bBox ? flip(true) : null, oHid = bBox ? flip(false) : null;
      if (bBox) flip(bWas);
      check('Günlük plan: sözlü çalışma kutusu BİLSEM kutusu işaretliyken görünür, değilken gizli; sözlü çalışma kapalı çocukta rapor kartı yok',
        !!oBox && oShown === true && oHid === false && (oralOn(state.student) || oralCard() === null),
        `kutu ${oBox ? 'var' : 'yok'}, işaretliyken ${oShown}, değilken ${oHid}, sözlü ${oralOn(state.student) ? 'açık' : 'kapalı'}`);
      go('sozlu'); await settle();
      let oPage = null;
      for (let i = 0; i < 30 && !(oPage = document.querySelector(oralOn(state.student) ? '.oral-start' : '.oral-off')); i++) await wait(150);
      check('Sözlü çalışma sayfası: kapalı çocukta "kapalı" kartı, açık çocukta başlangıç kartı', state.tab === 'sozlu' && !!oPage, state.tab);
      go('settings'); await settle();
    }

    // Aile: kelime kartları açık çocuğun kahramanının görünüşü açılır, seçim önizlemeyi değiştirir (kaydedilmez).
    if (role === 'parent') {
      go('settings'); await settle();
      let det = null; // Aile listesi sunucudan ayrıca gelir
      for (let i = 0; i < 50 && !(det = document.querySelector('details.hero-edit')); i++) await wait(150);
      if (det) {
        det.open = true;
        for (let i = 0; i < 40 && !det.querySelector('.hero-preview svg'); i++) await wait(150);
        // Beklenen sayılar seçenek listesinden: ten + saç rengi + göz renkleri; öbür listelerin hepsi (saç, gözlük, yüz,
        // kaş, göz şekli, burun, gülüş, kulak) seçenek düğmesidir.
        const colorKeys = ['ten', 'sac', 'goz'];
        const wantSwatches = colorKeys.reduce((n, k) => n + HERO_LOOK[k].length, 0);
        const wantChips = Object.entries(HERO_LOOK).filter(([k]) => !colorKeys.includes(k)).reduce((n, [, v]) => n + v.length, 0);
        const swatches = det.querySelectorAll('.swatch').length, chips = det.querySelectorAll('.chip').length;
        const before = det.querySelector('.hero-preview')?.innerHTML;
        det.querySelectorAll('.swatch')[5]?.click();
        const changed = !!before && det.querySelector('.hero-preview').innerHTML !== before;
        check('Aile: kahramanın görünüşü açılır, seçim önizlemeyi değiştirir', swatches === wantSwatches && chips === wantChips && changed && /fotoğraf/i.test(det.innerText),
          `renk ${swatches}/${wantSwatches}, seçenek ${chips}/${wantChips}, değişti ${changed}`);
        det.open = false;
      } else check('Aile: kahramanın görünüşü', false, 'kelime kartları açık çocuk yok');
    }

    // Geri: tarayıcı tuşu da üst çubuktaki düğme de bir önceki sayfaya döner.
    const [a, b] = role === 'student' ? ['send', 'settings'] : ['questions', 'topics'];
    go(a); await settle(); go(b); await settle();
    history.back(); await settle();
    check('Tarayıcı geri tuşu önceki sayfaya döner', state.tab === a, `şu an ${state.tab}`);
    go(b); await settle();
    document.querySelector('.topbar .back')?.click(); await settle();
    check('Üst çubuktaki ← Geri önceki sayfaya döner', state.tab === a, `şu an ${state.tab}`);
    const d = navDepth(); go(a); await settle();
    check('Aynı sayfayı yeniden açmak geçmişe kayıt eklemez', navDepth() === d, `derinlik ${d} → ${navDepth()}`);

    // Deneme kutusu (2026-11-10): en son deneme açık, açılır listeden öbür denemeler; yanlış ya da boş sayısına dokununca o
    // dersin soruları açılır, yeniden dokununca kapanır. Salt okunur.
    if (role !== 'student') {
      go('report'); await settle();
      // Deneme kutusu Denemeler sekmesinde (2026-11-20).
      [...document.querySelectorAll('#app .report-bar .chip')].find((c) => c.dataset.tab === 'denemeler')?.click(); await wait(100);
      const sel = document.querySelector('#app select[aria-label="Hangi deneme"]');
      if (sel) {
        const card = sel.closest('section');
        const first = card.querySelector('tbody .num-link');
        let shown = 'sayı yok', hidden = true;
        if (first) {
          first.click();
          const slot = card.querySelector('.exam-wrongs');
          for (let i = 0; i < 40 && /Yükleniyor/.test(slot.textContent); i++) await wait(150);
          shown = !slot.hidden && (slot.querySelectorAll('.choice, img, .stem').length >= 1 || /bulunamadı/.test(slot.textContent)) && !slot.querySelector('.choice.right') ? 'ok' : slot.textContent.slice(0, 60);
          first.click(); await wait(100); hidden = slot.hidden;
        }
        const options = sel.options.length;
        if (options > 1) { sel.value = sel.options[1].value; sel.dispatchEvent(new Event('change')); await wait(200); }
        const switched = options < 2 || /Net \d/.test(card.textContent);
        check('Rapor: deneme kutusu; yanlış ya da boş sayısına dokununca sorular açılır, listeden başka deneme seçilir', (shown === 'ok' || shown === 'sayı yok') && hidden && switched,
          `${options} deneme, ${shown}`);
      } else check('Rapor: deneme kutusu', pageText().includes('henüz deneme yok'), 'deneme yok');
    }

    // Rapor sekmeleri (2026-11-10): yedi sekme; yalnızca seçili sekmenin bölümleri görünür, seçim hatırlanır. Salt okunur.
    // 2026-11-20: sekmelerle bölüm arasında kart yok; deneme kutusu Denemeler'de, mesaj kutusu "Mesaj" sekmesinde (yalnız
    // veli), birlikte bakılacaklar soru varsa kendi sekmesinde, sayısıyla. Gün gün çalışmada yalnızca o görünür.
    if (role !== 'student') {
      go('report'); await settle();
      const chips = () => [...document.querySelectorAll('#app .report-bar .chip')];
      const visible = () => [...document.querySelectorAll('#app .report-panel')].filter((p) => !p.hidden).map((p) => p.dataset.tab);
      const names = chips().map((c) => c.textContent);
      const ids = chips().map((c) => c.dataset.tab);
      const together = (await loadTogether()).length;
      const want = ['gun', together ? 'birlikte' : null, role === 'parent' ? 'mesaj' : null, 'bildirdikleri', 'denemeler', 'zayif', 'son14', 'yuklemeler', 'diger'].filter(Boolean);
      const togetherLabel = !together || /\(\d+\)$/.test(chips().find((c) => c.dataset.tab === 'birlikte')?.textContent || '');
      chips().find((c) => c.dataset.tab === 'denemeler')?.click(); await wait(100);
      const shownEl = (el) => !!el && !!el.offsetParent;
      const afterClick = visible().join() === 'denemeler' && pageText().includes('derslere göre yanlış') && ![...document.querySelectorAll('#app h2')].some((x) => x.textContent === 'Gün gün çalışma' && x.offsetParent)
        && shownEl(document.querySelector('#app select[aria-label="Hangi deneme"]'));
      go(role === 'parent' ? 'questions' : 'topics'); await settle(); go('report'); await settle();
      const remembered = visible().join() === 'denemeler';
      chips().find((c) => c.dataset.tab === 'gun')?.click(); await wait(100);
      // Sekmeler başlığın hemen altında (2026-11-16), bölümler sekmelerin hemen altında (2026-11-20).
      const bar = document.querySelector('#app header')?.nextElementSibling;
      const top = !!bar?.classList.contains('report-bar') && !!bar.nextElementSibling?.classList.contains('report-tabs');
      const onlyDay = visible().join() === 'gun' && !shownEl(document.querySelector('#app select[aria-label="Hangi deneme"]'))
        && !shownEl(document.getElementById('msg-body')) && ![...document.querySelectorAll('#app h2')].some((x) => /^Birlikte bakılacak \d/.test(x.textContent) && x.offsetParent);
      check('Rapor sekmeleri: başlığın hemen altında, bölüm hemen altlarında; Gün gün çalışmada yalnızca o görünür; deneme kutusu Denemeler\'de; seçim hatırlanır',
        ids.join() === want.join() && togetherLabel && top && afterClick && remembered && onlyDay,
        `${names.length} sekme: ${names.join(' | ')}; görünen ${visible().join()}${top ? '' : '; düzen bozuk'}${onlyDay ? '' : '; Gün gün sekmesinde başka kart görünüyor'}`);
      // Hiçbir sekme boş kalmaz (2026-11-20, "burası boş"): bölümleri yoksa kısa bir açıklama görünür.
      const empty = [];
      for (const c of chips()) {
        c.click();
        const panel = document.querySelector(`#app .report-panel[data-tab="${c.dataset.tab}"]`);
        const shown = () => [...(panel?.children || [])].some((x) => !x.hidden && x.offsetParent && x.textContent.trim());
        for (let i = 0; i < 50 && !shown(); i++) await wait(150);
        if (!shown()) empty.push(c.textContent);
      }
      chips().find((c) => c.dataset.tab === 'gun')?.click(); await wait(100);
      check('Rapor: hiçbir sekme boş değil (bölümü olmayan sekmede kısa açıklama)', !empty.length, empty.join(', '));
      if (together) {
        chips().find((c) => c.dataset.tab === 'birlikte')?.click(); await wait(100);
        check('Rapor: birlikte bakılacaklar kendi sekmesinde, "Soruları aç" düğmesiyle', visible().join() === 'birlikte'
          && [...document.querySelectorAll('#app button')].some((b) => b.textContent === 'Soruları aç' && b.offsetParent));
        chips().find((c) => c.dataset.tab === 'gun')?.click(); await wait(100);
      }
    }

    // Mesaj kutusu (2026-11-10): yalnızca son mesaj görünür, okudu ya da okumadı etiketiyle. Salt okunur.
    if (role === 'parent') {
      go('report'); await settle();
      // Mesaj kutusu kendi sekmesinde (2026-11-20).
      [...document.querySelectorAll('#app .report-bar .chip')].find((c) => c.dataset.tab === 'mesaj')?.click(); await wait(100);
      for (let i = 0; i < 40 && !pageText().includes('mesaj bırak'); i++) await wait(150);
      const notes = [...document.querySelectorAll('#app .note.small')].filter((x) => /Okudu|Henüz okumadı/.test(x.textContent));
      check('Mesaj kutusu: "Mesaj" sekmesinde; yalnızca son mesaj, okudu ya da okumadı etiketiyle', pageText().includes('mesaj bırak') && notes.length <= 1 && (pageText().includes('son mesaj') || !notes.length),
        notes.length ? `${notes.length} mesaj` : 'hiç mesaj yok');
      [...document.querySelectorAll('#app .report-bar .chip')].find((c) => c.dataset.tab === 'gun')?.click(); await wait(100);
    }

    // Yüklemelerin zamanı (2026-11-20): velinin Yüklemeler sekmesinde ve öğrencinin Yükle sayfasındaki "Son yüklemeler"de her
    // yüklemenin altında "Gönderildi 20 Kas 14:05", işlendiyse "· işlendi …". Salt okunur.
    if (role === 'parent' || (role === 'student' && allowedTabs().includes('send'))) {
      let box = null;
      if (role === 'parent') {
        go('report'); await settle();
        [...document.querySelectorAll('#app .report-bar .chip')].find((c) => c.dataset.tab === 'yuklemeler')?.click(); await wait(100);
        box = [...document.querySelectorAll('#app h2')].find((x) => x.textContent === 'Yüklemeler')?.parentElement;
      } else {
        go('send'); await settle();
        box = [...document.querySelectorAll('#app p.label')].find((x) => x.textContent === 'Son yüklemeler')?.parentElement;
      }
      const rows = box ? [...box.querySelectorAll('.spread')] : [];
      const whens = box ? [...box.querySelectorAll('.sub-when')] : [];
      const stamp = '\\d{1,2} \\S+ \\d{2}:\\d{2}';
      const fmt = whens.every((w) => new RegExp(`^Gönderildi ${stamp}( · işlendi ${stamp})?$`).test(w.textContent));
      const done = rows.every((r, i) => !/İşlendi/.test(r.textContent) || /· işlendi/.test(whens[i]?.textContent || ''));
      if (rows.length) check('Yüklemeler: her yüklemenin altında gönderildiği zaman, işlendiyse işlendiği zaman', whens.length === rows.length && fmt && done,
        `${rows.length} yükleme, ${whens.length} zaman: ${whens[0]?.textContent || '—'}`);
      else check('Yüklemeler: gönderilme zamanı', true, 'yükleme yok, atlandı');
      if (role === 'parent') [...document.querySelectorAll('#app .report-bar .chip')].find((c) => c.dataset.tab === 'gun')?.click();
    }

    // Rapor, Gün gün çalışma (2026-11-09): tablodaki doğru ya da yanlış sayısına dokununca o konunun soruları tablonun altında
    // açılır, soru metni yüklenir; yeniden dokununca kapanır. Salt okunur. Çalıştığı bir gün yoksa atlanır.
    if (role !== 'student') {
      go('report'); await settle();
      [...document.querySelectorAll('#app .report-bar .chip')].find((c) => c.dataset.tab === 'gun')?.click(); await wait(100);
      const dayBox = () => [...document.querySelectorAll('#app h2')].find((x) => x.textContent === 'Gün gün çalışma')?.parentElement;
      for (let i = 0; i < 40 && !dayBox(); i++) await wait(150);
      // Sayı olan en yakın güne git (en çok 10 gün geri).
      for (let i = 0; i < 10 && dayBox() && !dayBox().querySelector('.num-link'); i++) {
        const prev = [...dayBox().querySelectorAll('button')].find((x) => x.textContent === '‹ Önceki');
        if (!prev || prev.disabled) break;
        prev.click(); await wait(150);
      }
      const num = dayBox()?.querySelector('.num-link');
      if (num) {
        num.click(); await wait(200);
        for (let i = 0; i < 40 && /Yükleniyor/.test(dayBox().querySelector('.picked-rows')?.textContent || 'Yükleniyor'); i++) await wait(150);
        const panel = dayBox().querySelector('.picked-rows');
        const shown = !!panel && panel.querySelectorAll('details[open]').length >= 1 && panel.querySelectorAll('.study-card .choice, img, .stem').length >= 1
          && !panel.querySelector('.opt, .choice.right, .choice.wrong');
        dayBox().querySelector('.num-link[aria-expanded="true"]')?.click(); await wait(200);
        check('Rapor: tablodaki doğru ya da yanlış sayısına dokununca o sorular cevabı gizli (birlikte çöz kartı) açılır, yeniden dokununca kapanır', shown && !dayBox().querySelector('.picked-rows'),
          !shown ? (panel?.textContent || 'panel yok').slice(0, 80) : '');
      } else check('Rapor: tablodaki sayılar', true, 'son günlerde soru çözülmemiş, atlandı');
      // Derslere göre yanlış ve boş (2026-11-10): çubuğun sayısına dokununca o dersin soruları konuya göre, en yeniden eskiye açılır.
      [...document.querySelectorAll('#app .report-bar .chip')].find((c) => c.dataset.tab === 'denemeler')?.click(); await wait(100);
      const subjBtn = document.querySelector('#app .bar-btn');
      if (subjBtn) {
        subjBtn.click();
        const slot = subjBtn.nextElementSibling;
        for (let i = 0; i < 40 && /Yükleniyor/.test(slot?.textContent || 'Yükleniyor'); i++) await wait(150);
        const dates = [...slot.querySelectorAll('p.small.muted')].map((p) => p.textContent.match(/(\d{1,2}) (\S+)/)).filter(Boolean).length;
        const ok = !slot.hidden && (slot.querySelectorAll('h4.wrong-group').length >= 1 || /bulunamadı/.test(slot.textContent));
        subjBtn.click(); await wait(100);
        check('Rapor: derse göre yanlış sayısına dokununca sorular konuya göre açılır, yeniden dokununca kapanır', ok && slot.hidden,
          `${slot.querySelectorAll('h4.wrong-group').length} konu, ${dates} soru`);
      } else check('Rapor: derse göre yanlış sayısı', true, 'deneme yanlışı yok, atlandı');
      // Zayıf konular (2026-11-09): "Yanlış soruları göster" o konunun yanlış sorularını kartın altında açar (soru metni,
      // şıklar ya da deneme fotoğrafı); yeniden dokununca kapanır. Salt okunur.
      [...document.querySelectorAll('#app .report-bar .chip')].find((c) => c.dataset.tab === 'zayif')?.click(); await wait(100);
      const weakBtn = [...document.querySelectorAll('#app button')].find((x) => /^Yanlış soruları göster \(\d+\)$/.test(x.textContent));
      if (weakBtn) {
        weakBtn.scrollIntoView({ block: 'center' }); weakBtn.click();
        const slot = weakBtn.nextElementSibling;
        for (let i = 0; i < 40 && /Yükleniyor/.test(slot?.textContent || 'Yükleniyor'); i++) await wait(150);
        const shown = !!slot && !slot.hidden && (slot.querySelectorAll('.choice, img, .stem, .exam-img').length >= 1 || /bulunamadı|havuzda değil/.test(slot.textContent));
        const hiddenAns = !!slot && !slot.querySelector('.choice.right, .choice.wrong') && !/Çözüm:/.test(slot.textContent);
        weakBtn.click(); await wait(100);
        const groups = [...document.querySelectorAll('#app h3.weak-group')].map((x) => x.textContent.split(' · ')[0]);
        const order = studentSubjects(state.student).map((s) => SUBJECTS[s].name);
        const grouped = new Set(groups).size === groups.length && groups.every((g, i) => i === 0 || order.indexOf(groups[i - 1]) <= order.indexOf(g));
        check('Rapor: zayıf konular derse göre gruplu; "Yanlış soruları göster" soruları cevabı gizli açar, yeniden dokununca kapanır', shown && hiddenAns && slot.hidden && grouped && pageText().includes('yanlışlar nereden geliyor'),
          shown ? `${slot.querySelectorAll('.choice').length} şık, cevap ${hiddenAns ? 'gizli' : 'açık'}` : (slot?.textContent || 'panel yok').slice(0, 80));
      } else check('Rapor: zayıf konuda "Yanlış soruları göster"', true, 'zayıf konu yok, atlandı');
      // Günün yanlışları derse göre gruplu (2026-11-09): her dersin başlığı bir kez çıkar, başlıktaki sayı altındaki yanlış
      // sayısına eşittir, dersler öğrencinin ders sırasıyla gelir.
      const heads = [...(dayBox()?.querySelectorAll('h4.wrong-group') || [])];
      if (heads.length) {
        const names = heads.map((x) => x.textContent.split(' · ')[0]);
        const order = studentSubjects(state.student).map((s) => SUBJECTS[s].name);
        const counts = heads.map((x) => { let n = 0; for (let el = x.nextElementSibling; el && !el.matches('h4.wrong-group'); el = el.nextElementSibling) if (el.querySelector('.tag')) n++; return n; });
        check('Rapor: günün yanlışları derse göre gruplu', new Set(names).size === names.length
          && names.every((n, i) => i === 0 || order.indexOf(names[i - 1]) <= (order.indexOf(n) < 0 ? 99 : order.indexOf(n)))
          && heads.every((x, i) => +x.textContent.match(/(\d+) yanlış/)?.[1] === counts[i]), heads.map((x) => x.textContent).join(', '));
      } else check('Rapor: günün yanlışları derse göre gruplu', true, 'o gün yanlış yok, atlandı');
    }

    // Velinin "Birlikte çöz"ü (2026-11-10; "Benzer sorularla dene"nin yerine, benzer sorular kartın içinde): Sorular sayfasında
    // kaçırdığı sorunun altında düğme; basınca kart açılır: şıklar düğme, cevap ve çözüm gizli. "Cevabı göster" doğru cevabı,
    // ilk seçimini ve çözümü açar, "Anladı mı?" sorar; "Anladım" benzer soruyu (ya da "kalmadı" notunu) getirir. Şıklara
    // dokunulmaz: hiçbir şey yazılmaz. Veli ve öğretmende var (öğretmen kendi dersinde), öğrencide yok.
    if (role !== 'student') {
      go('questions'); await settle();
      const tabs = [...document.querySelectorAll('#app .chip')];
      let btn = null;
      for (const name of ['Denemeler', 'Tekrarlar']) {
        tabs.find((x) => x.textContent === name)?.click(); await wait(150);
        btn = [...document.querySelectorAll('#app button')].find((x) => x.textContent === 'Birlikte çöz');
        if (btn) break;
      }
      if (btn) {
        btn.click(); await wait(150);
        const card = btn.nextElementSibling?.querySelector('.study-card');
        const hiddenFirst = !!card && card.querySelectorAll('button.choice').length >= 2 && !card.querySelector('.choice.right, .choice.wrong')
          && !/Doğru cevap|Çözüm:/.test(card.textContent);
        card?.querySelector('button.ghost')?.click(); await wait(100);
        const revealed = !!card && !!card.querySelector('.choice.right') && /Doğru cevap|Doğru\./.test(card.textContent) && /Anladı mı\?/.test(card.textContent)
          && !(card.querySelector('details')?.open);
        [...(card?.querySelectorAll('button') || [])].find((x) => x.textContent.startsWith('Anladım'))?.click();
        for (let i = 0; i < 40 && /aranıyor/.test(card?.querySelector('.check-panel')?.textContent || 'aranıyor'); i++) await wait(150);
        const panel = card?.querySelector('.check-panel');
        const asked = !!panel && panel.querySelectorAll('button.choice').length >= 2 && /Benzer soru 1 \/ \d/.test(panel.textContent);
        const none = !!panel && /benzer soru kalmadı/.test(panel.textContent);
        check('Veli ya da öğretmen: "Birlikte çöz" cevabı gizler, "Cevabı göster" açar, "Anladım" benzer soruyu getirir', btn.hidden && hiddenFirst && revealed && (asked || none),
          `${hiddenFirst ? 'gizli' : 'gizli değil'}, ${revealed ? 'açıldı' : 'açılmadı'}, ` + (asked ? panel.textContent.match(/Benzer soru 1 \/ \d/)[0] : none ? 'benzer soru kalmadı' : (panel?.textContent || 'panel yok').slice(0, 80)));
      } else check('Veli ya da öğretmen: "Birlikte çöz"', true, 'kaçırdığı soru yok, atlandı');
      // Birlikte bakılacaklar (2026-11-10): kartın kendisi birlikte çöz kartı; cevap ve çözüm gizli. Salt okunur.
      go('together'); await settle();
      const tCard = document.querySelector('#app article.card');
      if (tCard) {
        const ok = !!tCard.querySelector('.study-card') && tCard.querySelectorAll('.study-card .choice').length >= 2
          && !tCard.querySelector('.choice.right, .choice.wrong, .opt') && !/Çözüm/.test(tCard.textContent) && !!tCard.querySelector('button.block');
        check('Birlikte bakılacaklar: kart birlikte çöz kartı, cevap ve çözüm gizli, "Birlikte baktık" düğmesi durur', ok, tCard.textContent.slice(0, 60));
      } else check('Birlikte bakılacaklar: birlikte çöz kartı', true, 'birlikte bakılacak soru yok, atlandı');
    }

    // Ülke ve müfredat ayrımı (2026-11-09): seçili öğrencinin müfredatı Türkiye; konuların hepsi onun müfredatından gelir
    // (başka ülkenin aynı sınıftaki konuları karışmaz). Salt okunur.
    if (state.student) {
      const cur = studentCurriculum(state.student);
      const rows = await q(sb.from('topics').select('id, curriculum, grade').eq('curriculum', cur).in('grade', studentGrades(state.student)));
      const other = await q(sb.from('topics').select('id').neq('curriculum', cur).in('grade', studentGrades(state.student)));
      check('Müfredat: öğrencinin konuları kendi müfredatından', cur === 'tr' && rows.length > 0 && rows.every((r) => r.curriculum === cur),
        `müfredat ${cur}, ${rows.length} konu` + (other.length ? `; aynı sınıfta başka müfredattan ${other.length} konu var (gösterilmiyor)` : ''));
    }

    // Supabase bir istekte en çok 1000 satır verir; q() kalan sayfaları da okur (2026-11-09). Soru havuzu 1000'den büyük:
    // okunan satır sayısı veritabanının saydığıyla aynı olmalı, hiçbir satır iki kez gelmemeli. Salt okunur.
    {
      // Havuzun tamamı değil, bir sınıfın soruları okunur (2026-12-05: havuz 40 bini geçince tamamını saymak zaman
      // aşımına düşüyor, okumak dakikalar sürüyordu; uygulama da havuzun tamamını hiç okumaz).
      const part = () => sb.from('questions').select('id', { count: 'exact', head: true }).eq('active', true).gte('topic_id', 'g4.').lt('topic_id', 'g4/');
      const { count } = await part();
      const rows = await q(sb.from('questions').select('id').eq('active', true).gte('topic_id', 'g4.').lt('topic_id', 'g4/'));
      check('1000 satırdan büyük okuma eksiksiz gelir', count > 0 && rows.length === count && new Set(rows.map((r) => r.id)).size === count,
        `veritabanı ${count}, okunan ${rows.length}` + (count <= SB_PAGE ? '; havuz 1000 satırdan küçük, sayfalama denenmedi' : ''));
    }

    // Fotoğraf gönderme sayfası (velinin isteği, 2026-11-09): Gönder çubuğu hep ekranda (yapışkan); gönderilmemiş fotoğraf
    // varken başka sayfaya geçmek ya da geri tuşu pencereyle sorar: "Sayfada kal" fotoğrafları korur, "Fotoğrafları sil ve
    // çık" çıkar. "Fotoğrafları gönder"e basılmaz: hiçbir şey yazılmaz.
    if (role !== 'teacher') {
      const page = role === 'student' ? 'ask' : 'upload', other = role === 'student' ? 'home' : 'report';
      go(other); await settle();
      go(page); await settle();
      const input = document.querySelector('#app .card input[type=file]');
      const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array([255, 216, 255])], 'zz-smoke.jpg', { type: 'image/jpeg' }));
      if (input) { input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true })); }
      await wait(100);
      const bar = document.querySelector('#app .send-bar');
      const sticky = !!bar && getComputedStyle(bar).position === 'sticky' && /^Gönder \(1 fotoğraf\)$/.test(bar.querySelector('button')?.textContent || '');
      const btn = (t) => [...document.querySelectorAll('.ask button')].find((x) => x.textContent.trim() === t);
      go(other); await wait(200);
      const asked = !!document.querySelector('.ask') && state.tab === page && !!btn('Sayfada kal') && !!btn('Fotoğrafları sil ve çık')
        && (role !== 'student' || !!btn('Fotoğrafları gönder'));
      btn('Sayfada kal')?.click(); await wait(150);
      const kept = !document.querySelector('.ask') && state.tab === page && document.querySelectorAll('#app .thumb').length === 1;
      history.back(); await wait(400);
      const askedBack = !!document.querySelector('.ask') && state.tab === page && history.state?.tab === page;
      btn('Sayfada kal')?.click(); await wait(150);
      go(other); await wait(200);
      btn('Fotoğrafları sil ve çık')?.click(); await settle();
      check('Fotoğraf gönderme: Gönder çubuğu hep ekranda; gönderilmemiş fotoğrafla çıkarken pencere sorar, "Sayfada kal" fotoğrafı korur, "sil ve çık" çıkar',
        sticky && asked && kept && askedBack && state.tab === other && !document.querySelector('.ask'),
        [!sticky && 'Gönder çubuğu yapışkan değil ya da sayı yok', !asked && 'çıkarken sormadı', !kept && 'fotoğraf korunmadı', !askedBack && 'geri tuşunda sormadı',
          state.tab !== other && `çıkmadı (açık ${state.tab})`].filter(Boolean).join('; '));
    }

    if (role === 'student') {
      go('home'); await settle();
      // Soru çözerken geri tuşu: önce sorar (burada evet), ana sayfaya döner. Soru cevaplanmadığı için hiçbir şey yazılmaz.
      const s = state.cache?.topic?.entries?.length ? state.cache.topic : state.cache?.mistake;
      if (s?.entries?.length) {
        runSession('topic', s); await settle();
        const inSession = !!state.session && history.state?.overlay === 'session' && !document.querySelector('nav.tabs');
        // "Bu konuyu okulda henüz işlemedik" ve "Soruda sorun var" önce sorar (velinin isteği, 2026-11-09). Burada vazgeçilir:
        // konu bekletilmez, bildirim gönderilmez, hiçbir şey yazılmaz.
        const byText = (t) => [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === t);
        const inAsk = (t) => [...document.querySelectorAll('.ask button')].find((x) => x.textContent.trim() === t);
        const index0 = state.session.index, total0 = state.session.entries.length;
        const taught = byText('Bu konuyu okulda henüz işlemedik');
        let askTaught = !taught; // hata tekrarında bu düğme yok
        if (taught) {
          taught.click(); await wait(150);
          askTaught = !!inAsk('Evet, henüz işlemedik');
          inAsk('Vazgeç, soruyu çözeceğim')?.click(); await wait(150);
          askTaught = askTaught && !document.querySelector('.ask') && !taught.disabled;
        }
        byText('Soruda sorun var')?.click(); await wait(100);
        byText('Çok zor')?.click(); await wait(50);
        [...document.querySelectorAll('#app .card button.primary')].find((x) => x.textContent.trim() === 'Gönder')?.click(); await wait(150);
        const askReport = !!inAsk('Evet, bildir');
        inAsk('Vazgeç')?.click(); await wait(150); // bildirim kutusunun kendi "Vazgeç"i değil, penceredeki
        check('Oturumda "henüz işlemedik" ve "Soruda sorun var" önce sorar; vazgeçince soru yerinde kalır',
          askTaught && askReport && !document.querySelector('.ask') && !!byText('Soruda sorun var') && state.session?.index === index0
          && state.session.entries.length === total0, [!askTaught && 'işlemedik sormadı', !askReport && 'bildirim sormadı'].filter(Boolean).join('; '));
        history.back(); await settle();
        check('Soru çözerken geri tuşu ana sayfaya döner', inSession && !state.session && state.tab === 'home' && !history.state?.overlay);
      } else check('Soru çözerken geri tuşu', true, 'bugün soru yok, atlandı');

      // Oturum sonu: "Ana sayfa" oturum kaydını geri alır, geri tuşunda ana sayfa iki kez durmaz.
      go('home'); await settle();
      const d0 = navDepth();
      runSession('topic', { entries: [], seconds: 0 }); await settle();
      [...document.querySelectorAll('button')].find((x) => x.textContent === 'Ana sayfa')?.click(); await settle();
      check('Oturum sonu "Ana sayfa" geçmişi şişirmez', state.tab === 'home' && navDepth() === d0 && !history.state?.overlay, `derinlik ${d0} → ${navDepth()}`);

      // Deneme: geri tuşu önce sorar, deneme telefonda saklanır, Deneme sayfasına dönülür.
      go('upload'); await settle();
      if (!savedExam()) {
        await startMixedExam(isLgsStudent(state.student) ? 'sayisal' : null); await settle();
        const inExam = !!state.exam && history.state?.overlay === 'exam';
        history.back(); await settle();
        check('Denemede geri tuşu Deneme sayfasına döner, deneme saklanır', inExam && !state.exam && state.tab === 'upload' && !!savedExam());
        dropExam(); go('upload', 'replace'); await settle();
      } else check('Denemede geri tuşu', true, 'telefonda yarım deneme var, atlandı');

      // Gerçek LGS kitapçığı yalnızca bütün soruları gelip hepsinin konusu işlenince görünür.
      go('upload'); await settle();
      const [bq, ts] = await Promise.all([
        sb.from('questions').select('booklet, topic_id').in('booklet', BOOKLETS.map((x) => x[0])).eq('active', true),
        sb.from('topic_status').select('topic_id').eq('student_id', sid()).in('status', ['active', 'gap']),
      ]);
      const openSet = new Set((ts.data || []).map((x) => x.topic_id));
      const shown = new Set([...document.querySelectorAll('#app .card b')].map((x) => x.textContent));
      const wrongBooklets = BOOKLETS.filter(([id, title, , n]) => {
        const rows = (bq.data || []).filter((x) => x.booklet === id);
        const due = isLgsStudent(state.student) && rows.length >= n && rows.every((x) => !x.topic_id || openSet.has(x.topic_id));
        return due !== shown.has(title);
      }).map((x) => x[1]);
      check('Gerçek LGS kitapçığı konuları işlenince görünür', !bq.error && !ts.error && !wrongBooklets.length,
        bq.error?.message || ts.error?.message || wrongBooklets.join(', '));

      // Kelime kartları: oyun soru çözme gibi açılır (alt menü gizli, dört şık); şık seçilince sorulardaki emin olma
      // ölçeği çıkar, ölçek seçilmeden gönderilemez; geri tuşu önce sorar, Kelime sayfasına döner. Kart gönderilmez,
      // hiçbir şey yazılmaz.
      if (wordsPerDay(state.student) > 0) {
        go('words'); await settle();
        const startBtn = [...document.querySelectorAll('#app button')].find((x) => /^(Başla|Devam et|\d+ kelime daha)$/.test(x.textContent));
        if (startBtn) {
          startBtn.click(); await settle();
          const inGame = state.session?.track === 'words' && history.state?.overlay === 'session' && !document.querySelector('nav.tabs')
            && !!document.querySelector('.trip') // yolculuk çubuğu kartın üstünde
            && document.querySelectorAll('.word-opt').length === 4
            && (!!document.querySelector('.word-big')?.textContent || !!document.querySelector('.listen-big')); // dinleme kartında yazı yok
          document.querySelector('.word-opt')?.click(); await wait(100);
          const send = [...document.querySelectorAll('#app button.primary')].find((x) => x.textContent === 'Cevabı gönder');
          const scale = document.querySelectorAll('.scale .conf').length === 4 && !!send && send.disabled && !send.closest('[hidden]');
          history.back(); await settle();
          check('Kelime kartı açılır, emin olma ölçeği çıkar, geri tuşu Kelime sayfasına döner',
            inGame && scale && !state.session && state.tab === 'words' && !history.state?.overlay,
            [!inGame && 'kart açılmadı', !scale && 'ölçek yok'].filter(Boolean).join('; '));
        } else check('Kelime kartı', true, 'çalışacak kelime yok, atlandı');
      }

      // Kartlar: şaka, bilmece, bulmaca, fıkra ve şiir hatasız çizilir.
      let cardErr = null;
      try { for (let i = 0; i < 40; i++) { jokeCard(); poemCard('Mola'); } } catch (e) { cardErr = e.message; }
      check('Şaka ve şiir kartları', !cardErr, cardErr || '');
    }
    // Yazdırma ve Excel (velinin isteği, 2026-11-21): 'cikti' sayfası açılır; üstte derse ve konuya göre yanlış grafiği, altında
    // sorular (kâğıda en çok 60). "Excel'e aktar" gerçek bir .xlsx üretir (indirme burada durdurulur, dosyanın satır sayısı
    // ekrandaki soru sayısıyla aynı olmalı); "Yazdır" yazdırma penceresini bir kez açar (burada pencere açılmaz). Sayfaya
    // öğrencide Konular'dan, veli ve öğretmende Sorular'dan ve raporun Zayıf konular sekmesindeki grafikten gidilir.
    {
      go(role === 'student' ? 'topics' : 'questions'); await settle();
      const entry = !!document.querySelector('#app .export-open');
      let reportChart = true;
      if (role !== 'student') {
        go('report'); await settle();
        [...document.querySelectorAll('#app .report-bar .chip')].find((c) => c.dataset.tab === 'zayif')?.click(); await wait(100);
        reportChart = document.querySelector('#app .report-panel[data-tab="zayif"]')?.firstElementChild?.classList.contains('miss-chart') === true;
      }
      go('cikti'); await settle();
      const n = +((document.querySelector('#app .export-controls p.small')?.textContent || '').match(/^(\d+) soru/) || [])[1];
      const cards = document.querySelectorAll('#app .print-q').length;
      const chart = !!document.querySelector('#app .print-sheet .miss-chart');
      const hiddenHead = !!document.querySelector('#app .print-only') && getComputedStyle(document.querySelector('#app .print-only')).display === 'none';
      let blob = null, name = null, printed = 0, rowsIn = -1;
      const realUrl = URL.createObjectURL, realClick = HTMLAnchorElement.prototype.click, realPrint = window.print;
      URL.createObjectURL = (b) => { blob = b; return realUrl.call(URL, b); };
      HTMLAnchorElement.prototype.click = function () { if (this.download) { name = this.download; return; } return realClick.call(this); };
      window.print = () => { printed++; };
      try {
        if (n) {
          document.querySelector('#app .export-excel').click(); await wait(200);
          const txt = blob ? new TextDecoder().decode(new Uint8Array(await blob.arrayBuffer())) : '';
          rowsIn = txt.slice(txt.indexOf('<worksheet'), txt.indexOf('</worksheet>')).split('<row ').length - 2; // başlık satırı hariç
          document.querySelector('#app .export-controls button.primary').click();
          for (let i = 0; i < 70 && !printed; i++) await wait(150);
        }
      } finally { URL.createObjectURL = realUrl; HTMLAnchorElement.prototype.click = realClick; window.print = realPrint; }
      // Konu konu (2026-11-21): sorular konu başlıklarının altında; konu listeden ya da grafikteki satırdan seçilince yalnızca
      // o konunun soruları kalır (sayı listedeki sayıyla aynı, tek başlık); "Bütün konular" hepsini geri getirir.
      const sel = document.querySelector('#app #export-topic');
      const countNow = () => +((document.querySelector('#app .export-controls p.small')?.textContent || '').match(/^(\d+) soru/) || [])[1];
      const pickTopic = async (v) => { sel.value = v; sel.dispatchEvent(new Event('change')); await wait(300); };
      let topicOk = !!sel && (!n || document.querySelectorAll('#app .print-topic').length >= 1);
      let topicNote = '';
      if (topicOk && n && sel.options.length > 1) {
        const opt = sel.options[1];
        const want = +(opt.textContent.match(/\((\d+)\)$/) || [])[1];
        await pickTopic(opt.value);
        const one = countNow() === want && document.querySelectorAll('#app .print-topic').length === 1
          && document.querySelectorAll('#app .print-q').length === Math.min(want, 60) && !document.querySelector('#app .miss-pick');
        await pickTopic('all');
        const row = document.querySelector('#app .print-sheet .miss-pick');
        const key = row?.dataset.topic;
        row?.click(); await wait(300);
        const byChart = !!key && sel.value === key && document.querySelectorAll('#app .print-topic').length === 1;
        await pickTopic('all');
        topicOk = one && byChart && countNow() === n;
        topicNote = `; konu seçimi: ${opt.textContent}${one ? '' : ' (liste seçimi tutmadı)'}${byChart ? '' : ' (grafikten seçim tutmadı)'}`;
      }
      // Hâlâ soru işareti olanlar (2026-11-21): açılışta bu seçili (hiç yoksa bütün yanlışlara düşer ve bunu söyler); her soruda
      // "sonradan anladı mı" etiketi; bu seçimde sonradan anladığı soru yok, "Bütün yanlış ve boşlar"da sayı azalmaz.
      const kindChip = (v) => document.querySelector(`#app [data-filter="kind"] .chip[data-v="${v}"]`);
      const pressed = ['open', 'all', 'together'].find((v) => kindChip(v)?.getAttribute('aria-pressed') === 'true');
      const fell = document.querySelector('#app .export-fallback')?.hidden === false;
      const tags = [...document.querySelectorAll('#app .print-q .miss-verdict')].map((x) => x.dataset.verdict);
      kindChip('all')?.click(); await wait(300);
      const nAll = countNow();
      const tagsAll = document.querySelectorAll('#app .print-q .miss-verdict').length === document.querySelectorAll('#app .print-q').length;
      kindChip('open')?.click(); await wait(300);
      const nOpen = countNow();
      const openOk = !!kindChip('open') && tagsAll && nOpen <= nAll && ![...document.querySelectorAll('#app .print-q .miss-verdict')].some((x) => x.dataset.verdict === 'anladi')
        && (pressed === 'open' ? !fell && n === nOpen && !tags.includes('anladi') : pressed === 'all' && fell && nOpen === 0 && n === nAll);
      topicOk = topicOk && openOk;
      topicNote += `; soru işareti ${nOpen} / hepsi ${nAll}${openOk ? '' : ' (süzme tutmadı)'}`;
      const filled = !n ? pageText().includes('bu seçimde soru yok') && document.querySelector('#app .export-excel').disabled
        : rowsIn === n && /^telafio-.*\.xlsx$/.test(name || '') && printed === 1 && document.querySelectorAll('#app .print-sheet .miss-subject').length >= 1;
      check('Yazdır ve Excel: sayfa açılır, üstte konu grafiği, açılışta hâlâ soru işareti olanlar, sorular konu konu (kâğıda en çok 60), konu seçilince yalnızca o konu, Excel dosyasında her soru bir satır, Yazdır pencereyi bir kez açar',
        state.tab === 'cikti' && entry && reportChart && chart && hiddenHead && Number.isFinite(n) && cards === Math.min(n, 60) && filled && topicOk,
        `${n} soru, ${cards} kart, Excel ${rowsIn} satır${entry ? '' : '; giriş düğmesi yok'}${reportChart ? '' : '; raporda grafik yok'}${chart ? '' : '; grafik yok'}${topicNote}`);
    }
    // Plan sınırları (velinin isteği, 2026-11-22: "20 soru sınırını yapalım, kullanıcılar unlock yapabilsinler… ayda 6 deneme,
    // paralıda bile"). Plan taklit edilir, hiçbir şey kaydedilmez ("İsteğimi gönder"e basılmaz).
    const FREE_PLAN = { plan: 'free', gift: false, daily_questions: 20, exams_week: 1, uploads: false, question_week: 10, question_used: 2, process_day: 50, paper_month: 1, books_month: 0, paper_used: 1, books_used: 0, words: false, typing: false, army: false };
    const PAID_PLAN = { plan: 'family', gift: false, daily_questions: null, exams_week: null, uploads: true, paper_month: 6, books_month: 2, paper_used: 6, books_used: 0 };
    const btnBy = (re) => [...document.querySelectorAll('#app button')].find((x) => re.test(x.textContent.trim()));
    if (role === 'student') {
      setPlan(FREE_PLAN);
      go('home'); await settle();
      const line = document.querySelector('#app .quota-line')?.textContent || '';
      const c = state.cache || {};
      const offered = (c.mistake?.entries.length || 0) + (c.topic?.entries.length || 0) + (c.extra?.entries.length || 0);
      const solved = +(line.match(/sorunun (\d+) tanesini/)?.[1] ?? (/Bugünlük bu kadar/.test(line) ? 20 : NaN));
      const navNames = [...document.querySelectorAll('nav.tabs button')].map((x) => x.textContent.trim());
      const paidTabs = navNames.filter((x) => x === 'Klavye' || x === 'İngilizce');
      check('Plan: bedavada ana sayfada günlük 20 soru satırı; sunulan sorular kalan hakkı aşmaz; çocuğa teklif yok; Klavye ve İngilizce sekmeleri ve asker kahraman kapalı',
        !!line && Number.isFinite(solved) && offered <= Math.max(0, 20 - solved) && !document.querySelector('#app .quota-unlock') && !/dolar/.test(pageText())
        && !paidTabs.length && !armyOpen(state.student) && armyOn(state.student) === (state.student.hero_army ?? ((state.student.grade || 8) <= 7)),
        `satır "${line}", sunulan ${offered}${paidTabs.length ? '; sekmeler ' + paidTabs.join() : ''}`);
      go('send'); await settle();
      // Soru fotoğrafı bedavada da açık, haftada 10; kâğıt deneme ayda 1 (velinin isteği, 2026-11-25); kitap kapalı.
      const sendOff = pageText().includes('1 kâğıt denemenin 1 tanesi') && pageText().includes('10 soru fotoğrafının 2 tanesi')
        && pageText().includes('sıra gelince çözümünü yazarım') && !pageText().includes('bir saat içinde çözümünü')
        && btnBy(/^Soru ekle$/) && !btnBy(/^Soru ekle$/).disabled && btnBy(/^Kâğıt denemeyi yükle$/)?.disabled;
      go('ask'); await settle();
      const askFree = !document.querySelector('#app .quota-lock') && !!document.querySelector('#app input[type=file]') && pageText().includes('10 soru fotoğrafının 2 tanesi');
      go('paper'); await settle();
      const paperLock = !!document.querySelector('#app .quota-lock') && !!btnBy(/^Soru gönder$/) && !document.querySelector('#app .quota-unlock') && !document.querySelector('#app input[type=file]');
      setPlan({ ...FREE_PLAN, question_used: 10 });
      go('send'); await settle();
      const sendFull = btnBy(/^Soru ekle$/)?.disabled && pageText().includes('bu haftanın soru fotoğrafları tamam');
      go('ask'); await settle();
      const lockKid = askFree && paperLock && !!sendFull && !!document.querySelector('#app .quota-lock') && pageText().includes('yeni hak pazartesi')
        && !document.querySelector('#app .quota-unlock') && !document.querySelector('#app input[type=file]') && !/dolar/.test(pageText());
      setPlan(FREE_PLAN);
      go('upload'); await settle();
      const starts = [...document.querySelectorAll('#app button')].filter((x) => /^(Başla|Yeniden çöz)$/.test(x.textContent.trim()));
      const examOk = starts.length > 0 && starts.every((x) => x.disabled === !!state.examWait) && (!state.examWait || pageText().includes('bu haftanın denemesini çözdün'));
      check('Plan: bedavada soru fotoğrafı açık (haftada 10, sayaçla), hak dolunca kilitli ve teklifsiz; ayın 1 kâğıt denemesi dolunca kilitli; Deneme sekmesi haftalık hakka göre',
        !!sendOff && lockKid && examOk, [!sendOff && 'Yükle sayfası', !askFree && 'soru sayfası açık değil', !paperLock && 'kâğıt deneme kilidi', !sendFull && 'hak dolunca düğme', !lockKid && 'hak dolunca kilit', !examOk && `deneme düğmeleri (bekleme ${state.examWait})`].filter(Boolean).join('; '));
      setPlan(PAID_PLAN);
      go('send'); await settle();
      const paidSend = pageText().includes('6 kâğıt denemenin 6 tanesi') && btnBy(/^Kâğıt denemeyi yükle$/)?.disabled && !btnBy(/^Soru ekle$/)?.disabled;
      go('paper'); await settle();
      const paidLock = pageText().includes('bu ayın kâğıt denemeleri tamam');
      go('ask'); await settle();
      const askOpen = !document.querySelector('#app .quota-lock');
      go('home'); await settle();
      check('Plan: aile planında günlük sınır yok; ayın 6 kâğıt denemesi dolunca deneme yükleme kapanır, soru fotoğrafı açık kalır',
        !!paidSend && paidLock && askOpen && !document.querySelector('#app .quota-line'),
        [!paidSend && 'Yükle', !paidLock && 'deneme sayfası', !askOpen && 'soru sayfası kilitli', document.querySelector('#app .quota-line') && 'günlük satır var'].filter(Boolean).join('; '));
    }
    if (role === 'parent' && state.student) {
      const cardText = async () => {
        go('home'); await settle(); go('settings'); await settle();
        for (let i = 0; i < 40 && !document.querySelector('#app .quota-card h2'); i++) await wait(150);
        return (document.querySelector('#app .quota-card')?.textContent || '').toLocaleLowerCase('tr');
      };
      setPlan(FREE_PLAN);
      const freeText = await cardText();
      const unlock = document.querySelector('#app .quota-card .quota-unlock');
      unlock?.click(); await wait(200);
      const dlg = document.querySelector('.ask');
      const dlgText = (dlg?.textContent || '').toLocaleLowerCase('tr');
      const dlgOk = !!dlg && dlgText.includes('isteğimi gönder') && dlgText.includes('hiçbir ödeme alınmaz');
      [...(dlg?.querySelectorAll('button') || [])].find((x) => x.textContent.trim() === 'Vazgeç')?.click(); await wait(150);
      // Açmadan önce veli çocuğun neyle karşılaşacağını okur; oyunları Günlük plan'dan çocuk çocuk kapatır (kaydedilmez).
      const preview = document.querySelector('#app .quota-card details.quota-preview');
      const previewOk = !!preview && preview.querySelectorAll('b').length >= 5 && /uzaylı savaşı/.test(preview.textContent) && /kimse ölmez/.test(preview.textContent);
      let games = null;
      for (let i = 0; i < 40 && !(games = document.querySelector('#app .games-setting')); i++) await wait(150);
      const gHero = games?.querySelector('input[aria-label="Kahramanın oyunları açık"]'), gRocket = games?.querySelector('input[aria-label="Kelime roketi açık"]');
      check('Plan: velide "Çocuğunuz neyle karşılaşacak?" açıklaması (beş başlık, oyunun ne olduğu); Günlük planda Oyunlar satırı çocuğun ayarıyla',
        previewOk && !!gHero && !!gRocket && gHero.checked === heroGamesOn(state.student) && gRocket.checked === typingGameOn(state.student),
        [!previewOk && 'açıklama', !(gHero && gRocket) && 'Oyunlar satırı yok'].filter(Boolean).join('; '));
      // Veli de çocuğunun yapamadığı soruları yükler (velinin isteği, 2026-11-24): raporun Yüklemeler sekmesinde çağrı kartı.
      go('report'); await settle();
      btnBy(/^Yüklemeler$/)?.click(); await wait(400);
      let askCard = null;
      for (let i = 0; i < 20 && !((askCard = document.querySelector('#app .quota-ask'))?.querySelector('.quota-line:not([hidden])')); i++) await wait(150);
      const askCardOk = !!askCard && /10 soru fotoğrafının 2 tanesi/.test(askCard.textContent) && !/benzer/i.test(askCard.textContent) && /sıraya girer/.test(askCard.textContent);
      go('ask'); await settle();
      const parentAsk = state.tab === 'ask' && !!document.querySelector('#app input[type=file]') && !document.querySelector('#app .quota-lock');
      check('Plan: veli de soru yükler: raporun Yüklemeler sekmesinde "Yapamadığı soruları yükleyin" kartı ve haftalık sayaç; Soru gönder sayfası velide açılır',
        askCardOk && parentAsk, [!askCardOk && 'kart', !parentAsk && 'soru sayfası'].filter(Boolean).join('; '));
      // Günlük plan uyarısı (velinin isteği, 2026-11-30): bedavada toplam plan sınırını geçince not çıkar; kaydetmez.
      setPlan(FREE_PLAN); go('settings'); await settle();
      let capIn = null;
      for (let i = 0; i < 30 && !(capIn = document.querySelector('#app input[aria-label="Günlük toplam soru sayısı"]')); i++) await wait(150);
      const capWas = capIn?.value;
      const setTotal = (v) => { capIn.value = v; capIn.dispatchEvent(new Event('input', { bubbles: true })); };
      if (capIn) setTotal(60);
      const capOn = !!capIn && !document.querySelector('#app .quota-cap')?.hidden && /en çok 20 soru/.test(document.querySelector('#app .quota-cap')?.textContent || '');
      if (capIn) setTotal(15);
      const capOff = !!capIn && document.querySelector('#app .quota-cap')?.hidden === true;
      if (capIn) setTotal(capWas);
      check('Günlük plan: bedavada toplam 20\'yi geçince "çocuğa günde en çok 20 soru gelir, ayar saklanır" notu çıkar, altında çıkmaz',
        capOn && capOff, [!capIn && 'toplam kutusu yok', capIn && !capOn && 'not çıkmadı', capIn && !capOff && 'not kalkmadı'].filter(Boolean).join('; '));
      // Bedavada kapalı özelliklerin ayarları kapalı bir bölümde, açıklamasıyla durur (velinin isteği, 2026-11-30).
      const later = document.querySelector('#app details.quota-later');
      const inLater = (sel) => !!later?.querySelector(sel);
      const laterOk = !!later && !later.open && /şu an açık değil/.test(later.textContent) && /ayarladığınız gibi açılır/.test(later.textContent)
        && inLater('input[aria-label="Klavye dersleri (Klavye sekmesi) açık"]') && inLater('.games-setting')
        && (isUsCurriculum(state.student) || inLater('input[aria-label="Kelime kartları (İngilizce sekmesi) açık"]'));
      check('Günlük plan: bedavada klavye, kelime kartları, kahraman ve oyun ayarları "Aile planında açılan ayarlar" bölümünde kapalı durur, açıklaması var',
        laterOk, laterOk ? '' : (later ? 'bölümün içeriği' : 'bölüm yok'));
      // Bize yazın (velinin isteği, 2026-11-25): Ayarlar'da kart, yazışma sayfası; bir şey göndermez.
      go('settings'); await settle();
      let fbCard = null;
      for (let i = 0; i < 20 && !(fbCard = document.querySelector('#app .fb-card')); i++) await wait(150);
      btnBy(/^Yazışmayı aç$/)?.click(); await settle();
      for (let i = 0; i < 20 && !document.querySelector('#fb-text'); i++) await wait(150);
      const fbOpen = state.tab === 'feedback' && !!document.querySelector('#fb-text') && pageText().includes('yapay zekâ') && !!btnBy(/^Gönder$/);
      check('Bize yazın: velinin Ayarlar sayfasında kart; yazışma sayfasında mesaj kutusu, Gönder ve asistanın yapay zekâ olduğu açıklaması',
        !!fbCard && fbOpen, [!fbCard && 'kart yok', !fbOpen && `sayfa (${state.tab})`].filter(Boolean).join('; '));
      go('upload'); await settle();
      const lockParent = !!document.querySelector('#app .quota-lock .quota-unlock') && !!btnBy(/^Yapamadığı soruları yükle$/) && !document.querySelector('#app input[type=file]');
      check('Plan: velinin Ayarlar\'ında bedava plan kartı ve "Kilidi aç" (pencere sorar, vazgeçilince kaydedilmez); velinin yükleme sayfası kilitli ve teklifli',
        freeText.includes('bedava plan') && freeText.includes('günde 20 soru') && !!unlock && dlgOk && !document.querySelector('.ask') && lockParent,
        [!freeText.includes('bedava plan') && 'kart yok', !unlock && 'düğme yok', !dlgOk && 'pencere', !lockParent && 'yükleme kilidi'].filter(Boolean).join('; '));
      setPlan({ ...FREE_PLAN, requested_at: new Date().toISOString() });
      const askedText = await cardText();
      const asked = askedText.includes('isteğin alındı') && !document.querySelector('#app .quota-card .quota-unlock');
      setPlan(PAID_PLAN);
      const paidText = await cardText();
      go('upload'); await settle();
      const paidLock = pageText().includes('bu ayın kâğıt denemeleri tamam');
      setPlan(PLAN_OPEN);
      const giftText = await cardText();
      check('Plan: istek bırakılınca "İsteğin alındı"; aile planında bu ayın yükleme sayımı ve dolan deneme hakkı; hediye abonelikte sınır yok',
        asked && paidText.includes('aile planı') && paidText.includes('6 kâğıt denemenin 6 tanesi') && paidLock && giftText.includes('hediye abonelik'),
        [!asked && 'istek', !paidText.includes('6 kâğıt denemenin 6 tanesi') && 'sayım', !paidLock && 'deneme kilidi', !giftText.includes('hediye abonelik') && 'hediye'].filter(Boolean).join('; '));
    }
    go(root); await settle();
  } finally {
    window.planInfo = realPlanInfo;
    if (typeof planForget === 'function') planForget();
    window.confirm = realConfirm;
    window.removeEventListener('error', onErr);
    window.removeEventListener('unhandledrejection', onErr);
  }
  check('Sayfada yakalanmamış hata yok', !errors.length, errors.slice(0, 3).join(' | '));
  return results.join('\n');
})();
