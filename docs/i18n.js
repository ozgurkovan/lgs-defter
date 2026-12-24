/* Dil katmanı (velinin isteği, 2026-11-10: "ABD öğrencilerine Türkçe hiçbir şey gösteremeyiz"). Uygulama Türkçe yazılır;
   ABD hesaplarında (profiles.curriculum 'us' ile başlar) ekrana giren her yazı burada İngilizceye çevrilir. Çeviriler
   docs/i18n-en.js'te (tools/i18n/en.json'dan tools/i18n-build.mjs üretir) ve yalnızca İngilizce gerektiğinde yüklenir.
   Ekrandaki yazı sözlükte birebir aranır; şablonlu yazılar ("12 soru · 10 doğru") {0}, {1} kalıplarıyla eşleşir, kalıbın
   yakaladığı parçalar da çevrilir. {0|question|questions} sayıya göre tekil ya da çoğul seçer. Çevrilemeyen Türkçe yazı
   I18N.miss'e düşer; ekran testi bunu ve sayfada kalan Türkçe harfleri yakalar. app.js'ten önce yüklenir.
   Fransızca (2026-12-24): aynı katman, ayrı sözlük (docs/i18n-fr.js, kaynağı tools/i18n/fr.json ve content-fr.json); Fransa
   hesaplarında açılır. Sınıf adları Fransız okuluna göre yazılır: çeviride {0:g} → "CM1", "6e" (frGrade). */

let LANG = 'tr';
let LOCALE = 'tr-TR';
const I18N = { words: null, lang: null, dict: null, content: null, patterns: [], miss: new Set(), observer: null, cache: new Map() };
const I18N_TR_LETTERS = /[çğıöşüÇĞİÖŞÜ]/;
// Türkçe harf taşımayan ama Türkçe olan yaygın ekran sözcükleri (tools/i18n-extract.mjs ile aynı liste).
const I18N_TR_WORDS = new Set(('Kapat Geri Rapor Konular Konu Sorular Soru Deneme Denemeler Ayarlar Ayar Kitap Kitaplar Kelime Kelimeler Klavye ' +
  'Kahraman Tamam Evet Sil Kaydet Ana Yeter Hata Ders Dersler Tekrar Tekrarlar Oyun Mola Bilmece Bulmaca Oyna Ekle Veli Anne Baba Aile ' +
  'Yeni Eski Bitti Bitir Devam Ara Kalan Puan Seviye Hedef Plan Yolla Tekrarla Dinle Yaz Oku Sayfa Sayfalar Sonraki Sonra Bilgi ' +
  'Merhaba Selam Hadi Aferin Bravo Harika Kolay Zor Orta Kalem Silgi Defter Okul Sinav Mesaj Mesajlar Yorum Not Notlar Takvim Hafta Saat ' +
  'Dakika Saniye Kapali Kapalı Acik Tahmin Kart Kartlar Altın Bronz Seri Rozet Hediye Yemek Elma Pasta Uyku Yorgun Mutlu ' +
  'Forma numara numaran madalya mermi kelimeden tanesini ay bronz Numara kalan ' +
  've ile bir bu da de ne mi mu var yok ama icin için gibi kadar sonra once önce daha en cok çok az hem soru konu ders gun gün dk sn').split(/\s+/));
const I18N_SKIP_WORDS = new Set(['Plan', 'Net', 'Not', 'Ana', 'Bravo', 'Seri', 'Orta', 'Hedef', 'Puan']); // İngilizcede de geçenler tek başına Türkçe sayılmaz

