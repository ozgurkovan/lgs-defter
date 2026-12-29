/* Konu anlatımı (velinin isteği, 2026-12-05: "bu konuların anlatımı da olsa"; "arada sorular sorarak"; "interaktif
   istiyorum, özellikle küçük çocuklar için"; "çocuğa basit kavramları soralım, bilmiyorsa eğitimi daha başa
   yönlendirelim"). Her konunun ortak anlatımı topic_lessons'ta durur (job/KONU-ANLATIMI.md; supabase/topic-lessons.sql):
   - pre: ön bilgi soruları. Çocuk bilirse geçilir; bilemezse o temel kısa bir kartla yeniden anlatılır ve o temelin
     kendi anlatımı varsa önce o önerilir.
   - cards: kartlar tek tek açılır; her kartta yazı, sesli okuma, gerekirse şekil (steps.js kalıpları) ve bir ara soru.
     Ara soru çözülmeden sonraki karta geçilmez; yanlışta ipucu çıkar, üçüncü yanlıştan sonra doğrusu gösterilir.
   Ara soru türleri (hepsi dokunarak): choice (şık), multi (uyanların hepsi), sort (kutulara ayır), order (sırala),
   number (sayıyı yaz).
   listen: kartta ya da soruda dinlenecek İngilizce sözler (en çok 4; Fransa'nın İngilizce konuları, 2026-12-24).
   Kartların metni ve şekildeki yazılar .own-text taşır: dil katmanı onları çevirmez, anlatım kendi dilinde yazılmıştır. */

/* Anlatım: saf kısım (tools/test-lesson.mjs bunu dener) */

