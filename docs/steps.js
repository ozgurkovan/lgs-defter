/* Çözümler birkaç derinlikte (velinin isteği, 2026-11-16: "birisi kısa çözüm, diğeri daha detaylı hatta şekilli anlatım,
   çocuğa bir bir yavaş yavaş detaylı anlatım"). Kısa çözüm sorunun kendi metnidir (questions.solution). Adımlar
   questions.steps'te: [{ text, fig? }, …] (1–8 adım); saatlik görev yazar, önce çocukların yanlış yaptığı sorulara
   (job/INSTRUCTIONS.md 1h). "Adım adım anlat" deyince adımlar "Sonraki adım" ile tek tek açılır; her adımda sesli okuma ve
   gerekirse bir şekil. Şekiller serbest resim değil, buradaki kalıplardan çizilir (sayı doğrusu, kesir şeridi, uzunluk
   modeli, kareli alan, gruplar, geometrik şekil, tablo, metinde işaretli sözcükler): hep düzgün, sayılar sınırlı, yazılar
   kaçışlı. Adımı olmayan soruda yalnız kısa çözüm görünür. */

/* Adımlar: saf kısım (tools/test-steps.mjs bunu dener) */

const STEP_MAX = 8; // en çok adım
const STEP_TONES = ['#4C8DF6', '#F25C54', '#2EC4B6', '#F4B400', '#7B4DD8', '#F4A261'];
const stepEsc = (v, max = 60) => String(v ?? '').slice(0, max).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const stepNum = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const stepFmt = (n, comma = true) => { const r = Math.round(n * 1000) / 1000; const s = typeof LANG === 'string' && LANG === 'fr' ? String(r).replace(/\B(?=(\d{3})+(?!\d))(?<!\.\d*)/g, '\u00a0') : String(r); return comma ? s.replace('.', ',') : s; }; // Fransızca ekranda 1 000
// Veritabanından gelen adımlar: dizi değilse ya da boşsa null; her adımda yazı (en çok 500 harf) ve isteğe bağlı şekil.
function stepsClean(raw) {
  if (!Array.isArray(raw)) return null;
  const one = (s) => (s && typeof s.text === 'string' && s.text.trim() ? { text: s.text.trim().slice(0, 500), fig: s.fig && typeof s.fig === 'object' ? s.fig : null } : null);
  // no: the step's place in the database; more: the clearer explanation of a step people were stuck on (stuck.js)
  const out = raw.map((s, i) => { const st = one(s), more = st && one(s.more); return st && { ...st, no: i + 1, ...(more ? { more } : {}) }; })
    .filter(Boolean).slice(0, STEP_MAX);
  return out.length ? out : null;
}
const stepSvg = (w, hgt, alt, body) => `<svg class="step-svg" viewBox="0 0 ${w} ${Math.round(hgt)}" role="img" aria-label="${stepEsc(alt, 120)}">${body}</svg>`;
const stepText = (x, y, t, o = {}) => `<text x="${(+x).toFixed(1)}" y="${(+y).toFixed(1)}" text-anchor="${o.anchor || 'middle'}" font-size="${o.size || 12}"`
  + ` font-weight="${o.weight || 600}" fill="${o.fill || '#1D2A4D'}" font-family="Arial, sans-serif">${stepEsc(t, o.max || 24)}</text>`;

