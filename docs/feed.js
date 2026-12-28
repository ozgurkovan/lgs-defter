/* Kahramanı besleme (velinin isteği, 2026-11-09). Çocuk çalışmazsa kahraman acıkır; çalıştıkça bronz kazanır, bronzla
   yandaki raftan yemek alıp kahramana kendi eliyle yedirir. Kahraman tok kaldıkça mutlu olur, kasları diri kalır;
   acıkınca pazıları söner, halsiz görünür ama hep sevimli kalır. Seviye, araçlar ve alınan eşyalar hiç kaybolmaz.
   Bronz altından ayrı paradır: altın araçlara ve eşyalara, bronz yalnızca yemeğe gider. Kahraman ana sayfada çocuğu
   çalışmaya çağırır: yardım ister, suçlamaz. Veli çocuk başına açıp kapatır (Ayarlar → Günlük plan; 7. sınıfa kadar açık
   gelir, 8. sınıftan sonra kapalı: büyük çocuğa çocukça gelebilir), hastalıkta ve tatilde açlığı dondurur.
   Veritabanı: supabase/hero-feed.sql (hero_meals, profiles.hero_feed / hero_feed_at / hero_pauses) ve
   supabase/plan-history.sql (hero_feed_stats, her günün planı). */

/* Besleme: saf kısım (tools/test-feed.mjs bunu dener) */