const LESSON_CARD_MAX = 12, LESSON_TRIES = 3;
const lessonStr = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : '');
const lessonUniq = (arr) => new Set(arr.map((x) => x.toLocaleLowerCase('tr'))).size === arr.length;
// Dinlenecek İngilizce sözler; yoksa boş dizi.
const lessonListen = (v) => (Array.isArray(v) ? v : []).map((x) => lessonStr(x, 60)).filter(Boolean).slice(0, 4);
// Veritabanından gelen soru: bozuksa null (kart sorusuz gösterilir, ön bilgi sorusu atlanır).
function lessonAsk(a) {
  if (!a || typeof a !== 'object') return null;
  const q = lessonStr(a.q, 240);
  if (!q) return null;
  const base = { q, yes: lessonStr(a.yes, 240), no: lessonStr(a.no, 240), listen: lessonListen(a.listen) };
  const kind = a.kind || 'choice';
  if (kind === 'choice') {
    const keys = a.choices && typeof a.choices === 'object' ? Object.keys(a.choices).filter((k) => /^[A-E]$/.test(k) && lessonStr(a.choices[k], 90)) : [];
    if (keys.length < 2 || !keys.includes(a.answer)) return null;
    return { ...base, kind, choices: keys.sort().map((k) => [k, lessonStr(a.choices[k], 90)]), answer: a.answer };
  }
  if (kind === 'multi') {
    const items = (Array.isArray(a.items) ? a.items : []).map((x) => lessonStr(x, 40)).slice(0, 8);
    const right = [...new Set((Array.isArray(a.right) ? a.right : []).filter((i) => Number.isInteger(i) && i >= 0 && i < items.length))].sort((x, y) => x - y);
    if (items.length < 2 || items.some((x) => !x) || !lessonUniq(items) || !right.length || right.length >= items.length) return null;
    return { ...base, kind, items, right };
  }
  if (kind === 'sort') {
    const buckets = (Array.isArray(a.buckets) ? a.buckets : []).map((x) => lessonStr(x, 24)).slice(0, 4);
    const items = (Array.isArray(a.items) ? a.items : []).slice(0, 8).map((it) => ({ t: lessonStr(it?.t, 40), b: it?.b }));
    if (buckets.length < 2 || buckets.some((x) => !x) || items.length < 2
      || items.some((it) => !it.t || !Number.isInteger(it.b) || it.b < 0 || it.b >= buckets.length) || !lessonUniq(items.map((it) => it.t))) return null;
    return { ...base, kind, buckets, items };
  }
  if (kind === 'order') {
    const items = (Array.isArray(a.items) ? a.items : []).map((x) => lessonStr(x, 40)).slice(0, 6);
    if (items.length < 2 || items.some((x) => !x) || !lessonUniq(items)) return null;
    return { ...base, kind, items };
  }
  if (kind === 'number') {
    if (!Number.isInteger(a.answer) || a.answer < 0 || a.answer > 1000000) return null;
    return { ...base, kind, answer: a.answer, unit: lessonStr(a.unit, 10) };
  }
  return null;
}
// Veritabanından gelen anlatım: kartı yoksa null.
function lessonClean(row) {
  if (!row || typeof row !== 'object') return null;
  const cards = (Array.isArray(row.cards) ? row.cards : []).filter((c) => c && lessonStr(c.text, 600)).slice(0, LESSON_CARD_MAX)
    .map((c) => ({ text: lessonStr(c.text, 600), fig: c.fig && typeof c.fig === 'object' ? c.fig : null, ask: lessonAsk(c.ask), listen: lessonListen(c.listen), extra: c.extra === true }));
  if (!cards.length) return null;
  if (cards.every((c) => c.extra)) cards.forEach((c) => { c.extra = false; }); // hepsi ayrıntı olamaz
  const pre = (Array.isArray(row.pre) ? row.pre : []).slice(0, 4)
    .map((p) => ({ ask: lessonAsk(p?.ask), brush: lessonStr(p?.brush, 600), fig: p?.fig && typeof p.fig === 'object' ? p.fig : null, topic_id: typeof p?.topic_id === 'string' && p.topic_id !== row.topic_id ? p.topic_id : null }))
    .filter((p) => p.ask && p.brush);
  return { topic_id: row.topic_id || null, summary: lessonStr(row.summary, 240), pre, cards };
}
// Yazdığı sayı: boşluk ve binlik noktası atılır; sayı değilse null.
function lessonNumber(text) {
  const s = String(text ?? '').replace(/[\s.]/g, '');
  return /^\d{1,7}$/.test(s) ? Number(s) : null;
}
// Cevap doğru mu? value: choice'ta harf; multi'de seçilen sıra numaraları; number'da yazdığı yazı.
// (sort ve order dokunuşta tek tek denetlenir: lessonSortOk, lessonOrderOk.)
function lessonRight(ask, value) {
  if (ask.kind === 'choice') return value === ask.answer;
  if (ask.kind === 'multi') {
    const mine = [...new Set(Array.isArray(value) ? value : [])].sort((x, y) => x - y);
    return mine.length === ask.right.length && mine.every((v, i) => v === ask.right[i]);
  }
  if (ask.kind === 'number') return lessonNumber(value) === ask.answer;
  return false;
}
const lessonSortOk = (ask, item, bucket) => ask.items[item]?.b === bucket;
const lessonOrderOk = (ask, placed, item) => item === placed; // sıradaki, doğru sıranın "placed" numaralı maddesidir
// Karıştırma: 0..n-1; rnd verilmezse Math.random. Sıralama sorusunda karışık hâl doğru sırayla aynı olmaz.
function lessonShuffle(n, rnd = Math.random, notSorted = false) {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  if (notSorted && n > 1 && a.every((v, i) => v === i)) a.push(a.shift());
  return a;
}
// Aşamalar: önce ön bilgi soruları, sonra kartlar, en sonda bitiş.
function lessonStages(lesson) {
  return [...lesson.pre.map((p) => ({ type: 'pre', pre: p })), ...lesson.cards.map((c) => ({ type: 'card', card: c })), { type: 'end' }];
}

// Hangi yol? (velinin isteği, 2026-12-05: "iyi öğrenciye daha az detaylı anlatım, kötü öğrenciye detaylı anlatım")
// 'short': yalnızca ana kartlar; 'full': ayrıntı kartları da. Ön bilgi sorusunu bilemeyen ya da o derste son
// cevaplarının (en az 10 cevap) %70'inden azını doğru yapan çocuk ayrıntılı yoldan gider; geçmişi bilinmeyen çocukta
// ön bilgi soruları karar verir. Kısa yoldaki çocuk ara sorularda çok yanlış yaparsa (toplam LESSON_WIDEN yanlış deneme)
// kısa yol ayrıntılıya döner (velinin tarifi: "iyi öğrenciyse kısa, ama interaktif sorularda ya da önceki sorularda çok
// hata varsa detaylı"). Çocuğa yol söylenmez; yalnızca kart sayısı değişir.
const LESSON_WIDEN = 2;
const lessonWiden = (path, askWrong) => path === 'short' && askWrong >= LESSON_WIDEN;
function lessonPath(preMissed, recent) {
  if (preMissed > 0) return 'full';
  if (recent && recent.n >= 10 && recent.right / recent.n < 0.7) return 'full';
  return 'short';
}
// Bir aşama o yolda görünür mü? Kısa yolda ayrıntı kartları atlanır.
const lessonShown = (stage, path) => !(path === 'short' && stage.type === 'card' && stage.card.extra);

