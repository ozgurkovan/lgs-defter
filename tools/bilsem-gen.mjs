// BİLSEM alıştırma soruları üreticisi (velinin isteği, 2026-12-07: "Bilsem alıştırma bölümü… benzerlerini yapalım yine,
// diğer çocuklar da kullanabilsin"). Bütün sorular burada kuraldan üretilir: gerçek sınav sorusu ya da yayın sorusu yoktur.
// Doğru cevap kuralın kendisinden hesaplanır; şekilli sorularda şekil SVG olarak çizilir ve 'questions' kovasına yüklenir.
//   node tools/bilsem-gen.mjs --sample <klasör> [--grade 3]        her konudan birkaç örnek + onizleme.html (yükleme yok)
//   node tools/bilsem-gen.mjs --grade 3 --count 250 [--topic kup-sayma] --upload
//   node tools/bilsem-gen.mjs --grade 3 --hard --count 150 --upload     zor seviye (yalnızca 3. sınıf; ayrı sayılır)
// Yeniden çalıştırılabilir: her sorunun kimliği source_note'ta durur ("bilsem-gen:<anahtar>"); var olan yeniden yazılmaz.
// Hiçbir şeyi silmez, değiştirmez.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i < 0 ? d : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
const GRADE = +opt('grade', 3);
const COUNT = +opt('count', 250);
const ONLY = opt('topic', null);
const SAMPLE = opt('sample', null);
const UPLOAD = !!opt('upload', false);
const MODEL = process.env.QUESTION_MODEL || 'claude-fable-5-2';
const K = GRADE <= 2 ? 3 : 4; // şık sayısı: 1-2. sınıf A-C, 3. sınıf A-D
const LETTERS = 'ABCD'.slice(0, K).split('');

// ---------------------------------------------------------------- rastgele (tohumlu: aynı komut aynı soruları üretir)
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let R = rng(1);
const int = (a, b) => a + Math.floor(R() * (b - a + 1));
const pick = (arr) => arr[Math.floor(R() * arr.length)];
const shuffle = (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const sample = (arr, n) => shuffle(arr).slice(0, n);

// ---------------------------------------------------------------- çizim
const COLORS = { kırmızı: '#e5484d', mavi: '#3b82f6', yeşil: '#2e9e5b', sarı: '#f5c518', mor: '#8e4ec6', turuncu: '#f08c2e' };
const CN = Object.keys(COLORS);
const SHAPES = ['daire', 'kare', 'üçgen', 'yıldız', 'beşgen', 'altıgen', 'artı', 'baklava'];
const INK = '#1f2433';
const poly = (pts, fill, extra = '') => `<polygon points="${pts.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ')}" fill="${fill}" stroke="${INK}" stroke-width="2" stroke-linejoin="round" ${extra}/>`;
const ngon = (n, cx, cy, r, rot = -90) => Array.from({ length: n }, (_, i) => { const a = (rot + i * 360 / n) * Math.PI / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
function shape(kind, cx, cy, r, fill, rot = 0) {
  const tr = rot ? `transform="rotate(${rot} ${cx} ${cy})"` : '';
  switch (kind) {
    case 'daire': return `<circle cx="${cx}" cy="${cy}" r="${r * 0.9}" fill="${fill}" stroke="${INK}" stroke-width="2"/>`;
    case 'kare': return poly(ngon(4, cx, cy, r * 1.1, 45), fill, tr);
    case 'üçgen': return poly(ngon(3, cx, cy + r * 0.15, r * 1.1), fill, tr);
    case 'baklava': return poly([[cx, cy - r], [cx + r * 0.65, cy], [cx, cy + r], [cx - r * 0.65, cy]], fill, tr);
    case 'beşgen': return poly(ngon(5, cx, cy, r), fill, tr);
    case 'altıgen': return poly(ngon(6, cx, cy, r, 0), fill, tr);
    case 'yıldız': { const o = ngon(5, cx, cy, r * 1.05), i = ngon(5, cx, cy, r * 0.45, -54); return poly(o.flatMap((p, k) => [p, i[k]]), fill, tr); }
    case 'artı': { const a = r * 0.36, b = r; return poly([[cx - a, cy - b], [cx + a, cy - b], [cx + a, cy - a], [cx + b, cy - a], [cx + b, cy + a], [cx + a, cy + a], [cx + a, cy + b], [cx - a, cy + b], [cx - a, cy + a], [cx - b, cy + a], [cx - b, cy - a], [cx - a, cy - a]], fill, tr); }
    case 'ok': return poly([[cx, cy - r], [cx + r * 0.75, cy - r * 0.1], [cx + r * 0.3, cy - r * 0.1], [cx + r * 0.3, cy + r], [cx - r * 0.3, cy + r], [cx - r * 0.3, cy - r * 0.1], [cx - r * 0.75, cy - r * 0.1]], fill, tr);
    default: { const m = /^(\d+)gen$/.exec(kind); if (m) return poly(ngon(+m[1], cx, cy, r), fill, tr); throw new Error('şekil? ' + kind); }
  }
}
// Hücre: { k: şekil, c: renk adı, n: adet (1-4), s: boy (0.6 / 0.8 / 1), rot: derece }
const POS = { 1: [[0, 0]], 2: [[-0.45, 0], [0.45, 0]], 3: [[0, -0.42], [-0.45, 0.38], [0.45, 0.38]], 4: [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]] };
function cell(d, x, y, size) {
  const n = d.n || 1, cx = x + size / 2, cy = y + size / 2;
  const r = size * (n === 1 ? 0.3 : 0.17) * (d.s || 1);
  return POS[n].map(([dx, dy]) => shape(d.k, cx + dx * size * 0.42, cy + dy * size * 0.42, r, COLORS[d.c], d.rot || 0)).join('');
}
const cellSig = (d) => [d.k, d.c, d.n || 1, d.s || 1, ((d.rot || 0) % 360 + 360) % 360].join('|');
const box = (x, y, w, h, fill = '#ffffff', dash = false) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="${fill}" stroke="${INK}" stroke-width="2" ${dash ? 'stroke-dasharray="6 5"' : ''}/>`;
const text = (s, x, y, size = 22, weight = 700) => `<text x="${x}" y="${y}" font-family="Verdana, Arial, sans-serif" font-size="${size}" font-weight="${weight}" fill="${INK}" text-anchor="middle" dominant-baseline="middle">${s}</text>`;
const qmark = (x, y, size) => box(x, y, size, size, '#fff7d6', true) + text('?', x + size / 2, y + size / 2 + 2, size * 0.5);
const svgDoc = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#ffffff"/>${body}</svg>`;
// Şık satırı: her şık bir kutu, altında harfi. draw(i, x, y, size) kutunun içini çizer.
function optionRow(y, size, draw, w = 640) {
  const gap = (w - K * size) / (K + 1);
  return LETTERS.map((L, i) => { const x = gap + i * (size + gap); return box(x, y, size, size) + draw(i, x, y, size) + text(L, x + size / 2, y + size + 20, 22); }).join('');
}
// Kareli desen: m[r][c] = 0 (boş) ya da renk adı
function grid(m, x, y, size, frame = true) {
  const n = m.length, c = size / n;
  let s = '';
  for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) s += `<rect x="${x + q * c}" y="${y + r * c}" width="${c}" height="${c}" fill="${m[r][q] ? COLORS[m[r][q]] : '#ffffff'}" stroke="${INK}" stroke-width="1.5"/>`;
  return s + (frame ? `<rect x="${x}" y="${y}" width="${size}" height="${size}" fill="none" stroke="${INK}" stroke-width="3"/>` : '');
}
const rotCW = (m) => m[0].map((_, c) => m.map((row) => row[c]).reverse());
const flipH = (m) => m.map((row) => [...row].reverse());   // sağ-sol (ayna yanda)
const flipV = (m) => [...m].reverse();                      // üst-alt (ayna altta)
const sig = (m) => m.map((r) => r.map((v) => v || '.').join(',')).join('/');
const rots = (m) => { const a = [m]; for (let i = 0; i < 3; i++) a.push(rotCW(a[i])); return a; };
// Hiçbir simetrisi olmayan desen: 4 dönüş ve aynaları (8 görünüş) birbirinden farklı.
function chiralGrid(n, colors) {
  for (;;) {
    const m = Array.from({ length: n }, () => Array.from({ length: n }, () => (R() < 0.42 ? pick(colors) : 0)));
    const filled = m.flat().filter(Boolean).length;
    if (filled < Math.ceil(n * n * 0.3) || filled > Math.floor(n * n * 0.6)) continue;
    const all = [...rots(m), ...rots(flipH(m))].map(sig);
    if (new Set(all).size === 8) return m;
  }
}
// Şekilli şıklar: doğru + yanlışlar karıştırılır. Döner: { order, answer }
function mixOptions(correct, wrongs, sigFn) {
  const seen = new Set([sigFn(correct)]), ws = [];
  for (const w of wrongs) { const s = sigFn(w); if (!seen.has(s)) { seen.add(s); ws.push(w); } if (ws.length === K - 1) break; }
  if (ws.length < K - 1) return null;
  const order = shuffle([correct, ...ws]);
  return { order, answer: LETTERS[order.indexOf(correct)] };
}
const figChoices = () => Object.fromEntries(LETTERS.map((L) => [L, `${L} şekli`]));
// Sayı şıkları: küçükten büyüğe, doğru cevap rastgele sırada. step: şıklar arası fark.
function numChoices(ans, step = 1, min = 0) {
  let pos = int(0, K - 1);
  while (ans - pos * step < min) pos--;
  const vals = LETTERS.map((_, i) => ans + (i - pos) * step);
  return { choices: Object.fromEntries(LETTERS.map((L, i) => [L, String(vals[i])])), answer: LETTERS[pos] };
}
// Yazı şıkları: doğru + yanlışlar (tekrarsız), karışık.
function textChoices(correct, wrongs) {
  const ws = [...new Set(wrongs.filter((w) => w !== correct))].slice(0, K - 1);
  if (ws.length < K - 1) return null;
  const order = shuffle([correct, ...ws]);
  return { choices: Object.fromEntries(LETTERS.map((L, i) => [L, order[i]])), answer: LETTERS[order.indexOf(correct)] };
}

// ---------------------------------------------------------------- konular
const G = {};
const easy = GRADE <= 1, mid = GRADE === 2;

// 1. Şekil örüntüleri
G['sekil-oruntusu'] = () => {
  const type = pick(easy ? ['tekrar', 'tekrar', 'adet'] : mid ? ['tekrar', 'adet', 'ok', 'iki'] : ['tekrar', 'adet', 'ok', 'iki', 'iki', 'buyume']);
  const len = 6; let seq, rule, wrongs;
  const ks = sample(SHAPES, 4), cs = sample(CN, 4);
  if (type === 'tekrar') {
    const pat = pick(easy ? [[0, 1], [0, 1, 2]] : [[0, 1, 2], [0, 0, 1], [0, 1, 1], [0, 1, 0, 2], [0, 1, 2, 2]]);
    const byColor = R() < 0.4;
    const unit = (i) => (byColor ? { k: ks[0], c: cs[pat[i % pat.length]] } : { k: ks[pat[i % pat.length]], c: cs[0] });
    seq = Array.from({ length: len }, (_, i) => unit(i));
    rule = `Dizi ${pat.length} şekilde bir tekrar ediyor.`;
    wrongs = shuffle([0, 1, 2, 3].map((j) => (byColor ? { k: ks[0], c: cs[j] } : { k: ks[j], c: cs[0] })));
  } else if (type === 'adet') {
    const pat = pick([[1, 2, 3], [1, 2, 3, 4], [1, 2], [3, 2, 1], [1, 3, 2], [2, 4]]);
    seq = Array.from({ length: len }, (_, i) => ({ k: ks[0], c: cs[0], n: pat[i % pat.length] }));
    rule = `Şekillerin sayısı ${pat.join(', ')} diye tekrar ediyor.`;
    wrongs = shuffle([1, 2, 3, 4].map((n) => ({ k: ks[0], c: cs[0], n })));
  } else if (type === 'ok') {
    const step = pick([90, 90, 45, -90, -45, 180]), start = pick([0, 90, 180, 270]);
    seq = Array.from({ length: len }, (_, i) => ({ k: 'ok', c: cs[0], rot: start + i * step }));
    rule = `Ok her adımda ${step > 0 ? 'saat yönünde' : 'saat yönünün tersine'} ${Math.abs(step) === 90 ? 'çeyrek tur' : Math.abs(step) === 45 ? 'yarım çeyrek tur' : 'yarım tur'} dönüyor.`;
    wrongs = shuffle([0, 45, 90, 135, 180, 225, 270, 315].map((rot) => ({ k: 'ok', c: cs[0], rot })));
  } else if (type === 'iki') {
    const pk = pick([2, 3]), pc = pk === 2 ? 3 : 2; // şekil ve renk ayrı ayrı tekrar eder
    seq = Array.from({ length: len }, (_, i) => ({ k: ks[i % pk], c: cs[i % pc] }));
    rule = `Şekiller ${pk}'de bir, renkler ${pc}'te bir tekrar ediyor; ikisine ayrı ayrı bak.`.replace("3'de", "3'te").replace("2'te", "2'de");
    wrongs = shuffle([0, 1, 2].flatMap((a) => [0, 1, 2].map((b) => ({ k: ks[a], c: cs[b] }))));
  } else {
    const pat = pick([[0.5, 0.75, 1], [1, 0.75, 0.5], [0.5, 1]]);
    seq = Array.from({ length: len }, (_, i) => ({ k: ks[i % 2], c: cs[0], s: pat[i % pat.length] }));
    rule = 'Hem şeklin kendisi hem de boyu bir kurala göre değişiyor; ikisine ayrı ayrı bak.';
    wrongs = shuffle([0, 1].flatMap((a) => [0.5, 0.75, 1].map((s) => ({ k: ks[a], c: cs[0], s }))));
  }
  const hole = !easy && R() < 0.3 ? int(2, len - 2) : len - 1; // bazen aradaki şekil sorulur
  const correct = seq[hole];
  const mix = mixOptions(correct, wrongs, cellSig); if (!mix) return null;
  const S = 84, gap = 14, x0 = (640 - len * S - (len - 1) * gap) / 2;
  const body = seq.map((d, i) => { const x = x0 + i * (S + gap); return i === hole ? qmark(x, 20, S) : box(x, 20, S, S) + cell(d, x, 20, S); }).join('')
    + optionRow(150, 100, (i, x, y, s) => cell(mix.order[i], x, y, s));
  return { key: seq.map(cellSig).join(';') + '#' + hole, styles: ['gorsel'], svg: svgDoc(640, 290, body),
    stem: 'Şekiller bir kurala göre dizilmiştir. Soru işaretinin yerine hangi şekil gelmelidir?', choices: figChoices(), answer: mix.answer,
    hint: 'Baştan başla: şekil, renk, sayı ya da yön kaç adımda bir yeniden başlıyor?',
    solution: `${rule} Kural sürdürülünce soru işaretinin yerine ${mix.answer} şekli gelir.` };
};

// 2. Şekil matrisleri (3×3)
G.matris = () => {
  const attrs = shuffle(easy ? ['k', 'c'] : ['k', 'c', 'n', 's']).slice(0, 2);
  const vals = { k: sample(SHAPES, 3), c: sample(CN, 3), n: shuffle([1, 2, 3]), s: [0.5, 0.75, 1] };
  const base = { k: pick(SHAPES), c: pick(CN) };
  const at = (r, c) => ({ ...base, [attrs[0]]: vals[attrs[0]][r], [attrs[1]]: vals[attrs[1]][c] });
  const hr = easy ? 2 : int(0, 2), hc = easy ? 2 : int(0, 2);
  const correct = at(hr, hc);
  const wrongs = shuffle([0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => at(r, c))).filter((d) => cellSig(d) !== cellSig(correct)));
  // En yakın çeldiriciler (aynı satır ya da sütun) öne
  wrongs.sort((a, b) => (cellSig(a).split('|').filter((v, i) => v !== cellSig(correct).split('|')[i]).length) - (cellSig(b).split('|').filter((v, i) => v !== cellSig(correct).split('|')[i]).length));
  const mix = mixOptions(correct, wrongs, cellSig); if (!mix) return null;
  const S = 78, x0 = (640 - 3 * S) / 2;
  let body = '';
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) { const x = x0 + c * S, y = 14 + r * S; body += r === hr && c === hc ? qmark(x + 3, y + 3, S - 6) : box(x + 3, y + 3, S - 6, S - 6) + cell(at(r, c), x, y, S); }
  body += optionRow(270, 96, (i, x, y, s) => cell(mix.order[i], x, y, s));
  const nm = { k: 'şekil', c: 'renk', n: 'şekil sayısı', s: 'şeklin boyu' };
  return { key: [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => cellSig(at(r, c)))).join(';') + '#' + hr + hc, styles: ['gorsel', 'tablo'], svg: svgDoc(640, 406, body),
    stem: 'Tablodaki şekiller satırlarda ve sütunlarda bir kurala göre yerleştirilmiştir. Soru işaretinin yerine hangi şekil gelmelidir?', choices: figChoices(), answer: mix.answer,
    hint: 'Önce bir satıra soldan sağa, sonra bir sütuna yukarıdan aşağıya bak: ne aynı kalıyor, ne değişiyor?',
    solution: `Yukarıdan aşağıya inerken ${nm[attrs[0]]}, soldan sağa giderken ${nm[attrs[1]]} değişiyor. Eksik kutunun satırına ve sütununa uyan şekil ${mix.answer} şeklidir.` };
};

