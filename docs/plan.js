/* Plan sınırları (velinin isteği, 2026-11-22: "20 soru sınırını yapalım, kullanıcılar unlock yapabilsinler… deneme, kitap
   yüklemesi yapabilecekler ama onun da bir limiti olsun, mesela ayda 6 deneme, paralıda bile").
   Bedava plan: günde 10 soru, 2026-12-28'e kadar 20 (hata ve konu tekrarı, ek çalışma, konu çalışması, kitap soruları birlikte; kelime kartı ve
   klavye ayrı), uygulamada haftada bir deneme, haftada 10 soru fotoğrafı (kâğıt deneme yükleme 2026-12-29'da bedavada kapatıldı; velinin isteği, 2026-11-25:
   "bedavalar haftada en fazla 10 soru yükleyebilsin, deneme ayda 1 tane, sonrasında premium istesin"), kitap yükleme kapalı. Aile planı: soru ve deneme sınırı yok, ayda 6 kâğıt
   deneme ve 2 yeni kitap. Hediye abonelikte sınır yok. Sayılar veritabanından gelir (supabase/plan-limits.sql, plan_limits);
   okunamazsa hiçbir şey kısıtlanmaz. Çocuğa teklif gösterilmez: yalnızca "bugünlük bu kadar"; "Kilidi aç" yalnızca velide. */

/* Plan: saf kısım */
const PLAN_OPEN = { plan: 'family', gift: true, daily_questions: null, exams_week: null, uploads: true, question_week: null, question_used: 0, process_day: null, paper_month: null, books_month: null, paper_used: 0, books_used: 0, requested_at: null, words: true, typing: true, army: true, bilsem_day: null };
const PLAN_PRICE = 'ayda 10 dolar';
// Veritabanından gelen satırı tamamlar; satır yoksa (okunamadı, işlev henüz yok) sınırsız sayılır.
function planNorm(raw) {
  if (!raw || typeof raw !== 'object' || !raw.plan) return { ...PLAN_OPEN, unknown: true };
  const num = (v) => (v == null || !Number.isFinite(+v) ? null : Math.max(0, Math.round(+v)));
  return {
    plan: raw.plan === 'free' ? 'free' : 'family', gift: !!raw.gift,
    daily_questions: num(raw.daily_questions), exams_week: num(raw.exams_week), uploads: raw.uploads !== false,
    // Soru fotoğrafı her planda açık; question_week haftalık sınırı (boş = sınırsız). Alanı tanımayan eski veritabanında
    // yükleme kapalıysa soru fotoğrafı da kapalı sayılır.
    question_week: 'question_week' in raw ? num(raw.question_week) : (raw.uploads !== false ? null : 0), question_used: num(raw.question_used) || 0,
    // Bedavada soru fotoğrafları sıraya girer: görev günde process_day fotoğraf işler (boş = hemen, bir saat içinde).
    process_day: num(raw.process_day),
    paper_month: num(raw.paper_month), books_month: num(raw.books_month),
    paper_used: num(raw.paper_used) || 0, books_used: num(raw.books_used) || 0, requested_at: raw.requested_at || null,
    // Free plan: this month's paper exam was earned with last month's work (paper_earned); paper_reward tells what earns
    // next month's and how far the child is: { days, percent, papers, now: { days, percent, exams } }.
    paper_earned: !!raw.paper_earned,
    paper_reward: raw.paper_reward && num(raw.paper_reward.days) ? {
      days: num(raw.paper_reward.days), percent: num(raw.paper_reward.percent), papers: num(raw.paper_reward.papers) || 1,
      now: { days: num(raw.paper_reward.now?.days) || 0, percent: num(raw.paper_reward.now?.percent) } } : null,
    // Aile planına bağlı özellikler: yabancı dil (kelime kartları), klavye dersleri ve oyunu, asker / balerin kahraman.
    words: raw.words !== false, typing: raw.typing !== false, army: raw.army !== false,
    // BİLSEM alıştırmalarının günlük sınırı (velinin isteği, 2026-12-07: "bedava ise günlük 10 soru ile limitli olsun"):
    // okul sorularının sınırından ayrı sayılır; sözlü çalışma da günde bu kadar. Alanı tanımayan eski veritabanında bedavada 10.
    bilsem_day: 'bilsem_day' in raw ? num(raw.bilsem_day) : (raw.plan === 'free' ? 10 : null),
  };
}
const planIsBilsem = (r) => r?.questions?.subject === 'bilsem';
// Günlük sınıra sayılan cevaplar: velinin/öğretmenin denemesi (check) ve uygulamadaki deneme (ayrı sınırı var) sayılmaz;
// BİLSEM soruları da sayılmaz (kendi sınırı var: planBilsemLeft).
const planCounted = (rows) => (rows || []).filter((r) => r && r.track !== 'check' && r.track !== 'deneme' && !planIsBilsem(r)).length;
// Bugün çözdüğü BİLSEM soruları (velinin denemesi sayılmaz) ve kalan BİLSEM hakkı; sınır yoksa Infinity.
const planBilsemDone = (rows) => (rows || []).filter((r) => r && r.track !== 'check' && planIsBilsem(r)).length;
const planBilsemLeft = (info, done) => (info?.bilsem_day == null ? Infinity : Math.max(0, info.bilsem_day - (done || 0)));
// Bugün kalan soru hakkı; sınır yoksa Infinity.
const planDailyLeft = (info, done) => (info?.daily_questions == null ? Infinity : Math.max(0, info.daily_questions - (done || 0)));
/* Oturumları kalan hakka sığdırır. lists: öncelik sırasıyla soru listeleri (hata, konu, ek, kitap…). Sığmayanlar sondan
   kesilir; bir maddenin soruları ortadan kesilirse kalan son soru maddeyi kapatır (last), madde yarım kalmaz.
   exempt(e) doğruysa o soru hakka sayılmaz ve kesilmez (BİLSEM soruları: kendi günlük sınırı var). */
function planTrim(lists, left, exempt = null) {
  let room = left === Infinity ? Infinity : Math.max(0, Math.floor(+left || 0));
  return lists.map((list) => {
    const src = list || [];
    const need = exempt ? src.filter((e) => !exempt(e)).length : src.length;
    if (room >= need) { room -= need; return src; }
    const out = [];
    let tailAt = -1;
    for (const e of src) {
      if (exempt && exempt(e)) out.push(e);
      else if (room > 0) { room--; tailAt = out.push(e) - 1; }
    }
    room = 0;
    const tail = out[tailAt];
    if (tail && 'last' in tail && !tail.last && !tail.extra && tail.item?.id) out[tailAt] = { ...tail, last: true };
    return out;
  });
}
/* Uygulamadaki deneme: haftada exams_week tane. exams: [{ exam_date }] (uygulamada çözdükleri). Hak dolduysa yeni denemenin
   açılacağı günü ('YYYY-MM-DD') döndürür, hak varsa null. Hafta: bugün dahil son 7 gün. */