/* Anlatım: ekran */

// Hazır resimli şekil (steps.js, figImg; BİLSEM anlatımları, 2026-12-17): adresi imzalı bağlantıyla doldurulur.
function lessonFigImgs(el) {
  el?.querySelectorAll('img[data-img]').forEach((im) => { signedUrl('questions', im.dataset.img).then((u) => { if (u) im.src = u; }, () => {}); });
}

// Dinleme düğmeleri: İngilizce sözü cihazın İngilizce sesi okur (app.js, listenVoice); ses yoksa yalnızca yazısı durur.
function lessonListenRow(list) {
  if (!list?.length) return null;
  const voice = typeof listenVoice === 'function' && listenVoice();
  return h('div', { class: 'lesson-chips' }, list.map((x) => (voice ? h('button', { type: 'button', class: 'small step-say listen-btn', onclick: () => {
    betaTell();
    speechSynthesis.cancel();
    sayWith(x, listenVoice() || voice, 0.8);
  } }, '🔊 ', h('span', { class: 'own-text', lang: 'en', translate: 'no' }, x)) : h('span', { class: 'lesson-placed own-text', lang: 'en', translate: 'no' }, x))));
}

// Bir ara sorunun dokunmalı kutusu. done(wrongs): çözüldüğünde (ya da doğrusu gösterildiğinde) bir kez çağrılır.
// opts.once: tek deneme (ön bilgi sorusu); yanlışta done(1, false) çağrılır ve doğrusu gösterilir.
// opts.solved: daha önce çözüldü; bitmiş hâliyle çizilir.
function lessonAskBox(ask, done, opts = {}) {
  let wrongs = 0, finished = false;
  const msg = h('p', { class: 'lesson-msg', role: 'status', hidden: true });
  const body = h('div', { class: 'lesson-ask-body' });
  const box = h('div', { class: 'lesson-ask' }, h('p', { class: 'lesson-q own-text' }, ask.q), lessonListenRow(ask.listen), body, msg);
  // lead: arayüzün sözü (çevrilir); own: anlatımın kendi sözü (çevrilmez).
  const say = (lead, cls, own = '') => { msg.hidden = !lead && !own; msg.className = 'lesson-msg ' + cls; fill(msg, lead ? h('span', {}, lead) : null, lead && own ? ' ' : null, own ? h('span', { class: 'own-text' }, own) : null); };
  const finish = (ok) => {
    if (finished) return;
    finished = true;
    box.classList.add('done');
    // Üçüncü yanlıştan sonra doğrusu gösterilir ve nedeni söylenir.
    if (ok) say(ask.yes ? '' : 'Doğru.', 'yes', ask.yes);
    else if (opts.once) say('', 'shown');
    else say(ask.yes ? 'Birlikte bakalım.' : 'Birlikte bakalım. Doğrusu yukarıda.', 'shown', ask.yes);
    if (!opts.solved) done(wrongs, ok);
  };
  // Yanlış deneme: ipucu; tek denemelik soruda ya da üçüncü yanlışta doğrusu gösterilir.
  const miss = (reveal) => {
    wrongs++;
    if (opts.once || wrongs >= LESSON_TRIES) { reveal(); finish(false); return true; }
    say(ask.no ? '' : 'Bir daha dene.', 'no', ask.no);
    return false;
  };

  if (ask.kind === 'choice') {
    const btns = ask.choices.map(([k, text]) => h('button', { class: 'choice', onclick: () => {
      if (finished) return;
      if (lessonRight(ask, k)) { reveal(); finish(true); } else { btn(k).classList.add('wrong'); btn(k).disabled = true; miss(reveal); }
    } }, h('b', {}, k), h('span', { class: 'own-text' }, text)));
    const btn = (k) => btns[ask.choices.findIndex(([x]) => x === k)];
    const reveal = () => { btns.forEach((b) => { b.disabled = true; }); btn(ask.answer).classList.add('right'); };
    fill(body, h('div', { class: 'choices' }, btns));
    if (opts.solved) { reveal(); finish(true); }
  } else if (ask.kind === 'multi') {
    const chips = ask.items.map((text) => h('button', { class: 'lesson-chip own-text', 'aria-pressed': 'false', onclick: (e) => {
      if (finished) return;
      const b = e.currentTarget;
      b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
      b.classList.remove('wrong');
    } }, text));
    const reveal = () => chips.forEach((b, i) => { b.disabled = true; b.classList.remove('wrong'); b.setAttribute('aria-pressed', 'false'); b.classList.toggle('right', ask.right.includes(i)); });
    const check = h('button', { class: 'primary small', onclick: () => {
      const mine = chips.map((b, i) => (b.getAttribute('aria-pressed') === 'true' ? i : -1)).filter((i) => i >= 0);
      if (!mine.length) return say('Uyanlara dokun, sonra kontrol et.', 'no');
      if (lessonRight(ask, mine)) { reveal(); check.hidden = true; finish(true); }
      else if (miss(reveal)) check.hidden = true;
    } }, 'Kontrol et');
    fill(body, h('div', { class: 'lesson-chips' }, chips), check);
    if (opts.solved) { reveal(); check.hidden = true; finish(true); }
  } else if (ask.kind === 'sort') {
    const left = lessonShuffle(ask.items.length);
    const now = h('div', { class: 'lesson-now' });
    const lists = ask.buckets.map(() => h('div', { class: 'lesson-bucket-items' }));
    const bucketBtns = ask.buckets.map((name, b) => h('button', { class: 'lesson-bucket', onclick: () => {
      if (finished || !left.length) return;
      if (lessonSortOk(ask, left[0], b)) { say('', ''); place(); } // önce ipucu silinir: son maddede place() açıklamayı yazar
      else { bucketBtns[b].classList.add('shake'); setTimeout(() => bucketBtns[b].classList.remove('shake'), 400); if (miss(reveal)) return; }
    } }, h('b', { class: 'own-text' }, name), lists[b]));
    const place = () => {
      const i = left.shift();
      lists[ask.items[i].b].append(h('span', { class: 'lesson-placed own-text' }, ask.items[i].t));
      paint();
      if (!left.length) finish(true);
    };
    const paint = () => fill(now, left.length ? [h('span', { class: 'small muted' }, `Bu hangi kutuya? (kalan ${left.length})`), h('span', { class: 'lesson-item own-text' }, ask.items[left[0]].t)] : null);
    const reveal = () => { while (left.length) { const i = left.shift(); lists[ask.items[i].b].append(h('span', { class: 'lesson-placed own-text' }, ask.items[i].t)); } paint(); };
    paint();
    fill(body, now, h('div', { class: 'lesson-buckets' }, bucketBtns));
    if (opts.solved) { reveal(); finish(true); }
  } else if (ask.kind === 'order') {
    let placed = 0;
    const row = h('ol', { class: 'lesson-ordered' });
    const pool = h('div', { class: 'lesson-chips' });
    const btns = new Map();
    const put = (i) => { row.append(h('li', { class: 'own-text' }, ask.items[i])); btns.get(i)?.remove(); placed++; };
    const reveal = () => { while (placed < ask.items.length) put(placed); };
    for (const i of lessonShuffle(ask.items.length, Math.random, true)) {
      const b = h('button', { class: 'lesson-chip own-text', onclick: () => {
        if (finished) return;
        if (lessonOrderOk(ask, placed, i)) { put(i); say('', ''); if (placed === ask.items.length) finish(true); }
        else { b.classList.add('shake'); setTimeout(() => b.classList.remove('shake'), 400); miss(reveal); }
      } }, ask.items[i]);
      btns.set(i, b);
      pool.append(b);
    }
    fill(body, h('p', { class: 'small muted' }, 'Sırayla dokun: önce ilki.'), row, pool);
    if (opts.solved) { reveal(); finish(true); }
  } else if (ask.kind === 'number') {
    const input = h('input', { type: 'text', inputmode: 'numeric', class: 'lesson-num', 'aria-label': 'Cevabın', autocomplete: 'off', maxlength: '9' });
    const reveal = () => { input.value = String(ask.answer); input.disabled = true; };
    const check = h('button', { class: 'primary small', onclick: () => {
      if (lessonNumber(input.value) === null) return say('Cevabını sayı olarak yaz.', 'no');
      if (lessonRight(ask, input.value)) { reveal(); check.hidden = true; finish(true); }
      else if (miss(reveal)) check.hidden = true;
    } }, 'Kontrol et');
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') check.click(); });
    // Turkish writes the percent sign before the number (%50); only Turkish lessons use "%" as a unit.
    const unit = ask.unit ? h('span', { class: 'muted own-text' }, ask.unit) : null, before = ask.unit === '%';
    fill(body, h('div', { class: 'row lesson-num-row' }, before ? unit : null, input, before ? null : unit, check));
    if (opts.solved) { reveal(); check.hidden = true; finish(true); }
  }
  return box;
}