// 3. Döndürme
G.dondurme = () => {
  const n = easy ? 2 : 3, m = chiralGrid(n === 2 ? 3 : n, sample(CN, easy ? 1 : 2));
  const [r0, r90, r180, r270] = rots(m);
  const ask = pick(easy ? ['sağ'] : mid ? ['sağ', 'sol'] : ['sağ', 'sol', 'yarım']);
  const correct = { sağ: r90, sol: r270, yarım: r180 }[ask];
  const wrongs = shuffle([r0, r90, r180, r270, flipH(m), flipV(m), rotCW(flipH(m))].filter((x) => x !== correct));
  const mix = mixOptions(correct, wrongs, sig); if (!mix) return null;
  const phrase = { sağ: 'saat yönünde çeyrek tur', sol: 'saat yönünün tersine çeyrek tur', yarım: 'yarım tur' }[ask];
  const body = grid(m, 270, 14, 100) + optionRow(150, 100, (i, x, y, s) => grid(mix.order[i], x + 8, y + 8, s - 16));
  return { key: sig(m) + '#' + ask, styles: ['gorsel'], svg: svgDoc(640, 290, body),
    stem: `Üstteki kareli şekil ${phrase} döndürülüyor. Döndürülmüş hâli hangisidir?`, choices: figChoices(), answer: mix.answer,
    hint: 'Bir boyalı kareyi seç ve dönünce nereye gideceğini düşün. Kâğıdı çevirir gibi çevir; ters yüz etme.',
    solution: `Şekil ${phrase} dönünce ${ask === 'yarım' ? 'üstteki kareler alta, soldakiler sağa' : ask === 'sağ' ? 'üst kenardaki kareler sağ kenara' : 'üst kenardaki kareler sol kenara'} gelir. Buna uyan şekil ${mix.answer} şeklidir; öbürleri başka yöne dönmüş ya da ayna görüntüsüdür.` };
};

// 4. Ayna görüntüsü
G.ayna = () => {
  const m = chiralGrid(easy ? 3 : 4, sample(CN, easy ? 1 : 2));
  const side = easy ? 'yan' : pick(['yan', 'yan', 'alt']);
  const correct = side === 'yan' ? flipH(m) : flipV(m);
  const wrongs = shuffle([m, side === 'yan' ? flipV(m) : flipH(m), rotCW(rotCW(m)), rotCW(m), rotCW(rotCW(rotCW(m)))]);
  const mix = mixOptions(correct, wrongs, sig); if (!mix) return null;
  const top = side === 'yan'
    ? grid(m, 200, 14, 104) + `<line x1="320" y1="6" x2="320" y2="126" stroke="${INK}" stroke-width="3" stroke-dasharray="8 6"/>` + qmark(336, 14, 104) + text('ayna', 320, 138, 13, 400)
    : grid(m, 268, 6, 104) + `<line x1="250" y1="120" x2="390" y2="120" stroke="${INK}" stroke-width="3" stroke-dasharray="8 6"/>` + text('ayna', 420, 120, 13, 400);
  const oy = side === 'yan' ? 160 : 140;
  const body = top + optionRow(oy, 104, (i, x, y, s) => grid(mix.order[i], x + 8, y + 8, s - 16));
  return { key: sig(m) + '#' + side, styles: ['gorsel'], svg: svgDoc(640, oy + 144, body),
    stem: side === 'yan' ? 'Kareli şeklin sağına bir ayna konuyor (kesikli çizgi). Aynadaki görüntüsü hangisidir?' : 'Kareli şeklin altına bir ayna konuyor (kesikli çizgi). Aynadaki görüntüsü hangisidir?',
    choices: figChoices(), answer: mix.answer,
    hint: 'Aynaya en yakın kareler görüntüde de aynaya en yakın olur. Önce aynaya değen sıraya bak.',
    solution: side === 'yan' ? `Yandaki aynada sağ ile sol yer değiştirir, üst ile alt değişmez. Şeklin sağ kenarındaki kareler görüntüde sol kenara gelir: ${mix.answer} şekli.`
      : `Alttaki aynada üst ile alt yer değiştirir, sağ ile sol değişmez. Şeklin alt sırası görüntüde üst sıraya gelir: ${mix.answer} şekli.` };
};

// 5. Üst üste gelen şekiller
G['ust-uste'] = () => {
  const n = easy ? 2 : 3, col = pick(CN);
  const rnd = (p) => Array.from({ length: n }, () => Array.from({ length: n }, () => (R() < p ? col : 0)));
  const a = rnd(0.4), b = rnd(0.4);
  const cnt = (m) => m.flat().filter(Boolean).length;
  const op = GRADE >= 3 && R() < 0.35 ? 'ortak' : 'birlesim';
  const comb = (f) => a.map((row, r) => row.map((v, c) => (f(!!v, !!b[r][c]) ? col : 0)));
  const uni = comb((x, y) => x || y), inter = comb((x, y) => x && y), xor = comb((x, y) => x !== y);
  if (!cnt(a) || !cnt(b) || sig(a) === sig(b) || cnt(inter) === 0 || cnt(uni) === n * n || sig(uni) === sig(a) || sig(uni) === sig(b)) return null;
  const correct = op === 'ortak' ? inter : uni;
  const toggle = (m) => { const t = m.map((r) => [...r]); const r = int(0, n - 1), c = int(0, n - 1); t[r][c] = t[r][c] ? 0 : col; return t; };
  const wrongs = shuffle([a, b, op === 'ortak' ? uni : inter, xor, toggle(correct), toggle(correct), toggle(correct)].filter((w) => cnt(w) > 0));
  const mix = mixOptions(correct, wrongs, sig); if (!mix) return null;
  const body = grid(a, 180, 14, 100) + text(op === 'ortak' ? 've' : '+', 320, 64, 28) + grid(b, 360, 14, 100) + optionRow(150, 100, (i, x, y, s) => grid(mix.order[i], x + 8, y + 8, s - 16));
  return { key: sig(a) + '+' + sig(b) + '#' + op, styles: ['gorsel'], svg: svgDoc(640, 290, body),
    stem: op === 'ortak' ? 'Üstteki iki saydam kart üst üste konuyor. İki kartta da boyalı olan kareler hangi şıkta doğru gösterilmiştir?'
      : 'Üstteki iki saydam kart, döndürülmeden üst üste konuyor. Oluşan görüntü hangisidir?', choices: figChoices(), answer: mix.answer,
    hint: 'Kareleri tek tek gez: sol üstten başla, o kare birinci kartta mı boyalı, ikincide mi?',
    solution: op === 'ortak' ? `Yalnızca iki kartta da boyalı olan kareler sayılır; ${cnt(inter)} kare. Doğru görüntü ${mix.answer} şeklidir.`
      : `Kartlardan en az birinde boyalı olan her kare boyalı görünür; toplam ${cnt(uni)} kare. Doğru görüntü ${mix.answer} şeklidir.` };
};

// 6. Küp sayma: yükseklikler bakana doğru azalmaz biçimde değil, artmaz: her sütunun tepesi görünür, gizli küp sayısı bellidir.
G['kup-sayma'] = () => {
  const n = 3, maxH = easy ? 2 : mid ? 3 : 4;
  const h = Array.from({ length: n }, () => Array(n).fill(0));
  for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) {
    const lim = Math.min(x ? h[x - 1][y] : maxH, y ? h[x][y - 1] : maxH);
    h[x][y] = x === 0 && y === 0 ? int(Math.min(2, maxH), maxH) : int(Math.max(0, lim - 2), lim);
  }
  const total = h.flat().reduce((s, v) => s + v, 0);
  if (total < (easy ? 3 : 6) || total > 22) return null;
  const a = 26, ox = 320, oy = 30 + maxH * a; let cubes = '';
  const P = (x, y, z) => [ox + (x - y) * a, oy + (x + y) * a / 2 - z * a];
  const face = (pts, fill) => poly(pts, fill);
  const order = []; for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) for (let z = 0; z < h[x][y]; z++) order.push([x, y, z]);
  order.sort((p, q) => (p[0] + p[1]) - (q[0] + q[1]) || p[2] - q[2]);
  for (const [x, y, z] of order) {
    cubes += face([P(x, y, z + 1), P(x + 1, y, z + 1), P(x + 1, y + 1, z + 1), P(x, y + 1, z + 1)], '#ffe08a')
      + face([P(x, y + 1, z + 1), P(x + 1, y + 1, z + 1), P(x + 1, y + 1, z), P(x, y + 1, z)], '#f5b942')
      + face([P(x + 1, y, z + 1), P(x + 1, y + 1, z + 1), P(x + 1, y + 1, z), P(x + 1, y, z)], '#d9952b');
  }
  const H = oy + n * a + 20;
  const visible = order.filter(([x, y, z]) => z === h[x][y] - 1 || (x === n - 1 || h[x + 1][y] <= z) || (y === n - 1 || h[x][y + 1] <= z)).length;
  const nc = numChoices(total, 1, 1);
  return { key: h.map((r) => r.join('')).join('/'), styles: ['gorsel'], svg: svgDoc(640, H, cubes),
    stem: 'Eş küpler üst üste ve yan yana dizilerek şekildeki yapı kurulmuştur. Havada duran küp yoktur; arkada kalan her küpün altı da doludur. Yapıda toplam kaç küp vardır?',
    choices: nc.choices, answer: nc.answer,
    hint: 'Kule kule say: her kulenin en üstündeki küpe bak, altında kaç küp olduğunu ekle.',
    solution: `Kuleler arkadan öne doğru sayılır: ${h.map((r) => r.filter(Boolean).join(' + ')).filter(Boolean).join(' + ')} = ${total} küp.${visible < total ? ` Görünen küplerin arkasında ve altında ${total - visible} küp daha vardır.` : ''}` };
};

// 7. Farklı olanı bulma
G['farkli-sekil'] = () => {
  const type = easy ? 'kenar' : pick(['donme', 'donme', 'kenar']);
  if (type === 'donme') {
    const m = chiralGrid(3, [pick(CN)]);
    const rs = shuffle(rots(m)).slice(0, K - 1), odd = pick(rots(flipH(m)));
    const order = shuffle([...rs, odd]), answer = LETTERS[order.indexOf(odd)];
    const body = optionRow(16, 120, (i, x, y, s) => grid(order[i], x + 12, y + 12, s - 24));
    return { key: 'd' + order.map(sig).join(';'), styles: ['gorsel'], svg: svgDoc(640, 176, body),
      stem: `Şekillerden ${K - 1} tanesi aynı şeklin döndürülmüş hâlidir. Biri ise döndürmekle elde edilemez. Farklı olan hangisidir?`, choices: figChoices(), answer,
      hint: 'Bir şekli aklında çevir ve ötekilerin üstüne koymayı dene. Ayna görüntüsü, çevirmekle elde edilemez.',
      solution: `${LETTERS.filter((L) => L !== answer).join(', ')} şekilleri birbirinin döndürülmüş hâlidir. ${answer} şekli bunların ayna görüntüsüdür; ne kadar çevrilirse çevrilsin ötekilerle üst üste gelmez.` };
  }
  const n = int(easy ? 3 : 4, 6), oddN = n === 6 ? 5 : n === 3 ? 4 : n + pick([-1, 1]), cs = sample(CN, K);
  const items = shuffle([...Array(K - 1).fill(n), oddN].map((sides, i) => ({ sides, c: cs[i], rot: int(0, 11) * 15, odd: sides === oddN && i === K - 1 })));
  const answer = LETTERS[items.findIndex((d) => d.odd)];
  const body = optionRow(16, 120, (i, x, y, s) => shape(items[i].sides + 'gen', x + s / 2, y + s / 2, s * 0.38, COLORS[items[i].c], items[i].rot));
  return { key: 'k' + items.map((d) => [d.sides, d.c, d.rot].join('.')).join(';'), styles: ['gorsel'], svg: svgDoc(640, 176, body),
    stem: 'Şekillerin renkleri ve duruşları farklıdır. Buna rağmen biri, ötekilerden başka bir özelliğiyle ayrılır. Farklı olan hangisidir?', choices: figChoices(), answer,
    hint: 'Renge ve duruşa aldanma. Her şeklin kenarlarını tek tek say.',
    solution: `${LETTERS.filter((L) => L !== answer).join(', ')} şekillerinin ${n} kenarı vardır. ${answer} şeklinin ${oddN} kenarı vardır; farklı olan odur.` };
};

