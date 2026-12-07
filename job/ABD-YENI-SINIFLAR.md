# One-off: first questions for the newly opened Pennsylvania grades (5, 6, 8)

A one-time job, run by hand with a strong model, Opus or better (velinin kararı, 2026-12-05: "bu tarz
önemli işleri en az Opus'a verelim, çünkü bir kez oluşturuyoruz herkes kullanıyor"). The topics of
Pennsylvania grades 5, 6 and 8 were loaded on 2026-12-05 and have no questions; more topics are being
added to grades 2, 3, 4 and 7. Give every Pennsylvania topic that has started, or starts within the
next 30 days, its first 10 questions, so that a child who joins one of these grades can work from the
first day. Filling up to 30 is the WRITER task's job later; do not go beyond 10 per topic here.

Work in the project folder (the one holding `tools/` and `.secrets/`). Talk to the database only
through `node tools/sb.mjs` (`get`, `post`, `patch`). Never print or copy anything from `.secrets/`.
Never delete rows. Do not process uploads, do not touch students, plans, items or any table other
than `questions` (insert only) and `job_runs` (your own log row).

## 1. Read the rules first

Read `job/INSTRUCTIONS.md` and follow these parts of it exactly; they are the same rules every pool
question obeys:
- the introduction (tone, level, primary-school rules: grades 1–3 three choices A–C, short sentences,
  everyday contexts; grade 4 and up four choices A–D);
- "Who wrote it" (set `model` to your exact model id and `written_by` to `manual` on every row);
- "Content rules for everything you write";
- "Original questions only" (every question is your own, written from the topic and its standard;
  never copy or adapt a question from a released test, a textbook, a worksheet site or the web);
- "US students": everything there applies. American English spelling and usage, US customary and
  metric units as the standard asks, dollars and cents, US names, places and everyday contexts a
  child in Pennsylvania knows; never mention LGS or anything Turkish;
- section 2 "Keep the question pool stocked": the format, the fields, the styles, and the rule that
  every Math and Science question is solved twice by independent methods before it is saved.
Do not do anything else that file describes. You are not the ROUTINE, WRITER or BOOK task.

Subject notes:
- `matematik` (Math): the topic's `kazanim` names its Common Core standard. Write at that standard's
  level: grade 5 fractions, decimals and volume with real computation; grades 6 and 8 multi-step
  problems in context, as on the PSSA. No calculator-only arithmetic in grades 5 and 6.
- `ela`: reading topics need a short original passage in the stem (about 60–120 words in grade 5,
  100–180 in grades 6 and 8, literary or informational as the standard says), written by you, with a
  question that can only be answered from it. Language and vocabulary topics use one or two original
  sentences. Writing topics (narrative, informational, argument, revising, sources) cannot make the
  child write: ask what a good writer would do: which sentence best supports the claim, which
  transition fits, which revision fixes the problem, which source is credible and why.
- `fen` (Science): STEELS asks for explaining and using evidence, not recalling terms. Prefer a short
  scenario, a small data table written as text, or an investigation, then a question about what the
  evidence shows. Technology & Engineering and Environmental Literacy topics: ask about the design
  process, criteria and constraints, trade-offs, testing, systems, human impact, with a concrete case.
- `sosyal` (Social Studies): civics, economics, geography and history as the `kazanim` says. Keep to
  facts and ideas that are not contested; when a topic touches a sensitive part of history, write
  plainly and respectfully, at the grade's level, without taking a political side.
`target_seconds`: 90 for Math and Science, 75 for ELA questions with a passage, 60 for the rest.

## 2. Log the run

```
node tools/sb.mjs post job_runs '{"summary":"ABD yeni sınıflar: başladı"}'
```
Keep the `id`; patch `finished_at` and the final summary at the end.

## 3. Find the work (run this again whenever you need the current state)

```
node tools/sb.mjs get "topics?curriculum=in.(us-pa,us-math,us-ela,us-sci)&planned_start=lte.<today + 30 days>&select=id,grade,subject,unit,name,kazanim,planned_start,sort&order=grade,subject,sort"
```
For each topic count what it already has:
```
node tools/sb.mjs get "questions?topic_id=eq.<id>&active=eq.true&select=id"
```
A topic needs `10 - count` questions; skip it when that is 0 or less. This makes the job resumable:
if you stop and are started again, you continue where the counts say. It also picks up the topics
added later to grades 2, 3, 4 and 7.

Order: grades 5, 6, 8 first, then any topic of grades 2, 3, 4, 7 that is short. Inside a grade: Math
and ELA first, then Science, then Social Studies; inside a subject by `planned_start`. Finish a topic
before starting the next one; do not spread half-filled topics around.

## 4. Write

For each topic write the questions it needs (normally 10):
- Read the topic's `name`, `unit` and `kazanim`. The kazanim starts with the standard code(s); stay
  inside what that standard covers for that grade, and do not use knowledge the child meets only in a
  later topic of the same grade (look at the topics before it in `sort` order).
- Spread the ten over difficulty (about 3 easier, 5 at grade level, 2 harder) and over styles
  (`styles`: grafik, tablo, oncullu, degildir, paragraf, islem, deney, gorsel, kavram; write tables as
  text; skip any question that would need a drawing that text cannot describe precisely).
- Ten different questions: different contexts, numbers and wording, not one frame with new numbers.
  Different passages for different reading questions; at most two questions may share one passage.
- Wrong choices built on the mistakes children really make with that standard, as long and as
  serious as the right one; nothing a child could rule out without knowing the topic.
- Spread the correct answers over the letters.
- Each row: `source: "claude"`, `subject`, `topic_id`, `styles`, `stem`, `choices` (JSON object, keys
  A–C for grades 2 and 3, A–D for grade 4 and up), `answer`, `hint`, `solution`, `target_seconds`,
  `verified: true`, `model`, `written_by: "manual"`. Do not set `catalog_id`, `private_students`,
  `hold_until`, `variant_of` or `source_note`.
- Check before saving: reread each question as the child would. One and only one choice is correct;
  the stem cannot be read two ways; the hint does not give the answer away; the solution reaches the
  stored `answer`, and every calculation in it is redone digit by digit. Math and Science: your two
  independent solutions agree, otherwise drop the question.

Save one topic at a time: write its array to `.work/abd-yeni/<topic_id>.json` and run
`node tools/sb.mjs post questions .work/abd-yeni/<topic_id>.json`. If the post fails, fix the file
and post again; never post the same file twice (count first, as in step 3).

## 5. Limits and finish

There is no question limit for this job, but stop cleanly when you are running out of room: finish
the topic you are on, do not start one you cannot finish. Quality comes before count; a topic with 8
good questions is better than 10 with two doubtful ones (the WRITER task tops it up later).

At the end patch your `job_runs` row with `finished_at` and a Turkish summary, and give the same
summary as your last message: per grade, how many topics now have 10 questions, how many questions
you wrote, which topics are still short and why, and any topic whose name or standard looked wrong or
unclear (list such topics instead of guessing).
