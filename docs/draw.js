/* Karalama kâğıdı (çocukların isteği, 2026-12-16: "ekranın bir kısmı karalama için olsa… soruyu işaretleyebilsek, kenarda
   matematik çözebilsek, tablet kalemi ya da parmakla"). Soru ekranında ve denemede üstteki "Kalem" düğmesi açar.
   - Geniş ekranda (700 piksel ve üstü) soru solda, kareli kâğıt sağda durur; telefonda kâğıt alttan açılır.
   - Kalem ve fosforlu hem kâğıda hem sorunun üstüne çizer. Çizimler yalnızca bu cihazın belleğinde, soru başına tutulur;
     hiçbir yere kaydedilmez ve gönderilmez. Oturum ya da deneme bitince silinir.
   - Tablet kalemi bir kez görülünce parmak çizmez, sayfayı kaydırır: avuç izi çizgi bırakmasın. İki parmak her zaman kaydırır.
   - Görsel hafıza sorusunda (bilsemIsMemory) yoktur: şekiller kâğıda kopyalanırdı. */
const INK_WIDE = 700;
const INK_TOOLS = [['pen', '✏️', 'Kalem'], ['mark', '🖍️', 'Fosforlu'], ['erase', '🧽', 'Silgi']];
const ink = {
  store: new Map(), // soru → { strokes, undo }
  key: null, card: null, cardCanvas: null, pad: null, panel: null, btn: null, watch: null,
  open: false, tool: 'pen', penSeen: false, penAt: 0, live: null,
};
const inkWide = () => window.innerWidth >= INK_WIDE;
const inkNow = () => {
  if (!ink.store.has(ink.key)) ink.store.set(ink.key, { strokes: [], undo: [] });
  return ink.store.get(ink.key);
};

// Her render'da (app.js): bölünmüş düzen kalkar; soru çözülmüyorsa çizimler silinir.
function inkReset() {
  ink.watch?.disconnect();
  // Yeni düğme ve kâğıt render'dan önce kurulmuş olur; onlara dokunulmaz.
  Object.assign(ink, { key: null, card: null, cardCanvas: null, watch: null, live: null });
  app.classList.remove('ink-split', 'ink-sheet');
  if (!state.session && !state.exam) { ink.store.clear(); ink.open = false; }
}

function inkButton() {
  ink.btn = h('button', { class: 'ghost ink-toggle', 'aria-pressed': 'false', 'aria-label': 'Karalama kâğıdı', onclick: () => inkOpen(!ink.open) },
    h('span', { 'aria-hidden': 'true' }, '✏️'), h('span', { class: 'ink-word' }, 'Kalem'));
  return ink.btn;
}

function inkPanel() {
  const tools = INK_TOOLS.map(([id, sign, label]) => h('button', { class: 'ink-tool', 'data-tool': id, 'aria-pressed': String(ink.tool === id), 'aria-label': label,
    title: label, onclick: () => { ink.tool = id; tools.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === id))); } }, sign));
  ink.pad = h('canvas', { class: 'ink-pad', 'aria-label': 'Karalama alanı' });
  inkListen(ink.pad, 'pad');
  ink.panel = h('section', { class: 'ink-panel', hidden: true, 'aria-label': 'Karalama kâğıdı' },
    h('div', { class: 'ink-bar' }, tools,
      h('span', { class: 'ink-gap' }),
      h('button', { class: 'ink-tool', 'aria-label': 'Geri al', title: 'Geri al', onclick: () => {
        const s = inkNow();
        if (s.undo.length) { s.strokes = s.undo.pop(); inkPaint(); }
      } }, '↩️'),
      h('button', { class: 'ink-tool', 'aria-label': 'Hepsini sil', title: 'Hepsini sil', onclick: () => {
        if (inkNow().strokes.length) inkChange([]); // yanlışlıkla basarsa "Geri al" geri getirir
      } }, '🗑️'),
      h('button', { class: 'ink-tool', 'aria-label': 'Kapat', title: 'Kapat', onclick: () => inkOpen(false) }, '✕')),
    ink.pad);
  return ink.panel;
}