// Beslemenin başladığı an: bronz ve tokluk bundan önceki çalışmadan sayılmaz (kimse ilk gün yığınla bronzla başlamasın).
// Veli sonradan açarsa o çocuk için açtığı an (profiles.hero_feed_at).
const FEED_START = '2026-11-09T00:00:00+03:00';
const FEED_DECAY = 50; // 35 soruluk planda günde düşen tokluk: tam tok kahraman iki günde acıkır
// Fiyatlar herkes için aynı (velinin isteği, 2026-12-17: kardeşler birbirinin rafını görüyor; çok soru çözen az hamburger
// almasın). Fiyat 35 soruluk plana göre. Plan farkını açlık taşır: planı büyük olanın kahramanı daha çabuk acıkır, en çok
// 50 soruluk plan kadar (tavan); planı küçük olanınki daha yavaş acıkır.
const FEED_PRICE_PLAN = 35;
const FEED_HUNGER_CAP = 50;
const FEED_WORDS_PER = 4; // ilk denemede doğru dört kelime kartı 1 bronz
const FEED_GAME_CHARS = 40; // Kelime roketinde yazılan her 40 harf 1 bronz (günlük sınıra kadar)
// Yemekler. k: fiyatın 35 soruluk plana oranı; value: doyurduğu kadar (tokluk 0–100). treat: keyif yiyeceği, doyurduğuna
// göre pahalı.
const FEED_FOODS = [
  { id: 'elma', name: 'Elma', emoji: '🍎', k: 0.07, value: 6 },
  { id: 'sut', name: 'Süt', emoji: '🥛', k: 0.12, value: 10 },
  { id: 'kahvalti', name: 'Kahvaltı', emoji: '🍳', k: 0.25, value: 22 },
  { id: 'yemek', name: 'Yemek', emoji: '🍲', k: 0.4, value: 36 },
  { id: 'hamburger', name: 'Hamburger', emoji: '🍔', k: 0.4, value: 30, treat: true },
  { id: 'pasta', name: 'Pasta', emoji: '🍰', k: 0.3, value: 18, treat: true },
];
// Besleme açık mı: veli seçtiyse o; seçmediyse 7. sınıfa kadar açık.
const feedOn = (p) => p?.hero_feed ?? ((p?.grade ?? 8) <= 7);
const feedStart = (p) => (p?.hero_feed_at && new Date(p.hero_feed_at) > new Date(FEED_START) ? p.hero_feed_at : FEED_START);
const feedPaused = (p) => Array.isArray(p?.hero_pauses) && p.hero_pauses.some((x) => Array.isArray(x) && x[0] && !x[1]);
const feedPrice = (food) => Math.max(1, Math.round(food.k * FEED_PRICE_PLAN));
// Günde düşen tokluk: günlük plandaki soru sayısıyla orantılı, en çok 50 soruluk plan kadar.
const feedDecay = (unit) => (FEED_DECAY * Math.min(Math.max(0, unit || 0), FEED_HUNGER_CAP)) / FEED_PRICE_PLAN;
// Kazanılan bronz, gün gün sayılardan (hero_feed_stats). unit: günlük plandaki soru sayısı. Her doğru cevap 1 bronz;
// planın yarısını ve tamamını çözdüğü gün ikramiye (doğru sayısından bağımsız: zorlanan çocuğun kahramanı aç kalmasın);
// ilk denemede doğru dört kelime kartı 1; günün klavye dersleri (yıldızlı, günlük ders sayısına kadar) ve Kelime roketi
// (günlük sınıra kadar: oyun soru çözmenin yerini almasın).
// The rates never go below those of the 35-question plan the prices are based on.
function feedRates(unit) {
  const rate = Math.max(unit || 0, FEED_PRICE_PLAN);
  return { half: Math.round(rate * 0.1), lesson: Math.round(rate * 0.05), gameCap: Math.round(rate * 0.1) };
}
// The plans in force on a day (supabase/plan-history.sql): the last one that began before it and those that began on it.
// Days before the history began take its first plan. plans: [{ day, unit, typing }], oldest first.
function feedPlansOn(day, plans) {
  let from = 0;
  while (from + 1 < plans.length && !(plans[from + 1].day >= day)) from++;
  return plans.slice(from).filter((x, i) => i === 0 || x.day === day);
}
// Every day is counted with its own plan, so changing the plan never takes back bronze that was already earned (it did on
// 2026-12-28: a plan went from 35 to 18, the balance fell to 0 and new right answers did not show). On the day of a change
// the plan that pays more counts. Without a history all days are counted with today's plan.
function feedEarned(days, unit, typingGoal, plans) {
  const now = { unit, typing: typingGoal }, list = Array.isArray(plans) && plans.length ? plans : null;
  const sum = { correct: 0, bonus: 0, words: 0, typing: 0, game: 0 };
  const pay = (d, p) => {
    const r = feedRates(p.unit), answered = d.answered || 0;
    const bonus = (answered >= Math.ceil(p.unit / 2) ? r.half : 0) + (answered >= p.unit ? r.half : 0);
    const typing = Math.min(d.lessons || 0, p.typing || 0) * r.lesson, game = Math.min(r.gameCap, Math.floor((d.game_chars || 0) / FEED_GAME_CHARS));
    return { bonus, typing, game, total: bonus + typing + game };
  };
  for (const d of days || []) {
    const best = (list ? feedPlansOn(d.day, list) : [now]).map((p) => pay(d, p)).reduce((a, b) => (b.total > a.total ? b : a));
    sum.correct += d.correct || 0;
    sum.words += d.words || 0;
    sum.bonus += best.bonus;
    sum.typing += best.typing;
    sum.game += best.game;
  }
  sum.words = Math.floor(sum.words / FEED_WORDS_PER);
  return { ...sum, total: sum.correct + sum.bonus + sum.words + sum.typing + sum.game, ...feedRates(unit) };
}
// from ile to arasında açlığın işlediği süre (ms): dondurulan aralıklar düşülür.
function feedActiveMs(from, to, pauses) {
  let ms = to - from;
  for (const x of Array.isArray(pauses) ? pauses : []) {
    if (!Array.isArray(x) || !x[0]) continue;
    const a = Math.max(from, +new Date(x[0])), b = Math.min(to, x[1] ? +new Date(x[1]) : to);
    if (b > a) ms -= b - a;
  }
  return Math.max(0, ms);
}
// Şimdiki tokluk (0–100): son yemekten sonraki tokluktan, geçen süre kadar düşer. Hiç yemediyse beslemenin başında tam
// toktu. last: { after, at } ya da null. decay: günde düşen tokluk (feedDecay).
function feedSatiety(last, since, now, pauses, decay = FEED_DECAY) {
  const base = last ? last.after : 100, from = +new Date(last ? last.at : since);
  return Math.min(100, Math.max(0, base - (decay * feedActiveMs(from, now, pauses)) / 86400000));
}
// Kahramanın vücudu (velinin isteği, 2026-12-17: "ölmesin ama çok zayıflasın; çok beslenirse göbeği çıksın, birkaç
// aşamada kasa dönsün"). Kahraman hiç ölmez.
//  thin (0–1): tokluk sıfırda kaldıkça aşama aşama zayıflar: sıfırda geçen her gün bir aşama (1/3, 2/3, 1); ilk yemekte
//    hemen toparlanır (yediyse tokluk sıfırın üstüne çıkar).
//  belly / pump (0–1): son 24 saatte toplam FEED_BELLY ve üstü doyurmuş, son yemeği yeni yediyse göbeği çıkar; göbek
//    FEED_BELLY_STEPS aşamalarıyla birkaç dakikada kasa döner (göbek küçülürken pazılar şişer), sonra pazılar normale döner.
//    Göbeğin büyüklüğü fazla yediği kadar (en az 0,6).
const FEED_BELLY = 100;
const FEED_THIN_DAYS = 3;
// [bu dakikaya kadar, göbek, pazı]
const FEED_BELLY_STEPS = [[1, 1, 0], [2, 0.75, 0.25], [3, 0.5, 0.5], [4, 0.25, 0.75], [10, 0, 1]];
// meals: en yeniden eskiye { value, after, at }.
function feedBody(meals, since, now, pauses, decay = FEED_DECAY) {
  const list = Array.isArray(meals) ? meals.filter((m) => m && Number.isFinite(+new Date(m.at))) : [];
  const last = list[0] || null;
  const base = last ? last.after : 100, from = +new Date(last ? last.at : since);
  const active = feedActiveMs(from, now, pauses) / 86400000, zero = decay > 0 ? base / decay : Infinity;
  const thin = active > zero ? Math.min(FEED_THIN_DAYS, Math.ceil(active - zero)) / FEED_THIN_DAYS : 0;
  let belly = 0, pump = 0;
  if (last) {
    const t = +new Date(last.at), eaten = list.filter((m) => +new Date(m.at) > t - 86400000).reduce((a, m) => a + (m.value || 0), 0);
    const step = eaten >= FEED_BELLY && now >= t ? FEED_BELLY_STEPS.find(([until]) => (now - t) / 60000 < until) : null;
    if (step) { belly = step[1] * Math.min(1, 0.6 + (eaten - FEED_BELLY) / 125); pump = step[2]; }
  }
  return { thin, belly, pump };
}
// Kahramanın hali: mutlu (tok, kasları diri), iyi, ac, cokac (halsiz). form: pazıların dolgunluğu (0,2–1).
function feedMood(sat) {
  const key = sat >= 70 ? 'mutlu' : sat >= 40 ? 'iyi' : sat >= 15 ? 'ac' : 'cokac';
  return { key, form: Math.min(1, Math.max(0.2, 0.2 + (0.8 * sat) / 70)) };
}
const FEED_MOOD_NAME = { mutlu: 'Tok ve mutlu', iyi: 'İyi', ac: 'Acıktı', cokac: 'Çok aç' };
// Çizim için hal ve vücut (heroSvg'nin mood'u). fs: loadFeed'in sonucu.
function feedLook(fs, now = Date.now()) {
  const meals = (fs.meals || []).map((m) => ({ value: m.value, after: m.after, at: m.fed_at }));
  return { ...feedMood(fs.sat), ...feedBody(meals, fs.since, now, fs.p?.hero_pauses, fs.decay) };
}
// Parasının yettiği en doyurucu yemek (önce asıl yemekler, yoksa keyif yiyeceği); hiçbirine yetmiyorsa null.
function feedPick(balance) {
  const can = FEED_FOODS.filter((f) => feedPrice(f) <= balance).sort((a, b) => !!a.treat - !!b.treat || b.value - a.value);
  return can[0] || null;
}
// Kahramanın sözü: yardım ister, suçlamaz (velinin isteği). Parası yetiyorsa yemek ister; yetmiyorsa en ucuz yemeğe kaç
// doğru cevap kaldığını söyler.
function feedSay(fs) {
  const mood = feedMood(fs.sat).key, low = (t) => t.toLocaleLowerCase('tr');
  if (fs.paused) return 'Dinleniyorum. 🌴 Döndüğünde birlikte çalışırız!';
  const body = fs.body || {};
  if (body.belly > 0 && !body.pump) return 'Çok yedim, göbeğim çıktı! 😄 Birazdan kasa dönüşecek.';
  if (body.belly > 0) return 'Göbeğim kasa dönüşüyor… 💪';
  if (body.pump > 0) return 'Göbeğim kasa dönüştü! 💪 Bak ne güçlüyüm!';
  if (mood === 'mutlu') return 'Karnım tok, kaslarım dipdiri! 💪 Teşekkür ederim.';
  const pick = feedPick(fs.balance);
  if (pick && body.thin > 0) return `Çok zayıfladım 🥺 🥉 ${fs.balance} bronzun var. Bana ${low(pick.name)} alır mısın? Bir yemek beni hemen toparlar.`;
  if (pick) return `${mood === 'iyi' ? '' : 'Acıktım! '}🥉 ${fs.balance} bronzun var. Bana ${low(pick.name)} alır mısın?`;
  const cheap = FEED_FOODS.reduce((a, b) => (feedPrice(b) < feedPrice(a) ? b : a));
  const need = feedPrice(cheap) - fs.balance;
  if (mood === 'cokac' && body.thin > 0) return `Çok zayıfladım 🥺 ${need} doğru cevapla ${low(cheap.name)} alabiliriz; bir yemek beni hemen toparlar.`;
  if (mood === 'cokac') return `Karnım çok acıktı 🥺 Bana yardım eder misin? ${need} doğru cevapla ${low(cheap.name)} alabiliriz.`;
  if (mood === 'ac') return `Biraz acıktım. ${need} doğru cevapla ${low(cheap.name)} alabiliriz. Birlikte çalışalım mı?`;
  return 'Bugün de birlikte çalışalım mı? Doğru cevapların bana yemek oluyor.';
}