// 8. Görsel dikkat: karışık şekiller arasında isteneni sayma
G['gorsel-dikkat'] = () => {
  const cols = easy ? 4 : 6, rows = easy ? 3 : 4, tk = pick(SHAPES), tc = pick(CN);
  const want = int(easy ? 2 : 3, easy ? 4 : 7);
  const ok = sample(SHAPES.filter((k) => k !== tk), 2), oc = sample(CN.filter((c) => c !== tc), 2);
  const cells = Array(want).fill({ k: tk, c: tc });
  const decoys = [{ k: tk, c: oc[0] }, { k: tk, c: oc[1] }, { k: ok[0], c: tc }, { k: ok[1], c: tc }, { k: ok[0], c: oc[0] }, { k: ok[1], c: oc[1] }];
  while (cells.length < cols * rows - int(1, 3)) cells.push(cells.length - want < 4 ? decoys[cells.length - want] : pick(decoys));
  while (cells.length < cols * rows) cells.push(null);
  const lay = shuffle(cells), S = 640 / cols, sh = 84;
  const body = lay.map((d, i) => (d ? shape(d.k, (i % cols) * S + S / 2 + int(-10, 10), Math.floor(i / cols) * sh + sh / 2 + 6 + int(-8, 8), 24, COLORS[d.c], d.k === 'daire' ? 0 : pick([0, 0, 15, -15])) : '')).join('');
  const nc = numChoices(want, 1, 1);
  const kName = { daire: 'daire', kare: 'kare', üçgen: 'üçgen', yıldız: 'yıldız', beşgen: 'beşgen', altıgen: 'altıgen', artı: 'artı işareti', baklava: 'baklava dilimi' }[tk];
  return { key: lay.map((d) => (d ? d.k[0] + d.k[1] + d.c[0] + d.c[1] : '-')).join(''), styles: ['gorsel'], svg: svgDoc(640, rows * sh + 12, body),
    stem: `Şekilde kaç tane ${tc} ${kName} vardır?`, choices: nc.choices, answer: nc.answer,
    hint: 'Satır satır, soldan sağa tara. Hem rengi hem şekli tutanları say; yalnızca rengi ya da yalnızca şekli tutanlar sayılmaz.',
    solution: `Satır satır sayılınca ${want} tane ${tc} ${kName} bulunur. Aynı renkteki başka şekiller ve başka renkteki ${kName} şekilleri sayılmaz.` };
};

// 9. Sayı örüntüleri
G['sayi-oruntusu'] = () => {
  const type = pick(easy ? ['art', 'art', 'azal'] : mid ? ['art', 'azal', 'iki', 'buyu'] : ['art', 'azal', 'iki', 'buyu', 'kat', 'ikili', 'ara']);
  let seq, rule, len = 5, hole = null;
  if (type === 'art' || type === 'ara') { const k = int(2, easy ? 5 : 12), s = int(1, easy ? 10 : 60); seq = (i) => s + i * k; rule = `Sayılar ${er(k)} artıyor.`; if (type === 'ara') hole = int(1, 3); }
  else if (type === 'azal') { const k = int(2, easy ? 5 : 11), s = int(k * 6, k * 6 + (easy ? 10 : 60)); seq = (i) => s - i * k; rule = `Sayılar ${er(k)} azalıyor.`; }
  else if (type === 'iki') { const a = int(1, 5), b = int(1, 6); if (a === b) return null; const s = int(1, 20); seq = (i) => s + Math.ceil(i / 2) * a + Math.floor(i / 2) * b; rule = `Sayılar sırayla ${a} ve ${b} artıyor.`; len = 6; }
  else if (type === 'buyu') { const d = pick([1, 2, 3]), s = int(1, 15); seq = (i) => s + d * i * (i + 1) / 2; rule = `Artış her adımda ${d} büyüyor: +${d}, +${2 * d}, +${3 * d}…`; }
  else if (type === 'kat') { const s = int(1, 6), k = pick([2, 2, 3]); seq = (i) => s * k ** i; rule = `Her sayı bir öncekinin ${k} katı.`; len = k === 3 ? 4 : 5; }
  else { const a = int(1, 9), b = int(10, 40), ka = int(1, 4), kb = pick([5, 10, -5, -2, 3]); seq = (i) => (i % 2 === 0 ? a + (i / 2) * ka : b + ((i - 1) / 2) * kb); rule = `İç içe iki dizi var: 1., 3., 5. sayılar ${er(ka)} artıyor; 2., 4., 6. sayılar ${er(Math.abs(kb))} ${kb > 0 ? 'artıyor' : 'azalıyor'}.`; len = 6; }
  const all = Array.from({ length: len + 1 }, (_, i) => seq(i));
  if (all.some((v) => v < 0 || v > 999)) return null;
  const idx = hole ?? len, ans = all[idx];
  const shown = (hole == null ? all.slice(0, len + 1) : all.slice(0, 6)).map((v, i) => (i === idx ? '?' : v)).slice(0, hole == null ? len + 1 : 5 + 1);
  const nc = numChoices(ans, pick([1, 1, 2]), 0);
  return { key: shown.join(','), styles: ['islem'], stem: `${shown.join(',  ')}\n\nSayılar bir kurala göre dizilmiştir. Soru işaretinin yerine hangi sayı gelmelidir?`, choices: nc.choices, answer: nc.answer,
    hint: 'Yan yana duran sayıların farkına bak. Fark hep aynı mı, yoksa o da bir kurala göre mi değişiyor?',
    solution: `${rule} Dizi: ${all.slice(0, shown.length).join(', ')}. Soru işaretinin yerine ${ans} gelir.` };
};

// 10. Şekil ve sayı bilmeceleri
const FRUIT = ['🍎', '🍐', '🍋', '🍓', '🍇', '🍊', '🍒', '🥕', '🌽', '🍉'];
G['sekil-sayi'] = () => {
  const [a, b, c] = sample(FRUIT, 3), x = int(2, easy ? 6 : 12), y = int(1, easy ? 6 : 12), z = int(1, 12);
  if (x === y || y === z) return null;
  const type = pick(easy ? ['iki'] : mid ? ['iki', 'uc'] : ['iki', 'uc', 'uc', 'carp']);
  let lines, ask, ans, sol;
  if (type === 'iki') { lines = [`${a} + ${a} = ${2 * x}`, `${a} + ${b} = ${x + y}`]; ask = b; ans = y; sol = `${a} + ${a} = ${2 * x} olduğundan ${a} = ${x}. ${x} + ${b} = ${x + y} olduğundan ${b} = ${y}.`; }
  else if (type === 'uc') { lines = [`${a} + ${a} = ${2 * x}`, `${a} + ${b} = ${x + y}`, `${b} + ${c} = ${y + z}`]; ask = c; ans = z; sol = `${a} = ${x}. Sonra ${b} = ${x + y} − ${x} = ${y}. Sonra ${c} = ${y + z} − ${y} = ${z}.`; }
  else { if (x > 9 || y > 9) return null; lines = [`${a} + ${a} + ${a} = ${3 * x}`, `${a} × ${b} = ${x * y}`]; ask = b; ans = y; sol = `Üç ${a} ${3 * x} ettiğinden ${a} = ${x}. ${x} × ${b} = ${x * y} olduğundan ${b} = ${y}.`; }
  const nc = numChoices(ans, 1, 0);
  return { key: lines.join(';') + ask, styles: ['islem'], stem: `Her şekil bir sayının yerine geçiyor. Aynı şekil hep aynı sayıdır.\n\n${lines.join('\n')}\n\nBuna göre ${ask} hangi sayıdır?`, choices: nc.choices, answer: nc.answer,
    hint: 'İçinde tek çeşit şekil olan eşitlikten başla; o şekli bulunca öbür eşitlikte yerine yaz.', solution: sol };
};

// 11. Kural makinesi
G['islem-makinesi'] = () => {
  const type = pick(easy ? ['+', '+', '-'] : mid ? ['+', '-', 'x'] : ['+', '-', 'x', 'x+', 'x-']);
  const k = type === '+' || type === '-' ? int(2, easy ? 6 : 15) : int(2, 5), e = int(1, 3);
  const f = { '+': (v) => v + k, '-': (v) => v - k, x: (v) => v * k, 'x+': (v) => v * 2 + e, 'x-': (v) => v * 3 - e }[type];
  const rule = { '+': `sayıya ${k} ekliyor`, '-': `sayıdan ${k} çıkarıyor`, x: `sayıyı ${k} ile çarpıyor`, 'x+': `sayıyı 2 ile çarpıp ${e} ekliyor`, 'x-': `sayıyı 3 ile çarpıp ${e} çıkarıyor` }[type];
  const lo = type === '-' ? k + 1 : 1, ins = sample(Array.from({ length: 11 }, (_, i) => lo + i), 4);
  const ex = ins.slice(0, 3).sort((p, q) => p - q), q = ins[3], ans = f(q);
  const nc = numChoices(ans, 1, 0);
  return { key: type + k + e + ex.join(',') + '>' + q, styles: ['islem'],
    stem: `Bir makine, içine atılan her sayıyı aynı kurala göre değiştiriyor:\n\n${ex.map((v) => `${v} → ${f(v)}`).join('\n')}\n\nMakineye ${q} atılırsa hangi sayı çıkar?`, choices: nc.choices, answer: nc.answer,
    hint: 'Giren sayıyla çıkan sayıyı karşılaştır: hep aynı sayı mı ekleniyor, yoksa çarpılıyor mu? Bulduğun kuralı üç örnekte de dene.',
    solution: `Makine ${rule}: ${ex.map((v) => `${v} → ${f(v)}`).join(', ')}. ${q} atılınca ${ans} çıkar.` };
};

// 12. Terazi ve denge
const OBJ = ['karpuz', 'kavun', 'elma', 'armut', 'portakal', 'top', 'küp', 'kutu', 'kitap', 'bilye', 'ceviz', 'limon'];
G.terazi = () => {
  const [a, b, c] = sample(OBJ, 3), n = int(2, easy ? 3 : 5), m = int(2, easy ? 3 : 4);
  const type = pick(easy ? ['bol'] : mid ? ['bol', 'zincir'] : ['bol', 'zincir', 'zincir', 'cikar']);
  const bal = (l, r) => `Terazinin bir kefesinde ${l}, öbür kefesinde ${r} var ve terazi dengede.`;
  let stem, ans, sol;
  if (type === 'bol') { const t = int(2, 4), u = int(2, 4); if (t === u) return null; stem = `${bal(`${t} ${a}`, `${t * n} ${b}`)}\n\nBuna göre ${u} ${a} kaç ${b} ile dengede olur?`; ans = u * n; sol = `${t} ${a} = ${t * n} ${b} ise 1 ${a} = ${n} ${b}. ${u} ${a} = ${u} × ${n} = ${ans} ${b}.`; }
  else if (type === 'zincir') { stem = `${bal(`1 ${a}`, `${n} ${b}`)}\n${bal(`1 ${b}`, `${m} ${c}`)}\n\nBuna göre 1 ${a} kaç ${c} ile dengede olur?`; ans = n * m; sol = `1 ${a} = ${n} ${b}. Her ${b} ${m} ${c} ettiğinden 1 ${a} = ${n} × ${m} = ${ans} ${c}.`; }
  else { const extra = int(1, 4); stem = `${bal(`1 ${a} ve ${extra} ${b}`, `${n * 2 + extra} ${b}`)}\n\nBuna göre 1 ${a} kaç ${b} ile dengede olur?`; ans = n * 2; sol = `İki kefeden de ${extra} ${b} alınırsa denge bozulmaz: 1 ${a} = ${n * 2 + extra} − ${extra} = ${ans} ${b}.`; }
  const nc = numChoices(ans, 1, 1);
  return { key: stem, styles: ['islem'], stem, choices: nc.choices, answer: nc.answer,
    hint: 'Terazi dengedeyse iki kefe eşittir. Önce bir tanesinin kaç tane ettiğini bul.', solution: sol };
};

// 13. Şifreleme
const SYM = ['★', '●', '▲', '■', '◆', '♥', '☀', '☂'];
const WORDS = { KALEM: ['KALE', 'ELMA', 'EMLAK', 'ELEK'], MASAL: ['MASA', 'ASMA', 'SAL', 'ALMA'], BARDAK: ['ARABA', 'KADAR', 'BAKAR', 'KABA'], TOPRAK: ['PARK', 'ROTA', 'KART', 'TOKA', 'ORTAK'],
  ORMAN: ['ROMAN', 'ONAR', 'ORAN', 'MOR', 'NAR'], PORTAKAL: ['KARTAL', 'TOPRAK', 'TARAK', 'PLAK', 'ORTAK'], KELEBEK: ['BEKLE', 'BEBEK', 'ELEK', 'KEL'], GÖZLÜK: ['GÖZ', 'GÖL', 'KÖZ', 'GÜZ'], ÇİLEK: ['ÇELİK', 'İLKE', 'KİL', 'ÇEK'], KİTAP: ['PATİK', 'KİP', 'TAKA', 'KAT'] };
G.sifreleme = () => {
  const type = pick(easy ? ['simge'] : mid ? ['simge', 'simge', 'kelime'] : ['simge', 'ters', 'kelime', 'kelime', 'coz']);
  if (type === 'simge' || type === 'ters') {
    const n = easy ? 3 : 4, syms = sample(SYM, n), digs = sample([1, 2, 3, 4, 5, 6, 7, 8, 9], n), len = easy ? 2 : 3;
    const idx = Array.from({ length: len }, () => int(0, n - 1)); if (new Set(idx).size < 2) return null;
    const code = idx.map((i) => syms[i]).join(' '), num = idx.map((i) => digs[i]).join('');
    const key = syms.map((s, i) => `${s} = ${digs[i]}`).join(',  ');
    const scr = () => { const j = [...idx]; const p = int(0, len - 1); j[p] = (j[p] + int(1, n - 1)) % n; return j; };
    const alts = [[...idx].reverse(), scr(), scr(), scr(), scr()];
    if (type === 'simge') { const tc = textChoices(num, alts.map((j) => j.map((i) => digs[i]).join(''))); if (!tc) return null;
      return { key: key + code, styles: ['kavram'], stem: `Bir şifrede her işaret bir rakamın yerine geçiyor:\n\n${key}\n\nBuna göre  ${code}  şifresi hangi sayıdır?`, ...tc,
        hint: 'İşaretleri soldan sağa, tek tek rakama çevir. Sırayı bozma.', solution: `${idx.map((i) => `${syms[i]} = ${digs[i]}`).join(', ')}. Soldan sağa yazılınca ${num} olur.` }; }
    const tc = textChoices(code, alts.map((j) => j.map((i) => syms[i]).join(' '))); if (!tc) return null;
    return { key: key + num + 't', styles: ['kavram'], stem: `Bir şifrede her işaret bir rakamın yerine geçiyor:\n\n${key}\n\nBuna göre ${num} sayısı bu şifreyle nasıl yazılır?`, ...tc,
      hint: 'Sayının rakamlarını soldan sağa, tek tek işarete çevir.', solution: `${num} sayısının rakamları sırayla ${idx.map((i) => `${digs[i]} = ${syms[i]}`).join(', ')}. Şifresi: ${code}.` };
  }
  const src = pick(Object.keys(WORDS)), letters = [...new Set([...src])], digs = sample([1, 2, 3, 4, 5, 6, 7, 8, 9], letters.length);
  const enc = (w) => [...w].map((ch) => digs[letters.indexOf(ch)]).join(' ');
  const target = pick(WORDS[src]);
  if (type === 'kelime') {
    const t = [...target]; const swap = (i, j) => { const u = [...t]; [u[i], u[j]] = [u[j], u[i]]; return u.join(''); };
    const sub = () => { const u = [...t]; const p = int(0, u.length - 1); u[p] = pick(letters.filter((l) => l !== u[p])); return u.join(''); };
    const tc = textChoices(enc(target), [swap(0, 1), swap(t.length - 1, t.length - 2), sub(), sub(), sub()].map(enc)); if (!tc) return null;
    return { key: src + enc(src) + target, styles: ['kavram'], stem: `Bir şifrede her harf bir rakamla yazılıyor. Bu şifreyle\n\n${src}  →  ${enc(src)}\n\nBuna göre ${target} kelimesi nasıl yazılır?`, ...tc,
      hint: `Önce ${src} kelimesinde her harfin altına rakamını yaz. Sonra ${target} kelimesinin harflerini sırayla çevir.`, solution: `${letters.map((l, i) => `${l} = ${digs[i]}`).join(', ')}. ${target} → ${enc(target)}.` };
  }
  const tc = textChoices(target, shuffle(WORDS[src].filter((w) => w !== target))); if (!tc) return null;
  return { key: src + enc(src) + target + 'c', styles: ['kavram'], stem: `Bir şifrede her harf bir rakamla yazılıyor. Bu şifreyle\n\n${src}  →  ${enc(src)}\n\nBuna göre  ${enc(target)}  şifresi hangi kelimedir?`, ...tc,
    hint: 'Önce kaç harfli olduğuna bak. Sonra rakamları sırayla harfe çevir.', solution: `${letters.map((l, i) => `${digs[i]} = ${l}`).join(', ')}. ${enc(target)} → ${target}.` };
};

