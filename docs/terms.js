/* Word cards inside step-by-step solutions (the parent's idea, 2026-12-28: "I don't know what asal means; the word could be
   a link"). A known math word in a step gets a dotted underline; tapping it opens a short card under that step, so the
   question stays on screen. The card says what the word means, gives an example and sometimes a drawing (the step figures),
   and offers the topic's lesson when there is one. Each word is written once, in docs/terms-tr.json, and works in every
   step it appears in. Turkish curriculum only for now. Nothing is written to the database. */

/* Terms: pure part (tools/test-terms.mjs tries it) */

// Turkish noun endings that may follow a stem: plural, possessive, case, -ki, -dır. Anything else is another word ("üst", "payla…").
const TERM_ENDINGS = /(?:l[ae]r)?(?:[ıiuü]m[ıiuü]z|[ıiuü]n[ıiuü]z|[ıiuü]m|[ıiuü]n|s?[ıiuü])?(?:n?[dt][ae]n?|[ny]?[ae]|n?[ıiuü]n|[ny]?[ıiuü]|y?l[ae]|nc[ae])?(?:ki)?(?:l[ae]r)?(?:[dt][ıiuü]r|d[ıiuü])?/.source;
const TERM_MAX = 4; // most words marked in one step, so the text stays readable
// The subject a topic's words come from: "matematik.uslu-ifadeler" → matematik. Other grades and curricula have a prefix: none yet.
const termSubject = (topicId) => (/^[a-z]+(?=\.[a-z])/.exec(String(topicId || '')) || [null])[0];
// One matcher for a topic: longest stems first, so "asal çarpan" wins over "asal".
function termMatcher(list, topicId) {
  const stems = (list || []).filter((t) => !t.only || t.only.includes(topicId))
    .flatMap((t) => t.match.map((m) => [m, t])).sort((a, b) => b[0].length - a[0].length);
  if (!stems.length) return null;
  const byStem = new Map();
  for (const [m, t] of stems) if (!byStem.has(m)) byStem.set(m, t);
  return { re: new RegExp(`(?<![\\p{L}\\p{N}])(${[...byStem.keys()].join('|')})${TERM_ENDINGS}(?!\\p{L})`, 'gu'), byStem };
}
// Splits a step's text: [{ text }, { text, term }, …]. A word is marked once per step, where it first appears.
function termParts(text, matcher) {
  const low = text.toLocaleLowerCase('tr');
  if (!matcher || low.length !== text.length) return [{ text }];
  const out = [], seen = new Set();
  let at = 0;
  for (const m of low.matchAll(matcher.re)) {
    const term = matcher.byStem.get(m[1]);
    if (seen.size >= TERM_MAX) break;
    if (seen.has(term.id) || (term.not || []).includes(m[0])) continue;
    seen.add(term.id);
    if (m.index > at) out.push({ text: text.slice(at, m.index) });
    at = m.index + m[0].length;
    out.push({ text: text.slice(m.index, at), term });
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

/* Terms: screen */

let termFile = null;
const termMatchers = new Map();
// The matcher of a topic, or null. The word file is read once, when the first solution is opened; if it cannot be read,
// the steps stay plain text and the next solution tries again.
async function termsFor(topicId) {
  const subject = termSubject(topicId);
  if (!subject) return null;
  if (!termMatchers.has(topicId)) {
    if (!termFile) termFile = fetch(`terms-tr.json?v=${APP_VERSION}`).then((r) => { if (!r.ok) throw new Error('terms'); return r.json(); });
    try { termMatchers.set(topicId, termMatcher((await termFile)[subject], topicId)); } catch (e) { termFile = null; return null; }
  }
  return termMatchers.get(topicId);
}
// Marks the words in a step's paragraph; the card opens in slot. A second tap on the word, or ✕, closes it.
async function termMark(p, text, topicId, slot) {
  const matcher = await termsFor(topicId);
  if (!matcher) return;
  const parts = termParts(text, matcher);
  if (!parts.some((x) => x.term)) return;
  let open = null;
  const show = (btn, term) => {
    open?.setAttribute('aria-expanded', 'false');
    open = btn === open ? null : btn;
    slot.closest('.step')?.classList.toggle('term-on', !!open);
    if (!open) return fill(slot);
    btn.setAttribute('aria-expanded', 'true');
    fill(slot, termCard(term, () => { show(btn, term); btn.focus({ preventScroll: true }); }));
    slot.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  fill(p, parts.map((x) => (x.term
    ? h('button', { type: 'button', class: 'term', 'aria-expanded': 'false', onclick: (e) => show(e.currentTarget, x.term) }, x.text) : x.text)));
}
function termCard(term, close) {
  const figHtml = stepFigure(term.fig, true), fig = figHtml ? h('div', { class: 'step-fig own-text' }) : null;
  if (fig) fig.innerHTML = figHtml;
  const lesson = h('div', {});
  // The first of the word's topics that has a lesson; none, no link.
  lessonIndex().then((ids) => { const id = (term.topics || []).find((t) => ids.has(t)); if (id) lesson.append(lessonDetails(id, '📖 Konuyu baştan anlat')); });
  return h('div', { class: 'term-card stack' },
    h('div', { class: 'spread' }, h('b', { class: 'own-text' }, term.term),
      h('button', { type: 'button', class: 'ghost small term-close', 'aria-label': 'Kapat', onclick: close }, '✕')),
    h('p', { class: 'own-text' }, term.text),
    term.ex ? h('p', { class: 'own-text small' }, term.ex) : null,
    fig, lesson);
}