// Anlatımın kendisi. opts:
//   start     : hangi aşamadan başlanır (ön bilgi anlatımından dönünce kaldığı yer)
//   preLesson : (topicId) => o temel konunun adı (anlatımı varsa), yoksa null
//   onPre     : (topicId, stage) => "Önce bunu öğrenelim" denince
//   onDone    : () => bitişteki "soru çöz" düğmesi (yoksa düğme çıkmaz); doneLabel: düğmenin yazısı
//   onProgress: ({ stage, total, preMissed, askWrong, finished, path }) => her aşama değişiminde
//   recent    : { n, right } o dersteki son cevapları (yol seçimi için; bilinmiyorsa verilmez)
//   detail    : true ise baştan ayrıntılı yol (ön bilgi anlatımından dönen çocuk)
function lessonView(lesson, opts = {}) {
  const stages = lessonStages(lesson);
  const solved = new Set(); // çözülen (ya da doğrusu gösterilen) aşamalar
  const missedPre = new Set();
  let at = Math.min(Math.max(0, opts.start || 0), stages.length - 1), askWrong = 0;
  for (let i = 0; i < at; i++) solved.add(i);
  // Yol ön bilgi soruları bitince seçilir; o ana kadar (ve ayrıntı kartı yoksa) hepsi görünür.
  const hasExtra = lesson.cards.some((c) => c.extra);
  let path = opts.detail || !hasExtra ? 'full' : lessonPath(0, opts.recent);
  const shown = (i) => lessonShown(stages[i], path);
  const step = (from, dir) => { let i = from + dir; while (i > 0 && i < stages.length - 1 && !shown(i)) i += dir; return Math.min(Math.max(i, 0), stages.length - 1); };
  const widen = () => { path = 'full'; };
  const canSay = 'speechSynthesis' in window && typeof SpeechSynthesisUtterance === 'function';
  const comma = !(typeof LANG === 'string' && LANG === 'en');
  const box = h('div', { class: 'lesson stack', role: 'region', 'aria-label': 'Konu anlatımı' });
  const report = (finished = false) => opts.onProgress?.({ stage: at, total: stages.length, preMissed: missedPre.size, askWrong, finished, path });
  const move = (to) => { at = to; paint(); box.scrollIntoView({ block: 'start', behavior: 'smooth' }); report(stages[at].type === 'end'); };
  // "Sorun var" bağlantısı (opts.report: app.js'teki lessonReport); çocuk karttaki soruyu ya da yazıyı bildirebilir.
  const flag = (part, shown, isAsk) => (opts.report ? h('div', { class: 'stack lesson-report', style: 'gap: 6px; align-items: flex-start' }, opts.report(part, shown, isAsk)) : null);
  const paint = () => {
    const st = stages[at], seen = stages.map((s, i) => i).filter(shown);
    const cardNo = seen.filter((i) => i <= at && stages[i].type === 'card').length, cardAll = seen.filter((i) => stages[i].type === 'card').length;
    const next = h('button', { class: 'primary block', onclick: () => move(step(at, 1)) }, st.type === 'pre' ? 'Devam' : step(at, 1) === stages.length - 1 ? 'Bitir' : 'Sonraki ›');
    const back = at > 0 ? h('button', { class: 'ghost small', onclick: () => move(step(at, -1)) }, '‹ Önceki') : null;
    const bar = h('div', { class: 'lesson-bar', 'aria-hidden': 'true' }, h('i', { style: `width: ${Math.round((seen.indexOf(at) / Math.max(1, seen.length - 1)) * 100)}%` }));
    // Kısa yoldaki çocuk isterse ayrıntı kartlarını da açar.
    const more = path === 'short' && st.type === 'card' ? h('button', { class: 'ghost small', onclick: () => { widen(); paint(); report(); } }, 'Daha ayrıntılı anlat') : null;
    if (st.type === 'pre') {
      const was = solved.has(at);
      const extra = h('div', { class: 'stack' });
      // Bilemediyse: temel yeniden anlatılır; o temelin anlatımı varsa önce o önerilir.
      const brush = () => {
        const name = st.pre.topic_id ? opts.preLesson?.(st.pre.topic_id) : null;
        // Temelin anlatımında da şekil olabilir (velinin isteği: "biraz daha görsel olsaydı").
        const figHtml = stepFigure(st.pre.fig, comma), fig = figHtml ? h('div', { class: 'step-fig own-text' }) : null;
        if (fig) { fig.innerHTML = figHtml; lessonFigImgs(fig); }
        fill(extra, h('div', { class: 'note lesson-brush' }, h('b', {}, 'Sorun değil, buradan başlayalım.'), h('p', { class: 'own-text' }, st.pre.brush), fig),
          name && opts.onPre ? h('button', { class: 'block', onclick: () => opts.onPre(st.pre.topic_id, at + 1) }, `📖 Önce bunu öğrenelim: ${name}`) : null);
      };
      next.hidden = !was;
      const ask = lessonAskBox(st.pre.ask, (wrongs, ok) => {
        solved.add(at);
        if (!ok) { missedPre.add(at); brush(); widen(); }
        next.hidden = false;
        report();
      }, { once: true, solved: was && !missedPre.has(at) });
      if (was && missedPre.has(at)) { ask.classList.add('done'); brush(); }
      fill(box, bar, h('p', { class: 'label' }, 'Başlamadan önce küçük bir soru'), ask, extra, h('div', { class: 'row' }, back), next,
        flag('pre:' + (lesson.pre.indexOf(st.pre) + 1), st.pre.ask.q, true));
    } else if (st.type === 'card') {
      const c = st.card, figHtml = stepFigure(c.fig, comma), fig = figHtml ? h('div', { class: 'step-fig own-text' }) : null;
      if (fig) { fig.innerHTML = figHtml; lessonFigImgs(fig); }
      const was = solved.has(at);
      next.disabled = !!c.ask && !was;
      const wait = c.ask && !was ? h('p', { class: 'small muted' }, 'Soruyu çözünce sonraki karta geçebilirsin.') : null;
      // Ara sorularda yanlışlar birikince kısa yol ayrıntılıya döner: sonraki ayrıntı kartları da gelir.
      const ask = c.ask ? lessonAskBox(c.ask, (wrongs) => {
        askWrong += wrongs; solved.add(at); next.disabled = false; wait?.remove();
        if (lessonWiden(path, askWrong)) { widen(); more?.remove(); next.textContent = step(at, 1) === stages.length - 1 ? 'Bitir' : 'Sonraki ›'; }
        report();
      }, { solved: was }) : null;
      if (!c.ask) solved.add(at);
      fill(box, bar,
        h('div', { class: 'spread' }, h('span', { class: 'label' }, `Kart ${cardNo} / ${cardAll}`),
          canSay ? h('button', { class: 'ghost small step-say', 'aria-label': 'Sesli oku', onclick: () => stepSpeak(c.text) }, '🔊', betaTag()) : null),
        h('p', { class: 'lesson-text own-text' }, c.text), lessonListenRow(c.listen), fig, ask,
        wait, next, h('div', { class: 'spread' }, h('div', { class: 'row' }, back), more),
        flag('card:' + (lesson.cards.indexOf(c) + 1), (c.ask ? c.ask.q + ' || ' : '') + c.text, !!c.ask));
    } else {
      fill(box, bar, h('div', { class: 'lesson-end stack' }, h('p', { class: 'big' }, '🎉'), h('h2', {}, 'Anlatımı bitirdin'),
        lesson.summary ? h('p', { class: 'muted own-text' }, lesson.summary) : null),
        opts.onDone ? h('button', { class: 'primary block', onclick: opts.onDone }, opts.doneLabel || 'Bu konudan soru çöz') : null,
        // Kısa yoldan bitiren çocuk isterse bütün kartlarla baştan okur.
        h('button', { class: 'block', onclick: () => { const short = path === 'short'; solved.clear(); missedPre.clear(); if (short) widen(); move(short ? step(lesson.pre.length - 1, 1) : 0); } },
          path === 'short' ? 'Ayrıntılı anlat' : 'Baştan anlat'));
    }
  };
  paint();
  return box;
}