// 14. Sıralama ve akıl yürütme
const NAMES = [['Elif', "Elif'ten"], ['Can', "Can'dan"], ['Mert', "Mert'ten"], ['Zeynep', "Zeynep'ten"], ['Ali', "Ali'den"], ['Ayşe', "Ayşe'den"], ['Deniz', "Deniz'den"], ['Ece', "Ece'den"], ['Kerem', "Kerem'den"],
  ['Defne', "Defne'den"], ['Yusuf', "Yusuf'tan"], ['Arda', "Arda'dan"], ['Selin', "Selin'den"], ['Burak', "Burak'tan"], ['Duru', "Duru'dan"], ['Emre', "Emre'den"], ['İpek', "İpek'ten"], ['Onur', "Onur'dan"], ['Melis', "Melis'ten"], ['Nil', "Nil'den"]];
const DAYS = ['pazartesi', 'salı', 'çarşamba', 'perşembe', 'cuma', 'cumartesi', 'pazar'];
const ORD = (n) => `${n}.`;
// Üleştirme eki: 2'şer, 3'er, 6'şar, 9'ar, 10'ar…
function er(n) { const t = { 1: 'er', 2: 'şer', 3: 'er', 4: 'er', 5: 'er', 6: 'şar', 7: 'şer', 8: 'er', 9: 'ar' }[n % 10] || { 10: 'ar', 20: 'şer', 30: 'ar', 40: 'ar', 50: 'şer', 60: 'ar', 70: 'er', 80: 'er', 90: 'ar' }[n % 100] || 'er'; return `${n}'${t}`; }
G.siralama = () => {
  const type = pick(easy ? ['sira', 'gun'] : mid ? ['zincir', 'sira', 'gun', 'toplam'] : ['zincir', 'zincir', 'sira', 'gun', 'toplam', 'ara']);
  if (type === 'zincir') {
    const n = GRADE >= 3 ? 4 : 3, ppl = sample(NAMES, n); // ppl[0] en çok, ppl[n-1] en az
    const [hi, lo, top, bottom] = pick([['uzun', 'kısa', 'en uzun', 'en kısa'], ['büyük', 'küçük', 'yaşça en büyük', 'yaşça en küçük'], ['hızlı', 'yavaş', 'en hızlı', 'en yavaş'], ['ağır', 'hafif', 'en ağır', 'en hafif']]);
    const clues = shuffle(ppl.slice(0, -1).map((p, i) => (R() < 0.5 ? `${p[0]}, ${ppl[i + 1][1]} daha ${hi}.` : `${ppl[i + 1][0]}, ${p[1]} daha ${lo}.`)));
    const ask = pick(n === 4 ? ['top', 'bottom', 'second'] : ['top', 'bottom']);
    const ans = { top: ppl[0], bottom: ppl[n - 1], second: ppl[1] }[ask][0];
    const names = ppl.map((p) => p[0]); if (K > n) return null;
    const order = shuffle(names).slice(0, K); if (!order.includes(ans)) order[int(0, K - 1)] = ans;
    return { key: clues.join('') + ask, styles: ['oncullu'], stem: `${clues.join('\n')}\n\nBuna göre ${ask === 'second' ? `${top} ikinci kişi` : (ask === 'bottom' ? bottom : top) + ' olan'} kimdir?`,
      choices: Object.fromEntries(LETTERS.map((L, i) => [L, order[i]])), answer: LETTERS[order.indexOf(ans)],
      hint: 'İsimleri bir kâğıda alt alta yaz; her ipucunda kimin üstte, kimin altta olduğunu yerleştir.',
      solution: `İpuçları birleştirilince ${hi} olandan ${lo} olana sıra: ${names.join(', ')}. Cevap ${ans}.` };
  }
  if (type === 'gun') {
    const t = int(0, 6), d = int(2, easy ? 3 : 9), back = !easy && R() < 0.4;
    const ans = DAYS[((t + (back ? -d : d)) % 7 + 7) % 7];
    const tc = textChoices(ans, shuffle(DAYS.filter((x) => x !== ans))); if (!tc) return null;
    return { key: 'g' + t + d + back, styles: ['kavram'], stem: `Bugün günlerden ${DAYS[t]}. ${d} gün ${back ? 'önce' : 'sonra'} hangi gündü${back ? '' : 'r'}?`.replace('gündü?', 'gündü?').replace('gündür?', 'gün olur?'), ...tc,
      hint: d > 7 ? '7 gün sonra yine aynı gün gelir. Önce 7 günü ayır, kalan günleri say.' : 'Parmaklarınla gün gün say; bugünü sayma.',
      solution: `${DAYS[t]} gününden ${d} gün ${back ? 'geri' : 'ileri'} sayılır${d > 7 ? ` (7 gün ${back ? 'önce' : 'sonra'} yine ${DAYS[t]}, kalan ${d - 7} gün)` : ''}: ${ans}.` };
  }
  const who = pick(NAMES)[0], who2 = pick(NAMES.filter((p) => p[0] !== who))[0];
  let stem, ans, sol;
  if (type === 'sira') { const N = int(6, easy ? 10 : 20), a = int(2, N - 1); stem = `Bir sırada ${N} çocuk var. ${who} baştan ${ORD(a)} sırada.\n\n${who} sondan kaçıncı sıradadır?`; ans = N - a + 1; sol = `Arkasında ${N} − ${a} = ${N - a} çocuk var. Sondan sayınca ${N - a} + 1 = ${ans}. sırada olur.`; }
  else if (type === 'toplam') { const a = int(2, 9), b = int(2, 9); stem = `Bir sırada ${who} baştan ${ORD(a)}, sondan ${ORD(b)} sırada.\n\nSırada toplam kaç çocuk vardır?`; ans = a + b - 1; sol = `Önünde ${a - 1}, arkasında ${b - 1} çocuk var. Kendisiyle birlikte ${a - 1} + ${b - 1} + 1 = ${ans} çocuk.`; }
  else { const a = int(1, 5), g = int(1, 5); stem = `Bir sırada ${who} baştan ${ORD(a)} sırada. ${who2}, ${who} ile aynı sırada ve daha arkada duruyor. İkisinin arasında ${g} çocuk var.\n\n${who2} baştan kaçıncı sıradadır?`; ans = a + g + 1; sol = `${who} ${a}. sırada. Aradaki ${g} çocuk ${a + 1}. sıradan ${a + g}. sıraya kadar durur. ${who2} ${ans}. sıradadır.`; }
  const nc = numChoices(ans, 1, 1);
  return { key: stem, styles: ['islem'], stem, choices: nc.choices, answer: nc.answer, hint: 'Sırayı küçük çizgilerle çiz; çocuğu işaretle ve önünü, arkasını ayrı ayrı say.', solution: sol };
};

// 15. Sözel benzetme: her ilişkide ikinci kelimeler birbirinden farklıdır; yanlış şıklar aynı ilişkinin öbür çiftlerinden gelir.
const REL = [
  ['Hayvan ve yavrusu', [['tavuk', 'civciv'], ['koyun', 'kuzu'], ['inek', 'buzağı'], ['at', 'tay'], ['keçi', 'oğlak'], ['kedi', 'kedi yavrusu']].slice(0, 5)],
  ['Hayvan ve barınağı', [['kuş', 'yuva'], ['arı', 'kovan'], ['at', 'ahır'], ['tavuk', 'kümes'], ['köpek', 'kulübe'], ['koyun', 'ağıl'], ['örümcek', 'ağ']]],
  ['Meslek ve kullandığı araç', [['ressam', 'fırça'], ['terzi', 'iğne'], ['marangoz', 'testere'], ['berber', 'tarak'], ['balıkçı', 'olta'], ['çiftçi', 'traktör'], ['aşçı', 'kepçe'], ['bahçıvan', 'tırmık']]],
  ['Meslek ve çalıştığı yer', [['öğretmen', 'okul'], ['doktor', 'hastane'], ['aşçı', 'mutfak'], ['çiftçi', 'tarla'], ['eczacı', 'eczane'], ['fırıncı', 'fırın'], ['kaptan', 'gemi'], ['pilot', 'uçak']]],
  ['Zıt anlam', [['sıcak', 'soğuk'], ['büyük', 'küçük'], ['uzun', 'kısa'], ['gece', 'gündüz'], ['açık', 'kapalı'], ['hızlı', 'yavaş'], ['dolu', 'boş'], ['ağır', 'hafif'], ['ıslak', 'kuru'], ['eski', 'yeni'], ['kalın', 'ince'], ['zor', 'kolay'], ['erken', 'geç'], ['temiz', 'kirli'], ['geniş', 'dar'], ['aç', 'tok'], ['sert', 'yumuşak']]],
  ['Parça ve bütün', [['tekerlek', 'araba'], ['sayfa', 'kitap'], ['parmak', 'el'], ['tuş', 'klavye'], ['kanat', 'kuş'], ['pedal', 'bisiklet'], ['çatı', 'ev'], ['dal', 'ağaç'], ['basamak', 'merdiven'], ['yelken', 'yelkenli']]],
  ['Eşya ve ne işe yaradığı', [['makas', 'kesmek'], ['kalem', 'yazmak'], ['süpürge', 'süpürmek'], ['silgi', 'silmek'], ['kürek', 'kazmak'], ['iğne', 'dikmek'], ['terazi', 'tartmak'], ['cetvel', 'ölçmek'], ['anahtar', 'açmak'], ['sabun', 'yıkamak']]],
  ['Ürün ve onu veren hayvan', [['süt', 'inek'], ['yumurta', 'tavuk'], ['bal', 'arı'], ['yün', 'koyun'], ['ipek', 'ipek böceği']]],
  ['Duyu organı ve işi', [['göz', 'görmek'], ['kulak', 'duymak'], ['burun', 'koklamak'], ['dil', 'tatmak'], ['deri', 'dokunmak']]],
  ['Taşıt ve gittiği yer', [['gemi', 'deniz'], ['uçak', 'gökyüzü'], ['tren', 'ray'], ['araba', 'yol'], ['kızak', 'kar']]],
  ['Yiyecek ve yapıldığı şey', [['ekmek', 'un'], ['peynir', 'süt'], ['reçel', 'meyve'], ['omlet', 'yumurta'], ['turşu', 'sebze']]],
  ['Mevsim ve belirtisi', [['kış', 'kar'], ['sonbahar', 'sararan yaprak'], ['ilkbahar', 'açan çiçek'], ['yaz', 'sıcak güneş']]],
];
G['sozel-benzetme'] = () => {
  const [name, pairs] = pick(REL), [p1, p2] = sample(pairs, 2), rev = R() < 0.3;
  const [a, b] = rev ? [p1[1], p1[0]] : p1, [c, d] = rev ? [p2[1], p2[0]] : p2;
  const others = shuffle(pairs.filter((p) => p !== p2 && p !== p1).map((p) => (rev ? p[0] : p[1])));
  const tc = textChoices(d, [...others.slice(0, K - 2), rev ? p1[0] : p1[1], ...others.slice(K - 2)].slice(0, K + 1).filter((w) => w !== d && w !== c && w !== a)); if (!tc) return null;
  return { key: [a, b, c].join('>'), styles: ['kavram'], stem: `"${a}" ile "${b}" arasındaki ilişkinin aynısı, "${c}" ile hangisi arasında vardır?\n\n${a} → ${b}\n${c} → ?`, ...tc,
    hint: `Önce "${a}" ile "${b}" arasındaki ilişkiyi bir cümleyle söyle. Aynı cümleyi "${c}" ile kur.`,
    solution: `İlişki: ${name.toLocaleLowerCase('tr')}. "${a}" → "${b}" olduğu gibi "${c}" → "${d}".` };
};