// Sayının yanındaki birimler: [tekil, çoğul].
const I18N_UNITS = { soru: ['question', 'questions'], dk: ['min', 'min'], sa: ['hr', 'hr'], sn: ['sec', 'sec'], dakika: ['minute', 'minutes'],
  saat: ['hour', 'hours'], gün: ['day', 'days'], hafta: ['week', 'weeks'], kart: ['card', 'cards'], kelime: ['word', 'words'], konu: ['topic', 'topics'],
  ders: ['lesson', 'lessons'], sayfa: ['page', 'pages'], yanlış: ['wrong', 'wrong'], doğru: ['correct', 'correct'], boş: ['blank', 'blank'],
  altın: ['gold', 'gold'], bronz: ['bronze', 'bronze'], yıldız: ['star', 'stars'], deneme: ['practice test', 'practice tests'], tekrar: ['review', 'reviews'],
  kitap: ['book', 'books'], fotoğraf: ['photo', 'photos'], puan: ['point', 'points'], net: ['net', 'net'], kez: ['time', 'times'], ay: ['month', 'months'], yıl: ['year', 'years'], bildirim: ['report', 'reports'] };
// Fransızca birimler: 0 ve 1 tekildir (0 question, 1,5 heure).
const I18N_UNITS_FR = { soru: ['question', 'questions'], dk: ['min', 'min'], sa: ['h', 'h'], sn: ['s', 's'], dakika: ['minute', 'minutes'],
  saat: ['heure', 'heures'], gün: ['jour', 'jours'], hafta: ['semaine', 'semaines'], kart: ['carte', 'cartes'], kelime: ['mot', 'mots'], konu: ['notion', 'notions'],
  ders: ['leçon', 'leçons'], sayfa: ['page', 'pages'], yanlış: ['erreur', 'erreurs'], doğru: ['bonne réponse', 'bonnes réponses'], boş: ['sans réponse', 'sans réponse'],
  altın: ['pièce d’or', 'pièces d’or'], bronz: ['pièce de bronze', 'pièces de bronze'], yıldız: ['étoile', 'étoiles'], deneme: ['test blanc', 'tests blancs'],
  tekrar: ['révision', 'révisions'], kitap: ['livre', 'livres'], fotoğraf: ['photo', 'photos'], puan: ['point', 'points'], net: ['net', 'net'], kez: ['fois', 'fois'], ay: ['mois', 'mois'], yıl: ['an', 'ans'], bildirim: ['signalement', 'signalements'] };