// Soru ekrana geldiğinde: key soru kimliği, card sorunun kutusu. Geniş ekranda kâğıt açık bırakıldıysa açık kalır;
// telefonda şıkları örttüğü için her soruda kapalı başlar.
function inkShow(key, card) {
  ink.key = key;
  ink.card = card;
  ink.live = null;
  ink.cardCanvas = h('canvas', { class: 'ink-over', 'aria-hidden': 'true' });
  inkListen(ink.cardCanvas, 'card');
  card.classList.add('ink-card');
  card.append(ink.cardCanvas);
  ink.watch?.disconnect();
  ink.watch = new ResizeObserver(inkPaint);
  [card, ink.pad].forEach((el) => ink.watch.observe(el));
  inkOpen(ink.open && inkWide());
}

function inkOpen(open) {
  if (!ink.card || !ink.panel) return;
  ink.open = open;
  ink.panel.hidden = !open;
  ink.btn?.setAttribute('aria-pressed', String(open));
  app.classList.toggle('ink-split', open);
  app.classList.toggle('ink-sheet', open);
  ink.card?.classList.toggle('inking', open);
  // Kâğıt, yapışkan üst çubuğun altında durur (denemede çubuk bir satır daha uzundur).
  app.style.setProperty('--ink-top', `${(app.querySelector(':scope > .qhead')?.offsetHeight || 60) + 10}px`);
  inkPaint();
}
// Şık seçilince telefonda kâğıt kapanır: "Cevabı gönder" altında kalmasın. Çizimler durur.
function inkPicked() { if (ink.open && !inkWide()) inkOpen(false); }

// ---- çizim

function inkChange(strokes) {
  const s = inkNow();
  s.undo.push(s.strokes);
  if (s.undo.length > 60) s.undo.shift();
  s.strokes = strokes;
  inkPaint();
}
function inkFit(canvas, w, hgt) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const pw = Math.round(w * dpr), ph = Math.round(hgt * dpr);
  if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
  const c = canvas.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, w, hgt);
  return c;
}
// Sorunun üstündeki çizimin noktaları kutunun genişliğine oranla saklanır (görselle birlikte büyür, küçülür); kâğıttakiler pikseldir.
function inkStroke(c, s, scale, color) {
  const p = s.pts;
  c.globalAlpha = s.tool === 'mark' ? 0.42 : 1;
  c.strokeStyle = c.fillStyle = s.tool === 'mark' ? '#ffd21f' : color;
  c.lineWidth = s.tool === 'mark' ? 18 : 2.6;
  c.lineCap = c.lineJoin = 'round';
  c.beginPath();
  if (p.length < 2) { c.arc(p[0][0] * scale, p[0][1] * scale, c.lineWidth / 2, 0, 7); c.fill(); return; }
  c.moveTo(p[0][0] * scale, p[0][1] * scale);
  for (let i = 1; i < p.length - 1; i++) {
    c.quadraticCurveTo(p[i][0] * scale, p[i][1] * scale, ((p[i][0] + p[i + 1][0]) / 2) * scale, ((p[i][1] + p[i + 1][1]) / 2) * scale);
  }
  c.lineTo(p.at(-1)[0] * scale, p.at(-1)[1] * scale);
  c.stroke();
}
function inkPaint() {
  if (!ink.card?.isConnected || !ink.pad) return;
  const all = [...inkNow().strokes, ...(ink.live?.stroke ? [ink.live.stroke] : [])];
  const color = getComputedStyle(app).getPropertyValue('--accent').trim() || '#2448b8';
  // Sorunun üstü: metnin ve görselin bittiği yere kadar (altındaki ipucu ve anlatım düğmeleri serbest kalır).
  const w = ink.card.clientWidth;
  const last = [...ink.card.querySelectorAll(':scope > .stem, :scope > .qimg')].filter((e) => !e.hidden).at(-1);
  const hgt = last ? last.offsetTop + last.offsetHeight + 8 : ink.card.clientHeight;
  ink.cardCanvas.style.height = `${hgt}px`;
  const cc = inkFit(ink.cardCanvas, w, hgt);
  // Kâğıt kapanınca ya da tablet döndürülünce kutunun genişliği değişir, yazı başka yerden bölünür, işaret kayardı: eski
  // genişliğe dönene kadar gösterilmez. Yalnızca görselli soruda çizim görselle birlikte büyür, hep gösterilir.
  const text = !!ink.card.querySelector(':scope > .stem');
  all.filter((s) => s.on === 'card' && (!text || Math.abs(s.w - w) < 3)).forEach((s) => inkStroke(cc, s, w, color));
  if (ink.open) {
    const pc = inkFit(ink.pad, ink.pad.clientWidth, ink.pad.clientHeight);
    all.filter((s) => s.on === 'pad').forEach((s) => inkStroke(pc, s, 1, color));
  }
}