/* Besleme: ekran */

// Çocuğun besleme durumu: bronz (kazanılan − harcanan), tokluk, son yemekler; withHero: kahramanın çizimi için güç ve
// eşyalar (yalnızca seçili öğrencide). Besleme kapalıysa ya da sayım okunamıyorsa null.
async function loadFeed(p = state.student, withHero = true) {
  if (!p || !feedOn(p)) return null;
  const since = new Date(feedStart(p)).toISOString();
  const [stats, meals, hero] = await Promise.all([
    q(sb.rpc('hero_feed_stats', { sid: p.id, since })),
    q(sb.from('hero_meals').select('food, price, value, after, fed_at').eq('student_id', p.id).gte('fed_at', since)
      .order('fed_at', { ascending: false }).limit(12)),
    withHero ? typingHero() : null,
  ]);
  if (!stats) return null;
  const unit = Math.max(1, planTotal(dailyPlan(p)));
  const planned = (x) => ({ ...p, ...(x.plan || {}) });
  const plans = (stats.plans || []).map((x) => ({ day: x.day, unit: Math.max(1, planTotal(dailyPlan(planned(x)))), typing: typingPerDay(planned(x)) }));
  const parts = feedEarned(stats.days, unit, typingPerDay(p), plans);
  const decay = feedDecay(unit);
  const sat = feedSatiety(meals[0] ? { after: meals[0].after, at: meals[0].fed_at } : null, since, Date.now(), p.hero_pauses, decay);
  const fs = { p, unit, since, decay, parts, spent: stats.spent, balance: Math.max(0, parts.total - stats.spent), sat, meals, hero, paused: feedPaused(p),
    today: (stats.days || []).find((d) => d.day === localDate()) || null };
  fs.body = feedLook(fs);
  return fs;
}