// Dil paketleri: dosyası, dosyanın yazdığı değişkenler, tarih ve sayı biçimi.
const I18N_LANGS = {
  en: { file: 'i18n-en.js', dict: 'I18N_EN', content: 'I18N_CONTENT', locale: 'en-US', and: ' and ', units: I18N_UNITS, one: (n) => n === 1 },
  fr: { file: 'i18n-fr.js', dict: 'I18N_FR', content: 'I18N_CONTENT_FR', locale: 'fr-FR', and: ' et ', units: I18N_UNITS_FR, one: (n) => Math.abs(n) < 2 },
};
const i18nPack = () => I18N_LANGS[LANG] || I18N_LANGS.en;
const isUsCurriculum = (p) => /^us/.test(p?.curriculum || '');
const isFrCurriculum = (p) => (p?.curriculum || '') === 'fr';
// Fransız sınıf adları: 2. sınıf CE1, 6. sınıf 6e, 12. sınıf terminale.
const FR_GRADES = ['Maternelle', 'CP', 'CE1', 'CE2', 'CM1', 'CM2', '6e', '5e', '4e', '3e', 'Seconde', 'Première', 'Terminale'];
const frGrade = (g) => FR_GRADES[+g] || String(g);
// Fransızca yazıda Türkçe arama: "ç" iki dilde de var, "de", "ne", "bu", "ile" gibi sözcükler Fransızcada da geçer. ğ, ı, ş, İ
// yalnızca Türkçedir; é, è, ê, à, ù, œ, « yalnızca Fransızcadır (Türkçe ekran yazılarında geçmez).
const I18N_FR_SHARED = new Set(['de', 'en', 'ne', 'ile', 'bu', 'da', 'mi', 'mu', 'on', 'Plan', 'Net', 'Not', 'Bravo', 'Bronz', 'Ara', 'Oral', 'Mutlu', 'Bilgi', 'Orta', 'Ana', 'Yeni', 'Seri']);
function looksTurkishFr(s) {
  if (!s || !/[A-Za-zÇĞİÖŞÜçğıöşü]/.test(s)) return false;
  if (/[ğĞışŞİ]/.test(s)) return true;
  if (/[éèêëàùœÉÈÊÀŒ«»]/.test(s)) return false;
  const words = s.split(/[^A-Za-zÇÖÜçöüâîûôï]+/).filter(Boolean);
  if (words.some((w) => /[öüÖÜ]/.test(w))) return true;
  // Fransızca ç: "ça", "leçon", "reçu" (içeride, a/o/u önünde). Türkçe ç: başta (çok, çocuk) ya da e/i/sessiz önünde, sonda.
  if (words.some((w) => /[çÇ]/.test(w) && !/^[çÇ]a$/.test(w) && (/^[çÇ]/.test(w) || !/[a-z]ç[aouâû]/i.test(w) || /^(parça|kaçan|geçoku)/i.test(w)))) return true;
  const own = words.filter((w) => I18N_TR_WORDS.has(w) && !I18N_FR_SHARED.has(w));
  if (words.length === 1) return own.length === 1;
  return own.length >= 1;
}
// Dilin kendi metinlerinde hiç geçmeyen Türkçe sözcükler ("Burun", "Matematik", "Uzaya"): biri bile varsa yazı Türkçedir.
const i18nHasTrWord = (s) => !!I18N.words && String(s).split(/[^\p{L}]+/u).some((w) => w.length > 2 && I18N.words.has(w.toLowerCase()));
// Çocuğun ya da velinin adı çevrilmez (Deniz, Yıldız, Elma).
const i18nIsName = (s) => typeof state !== 'undefined' && !!s && [state.profile, state.student, ...(state.students || [])].some((p) => p?.display_name === s);
const looksTurkish = (s) => {
  if (s && i18nHasTrWord(s)) return true;
  if (LANG === 'fr') return looksTurkishFr(s);
  if (!s || !/[A-Za-zÇĞİÖŞÜçğıöşü]/.test(s)) return false;
  if (I18N_TR_LETTERS.test(s)) return true;
  const words = s.split(/[^A-Za-zÇĞİÖŞÜçğıöşü'’]+/).filter(Boolean); // you've, Ali'nin tek sözcük
  if (words.length === 1) return I18N_TR_WORDS.has(words[0]) && !I18N_SKIP_WORDS.has(words[0]);
  // Büyük harfle başlayan Türkçe sözcük ("Ders 6 · E and I") tek başına yeter; küçük harfli olanlar bir bağlaçla birlikte.
  if (words.some((w) => /^[A-ZÇĞİÖŞÜ]/.test(w) && I18N_TR_WORDS.has(w) && !I18N_SKIP_WORDS.has(w))) return true;
  return words.filter((w) => I18N_TR_WORDS.has(w) && !I18N_SKIP_WORDS.has(w)).length >= 1 && words.some((w) => /^(ve|ile|bir|bu|da|de|ne|var|yok|ama|soru|konu|ders|dk|sn|gün|için|tanesini)$/.test(w));
};

function i18nPatterns(dict) {
  const pats = [];
  for (const [key, out] of Object.entries(dict)) {
    if (!/\{\d+\}/.test(key)) continue;
    const order = [];
    const src = key.split(/(\{\d+\})/).map((part) => {
      const m = /^\{(\d+)\}$/.exec(part);
      if (m) { order.push(+m[1]); return '([\\s\\S]+?)'; }
      return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }).join('');
    const literal = key.replace(/\{\d+\}/g, '').length;
    // Klavye bölümünün İngilizce kalıpları ("{0} to {1}") yalnızca tFromEn içindir; Türkçe yazıda aranmaz ("Failed to fetch").
    const fromEn = /\b(to|the|your|star|stars|lesson|medal|number|point|bullet|grenade|aliens)\b/i.test(key.replace(/\{\d+\}/g, ' '));
    pats.push({ re: new RegExp('^' + src + '$'), out, order, literal, fromEn });
  }
  return pats.sort((a, b) => b.literal - a.literal);
}

// Kalıbın yakaladığı parçalar kalıbın kendi yazısından çok uzunsa (ör. "{0}, {1} bronz{2}" bütün bir paragrafı yutuyor)
// eşleşme sayılmaz; cümle cümle ya da parça parça çeviri denenir.
function i18nFits(p, r) {
  const grabbed = r.slice(1).reduce((n, g) => n + (g ? g.length : 0), 0);
  return grabbed <= Math.max(40, 3 * p.literal);
}

// Türkçe bir kalıbın yakaladığı parça: "Ormana", "🚗 Araba" gibi Türkçe harfi olmayan adlar da çevrilir (büyük-küçük harf
// ve baştaki simge fark etmez).
function i18nGroup(g, mid) {
  if (i18nIsName(g)) return g;
  if (mid && typeof g === 'string' && /^[A-ZÇĞİÖŞÜ]/.test(g) && I18N.dict[g] === undefined) { // cümle içine düşen "Ormana": küçük harfle
    const low = I18N.dict[g.charAt(0).toLocaleLowerCase('tr') + g.slice(1)];
    if (low !== undefined) return low;
  }
  const out = t(g);
  if (out !== g || typeof g !== 'string') return out;
  const m = /^([^\p{L}\d]*)(\p{L}[\s\S]*)$/u.exec(g);
  if (!m) return g;
  const key = m[2], first = key.charAt(0);
  if (I18N.dict[key] !== undefined) return m[1] + I18N.dict[key];
  const low = I18N.dict[first.toLocaleLowerCase('tr') + key.slice(1)];
  if (low !== undefined) return m[1] + low.charAt(0).toUpperCase() + low.slice(1);
  const up = I18N.dict[first.toLocaleUpperCase('tr') + key.slice(1)];
  return up !== undefined ? m[1] + up.charAt(0).toLowerCase() + up.slice(1) : g;
}
function i18nFill(out, groups, sub = i18nGroup) {
  return out.replace(/\{(\d+)(?:(:g)|\|([^|}]*)\|([^}]*))?\}/g, (all, i, grade, one, many, at) => {
    const g = groups[+i];
    if (g === undefined) return all;
    if (grade) return frGrade(g);
    if (one !== undefined) return i18nPack().one(parseFloat(String(g).replace(',', '.'))) ? one : many;
    const before = out.slice(0, at);
    return sub(g, /\p{L}/u.test(before) && !/[.!?]\s*$/.test(before));
  });
}