// 16. Farklı olan kelime: aynı kümeden K-1 kelime, başka kümeden 1 kelime. Çakışan kümeler (grup aynı) birlikte kullanılmaz.
const CAT = [
  ['meyve', 'bitki', ['elma', 'armut', 'muz', 'çilek', 'kiraz', 'üzüm', 'portakal', 'şeftali', 'kayısı', 'karpuz']],
  ['sebze', 'bitki', ['havuç', 'ıspanak', 'patates', 'soğan', 'kabak', 'lahana', 'marul', 'bezelye', 'pırasa', 'turp']],
  ['çiçek', 'bitki2', ['gül', 'lale', 'papatya', 'menekşe', 'karanfil', 'sümbül', 'zambak', 'nergis']],
  ['taşıt', 'tasit', ['otobüs', 'tren', 'uçak', 'gemi', 'bisiklet', 'kamyon', 'tramvay', 'vapur', 'helikopter']],
  ['giysi', 'giysi', ['gömlek', 'pantolon', 'kazak', 'ceket', 'etek', 'mont', 'çorap', 'hırka', 'yelek']],
  ['renk', 'renk', ['kırmızı', 'mavi', 'yeşil', 'sarı', 'mor', 'turuncu', 'pembe', 'lacivert', 'kahverengi']],
  ['evcil ya da çiftlik hayvanı', 'hayvan', ['kedi', 'köpek', 'inek', 'koyun', 'keçi', 'at', 'eşek', 'tavşan']],
  ['yabani hayvan', 'hayvan', ['aslan', 'kaplan', 'kurt', 'ayı', 'tilki', 'zürafa', 'fil', 'zebra', 'geyik']],
  ['kuş', 'hayvan2', ['serçe', 'güvercin', 'kartal', 'leylek', 'martı', 'baykuş', 'kırlangıç', 'papağan']],
  ['böcek', 'hayvan3', ['karınca', 'arı', 'kelebek', 'çekirge', 'uğur böceği', 'sinek', 'ateş böceği']],
  ['gün', 'zaman', ['pazartesi', 'salı', 'çarşamba', 'perşembe', 'cuma', 'cumartesi', 'pazar']],
  ['ay', 'zaman', ['ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık']],
  ['mevsim', 'zaman2', ['ilkbahar', 'yaz', 'sonbahar', 'kış']],
  ['çalgı', 'calgi', ['gitar', 'keman', 'piyano', 'davul', 'flüt', 'bağlama', 'kaval', 'arp']],
  ['okul eşyası', 'esya', ['kalem', 'silgi', 'defter', 'cetvel', 'kalemtıraş', 'pergel', 'boya kalemi']],
  ['mutfak eşyası', 'esya', ['tabak', 'çatal', 'kaşık', 'tencere', 'tava', 'bardak', 'sürahi', 'kepçe']],
  ['mobilya', 'esya2', ['masa', 'sandalye', 'koltuk', 'dolap', 'yatak', 'kitaplık', 'sehpa']],
  ['meslek', 'meslek', ['öğretmen', 'doktor', 'mühendis', 'aşçı', 'pilot', 'terzi', 'çiftçi', 'hemşire', 'itfaiyeci']],
  ['spor', 'spor', ['futbol', 'basketbol', 'voleybol', 'yüzme', 'tenis', 'güreş', 'okçuluk', 'jimnastik']],
  ['vücut parçası', 'vucut', ['kol', 'bacak', 'parmak', 'diz', 'omuz', 'dirsek', 'kulak', 'burun']],
  ['geometrik şekil', 'sekil', ['üçgen', 'kare', 'dikdörtgen', 'daire', 'beşgen', 'altıgen']],
  ['içecek', 'icecek', ['su', 'süt', 'ayran', 'limonata', 'meyve suyu', 'şalgam suyu', 'ıhlamur']],
  ['gök cismi', 'gok', ['Güneş', 'Ay', 'Dünya', 'Mars', 'Jüpiter', 'Satürn', 'yıldız']],
  ['hava olayı', 'hava', ['yağmur', 'kar', 'dolu', 'rüzgâr', 'sis', 'fırtına', 'çiy']],
];
const NEAR = [['meyve', 'sebze'], ['evcil ya da çiftlik hayvanı', 'yabani hayvan'], ['gün', 'ay'], ['okul eşyası', 'mutfak eşyası'], ['kuş', 'böcek'], ['mutfak eşyası', 'mobilya'], ['çiçek', 'meyve'], ['mevsim', 'ay']];
G['farkli-kelime'] = () => {
  let A, B;
  if (!easy && R() < (GRADE >= 3 ? 0.6 : 0.3)) { const pr = shuffle(pick(NEAR)); A = CAT.find((c) => c[0] === pr[0]); B = CAT.find((c) => c[0] === pr[1]); }
  else { [A, B] = sample(CAT, 2); }
  if (A[2].length < K - 1) return null;
  const same = sample(A[2], K - 1), odd = pick(B[2]);
  if (same.includes(odd) || A[2].includes(odd) || same.some((w) => B[2].includes(w))) return null;
  const order = shuffle([...same, odd]);
  return { key: [...same].sort().join(',') + '|' + odd, styles: ['kavram'], stem: 'Kelimelerden biri, ötekilerle aynı gruba girmez. Farklı olan hangisidir?',
    choices: Object.fromEntries(LETTERS.map((L, i) => [L, order[i]])), answer: LETTERS[order.indexOf(odd)],
    hint: 'Kelimelerin ortak yanını bul: hepsi için "bunlar birer … " diyebiliyor musun? Bu cümleye uymayan hangisi?',
    solution: `${same.join(', ')}: bunların her biri bir ${A[0]}. "${odd}" ise bir ${B[0]}; farklı olan odur.` };
};

// ---------------------------------------------------------------- zor seviye (3. sınıf, --hard)
// Velinin gözlemi, 2026-12-08: "çok kolay olduğunu söylüyor" (ilk gün 56 sorunun 52'si doğru, soru başına ortanca 12 sn).
// Her konunun daha zor bir üreteci: daha büyük şekiller, iki-üç kurallı örüntüler, döndürme + ayna, artışı değişen diziler,
// iki adımlı kurallar. Soruların tarzına 'zor' eklenir, kimlikleri ayrıdır (source_note "bilsem-gen-zor:<anahtar>").
// Uygulama, bir konuda son cevapları hızlı ve doğru olan çocuğa o konudan bu soruları verir (app.js bilsemHardTopics).
const H = {};
const de = (n) => `${n}'${{ 2: 'de', 3: 'te', 4: 'te', 5: 'te', 6: 'da' }[n] || 'de'}`;
// Boyalı bir kareyi yanındaki boş kareye kaydırır: doğru cevaba çok benzeyen yanlış şık.
function nudge(m) {
  const n = m.length, t = m.map((r) => [...r]), moves = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (t[r][c]) for (const [dr, dc] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    const rr = r + dr, cc = c + dc; if (rr >= 0 && rr < n && cc >= 0 && cc < n && !t[rr][cc]) moves.push([r, c, rr, cc]);
  }
  if (!moves.length) return t;
  const [r, c, rr, cc] = pick(moves); t[rr][cc] = t[r][c]; t[r][c] = 0; return t;
}

H['sekil-oruntusu'] = () => {
  const ks = sample(SHAPES, 3), cs = sample(CN, 4), type = pick(['uc', 'uc', 'okrenk', 'okart']);
  let len = 7, at, rule, wrongs;
  if (type === 'uc') {
    const pk = pick([2, 3]), pc = pk === 2 ? 3 : pick([2, 4]), third = pick(['n', 's']);
    const pat = third === 'n' ? pick([[1, 2, 3], [1, 2], [3, 2, 1], [1, 2, 3, 4]]) : pick([[0.5, 0.75, 1], [1, 0.5], [1, 0.75, 0.5]]);
    at = (i) => ({ k: ks[i % pk], c: cs[i % pc], [third]: pat[i % pat.length] });
    rule = `Üç şey ayrı ayrı değişiyor: şekiller ${de(pk)} bir, renkler ${de(pc)} bir, ${third === 'n' ? 'şekil sayısı' : 'şeklin boyu'} ${de(pat.length)} bir tekrar ediyor.`;
    wrongs = (d) => shuffle([...ks.slice(0, pk).map((k) => ({ ...d, k })), ...cs.slice(0, pc).map((c) => ({ ...d, c })), ...[...new Set(pat)].map((v) => ({ ...d, [third]: v }))]);
  } else if (type === 'okrenk') {
    const step = pick([45, -45, 90, -90, 135, -135]), start = pick([0, 90, 180, 270]), pc = pick([2, 3]);
    at = (i) => ({ k: 'ok', c: cs[i % pc], rot: start + i * step });
    rule = `Ok her adımda ${step > 0 ? 'saat yönünde' : 'saat yönünün tersine'} ${{ 45: 'yarım çeyrek tur', 90: 'çeyrek tur', 135: 'bir buçuk çeyrek tur' }[Math.abs(step)]} dönüyor; renkler de ${de(pc)} bir tekrar ediyor.`;
    wrongs = (d) => shuffle([...[45, -45, 90, 180].map((r) => ({ ...d, rot: d.rot + r })), ...cs.slice(0, pc).map((c) => ({ ...d, c })), ...cs.slice(0, pc).map((c) => ({ ...d, c, rot: d.rot + 90 }))]);
  } else {
    const dir = pick([1, -1]), start = pick([0, 90, 180, 270]); len = 6;
    at = (i) => ({ k: 'ok', c: cs[0], rot: start + dir * 45 * i * (i + 1) / 2 });
    rule = `Okun dönüşü her adımda büyüyor: önce yarım çeyrek tur, sonra çeyrek tur, sonra bir buçuk çeyrek tur… (${dir > 0 ? 'saat yönünde' : 'saat yönünün tersine'}).`;
    wrongs = (d) => shuffle([45, 90, 135, 180, 225, 270, 315].map((r) => ({ ...d, rot: d.rot + r })));
  }
  const seq = Array.from({ length: len }, (_, i) => at(i));
  const hole = R() < 0.5 ? int(2, len - 2) : len - 1, correct = seq[hole];
  const mix = mixOptions(correct, wrongs(correct), cellSig); if (!mix) return null;
  const S = 76, gap = 10, x0 = (640 - len * S - (len - 1) * gap) / 2;
  const body = seq.map((d, i) => { const x = x0 + i * (S + gap); return i === hole ? qmark(x, 20, S) : box(x, 20, S, S) + cell(d, x, 20, S); }).join('')
    + optionRow(140, 100, (i, x, y, s) => cell(mix.order[i], x, y, s));
  return { key: seq.map(cellSig).join(';') + '#' + hole, styles: ['gorsel'], svg: svgDoc(640, 280, body),
    stem: 'Şekiller bir kurala göre dizilmiştir. Soru işaretinin yerine hangi şekil gelmelidir?', choices: figChoices(), answer: mix.answer,
    hint: 'Tek bir kural arama. Şekle, renge, sayıya, boya ve yöne ayrı ayrı bak; her biri kendi sırasıyla değişiyor olabilir.',
    solution: `${rule} Kural sürdürülünce soru işaretinin yerine ${mix.answer} şekli gelir.` };
};

// Matris: satır bir özelliği, sütun bir özelliği belirler; üçüncü özellik her satırda ve sütunda birer kez bulunur.
H.matris = () => {
  const attrs = shuffle(['k', 'c', pick(['n', 's'])]);
  const vals = { k: sample(SHAPES, 3), c: sample(CN, 3), n: shuffle([1, 2, 3]), s: [0.55, 0.78, 1] };
  const base = { k: pick(SHAPES), c: pick(CN) };
  const at = (r, c) => ({ ...base, [attrs[0]]: vals[attrs[0]][r], [attrs[1]]: vals[attrs[1]][c], [attrs[2]]: vals[attrs[2]][(r + c) % 3] });
  const hr = int(0, 2), hc = int(0, 2), correct = at(hr, hc);
  const wrongs = shuffle(attrs.flatMap((a) => vals[a].filter((v) => v !== correct[a]).map((v) => ({ ...correct, [a]: v }))));
  const mix = mixOptions(correct, wrongs, cellSig); if (!mix) return null;
  const S = 78, x0 = (640 - 3 * S) / 2;
  let body = '';
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) { const x = x0 + c * S, y = 14 + r * S; body += r === hr && c === hc ? qmark(x + 3, y + 3, S - 6) : box(x + 3, y + 3, S - 6, S - 6) + cell(at(r, c), x, y, S); }
  body += optionRow(270, 96, (i, x, y, s) => cell(mix.order[i], x, y, s));
  const nm = { k: 'şekil', c: 'renk', n: 'şekil sayısı', s: 'şeklin boyu' };
  return { key: [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => cellSig(at(r, c)))).join(';') + '#' + hr + hc, styles: ['gorsel', 'tablo'], svg: svgDoc(640, 406, body),
    stem: 'Tablodaki şekiller satırlarda ve sütunlarda bir kurala göre yerleştirilmiştir. Soru işaretinin yerine hangi şekil gelmelidir?', choices: figChoices(), answer: mix.answer,
    hint: 'Üç şey değişiyor. Biri satırlara, biri sütunlara bağlı; üçüncüsü her satırda ve her sütunda birer kez bulunuyor.',
    solution: `Yukarıdan aşağıya inerken ${nm[attrs[0]]}, soldan sağa giderken ${nm[attrs[1]]} değişiyor. ${nm[attrs[2]][0].toLocaleUpperCase('tr') + nm[attrs[2]].slice(1)} ise her satırda ve her sütunda birer kez bulunuyor. Üçüne de uyan şekil ${mix.answer} şeklidir.` };
};

// Döndürme: 4×4 desen; üç çeyrek tur ve "döndür, sonra aynaya bak".
H.dondurme = () => {
  const m = chiralGrid(4, sample(CN, 2)), [r0, r90, r180, r270] = rots(m);
  const ask = pick(['sağ', 'sol', 'yarım', 'üç', 'sağayna', 'sağayna', 'solayna', 'yarımayna']);
  const correct = { sağ: r90, sol: r270, yarım: r180, üç: r270, sağayna: flipH(r90), solayna: flipH(r270), yarımayna: flipH(r180) }[ask];
  const turn = { sağ: 'saat yönünde çeyrek tur', sol: 'saat yönünün tersine çeyrek tur', yarım: 'yarım tur', üç: 'saat yönünde üç çeyrek tur', sağayna: 'saat yönünde çeyrek tur', solayna: 'saat yönünün tersine çeyrek tur', yarımayna: 'yarım tur' }[ask];
  const mirror = ask.endsWith('ayna');
  const wrongs = shuffle([r0, r90, r180, r270, flipH(m), flipV(m), flipH(r90), flipH(r270)].filter((x) => sig(x) !== sig(correct)));
  const mix = mixOptions(correct, wrongs, sig); if (!mix) return null;
  const body = grid(m, 270, 14, 100) + optionRow(150, 100, (i, x, y, s) => grid(mix.order[i], x + 8, y + 8, s - 16));
  return { key: sig(m) + '#' + ask, styles: ['gorsel'], svg: svgDoc(640, 290, body),
    stem: mirror ? `Üstteki kareli şekil önce ${turn} döndürülüyor. Sonra sağına bir ayna konuyor. Aynada görünen şekil hangisidir?` : `Üstteki kareli şekil ${turn} döndürülüyor. Döndürülmüş hâli hangisidir?`,
    choices: figChoices(), answer: mix.answer,
    hint: mirror ? 'İki adımı sırayla yap: önce şekli aklında döndür, sonra o hâlinin sağını solunu değiştir.' : 'Bir köşedeki boyalı kareyi seç ve dönünce hangi köşeye gideceğini bul. Üç çeyrek tur, ters yöne çeyrek turla aynıdır.',
    solution: `Şekil ${turn} dönünce ${ask.startsWith('yarım') ? 'üstteki kareler alta, soldakiler sağa' : ask.startsWith('sağ') ? 'üst kenardaki kareler sağ kenara' : 'üst kenardaki kareler sol kenara'} gelir.${ask === 'üç' ? ' Saat yönünde üç çeyrek tur, saat yönünün tersine çeyrek turla aynıdır.' : ''}${mirror ? ' Sağdaki aynada bu hâlin sağı ile solu yer değiştirir.' : ''} Buna uyan şekil ${mix.answer} şeklidir.` };
};