// Tokluk çubuğu: yeşil (tok), sarı (acıktı), kırmızı (çok aç).
function feedBar(sat) {
  const mood = feedMood(sat).key;
  return h('div', { class: 'feed-bar ' + mood, role: 'img', 'aria-label': `Tokluk yüzde ${Math.round(sat)}: ${FEED_MOOD_NAME[mood]}` },
    h('i', { style: `width: ${Math.max(4, Math.round(sat))}%` }));
}

// Kahramanın kartı: küçük kahraman, sözü, tokluk, bronz ve besleme düğmesi. Ana sayfada (selamın altında) ve oturum
// sonlarında durur. Asker kahraman açıksa (army.js) kahraman numarasıyla ya da üniformasıyla çizilir, altında numara ya
// da rütbe satırı olur; 100'e ulaşınca ya da terfi edince kutlama açılır. Besleme kapalı, asker kahraman açıksa kart
// yalnızca kahramanı ve asker satırını gösterir. İkisi de kapalıysa ya da okunamazsa görünmez.
function feedHomeCard() {
  const box = h('section', { class: 'card feed-home', hidden: true });
  const feeding = feedOn(state.student), army = armyOpen(state.student);
  if (!feeding && !army) return box;
  Promise.all([feeding ? loadFeed() : null, army ? loadArmy().catch(() => null) : null, !feeding ? typingHero() : null]).then(([fs, st, solo]) => {
    if (!fs && !st) return;
    const level = fs ? fs.hero.level : solo.level;
    const pic = h('div', { class: 'feed-face', 'aria-hidden': 'true' });
    pic.innerHTML = heroSvg(state.student.avatar, level, state.student.hero_look, fs ? fs.body : undefined, armyView(state.student, st));
    const can = fs && fs.sat < 70 && !!feedPick(fs.balance); // tokken düğme öne çıkmaz
    fill(box, pic, h('div', { class: 'stack feed-side' },
      h('p', { class: 'feed-say' }, fs ? feedSay(fs) : armySay(st)),
      fs ? feedBar(fs.sat) : null,
      st ? armyLine(st) : null,
      h('div', { class: 'spread' }, fs ? h('b', { class: 'num small' }, `🥉 ${fs.balance}`) : h('span'),
        h('button', { class: can ? 'primary small' : 'small', onclick: () => go('hero') }, can ? 'Kahramanı besle' : 'Kahramana git'))));
    box.hidden = false;
    armyCheck(st, state.student, level);
  }).catch(() => {});
  return box;
}