// Yazının çevirisi; çevirisi yoksa kendisi. Baştaki ve sondaki boşluklar korunur.
// Aynı yazı bir kez çevrilir (oyundaki kelimeler, tekrar tekrar çizilen sayfalar): sonuç önbellekte durur.
function t(text, depth = 0) {
  if (depth || LANG === 'tr' || !I18N.dict || text === null || text === undefined) return tCore(text, depth);
  const s = String(text);
  let c = I18N.cache.get(s);
  if (c === undefined) {
    c = tCore(s, 0);
    if (I18N.cache.size > 8000) I18N.cache.clear();
    I18N.cache.set(s, c);
  }
  return c;
}
function tCore(text, depth = 0) {
  if (LANG === 'tr' || !I18N.dict || text === null || text === undefined) return text;
  const s = String(text);
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s);
  const key = m[2];
  if (!key || i18nIsName(key)) return s;
  let out = I18N.dict[key];
  if (out === undefined && looksTurkish(key)) {
    for (const p of I18N.patterns) {
      if (p.fromEn) continue;
      const r = p.re.exec(key);
      if (!r || !i18nFits(p, r)) continue;
      const groups = [];
      p.order.forEach((idx, k) => { groups[idx] = r[k + 1]; });
      out = i18nFill(p.out, groups);
      break;
    }
  } else if (out !== undefined && out.includes('{')) out = out.replace(/\{\d+\|([^|}]*)\|[^}]*\}/g, '$1');
  // Doğrudan ve kalıpla bulunamadıysa: sözlükte başında ", " ya da "· " ile duran parça (kodda öncekine eklenmiş); o
  // biçimiyle aranır, baştaki işaret atılır.
  if (out === undefined && looksTurkish(key) && !/^[,·;.]/.test(key)) {
    for (const pre of [', ', '· ', '; ', '. ']) {
      const en = I18N.dict[pre + key];
      if (en !== undefined) { out = en.replace(/^[,·;.]\s*/, ''); break; }
    }
    if (out === undefined) {
      for (const pre of [', ', '· ', '; ', '. ']) {
        for (const p of I18N.patterns) {
          if (!p.re.source.startsWith('^' + pre.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))) continue;
          const r = p.re.exec(pre + key);
          if (!r || !i18nFits(p, r)) continue;
          const groups = [];
          p.order.forEach((idx, k) => { groups[idx] = r[k + 1]; });
          out = i18nFill(p.out, groups).replace(/^[,·;.]\s*/, '');
          break;
        }
        if (out !== undefined) break;
      }
    }
  }
  // Küçük harfle cümle içine giren ad ("elma", "bir şaka"): büyük harfli karşılığı varsa o, küçük harfle; tersi de
  // (cümle başında büyük harfle yazılmış "Ormana").
  if (out === undefined && /^[a-zçğıöşü]/.test(key)) {
    const en = I18N.dict[key.charAt(0).toLocaleUpperCase('tr') + key.slice(1)];
    if (en !== undefined) out = en.charAt(0).toLowerCase() + en.slice(1);
  } else if (out === undefined && /^[A-ZÇĞİÖŞÜ]/.test(key) && looksTurkish(key)) {
    const en = I18N.dict[key.charAt(0).toLocaleLowerCase('tr') + key.slice(1)];
    if (en !== undefined) out = en.charAt(0).toUpperCase() + en.slice(1);
  }
  // Tek başına yüzde: Türkçede %25, İngilizcede 25%, Fransızcada 25 %.
  if (out === undefined && /^%\d+([.,]\d+)?$/.test(key)) out = key.slice(1) + (LANG === 'fr' ? '\u202f%' : '%');
  // Simge ve ad ("✋ Ten", "→ Top"): simgeden sonrası sözlükte birebir varsa o.
  if (out === undefined) {
    const im = /^([^\p{L}\d\s"“«'(]+\s*)(\p{L}[\s\S]*)$/u.exec(key);
    if (im && I18N.dict[im[2]] !== undefined && !/\{\d/.test(I18N.dict[im[2]]) && !i18nIsName(im[2])) out = im[1] + I18N.dict[im[2]];
  }
  // Sayı ve birim ("0 soru", "1 sa 40 dk", "12 kelime"): birimler tekil ya da çoğul İngilizceye.
  if (out === undefined && /^\d/.test(key)) {
    const body = key.replace(/\.$/, '');
    const pairs = [...body.matchAll(/(\d+(?:[.,]\d+)?)\s+([A-Za-zçğıöşüÇĞİÖŞÜ]+)/g)];
    if (pairs.length && pairs.map((p) => p[0]).join(' ') === body.replace(/\s+/g, ' ') && pairs.every((p) => i18nPack().units[p[2]])) {
      out = pairs.map((p) => { const u = i18nPack().units[p[2]]; return `${p[1]} ${i18nPack().one(parseFloat(p[1].replace(',', '.'))) ? u[0] : u[1]}`; }).join(' ') + (key.endsWith('.') ? '.' : '');
    }
  }
  // Sonda sayı ("Saç rengi 3", "Göz 2"): önü çevrilir, sayı yerinde kalır.
  if (out === undefined && looksTurkish(key) && /^(.*\S) (\d+)$/.test(key) && depth < 3) {
    const [, head, num] = /^(.*\S) (\d+)$/.exec(key);
    const tr = t(head, depth + 1);
    if (tr !== head) out = `${tr} ${num}`;
  }
  // Baştaki simge ya da ok ("→ ", "🎤 ") ve sondaki nokta: onlarsız aranır, sonra geri eklenir.
  if (out === undefined && looksTurkish(key) && depth < 3) {
    const pm = /^([^A-Za-zÇĞİÖŞÜçğıöşüâîû0-9"“'(]*)([\s\S]*?)([.!?…:]*)$/.exec(key);
    if (pm && (pm[1] || pm[3]) && pm[2]) {
      const inner = t(pm[2], depth + 1);
      if (inner !== pm[2] && !looksTurkish(inner)) out = pm[1] + inner + pm[3]; // yarım kalan çeviri kabul edilmez
    }
  }
  // Arka arkaya eklenmiş cümleler: en uzun çevrilebilen cümle dizisi aranır (iki şablonun birleştiği paragraflar).
  // Yalnızca en üst düzeyde ve en çok 12 cümlede (iç içe denemeler uzun paragraflarda sayfayı kilitliyordu).
  if (out === undefined && looksTurkish(key) && depth === 0 && /[.!?] \S/.test(key)) {
    const sent = key.split(/(?<=[.!?…]) (?=\S)/);
    if (sent.length > 1 && sent.length <= 12) {
      const res = [];
      let ok = true;
      for (let i = 0; i < sent.length;) {
        let j = sent.length, got = null;
        for (; j > i; j--) {
          const chunk = sent.slice(i, j).join(' ');
          const tr = t(chunk, depth + 1);
          // Birden çok cümlelik parça yalnızca tamamen çevrildiyse alınır; tek cümle kısmen de olsa alınır.
          if (!looksTurkish(chunk) || (tr !== chunk && (j === i + 1 || !looksTurkish(tr)))) { got = tr; break; }
        }
        if (got === null) { ok = false; break; }
        res.push(got);
        i = j;
      }
      if (ok) out = res.join(' ');
    }
  }
  // Parçalardan kurulmuş yazı ("İyi günler, Ali", "Mola: bir şaka", liste, iki satır): ayırıcılardan bölünür, parçalar
  // çevrilir; " ve " " and " olur.
  if (out === undefined && looksTurkish(key) && depth < 3) {
    const parts = key.split(/(\n| · |: |, | — | – | ve |\. |; )/);
    if (parts.length > 1) {
      const done = parts.map((p, i) => (i % 2 ? (p === ' ve ' ? i18nPack().and : LANG === 'fr' && /^[:;] $/.test(p) && !/\s$/.test(parts[i - 1]) ? '\u00a0' + p : p) : t(p, depth + 1)));
      if (done.some((p, i) => p !== parts[i])) out = done.join('');
    }
  }
  if (out === undefined) {
    if (looksTurkish(key) && !depth) I18N.miss.add(key);
    return s;
  }
  if (!depth && looksTurkish(out)) I18N.miss.add(key); // kalıp ya da parçalar çevrildi ama içinde Türkçe kaldı
  return m[1] + out + m[3];
}

// İngilizcesi hazır yazının (trEn, typing.js) Fransızcası: sözlükte İngilizce yazı da anahtardır ("Kick!", "Lesson {0} · {1}").
// " · " ile dizilmiş parçalar tek tek çevrilir.
function tFromEn(text) {
  if (!I18N.dict) return text;
  const s = String(text), hit = I18N.dict[s];
  if (hit !== undefined) return hit;
  for (const p of I18N.patterns) {
    const r = p.re.exec(s);
    if (!r || !i18nFits(p, r)) continue;
    const groups = [];
    p.order.forEach((idx, k) => { groups[idx] = r[k + 1]; });
    return i18nFill(p.out, groups, (g) => (/^[\d+.,]+$/.test(g) ? g : tFromEn(g)));
  }
  return s.includes(' · ') ? s.split(' · ').map(tFromEn).join(' · ') : s;
}

const I18N_ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];
// Çevirinin yazdığı yazı bir daha çevrilmez: düğüm ve yazdığımız değer saklanır. Yoksa içinde Türkçe parça kalan bir
// çeviri, gözlemci tarafından yeni yazı sanılıp sonsuza dek yeniden çevriliyordu (sayfa kilitleniyordu, 2026-11-10).
const I18N_DONE = new WeakMap();
function i18nSetText(node, v) {
  if (I18N_DONE.get(node) === v) return;
  const n = t(v);
  I18N_DONE.set(node, n);
  if (n !== v) node.nodeValue = n;
}
function i18nSetAttr(el, a, v) {
  const key = 'a:' + a, seen = I18N_DONE.get(el) || {};
  if (seen[key] === v) return;
  const n = t(v);
  seen[key] = n;
  I18N_DONE.set(el, seen);
  if (n !== v) el.setAttribute(a, n);
}
// Soru metni ve şıklar çevrilmez: Fransızca "son" (onun) ya da İngilizce "son" (oğul) şıkkı Türkçe "son" sanılıp
// değişiyordu (2026-12-24). Soru kökündeki Dinle düğmesi, "Bunu birlikte bakalım" ve "← seçimin" notu arayüzdür, çevrilir.
// .own-text: insanın yazdığı mesaj; o da çevrilmez.
const I18N_QUESTION = '.own-text, .stem, .choice:not(.help) > span, .opt > span:not(.muted)';
function i18nIsQuestion(el) {
  const q = el.closest(I18N_QUESTION);
  return !!q && !el.closest('.step-say');
}
function i18nNode(node) {
  if (node.nodeType === 3) {
    const el = node.parentElement;
    if (el && (el.closest('[translate="no"], script, style') || i18nIsQuestion(el))) return;
    i18nSetText(node, node.nodeValue);
    return;
  }
  if (node.nodeType !== 1 || node.closest('[translate="no"]')) return;
  const walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  for (let x = walk.nextNode(); x; x = walk.nextNode()) i18nNode(x);
  for (const el of [node, ...node.querySelectorAll('[placeholder],[aria-label],[title],[alt]')]) {
    for (const a of I18N_ATTRS) {
      const v = el.getAttribute?.(a);
      if (v) i18nSetAttr(el, a, v);
    }
  }
}

function i18nWatch() {
  if (I18N.observer) return;
  I18N.observer = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'childList') r.addedNodes.forEach(i18nNode);
      else if (r.type === 'characterData') i18nNode(r.target);
      else if (r.type === 'attributes') {
        const v = r.target.getAttribute(r.attributeName);
        if (v) i18nSetAttr(r.target, r.attributeName, v);
      }
    }
  });
  I18N.observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: I18N_ATTRS });
  i18nNode(document.body);
  document.title = t(document.title);
}

