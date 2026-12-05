# Topic lessons (konu anlatımı)

A shared lesson for a topic: written once, read by every child who studies that topic. It is written
with the strongest model (velinin kararı, 2026-12-05: "Konu anlatımı çalışmasını Fable ile yapacağız";
a wrong lesson teaches every child wrongly). For now only Turkish-curriculum topics (velinin kararı,
2026-12-05: "Şu an için TR'de tutabiliriz bunu"). The lesson teaches in small cards and asks small
questions on the way (velinin isteği, 2026-12-05: "konu anlatımı yaparken arada sorular sorarak
yapabilir miyiz?"): the child reads a card or two, answers a question, sees why, goes on.

Standing rules for every lesson, in every curriculum (velinin kararı, 2026-12-05, resimli anlatımı
görünce: "lütfen kurallarımıza koy, ABD için de benzerlerini yapacağız"). When lessons for US topics
are written, the same rules hold, in English and against that state's standards instead of the MEB
programme:
- It asks on the way: small touch questions between the cards, never a wall of text.
- It starts from what the child knows: prerequisite questions first, and a short refresher (with a
  link to the basic topic's lesson) when the child does not know.
- Two paths: short for a child who is doing well, detailed for a child who struggles.
- It shows, it does not only tell: in grades 1–4 the idea is drawn (a pizza cut into 4 with one slice
  taken out, objects to count, a number line), and the text points at the picture. The minimums are
  in the `fig` rule below and the format checker enforces them.

This file describes how one lesson is written. Which topics to write is given by whoever starts the
work. Lessons are written to files first (`.work/anlatim/<topic_id>.json`, one lesson per file) and
loaded into `topic_lessons` only after they are checked. Do not write to the database yourself unless
you were told to.

## Before you write

Read in `job/INSTRUCTIONS.md`: the introduction (tone, level, primary-school rules), "Content rules
for everything you write" and "Original questions only". They apply to every card and question here.

For each topic you get `id`, `grade`, `subject`, `unit`, `name`, `kazanim` (what the curriculum asks)
and its place in the year. Stay inside the kazanım at that grade (MEB curriculum, the "Türkiye Yüzyılı
Maarif Modeli" programme where it applies to that grade). Do not teach what a later grade teaches, and
do not use knowledge the child meets only later in the same year. When you are not sure whether
something belongs to that grade, leave it out. Teach only what is certain; if a fact, a rule or a
definition is disputed or you cannot state it exactly, do not put it in the lesson.

## The lesson

One JSON object per topic:

```
{
  "topic_id": "g3.fen.maddenin-halleri",
  "summary": "Bu konuda maddelerin katı, sıvı ve gaz hâllerini tanıyacaksın.",
  "pre": [
    {"ask": {"kind": "multi", "q": "...", "items": ["..."], "right": [0, 2], "yes": "..."},
     "brush": "...", "topic_id": "g2.hayat...."}
  ],
  "cards": [
    {"text": "..."},
    {"text": "...", "fig": {"type": "table", "head": ["Hâl", "Örnek"], "rows": [["Katı", "taş"]]}},
    {"text": "...", "ask": {"kind": "choice", "q": "...", "choices": {"A": "...", "B": "...", "C": "..."},
                            "answer": "B", "yes": "...", "no": "..."}},
    ...
  ],
  "model": "<your exact model id>",
  "written_by": "manual"
}
```

- `pre` (the ground under the topic; velinin isteği, 2026-12-05: "çocuğa basit kavramları soralım,
  bilmiyorsa eğitimi daha başa yönlendirelim; toplamayı bilmiyorsa çarpmayı öğrenemez, önce toplamayı
  öğrenmesi onu mutlu eder"): before the first card the lesson asks 1 to 3 small questions about what
  this topic stands on, the simplest first. Each is
  `{"ask": {...}, "brush": "...", "topic_id": "g2.matematik.toplama"}`:
  - `ask`: one of the kinds below, with `q` and `yes` (no `no` here). It asks the earlier idea itself
    in its plainest form (for division: a multiplication fact and a "paylaştırma" with objects; for
    "Maddenin hâlleri" in grade 4: telling a solid from a liquid), never the new topic.
  - `brush`: shown when she does not know it: the earlier idea taught again from the start in three
    or four short sentences with one example (at most 400 characters), so that she can go on. Kind,
    never a reproach: not knowing it is normal and this is where we start. The app prints "Sorun
    değil, buradan başlayalım." above it, so do not open the `brush` with those words.
  - `topic_id`: the id of the topic that teaches this earlier idea, chosen from the list of all topics
    you were given (same subject, an earlier topic of the same grade or a lower grade); the app offers
    that topic's lesson first when it exists. Leave it out when no topic fits; never guess an id.
  Math lessons: 2 or 3 `pre` items. Other subjects: 1 or 2. Pick what the topic truly needs; a child
  who lacks it could not follow the cards.
- `summary`: one sentence to the child, at most 160 characters: what she will be able to do.
- `cards`: 7 to 10 cards. One idea per card. `text` is at most 320 characters: two to four short
  sentences in the child's words (grade 3: very short sentences, everyday words; grade 4: a little
  longer). Speak to the child ("sen"). Warm, never "kolay", "basit" or "çok kolay"; no exclamation
  storms, at most one emoji per card and only where it helps.
- Order: start from something the child already knows from daily life; then the idea; then an example
  worked slowly; then the usual mistake children make and how to avoid it; end with a card that sums
  up in two or three lines what to remember ("Aklında kalsın: ...").
- Every new term is explained the first time it appears, with an example. Use the terms the MEB
  textbooks use for that grade.
- Math: every example is computed by you twice, by two different methods, before you write it; show
  the working step by step, numbers small enough to follow in the head. Turkish number writing
  (decimal comma, "×" and "÷", "TL").
- `extra` (two paths through one lesson; velinin isteği, 2026-12-05: "iyi öğrenciye daha az detaylı anlatım,
  kötü öğrenciye detaylı anlatım"): mark with `"extra": true` the cards a child who is doing well can
  skip: the slow second example, the extra everyday comparison, the longer walk through the usual
  mistake. The cards without it are the short path. The app shows the short path to a child who knows
  the `pre` questions and has been answering that subject well, and all cards to a child who misses a
  `pre` question, has been struggling in that subject, or makes several mistakes in the questions on
  the way (then the remaining `extra` cards appear). The child is never told which path she is on.
  - 2 to 4 `extra` cards in a lesson; the first card and the last card ("Aklında kalsın") are never
    `extra`.
  - The short path must read as a complete lesson on its own: read only the cards without `extra`, in
    order, and check that every term is still introduced before it is used, nothing refers to a card
    that was skipped ("az önceki örnekte" pointing at an `extra` card), and each `ask` on those cards
    can be answered from those cards alone.
  - At least 3 of the `ask` questions, of at least 2 kinds, sit on cards without `extra`.
  - An `extra` card may carry an `ask` (more practice for the child who needs it).
- `fig`: show it, do not only say it (velinin isteği, 2026-12-05, bir kesir anlatımına bakarken: "biraz
  daha görsel olsaydı; pizzayı 4'e bölmüş olsaydık, 1 tanesi çocuğun elinde, giden dilim kesikli
  çizgiyle görünseydi... o yaş grubuna hitap etmeliyiz"). A child of this age understands a picture
  before a sentence. Whenever a card talks about something that can be drawn with the figure types,
  it carries the drawing, and the text then points at it ("Resme bak: ..."). Primary school (grades
  1–4): at least 4 cards of a Math lesson and at least 3 cards of any other lesson carry a `fig`;
  never the same figure twice. A `pre` item's `brush` should carry a `fig` too when the idea can be
  drawn (`{"ask": ..., "brush": "...", "fig": {...}}`); in Math always.
  Exactly the figure types of section 1h of `job/INSTRUCTIONS.md` (numberline, fraction, bars, grid,
  groups, shape, table, mark, pie, icons) with the same fields and limits, nothing else:
  - `pie` for anything round cut into equal slices (fractions with pizza, pasta, elma; taken slices are
    shown pulled out with a dashed gap where they were);
  - `icons` for things to count, share, take away or group (elma, kalem, bilye, para, yıldız) and, in
    other subjects, for a row of small pictures that carries meaning (☀️ 🌧️ ❄️ for weather; 🧲 for a
    magnet); only plain, common emoji, one per row;
  - `fraction`, `numberline`, `bars`, `grid`, `groups`, `shape` for the Math ideas they draw;
  - `table` and `mark` for words, sorting and sentences; a table does not count toward the minimum
    in Math, where a real drawing is wanted.
  Numbers and labels in the figure match the text exactly. How figures really draw (found by the
  first visual review, 2026-12-05): the code cuts long labels (a `bars` row label and a numberline
  jump label at 12 characters, an `icons` label at 40; the checker reports a cut label); all rows
  of one `bars` figure share one scale, so rows that are equal in value must have equal totals in
  the same unit, and a part without `tone` takes its colour from its position; give an `icons` row
  of more than 8 a `per`; an icon is one emoji from Unicode 11 or older (no 🪨, 🧊, no joined
  family emojis) whose meaning matches its label. A figure never shows the answer to the question
  on its own card. Do not describe in words a picture the
  child cannot see ("aşağıdaki pizzada" without a `fig`). Tables: at most 4 columns and
  6 rows, cell texts short (at most 28 characters), because they are read on a phone.
- `ask` (the questions on the way; velinin isteği, 2026-12-05: "interaktif istiyorum, özellikle küçük
  çocuklar için, 4. sınıfa kadar"): the child does something with her finger, not only reads. 4 or 5
  cards of the lesson carry an `ask`; the first one comes by the third card at the latest, the last
  card but one carries one too; spread them, never all at the end. At least three different kinds in
  one lesson, and at most two of them `choice`. The question checks the idea just taught on that card
  or the one before, on a new example, not memory of wording. Kinds (`kind`):
  - `choice`: tap one. `{"kind":"choice","q":"...","choices":{"A":"...","B":"...","C":"..."},"answer":"B"}`.
    Grade 3 exactly A, B, C; grade 4 exactly A, B, C, D; each at most 70 characters, about the same
    length, the wrong ones built on the mistakes children really make. Spread the correct letters.
  - `multi`: tap every one that fits. `{"kind":"multi","q":"Hangileri sıvıdır? Hepsine dokun.",
    "items":["süt","taş","zeytinyağı","kalem","limonata"],"right":[0,2,4]}`. 4 to 6 items, each at most
    24 characters; `right` holds the positions (from 0) of the correct ones: at least 2, never all.
  - `sort`: put each one in its box. `{"kind":"sort","q":"Her birini doğru kutuya koy.",
    "buckets":["Katı","Sıvı","Gaz"],"items":[{"t":"buz","b":0},{"t":"su","b":1},{"t":"su buharı","b":2},
    {"t":"taş","b":0}]}`. 2 or 3 boxes (names at most 16 characters), 4 to 6 items (at most 24
    characters), `b` the position of the right box; every box gets at least one item; no item that
    could fairly go in two boxes.
  - `order`: put in order. `{"kind":"order","q":"Küçükten büyüğe sırala.","items":["1 g","1 kg","1 ton"]}`.
    3 to 5 items (at most 30 characters), written in the CORRECT order (the app shuffles them); only
    one order may be right.
  - `number`: write the number. `{"kind":"number","q":"3 m kaç santimetredir?","answer":300,"unit":"cm"}`.
    `answer` a whole number from 0 to 100000 the child can find in her head or with a short written
    step; `unit` optional, at most 8 characters. Good for Math; not for anything with two valid forms.
  Every `ask` also has:
  - `q`: at most 200 characters; says what to do ("dokun", "sırala", "kutuya koy", "yaz").
  - `yes`: shown when she gets it right: one or two sentences saying why (at most 200).
  - `no`: shown when she gets it wrong: a kind hint that points back to the idea without giving the
    answer (at most 200); she then tries again.
  - Never ask something the lesson has not taught yet. Never a trick question. One and only one
    correct solution, beyond doubt.
  - The card's `text` must not contain the answer to its own `ask` word for word.
- English lessons (`ingilizce`): the explanation is in Turkish, the English words and sentences being
  taught are in English, each with its Turkish meaning the first time; the `ask` may be in English at
  the level of the unit.
- Din Kültürü: only what the MEB textbook of that grade teaches, in its own respectful, plain
  language; prayers and terms spelled as the textbook spells them; nothing about other beliefs, no
  comparison, no opinion.
- Hayat Bilgisi and Sosyal Bilgiler: facts that are certain, everyday examples from a child's life in
  Türkiye; no politics, no real people other than those the curriculum itself names.

## Check before you save

Reread each lesson as the child would, card by card:
- Could a child of that grade follow it alone, on a phone, without an adult?
- Is every sentence true as written, and is every calculation redone digit by digit?
- Does each `ask` have exactly one right solution, can it be answered from what was taught before it,
  and do `yes` and `no` fit it?
- Do the limits hold (card count, lengths, choice letters for the grade, figure types)?
Then validate the file: `node tools/lesson-check.mjs --topics .work/anlatim/tum-konular.json .work/anlatim/<topic_id>.json`
must print `ok`.
A lesson you are not sure about is not saved: list the topic and the doubt in your report instead.