// İngilizce ve Klavye sayfalarındaki kahraman kartının altı: tokluk, bronz, "Besle".
function feedStrip(fs) {
  if (!fs) return null;
  return h('div', { class: 'feed-strip' }, feedBar(fs.sat), h('b', { class: 'num small' }, `🥉 ${fs.balance}`),
    h('button', { class: 'small', onclick: () => go('hero') }, 'Besle'));
}

// Yemek raftan kahramanın ağzına uçar.
function feedFly(emoji, from, to) {
  if (reduceMotion() || !from?.animate) return Promise.resolve();
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  const el = h('span', { class: 'feed-fly', 'aria-hidden': 'true' }, emoji);
  document.body.append(el);
  const x0 = a.left + a.width / 2, y0 = a.top + a.height / 2, x1 = b.left + b.width / 2, y1 = b.top + b.height * 0.36;
  const at = (x, y, s) => `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${s})`;
  const done = () => el.remove();
  const flight = el.animate([{ transform: at(x0, y0, 1) }, { transform: at((x0 + x1) / 2, Math.min(y0, y1) - 50, 1.3), offset: 0.55 },
    { transform: at(x1, y1, 0.35), opacity: 0.3 }], { duration: 650, easing: 'ease-in-out' });
  // Sayfa arka plandaysa çizim bitmez; yemek yine de yenir (zamanlayıcı bekletmez).
  return Promise.race([flight.finished, new Promise((r) => setTimeout(r, 900))]).then(done, done);
}

/* Kahramanın sayfası (çocuk): ortada kahraman ve sözü, yanda yemek rafı, altında tokluk ve bronz. Rafta bir yemeğe
   dokununca bronzu yetiyorsa alınır ve kahramana yedirilir; karnı toksa yemez. */