// Silgi dokunduğu çizgiyi bütün olarak siler.
function inkErase(on, x, y, scale) {
  const near = (s) => s.on === on && s.pts.some((p, i) => {
    const a = s.pts[Math.max(0, i - 1)], ax = a[0] * scale, ay = a[1] * scale, dx = p[0] * scale - ax, dy = p[1] * scale - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - ax - t * dx, y - ay - t * dy) < (s.tool === 'mark' ? 14 : 11);
  });
  const s = inkNow(), left = s.strokes.filter((k) => !near(k));
  if (left.length === s.strokes.length) return;
  if (ink.live.erased) { s.strokes = left; inkPaint(); } // bir silme hareketi tek "Geri al"
  else { ink.live.erased = true; inkChange(left); }
}

function inkListen(canvas, on) {
  const fingers = new Map(); // ekrandaki parmaklar: kaydırma için
  let scrolling = false;
  const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const add = (e) => {
    const scale = on === 'card' ? ink.card.clientWidth : 1;
    const [x, y] = at(e);
    if (ink.tool === 'erase') return inkErase(on, x, y, scale);
    const p = [x / scale, y / scale], pts = ink.live.stroke.pts, q0 = pts.at(-1);
    if (!q0 || Math.hypot(p[0] - q0[0], p[1] - q0[1]) * scale > 1) pts.push(p);
  };
  canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false }); // iPad: büyüteç ve kaydırma araya girmesin
  canvas.addEventListener('pointerdown', (e) => {
    if (!ink.open || (e.pointerType === 'mouse' && e.button)) return;
    e.preventDefault();
    if (e.pointerType === 'pen') { ink.penSeen = true; ink.penAt = Date.now(); }
    if (e.pointerType === 'touch') {
      fingers.set(e.pointerId, e.clientY);
      if (ink.penSeen || fingers.size > 1) { // avuç içi ya da ikinci parmak: çizme, kaydır
        scrolling = true;
        if (ink.live?.touch) { ink.live = null; inkPaint(); }
        try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* önemli değil */ }
        return;
      }
      if (scrolling) return;
    }
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* önemli değil */ }
    ink.live = { id: e.pointerId, touch: e.pointerType === 'touch', stroke: ink.tool === 'erase' ? null : { on, tool: ink.tool, w: ink.card.clientWidth, pts: [] } };
    add(e);
    inkPaint();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'pen' && e.buttons) ink.penAt = Date.now();
    if (scrolling && fingers.has(e.pointerId)) {
      const dy = fingers.get(e.pointerId) - e.clientY;
      fingers.set(e.pointerId, e.clientY);
      if (e.pointerId === fingers.keys().next().value) window.scrollBy(0, dy);
      return;
    }
    if (ink.live?.id !== e.pointerId) return;
    const steps = e.getCoalescedEvents?.() || [];
    (steps.length ? steps : [e]).forEach(add);
    if (ink.live.stroke) inkPaint();
  });
  const end = (e) => {
    fingers.delete(e.pointerId);
    if (!fingers.size) scrolling = false;
    if (ink.live?.id !== e.pointerId) return;
    const { stroke } = ink.live;
    ink.live = null;
    if (stroke?.pts.length && e.type === 'pointerup') inkChange([...inkNow().strokes, stroke]);
    else inkPaint();
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
}

// Kalemle yazarken avuç içi bir şıkka değerse seçilmesin.
document.addEventListener('click', (e) => {
  if (ink.open && e.pointerType === 'touch' && Date.now() - ink.penAt < 400) { e.preventDefault(); e.stopPropagation(); }
}, true);