// Sözlüğü bir kez yükler (aynı anda gelen istekler aynı yüklemeyi bekler); yükleme düşerse bir kez daha dener. Zayıf
// bağlantıda ya da sunucu bağlantıyı kesince sözlüksüz kalınmasın.
function i18nLoad(lang = LANG) {
  if (I18N.dict && I18N.lang === lang) return Promise.resolve();
  if (I18N.loading?.lang === lang) return I18N.loading.job;
  const pack = I18N_LANGS[lang];
  const v = ([...document.scripts].find((s) => /i18n.js/.test(s.src))?.src || '').split('?v=')[1] || '';
  const once = (n) => new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = pack.file + (v ? '?v=' + v : '') + (n ? '&r=' + n : '');
    s.onload = () => (window[pack.dict] ? resolve() : reject(new Error('empty')));
    s.onerror = () => { s.remove(); reject(new Error(lang === 'fr' ? 'Le fichier de langue n’a pas pu être chargé. Vérifiez la connexion, puis rechargez la page.'
      : 'Language file could not be loaded. Check your connection and reload.')); };
    document.head.append(s);
  });
  const job = once(0).catch(() => once(1)).then(() => {
    if (LANG !== lang) return; // beklerken başka dile geçildi
    I18N.lang = lang;
    I18N.dict = window[pack.dict] || {};
    I18N.content = window[pack.content] || {};
    I18N.words = new Set((window[pack.dict + '_TR'] || '').split(' '));
    I18N.patterns = i18nPatterns(I18N.dict);
    I18N.cache.clear();
    if (I18N.observer) i18nNode(document.body); // sözlük gelmeden çizilen her şey şimdi çevrilir
    document.title = t(document.title);
  }).catch((e) => { I18N.loading = null; throw e; });
  I18N.loading = { lang, job };
  return job;
}