// Asker kahraman açıksa (army.js) yemek kartının altında asker kartı durur; besleme kapalıysa sayfa yalnızca kahramanı
// ve asker kartını gösterir (viewArmyHero).
async function viewHero() {
  loading();
  const [fs, army] = await Promise.all([loadFeed(), loadArmy().catch(() => null)]);
  if (!fs && army) return viewArmyHero(army);
  if (!fs) {
    return render(h('header', {}, h('h1', {}, 'Kahramanın')),
      h('p', { class: 'card' }, 'Kahramanı besleme kapalı; velin Ayarlar\'dan açabilir.'),
      h('button', { class: 'block', onclick: () => go('tasarla') }, '🎨 Kahramanını tasarla'),
      h('button', { class: 'block', onclick: () => go('home') }, 'Ana sayfa'));
  }
  const stage = h('div', { class: 'feed-hero' }), shelf = h('div', { class: 'feed-shelf' }), status = h('div', { class: 'stack', style: 'gap: 8px' });
  let said = null, busy = false;
  const feed = async (food, tile) => {
    if (busy) return;
    const price = feedPrice(food);
    if (fs.balance < price) return toast(`${food.emoji} ${food.name} için ${price - fs.balance} bronz daha gerek.`);
    if (fs.sat >= 95) return toast('Karnım tok, şimdi yiyemem. 😊');
    busy = true;
    const after = Math.round(Math.min(100, fs.sat + food.value));
    try { await q(sb.from('hero_meals').insert({ student_id: sid(), food: food.id, price, value: food.value, after })); }
    catch (e) { busy = false; return toast('Yedirilemedi; internetini kontrol et.'); }
    await feedFly(food.emoji, tile, stage);
    fs.spent += price;
    fs.balance -= price;
    fs.sat = after;
    fs.meals.unshift({ food: food.id, price, value: food.value, after, fed_at: new Date().toISOString() });
    said = food.treat ? `Bayıldım! ${food.emoji} Çok teşekkür ederim.` : `Nam nam! ${food.emoji} Teşekkür ederim.`;
    busy = false;
    paint(true);
  };
  const paint = (yum = false) => {
    const mood = fs.body = feedLook(fs);
    const scene = heroScene(fs.p, fs.hero.level, fs.hero.owned, mood);
    if (yum) { scene.classList.add('yum'); scene.append(h('span', { class: 'feed-heart', 'aria-hidden': 'true' }, '❤️')); }
    fill(stage, h('p', { class: 'feed-say bubble' }, said || feedSay(fs)), scene);
    fill(shelf, h('p', { class: 'label' }, 'Yemekler'), FEED_FOODS.map((food) => {
      const price = feedPrice(food), short = fs.balance < price;
      const tile = h('button', { class: 'feed-food' + (short ? ' short' : ''), 'aria-label': `${food.name}, ${price} bronz${short ? ', bronzun yetmiyor' : ''}`,
        onclick: () => feed(food, tile) }, h('span', { class: 'emoji' }, food.emoji), h('span', { class: 'small' }, food.name), h('b', { class: 'num small' }, `🥉 ${price}`));
      return tile;
    }));
    const today = fs.meals.filter((m) => localDate(new Date(m.fed_at)) === localDate());
    fill(status,
      h('div', { class: 'spread' }, h('b', {}, `Tokluk: ${FEED_MOOD_NAME[mood.key]}`), h('b', { class: 'num' }, `🥉 ${fs.balance} bronz`)),
      feedBar(fs.sat),
      fs.paused ? h('p', { class: 'small muted' }, 'Velin açlığı dondurdu: kahraman şimdilik acıkmıyor.') : null,
      today.length ? h('p', { class: 'small muted' }, 'Bugün yedikleri: ', today.map((m) => FEED_FOODS.find((f) => f.id === m.food)?.emoji || '🍽️').reverse().join(' ')) : null);
  };
  paint();
  // Göbek dakikalar içinde aşama aşama kasa döner: sayfa açıkken aşama değişince kahraman yeniden çizilir.
  const stageKey = (b) => [b.thin, b.belly, b.pump].join();
  let shown = stageKey(fs.body);
  const tick = setInterval(() => {
    if (!stage.isConnected) return clearInterval(tick);
    if (busy || stageKey(feedLook(fs)) === shown) return;
    said = null;
    paint();
    shown = stageKey(fs.body);
  }, 5000);
  const p = fs.parts, typing = typingPerDay(fs.p) > 0;
  const armyBox = h('div');
  const paintArmy = () => { fill(armyBox, army ? armyCard(army, fs.p, fs.hero.level, () => { paint(); paintArmy(); }) : null); };
  paintArmy();
  render(
    h('header', { class: 'stack', style: 'gap: 4px' },
      h('h1', {}, 'Kahramanın'),
      h('p', { class: 'muted' }, 'Doğru cevapların bronz kazandırır. Bronzla raftan yemek al, kahramanına yedir: tok kahramanın kasları diri kalır.')),
    h('section', { class: 'card stack', style: 'gap: 12px' }, h('div', { class: 'feed-stage' }, stage, shelf), status,
      h('button', { onclick: () => go('tasarla') }, '🎨 Kahramanını tasarla')),
    armyBox,
    h('section', { class: 'card stack', style: 'gap: 6px' },
      h('p', { class: 'label' }, 'Bronz nasıl kazanılır?'),
      h('p', { class: 'small' }, `Her doğru cevap 1 bronz. Günlük planının yarısını çözünce ${p.half}, tamamını çözünce ${p.half} bronz daha.`
        + (wordsPerDay(fs.p) > 0 ? ` İlk denemede doğru bildiğin her ${FEED_WORDS_PER} kelime kartı 1 bronz.` : '')
        + (typing ? ` Günün her klavye dersi ${p.lesson} bronz; Kelime roketi de kazandırır (günde en çok ${p.gameCap}).` : '')),
      h('p', { class: 'small muted' }, `Bugün: ${fs.today?.correct || 0} doğru cevap. Kahraman çalışmadığın günlerde acıkır; seviyesi, araçları ve eşyaları hiç kaybolmaz.`)),
    h('button', { class: 'block', onclick: () => go('home') }, 'Ana sayfa'));
  armyCheck(army, fs.p, fs.hero.level);
}