// Ayna: 5×5, üç renk; yanlış şıkların ikisi doğru görüntüden tek kare farklıdır.
H.ayna = () => {
  const m = chiralGrid(5, sample(CN, 3)), side = pick(['yan', 'alt']);
  const correct = side === 'yan' ? flipH(m) : flipV(m);
  const wrongs = [nudge(correct), nudge(correct), ...shuffle([m, side === 'yan' ? flipV(m) : flipH(m), rotCW(rotCW(m))]), nudge(correct), nudge(correct)];
  const mix = mixOptions(correct, wrongs, sig); if (!mix) return null;
  const top = side === 'yan'
    ? grid(m, 200, 14, 104) + `<line x1="320" y1="6" x2="320" y2="126" stroke="${INK}" stroke-width="3" stroke-dasharray="8 6"/>` + qmark(336, 14, 104) + text('ayna', 320, 138, 13, 400)
    : grid(m, 268, 6, 104) + `<line x1="250" y1="120" x2="390" y2="120" stroke="${INK}" stroke-width="3" stroke-dasharray="8 6"/>` + text('ayna', 420, 120, 13, 400);
  const oy = side === 'yan' ? 160 : 140;
  const body = top + optionRow(oy, 120, (i, x, y, s) => grid(mix.order[i], x + 8, y + 8, s - 16));
  return { key: sig(m) + '#' + side, styles: ['gorsel'], svg: svgDoc(640, oy + 160, body),
    stem: side === 'yan' ? 'Kareli şeklin sağına bir ayna konuyor (kesikli çizgi). Aynadaki görüntüsü hangisidir?' : 'Kareli şeklin altına bir ayna konuyor (kesikli çizgi). Aynadaki görüntüsü hangisidir?',
    choices: figChoices(), answer: mix.answer,
    hint: 'Şıklar birbirine çok benziyor. Aynaya değen sıradan başla ve sıraları tek tek karşılaştır; renklere de bak.',
    solution: side === 'yan' ? `Yandaki aynada sağ ile sol yer değiştirir, üst ile alt değişmez. Her sıra tersinden okunur: ${mix.answer} şekli. Benzeyen şıklarda bir kare yanlış yerdedir.`
      : `Alttaki aynada üst ile alt yer değiştirir, sağ ile sol değişmez. En alt sıra görüntüde en üste gelir: ${mix.answer} şekli. Benzeyen şıklarda bir kare yanlış yerdedir.` };
};

// Üst üste: 4×4; birleşim, ortak ve "yalnızca birinde boyalı".
H['ust-uste'] = () => {
  const n = 4, col = pick(CN);
  const rnd = () => Array.from({ length: n }, () => Array.from({ length: n }, () => (R() < 0.42 ? col : 0)));
  const a = rnd(), b = rnd(), cnt = (m) => m.flat().filter(Boolean).length;
  const op = pick(['birlesim', 'ortak', 'fark', 'fark']);
  const comb = (f) => a.map((row, r) => row.map((v, c) => (f(!!v, !!b[r][c]) ? col : 0)));
  const uni = comb((x, y) => x || y), inter = comb((x, y) => x && y), xor = comb((x, y) => x !== y);
  if (cnt(inter) < 2 || cnt(xor) < 3 || cnt(uni) > n * n - 2) return null;
  const correct = { birlesim: uni, ortak: inter, fark: xor }[op];
  const toggle = (m) => { const t = m.map((r) => [...r]); const r = int(0, n - 1), c = int(0, n - 1); t[r][c] = t[r][c] ? 0 : col; return t; };
  const wrongs = [toggle(correct), ...shuffle([uni, inter, xor].filter((x) => x !== correct)), toggle(correct), a, b, toggle(correct)];
  const mix = mixOptions(correct, wrongs, sig); if (!mix) return null;
  const body = grid(a, 180, 14, 100) + text(op === 'ortak' ? 've' : '+', 320, 64, 28) + grid(b, 360, 14, 100) + optionRow(150, 100, (i, x, y, s) => grid(mix.order[i], x + 8, y + 8, s - 16));
  return { key: sig(a) + '+' + sig(b) + '#' + op, styles: ['gorsel'], svg: svgDoc(640, 290, body),
    stem: op === 'ortak' ? 'Üstteki iki saydam kart üst üste konuyor. İki kartta da boyalı olan kareler hangi şıkta doğru gösterilmiştir?'
      : op === 'fark' ? 'Üstteki iki saydam kart üst üste konuyor. Yalnızca bir kartta boyalı olan kareler (iki kartta birden boyalı olmayanlar) hangi şıkta doğru gösterilmiştir?'
      : 'Üstteki iki saydam kart, döndürülmeden üst üste konuyor. Oluşan görüntü hangisidir?', choices: figChoices(), answer: mix.answer,
    hint: 'Kareleri sıra sıra gez. Her kare için sor: birinci kartta boyalı mı, ikinci kartta boyalı mı?',
    solution: op === 'ortak' ? `Yalnızca iki kartta da boyalı olan kareler sayılır; ${cnt(inter)} kare. Doğru görüntü ${mix.answer} şeklidir.`
      : op === 'fark' ? `Bir kartta boyalı, öbüründe boş olan kareler sayılır; iki kartta da boyalı olan ${cnt(inter)} kare sayılmaz. Geriye ${cnt(xor)} kare kalır: ${mix.answer} şekli.`
      : `Kartlardan en az birinde boyalı olan her kare boyalı görünür; toplam ${cnt(uni)} kare. Doğru görüntü ${mix.answer} şeklidir.` };
};

// Küp sayma: 4×4 taban; toplam ya da hiçbir yüzü görünmeyen küpler.
H['kup-sayma'] = () => {
  const n = 4, maxH = 4;
  const h = Array.from({ length: n }, () => Array(n).fill(0));
  for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) {
    const lim = Math.min(x ? h[x - 1][y] : maxH, y ? h[x][y - 1] : maxH);
    h[x][y] = x === 0 && y === 0 ? int(3, maxH) : int(Math.max(0, lim - 2), lim);
  }
  const total = h.flat().reduce((s, v) => s + v, 0);
  if (total < 14 || total > 38) return null;
  const a = 24, ox = 320, oy = 30 + maxH * a; let cubes = '';
  const P = (x, y, z) => [ox + (x - y) * a, oy + (x + y) * a / 2 - z * a];
  const order = []; for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) for (let z = 0; z < h[x][y]; z++) order.push([x, y, z]);
  order.sort((p, q) => (p[0] + p[1]) - (q[0] + q[1]) || p[2] - q[2]);
  for (const [x, y, z] of order) {
    cubes += poly([P(x, y, z + 1), P(x + 1, y, z + 1), P(x + 1, y + 1, z + 1), P(x, y + 1, z + 1)], '#ffe08a')
      + poly([P(x, y + 1, z + 1), P(x + 1, y + 1, z + 1), P(x + 1, y + 1, z), P(x, y + 1, z)], '#f5b942')
      + poly([P(x + 1, y, z + 1), P(x + 1, y + 1, z + 1), P(x + 1, y + 1, z), P(x + 1, y, z)], '#d9952b');
  }
  const visible = order.filter(([x, y, z]) => z === h[x][y] - 1 || x === n - 1 || h[x + 1][y] <= z || y === n - 1 || h[x][y + 1] <= z).length;
  const hidden = total - visible, askHidden = hidden >= 2 && R() < 0.5;
  const towers = h.map((r) => r.filter(Boolean).join(' + ')).filter(Boolean).join(' + ');
  const nc = numChoices(askHidden ? hidden : total, 1, 1);
  return { key: h.map((r) => r.join('')).join('/') + (askHidden ? '#g' : ''), styles: ['gorsel'], svg: svgDoc(640, oy + n * a + 20, cubes),
    stem: `Eş küpler üst üste ve yan yana dizilerek şekildeki yapı kurulmuştur. Havada duran küp yoktur; arkada kalan her küpün altı da doludur. ${askHidden ? 'Bu yapıda, bu bakıştan hiçbir yüzü görünmeyen kaç küp vardır?' : 'Yapıda toplam kaç küp vardır?'}`,
    choices: nc.choices, answer: nc.answer,
    hint: askHidden ? 'Önce bütün küpleri kule kule say. Sonra en az bir yüzü görünen küpleri say; aradaki fark, gizli küplerdir.' : 'Kule kule say: her kulenin en üstündeki küpe bak, altında kaç küp olduğunu ekle. Arka sıraları unutma.',
    solution: askHidden ? `Kuleler arkadan öne doğru sayılır: ${towers} = ${total} küp. Bunların ${visible} tanesinin en az bir yüzü görünür. ${total} − ${visible} = ${hidden} küpün hiçbir yüzü görünmez.`
      : `Kuleler arkadan öne doğru sayılır: ${towers} = ${total} küp.${hidden ? ` Görünen küplerin arkasında ve altında ${hidden} küp daha vardır.` : ''}` };
};

// Farklı olan: 4×4, iki renkli desenin dönmüş hâlleri arasında ayna görüntüsü.
H['farkli-sekil'] = () => {
  const m = chiralGrid(4, sample(CN, 2));
  const rs = shuffle(rots(m)).slice(0, K - 1), odd = pick(rots(flipH(m)));
  const order = shuffle([...rs, odd]), answer = LETTERS[order.indexOf(odd)];
  const body = optionRow(16, 120, (i, x, y, s) => grid(order[i], x + 12, y + 12, s - 24));
  return { key: 'd' + order.map(sig).join(';'), styles: ['gorsel'], svg: svgDoc(640, 176, body),
    stem: `Şekillerden ${K - 1} tanesi aynı şeklin döndürülmüş hâlidir. Biri ise döndürmekle elde edilemez. Farklı olan hangisidir?`, choices: figChoices(), answer,
    hint: 'Yan yana duran iki farklı renkli kareyi bul. Şekli çevirince bu iki karenin sırası (hangisi saat yönünde önde) değişmemeli.',
    solution: `${LETTERS.filter((L) => L !== answer).join(', ')} şekilleri birbirinin döndürülmüş hâlidir. ${answer} şekli bunların ayna görüntüsüdür; ne kadar çevrilirse çevrilsin ötekilerle üst üste gelmez.` };
};

// Görsel dikkat: 8×5 kalabalık şekil, daha çok aranan.
H['gorsel-dikkat'] = () => {
  const cols = 8, rows = 5, tk = pick(SHAPES), tc = pick(CN), want = int(5, 11);
  const round = ['daire', 'beşgen', 'altıgen']; // küçük çizimde birbirine karışır: aranan bunlardansa çeldirici öbürlerinden olmaz
  const ok = sample(SHAPES.filter((k) => k !== tk && !(round.includes(tk) && round.includes(k))), 2), oc = sample(CN.filter((c) => c !== tc), 2);
  const cells = Array(want).fill({ k: tk, c: tc });
  const decoys = [{ k: tk, c: oc[0] }, { k: tk, c: oc[1] }, { k: ok[0], c: tc }, { k: ok[1], c: tc }, { k: tk, c: oc[0] }, { k: ok[0], c: tc }, { k: ok[0], c: oc[0] }, { k: ok[1], c: oc[1] }];
  const fill = cols * rows - int(2, 4);
  while (cells.length < fill) cells.push(cells.length - want < 8 ? decoys[cells.length - want] : pick(decoys));
  while (cells.length < cols * rows) cells.push(null);
  const lay = shuffle(cells), S = 640 / cols, sh = 70;
  const body = lay.map((d, i) => (d ? shape(d.k, (i % cols) * S + S / 2 + int(-7, 7), Math.floor(i / cols) * sh + sh / 2 + 6 + int(-6, 6), 19, COLORS[d.c], d.k === 'daire' ? 0 : pick([0, 15, -15])) : '')).join('');
  const nc = numChoices(want, 1, 1);
  const kName = { daire: 'daire', kare: 'kare', üçgen: 'üçgen', yıldız: 'yıldız', beşgen: 'beşgen', altıgen: 'altıgen', artı: 'artı işareti', baklava: 'baklava dilimi' }[tk];
  return { key: lay.map((d) => (d ? d.k[0] + d.k[1] + d.c[0] + d.c[1] : '-')).join(''), styles: ['gorsel'], svg: svgDoc(640, rows * sh + 12, body),
    stem: `Şekilde kaç tane ${tc} ${kName} vardır?`, choices: nc.choices, answer: nc.answer,
    hint: 'Acele etme: satır satır, soldan sağa tara ve her satırın sayısını aklında topla. Hem rengi hem şekli tutanları say.',
    solution: `Satır satır sayılınca ${want} tane ${tc} ${kName} bulunur. Aynı renkteki başka şekiller ve başka renkteki ${kName} şekilleri sayılmaz.` };
};

// Sayı örüntüleri: artışı değişen, iki işlemli, önceki ikisinin toplamı, iç içe diziler.
H['sayi-oruntusu'] = () => {
  const type = pick(['buyu', 'buyu', 'azalbuyu', 'katarti', 'fib', 'ikili', 'arabuyu']);
  let all, rule, hole = null;
  if (type === 'buyu' || type === 'arabuyu') { const s = int(1, 20), e = int(2, 6), d = int(1, 4); all = Array.from({ length: 6 }, (_, i) => s + e * i + d * i * (i - 1) / 2); rule = `Artış her adımda ${d} büyüyor: +${e}, +${e + d}, +${e + 2 * d}, +${e + 3 * d}…`; if (type === 'arabuyu') hole = int(2, 3); }
  else if (type === 'azalbuyu') { const e = int(1, 4), d = int(1, 3), s = int(60, 99); all = Array.from({ length: 6 }, (_, i) => s - (e * i + d * i * (i - 1) / 2)); rule = `Sayılar azalıyor ve azalma her adımda ${d} büyüyor: −${e}, −${e + d}, −${e + 2 * d}, −${e + 3 * d}…`; }
  else if (type === 'katarti') { const k = pick([2, 2, 3]), e = int(1, 3), plus = k === 2 || R() < 0.5, s = int(plus ? 1 : 2, 4); all = [s]; for (let i = 1; i < 5; i++) all.push(all[i - 1] * k + (plus ? e : -e)); rule = `Her sayı, bir öncekinin ${k} katının ${e} ${plus ? 'fazlası' : 'eksiği'}.`; }
  else if (type === 'fib') { const a = int(1, 6), b = int(1, 7); if (a === b) return null; all = [a, b]; for (let i = 2; i < 7; i++) all.push(all[i - 1] + all[i - 2]); rule = 'Her sayı, kendinden önceki iki sayının toplamıdır.'; }
  else { const a = int(1, 9), b = int(20, 60), ka = int(2, 6), kb = pick([7, -4, -6, 9, -3, 8]); all = Array.from({ length: 7 }, (_, i) => (i % 2 === 0 ? a + (i / 2) * ka : b + ((i - 1) / 2) * kb)); rule = `İç içe iki dizi var: 1., 3., 5., 7. sayılar ${er(ka)} artıyor; 2., 4., 6. sayılar ${er(Math.abs(kb))} ${kb > 0 ? 'artıyor' : 'azalıyor'}.`; }
  if (all.some((v) => v < 0 || v > 999)) return null;
  const idx = hole ?? all.length - 1, ans = all[idx];
  const shown = all.map((v, i) => (i === idx ? '?' : v));
  const nc = numChoices(ans, pick([1, 2]), 0);
  return { key: shown.join(','), styles: ['islem'], stem: `${shown.join(',  ')}\n\nSayılar bir kurala göre dizilmiştir. Soru işaretinin yerine hangi sayı gelmelidir?`, choices: nc.choices, answer: nc.answer,
    hint: 'Yan yana sayıların farklarını alt alta yaz. Farklar aynı değilse onların da bir kuralı vardır; birer atlayarak bakmayı da dene.',
    solution: `${rule} Dizi: ${all.join(', ')}. Soru işaretinin yerine ${ans} gelir.` };
};

