// Konu anlatımı dosyalarının biçim denetimi (job/KONU-ANLATIMI.md). Kullanım:
//   node tools/lesson-check.mjs .work/anlatim/<topic_id>.json [başka dosyalar…]
// Her dosya tek anlatım (nesne) ya da anlatım dizisi olabilir. Hata yoksa "ok" yazar; varsa hataları yazar ve 1 ile çıkar.
// Yalnızca biçime bakar (sayılar, uzunluklar, türler); içeriğin doğruluğu ayrıca okunarak denetlenir.
import fs from 'node:fs';

// Çizim kodu (docs/steps.js, saf kısım): şekildeki her yazının çizimde kesilmeden çıktığına bakmak için.
const stepsSrc = fs.readFileSync(new URL('../docs/steps.js', import.meta.url), 'utf8');
const { stepFigure } = new Function(stepsSrc.slice(stepsSrc.indexOf('/* Adımlar: saf kısım'), stepsSrc.indexOf('/* Adımlar: ekran */')) + '\nreturn { stepFigure };')();
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Şekildeki yazılardan çizimde tam çıkmayanlar (kod uzun yazıyı keser: "50 + 50 = 100" → "50 + 50 = 10").
export function figCut(fig) {
  const html = stepFigure(fig, true), out = [];
  if (!html) return ['şekil çizilemiyor'];
  const walk = (v, k) => {
    if (typeof v === 'string') { if (k !== 'type' && k !== 'alt' && k !== 'kind' && v.trim() && !html.includes(esc(v))) out.push(v); }
    else if (Array.isArray(v)) v.forEach((x) => walk(x, k));
    else if (v && typeof v === 'object') for (const [kk, x] of Object.entries(v)) walk(x, kk);
  };
  if (fig.type !== 'mark') walk(fig, '');
  return out;
}

const FIGS = ['numberline', 'fraction', 'bars', 'grid', 'groups', 'shape', 'table', 'mark', 'pie', 'icons'];
const uniq = (vals) => new Set(vals.map((v) => String(v).trim().toLocaleLowerCase('tr'))).size === vals.length;
const strs = (arr, lo, hi, max) => Array.isArray(arr) && arr.length >= lo && arr.length <= hi
  && arr.every((v) => typeof v === 'string' && v.trim() && v.length <= max);

// Bir sorunun hataları. letters: o sınıfın şık harfleri; needNo: yanlışta ipucu ister (ön bilgi sorusunda istemez).
function askErrors(a, letters, needNo) {
  const e = [];
  if (!a || typeof a !== 'object') return ['soru nesne değil'];
  const kind = a.kind || 'choice';
  if (typeof a.q !== 'string' || !a.q.trim() || a.q.length > 200) e.push('soru boş ya da 200 harften uzun');
  if (kind === 'choice') {
    const keys = a.choices && typeof a.choices === 'object' ? Object.keys(a.choices).join('') : '';
    if (keys !== letters) e.push(`şıklar ${letters.split('').join(', ')} olmalı (${keys || 'yok'})`);
    else {
      const vals = Object.values(a.choices).map((v) => String(v).trim());
      if (vals.some((v) => !v || v.length > 70)) e.push('şık boş ya da 70 harften uzun');
      if (!uniq(vals)) e.push('iki şık aynı');
    }
    if (typeof a.answer !== 'string' || a.answer.length !== 1 || !letters.includes(a.answer)) e.push('cevap harfi geçersiz');
  } else if (kind === 'multi') {
    if (!strs(a.items, 4, 6, 24) || !uniq(a.items)) e.push('multi 4–6 farklı madde ister (en çok 24 harf)');
    else if (!Array.isArray(a.right) || a.right.length < 2 || a.right.length >= a.items.length || new Set(a.right).size !== a.right.length
      || a.right.some((x) => !Number.isInteger(x) || x < 0 || x >= a.items.length)) e.push('multi "right" geçersiz (en az 2, hepsi değil)');
  } else if (kind === 'sort') {
    if (!strs(a.buckets, 2, 3, 16) || !uniq(a.buckets)) e.push('sort 2–3 farklı kutu ister (en çok 16 harf)');
    else if (!Array.isArray(a.items) || a.items.length < 4 || a.items.length > 6
      || a.items.some((it) => !it || typeof it.t !== 'string' || !it.t.trim() || it.t.length > 24 || !Number.isInteger(it.b) || it.b < 0 || it.b >= a.buckets.length)
      || !uniq(a.items.map((it) => it.t))) e.push('sort 4–6 farklı madde ister ({t, b}; t en çok 24 harf)');
    else if (a.buckets.some((_, k) => !a.items.some((it) => it.b === k))) e.push('sort: her kutuya en az bir madde');
  } else if (kind === 'order') {
    if (!strs(a.items, 3, 5, 30) || !uniq(a.items)) e.push('order 3–5 farklı madde ister (en çok 30 harf)');
  } else if (kind === 'number') {
    if (!Number.isInteger(a.answer) || a.answer < 0 || a.answer > 100000) e.push('number cevabı 0–100000 arası tam sayı olmalı');
    if (a.unit != null && (typeof a.unit !== 'string' || a.unit.length > 8)) e.push('birim en çok 8 harf');
  } else e.push(`soru türü tanınmıyor (${kind})`);
  for (const k of needNo ? ['yes', 'no'] : ['yes']) if (typeof a[k] !== 'string' || !a[k].trim() || a[k].length > 200) e.push(`"${k}" boş ya da 200 harften uzun`);
  return e;
}