/* Besleme: veli */

// Günlük plandaki satır: "Kahramanı besleme" (çocuk başına açık ya da kapalı) ve "Açlığı dondur" (hastalık, tatil).
// value(): kaydedilecek değişiklikler (değişmediyse boş); show(): kaydedilen profili yeniden gösterir. Altında
// kahramanın şimdiki hali.
function feedSetting(p) {
  const on = h('input', { type: 'checkbox', checked: feedOn(p) || null, 'aria-label': 'Kahramanı besleme açık' });
  const pause = h('input', { type: 'checkbox', checked: feedPaused(p) || null, disabled: !feedOn(p) || null, 'aria-label': 'Açlığı dondur' });
  on.addEventListener('change', () => { pause.disabled = !on.checked; });
  const status = h('p', { class: 'small muted num' });
  const paintStatus = () => {
    status.textContent = '';
    if (!feedOn(p)) return;
    loadFeed(p, false).then((fs) => {
      if (!fs) return;
      const today = fs.meals.filter((m) => localDate(new Date(m.fed_at)) === localDate()).map((m) => FEED_FOODS.find((f) => f.id === m.food)?.emoji || '🍽️').reverse();
      status.textContent = `Kahramanı şimdi: ${FEED_MOOD_NAME[feedMood(fs.sat).key].toLocaleLowerCase('tr')} (tokluk %${Math.round(fs.sat)}) · 🥉 ${fs.balance} bronz`
        + (today.length ? ` · bugün yedikleri: ${today.join(' ')}` : '') + (fs.paused ? ' · açlık donduruldu' : '');
    }).catch(() => {});
  };
  paintStatus();
  const row = h('div', { class: 'stack', style: 'gap: 4px; padding: 10px 0 4px; border-top: 1px solid var(--rule)' },
    h('label', { class: 'row' }, on, h('b', {}, 'Kahramanı besleme')),
    h('p', { class: 'small muted' }, 'Çocuk çalışmazsa kahramanı acıkır; doğru cevaplarla bronz kazanıp ona yemek yedirir, kahraman ana sayfada '
      + 'yardım ister. Seviye, araçlar ve eşyalar kaybolmaz. Yemek fiyatları her çocuk için aynıdır; günlük planı büyük olan '
      + 'çocuğun kahramanı daha çabuk acıkır (en çok 50 soruluk plan kadar). 7. sınıfa kadar açık gelir; büyük çocuğa çocukça gelebilir, isterseniz açın. '
      + 'Kapatıp yeniden açınca bronz sıfırdan başlar.'),
    h('label', { class: 'row small' }, pause, 'Açlığı dondur (hastalık, tatil): kahraman acıkmaz'),
    status);
  row.value = () => {
    const upd = {}, now = new Date().toISOString();
    if (on.checked !== feedOn(p)) { upd.hero_feed = on.checked; if (on.checked) upd.hero_feed_at = now; }
    if (on.checked && pause.checked !== feedPaused(p)) {
      const list = (Array.isArray(p.hero_pauses) ? p.hero_pauses : []).filter((x) => Array.isArray(x) && x[0]);
      upd.hero_pauses = (pause.checked ? [...list, [now, null]] : list.map((x) => (x[1] ? x : [x[0], now]))).slice(-10);
    }
    return upd;
  };
  row.show = () => { on.checked = feedOn(p); pause.checked = feedPaused(p); pause.disabled = !feedOn(p); paintStatus(); };
  return row;
}