// Sayı doğrusu: from, to, step; marks: noktalar ([sayı] ya da [{ at, label }]); jumps: atlamalar [{ from, to, label }].
function figNumberline(f, comma) {
  const from = stepNum(f.from, -10000, 10000, 0), to = stepNum(f.to, from + 0.001, from + 10000, from + 10);
  let step = stepNum(f.step, 0.001, 10000, 1);
  if ((to - from) / step > 40) step = (to - from) / 40;
  const every = Math.ceil((to - from) / step / 12); // en çok ~12 sayı yazısı
  const W = 320, H = 96, x0 = 20, x1 = 300, y = 62, X = (v) => x0 + ((v - from) / (to - from)) * (x1 - x0);
  let s = `<line x1="${x0 - 8}" y1="${y}" x2="${x1 + 10}" y2="${y}" stroke="#1D2A4D" stroke-width="2"/><path d="M${x1 + 12} ${y} l-7 -4 v8 Z" fill="#1D2A4D"/>`;
  for (let k = 0, v = from; v <= to + step / 1000 && k <= 40; k++, v = from + k * step) {
    s += `<line x1="${X(v).toFixed(1)}" y1="${y - 5}" x2="${X(v).toFixed(1)}" y2="${y + 5}" stroke="#1D2A4D" stroke-width="1.5"/>`;
    if (k % every === 0) s += stepText(X(v), y + 20, stepFmt(v, comma), { size: 11, weight: 500 });
  }
  (Array.isArray(f.jumps) ? f.jumps.slice(0, 8) : []).forEach((j, i) => {
    const a = stepNum(j?.from, from, to, from), b = stepNum(j?.to, from, to, to), xa = X(a), xb = X(b), hgt = Math.min(34, 10 + Math.abs(xb - xa) * 0.25);
    const c = STEP_TONES[i % STEP_TONES.length];
    s += `<path d="M${xa.toFixed(1)} ${y - 6} Q${((xa + xb) / 2).toFixed(1)} ${(y - 6 - hgt * 2).toFixed(1)} ${xb.toFixed(1)} ${y - 6}" fill="none" stroke="${c}" stroke-width="2"/>`
      + `<path d="M${xb.toFixed(1)} ${y - 6} l${xb >= xa ? -7 : 7} -4 l${xb >= xa ? 1 : -1} 6 Z" fill="${c}"/>`;
    if (j?.label != null) s += stepText((xa + xb) / 2, y - 10 - hgt, j.label, { size: 11, fill: c, max: 12 });
  });
  (Array.isArray(f.marks) ? f.marks.slice(0, 8) : []).forEach((m, i) => {
    const at = stepNum(typeof m === 'object' && m ? m.at : m, from, to, null);
    if (at == null) return;
    s += `<circle cx="${X(at).toFixed(1)}" cy="${y}" r="5.5" fill="${STEP_TONES[(i + 1) % STEP_TONES.length]}" stroke="#fff" stroke-width="1.5"/>`;
    if (typeof m === 'object' && m?.label != null) s += stepText(X(at), y - 12, m.label, { size: 11, max: 12 });
  });
  return stepSvg(W, H, f.alt || 'Sayı doğrusu', s);
}
// Kesir şeritleri: bars [{ parts (1–24), filled, label }] (en çok 4) ya da tek şerit (parts, filled, label).
function figFraction(f) {
  const bars = (Array.isArray(f.bars) ? f.bars : [f]).slice(0, 4);
  const W = 320, rowH = 34, H = bars.length * rowH + 8;
  let s = '';
  bars.forEach((b, i) => {
    const parts = Math.round(stepNum(b?.parts, 1, 24, 4)), filled = Math.round(stepNum(b?.filled, 0, parts, 0)), w = 240 / parts, y = 6 + i * rowH;
    for (let k = 0; k < parts; k++) {
      s += `<rect x="${(6 + k * w).toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="24" fill="${k < filled ? STEP_TONES[i % STEP_TONES.length] : '#fff'}" stroke="#1D2A4D" stroke-width="1.2"/>`;
    }
    s += stepText(258, y + 17, b?.label ?? `${filled}/${parts}`, { anchor: 'start', size: 13, max: 10 });
  });
  return stepSvg(W, H, f.alt || 'Kesir şeritleri', s);
}
// Uzunluk modeli (bant): rows [{ label, parts: [{ size, text, tone }] }] (en çok 4 sıra, sırada 8 parça); uzunluklar
// sıralar arasında aynı ölçekle.
function figBars(f) {
  const rows = (Array.isArray(f.rows) ? f.rows : []).slice(0, 4).map((r) => ({ label: r?.label, parts: (Array.isArray(r?.parts) ? r.parts : []).slice(0, 8)
    .map((p, i) => ({ size: stepNum(p?.size, 0.01, 100000, 1), text: p?.text, tone: Math.round(stepNum(p?.tone, 0, 5, i % 6)) })) })).filter((r) => r.parts.length);
  if (!rows.length) return '';
  const max = Math.max(...rows.map((r) => r.parts.reduce((n, p) => n + p.size, 0))), W = 320, x0 = 86, scale = (W - x0 - 8) / max, rowH = 36;
  let s = '';
  rows.forEach((r, i) => {
    const y = 6 + i * rowH;
    if (r.label != null) s += stepText(x0 - 8, y + 18, r.label, { anchor: 'end', size: 12, max: 12 });
    let x = x0;
    for (const p of r.parts) {
      const w = p.size * scale;
      s += `<rect x="${x.toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="26" rx="3" fill="${STEP_TONES[p.tone]}" fill-opacity=".85" stroke="#1D2A4D" stroke-width="1.2"/>`;
      if (p.text != null && w > 16) s += stepText(x + w / 2, y + 18, p.text, { size: 12, fill: '#fff', max: Math.max(2, Math.floor(w / 7)) });
      x += w;
    }
  });
  return stepSvg(W, rows.length * rowH + 8, f.alt || 'Uzunluk modeli', s);
}
// Kareli alan: rows ve cols (1–12), filled kadar kare (satır satır) boyalı; label altta.
function figGrid(f) {
  const rows = Math.round(stepNum(f.rows, 1, 12, 3)), cols = Math.round(stepNum(f.cols, 1, 12, 4)), filled = Math.round(stepNum(f.filled, 0, rows * cols, rows * cols));
  const cell = Math.min(24, 300 / cols, 180 / rows), W = 320, x0 = (W - cell * cols) / 2;
  let s = '';
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      s += `<rect x="${(x0 + c * cell).toFixed(1)}" y="${(6 + r * cell).toFixed(1)}" width="${cell.toFixed(1)}" height="${cell.toFixed(1)}" fill="${r * cols + c < filled ? STEP_TONES[0] : '#fff'}" fill-opacity=".8" stroke="#1D2A4D" stroke-width="1"/>`;
    }
  }
  const H = 6 + rows * cell + (f.label != null ? 24 : 8);
  if (f.label != null) s += stepText(W / 2, 6 + rows * cell + 17, f.label, { size: 12, max: 30 });
  return stepSvg(W, H, f.alt || 'Kareli alan', s);
}
// Gruplar: groups (1–10) halka, her birinde each (0–12) nokta; extra: dışarıda kalan noktalar (kalan); label altta.
function figGroups(f) {
  const groups = Math.round(stepNum(f.groups, 1, 10, 3)), each = Math.round(stepNum(f.each, 0, 12, 4)), extra = Math.round(stepNum(f.extra, 0, 12, 0));
  const per = 5, W = 320, R = 26, gap = 60, rowsN = Math.ceil(groups / per);
  let s = '';
  for (let g = 0; g < groups; g++) {
    const cx = 34 + (g % per) * gap, cy = 34 + Math.floor(g / per) * gap;
    s += `<circle cx="${cx}" cy="${cy}" r="${R}" fill="#EEF4FF" stroke="${STEP_TONES[0]}" stroke-width="2"/>`;
    const cols = Math.ceil(Math.sqrt(each)) || 1, d = Math.min(9, 34 / cols);
    for (let k = 0; k < each; k++) {
      const x = cx + ((k % cols) - (cols - 1) / 2) * d, y = cy + (Math.floor(k / cols) - (Math.ceil(each / cols) - 1) / 2) * d;
      s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${Math.min(3.4, d / 2.4).toFixed(1)}" fill="${STEP_TONES[1]}"/>`;
    }
  }
  let H = 34 + (rowsN - 1) * gap + R + 8;
  if (extra) {
    for (let k = 0; k < extra; k++) s += `<circle cx="${(30 + k * 12).toFixed(1)}" cy="${(H + 8).toFixed(1)}" r="4" fill="${STEP_TONES[3]}"/>`;
    H += 22;
  }
  if (f.label != null) { s += stepText(W / 2, H + 14, f.label, { size: 12, max: 30 }); H += 22; }
  return stepSvg(W, H, f.alt || 'Gruplar', s);
}
// Geometrik şekil: kind rect | square | triangle | circle; labels: kenar yazıları (rect/square: top, right, bottom, left;
// triangle: left, right, bottom, height; circle: r, d, center).
function figShape(f) {
  const kind = ['rect', 'square', 'triangle', 'circle'].includes(f.kind) ? f.kind : 'rect', L = f.labels && typeof f.labels === 'object' ? f.labels : {};
  const W = 320, H = 170, fill = '#E8F1FF', line = `stroke="${STEP_TONES[0]}" stroke-width="2.5"`;
  let s = '';
  if (kind === 'circle') {
    s += `<circle cx="160" cy="85" r="62" fill="${fill}" ${line}/><circle cx="160" cy="85" r="3" fill="#1D2A4D"/>`;
    if (L.r != null) s += `<line x1="160" y1="85" x2="222" y2="85" stroke="${STEP_TONES[1]}" stroke-width="2"/>` + stepText(191, 79, L.r, { size: 12, max: 12 });
    if (L.d != null) s += `<line x1="98" y1="110" x2="222" y2="110" stroke="${STEP_TONES[2]}" stroke-width="2" stroke-dasharray="4 3"/>` + stepText(160, 126, L.d, { size: 12, max: 12 });
    if (L.center != null) s += stepText(160, 100, L.center, { size: 11, max: 10 });
  } else if (kind === 'triangle') {
    s += `<path d="M60 145 L260 145 L170 25 Z" fill="${fill}" ${line} stroke-linejoin="round"/>`;
    if (L.bottom != null) s += stepText(160, 163, L.bottom, { size: 12, max: 14 });
    if (L.left != null) s += stepText(98, 82, L.left, { size: 12, anchor: 'end', max: 14 });
    if (L.right != null) s += stepText(222, 82, L.right, { size: 12, anchor: 'start', max: 14 });
    if (L.height != null) s += `<line x1="170" y1="25" x2="170" y2="145" stroke="${STEP_TONES[1]}" stroke-width="1.8" stroke-dasharray="4 3"/>` + stepText(176, 98, L.height, { size: 12, anchor: 'start', max: 12 });
  } else {
    const w = kind === 'square' ? 120 : 190, hgt = 120, x = (W - w) / 2, y = 22;
    s += `<rect x="${x}" y="${y}" width="${w}" height="${hgt}" fill="${fill}" ${line} rx="2"/>`;
    if (L.top != null) s += stepText(W / 2, y - 6, L.top, { size: 12, max: 14 });
    if (L.bottom != null) s += stepText(W / 2, y + hgt + 18, L.bottom, { size: 12, max: 14 });
    if (L.left != null) s += stepText(x - 8, y + hgt / 2 + 4, L.left, { size: 12, anchor: 'end', max: 12 });
    if (L.right != null) s += stepText(x + w + 8, y + hgt / 2 + 4, L.right, { size: 12, anchor: 'start', max: 12 });
  }
  return stepSvg(W, H, f.alt || 'Şekil', s);
}
// Tablo: head (en çok 6 sütun) ve rows (en çok 8 satır).
function figTable(f) {
  const head = (Array.isArray(f.head) ? f.head : []).slice(0, 6), rows = (Array.isArray(f.rows) ? f.rows : []).slice(0, 8).filter(Array.isArray);
  if (!head.length && !rows.length) return '';
  const cell = (v, tag) => `<${tag}>${stepEsc(v, 40)}</${tag}>`;
  return `<table class="step-table">${head.length ? `<thead><tr>${head.map((x) => cell(x, 'th')).join('')}</tr></thead>` : ''}`
    + `<tbody>${rows.map((r) => `<tr>${r.slice(0, 6).map((x) => cell(x, 'td')).join('')}</tr>`).join('')}</tbody></table>`;
}
// Metinde işaretli sözcükler (paragraf soruları): text (en çok 500 harf) içinde marks (en çok 8 parça) işaretlenir.
function figMark(f) {
  const text = String(f.text ?? '').slice(0, 500);
  if (!text) return '';
  const marks = (Array.isArray(f.marks) ? f.marks : []).map((m) => String(m ?? '').slice(0, 80)).filter(Boolean).slice(0, 8);
  const spans = [];
  // Önce tam sözcük aranır ("le" işareti "cartable" içine düşmesin); yoksa ilk geçtiği yer (ek ya da hece işaretleme).
  const letter = (c) => !!c && /[\p{L}\p{N}]/u.test(c);
  const whole = (m) => { for (let i = text.indexOf(m); i >= 0; i = text.indexOf(m, i + 1)) if (!(letter(text[i - 1]) && letter(m[0])) && !(letter(text[i + m.length]) && letter(m.at(-1)))) return i; return -1; };
  for (const m of marks) { const w = whole(m), i = w >= 0 ? w : text.indexOf(m); if (i >= 0 && !spans.some(([a, b]) => i < b && i + m.length > a)) spans.push([i, i + m.length]); }
  spans.sort((a, b) => a[0] - b[0]);
  let out = '', at = 0;
  for (const [a, b] of spans) { out += stepEsc(text.slice(at, a), 500) + `<mark>${stepEsc(text.slice(a, b), 80)}</mark>`; at = b; }
  return `<p class="step-mark">${out + stepEsc(text.slice(at), 500)}</p>`;
}
// Dilimli daire (pizza, pasta, elma; velinin isteği, 2026-12-05: "pizzayı 4'e bölmüş olsaydık, 1 tanesi çocuğun elinde,
// giden dilim kesikli çizgiyle görünseydi"): parts eş dilim (1–12); taken tanesi alınmıştır: yerinde kesikli çizgiyle
// boşluğu kalır, dilimin kendisi dışarı çekilmiş durur; shaded tanesi (alınmayanlardan) boyalıdır, verilmezse kalanların
// hepsi boyalı. label alttaki yazı, takenLabel alınan dilimlerin yanındaki yazı.
function figPie(f) {
  const parts = Math.round(stepNum(f.parts, 1, 12, 4)), taken = Math.round(stepNum(f.taken, 0, parts, 0));
  const shaded = Math.round(stepNum(f.shaded, 0, parts - taken, parts - taken));
  const W = 320, cx = 120, cy = 112, R = 74, pull = 30, H = f.label ? 244 : 222;
  const pt = (a, r, ox = 0, oy = 0) => `${(cx + ox + r * Math.cos(a)).toFixed(1)} ${(cy + oy + r * Math.sin(a)).toFixed(1)}`;
  const slice = (k, ox, oy) => {
    if (parts === 1) return `M${pt(0, R, ox, oy)} A${R} ${R} 0 1 1 ${pt(Math.PI, R, ox, oy)} A${R} ${R} 0 1 1 ${pt(0, R, ox, oy)} Z`;
    const a0 = -Math.PI / 2 + (k * 2 * Math.PI) / parts, a1 = -Math.PI / 2 + ((k + 1) * 2 * Math.PI) / parts;
    return `M${pt(0, 0, ox, oy)} L${pt(a0, R, ox, oy)} A${R} ${R} 0 ${parts === 2 ? 1 : 0} 1 ${pt(a1, R, ox, oy)} Z`;
  };
  let s = '';
  // Kalan dilimler (alınanlar baştan sayılır: 0..taken-1).
  for (let k = taken; k < parts; k++) {
    s += `<path d="${slice(k, 0, 0)}" fill="${k - taken < shaded ? '#F9C74F' : '#fff'}" stroke="#1D2A4D" stroke-width="1.6" stroke-linejoin="round"/>`;
  }
  // Alınan dilimler: yerinde kesikli boşluk, kendisi dışarıda.
  for (let k = 0; k < taken; k++) {
    const mid = parts === 1 ? 0 : -Math.PI / 2 + ((k + 0.5) * 2 * Math.PI) / parts;
    const ox = parts === 1 ? 0 : pull * Math.cos(mid) + 20, oy = parts === 1 ? 0 : pull * Math.sin(mid);
    s += `<path d="${slice(k, 0, 0)}" fill="none" stroke="#8A93A8" stroke-width="1.4" stroke-dasharray="5 4" stroke-linejoin="round"/>`;
    s += `<path d="${slice(k, ox, oy)}" fill="${STEP_TONES[1]}" fill-opacity=".85" stroke="#1D2A4D" stroke-width="1.6" stroke-linejoin="round"/>`;
  }
  if (taken && f.takenLabel != null) s += stepText(236, 20, f.takenLabel, { anchor: 'start', size: 12, max: 14, fill: STEP_TONES[1] });
  if (f.label != null) s += stepText(160, H - 8, f.label, { size: 13, max: 44 });
  return stepSvg(W, H, f.alt || 'Dilimlere bölünmüş daire', s);
}
// Nesne sıraları (emoji ile; küçük çocuklar için sayma, eksilme, gruplama): rows [{ icon, count, gone, per, label }]
// (en çok 4 sıra, sırada 20 nesne); gone tanesi sondan soluk ve üstü çizili (yendi, gitti, verildi); per verilirse
// nesneler o kadarlık gruplar hâlinde aralıklı durur.
function figIcons(f) {
  const rows = (Array.isArray(f.rows) ? f.rows : [f]).slice(0, 4).map((r) => {
    const count = Math.round(stepNum(r?.count, 1, 20, 1));
    return { icon: [...String(r?.icon ?? '●')].slice(0, 4).join(''), count, gone: Math.round(stepNum(r?.gone, 0, count, 0)),
      per: Math.round(stepNum(r?.per, 0, 20, 0)), label: r?.label };
  });
  if (!rows.length) return '';
  return `<div class="step-icons" role="img" aria-label="${stepEsc(f.alt || 'Nesneler', 120)}">` + rows.map((r) => {
    let s = '<div class="step-icons-row"><span class="step-icons-set"><span>';
    for (let k = 0; k < r.count; k++) {
      s += `${r.per && k && k % r.per === 0 ? '</span><span>' : ''}<i${k >= r.count - r.gone ? ' class="gone"' : ''}>${stepEsc(r.icon, 8)}</i>`;
    }
    return s + '</span></span>' + (r.label != null ? `<b>${stepEsc(r.label, 40)}</b>` : '') + '</div>';
  }).join('') + '</div>';
}
// Fransa'nın CE1 anlatımlarıyla gelen kalıplar (2026-12-24): saat, açı, cisim, para, onluk blok, plan, sütun grafiği.
// Saat kadranı: clocks [{ h (0–23), m (0–59), label }] (en çok 3) ya da tek saat (h, m, label).
function figClock(f) {
  const list = (Array.isArray(f.clocks) ? f.clocks : [f]).slice(0, 3), gap = 320 / list.length, R = list.length === 1 ? 66 : list.length === 2 ? 60 : 46, cy = R + 8;
  let s = '';
  list.forEach((c, i) => {
    const hh = Math.round(stepNum(c?.h, 0, 23, 0)), m = Math.round(stepNum(c?.m, 0, 59, 0)), cx = gap * (i + 0.5);
    const at = (turn, r) => [cx + r * Math.sin(turn * 2 * Math.PI), cy - r * Math.cos(turn * 2 * Math.PI)];
    const hand = (turn, r, w, col) => { const [x, y] = at(turn, r); return `<line x1="${cx.toFixed(1)}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${col}" stroke-width="${w}" stroke-linecap="round"/>`; };
    s += `<circle cx="${cx.toFixed(1)}" cy="${cy}" r="${R}" fill="#fff" stroke="#1D2A4D" stroke-width="2.5"/>`;
    for (let k = 0; k < 60; k++) {
      const [a, b] = at(k / 60, R - 2), [x, y] = at(k / 60, R - (k % 5 ? 5 : 8));
      s += `<line x1="${a.toFixed(1)}" y1="${b.toFixed(1)}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#1D2A4D" stroke-width="${k % 5 ? 0.6 : 1.6}"/>`;
    }
    for (let n = 1; n <= 12; n++) { const [x, y] = at(n / 12, R - 17); s += stepText(x, y + 4, n, { size: R > 50 ? 12 : 10 }); }
    s += hand((hh % 12) / 12 + m / 720, R * 0.45, 5, STEP_TONES[1]) + hand(m / 60, R * 0.74, 3, STEP_TONES[0]) + `<circle cx="${cx.toFixed(1)}" cy="${cy}" r="4" fill="#1D2A4D"/>`;
    if (c?.label != null) s += stepText(cx, cy + R + 20, c.label, { size: 13, max: list.length === 3 ? 13 : 20 });
  });
  return stepSvg(320, cy + R + (list.some((c) => c?.label != null) ? 30 : 10), f.alt || 'Saat', s);
}
// Açılar: items [{ deg (10–180), label, turn }] (en çok 3); 90 derece küçük kareyle işaretlenir; turn: çizimi döndürür.
function figAngles(f) {
  const list = (Array.isArray(f.items) ? f.items : []).slice(0, 3);
  if (!list.length) return '';
  const gap = 320 / list.length, L = Math.min(70, gap * 0.42), cy = L + 12;
  let s = '';
  list.forEach((a, i) => {
    const deg = stepNum(a?.deg, 10, 180, 90), turn = stepNum(a?.turn, 0, 359, 0), cx = gap * (i + 0.5) + (deg < 75 && !turn ? -L * 0.45 : deg <= 90 && !turn ? -L * 0.4 : 0);
    const at = (d, r) => { const q = ((d + turn) * Math.PI) / 180; return [cx + r * Math.cos(q), cy - r * Math.sin(q)]; }, P = (d, r) => at(d, r).map((v) => v.toFixed(1)).join(' ');
    const c = STEP_TONES[i % STEP_TONES.length];
    s += deg === 90 ? `<path d="M${P(0, 14)} L${P(45, 14 * Math.SQRT2)} L${P(90, 14)}" fill="none" stroke="${c}" stroke-width="2.5"/>`
      : `<path d="M${cx.toFixed(1)} ${cy} L${P(0, 20)} A20 20 0 0 0 ${P(deg, 20)} Z" fill="${c}" fill-opacity=".3" stroke="${c}" stroke-width="1.5"/>`;
    s += `<path d="M${P(0, L)} L${cx.toFixed(1)} ${cy} L${P(deg, L)}" fill="none" stroke="#1D2A4D" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
    if (a?.label != null) s += stepText(gap * (i + 0.5), cy + (list.some((x) => x?.turn) ? L : 8) + 20, a.label, { size: 13, max: 16 });
  });
  return stepSvg(320, cy + (list.some((x) => x?.turn) ? L : 8) + 30, f.alt || 'Açılar', s);
}
// Cisimler: items [{ kind: cube | pave | boule | cylindre | cone | pyramide, label }] (en çok 3); görünmeyen kenar kesikli.
const SOLID_KINDS = ['cube', 'pave', 'boule', 'cylindre', 'cone', 'pyramide'];
function figSolids(f) {
  const list = (Array.isArray(f.items) ? f.items : []).filter((x) => SOLID_KINDS.includes(x?.kind)).slice(0, 3);
  if (!list.length) return '';
  const gap = 320 / list.length;
  let s = '';
  list.forEach((it, i) => {
    const x = gap * (i + 0.5), c = STEP_TONES[i % STEP_TONES.length];
    const face = (d, o = 0.25) => `<path d="${d}" fill="${c}" fill-opacity="${o}" stroke="#1D2A4D" stroke-width="2" stroke-linejoin="round"/>`;
    const hid = (d) => `<path d="${d}" fill="none" stroke="#1D2A4D" stroke-width="1.3" stroke-dasharray="4 3"/>`;
    const q = (...v) => v.map((n) => (typeof n === 'number' ? +n.toFixed(1) : n)).join(' ');
    if (it.kind === 'cube' || it.kind === 'pave') {
      const w = it.kind === 'cube' ? 52 : 66, t = it.kind === 'cube' ? 52 : 34, d = 20, l = x - (w + d) / 2, b = 92, u = b - t;
      s += face(q('M', l, b, 'h', w, 'v', -t, 'h', -w, 'Z'), 0.3) + face(q('M', l, u, 'l', d, -d, 'h', w, 'l', -d, d, 'Z'), 0.12) + face(q('M', l + w, b, 'l', d, -d, 'v', -t, 'l', -d, d, 'Z'), 0.5)
        + hid(q('M', l, b, 'l', d, -d, 'h', w)) + hid(q('M', l + d, b - d, 'v', -t));
    } else if (it.kind === 'boule') {
      s += `<circle cx="${x.toFixed(1)}" cy="56" r="37" fill="${c}" fill-opacity=".3" stroke="#1D2A4D" stroke-width="2"/>` + hid(q('M', x - 37, 56, 'a', 37, 11, 0, 0, 1, 74, 0)) + `<path d="${q('M', x - 37, 56, 'a', 37, 11, 0, 0, 0, 74, 0)}" fill="none" stroke="#1D2A4D" stroke-width="1.3"/>`;
    } else if (it.kind === 'cylindre') {
      s += face(q('M', x - 27, 28, 'v', 56, 'a', 27, 9, 0, 0, 0, 54, 0, 'v', -56, 'Z'), 0.3) + face(q('M', x - 27, 28, 'a', 27, 9, 0, 1, 0, 54, 0, 'a', 27, 9, 0, 1, 0, -54, 0, 'Z'), 0.15) + hid(q('M', x - 27, 84, 'a', 27, 9, 0, 0, 1, 54, 0));
    } else if (it.kind === 'cone') {
      s += face(q('M', x, 16, 'L', x - 32, 84, 'a', 32, 10, 0, 0, 0, 64, 0, 'Z'), 0.3) + hid(q('M', x - 32, 84, 'a', 32, 10, 0, 0, 1, 64, 0));
    } else {
      s += face(q('M', x - 4, 16, 'L', x - 40, 88, 'L', x + 16, 94, 'Z'), 0.3) + face(q('M', x - 4, 16, 'L', x + 16, 94, 'L', x + 40, 72, 'Z'), 0.5) + hid(q('M', x - 40, 88, 'L', x - 12, 68, 'L', x + 40, 72)) + hid(q('M', x - 4, 16, 'L', x - 12, 68));
    }
    if (it.label != null) s += stepText(x, 118, it.label, { size: 13, max: 16 });
  });
  return stepSvg(320, list.some((x) => x.label != null) ? 128 : 104, f.alt || 'Cisimler', s);
}
// Para: items [tutar] (en çok 8; 200…5 banknot, 2 ve 1 euro, 0.5…0.01 kuruş); yalnızca tutarı yazılı sade çizim.
const MONEY_NOTES = [200, 100, 50, 20, 10, 5], MONEY_COINS = [2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01];
function figMoney(f) {
  const list = (Array.isArray(f.items) ? f.items : []).map(Number).filter((v) => MONEY_NOTES.includes(v) || MONEY_COINS.includes(v)).slice(0, 8);
  if (!list.length) return '';
  let s = '', x = 6, y = 6;
  for (const v of list) {
    const note = v >= 5, w = note ? 74 : 42;
    if (x + w > 316) { x = 6; y += 48; }
    if (note) {
      s += `<rect x="${x}" y="${y + 1}" width="${w}" height="38" rx="4" fill="${STEP_TONES[MONEY_NOTES.indexOf(v) % 6]}" fill-opacity=".25" stroke="#1D2A4D" stroke-width="1.8"/>` + stepText(x + w / 2, y + 25, `${v} €`, { size: 15, weight: 700 });
    } else {
      const cent = v < 1;
      s += `<circle cx="${x + 20}" cy="${y + 20}" r="${cent ? 17 : 20}" fill="${cent ? (v >= 0.1 ? '#F4D06F' : '#E0A070') : '#E9EDF5'}" stroke="#1D2A4D" stroke-width="1.8"/>` + stepText(x + 20, y + 24, cent ? `${Math.round(v * 100)} c` : `${v} €`, { size: 12, weight: 700 });
    }
    x += w + 8;
  }
  if (f.label != null) s += stepText(160, y + 62, f.label, { size: 13, max: 40 });
  return stepSvg(320, y + (f.label != null ? 72 : 46), f.alt || 'Para', s);
}
// Onluk bloklar: h yüzlük levha (0–9), t onluk çubuk (0–19), u birlik küp (0–19); label altta.
function figBlocks(f) {
  const hN = Math.round(stepNum(f.h, 0, 9, 0)), t = Math.round(stepNum(f.t, 0, 19, 0)), u = Math.round(stepNum(f.u, 0, 19, 0));
  if (!hN && !t && !u) return '';
  const cs = 5, side = cs * 10;
  let s = '', x = 6, y = 6;
  const square = (x0, y0, cols, rows, col) => { // ızgaralı blok: tek dolgu, ince çizgiler
    let d = '';
    for (let k = 1; k < cols; k++) d += ['M', x0 + k * cs, y0, 'v', rows * cs].join(' ');
    for (let k = 1; k < rows; k++) d += ['M', x0, y0 + k * cs, 'h', cols * cs].join(' ');
    return `<rect x="${x0}" y="${y0}" width="${cols * cs}" height="${rows * cs}" fill="${col}" fill-opacity=".55" stroke="#1D2A4D" stroke-width="1.4"/>` + (d ? `<path d="${d}" stroke="#1D2A4D" stroke-width=".4" fill="none"/>` : '');
  };
  const room = (w) => { if (x + w > 316) { x = 6; y += side + 8; } };
  for (let k = 0; k < hN; k++) { room(side); s += square(x, y, 10, 10, STEP_TONES[0]); x += side + 7; }
  if (hN && t) x += 4;
  for (let k = 0; k < t; k++) { room(cs); s += square(x, y, 1, 10, STEP_TONES[1]); x += cs + 5; }
  if (u) { if (hN || t) x += 6; room(Math.min(5, u) * 11); }
  for (let k = 0; k < u; k++) s += `<rect x="${x + (k % 5) * 11}" y="${y + Math.floor(k / 5) * 12}" width="8" height="8" fill="${STEP_TONES[2]}" fill-opacity=".7" stroke="#1D2A4D" stroke-width="1.2"/>`;
  if (f.label != null) s += stepText(160, y + side + 20, f.label, { size: 13, max: 44 });
  return stepSvg(320, y + side + (f.label != null ? 30 : 8), f.alt || 'Yüzlük, onluk ve birlik bloklar', s);
}
// Kareli plan: rows ve cols (2–6); sütunlar A, B, C…, satırlar 1, 2, 3…; items [{ at: "B2", icon }], path ["A1", "A2", …]
// (yan yana kareler; son kareye ok). item.face: up, right, down, left = baktığı yönde küçük üçgen.
const PLAN_FACE = { up: 360, right: 450, down: 540, left: 630 };
function figPlan(f) {
  const rows = Math.round(stepNum(f.rows, 2, 6, 4)), cols = Math.round(stepNum(f.cols, 2, 6, 4)), c = Math.min(38, 200 / rows), x0 = (320 - cols * c) / 2 + 8, y0 = 22;
  const pos = (v) => { const m = /^([A-F])([1-6])$/.exec(String(v ?? '')); if (!m) return null; const k = m[1].charCodeAt(0) - 65, r = Number(m[2]) - 1; return k < cols && r < rows ? [x0 + (k + 0.5) * c, y0 + (r + 0.5) * c] : null; };
  let s = '';
  for (let k = 0; k < cols; k++) s += stepText(x0 + (k + 0.5) * c, y0 - 7, String.fromCharCode(65 + k), { size: 12 });
  for (let r = 0; r < rows; r++) {
    s += stepText(x0 - 11, y0 + (r + 0.5) * c + 4, r + 1, { size: 12 });
    for (let k = 0; k < cols; k++) s += `<rect x="${(x0 + k * c).toFixed(1)}" y="${(y0 + r * c).toFixed(1)}" width="${c.toFixed(1)}" height="${c.toFixed(1)}" fill="${(r + k) % 2 ? '#F4F8FF' : '#fff'}" stroke="#1D2A4D" stroke-width="1"/>`;
  }
  const way = (Array.isArray(f.path) ? f.path : []).slice(0, 20).map(pos).filter(Boolean);
  if (way.length > 1) {
    const [a, b] = way.slice(-2), dx = Math.sign(b[0] - a[0]), dy = Math.sign(b[1] - a[1]);
    s += `<path d="M${way.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join(' L')}" fill="none" stroke="${STEP_TONES[1]}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`
      + `<path d="M${(b[0] + dx * 8).toFixed(1)} ${(b[1] + dy * 8).toFixed(1)} L${(b[0] - dx * 3 + dy * 6).toFixed(1)} ${(b[1] - dy * 3 + dx * 6).toFixed(1)} L${(b[0] - dx * 3 - dy * 6).toFixed(1)} ${(b[1] - dy * 3 - dx * 6).toFixed(1)} Z" fill="${STEP_TONES[1]}"/>`;
  }
  for (const it of (Array.isArray(f.items) ? f.items : []).slice(0, 10)) { const p = pos(it?.at); if (p) s += `<text x="${p[0].toFixed(1)}" y="${(p[1] + c * 0.22).toFixed(1)}" text-anchor="middle" font-size="${(c * 0.6).toFixed(1)}">${stepEsc(it.icon, 8)}</text>`
    + (PLAN_FACE[it.face] ? `<path d="M${(p[0]).toFixed(1)} ${(p[1] - c * 0.47).toFixed(1)} l5 7 h-10 Z" transform="rotate(${PLAN_FACE[it.face] - 360} ${p[0].toFixed(1)} ${p[1].toFixed(1)})" fill="${STEP_TONES[0]}" stroke="#1D2A4D" stroke-width="1"/>` : ''); }
  return stepSvg(320, y0 + rows * c + 8, f.alt || 'Kareli plan', s);
}
// Sütun grafiği: bars [{ label, value }] (en çok 6); eksen 0'dan max'a, step aralıkla.
function figChart(f) {
  const bars = (Array.isArray(f.bars) ? f.bars : []).slice(0, 6);
  if (!bars.length) return '';
  const top = Math.max(1, ...bars.map((b) => stepNum(b?.value, 0, 10000, 0))), step = Math.max(stepNum(f.step, 1, 10000, 1), Math.ceil(top / 12)), max = Math.max(Math.ceil(top / step) * step, stepNum(f.max, 0, step * 12, 0));
  const x0 = 34, y0 = 138, hgt = 122, gap = (312 - x0) / bars.length, Y = (v) => y0 - (v / max) * hgt;
  let s = '';
  for (let v = 0; v <= max; v += step) s += `<line x1="${x0}" y1="${Y(v).toFixed(1)}" x2="312" y2="${Y(v).toFixed(1)}" stroke="#C9D3E6" stroke-width="1"/>` + stepText(x0 - 6, Y(v) + 4, stepFmt(v), { size: 11, anchor: 'end', weight: 500 });
  bars.forEach((b, i) => {
    const v = stepNum(b?.value, 0, 10000, 0), w = Math.min(38, gap * 0.6), x = x0 + gap * (i + 0.5);
    s += `<rect x="${(x - w / 2).toFixed(1)}" y="${Y(v).toFixed(1)}" width="${w.toFixed(1)}" height="${(y0 - Y(v)).toFixed(1)}" fill="${STEP_TONES[i % 6]}" fill-opacity=".85" stroke="#1D2A4D" stroke-width="1.2"/>`;
    if (b?.label != null) s += stepText(x, y0 + 17, b.label, { size: 11, max: Math.max(5, Math.floor(gap / 6.5)) });
  });
  s += `<path d="M${x0} 10 V${y0} H314" fill="none" stroke="#1D2A4D" stroke-width="1.8"/>`;
  return stepSvg(320, y0 + 26, f.alt || 'Sütun grafiği', s);
}
// Elektrik devresi: pil, ampul ve düğme tek halkada. closed: düğme kapalı mı; gap: tel kopuk; test: halkaya konan nesnenin
// adı, conducts: akım geçiriyor mu. Halka bütünse ampul yanar.
function figCircuit(f) {
  const closed = f.closed !== false, gap = f.gap === true, test = f.test != null, conducts = f.conducts === true, on = closed && !gap && (!test || conducts);
  const wire = 'stroke="#1D2A4D" stroke-width="3" fill="none" stroke-linecap="round"', L = f.labels !== false && f.labels && typeof f.labels === 'object' ? f.labels : {};
  let s = `<path d="M142 40 H50 V140 H130" ${wire}/><path d="M178 40 H270 V${test || gap ? 72 : 140}" ${wire}/>` + (test || gap ? `<path d="M270 108 V140 H222" ${wire}/>` : `<path d="M270 140 H222" ${wire}/>`);
  s += `<path d="M166 140 H178" ${wire}/>`;
  // düğme: iki uç arasında kol
  s += `<path d="M178 140 L${closed ? '222 140' : '214 112'}" stroke="${STEP_TONES[0]}" stroke-width="4" stroke-linecap="round"/><circle cx="178" cy="140" r="4.5" fill="#1D2A4D"/><circle cx="222" cy="140" r="4.5" fill="#1D2A4D"/>`;
  // pil
  s += `<rect x="112" y="128" width="48" height="24" rx="3" fill="${STEP_TONES[3]}" stroke="#1D2A4D" stroke-width="2"/><rect x="160" y="134" width="6" height="12" fill="#1D2A4D"/>` + stepText(122, 145, '−', { size: 14 }) + stepText(150, 145, '+', { size: 14 });
  // ampul
  if (on) for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4 + Math.PI / 8; s += `<line x1="${(160 + 23 * Math.cos(a)).toFixed(1)}" y1="${(40 + 23 * Math.sin(a)).toFixed(1)}" x2="${(160 + 31 * Math.cos(a)).toFixed(1)}" y2="${(40 + 31 * Math.sin(a)).toFixed(1)}" stroke="${STEP_TONES[3]}" stroke-width="3" stroke-linecap="round"/>`; }
  s += `<circle cx="160" cy="40" r="18" fill="${on ? '#FFE066' : '#fff'}" stroke="#1D2A4D" stroke-width="2.5"/><path d="M147.5 27.5 L172.5 52.5 M172.5 27.5 L147.5 52.5" stroke="#1D2A4D" stroke-width="2"/>`;
  if (test) s += `<rect x="262" y="72" width="16" height="36" rx="4" fill="${conducts ? '#B8C4D9' : STEP_TONES[5]}" stroke="#1D2A4D" stroke-width="2"/>` + stepText(254, 94, f.test, { size: 12, anchor: 'end', max: 18 });
  if (L.lamp != null) s += stepText(160, 80, L.lamp, { size: 12, max: 16 });
  if (L.battery != null) s += stepText(136, 168, L.battery, { size: 12, max: 12 });
  if (L.switch != null) s += stepText(204, 168, L.switch, { size: 12, max: 14 });
  if (f.label != null) s += stepText(160, 188, f.label, { size: 13, max: 44 });
  return stepSvg(320, f.label != null ? 198 : L.battery != null || L.switch != null ? 176 : 160, f.alt || 'Elektrik devresi', s);
}
// Alt alta işlem: terms (2–3 sayı, yazıyla), op (+ − ×), result; over: üst sayının her basamağının üstündeki küçük yazı ("" boş);
// strike true ise üstünde yazı olan basamak çizilir (onluk bozma), değilse elde gibi durur. heads: sütun başları (c, d, u).
function figPosee(f) {
  const terms = (Array.isArray(f.terms) ? f.terms : []).slice(0, 3).map((v) => String(v ?? '').slice(0, 6)), res = f.result != null ? String(f.result).slice(0, 6) : null;
  if (terms.length < 2 || [...terms, res ?? '0'].some((v) => !/^[\d,?]{1,6}$/.test(v))) return '';
  const n = Math.max(...terms.map((v) => v.length), res?.length || 0), w = 34, x1 = 160 + (n * w) / 2 + 8, X = (len, i) => x1 - (len - i - 0.5) * w;
  const heads = Array.isArray(f.heads) ? f.heads.slice(-n) : [], over = Array.isArray(f.over) ? f.over.slice(0, terms[0].length) : [], tones = [STEP_TONES[2], STEP_TONES[1], STEP_TONES[0]];
  let y = heads.length ? 22 : 4, s = '';
  heads.forEach((t, i) => { s += stepText(X(heads.length, i), 14, t, { size: 13, fill: tones[(heads.length - 1 - i) % 3], max: 3 }); });
  if (over.some((t) => t)) { y += 18; over.forEach((t, i) => { if (t) s += stepText(X(terms[0].length, i), y, t, { size: 14, fill: STEP_TONES[1], max: 3 }); }); }
  terms.forEach((v, k) => {
    y += 32;
    [...v].forEach((c, i) => {
      s += stepText(X(v.length, i), y, c, { size: 24, weight: 500 });
      if (!k && f.strike === true && over[i]) s += `<line x1="${(X(v.length, i) - 10).toFixed(1)}" y1="${y + 1}" x2="${(X(v.length, i) + 10).toFixed(1)}" y2="${y - 17}" stroke="${STEP_TONES[1]}" stroke-width="2.5"/>`;
    });
    if (k === terms.length - 1) s += stepText(x1 - n * w - 14, y, ['+', '−', '×'].includes(f.op) ? f.op : '+', { size: 24, weight: 500 });
  });
  y += 12;
  s += `<line x1="${(x1 - n * w - 26).toFixed(1)}" y1="${y}" x2="${(x1 + 4).toFixed(1)}" y2="${y}" stroke="#1D2A4D" stroke-width="2.5"/>`;
  if (res != null) { y += 28; [...res].forEach((c, i) => { s += stepText(X(res.length, i), y, c, { size: 24, weight: 700, fill: STEP_TONES[0] }); }); }
  return stepSvg(320, y + 12, f.alt || 'Alt alta işlem', s);
}
// Tarih şeridi: periods [{ label, date }] (2–6) yan yana renkli bölmeler, date bölmenin başındaki tarih; end: sonundaki yazı.
// Uzun ad iki satıra bölünür. Boylar sürelerle orantılı değildir.
function figFrise(f) {
  const list = (Array.isArray(f.periods) ? f.periods : []).slice(0, 6);
  if (list.length < 2) return '';
  // Bölmenin eni en uzun sözcüğüne göre; hepsi birden 284.
  const x0 = 14, need = list.map((p) => Math.max(6, ...String(p?.label ?? '').split(' ').map((t) => t.length))), sum = need.reduce((a, b) => a + b, 0);
  let left = x0;
  let s = '';
  list.forEach((p, i) => {
    const x = left, w = (284 * need[i]) / sum, max = Math.max(4, Math.floor(w / 6.2)), words = String(p?.label ?? '').split(' '), lines = [''];
    for (const t of words) { if (lines.at(-1) && (lines.at(-1) + ' ' + t).length > max) lines.push(t); else lines[lines.length - 1] += (lines.at(-1) ? ' ' : '') + t; }
    s += `<rect x="${x.toFixed(1)}" y="24" width="${w.toFixed(1)}" height="46" fill="${STEP_TONES[i % 6]}" fill-opacity=".3" stroke="#1D2A4D" stroke-width="1.5"/>`;
    lines.slice(0, 3).forEach((t, k) => { s += stepText(x + w / 2, 51 - (Math.min(3, lines.length) - 1) * 6.5 + k * 13, t, { size: Math.min(11, Math.floor(((w - 5) / (t.length * 0.62)) * 10) / 10), max: 18 }); });
    if (p?.date != null) s += `<line x1="${x.toFixed(1)}" y1="70" x2="${x.toFixed(1)}" y2="${i % 2 ? 92 : 78}" stroke="#1D2A4D" stroke-width="1.5"/>` + stepText(i ? x : x0 - 8, i % 2 ? 104 : 90, p.date, { size: 11, max: 16, anchor: i ? 'middle' : 'start' });
    left += w;
  });
  s += `<path d="M${x0 + 284} 18 L314 47 L${x0 + 284} 76 Z" fill="#1D2A4D"/>`;
  if (f.end != null) s += stepText(314, 14, f.end, { size: 11, anchor: 'end', max: 20 });
  return stepSvg(320, list.some((p, i) => i % 2 && p?.date != null) ? 112 : 98, f.alt || 'Tarih şeridi', s);
}
// Kefeli terazi: left ve right (0–4 nesne: ad, tek emoji ya da "50 g" gibi tartı), tilt: left, right (o yan ağır, aşağıda) ya da even.
function figBalance(f) {
  const side = (v) => (Array.isArray(v) ? v : v != null ? [v] : []).slice(0, 4).map((t) => String(t ?? '')), dy = f.tilt === 'left' ? 16 : f.tilt === 'right' ? -16 : 0;
  const ink = '#1D2A4D', pan = (cx, y, items, tone) => {
    const w = 124 / Math.max(1, items.length);
    let s = `<path d="M${cx} ${y + 6} V${y + 22}" stroke="${ink}" stroke-width="3"/><rect x="${cx - 66}" y="${y}" width="132" height="7" rx="3.5" fill="${ink}"/>`;
    items.forEach((t, i) => {
      const x = cx - 62 + (i + 0.5) * w, mass = /^\d+\s?k?g$/.test(t), emoji = /^\p{Extended_Pictographic}\uFE0F?$/u.test(t);
      if (emoji) { s += stepText(x, y - 5, t, { size: 30 }); return; }
      const bw = Math.min(w - 4, Math.max(26, t.length * 7 + 8)), h = mass ? 30 : 26;
      if (mass) s += `<rect x="${(x - 5).toFixed(1)}" y="${y - h - 7}" width="10" height="8" rx="3" fill="${STEP_TONES[3]}" stroke="${ink}" stroke-width="1.5"/>`;
      s += `<rect x="${(x - bw / 2).toFixed(1)}" y="${y - h}" width="${bw.toFixed(1)}" height="${h}" rx="4" fill="${mass ? STEP_TONES[3] : tone}" fill-opacity="${mass ? 1 : 0.4}" stroke="${ink}" stroke-width="1.5"/>`
        + stepText(x, y - h / 2 + 4, t, { size: Math.min(12, Math.floor(((bw - 5) / (t.length * 0.62)) * 10) / 10), max: 18 });
    });
    return s;
  };
  let s = `<path d="M160 82 V128" stroke="${ink}" stroke-width="5"/><rect x="112" y="126" width="96" height="9" rx="4" fill="${ink}"/><line x1="84" y1="${82 + dy}" x2="236" y2="${82 - dy}" stroke="${ink}" stroke-width="5" stroke-linecap="round"/><circle cx="160" cy="82" r="6" fill="${STEP_TONES[1]}" stroke="${ink}" stroke-width="2"/>`;
  s += pan(84, 60 + dy, side(f.left), STEP_TONES[0]) + pan(236, 60 - dy, side(f.right), STEP_TONES[2]);
  if (f.label != null) s += stepText(160, 154, f.label, { size: 13, max: 44 });
  return stepSvg(320, f.label != null ? 162 : 140, f.alt || 'Terazi', s);
}
// Geometri çizimi: points { A: [x, y] } (x 0–10, y 0–6, aşağı doğru; en çok 8, ad 1–2 harf), segments ["AB"], lines ["AC"] (iki yana
// uzayan doğru), poly "ABC" (boyalı şekil), right ["BAC"] (ortadaki köşede dik açı işareti), circle { center: "O", r }.
// Added 2026-12-29 for the grade 6 geometry lessons: angles [{ at: "BAC", text: "70°", tone }] (arc at the middle point, the side below 180°),
// labels [{ on: "AB", text: "6 cm", flip }] (written beside the segment, outside the figure; flip: the other side), dashed ["AH"],
// circle.arc "AB" (the shorter arc, thick), names "PQ" (only these points get a dot and a name; "" none).
function figGeo(f) {
  const P = {};
  for (const [k, v] of Object.entries(f.points && typeof f.points === 'object' ? f.points : {}).slice(0, 8)) if (/^[A-Z]$/.test(k) && Array.isArray(v)) P[k] = [20 + stepNum(v[0], 0, 10, 0) * 28, 18 + stepNum(v[1], 0, 6, 0) * 28];
  const names = Object.keys(P), pts = (t, n) => { const a = [...String(t ?? '')]; return (n ? a.length === n : a.length > 2) && a.every((k) => P[k]) ? a.map((k) => P[k]) : null; }, n1 = (v) => v.toFixed(1), ink = '#1D2A4D';
  if (!names.length) return '';
  let s = '';
  const poly = pts(f.poly);
  if (poly) s += `<path d="M${poly.map((p) => p.map(n1).join(' ')).join(' L')} Z" fill="${STEP_TONES[0]}" fill-opacity=".18" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/>`;
  if (f.circle && P[f.circle.center]) s += `<circle cx="${n1(P[f.circle.center][0])}" cy="${n1(P[f.circle.center][1])}" r="${n1(stepNum(f.circle.r, 0.5, 5, 2) * 28)}" fill="none" stroke="${STEP_TONES[0]}" stroke-width="3"/>`;
  const arc = f.circle && P[f.circle.center] ? pts(f.circle.arc, 2) : null;
  if (arc) {
    const o = P[f.circle.center], r = stepNum(f.circle.r, 0.5, 5, 2) * 28, [a, b] = arc.map((p) => Math.atan2(p[1] - o[1], p[0] - o[0])), turn = Math.sin(b - a) >= 0 ? 1 : 0;
    s += `<path d="M${n1(o[0] + r * Math.cos(a))} ${n1(o[1] + r * Math.sin(a))} A${n1(r)} ${n1(r)} 0 0 ${turn} ${n1(o[0] + r * Math.cos(b))} ${n1(o[1] + r * Math.sin(b))}" fill="none" stroke="${STEP_TONES[1]}" stroke-width="6" stroke-linecap="round"/>`;
  }
  for (const x of (Array.isArray(f.angles) ? f.angles : []).slice(0, 8)) {
    const l = pts(x?.at, 3); if (!l) continue;
    const [a, b] = [l[0], l[2]].map((p) => Math.atan2(p[1] - l[1][1], p[0] - l[1][0])), d = Math.atan2(Math.sin(b - a), Math.cos(b - a)), m = a + d / 2;
    const c = STEP_TONES[Math.round(stepNum(x.tone, 0, 5, 1))], at = (q, r) => `${n1(l[1][0] + r * Math.cos(q))} ${n1(l[1][1] + r * Math.sin(q))}`, far = Math.min(54, Math.max(32, 14 / Math.max(0.2, Math.sin(Math.abs(d) / 2))));
    s += `<path d="M${n1(l[1][0])} ${n1(l[1][1])} L${at(a, 19)} A19 19 0 0 ${d >= 0 ? 1 : 0} ${at(b, 19)} Z" fill="${c}" fill-opacity=".35" stroke="${c}" stroke-width="1.8"/>`;
    if (x.text != null) s += stepText(l[1][0] + far * Math.cos(m), l[1][1] + far * Math.sin(m) + 4, x.text, { size: 13, max: 8 });
  }
  for (const t of (Array.isArray(f.lines) ? f.lines : []).slice(0, 4)) {
    const l = pts(t, 2); if (!l) continue;
    const [a, b] = l, d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
    // Çerçeveye kadar uzar.
    const reach = (p, dir) => Math.min(...[0, 1].map((i) => (Math.abs(dir[i]) < 1e-6 ? 1e9 : ((dir[i] > 0 ? [314, 194][i] : 6) - p[i]) / dir[i])));
    const e = reach(b, u), st = reach(a, [-u[0], -u[1]]);
    s += `<line x1="${n1(a[0] - u[0] * st)}" y1="${n1(a[1] - u[1] * st)}" x2="${n1(b[0] + u[0] * e)}" y2="${n1(b[1] + u[1] * e)}" stroke="${STEP_TONES[1]}" stroke-width="2.5"/>`;
  }
  for (const t of (Array.isArray(f.segments) ? f.segments : []).slice(0, 10)) { const l = pts(t, 2); if (l) s += `<line x1="${n1(l[0][0])}" y1="${n1(l[0][1])}" x2="${n1(l[1][0])}" y2="${n1(l[1][1])}" stroke="${ink}" stroke-width="2.5" stroke-linecap="round"/>`; }
  for (const t of (Array.isArray(f.dashed) ? f.dashed : []).slice(0, 6)) { const l = pts(t, 2); if (l) s += `<line x1="${n1(l[0][0])}" y1="${n1(l[0][1])}" x2="${n1(l[1][0])}" y2="${n1(l[1][1])}" stroke="${STEP_TONES[1]}" stroke-width="2.2" stroke-dasharray="5 4"/>`; }
  for (const t of (Array.isArray(f.right) ? f.right : []).slice(0, 6)) {
    const l = pts(t, 3); if (!l) continue;
    const u = [l[0], l[2]].map((p) => { const d = Math.hypot(p[0] - l[1][0], p[1] - l[1][1]) || 1; return [((p[0] - l[1][0]) / d) * 13, ((p[1] - l[1][1]) / d) * 13]; });
    s += `<path d="M${n1(l[1][0] + u[0][0])} ${n1(l[1][1] + u[0][1])} l${n1(u[1][0])} ${n1(u[1][1])} L${n1(l[1][0] + u[1][0])} ${n1(l[1][1] + u[1][1])}" fill="none" stroke="${STEP_TONES[1]}" stroke-width="2.5"/>`;
  }
  // Adlar şeklin ortasından dışarı doğru yazılır.
  const mid = [0, 1].map((i) => names.reduce((q, k) => q + P[k][i], 0) / names.length);
  for (const x of (Array.isArray(f.labels) ? f.labels : []).slice(0, 8)) {
    const l = pts(x?.on, 2); if (!l || x.text == null) continue;
    const [a, b] = l, c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let u = [(b[1] - a[1]) / d, (a[0] - b[0]) / d];
    const side = u[0] * (c[0] - mid[0]) + u[1] * (c[1] - mid[1]);
    if (side < -0.5 || (Math.abs(side) <= 0.5 && (u[0] < -0.01 || (Math.abs(u[0]) <= 0.01 && u[1] > 0)))) u = [-u[0], -u[1]]; // outwards; right or above when the segment runs through the middle
    if (x.flip === true) u = [-u[0], -u[1]];
    const txt = String(x.text).slice(0, 12), anchor = u[0] > 0.35 ? 'start' : u[0] < -0.35 ? 'end' : 'middle';
    s += stepText(c[0] + u[0] * 9, c[1] + u[1] * 13 + 4.5, txt, { size: 13, anchor, max: 12 });
  }
  const shown = typeof f.names === 'string' ? names.filter((k) => f.names.includes(k)) : names;
  for (const k of shown) {
    // Doğrunun üstündeki noktanın adı çizginin yanına (dik yönde) yazılır.
    const [x, y] = P[k], on = (Array.isArray(f.lines) ? f.lines : []).map((t) => pts(t, 2)).find((l) => l && Math.abs((l[1][0] - l[0][0]) * (y - l[0][1]) - (l[1][1] - l[0][1]) * (x - l[0][0])) < 30);
    let dx = x - mid[0], dy = y - mid[1];
    if (on) { dx = on[1][1] - on[0][1]; dy = on[0][0] - on[1][0]; if (dy > 0) { dx = -dx; dy = -dy; } } else if (names.every((q) => Math.abs(P[q][1] - y) < 1)) { dx = 0; dy = -1; }
    const d = Math.hypot(dx, dy) || 1;
    s += `<circle cx="${n1(x)}" cy="${n1(y)}" r="3.5" fill="${ink}"/>` + (f.names === false ? '' : stepText(Math.min(312, Math.max(8, x + (dx / d) * 14)), y + (dy / d) * 14 + 5, k, { size: 14 }));
  }
  const low = Math.max(...names.map((k) => P[k][1]), f.circle && P[f.circle.center] ? P[f.circle.center][1] + stepNum(f.circle.r, 0.5, 5, 2) * 28 : 0) + 24;
  if (f.label != null) s += stepText(160, low + 12, f.label, { size: 13, max: 44 });
  // Empty space above the figure is cut (a phone screen is short); lines run to the edge, so a drawing with lines keeps its full height.
  const high = Array.isArray(f.lines) && f.lines.length ? 0 : Math.max(0, Math.floor(Math.min(...names.map((k) => P[k][1]), f.circle && P[f.circle.center] ? P[f.circle.center][1] - stepNum(f.circle.r, 0.5, 5, 2) * 28 : 999) - 30));
  const svg = stepSvg(320, low - high + (f.label != null ? 20 : 0), f.alt || 'Geometri çizimi', s);
  return high ? svg.replace('viewBox="0 0 ', `viewBox="0 ${high} `) : svg;
}
// Hazır resim (velinin isteği, 2026-12-17, BİLSEM anlatımları için: "şekillerle açıkla lütfen, çocuğun anlamasını
// sağlayalım"): { type: 'img', path, alt }. Resim 'questions' kovasında durur; adresini lesson.js imzalı bağlantıyla
// doldurur (lessonFigImgs). Yol yalnızca küçük harf, rakam, / _ - içerir.
function figImg(f) {
  const p = String(f.path ?? '');
  if (!/^[a-z0-9][a-z0-9/_-]{0,118}\.(svg|png)$/.test(p) || p.includes('//')) return '';
  return `<img class="qimg step-img" data-img="${p}" alt="${stepEsc(f.alt || 'Soru görseli', 120)}">`;
}
// Adımın şekli (HTML ya da SVG yazısı); bilinmeyen ya da bozuk şekil boş.
function stepFigure(fig, comma = true) {
  if (!fig || typeof fig !== 'object') return '';
  try {
    switch (fig.type) {
      case 'numberline': return figNumberline(fig, comma);
      case 'fraction': return figFraction(fig);
      case 'bars': return figBars(fig);
      case 'grid': return figGrid(fig);
      case 'groups': return figGroups(fig);
      case 'shape': return figShape(fig);
      case 'table': return figTable(fig);
      case 'mark': return figMark(fig);
      case 'pie': return figPie(fig);
      case 'icons': return figIcons(fig);
      case 'img': return figImg(fig);
      case 'clock': return figClock(fig);
      case 'angles': return figAngles(fig);
      case 'solids': return figSolids(fig);
      case 'money': return figMoney(fig);
      case 'blocks': return figBlocks(fig);
      case 'plan': return figPlan(fig);
      case 'chart': return figChart(fig);
      case 'circuit': return figCircuit(fig);
      case 'posee': return figPosee(fig);
      case 'frise': return figFrise(fig);
      case 'balance': return figBalance(fig);
      case 'geo': return figGeo(fig);
      default: return '';
    }
  } catch (e) { return ''; }
}

