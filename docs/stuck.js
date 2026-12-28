/* "Burayı anlamadım" on a step of a step-by-step solution (the parent's idea, 2026-12-28: "let us take the question the
   child is stuck on; if similar ones come, we add a clearer explanation under it"). One tap marks where it went wrong; a
   short note is optional. It changes no result, no schedule and no bronze (supabase/step-help.sql). What can help right
   away is offered at once: the word cards of that step and the topic's lesson. When a step has a clearer explanation
   ("more", written by the job), that opens first. The parent sees the marked steps in the report (stuckBox). */

const STUCK_KINDS = [
  ['word', 'Bir kelimeyi bilmiyorum'],
  ['how', 'Nasıl yapıldığını anlamadım'],
  ['why', 'Neden böyle yaptık?'],
  ['all', 'Hiçbir yerini anlamadım'],
];
const STUCK_NOTE = 200; // longest note; the database has the same limit

// The button under the open step. Null when there is nothing to offer: a teacher cannot mark, and a step given on the page
// (not from the pool) has no question to mark.
function stuckAsk(steps, st) {
  const canAsk = !!steps.qid && !!sid() && ['student', 'parent'].includes(state.profile?.role);
  if (!canAsk && !st.more) return null;
  const slot = h('div', { class: 'stuck-slot' });
  const mine = () => (st.asked?.sid === sid() ? st.asked : null);
  const close = () => fill(slot, h('button', { type: 'button', class: 'ghost small stuck-open', onclick: open },
    mine() ? '✓ Burayı anlamadım dedin' : '🤔 Burayı anlamadım'));
  const open = () => {
    fill(slot, st.more ? stuckMore(st.more, canAsk ? () => fill(slot, stuckForm(steps, st, close)) : null, close) : stuckForm(steps, st, close));
    slot.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  close();
  return slot;
}
const stuckHead = (title, close) => h('div', { class: 'spread' }, h('b', { class: 'small' }, title),
  h('button', { type: 'button', class: 'ghost small term-close', 'aria-label': 'Kapat', onclick: close }, '✕'));
// The clearer explanation of the step.
function stuckMore(more, still, close) {
  const figHtml = stepFigure(more.fig, !(typeof LANG === 'string' && LANG === 'en')), fig = figHtml ? h('div', { class: 'step-fig own-text' }) : null;
  if (fig) fig.innerHTML = figHtml;
  return h('div', { class: 'term-card stuck-card stack' }, stuckHead('💡 Bir de şöyle anlatalım', close),
    h('p', { class: 'own-text' }, more.text), fig,
    still ? h('div', { class: 'row' }, h('button', { type: 'button', class: 'ghost small', onclick: still }, 'Hâlâ anlamadım')) : null);
}
function stuckForm(steps, st, close) {
  const byStudent = state.profile?.role === 'student', who = sid();
  const after = h('div', { class: 'stack', style: 'gap: 6px' });
  const send = async (kind, note) => {
    const { data, error } = await sb.rpc('ask_step_help', { p_student: who, p_question: steps.qid, p_step: st.no, p_kind: kind, p_note: note || null });
    if (error) throw error;
    st.asked = { sid: who, id: data, kind, note: note || (st.asked?.sid === who ? st.asked.note : null) };
  };
  const failed = (e) => {
    console.error(e);
    toast(/step_help_limit/.test(e?.message || '') ? 'Bugünlük çok yer işaretlendi, yarın yine işaretleyebilirsin.' : 'Gönderilemedi, tekrar dene.');
  };
  const chips = STUCK_KINDS.map(([k, label]) => h('button', { type: 'button', class: 'chip', 'data-k': k, 'aria-pressed': 'false', onclick: async () => {
    if (chips.some((c) => c.hidden)) return chips.forEach((c) => { c.hidden = false; }); // only the choice is left: show all again
    chips.forEach((c) => { c.disabled = true; });
    try { await send(k); paint(); } catch (e) { failed(e); }
    chips.forEach((c) => { c.disabled = false; });
  } }, label));
  const paint = () => {
    const asked = st.asked?.sid === who ? st.asked : null;
    chips.forEach((c) => { c.setAttribute('aria-pressed', String(c.dataset.k === asked?.kind)); c.hidden = !!asked && c.dataset.k !== asked.kind; });
    if (!asked) return fill(after);
    const note = h('input', { type: 'text', maxlength: STUCK_NOTE, value: asked.note || '', 'aria-label': 'Aklına takılan',
      placeholder: asked.kind === 'word' ? 'Hangi kelime?' : 'İstersen yaz' });
    const words = h('p', { class: 'small', hidden: true }, 'Altı çizili kelimeye dokun: ne demek olduğu açılır.');
    if (asked.kind === 'word') termsFor(steps.topicId).then((m) => { words.hidden = !termParts(st.text, m).some((x) => x.term); });
    fill(after,
      h('p', { class: 'small' }, h('b', {}, 'Not aldık. '), byStudent ? 'Velin de görür, birlikte bakabilirsiniz.' : 'Raporda, Zayıf konular bölümünde durur.'),
      words,
      h('div', { class: 'stuck-note' }, note, h('button', { type: 'button', class: 'small', onclick: async (e) => {
        const btn = e.currentTarget, text = note.value.trim();
        if (!text) return note.focus();
        btn.disabled = true;
        try { await send(asked.kind, text); toast('Notun eklendi.'); } catch (err) { failed(err); }
        btn.disabled = false;
      } }, 'Ekle')),
      h('p', { class: 'small muted' }, 'Ad, okul ya da telefon yazma.'),
      lessonDetails(steps.topicId, '📖 Konuyu baştan anlat'),
      h('button', { type: 'button', class: 'ghost small muted stuck-undo', onclick: async () => {
        try { await q(sb.from('step_help').delete().eq('id', asked.id)); } catch (e) { return failed(e); }
        st.asked = null;
        close();
      } }, 'Geri al'));
  };
  paint();
  return h('div', { class: 'term-card stuck-card stack' }, stuckHead('Neresini anlamadın?', close), h('div', { class: 'chips' }, chips), after);
}

/* Report: the steps the child (or a parent, together with the child) marked, newest first. No marks, no card. */
function stuckBox() {
  const box = h('section', { class: 'card stack', style: 'gap: 8px', hidden: true });
  box.ready = (async () => {
    const rows = await q(sb.from('step_help').select('asked_by, step_no, step_text, kind, note, updated_at, questions(subject, stem, topics(name))')
      .eq('student_id', sid()).order('updated_at', { ascending: false }).limit(10));
    if (!rows.length) return;
    const kinds = Object.fromEntries(STUCK_KINDS), short = (t, n) => (t.length > n ? t.slice(0, n) + '…' : t);
    fill(box,
      h('h2', {}, 'Adımlarda takıldığı yerler'),
      h('p', { class: 'small muted' }, 'Adım adım çözümde "Burayı anlamadım" denen son 10 yer. Birlikte bakmak için iyi bir başlangıç.'),
      rows.map((r) => h('div', { class: 'stack', style: 'gap: 4px; padding: 8px 0; border-top: 1px solid var(--rule)' },
        h('div', { class: 'spread' },
          h('div', { class: 'row' }, r.questions?.subject ? subjTag(r.questions.subject) : null, r.questions?.topics?.name ? h('span', { class: 'small muted' }, r.questions.topics.name) : null),
          h('span', { class: 'small muted' }, new Date(r.updated_at).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' }))),
        r.questions?.stem ? h('p', { class: 'small muted own-text' }, short(r.questions.stem, 120)) : null,
        h('p', { class: 'small' }, h('b', {}, `${r.step_no}. adım: `), h('span', { class: 'own-text' }, short(r.step_text, 200))),
        h('p', { class: 'small' }, h('span', { class: 'tag amber' }, kinds[r.kind] || r.kind), r.asked_by === sid() ? null : h('span', { class: 'muted' }, ' Veli işaretledi')),
        r.note ? h('p', { class: 'small' }, h('b', {}, 'Notu: '), h('span', { class: 'own-text' }, r.note)) : null)));
    box.hidden = false;
  })().catch(() => {});
  return box;
}