function planExamWait(info, exams, today) {
  const cap = info?.exams_week;
  if (cap == null) return null;
  const from = planAddDays(today, -6);
  const recent = (exams || []).map((e) => e.exam_date).filter((d) => d && d >= from && d <= today).sort();
  if (recent.length < cap) return null;
  return planAddDays(recent[recent.length - cap], 7);
}
function planAddDays(day, n) {
  const d = new Date(day + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
// Bu ay kalan kâğıt deneme ve yeni kitap hakkı; sınır yoksa Infinity. Kâğıt deneme paper_month ile sınırlıdır (bedavada
// ayda 1); kitap 'uploads' kapalıysa 0.
const planPaperLeft = (info) => (!info ? 0 : info.paper_month == null ? (info.uploads ? Infinity : 0) : Math.max(0, info.paper_month - (info.paper_used || 0)));
// Bu hafta (pazartesiden beri) kalan soru fotoğrafı hakkı; sınır yoksa Infinity. Her fotoğraf bir sorudur.
const planQuestionLeft = (info) => (info?.question_week == null ? Infinity : Math.max(0, info.question_week - (info.question_used || 0)));
// Yüklemesi sırada bekler mi (bedava plan)? Ücretli, hediye ve bilinmeyen planda "bir saat içinde".
const planQueued = (info) => info?.process_day != null;
// Plan bu özelliği açıyor mu ('words' | 'typing' | 'army')? Plan bilinmiyorsa açık sayılır.
const planAllows = (info, feature) => !info || info[feature] !== false;
const planBooksLeft = (info) => (!info?.uploads ? 0 : info.books_month == null ? Infinity : Math.max(0, info.books_month - info.books_used));

// Oyunlar açık mı (velinin ayarı; boş = açık): kahramanın oyunları (uzaylı savaşı, uzaylıyla dans) ve Kelime roketi.
const heroGamesOn = (p) => p?.hero_games !== false;
const typingGameOn = (p) => p?.typing_game !== false;

/* Tablet lock (tablet-lock/): when Telafio runs inside the family's Android lock app, the student home page tells the app
   how much of today's work is left; the app opens the tablet when nothing is left. Counted: due mistake and topic reviews
   (BİLSEM topic reviews too). Not counted: extra practice and book questions. Finishing counts, being right does not; but
   answers given too fast to have read the question ("rushed") leave the decision to the parent. In a normal browser
   nothing happens. */
const LOCK_FAST_SECONDS = 5;
// entries: today's remaining sessions; rows: today's reviews ({ track, correct, duration_sec }).
function lockDayReport(student, day, entries, rows) {
  const due = (rows || []).filter((r) => r && (r.track === 'mistake' || r.track === 'topic'));
  const fast = due.filter((r) => !r.correct && r.duration_sec != null && r.duration_sec < LOCK_FAST_SECONDS).length;
  return { type: 'day', student: student.id, name: student.display_name || '', day,
    left: (entries || []).filter((e) => e && !e.extra).length, done: due.length, rushed: fast >= 3 && fast * 4 >= due.length };
}
/* Plan: ekran */
// TelafioLock is added to the page by the lock app only.
function lockTell(report) {
  try { window.TelafioLock?.postMessage(JSON.stringify(report)); } catch (e) { console.error('Tablet lock message failed', e); }
}
// Seçili öğrencinin planı; bir dakika hatırlanır. Okunamazsa sınırsız (uygulama kilitlenmesin).
async function planInfo(force = false) {
  const id = sid();
  const c = state.planCache;
  if (!force && c && c.id === id && c.by === state.user?.id && Date.now() - c.at < 60000) return c.info;
  let info;
  try {
    const { data, error } = await sb.rpc('plan_limits', { student: id });
    info = planNorm(error ? null : data);
  } catch (e) { info = planNorm(null); }
  if (!info.unknown) state.planCache = { id, by: state.user?.id, at: Date.now(), info };
  return info;
}
const planForget = () => { state.planCache = null; };
/* Seçili öğrencide özellik açık mı? Sekmeler ve kahraman çizimi beklemeden sorar; plan girişte ve çocuk değişince okunur
   (planInfo). Başka çocuğun ya da okunmamış planın cevabı "açık"tır. Velinin ayarı değişmez: yalnızca çocuğun ekranında
   görünmez, aile planına geçince ayarlandığı gibi geri gelir. */
function planHas(feature, p = state.student) {
  const c = state.planCache;
  if (!c || !p || c.id !== p.id) return true;
  return planAllows(c.info, feature);
}
// Bugün kalan soru hakkı (konu çalışması gibi ana sayfa dışındaki oturumlar için). Sınır yoksa veritabanına gitmez.
// bilsem: BİLSEM konusu çalışılıyorsa BİLSEM'in kendi günlük hakkı sorulur.
async function planLeftToday(info, bilsem = false) {
  if ((bilsem ? info.bilsem_day : info.daily_questions) == null) return Infinity;
  const rows = await q(sb.from('reviews').select('id, track, questions(subject)').eq('student_id', sid()).eq('voided', false).gte('answered_at', localDate() + 'T00:00:00'));
  return bilsem ? planBilsemLeft(info, planBilsemDone(rows)) : planDailyLeft(info, planCounted(rows));
}
const planDay = (day) => new Date(day + 'T12:00:00').toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' });
const planMonthStart = () => { const d = new Date(); return planDay(localDate(new Date(d.getFullYear(), d.getMonth() + 1, 1))); };

// Velinin "Kilidi aç" düğmesi: isteği kaydeder (ödeme adımı bağlanana kadar abonelik elle açılır).
function planUnlockButton(info, after) {
  if (info.requested_at) {
    return h('p', { class: 'small quota-asked' }, `✓ İsteğin alındı (${fmtDate(localDate(new Date(info.requested_at)))}). Ödeme adımı için sana yazacağız; plan açılınca burada görünür.`);
  }
  const btn = h('button', { class: 'primary block quota-unlock', onclick: async () => {
    const ok = await askDialog({
      title: 'Aile planı',
      text: `Aile planı ${PLAN_PRICE}: bütün çocuklarında günlük soru, deneme ve soru fotoğrafı sınırı kalkar; kâğıt deneme ve kitap yükleme, kelime kartları, klavye ve kahraman açılır (çocuğun neyle karşılaşacağı kartta yazıyor). İsteğini bırak; ödeme adımı için sana yazacağız. Şimdi hiçbir ödeme alınmaz.`,
      actions: [{ label: 'İsteğimi gönder', value: true, cls: 'primary block' }, { label: 'Vazgeç', value: false }],
      cancel: false,
    });
    if (!ok) return;
    btn.disabled = true;
    try {
      await q(sb.from('unlock_requests').insert({ note: null }));
      planForget();
      toast('İsteğin alındı.');
      if (after) after();
    } catch (e) { btn.disabled = false; toast('İstek gönderilemedi: ' + (e.message || e)); }
  } }, `Kilidi aç · ${PLAN_PRICE}`);
  // Ödeme açıksa (fiyat satışta) aynı düğme satın alma sayfasını açar; değilse yukarıdaki istek yolu kalır.
  planOffer().then((offer) => {
    if (!planOfferOpen(offer) || !btn.isConnected) return;
    const trial = planTrial(offer);
    btn.replaceWith(h('button', { class: 'primary block quota-unlock', onclick: () => go('odeme') },
      trial ? `Bir ay dene · ${planMoney(trial.amount_kurus, offer.currency)}`
        : planEnded(offer) ? `Yenile · ${planPriceLine(offer)}` : `Kilidi aç · ${planPriceLine(offer)}`));
  });
  return btn;
}

/* Ödeme (velinin kararı, 2026-12-23): PayTR ile; otomatik yenileme yok, veli süre satın alır ve düğmeyle yeniler. Süre
   bitince "Premium bitti" denir ve bedava planın sınırları devreye girer. Bitmeden ya da bittikten sonraki 30 gün içinde
   yenileyen %10 indirimli öder. Fiyatlar ve indirim hakkı veritabanından gelir (supabase/payments.sql, payment_offer);
   okunamazsa ya da satışta fiyat yoksa ödeme kapalı sayılır ve eski "isteğimi gönder" yolu çalışır. Kart bilgisi
   uygulamaya gelmez: PayTR'nin sayfasında girilir. Çocuğa hiçbiri gösterilmez. */
// Ödeme öncesi gösterilen ön bilgilendirmenin sürümü (hukuk/ON-BILGILENDIRME-FORMU.md); onayla birlikte siparişe yazılır.
const PAY_TERMS_VERSION = '2026-12-25';
// Satıcı bilgileri. Telefon ve genel e-posta belirlenince buraya eklenir (boş satır gösterilmez).
const PAY_SELLER = ['Cell Solutions Yazılım Bilişim İnşaat İthalat İhracat Sanayi ve Ticaret Limited Şirketi (Telafio)',
  'Sırakapılar Mah. Hastane Cad. No:31 D:8 Merkezefendi / Denizli', 'MERSİS no: 0205098328100001', 'KEP: cellsolutions@hs01.kep.tr', '', ''];
const planTL = (kurus) => `${(kurus / 100).toLocaleString('tr-TR', { maximumFractionDigits: 2 })} TL`;
// Families outside Turkey pay in dollars or euros through Stripe (supabase/payments.sql, payment_currency). Stripe is
// the merchant of record: it takes the billing address, adds tax and sends the receipt, so no billing form is shown.
// Version of the notice shown before a Stripe payment; stored on the order together with the consent.
const PAY_TERMS_VERSION_INTL = '2026-12-25-intl';
const planForeign = (offer) => !!(offer && offer.currency && offer.currency !== 'TRY');
// Amounts are in the currency's minor unit. Whole amounts are written without decimals ("$19", "17,10 €").
function planMoney(minor, currency = 'TRY') {
  if (currency !== 'USD' && currency !== 'EUR') return planTL(minor);
  const n = (minor / 100).toLocaleString(currency === 'EUR' ? 'fr-FR' : 'en-US', { minimumFractionDigits: minor % 100 ? 2 : 0, maximumFractionDigits: 2 });
  return currency === 'USD' ? `$${n}` : `${n} €`;
}
// What the Stripe function answers with is a code; the wording lives here so the language layer can translate it.
const PAY_ERRORS = { hediye: 'Hediye aboneliğiniz var; ödeme gerekmiyor.', 'fiyat-yok': 'Ödeme şu an açık değil.', 'odeme-kapali': 'Ödeme şu an açık değil.',
  'onay-yok': 'Devam etmek için onay kutularını işaretleyin.', 'sayfa-acilamadi': 'Ödeme sayfası açılamadı; biraz sonra tekrar deneyin.' };
const planOfferOpen = (offer) => !!(offer && Array.isArray(offer.prices) && offer.prices.length);
// Ödemeyle açılmış abonelik bitmiş mi (hiç almamış veli için false).
const planEnded = (offer) => !!(offer && offer.ends_at && new Date(offer.ends_at) <= new Date());
const planDateOf = (iso) => fmtDate(localDate(new Date(iso)));
// Trial (owner's decision, 2026-12-25): a family that has never paid can open the whole plan for a month with one small
// payment (1 lira, 1 dollar or 1 euro). The card is typed on the provider's page and is not stored; nothing is charged
// afterwards. The offer lists the trial price only while the family may still buy it (supabase/payments.sql).
const planTrial = (offer) => (offer && Array.isArray(offer.prices) ? offer.prices.find((x) => x.trial) : null) || null;
const planTrialRunning = (offer) => !!(offer && offer.trial_ends_at && new Date(offer.trial_ends_at) > new Date());
function planPriceLine(offer) {
  const plans = offer.prices.filter((x) => !x.trial);
  const p = plans.find((x) => x.months === 1) || plans[0] || offer.prices[0];
  return p.months === 1 ? `ayda ${planMoney(p.amount_kurus, offer.currency)}` : `${p.months} ay ${planMoney(p.amount_kurus, offer.currency)}`;
}
async function planOffer(force = false) {
  const c = state.payOffer;
  if (!force && c && c.by === state.user?.id && Date.now() - c.at < 60000) return c.offer;
  let offer = null;
  try {
    const { data, error } = await sb.rpc('payment_offer');
    offer = error || !data || typeof data !== 'object' ? null : data;
  } catch (e) { offer = null; }
  state.payOffer = { by: state.user?.id, at: Date.now(), offer };
  return offer;
}
// Plan kartındaki durum satırları: ne zamana kadar açık, bitti mi, indirim ne zamana kadar.
function planTermLines(offer, info) {
  if (!offer || info.gift) return [];
  if (!offer.ends_at) {
    // Only the trial was bought: said as a trial, never as a period to renew.
    if (!offer.trial_ends_at) return [];
    return planTrialRunning(offer)
      ? [h('p', { class: 'small' }, `Deneme ${planDateOf(offer.trial_ends_at)} gününe kadar açık.`),
        h('p', { class: 'small muted' }, 'Deneme bitince kartınızdan para çekilmez; bedava plana geçilir. Devam etmek isterseniz aile planını siz alırsınız.')]
      : [h('p', { class: 'small' }, `Deneme ${planDateOf(offer.trial_ends_at)} günü bitti; bedava planın sınırları geçerli.`)];
  }
  const out = [];
  if (!planEnded(offer)) {
    const days = Math.ceil((new Date(offer.ends_at) - new Date()) / 86400000);
    out.push(h('p', { class: 'small' }, days <= 7 ? `Premium ${planDateOf(offer.ends_at)} günü bitiyor.` : `Premium ${planDateOf(offer.ends_at)} gününe kadar açık.`));
    out.push(h('p', { class: 'small muted' }, 'Otomatik yenileme yok: süre bitince kartınızdan para çekilmez, bedava plana geçilir. Bitmeden yenilerseniz %10 indirimli ödersiniz ve kalan günleriniz yanmaz.'));
  } else {
    out.push(h('p', { class: 'small' }, `Premium ${planDateOf(offer.ends_at)} günü bitti; bedava planın sınırları geçerli.`));
    out.push(h('p', { class: 'small muted' }, offer.discount && offer.discount_until
      ? `${planDateOf(offer.discount_until)} gününe kadar yenilerseniz %10 indirimli ödersiniz.`
      : 'Yenileme indirimi süresi geçti; yeniden açarken tam fiyat geçerli.'));
  }
  return out;
}

async function payCall(body) {
  const { data, error } = await sb.functions.invoke('odeme', { body });
  if (error) {
    let message = 'Ödeme başlatılamadı.';
    try { message = (await error.context.json()).error || message; } catch (e) { /* yanıt okunamadı */ }
    throw new Error(message);
  }
  return data;
}
// Stripe: the function opens the order and answers with the address of Stripe's payment page.
async function payCallStripe(body) {
  const { data, error } = await sb.functions.invoke('stripe-checkout', { body });
  let code = data?.error;
  if (error) { try { code = (await error.context.json()).error; } catch (e) { /* unreadable answer */ } }
  if (error || code || !data?.url) throw new Error(PAY_ERRORS[code] || 'Ödeme başlatılamadı.');
  return data;
}

// Velinin satın alma ve yenileme sayfası.
async function viewPay() {
  const parent = state.profile?.role === 'parent';
  const [offer, info] = await Promise.all([parent ? planOffer(true) : null, planInfo(true)]);
  const head = (title, sub) => h('header', { class: 'stack', style: 'gap: 4px' }, h('p', { class: 'label' }, 'Aile planı'), h('h1', {}, title), sub ? h('p', { class: 'muted' }, sub) : null);
  if (!parent || info.gift || !planOfferOpen(offer)) {
    render(head('Aile planı', null),
      h('section', { class: 'card stack', style: 'gap: 8px' },
        h('p', {}, !parent ? 'Bu sayfa yalnızca velide açılır.' : info.gift ? 'Hediye aboneliğiniz var; ödeme gerekmiyor.' : 'Ödeme şu an açık değil.'),
        h('button', { class: 'block', onclick: goBack }, 'Geri dön')));
    return;
  }
  const ended = planEnded(offer);
  const renewing = !!offer.ends_at;
  let chosen = offer.prices[0];
  const foreign = planForeign(offer), euro = offer.currency === 'EUR';
  const money = (minor) => planMoney(minor, offer.currency);
  const payBtn = h('button', { class: 'primary block' }, '');
  const priceNote = h('p', { class: 'small muted' }, '');
  const paint = () => {
    payBtn.textContent = `Ödemeye geç · ${money(chosen.amount_kurus)}`;
    priceNote.textContent = chosen.trial ? 'Deneme bir kez alınır: bir ay boyunca aile planının tamamı açılır. Kartınız saklanmaz; ay bitince para çekilmez, bedava plana geçilir.'
      : offer.discount
      ? `Yenileme fiyatı: ${money(chosen.list_kurus)} yerine ${money(chosen.amount_kurus)} (%10 indirim).`
      : 'Süre bitmeden ya da bittikten sonraki 30 gün içinde yenileyenler %10 indirimli öder.';
  };
  const chips = offer.prices.map((p) => h('button', { class: 'chip', 'aria-pressed': String(p === chosen), onclick: (e) => {
    chosen = p;
    chips.forEach((c) => c.setAttribute('aria-pressed', String(c === e.currentTarget)));
    paint();
    paintInfo();
  } }, p.trial ? `1 ay deneme · ${money(p.amount_kurus)}` : p.months === 12 ? `1 yıl · ${money(p.amount_kurus)}` : `${p.months} ay · ${money(p.amount_kurus)}`));
  paint();
  const name = h('input', { type: 'text', autocomplete: 'name', maxlength: 60 });
  const address = h('textarea', { rows: 2, autocomplete: 'street-address', maxlength: 400 });
  const phone = h('input', { type: 'tel', autocomplete: 'tel', maxlength: 20, placeholder: '05xx xxx xx xx' });
  const frameBox = h('div', {});
  // Ön bilgilendirme (Mesafeli Sözleşmeler Yönetmeliği): ödeme düğmesinden önce gösterilir; onay alınır.
  // Seçilen süre ve tutar metnin içinde yazar, süre değişince yenilenir.
  const infoDeal = h('p', { class: 'small' }, '');
  const paintInfo = () => {
    const period = chosen.trial ? '1 ay deneme' : chosen.months === 12 ? '1 yıl' : `${chosen.months} ay`;
    infoDeal.textContent = !foreign ? `Hizmet: Telafio aile planı, ${period}. Toplam tutar: ${money(chosen.amount_kurus)}, bütün vergiler dahil. Tek çekim; başka ücret alınmaz.`
      : euro ? `Hizmet: Telafio aile planı, ${period}. Toplam tutar: ${money(chosen.amount_kurus)}, KDV dahil. Tek çekim; başka ücret alınmaz.`
        : `Hizmet: Telafio aile planı, ${period}. Fiyat: ${money(chosen.amount_kurus)}. Eyaletinizde satış vergisi varsa ödeme sayfasında eklenir. Tek çekim; başka ücret alınmaz.`;
  };
  paintInfo();
  const okTerms = h('input', { type: 'checkbox', 'aria-label': 'Ön bilgilendirmeyi okudum, kabul ediyorum' });
  // Every family, whatever the currency, can withdraw within 14 days and gets the whole amount back (owner's
  // decision, 2026-12-25), so no waiver box is asked. Outside Turkey Stripe is the seller of record.
  const infoBox = foreign ? h('section', { class: 'card stack', style: 'gap: 8px' },
    h('h3', {}, 'Ön bilgilendirme'),
    h('p', { class: 'small muted' }, 'Satıcı: Stripe (Link). Ödemeyi, vergiyi ve makbuzu kayıtlı satıcı olarak Stripe yürütür; kart ekstrenizde LINK.COM ile başlayan bir ad görünür.'),
    infoDeal,
    h('p', { class: 'small' }, 'Hizmet, ödeme onaylanır onaylanmaz elektronik ortamda açılır; size bir ürün gönderilmez. Geçerli süreniz varken yenilerseniz yeni süre eskisinin bittiği günden başlar.'),
    h('p', { class: 'small' }, 'Otomatik yenileme yoktur: süre bitince kartınızdan para çekilmez, hesabınız ücretsiz plana geçer.'),
    h('p', { class: 'small' }, 'Cayma hakkı: satın aldığınız günden sonraki 14 gün içinde, gerekçe göstermeden cayabilirsiniz; ödediğiniz tutarın tamamı iade edilir. Bunun için uygulamadaki "Bize yazın" bölümünden yazmanız yeterlidir.'),
    h('p', { class: 'small' }, '14 günden sonra: mükerrer ya da hatalı çekimde, ödeme alındığı hâlde plan açılamazsa ve hizmeti biz sona erdirirsek iade yapılır. Bunların dışında kullanılmayan süre için iade yapılmaz.'),
    h('p', { class: 'small' }, 'İade isteğinizi makbuzdaki bağlantıdan Stripe\'a ya da uygulamadaki "Bize yazın" bölümünden bize iletebilirsiniz.'),
    h('label', { class: 'row small pay-ok' }, okTerms, h('span', {}, 'Yukarıdaki bilgileri okudum; kullanım koşullarını ve iade koşullarını kabul ediyorum.')))
  : h('section', { class: 'card stack', style: 'gap: 8px' },
    h('h3', {}, 'Ön bilgilendirme'),
    h('p', { class: 'small muted' }, PAY_SELLER.filter(Boolean).join(' · ')),
    infoDeal,
    h('p', { class: 'small' }, 'Hizmet, ödeme onaylanır onaylanmaz elektronik ortamda açılır; size bir ürün gönderilmez. Geçerli süreniz varken yenilerseniz yeni süre eskisinin bittiği günden başlar.'),
    h('p', { class: 'small' }, 'Otomatik yenileme yoktur: süre bitince kartınızdan para çekilmez, hesabınız ücretsiz plana geçer.'),
    h('p', { class: 'small' }, 'Cayma hakkı: satın aldığınız günden sonraki 14 gün içinde, gerekçe göstermeden cayabilirsiniz; ödediğiniz tutarın tamamı iade edilir. Bunun için uygulamadaki "Bize yazın" bölümünden yazmanız yeterlidir.'),
    h('p', { class: 'small' }, '14 günden sonra: mükerrer ya da hatalı çekimde, ödeme alındığı hâlde plan açılamazsa ve hizmeti biz sona erdirirsek iade yapılır. Bunların dışında kullanılmayan süre için iade yapılmaz.'),
    h('p', { class: 'small' }, 'Şikâyet: önce uygulamadaki "Bize yazın" bölümünden bize ulaşın. Anlaşamazsak Tüketici Hakem Heyeti\'ne ya da Tüketici Mahkemesi\'ne başvurabilirsiniz.'),
    h('label', { class: 'row small pay-ok' }, okTerms, h('span', {}, 'Ön bilgilendirmeyi okudum; mesafeli satış sözleşmesini ve iade koşullarını kabul ediyorum.')));
  const form = h('div', { class: 'stack', style: 'gap: 12px' },
    h('section', { class: 'card stack', style: 'gap: 8px' },
      h('h3', {}, 'Süre'), h('div', { class: 'chips' }, chips), priceNote,
      h('p', { class: 'small muted' }, 'Otomatik yenileme yok: süre bitince kartınızdan para çekilmez. Plan ailedeki bütün çocuklar için geçerlidir.')),
    foreign ? h('section', { class: 'card stack', style: 'gap: 8px' },
      h('h3', {}, 'Ödeme'),
      h('p', { class: 'small muted' }, 'Ödeme Stripe\'ın güvenli sayfasında yapılır; fatura adresinizi orada yazarsınız. Kart bilgileriniz Telafio\'ya gelmez.'))
    : h('section', { class: 'card stack', style: 'gap: 8px' },
      h('h3', {}, 'Fatura bilgisi'),
      h('label', { class: 'field' }, 'Ad soyad', name),
      h('label', { class: 'field' }, 'Adres', address),
      h('label', { class: 'field' }, 'Telefon', phone),
      h('p', { class: 'small muted' }, 'Bu bilgiler fatura için alınır ve ödeme kuruluşu PayTR ile paylaşılır. Kart bilgileriniz Telafio\'ya gelmez; ödeme PayTR\'nin güvenli sayfasında yapılır.')),
    infoBox,
    payBtn);
  payBtn.onclick = async () => {
    if (foreign) {
      if (!okTerms.checked) {
        toast('Devam etmek için onay kutusunu işaretleyin.');
        infoBox.scrollIntoView({ block: 'center' });
        return;
      }
      payBtn.disabled = true;
      try {
        const res = await payCallStripe({ code: chosen.code, accept: true, terms: PAY_TERMS_VERSION_INTL, lang: typeof LANG === 'string' ? LANG : 'tr' });
        location.assign(res.url); // Stripe's page cannot be shown in a frame: the whole window goes there and comes back
      } catch (e) { payBtn.disabled = false; toast(e.message || 'Ödeme başlatılamadı.'); }
      return;
    }
    if (name.value.trim().length < 3 || address.value.trim().length < 10 || phone.value.replace(/\D/g, '').length < 10) {
      toast('Fatura için ad soyad, adres ve telefon gerekli.');
      return;
    }
    if (!okTerms.checked) {
      toast('Devam etmek için onay kutusunu işaretleyin.');
      infoBox.scrollIntoView({ block: 'center' });
      return;
    }
    payBtn.disabled = true;
    try {
      const res = await payCall({ code: chosen.code, name: name.value, address: address.value, phone: phone.value, accept: true, terms: PAY_TERMS_VERSION, lang: typeof LANG === 'string' ? LANG : 'tr' });
      if (!res || !res.token) throw new Error(res?.error === 'odeme-kapali' ? 'Ödeme şu an açık değil.' : 'Ödeme başlatılamadı.');
      form.hidden = true;
      frameBox.replaceChildren(
        h('p', { class: 'small muted' }, `Ödenecek tutar: ${money(res.amount_kurus)}. Sayfa PayTR'ye aittir; ödeme bitince buraya dönersiniz.`),
        h('iframe', { src: `https://www.paytr.com/odeme/guvenli/${encodeURIComponent(res.token)}`, title: 'PayTR ödeme sayfası', class: 'pay-frame' }));
      window.scrollTo(0, 0);
    } catch (e) { payBtn.disabled = false; toast(e.message || 'Ödeme başlatılamadı.'); }
  };
  render(
    head(ended ? 'Premium\'u yenile' : renewing ? 'Süreyi uzat' : 'Aile planını aç',
      ended ? `Premium ${planDateOf(offer.ends_at)} günü bitti.` : renewing ? `Premium ${planDateOf(offer.ends_at)} gününe kadar açık; yeni süre o günden başlar.`
        : planTrialRunning(offer) ? `Deneme ${planDateOf(offer.trial_ends_at)} gününe kadar açık; yeni süre o günden başlar.` : 'Bütün çocuklarınızda günlük soru, deneme ve soru fotoğrafı sınırı kalkar.'),
    form, frameBox);
}

/* Ödemeden dönüş: PayTR veliyi ?odeme=tamam ya da ?odeme=olmadi adresine yollar. Sonuç bu adresten anlaşılmaz (kimse
   elle yazabilir); plan yalnızca PayTR'nin sunucuya gönderdiği bildirimle açılır. Burada yalnızca beklenir ve gösterilir. */
async function payReturned(result) {
  for (let i = 0; i < 40 && !state.profile; i++) await new Promise((r) => setTimeout(r, 250));
  if (!state.profile || state.profile.role !== 'parent') return;
  if (result !== 'tamam') { toast('Ödeme tamamlanmadı. Kartınızdan para çekilmedi; isterseniz yeniden deneyin.'); return; }
  toast('Ödemeniz alınıyor…');
  let open = false;
  for (let i = 0; i < 10 && !open; i++) {
    const offer = await planOffer(true);
    open = !!(offer && ((offer.ends_at && new Date(offer.ends_at) > new Date()) || planTrialRunning(offer)));
    if (!open) await new Promise((r) => setTimeout(r, 2500));
  }
  planForget();
  toast(open ? 'Ödemeniz alındı, aile planı açık. Teşekkür ederiz.' : 'Ödeme onayı henüz gelmedi. Birkaç dakika içinde Ayarlar\'daki plan kartında görünür.');
  go('settings', 'replace');
}

/* Açmadan önce veli çocuğun neyle karşılaşacağını bilsin (velinin isteği, 2026-11-22: "veliye bunları açmadan önce
   öğrencinin neyle karşılaşacağını bildirelim"). Her özelliğin çocuğun ekranında ne olduğu, kısa ve açık: oyun var mı,
   ne kadar sürer, ne göstermez. Hepsi açıldıktan sonra da Günlük plan'dan çocuk çocuk kapatılır. */
const PLAN_PREVIEW = [
  ['Sınırsız soru ve deneme', 'Günlük soru sayısını Günlük plan\'da siz belirlersiniz; çocuk ana sayfada o kadar soru görür. Uygulamadaki denemeler her gün açıktır.'],
  ['Fotoğraf yükleme', 'Çocuk ya da siz, kâğıt denemesinin, yapamadığı soruların ve okuduğu kitabın fotoğrafını gönderirsiniz; bir saat içinde notlanır, çözümleri yazılır, takıldığı konular tekrarlarına eklenir. Soru fotoğrafı sınırsız; ayda 6 kâğıt deneme ve 2 kitap.'],
  ['İngilizce kelime kartları', 'Ayrı bir "İngilizce" sekmesi: İngilizce kelime, dört Türkçe şık, sesli okuma. Kelime kahramanı kartlarla güçlenir, altın biriktirir, altınla araç ve süs alır (gerçek para yok). Günde kaç kart olacağını siz seçersiniz.'],
  ['Klavye dersleri ve Kelime roketi', 'Bilgisayarda on parmak klavye dersleri. "Kelime roketi" bir oyundur: düşen kelimeleri yazıp vurur, evlerin çatılarını korur; çocuk istediği kadar oynayabilir. Günde kaç ders olacağını siz seçersiniz; oyunu Günlük plan → Oyunlar\'dan kapatabilirsiniz.'],
  ['Asker ya da balerin kahraman', 'Her cevaptan sonra 2-4 saniyelik çizgi film sahnesi: kum torbasına yumruk ve tekme ya da bale. Doğrularla forma numarası artar, madalya kazanır; 100\'de asker olur, oturum sonunda en çok bir dakikalık "uzaylı savaşı" oyunu açılır. Uzaylılar sevimli çizimlerdir: kimse ölmez, yaralanmaz, vurulan uzaylı kapsülüyle kaçar. Gerçek silah, kan ya da ülke düşmanı yok. Oyunu istemezseniz Günlük plan → Oyunlar\'dan kapatırsınız; kahraman ve numarası kalır.'],
];
function planPreview() {
  return h('details', { class: 'quota-preview' },
    h('summary', {}, 'Çocuğunuz neyle karşılaşacak?'),
    h('div', { class: 'stack', style: 'gap: 8px; margin-top: 8px' },
      // Kelime kartları yalnızca Türkiye müfredatında var (wordsPerDay); başka ülkenin velisine tanıtılmaz.
      PLAN_PREVIEW.filter(([title]) => title !== 'İngilizce kelime kartları' || isTrStudent(state.student)).map(([title, text]) => h('div', {}, h('b', { class: 'small' }, title), h('p', { class: 'small muted' }, text))),
      h('p', { class: 'small' }, 'Kelime kartları, klavye ve kahraman açıldıktan sonra da Günlük plan\'dan çocuk çocuk kapatılır. Çocuğa reklam ya da satın alma teklifi gösterilmez.')));
}

/* Günlük plandaki "Oyunlar" satırı (velinin isteği, 2026-11-22: "oyun açmak istemeyebilir veli, 100'den sonraki oyun
   hoşlarına gitmeyebilir"): veli oyunları çocuk çocuk kapatır; kahraman, antrenman sahneleri ve dersler yerinde kalır.
   value(): kaydedilecek değişiklikler; show(): kaydedilen profili yeniden gösterir. */
function gamesSetting(p) {
  const hero = h('input', { type: 'checkbox', 'aria-label': 'Kahramanın oyunları açık' });
  const rocket = h('input', { type: 'checkbox', 'aria-label': 'Kelime roketi açık' });
  const paint = () => { hero.checked = heroGamesOn(p); rocket.checked = typingGameOn(p); };
  paint();
  const row = h('div', { class: 'stack games-setting', style: 'gap: 4px; padding: 10px 0 4px; border-top: 1px solid var(--rule)' },
    h('b', {}, 'Oyunlar'),
    h('label', { class: 'row small' }, hero, h('span', {}, 'Kahramanın oyunları: asker olunca (100 numaradan sonra) oturum ve deneme sonunda en çok bir dakikalık "uzaylı savaşı"; balerinde 70\'ten sonra "uzaylıyla dans".')),
    h('label', { class: 'row small' }, rocket, h('span', {}, 'Kelime roketi: Klavye sayfasındaki yazma oyunu.')),
    h('p', { class: 'small muted' }, 'Kapatınca yalnızca oyun kartı görünmez; kahraman, numarası, cevaptan sonraki kısa sahneler ve klavye dersleri kalır. Çocuk bu ayarı değiştiremez.'));
  row.value = () => {
    const upd = {};
    if (hero.checked !== heroGamesOn(p)) upd.hero_games = hero.checked;
    if (rocket.checked !== typingGameOn(p)) upd.typing_game = rocket.checked;
    return upd;
  };
  row.show = paint;
  return row;
}

// Velinin Ayarlar'ındaki plan kartı.
function planCard() {
  const box = h('section', { class: 'card stack quota-card', style: 'gap: 8px' }, h('p', { class: 'label' }, 'Plan'), h('p', { class: 'small muted' }, 'Yükleniyor…'));
  const paint = async (force) => {
    const [info, offer] = await Promise.all([planInfo(force), planOffer(force)]);
    if (info.unknown) { box.hidden = true; return; }
    const kids = [];
    if (info.plan === 'free') {
      kids.push(h('h2', {}, planEnded(offer) ? 'Premium bitti' : 'Bedava plan'),
        ...planTermLines(offer, info),
        h('p', { class: 'small' }, info.paper_month > 0 && !info.paper_earned
          ? `Günde ${info.daily_questions} soru (tekrarlar, ek çalışma, konu çalışması ve kitap soruları birlikte), uygulamada haftada ${info.exams_week} deneme, haftada ${info.question_week} soru fotoğrafı ve ayda ${info.paper_month} kâğıt deneme (sıraya girer, sıra gelince işlenir). Kitap yükleme, İngilizce kelime kartları, klavye dersleri ve oyunu, asker ve balerin kahraman kapalı; ayarlarını Günlük plan'daki "Aile planında açılan ayarlar" bölümünden şimdiden yapabilirsiniz.`
          : `Günde ${info.daily_questions} soru (tekrarlar, ek çalışma, konu çalışması ve kitap soruları birlikte), uygulamada haftada ${info.exams_week} deneme, haftada ${info.question_week} soru fotoğrafı (sıraya girer, sıra gelince işlenir). Kâğıt deneme ve kitap yükleme, İngilizce kelime kartları, klavye dersleri ve oyunu, asker ve balerin kahraman kapalı; ayarlarını Günlük plan'daki "Aile planında açılan ayarlar" bölümünden şimdiden yapabilirsiniz.`),
        planRewardNote(info, true),
        h('p', { class: 'small muted' }, `Aile planı ${planOfferOpen(offer) ? planPriceLine(offer) : PLAN_PRICE}, ailedeki bütün çocuklar için.`),
        planTrial(offer) ? h('p', { class: 'small' }, `İlk ay deneme: ${planMoney(planTrial(offer).amount_kurus, offer.currency)} ile aile planının tamamı bir ay açılır. Kartınız saklanmaz; ay bitince para çekilmez.`) : null,
        planPreview(),
        planUnlockButton(info, () => paint(true)));
    } else if (info.gift) {
      kids.push(h('h2', {}, 'Aile planı'), h('p', { class: 'small muted' }, 'Hediye abonelik: soru, deneme ve yükleme sınırı yok.'));
    } else {
      kids.push(h('h2', {}, 'Aile planı'),
        h('p', { class: 'small' }, 'Soru ve deneme sınırı yok.'),
        h('p', { class: 'small muted' }, `Bu ay ${state.student?.display_name || ''}: ${info.paper_month} kâğıt denemenin ${info.paper_used} tanesi, ${info.books_month} yeni kitabın ${info.books_used} tanesi yüklendi. Haklar her ayın 1'inde yenilenir.`),
        ...planTermLines(offer, info),
        planOfferOpen(offer) && (offer.ends_at || offer.trial_ends_at) ? h('button', { class: 'block', onclick: () => go('odeme') }, offer.ends_at ? 'Süreyi uzat' : 'Aile planını al') : null);
    }
    box.replaceChildren(h('p', { class: 'label' }, 'Plan'), ...kids);
  };
  paint(false);
  return box;
}

/* Velinin raporundaki (Yüklemeler) çağrı kartı (velinin isteği, 2026-11-24: "veliye de söylememiz lazım, öğrencinin
   yapamadığı soruları yükle diye"): veli de çocuğunun yapamadığı soruları gönderir. Sınırlı planda haftalık sayaç. */
function planAskCard() {
  const line = h('p', { class: 'small muted quota-line', hidden: true });
  const more = h('p', { class: 'small muted', hidden: true }, 'Aile planında soru fotoğrafı sınırsızdır; kâğıt deneme ve kitap da yüklenir.');
  const btn = h('button', { class: 'primary block', onclick: () => go('ask') }, 'Soru yükle');
  const box = h('section', { class: 'card stack quota-ask', style: 'gap: 8px' },
    h('h2', {}, 'Yapamadığı soruları yükleyin'),
    h('p', { class: 'small' }, 'Çocuğunuzun okulda, ödevde ya da testte yapamadığı soruların fotoğrafını çekip gönderin. Çözümü yazılır; takıldığı konu tekrarlarına eklenir.'),
    line, btn, more);
  planInfo().then((info) => {
    if (planQueued(info)) more.textContent = t('Bedava planda sorular sıraya girer, sıra gelince işlenir. Aile planında bir saat içinde işlenir ve soru fotoğrafı sınırsızdır; kâğıt deneme ve kitap da yüklenir.');
    if (info.question_week == null) return;
    line.textContent = t(`Bu hafta ${info.question_week} soru fotoğrafının ${info.question_used} tanesi gönderildi.`);
    line.hidden = false;
    more.hidden = false;
    if (planQuestionLeft(info) <= 0) btn.disabled = true;
  });
  return box;
}

/* Yükleme sayfasının kilidi: yükleme kapalıysa ya da hakkı dolduysa sayfanın yerine geçen kart; açıksa null.
   kind: 'deneme' | 'soru' | 'okuma' | 'kitap'. Soru fotoğrafı her planda açık (bedavada haftada sınırlı); kâğıt deneme ve
   kitap aile planında. Çocuk yalnızca durumu okur; teklif ve düğme velide. */
function planUploadLock(info, kind) {
  const parent = state.profile?.role === 'parent';
  if (kind === 'soru') {
    if (planQuestionLeft(info) > 0) return null;
    return h('section', { class: 'card stack quota-lock', style: 'gap: 8px; margin-top: 6vh' },
      h('h2', {}, 'Bu haftanın soru fotoğrafları tamam'),
      h('p', { class: 'muted' }, parent
        ? `Bu hafta ${info.question_week} soru fotoğrafı gönderildi; yeni hak pazartesi açılır. Aile planında soru fotoğrafı sınırsızdır, kâğıt deneme ve kitap da yüklenir.`
        : `Bu hafta ${info.question_week} soru fotoğrafı gönderdin. Yeni hak pazartesi açılır.`),
      parent && info.plan === 'free' ? planUnlockButton(info, () => go(state.tab, 'replace')) : null,
      h('button', { class: 'block', onclick: goBack }, 'Geri dön'));
  }
  const free = info.plan === 'free';
  const askBtn = () => (planQuestionLeft(info) > 0
    ? h('button', { class: parent ? 'block quota-ask' : 'primary block quota-ask', onclick: () => go('ask', 'replace') }, parent ? 'Yapamadığı soruları yükle' : 'Soru gönder') : null);
  if (kind !== 'deneme' && !info.uploads) {
    return h('section', { class: 'card stack quota-lock', style: 'gap: 8px; margin-top: 6vh' },
      h('h2', {}, 'Kitap yükleme kapalı'),
      h('p', { class: 'muted' }, parent
        ? (info.paper_month > 0
          ? `Bedava planda kitap yüklenmez; haftada ${info.question_week} soru fotoğrafı ve ayda ${info.paper_month} kâğıt deneme gönderilir. Aile planında kitap da açılır.`
          : `Bedava planda kitap yüklenmez; haftada ${info.question_week} soru fotoğrafı gönderilir. Aile planında kitap da açılır.`)
        : 'Kitap yükleme şu an kapalı. Velin Ayarlar\'dan açabilir. Yapamadığın soruların fotoğrafını gönderebilirsin.'),
      askBtn(),
      parent ? planUnlockButton(info, () => go(state.tab, 'replace')) : null,
      h('button', { class: 'block', onclick: goBack }, 'Geri dön'));
  }
  if (kind === 'deneme' && planPaperLeft(info) <= 0) {
    // The free plan has no paper exam uploads (user's decision, 2026-12-29: "bedava planda deneme upload edemesin");
    // a plan with a monthly number is locked when the month's uploads are used up. The offer is shown to the parent only.
    const closed = info.paper_month === 0;
    return h('section', { class: 'card stack quota-lock', style: 'gap: 8px; margin-top: 6vh' },
      h('h2', {}, closed ? 'Kâğıt deneme yükleme kapalı' : 'Bu ayın kâğıt denemeleri tamam'),
      h('p', { class: 'muted' }, closed
        ? (parent ? 'Bedava planda kâğıt deneme yüklenmez. Aile planında kâğıt deneme ve kitap yüklenir, soru fotoğrafı sınırsızdır. Uygulamadaki denemeler ve soru fotoğrafları açık.'
          : 'Kâğıt deneme yükleme şu an kapalı. Velin Ayarlar\'dan açabilir. Uygulamadaki denemeler ve soru fotoğrafları açık.')
        : free && parent
        ? `Bu ay ${info.paper_month} kâğıt deneme yüklendi; yeni hak ${planMonthStart()} günü açılır. Aile planında daha çok kâğıt deneme ve kitap yüklenir, soru fotoğrafı sınırsızdır.`
        : info.paper_earned ? `Bu ay ${info.paper_month} kâğıt deneme yüklendi. Uygulamadaki denemeler ve soru fotoğrafları açık.`
        : `Bu ay ${info.paper_month} kâğıt deneme yüklendi. Yeni hak ${planMonthStart()} günü açılır. Uygulamadaki denemeler ve soru fotoğrafları açık.`),
      planRewardNote({ ...info, paper_earned: false }, parent), // towards next month's upload
      free ? askBtn() : null,
      free && parent ? planUnlockButton(info, () => go(state.tab, 'replace')) : null,
      h('button', { class: 'block', onclick: goBack }, 'Geri dön'));
  }
  return null;
}
/* The free plan's paper exam reward (user, 2026-12-29: "sürekli çalışan, denemelerden iyi alanlara"): a note saying that
   this month's upload was earned, or what earns next month's and where the child stands. No price, no offer: it is shown
   to the child too. Null when the plan has no reward. */
function planRewardNote(info, parent) {
  if (!info || info.plan !== 'free') return null;
  const rw = info.paper_reward;
  if (info.paper_earned && info.paper_month > 0) {
    return h('p', { class: 'note small quota-line', 'data-reward': '1' }, parent
      ? `Geçen ay düzenli çalışıp denemelerde iyi yaptığı için bu ay ${info.paper_month} kâğıt deneme yüklenebilir.`
      : `Geçen ay düzenli çalıştın ve denemelerde iyi yaptın: bu ay ${info.paper_month} kâğıt deneme yükleyebilirsin.`);
  }
  if (!rw) return null;
  return h('p', { class: 'note small quota-line', 'data-reward': '1' },
    parent
      ? `Bir ay içinde ${rw.days} gün çalışan ve uygulamadaki denemelerde %${rw.percent} yapan çocuk, sonraki ay ${rw.papers} kâğıt deneme yükler.`
      : `Bir ay içinde ${rw.days} gün çalışır ve uygulamadaki denemelerde %${rw.percent} yaparsan sonraki ay ${rw.papers} kâğıt deneme yükleyebilirsin.`,
    ' ',
    rw.now.percent == null ? `Bu ay şimdiye kadar: ${rw.now.days} gün, henüz deneme yok.` : `Bu ay şimdiye kadar: ${rw.now.days} gün, denemeler %${rw.now.percent}.`);
}
// Yükleme sayfasının başındaki sayaç satırı (ücretli ailede); sınır yoksa null.
function planUploadLine(info, kind) {
  if (kind === 'soru' && info.question_week != null) return h('p', { class: 'small muted quota-line' }, `Bu hafta ${info.question_week} soru fotoğrafının ${info.question_used} tanesi gönderildi.`);
  if (kind === 'deneme' && info.paper_month) return h('p', { class: 'small muted quota-line' }, `Bu ay ${info.paper_month} kâğıt denemenin ${info.paper_used} tanesi yüklendi.`);
  if (kind === 'okuma' && info.books_month != null) return h('p', { class: 'small muted quota-line' }, `Bu ay ${info.books_month} yeni kitabın ${info.books_used} tanesi eklendi; eklediğin kitaba sayfa göndermek sayılmaz.`);
  return null;
}
