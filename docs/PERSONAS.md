# PERSONAS.md — Autoškola kvíz

Personas with concrete journeys, built by the flywheel recipe
(`flywheel/docs/standards/persona-journeys.md`). Each one is a trigger, a constraint and a finish
line in the person's life. They are the test scripts for the persona pass and the lens for
feature selection.

How to use:
- **Testing:** journeys marked `e2e` run in the spec named next to them; `npx playwright test`
  runs all of them and writes the shots to `e2e/shots/`. Journeys marked `gap` say what the product
  cannot do yet; they are not faked.
- **Feature selection:** a feature is buildable only when it names the journey below it serves and
  the step it improves. No match → a new persona with evidence (a real trigger you can name a real
  person for), or the backlog with a `persona:?` tag.

**Evidence and its limits.** The triggers come from the exam rules (zákon 247/2000 Sb.,
zákon 361/2000 Sb., the eTesty format), from the product's own features and from the
competition review in `docs/research/competition-2026-10.md`. No learner has been interviewed,
and traffic is small: 1 to 13 visitors a week in Oct–Nov 2026 (`docs/review/2026-11-28.json`).
No visitor has signed in, so there is no persona for cloud sync across devices. Ages in the
names below are illustrative; only the trigger and the constraint are load-bearing.

---

## P1 · Tereza — a set on the bus (anchor persona)

In driving school, theory exam in a few weeks. She practises on her phone in short gaps: a bus
ride, a break. A set must survive her stop coming up.

- **Trigger:** a spare ten minutes and the phone in hand.
- **Constraint:** one thumb, 390 px, interrupted at any moment; must not repeat what she did.
- **Journey (e2e — `sets.journey.spec.ts`, `resume.journey.spec.ts`, `signature.journey.spec.ts`):**
  1. Home → **Dopravní značky** → "sada 1 z N · otázky 1–20".
  2. Answers 8 questions; each answer shows the right option and **Proč** with the quoted law.
  3. Her stop: **← Konec**. Evening, a fresh load: **Rozpracovaná sada · Zodpovězeno 8 z 20** →
     **Pokračovat** opens question 9, not question 1.
  4. Finishes the set; missed questions return (**Oprava chyb**) until none is left; results
     show the first-try score and **Dalších 20**.
- **Done:** she knows the signs in that set, and nothing she did on the bus was lost.
- **Watch for:** a reload losing the set; the correction round never ending; overflow at 390 px;
  a sign question without its plate (number and official name).

## P2 · Marek — two weeks out, where do I lose points?

Has practised a bit in every okruh and wants to know whether he would pass today, and what to
practise with the time left.

- **Trigger:** the exam date is set by the driving school; the countdown starts.
- **Constraint:** points, not percentages: the exam is 25 questions, 50 points, 43 to pass, and
  Dopravní situace carries 3 × 4 points (eTesty format, see sources).
- **Journey (e2e — `readiness.journey.spec.ts`):**
  1. Home before practice: each okruh says what it carries ("max. 12 bodů") and shows no
     estimate until 10 answers in it.
  2. After practice: **Odhad u zkoušky: 45 z 50 bodů · potřeba 43**, a bar per okruh.
  3. **Nejvíc ztrát** marks the okruh that costs him most → tap → practice starts there.
- **Done:** he spends the two weeks on the okruh that loses him points.
- **Watch for:** an estimate shown from too few answers; more than one okruh marked "Nejvíc
  ztrát"; the estimate disagreeing with the mock exam scoring.

## P3 · Klára — the exam date, and how it went

Knows her date. Wants the app to keep it, and is asked once afterwards how the exam went
(test A: does readiness predict the result).

- **Trigger:** the driving school gives her a date.
- **Constraint:** nothing personal leaves the device; the question comes once, not as nagging.
- **Journey (e2e — `exam-result.journey.spec.ts`):**
  1. Home → **Termín zkoušky** → date in 14 days → survives a reload.
  2. The day after: **Jak dopadla zkouška?** → **Složil(a)** / **Nesložil(a)** / **Ještě ne**.
  3. **Díky za odpověď.** → not asked again.
- **Done:** her answer is counted once, with her readiness bucket at the time.
- **Watch for:** the card returning after an answer; a retake date overwriting the answer for the
  first date; buttons under 44 px.

## P4 · Jiří — back after 12 points

An experienced driver who reached 12 points. To get the licence back he must pass the
přezkoušení z odborné způsobilosti (§ 123d odst. 3 zákona č. 361/2000 Sb.), which includes the
same theory test. He drives well and does not want a course: he wants to know what he no
longer knows.

- **Trigger:** the one-year ban is ending (§ 123d odst. 1); he books the přezkoušení.
- **Constraint:** verification, not discovery; old habits and rules that changed since he
  learned them.
- **Journey (e2e — `personas.spec.ts` P4):**
  1. **Procvičovat** → **Zkušební test**: 25 questions, timer, no answer revealed.
  2. Finishes → **Prospěl(a)** / **Neprospěl(a)**, points out of 50, "Pro úspěch 43 z 50 bodů.",
     a bar per okruh.
  3. **Chybné odpovědi (N)** lists each miss with the right answer.
  4. **Opakovat chyby** → a round of exactly those questions, now with explanations.