/* Adımlar: ekran */

// Sorunun adımları (yoksa null). Aynı anda istenenler tek sorguda toplanır (listelerde çok çözüm olabilir); sonuç bu
// oturumda saklanır. Sütun yoksa ya da okunamazsa adım yok sayılır.
const stepsCache = new Map();
let stepsQueue = null;
function stepsLoad(qid) {
  if (!qid) return Promise.resolve(null);
  if (stepsCache.has(qid)) return stepsCache.get(qid);
  const p = new Promise((resolve) => {
    if (!stepsQueue) { stepsQueue = new Map(); setTimeout(stepsFlush, 40); }
    stepsQueue.set(qid, resolve);
  });
  stepsCache.set(qid, p);
  return p;
}
async function stepsFlush() {
  const batch = stepsQueue;
  stepsQueue = null;
  const ids = [...batch.keys()], found = new Map();
  try {
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error } = await sb.from('questions').select('id, steps, topic_id').in('id', ids.slice(i, i + 100));
      if (error) break;
      for (const r of data || []) {
        const st = stepsClean(r.steps);
        if (st) { st.topicId = r.topic_id; st.qid = r.id; } // the words of that topic are marked (terms.js); a step can be marked as not understood (stuck.js)
        found.set(r.id, st);
      }
    }
  } catch (e) { /* adım yok sayılır */ }
  for (const [id, resolve] of batch) resolve(found.get(id) || null);
}
// Çözüm kutusu: kısa çözüm ve (adımları yazılmışsa) "Adım adım anlat". opts: cls (notun sınıfı), style, steps (verilirse
// sorgu yapılmaz), topicId (steps given: the topic whose words are marked).
function solutionBox(text, qid, opts = {}) {
  const { cls = 'note small', style = '', steps, topicId } = opts;
  const box = h('div', { class: 'stack solution-box', style: `gap: 6px${style ? `; ${style}` : ''}` });
  if (text) box.append(h('div', { class: cls }, text));
  const add = (st) => { if (st?.length) box.append(h('button', { class: 'small steps-open', onclick: (e) => e.currentTarget.replaceWith(stepsView(st)) }, '🪜 Adım adım anlat')); };
  if (Array.isArray(steps)) { const st = stepsClean(steps); if (st) { st.topicId = topicId; st.qid = qid; } add(st); }
  else if (qid) stepsLoad(qid).then(add);
  return box;
}
// Sesli okuma: Türkçede Türkçe, İngilizcede ABD İngilizcesi, Fransızcada Fransızca ses; biraz yavaş. Ses açıkça seçilir: cihazda Türkçe ses yoksa
// tarayıcı varsayılan İngilizce sesle okuyup Türkçeyi İngilizce aksanla söylüyordu (velinin bildirdiği, 2026-12-17: "Türkçe
// sorulara konu anlatımı İngilizce eklemişsin"). O dilde ses yoksa okumaz, nedenini söyler. Doğal (Online/Natural) ses önce.
const stepVoice = (lang) => {
  const voices = window.speechSynthesis?.getVoices() || [];
  const fit = voices.filter((v) => (lang === 'en' ? /^en[-_]US/i.test(v.lang) : lang === 'fr' ? /^fr[-_]FR/i.test(v.lang) : /^tr/i.test(v.lang)));
  const pool = fit.length || lang === 'tr' ? fit : voices.filter((v) => v.lang.slice(0, 2).toLowerCase() === lang);
  return pool.find((v) => /online|natural/i.test(v.name)) || pool[0] || null;
};
window.speechSynthesis?.getVoices(); // sesler geç yüklenir; ilk dokunuşta hazır olsun
// Deneme aşamasındaki özelliğin etiketi (velinin kararı, 2026-12-18: "emin olmadıklarımıza BETA diyelim, veliler görüp
// bu ne demesin"). Şimdilik makine sesiyle okuma taşır: Adım adım, konu anlatımı ve klavye oyununun sesli anlatımı.
// İlk dokunuşta ne demek olduğu bir kez söylenir.
const betaTag = () => h('span', { class: 'beta-tag' }, 'BETA');
let betaTold = false;
function betaTell() {
  if (betaTold || typeof toast !== 'function') return;
  betaTold = true;
  toast('Sesli okuma deneme aşamasında: şimdilik makine sesi okuyor.');
}
function stepSpeak(text) {
  if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance !== 'function') return;
  const voice = stepVoice(typeof LANG === 'string' ? LANG : 'tr');
  if (!voice) {
    if (typeof toast === 'function') toast('Bu cihazda Türkçe okuma sesi yüklü değil. Windows\'ta Ayarlar → Saat ve dil → Konuşma bölümünden Türkçe ses eklenebilir.');
    return;
  }
  betaTell();
  // Fransızca anlatımda “ ” içindeki İngilizce, İngilizce sesle okunur (Fransa'nın İngilizce konuları).
  const en = LANG === 'fr' && typeof listenVoice === 'function' ? listenVoice() : null;
  speechSynthesis.cancel();
  text.replace(/[\u{1F300}-\u{1FAFF}]/gu, '').split(en ? /“([^”]*)”/ : /(?!)/).forEach((part, i) => {
    if (!/[\p{L}\p{N}]/u.test(part)) return;
    const u = new SpeechSynthesisUtterance(part);
    u.voice = i % 2 ? en : voice;
    u.lang = u.voice.lang;
    u.rate = i % 2 ? 0.8 : 0.9;
    speechSynthesis.speak(u);
  });
}
// Adım adım anlatım: adımlar tek tek açılır (öncekiler üstte kalır), her adımda sesli okuma ve şekil.
function stepsView(steps) {
  let shown = 1;
  const box = h('div', { class: 'steps-box stack', role: 'region', 'aria-label': 'Adım adım anlatım' });
  const comma = !(typeof LANG === 'string' && LANG === 'en');
  const canSay = 'speechSynthesis' in window && typeof SpeechSynthesisUtterance === 'function';
  const paint = () => {
    const more = shown < steps.length;
    fill(box,
      h('div', { class: 'spread' }, h('b', { class: 'small' }, '🪜 Adım adım'), h('span', { class: 'small muted num' }, `Adım ${shown} / ${steps.length}`)),
      h('ol', { class: 'steps-list' }, steps.slice(0, shown).map((st, i) => {
        const figHtml = stepFigure(st.fig, comma), fig = figHtml ? h('div', { class: 'step-fig own-text' }) : null;
        if (fig) fig.innerHTML = figHtml;
        const text = h('p', { class: 'own-text' }, st.text), card = h('div', { class: 'term-slot' });
        if (typeof termMark === 'function' && steps.topicId) termMark(text, st.text, steps.topicId, card);
        return h('li', { class: 'step' + (i === shown - 1 ? ' now' : '') },
          h('div', { class: 'step-row' }, text,
            canSay ? h('button', { class: 'ghost small step-say', 'aria-label': 'Sesli oku', onclick: () => stepSpeak(st.text) }, '🔊', betaTag()) : null),
          card, fig, i === shown - 1 && typeof stuckAsk === 'function' ? stuckAsk(steps, st) : null);
      })),
      h('div', { class: 'row' },
        shown > 1 ? h('button', { class: 'ghost small', onclick: () => { shown--; paint(); } }, '‹ Önceki adım') : null,
        more ? h('button', { class: 'primary small', onclick: () => { shown++; paint(); box.querySelector('.step.now')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } }, 'Sonraki adım ›')
          : h('button', { class: 'small', onclick: () => { shown = 1; paint(); } }, 'Baştan anlat')));
  };
  paint();
  return box;
}