// Şekil ve sayı bilmeceleri: içinde tek çeşit şekil olan eşitlik yok ya da üç adım gerekiyor.
H['sekil-sayi'] = () => {
  const [a, b, c] = sample(FRUIT, 3), type = pick(['toplamfark', 'toplamfark', 'uclu', 'ikikat']);
  let lines, ask, ans, sol;
  if (type === 'toplamfark') { const y = int(2, 12), x = y + int(1, 9); const askA = R() < 0.5; lines = [`${a} + ${b} = ${x + y}`, `${a} − ${b} = ${x - y}`]; ask = askA ? a : b; ans = askA ? x : y;
    sol = `İki eşitlik alt alta toplanırsa ${b} birbirini götürür: ${a} + ${a} = ${x + y} + ${x - y} = ${2 * x}, yani ${a} = ${x}. Sonra ${b} = ${x + y} − ${x} = ${y}.`; }
  else if (type === 'uclu') { const x = int(2, 9), y = int(2, 9), z = int(2, 9); if (x === y || y === z) return null; lines = [`${a} + ${a} + ${a} = ${3 * x}`, `${a} + ${b} + ${b} = ${x + 2 * y}`, `${b} × ${c} = ${y * z}`]; ask = c; ans = z;
    sol = `Üç ${a} ${3 * x} ettiğinden ${a} = ${x}. İki ${b} = ${x + 2 * y} − ${x} = ${2 * y}, yani ${b} = ${y}. ${y} × ${c} = ${y * z} olduğundan ${c} = ${z}.`; }
  else { const x = int(2, 9), askW = pick([0, 1, 2]); lines = [`${a} + ${a} = ${b}`, `${b} + ${b} = ${c}`, `${a} + ${b} + ${c} = ${7 * x}`]; ask = [a, b, c][askW]; ans = [x, 2 * x, 4 * x][askW];
    sol = `${b} iki tane ${a} eder; ${c} iki tane ${b}, yani dört tane ${a} eder. Toplamda 1 + 2 + 4 = 7 tane ${a} var: 7 × ${a} = ${7 * x}, ${a} = ${x}. Buna göre ${b} = ${2 * x}, ${c} = ${4 * x}.`; }
  const nc = numChoices(ans, 1, 0);
  return { key: lines.join(';') + ask, styles: ['islem'], stem: `Her şekil bir sayının yerine geçiyor. Aynı şekil hep aynı sayıdır.\n\n${lines.join('\n')}\n\nBuna göre ${ask} hangi sayıdır?`, choices: nc.choices, answer: nc.answer,
    hint: 'Eşitlikleri birlikte düşün: ikisini toplamak ya da bir şeklin yerine eşitini yazmak işi kolaylaştırır.', solution: sol };
};

// Kural makinesi: iki adımlı kural; bazen çıkan sayıdan girene dönülür.
H['islem-makinesi'] = () => {
  const type = pick(['x+', 'x+', 'x-', '+x']);
  const k = type === '+x' ? int(2, 3) : int(2, 5), e = type === 'x-' ? int(1, k) : type === '+x' ? int(1, 4) : int(1, 9);
  const f = { 'x+': (v) => v * k + e, 'x-': (v) => v * k - e, '+x': (v) => (v + e) * k }[type];
  const rule = { 'x+': `sayıyı ${k} ile çarpıp ${e} ekliyor`, 'x-': `sayıyı ${k} ile çarpıp ${e} çıkarıyor`, '+x': `sayıya ${e} ekleyip sonucu ${k} ile çarpıyor` }[type];
  const ins = sample(Array.from({ length: 11 }, (_, i) => 2 + i), 4), ex = ins.slice(0, 3).sort((p, q) => p - q), q = ins[3], back = R() < 0.4;
  const nc = numChoices(back ? q : f(q), 1, 0);
  return { key: type + k + '.' + e + ex.join(',') + '>' + q + (back ? 'b' : ''), styles: ['islem'],
    stem: `Bir makine, içine atılan her sayıyı aynı kurala göre değiştiriyor:\n\n${ex.map((v) => `${v} → ${f(v)}`).join('\n')}\n\n${back ? `Makineden ${f(q)} çıktıysa, içine hangi sayı atılmıştır?` : `Makineye ${q} atılırsa hangi sayı çıkar?`}`, choices: nc.choices, answer: nc.answer,
    hint: 'Tek işlem yetmiyor: makine iki iş yapıyor. Giren sayı 1 artınca çıkan sayı kaç artıyor? Bu, çarpılan sayıyı verir.',
    solution: `Makine ${rule}: ${ex.map((v) => `${v} → ${f(v)}`).join(', ')}. ${back ? `${f(q)} çıkması için içine ${q} atılmış olmalıdır` : `${q} atılınca ${f(q)} çıkar`}.` };
};

// Terazi: üç adımlı zincir, iki şeyi birlikte tartma, iki kefeden eşit çıkarma.
H.terazi = () => {
  const [a, b, c] = sample(OBJ, 3), n = int(2, 4), m = int(2, 4), type = pick(['zincir2', 'karma', 'karma', 'cikar2']);
  const bal = (l, r) => `Terazinin bir kefesinde ${l}, öbür kefesinde ${r} var ve terazi dengede.`;
  let stem, ans, sol;
  if (type === 'zincir2') { const u = int(2, 3); stem = `${bal(`1 ${a}`, `${n} ${b}`)}\n${bal(`1 ${b}`, `${m} ${c}`)}\n\nBuna göre ${u} ${a} kaç ${c} ile dengede olur?`; ans = u * n * m; sol = `1 ${a} = ${n} ${b} = ${n} × ${m} = ${n * m} ${c}. ${u} ${a} = ${u} × ${n * m} = ${ans} ${c}.`; }
  else if (type === 'karma') { stem = `${bal(`1 ${a}`, `${n} ${b}`)}\n${bal(`1 ${b}`, `${m} ${c}`)}\n\nBuna göre 1 ${a} ile 1 ${b} birlikte kaç ${c} ile dengede olur?`; ans = n * m + m; sol = `1 ${b} = ${m} ${c}. 1 ${a} = ${n} ${b} = ${n} × ${m} = ${n * m} ${c}. İkisi birlikte ${n * m} + ${m} = ${ans} ${c}.`; }
  else { const extra = int(1, 5), w = int(2, 6); stem = `${bal(`2 ${a} ve ${extra} ${b}`, `${2 * w + extra} ${b}`)}\n\nBuna göre 1 ${a} kaç ${b} ile dengede olur?`; ans = w; sol = `İki kefeden de ${extra} ${b} alınırsa denge bozulmaz: 2 ${a} = ${2 * w} ${b}. Öyleyse 1 ${a} = ${w} ${b}.`; }
  const nc = numChoices(ans, 1, 1);
  return { key: stem, styles: ['islem'], stem, choices: nc.choices, answer: nc.answer,
    hint: 'Her şeyi en küçük nesneye çevir. İki kefeden aynı şeyi almak dengeyi bozmaz.', solution: sol };
};

// Şifreleme: şifreli sayılarla işlem, uzun şifre, kelimenin rakamlarının toplamı.
H.sifreleme = () => {
  const type = pick(['islem', 'islem', 'uzun', 'ters', 'kelimetoplam']);
  if (type === 'kelimetoplam') {
    const src = pick(Object.keys(WORDS)), letters = [...new Set([...src])], digs = sample([1, 2, 3, 4, 5, 6, 7, 8, 9], letters.length);
    const enc = (w) => [...w].map((ch) => digs[letters.indexOf(ch)]).join(' '), target = pick(WORDS[src]);
    const sum = [...target].reduce((s, ch) => s + digs[letters.indexOf(ch)], 0), nc = numChoices(sum, 1, 1);
    return { key: src + enc(src) + target + 's', styles: ['kavram', 'islem'], stem: `Bir şifrede her harf bir rakamla yazılıyor. Bu şifreyle\n\n${src}  →  ${enc(src)}\n\nBuna göre ${target} kelimesinin şifresindeki rakamların toplamı kaçtır?`, choices: nc.choices, answer: nc.answer,
      hint: `Önce ${target} kelimesini harf harf şifrele, sonra rakamları topla.`, solution: `${target} → ${enc(target)}. Rakamların toplamı ${[...target].map((ch) => digs[letters.indexOf(ch)]).join(' + ')} = ${sum}.` };
  }
  const n = 6, syms = sample(SYM, n), digs = sample([1, 2, 3, 4, 5, 6, 7, 8, 9], n);
  const key = syms.map((s, i) => `${s} = ${digs[i]}`).join(',  ');
  const code = (idx) => idx.map((i) => syms[i]).join(' '), num = (idx) => idx.map((i) => digs[i]).join('');
  if (type === 'islem') {
    const i1 = [int(0, n - 1), int(0, n - 1)], i2 = [int(0, n - 1), int(0, n - 1)], n1 = +num(i1), n2 = +num(i2), minus = R() < 0.4;
    if (n1 === n2 || (minus && n1 < n2)) return null;
    const ans = minus ? n1 - n2 : n1 + n2, nc = numChoices(ans, pick([1, 9, 10]), 0);
    return { key: key + code(i1) + (minus ? '-' : '+') + code(i2), styles: ['kavram', 'islem'], stem: `Bir şifrede her işaret bir rakamın yerine geçiyor:\n\n${key}\n\nBuna göre  ${code(i1)}  ${minus ? '−' : '+'}  ${code(i2)}  işleminin sonucu kaçtır?`, choices: nc.choices, answer: nc.answer,
      hint: 'Önce iki şifreyi ayrı ayrı sayıya çevir, sonra işlemi yap.', solution: `${code(i1)} = ${n1}, ${code(i2)} = ${n2}. ${n1} ${minus ? '−' : '+'} ${n2} = ${ans}.` };
  }
  const len = 5, idx = Array.from({ length: len }, () => int(0, n - 1)); if (new Set(idx).size < 3) return null;
  const scr = () => { const j = [...idx]; const p = int(0, len - 1); j[p] = (j[p] + int(1, n - 1)) % n; return j; };
  const sw = () => { const j = [...idx]; const p = int(0, len - 2); [j[p], j[p + 1]] = [j[p + 1], j[p]]; return j; };
  const alts = [sw(), scr(), sw(), [...idx].reverse(), scr(), scr()];
  if (type === 'uzun') { const tc = textChoices(num(idx), alts.map(num)); if (!tc) return null;
    return { key: key + code(idx), styles: ['kavram'], stem: `Bir şifrede her işaret bir rakamın yerine geçiyor:\n\n${key}\n\nBuna göre  ${code(idx)}  şifresi hangi sayıdır?`, ...tc,
      hint: 'İşaretleri soldan sağa, tek tek rakama çevir. Şıklar birbirine çok benziyor; basamak basamak karşılaştır.', solution: `${idx.map((i) => `${syms[i]} = ${digs[i]}`).join(', ')}. Soldan sağa yazılınca ${num(idx)} olur.` }; }
  const tc = textChoices(code(idx), alts.map(code)); if (!tc) return null;
  return { key: key + num(idx) + 't', styles: ['kavram'], stem: `Bir şifrede her işaret bir rakamın yerine geçiyor:\n\n${key}\n\nBuna göre ${num(idx)} sayısı bu şifreyle nasıl yazılır?`, ...tc,
    hint: 'Sayının rakamlarını soldan sağa, tek tek işarete çevir. Şıkları işaret işaret karşılaştır.', solution: `${num(idx)} sayısının rakamları sırayla ${idx.map((i) => `${digs[i]} = ${syms[i]}`).join(', ')}. Şifresi: ${code(idx)}.` };
};

// Sıralama: beş kişilik zincir, haftayı aşan gün hesabı, iki kişinin arası, sıraya katılanlar.
H.siralama = () => {
  const type = pick(['zincir', 'zincir', 'gun', 'ara', 'katil']);
  if (type === 'zincir') {
    const n = 5, ppl = sample(NAMES, n);
    const [hi, lo, top, bottom] = pick([['uzun', 'kısa', 'en uzun', 'en kısa'], ['büyük', 'küçük', 'yaşça en büyük', 'yaşça en küçük'], ['hızlı', 'yavaş', 'en hızlı', 'en yavaş'], ['ağır', 'hafif', 'en ağır', 'en hafif']]);
    const clues = shuffle(ppl.slice(0, -1).map((p, i) => (R() < 0.5 ? `${p[0]}, ${ppl[i + 1][1]} daha ${hi}.` : `${ppl[i + 1][0]}, ${p[1]} daha ${lo}.`)));
    const ask = pick(['second', 'middle', 'middle', 'fourth']);
    const ans = { second: ppl[1], middle: ppl[2], fourth: ppl[3] }[ask][0], names = ppl.map((p) => p[0]);
    const order = shuffle(names).slice(0, K); if (!order.includes(ans)) order[int(0, K - 1)] = ans;
    return { key: clues.join('') + ask, styles: ['oncullu'], stem: `${clues.join('\n')}\n\nBuna göre ${{ second: `${top} ikinci kişi`, middle: 'sıralamada tam ortada kalan kişi', fourth: `${bottom} ikinci kişi` }[ask]} kimdir?`,
      choices: Object.fromEntries(LETTERS.map((L, i) => [L, order[i]])), answer: LETTERS[order.indexOf(ans)],
      hint: 'İpuçları karışık sırada. İsimleri kâğıda alt alta yaz; iki ipucunda birden geçen ismi bulup zinciri oradan ekle.',
      solution: `İpuçları birleştirilince ${hi} olandan ${lo} olana sıra: ${names.join(', ')}. Cevap ${ans}.` };
  }
  if (type === 'gun') {
    const t = int(0, 6), d = int(10, 30), back = R() < 0.5; if (d % 7 === 0) return null;
    const ans = DAYS[((t + (back ? -d : d)) % 7 + 7) % 7];
    const tc = textChoices(ans, shuffle(DAYS.filter((x) => x !== ans))); if (!tc) return null;
    return { key: 'g' + t + '.' + d + back, styles: ['kavram', 'islem'], stem: `Bugün günlerden ${DAYS[t]}. ${d} gün ${back ? 'önce hangi gündü' : 'sonra hangi gün olur'}?`, ...tc,
      hint: 'Her 7 günde bir aynı gün gelir. Önce tam haftaları ayır, yalnızca kalan günleri say.',
      solution: `${d} gün = ${Math.floor(d / 7)} hafta ve ${d % 7} gün. Tam haftalar günü değiştirmez; ${DAYS[t]} gününden ${d % 7} gün ${back ? 'geri' : 'ileri'} sayılır: ${ans}.` };
  }
  const who = pick(NAMES)[0], who2 = pick(NAMES.filter((p) => p[0] !== who))[0];
  let stem, ans, sol;
  if (type === 'ara') { const a = int(2, 7), b = int(2, 7), g = int(1, 9), N = a + b + g; stem = `Bir sırada ${N} çocuk var. ${who} baştan ${ORD(a)} sırada, ${who2} sondan ${ORD(b)} sırada.\n\nİkisinin arasında kaç çocuk vardır?`; ans = g;
    sol = `${who} ve önündekiler ${a} çocuk, ${who2} ve arkasındakiler ${b} çocuk eder. Aralarında ${N} − ${a} − ${b} = ${g} çocuk kalır.`; }
  else { const a = int(3, 9), b = int(3, 9), k = int(2, 6), front = R() < 0.5; stem = `Bir sırada ${who} baştan ${ORD(a)}, sondan ${ORD(b)} sırada. Sonra sıranın en ${front ? 'önüne' : 'arkasına'} ${k} çocuk daha geliyor.\n\n${front ? `${who} şimdi baştan kaçıncı sıradadır?` : 'Sırada şimdi toplam kaç çocuk vardır?'}`; ans = front ? a + k : a + b - 1 + k;
    sol = front ? `Öne ${k} çocuk gelince ${who} ${k} sıra geriye kayar: ${a} + ${k} = ${ans}. sırada olur.` : `Başta ${a - 1} + ${b - 1} + 1 = ${a + b - 1} çocuk vardı. ${k} çocuk daha gelince ${a + b - 1} + ${k} = ${ans} çocuk olur.`; }
  const nc = numChoices(ans, 1, 1);
  return { key: stem, styles: ['islem'], stem, choices: nc.choices, answer: nc.answer, hint: 'Sırayı küçük çizgilerle çiz; çocukları işaretle ve önü, arayı, arkayı ayrı ayrı say.', solution: sol };
};