// Dili ayarlar. Çeviri dilinden Türkçeye ya da başka bir çeviri diline geçişte sayfa yenilenir (ekrandaki yazılar zaten
// çevrilmiş olabilir). Çeviri dilinde sözlük yüklenene kadar beklenir (ilk sayfa Türkçe çizilmesin).
async function setLang(lang) {
  lang = I18N_LANGS[lang] ? lang : 'tr';
  try { localStorage.setItem('defter.lang', lang); } catch (e) { /* önemli değil */ }
  if (lang !== LANG && LANG !== 'tr') {
    location.reload();
    return new Promise(() => {});
  }
  if (lang === 'tr') return;
  LANG = lang;
  LOCALE = I18N_LANGS[lang].locale;
  document.documentElement.lang = lang;
  await i18nLoad();
  i18nWatch();
}
// Profilden dil: ABD müfredatındaki hesap (öğrenci, veli, öğretmen) İngilizce, Fransa müfredatındaki Fransızca görür.
const langForProfile = (p) => (isUsCurriculum(p) ? 'en' : isFrCurriculum(p) ? 'fr' : 'tr');
// İçerik (şakalar, şiirler, selamlar): çeviri dilinde o dilin kendi içeriği, yoksa Türkçesi.
const i18nContent = (name, fallback) => (LANG !== 'tr' && I18N.content?.[name]) || fallback;

// Yerel diyaloglar da çevrilsin.
for (const fn of ['confirm', 'alert', 'prompt']) {
  const orig = window[fn].bind(window);
  window[fn] = (msg, ...rest) => orig(t(msg), ...rest);
}

// Açılışta: daha önce seçilen dil, yoksa tarayıcının dili (Türkçe, Fransızca, öbürlerinde İngilizce). Profil yüklenince kesinleşir.
(function i18nBoot() {
  let saved = null;
  try { saved = localStorage.getItem('defter.lang'); } catch (e) { /* önemli değil */ }
  const nav = navigator.language || 'tr', want = saved || (/^tr\b/i.test(nav) ? 'tr' : /^fr\b/i.test(nav) ? 'fr' : 'en');
  if (I18N_LANGS[want]) {
    LANG = want; LOCALE = I18N_LANGS[want].locale; document.documentElement.lang = want;
    I18N.ready = i18nLoad().then(() => { if (document.body) i18nWatch(); else document.addEventListener('DOMContentLoaded', i18nWatch); }).catch(() => { /* setLang yeniden dener */ });
  } else I18N.ready = Promise.resolve();
})();