// topicIds verilirse (Set) ön bilgi sorularındaki topic_id'ler ona göre denetlenir.
export function lessonErrors(l, topicIds = null) {
  const e = [], add = (m) => e.push(m);
  if (!l || typeof l !== 'object') return ['anlatım nesne değil'];
  const id = String(l.topic_id || '');
  const m = /^g(\d+)\.([a-z]+)\./.exec(id);
  if (!m) add('topic_id "g<sınıf>.<ders>." ile başlamalı');
  const grade = m ? Number(m[1]) : 4, letters = grade <= 3 ? 'ABC' : 'ABCD', math = m?.[2] === 'matematik';
  if (typeof l.summary !== 'string' || !l.summary.trim() || l.summary.length > 160) add('summary boş ya da 160 harften uzun');
  if (typeof l.model !== 'string' || !l.model) add('model yok');
  if (l.written_by !== 'manual') add('written_by "manual" olmalı');

  const pre = Array.isArray(l.pre) ? l.pre : [];
  const [lo, hi] = math ? [2, 3] : [1, 2];
  if (pre.length < lo || pre.length > hi) add(`ön bilgi sorusu ${pre.length} (${lo}–${hi} olmalı)`);
  pre.forEach((p, i) => {
    const n = `ön bilgi ${i + 1}`;
    for (const x of askErrors(p?.ask, letters, false)) add(`${n}: ${x}`);
    if (typeof p?.brush !== 'string' || !p.brush.trim() || p.brush.length > 400) add(`${n}: "brush" boş ya da 400 harften uzun`);
    else if (/^(sorun değil|buradan başlayalım)/i.test(p.brush.trim())) add(`${n}: "brush" uygulamanın başlığını yineliyor ("Sorun değil, buradan başlayalım")`);
    if (p?.fig != null && (typeof p.fig !== 'object' || !FIGS.includes(p.fig.type))) add(`${n}: şekil türü tanınmıyor`);
    if (p?.fig && typeof p.fig === 'object' && FIGS.includes(p.fig.type)) for (const x of figCut(p.fig)) add(`${n}: şekildeki yazı çizimde kesiliyor ("${x}")`);
    if (math && grade <= 4 && p?.fig == null) add(`${n}: matematikte ön bilgi anlatımı şekil ister`);
    if (p?.topic_id != null) {
      if (typeof p.topic_id !== 'string' || p.topic_id === id) add(`${n}: topic_id geçersiz`);
      else if (topicIds && !topicIds.has(p.topic_id)) add(`${n}: topic_id konu listesinde yok (${p.topic_id})`);
    }
  });

  const cards = Array.isArray(l.cards) ? l.cards : [];
  if (cards.length < 7 || cards.length > 10) add(`kart sayısı ${cards.length} (7–10 olmalı)`);
  const asks = [], kinds = [], letterUsed = [];
  cards.forEach((c, i) => {
    const n = `kart ${i + 1}`;
    if (!c || typeof c.text !== 'string' || !c.text.trim()) return add(`${n}: yazı yok`);
    if (c.text.length > 320) add(`${n}: yazı ${c.text.length} harf (en çok 320)`);
    if (/(^|[^\p{L}])(kolay|basit(?! kesir))(?!\p{L})/iu.test(c.text)) add(`${n}: "kolay/basit" geçiyor`);
    if (c.fig != null) {
      if (typeof c.fig !== 'object' || !FIGS.includes(c.fig.type)) add(`${n}: şekil türü tanınmıyor`);
      else if (c.fig.type === 'table') {
        const head = Array.isArray(c.fig.head) ? c.fig.head : [], rows = Array.isArray(c.fig.rows) ? c.fig.rows : [];
        if (head.length > 4 || rows.some((r) => !Array.isArray(r) || r.length > 4)) add(`${n}: tabloda en çok 4 sütun`);
        if (rows.length > 6) add(`${n}: tabloda en çok 6 satır`);
        if ([...head, ...rows.flat()].some((x) => String(x).length > 28)) add(`${n}: tablo hücresi 28 harften uzun`);
      }
    }
    if (c.fig && typeof c.fig === 'object' && FIGS.includes(c.fig.type)) for (const x of figCut(c.fig)) add(`${n}: şekildeki yazı çizimde kesiliyor ("${x}")`);
    if (c.ask != null) {
      asks.push(i);
      kinds.push(c.ask?.kind || 'choice');
      const errs = askErrors(c.ask, letters, true);
      for (const x of errs) add(`${n}: ${x}`);
      if (!errs.length && (c.ask.kind || 'choice') === 'choice') letterUsed.push(c.ask.answer);
    }
  });
  if (asks.length < 4 || asks.length > 5) add(`soru sayısı ${asks.length} (4–5 olmalı)`);
  if (new Set(kinds).size < 3) add('en az üç farklı soru türü olmalı');
  if (kinds.filter((k) => k === 'choice').length > 2) add('en çok iki şıklı soru');
  if (asks.length && asks[0] > 2) add('ilk soru en geç 3. kartta olmalı');
  if (cards.length >= 2 && !asks.includes(cards.length - 2)) add('sondan bir önceki kartta soru olmalı');
  if (letterUsed.length >= 2 && new Set(letterUsed).size === 1) add('şıklı soruların doğru cevabı hep aynı harf');
  // Görsellik (ilkokul): matematikte en az 4 kartta çizim (tablo ve işaretli metin sayılmaz), öbür derslerde en az 3 şekil.
  if (grade <= 4) {
    const figs = cards.filter((c) => c?.fig && FIGS.includes(c.fig.type)).map((c) => c.fig);
    const drawn = figs.filter((f) => !['table', 'mark'].includes(f.type)).length;
    if (math && drawn < 4) add(`çizimli kart ${drawn} (matematikte en az 4; tablo sayılmaz)`);
    if (!math && figs.length < 3) add(`şekilli kart ${figs.length} (en az 3 olmalı)`);
    const keys = figs.map((f) => JSON.stringify(f));
    if (new Set(keys).size !== keys.length) add('aynı şekil iki kartta');
  }
  // Kısa yol: ayrıntı kartları (extra) atlanınca kalan kartlar.
  if (cards.some((c) => c && c.extra != null && c.extra !== true)) add('"extra" yalnızca true olabilir (ana kartta yazılmaz)');
  const extras = cards.filter((c) => c?.extra === true).length;
  if (extras < 2 || extras > 4) add(`ayrıntı kartı ${extras} (2–4 olmalı)`);
  if (cards[0]?.extra === true || cards[cards.length - 1]?.extra === true) add('ilk ve son kart ayrıntı kartı olamaz');
  const coreAsks = cards.filter((c) => c?.ask && c.extra !== true).map((c) => c.ask.kind || 'choice');
  if (coreAsks.length < 3) add(`kısa yolda soru ${coreAsks.length} (en az 3 olmalı)`);
  if (new Set(coreAsks).size < 2) add('kısa yolda en az iki farklı soru türü olmalı');
  return e;
}

if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('tools/lesson-check.mjs')) {
  let bad = 0, count = 0, topicIds = null;
  const args = process.argv.slice(2);
  // --topics <dosya>: konu listesi (id alanlı dizi); ön bilgi sorularının topic_id'leri buna göre denetlenir.
  const ti = args.indexOf('--topics');
  if (ti >= 0) { topicIds = new Set(JSON.parse(fs.readFileSync(args[ti + 1], 'utf8')).map((t) => t.id)); args.splice(ti, 2); }
  for (const file of args) {
    let data;
    try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) { console.log(`${file}: okunamadı (${err.message})`); bad++; continue; }
    for (const l of Array.isArray(data) ? data : [data]) {
      count++;
      const errs = lessonErrors(l, topicIds);
      if (errs.length) { bad++; console.log(`${file} [${l?.topic_id || '?'}]:\n  - ${errs.join('\n  - ')}`); }
    }
  }
  if (!count && !bad) { console.log('dosya verilmedi'); process.exit(1); }
  console.log(bad ? `${bad} hatalı` : `ok (${count} anlatım)`);
  process.exit(bad ? 1 : 0);
}