// Sözel benzetme: şıklar çift; aynı ilişki hangi çiftte var? Yanlışlar: ters çevrilmiş çift ve başka ilişkiler.
// Birbirine karışabilecek ilişkiler (yer, işlev, kaynak) aynı soruda birlikte kullanılmaz.
const REL_ALIKE = [['Hayvan ve barınağı', 'Meslek ve çalıştığı yer', 'Taşıt ve gittiği yer'], ['Eşya ve ne işe yaradığı', 'Duyu organı ve işi', 'Meslek ve kullandığı araç'], ['Ürün ve onu veren hayvan', 'Yiyecek ve yapıldığı şey', 'Hayvan ve yavrusu']];
H['sozel-benzetme'] = () => {
  const [name, pairs] = pick(REL), [p1, p2, p3] = sample(pairs, 3), rev = R() < 0.3;
  const o = (p, r = rev) => (r ? [p[1], p[0]] : p), show = (p) => `${p[0]} → ${p[1]}`;
  const blocked = new Set([name, ...REL_ALIKE.filter((g) => g.includes(name)).flat()]);
  const used = new Set([...p1, ...p2]);
  const others = shuffle(REL.filter((r) => !blocked.has(r[0]))).map((r) => { const p = pick(r[1].filter((x) => !used.has(x[0]) && !used.has(x[1]))); return p ? show(R() < 0.5 ? p : [p[1], p[0]]) : null; }).filter(Boolean);
  const wrongs = name === 'Zıt anlam' || !p3 ? others : [show(o(p3, !rev)), ...others];
  const tc = textChoices(show(o(p2)), wrongs); if (!tc) return null;
  const [a, b] = o(p1), [c, d] = o(p2);
  return { key: [a, b, c, d].join('>'), styles: ['kavram'], stem: `"${a}" ile "${b}" arasındaki ilişkinin aynısı hangi çiftte, aynı sırayla vardır?\n\n${a} → ${b}`, ...tc,
    hint: `"${a}" ile "${b}" arasındaki ilişkiyi bir cümleyle söyle. Aynı cümleyi her şıkla, kelimelerin sırasını bozmadan kur.`,
    solution: `İlişki: ${name.toLocaleLowerCase('tr')}. "${a}" → "${b}" olduğu gibi "${c}" → "${d}". Öbür şıklarda ilişki başkadır ya da kelimelerin sırası terstir.` };
};

// Farklı olan kelime: birbirine çok yakın iki küme (telli-üflemeli çalgı, yaz-kış ayı, düzlem şekli-cisim…).
const FINE = [
  [['telli çalgı', ['gitar', 'keman', 'bağlama', 'arp', 'ud', 'viyolonsel', 'kanun']], ['üflemeli çalgı', ['flüt', 'kaval', 'ney', 'zurna', 'trompet', 'klarnet']]],
  [['kara taşıtı', ['otobüs', 'tren', 'bisiklet', 'kamyon', 'tramvay', 'motosiklet']], ['deniz taşıtı', ['gemi', 'vapur', 'kayık', 'yelkenli', 'sandal', 'denizaltı']]],
  [['kara taşıtı', ['otobüs', 'tren', 'bisiklet', 'kamyon', 'tramvay', 'motosiklet']], ['hava taşıtı', ['uçak', 'helikopter', 'sıcak hava balonu', 'planör']]],
  [['deniz taşıtı', ['gemi', 'vapur', 'kayık', 'yelkenli', 'sandal', 'denizaltı']], ['hava taşıtı', ['uçak', 'helikopter', 'sıcak hava balonu', 'planör']]],
  [['topla oynanan spor', ['futbol', 'basketbol', 'voleybol', 'tenis', 'hentbol', 'masa tenisi']], ['topsuz yapılan spor', ['yüzme', 'güreş', 'okçuluk', 'jimnastik', 'kayak', 'koşu']]],
  [['kış giysisi', ['mont', 'kazak', 'atkı', 'eldiven', 'bere', 'kaban']], ['yaz giysisi', ['şort', 'tişört', 'sandalet', 'mayo']]],
  [['yaz ayı', ['haziran', 'temmuz', 'ağustos']], ['kış ayı', ['aralık', 'ocak', 'şubat']]],
  [['ilkbahar ayı', ['mart', 'nisan', 'mayıs']], ['sonbahar ayı', ['eylül', 'ekim', 'kasım']]],
  [['yaz ayı', ['haziran', 'temmuz', 'ağustos']], ['ilkbahar ayı', ['mart', 'nisan', 'mayıs']]],
  [['kış ayı', ['aralık', 'ocak', 'şubat']], ['sonbahar ayı', ['eylül', 'ekim', 'kasım']]],
  [['hafta içi günü', ['pazartesi', 'salı', 'çarşamba', 'perşembe', 'cuma']], ['hafta sonu günü', ['cumartesi', 'pazar']]],
  [['düzlem şekli', ['üçgen', 'kare', 'dikdörtgen', 'daire', 'beşgen', 'altıgen']], ['geometrik cisim', ['küp', 'küre', 'silindir', 'koni', 'piramit']]],
  [['deniz hayvanı', ['balina', 'yunus', 'köpek balığı', 'ahtapot', 'denizatı', 'yengeç', 'denizyıldızı']], ['kara hayvanı', ['aslan', 'kaplan', 'kurt', 'ayı', 'tilki', 'zürafa', 'fil']]],
  [['yazı aracı', ['kurşun kalem', 'tükenmez kalem', 'tebeşir', 'keçeli kalem', 'dolma kalem']], ['ölçme aracı', ['cetvel', 'terazi', 'termometre', 'metre', 'kronometre']]],
  [['kuş', ['serçe', 'güvercin', 'kartal', 'leylek', 'martı', 'baykuş', 'kırlangıç', 'papağan']], ['böcek', ['karınca', 'arı', 'kelebek', 'çekirge', 'uğur böceği', 'sinek', 'ateş böceği']]],
  [['meyve', ['elma', 'armut', 'muz', 'çilek', 'kiraz', 'üzüm', 'portakal', 'şeftali', 'kayısı', 'karpuz']], ['sebze', ['havuç', 'ıspanak', 'patates', 'soğan', 'kabak', 'lahana', 'marul', 'bezelye', 'pırasa', 'turp']]],
];
H['farkli-kelime'] = () => {
  const [A, B] = shuffle(pick(FINE));
  if (A[1].length < K - 1) return null;
  const same = sample(A[1], K - 1), odd = pick(B[1]), order = shuffle([...same, odd]);
  return { key: 'z' + [...same].sort().join(',') + '|' + odd, styles: ['kavram'], stem: 'Kelimelerden biri, ötekilerle aynı gruba girmez. Farklı olan hangisidir?',
    choices: Object.fromEntries(LETTERS.map((L, i) => [L, order[i]])), answer: LETTERS[order.indexOf(odd)],
    hint: 'Hepsi birbirine yakın görünüyor. Üçünün ortak olan, dördüncüde olmayan özelliğini ara: nerede, ne zaman, nasıl?',
    solution: `${same.join(', ')}: bunların her biri bir ${A[0]}. "${odd}" ise bir ${B[0]}; farklı olan odur.` };
};

// ---------------------------------------------------------------- üretim
const HARD = !!opt('hard', false);
if (HARD && GRADE !== 3) { console.error('--hard yalnızca 3. sınıf için (--grade 3).'); process.exit(1); }
const GEN = HARD ? H : G, NOTE = HARD ? 'bilsem-gen-zor:' : 'bilsem-gen:';
const hash = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 16);
const SEEDS = Object.fromEntries(Object.keys(G).map((t, i) => [t, 1000 * GRADE + i * 37 + 11 + (HARD ? 500000 : 0)]));
function build(topic, count, skip = new Set()) {
  R = rng(SEEDS[topic]);
  const out = [], seen = new Set(skip); let tries = 0;
  while (out.length < count && tries++ < count * 400) {
    let q; try { q = GEN[topic](); } catch (e) { if (tries < 3) console.error(topic, e.message); q = null; }
    if (!q) continue;
    if (HARD) q.styles = [...q.styles, 'zor'];
    const id = hash(`g${GRADE}.${HARD ? 'zor.' : ''}${topic}.${q.key}`);
    if (seen.has(id)) continue; seen.add(id);
    if (new Set(Object.values(q.choices)).size !== K || !LETTERS.includes(q.answer)) throw new Error(topic + ': şık hatası ' + JSON.stringify(q.choices));
    out.push({ ...q, id });
  }
  return out;
}
const topics = ONLY ? String(ONLY).split(',') : Object.keys(G);

if (SAMPLE) {
  const dir = path.resolve(String(SAMPLE)); fs.mkdirSync(dir, { recursive: true });
  let html = '<meta charset="utf-8"><style>body{font-family:Segoe UI,Arial;margin:16px;background:#f3f4f8}.q{background:#fff;border:1px solid #ccd;border-radius:10px;padding:10px;margin:8px;display:inline-block;vertical-align:top;width:470px}pre{white-space:pre-wrap;font:14px Segoe UI}svg{width:100%;height:auto}small{color:#555}</style>';
  for (const t of topics) {
    html += `<h2>${t} (sınıf ${GRADE}${HARD ? ', zor' : ''})</h2>`;
    for (const q of build(t, +opt('n', 3))) html += `<div class="q">${q.svg || ''}<pre>${q.stem}</pre><pre>${LETTERS.map((L) => `${L === q.answer ? '✔' : ' '} ${L}) ${q.choices[L]}`).join('\n')}</pre><small>İpucu: ${q.hint}<br>Çözüm: ${q.solution}</small></div>`;
  }
  fs.writeFileSync(path.join(dir, `onizleme-g${GRADE}${HARD ? '-zor' : ''}.html`), html);
  console.log('yazıldı:', path.join(dir, `onizleme-g${GRADE}${HARD ? '-zor' : ''}.html`));
} else {
  // Anahtarlar sb.mjs'teki gibi .secrets'ten okunur, asla yazdırılmaz.
  const env = Object.fromEntries(fs.readFileSync(path.join(root, '.secrets', 'supabase.env'), 'utf8').split(/\r?\n/).map((l) => l.match(/^\s*([A-Z_]+)\s*=\s*(.*)$/)).filter(Boolean).map((m) => [m[1], m[2].trim()]));
  const base = `https://${env.SUPABASE_PROJECT_REF}.supabase.co`, H = { apikey: env.SUPABASE_SECRET_KEY, Authorization: `Bearer ${env.SUPABASE_SECRET_KEY}` };
  const getAll = async (q) => { const rows = []; for (let from = 0; ; from += 1000) { const r = await fetch(`${base}/rest/v1/${q}`, { headers: { ...H, Range: `${from}-${from + 999}` } }); if (!r.ok) throw new Error(await r.text()); const part = await r.json(); rows.push(...part); if (part.length < 1000) return rows; } };
  for (const t of topics) {
    const topicId = `bilsem.g${GRADE}.${t}`;
    const have = (await getAll(`questions?topic_id=eq.${topicId}&select=source_note`)).filter((r) => (r.source_note || '').startsWith(NOTE)); // kolay ve zor ayrı sayılır
    const skip = new Set(have.map((r) => (r.source_note || '').replace(NOTE, '')));
    const need = COUNT - have.length;
    if (need <= 0) { console.log(topicId, 'tamam:', have.length); continue; }
    const qs = build(t, need, skip);
    const dist = {}; qs.forEach((q) => { dist[q.answer] = (dist[q.answer] || 0) + 1; });
    if (!UPLOAD) { console.log(topicId, `üretilecek ${qs.length} (var ${have.length})`, JSON.stringify(dist)); continue; }
    const withSvg = qs.filter((q) => q.svg);
    for (let i = 0; i < withSvg.length; i += 8) {
      await Promise.all(withSvg.slice(i, i + 8).map(async (q) => {
        const r = await fetch(`${base}/storage/v1/object/questions/bilsem/g${GRADE}/${HARD ? 'zor/' : ''}${t}/${q.id}.svg`, { method: 'POST', headers: { ...H, 'Content-Type': 'image/svg+xml', 'x-upsert': 'true' }, body: q.svg });
        if (!r.ok) throw new Error(`${topicId} görsel: ${r.status} ${await r.text()}`);
      }));
    }
    const rows = qs.map((q) => ({ source: 'claude', source_note: NOTE + q.id, subject: 'bilsem', topic_id: topicId, styles: q.styles, stem: q.stem, image_path: q.svg ? `bilsem/g${GRADE}/${HARD ? 'zor/' : ''}${t}/${q.id}.svg` : null,
      choices: q.choices, answer: q.answer, hint: q.hint, solution: q.solution, target_seconds: 60, verified: true, model: MODEL, written_by: 'manual' }));
    for (let i = 0; i < rows.length; i += 200) {
      const r = await fetch(`${base}/rest/v1/questions`, { method: 'POST', headers: { ...H, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(rows.slice(i, i + 200)) });
      if (!r.ok) throw new Error(`${topicId} sorular: ${r.status} ${await r.text()}`);
    }
    console.log(topicId, `yüklendi ${rows.length} (önce ${have.length})`, JSON.stringify(dist));
  }
}