- **Done:** he passes the přezkoušení on the first attempt.
- **Watch for:** the exam leaking the right answer before the end; points scored by count
  instead of weight; the mistakes list missing a picture answer. Explanations with a `flag`
  (official answer older than current law) matter most to him: he learned the older rule.

## P5 · Lucie — one question from a search

Met a question she was unsure of (in her driving school's test or a friend's message) and
searched its text. She lands on that question's page, not on the home page.

- **Trigger:** a search for the question text.
- **Constraint:** she came for one answer; the page has to give it, and the reason, before she
  decides to stay. Search engines read the page without JavaScript.
- **Journey (e2e — `personas.spec.ts` P5; no-JS HTML in `seo.spec.ts`):**
  1. Search → `/otazka/13-chodec-smi-vstoupit-na-prechod-pro-chodce/`.
  2. She answers → the right option is marked, **Proč** quotes § 54 odst. 3 zákona č. 361/2000
     Sb. with a link to the paragraph.
  3. **Další** → question 2 of the same okruh, no menu in between.
- **Done:** she knows the answer and the rule behind it; if she stays, she is practising.
- **Watch for:** a question page without its answer in the HTML; the law link pointing at the
  wrong paragraph; the page dropping her on Home.

## P6 · Tereza again — the driving lessons

Theory is mostly done (about 70 % of the bank answered right twice); she starts the practical
lessons and wants to see which skills she has covered.

- **Trigger:** the first lessons with the instructor.
- **Constraint:** the skill list must come from the regulation (vyhláška MD č. 167/2002 Sb.);
  it is still marked provisional in the product record.
- **Journey (e2e — `jizdy.journey.spec.ts`):**
  1. Home shows the Jízdy prompt at ≥ 70 % theory mastery.
  2. **Jízdy** → log a lesson: date, duration, skill chips → **Jízda zaznamenána**.
  3. Checklist and readiness update; leaving and coming back keeps them.
- **Done:** before the driving test she can see which skills were never practised.
- **Watch for:** the log lost on reload; the 70 % threshold drifting from the domain rule.

## P7 · Ahmad — the theory exam with an interpreter (gap)

Lives in Czechia and does not read Czech well. The law lets him take the exam with an
interpreter he pays for, in which case the theory test is held orally (§ 39 odst. 7 zákona
č. 247/2000 Sb.), but only if the interpreter was also at every lesson (odst. 8). A holder of a
licence from a country outside the conventions must also pass the přezkoušení to exchange it
(§ 116 odst. 4 zákona č. 361/2000 Sb.).

- **Trigger:** enrolling in a driving school, or a licence exchange.
- **Constraint:** the official questions exist only in Czech; so does the app.
- **Journey (gap — not automated):**
  1. Opens the app; every label and question is Czech.
  2. Could only use it with a translator app beside it.
- **Done:** not reachable today.
- **Gap:** there is no translation of the bank, and a translation would not be the official
  wording he will hear from the interpreter. This persona is the evidence line for any future
  language work; run it with a real learner before building anything.

---

## Journey ↔ automation map

| Persona | Journey | Where it runs |
|---------|---------|---------------|
| P1 Tereza | set of 20 → resume → correction → results | `e2e/sets.journey.spec.ts`, `e2e/resume.journey.spec.ts`, `e2e/signature.journey.spec.ts` |
| P2 Marek | readiness per okruh vs 43 | `e2e/readiness.journey.spec.ts` |
| P3 Klára | exam date → result once | `e2e/exam-result.journey.spec.ts` |
| P4 Jiří | full mock exam → points → Opakovat chyby | `e2e/personas.spec.ts` (shots `persona-jiri-*`) |
| P5 Lucie | question page from search → Proč → next | `e2e/personas.spec.ts` (shot `persona-lucie-*`), `e2e/seo.spec.ts` |
| P6 Tereza | Jízdy lesson log | `e2e/jizdy.journey.spec.ts` |
| P7 Ahmad | exam with an interpreter | gap, not automated |

No seasonal passes: the exam runs all year. When the ministry changes the bank or the format
(it added animated situation questions from 21 Sep 2025), re-run P2 and P4 against the new
format before anything else.

## Sources

- Exam format (25 questions, 50 points, pass at 43, 30 minutes): https://etesty.md.gov.cz/,
  summarised in `docs/research/competition-2026-10.md` (accessed 2026-10-27).
- Animated situations in live exams from 21 Sep 2025: Věstník dopravy 9/2025,
  https://md.gov.cz/getattachment/Dokumenty/Ministerstvo/Vestniky-dopravy/Vestniky-dopravy-2025/Vestnik-dopravy-9-2025/VD9-22-08-2025.pdf.aspx
- § 123d odst. 1 and 3, § 116 odst. 4 zákona č. 361/2000 Sb.: https://www.zakonyprolidi.cz/cs/2000-361
  (text in `data/law/361-2000.json`).
- § 39 odst. 7–8 zákona č. 247/2000 Sb.: https://www.zakonyprolidi.cz/cs/2000-247
  (text in `data/law/247-2000.json`).
- Traffic: `docs/review/2026-11-28.json`.
