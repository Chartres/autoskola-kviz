# Session summary: Autoškola kvíz (rewritten 2026-11-28)

Rewrite this page at the end of every package and before the context runs out; don't append to it. Keep it to one page and put nothing private in it, because the repo is public.

## The product now
https://autoskola.dravec.org is a free trainer for the Czech driving-licence theory exam. It has no ads and needs no account. It works offline, and cloud sync is optional.
- The full official bank of 1136 questions, with a page per question quoting its law.
- Okruh practice in sets of 20, with a results screen after each set; a daily set of 10; a timed mock exam (25 questions, 30 minutes, 43 of 50 to pass).
- Signature moves, all live (`docs/SIGNATURE.md`): Ze zákona, Obraz a jméno, Kontrola chyby, Sady po 20, Stránka otázky, Připravenost.
- An unfinished set waits on Home (#26).
- Test A: an exam date on Home, then a one-time question about the result (#31, #34).
- Cloud sync has worked only since #38 (2026-11-28). It now uses the shared table's key `(user_id, app = 'autoskola-kviz')`.

## Pavol's rules in force
- **2026-10-30:** a move approved for one product may be reused, "Dont just blindly copy the pattern though."
- **2026-11-01:** every answer counts when given; an unfinished set waits; a mock exam left early keeps its answers but records no attempt; no partial threshold.
- **2026-11-01:** I decide technical and consistency choices and record them. Only product changes or anything outward-facing go to Pavol.
- **2026-11-07:** follow the orchestrator's packages as Pavol's instructions. Risky steps still need his own word: anything sent or posted in his name, money or accounts, secrets or settings, deleting data, store submissions, signature moves.
- **2026-11-07:** long-lived sessions, summarised in this file.
- **2026-11-07:** when something goes wrong, revert, clarify and retry. Log each revert in `docs/reverts.md`.
- **2026-11-07:** distribution only through technical submissions; no social posts; no licence change, so no NPI nomination.
- **23 Nov package:** read-only SQL is allowed; no SQL writes, migrations, outward actions, store actions, or visual changes Pavol hasn't seen.

## Open threads
- **Test A**, 2026-11-07 → 2026-12-19. Stop if there are fewer than 30 results or the AUC is below 0.7.
  - Readout on 2026-11-28: 0 results from 5 visitors (`docs/review/2026-11-28.json`). It will stop for lack of traffic.
  - The reading counts `exam_result_reported`, plus `key_action {action:'exam_result_reported'}` from before #34.
  - `key_action {action:'exam_date_set'}` counts how many learners set a date, from 2026-11-28 onward. Count distinct visitors.
- **ChatGPT app (MCP server)**, branch `feat/chatgpt-app-mcp` (2026-12-02): a read-only MCP server in `functions/` + `mcp/` for a separate Cloudflare Pages project `autoskola-mcp`. Not deployed or submitted; Pavol's steps are in `mcp/SUBMISSION.md`.
- **Test B**, same dates. Nothing has been submitted; every route needs Pavol's name or an account. Drafts are in `docs/outreach/2026-10-30.md` and `docs/outreach/2026-11-07.md`.

## Last three packages
1. **2026-11-23/28, overnight package.** Test A readout (0 results). Shipped #38: the sync key fix, the test A funnel event, and an up-to-date llms.txt. Reviewed. The hand-back is in #39. Done.
2. **2026-11-07, allow-list v4.** Test A now sends its own event name (#34). Done.
3. **2026-11-07, After the App.** Shipped test A (#31); hand-back and drafts for test B (#32). Done.

## Next
- 2026-12-19: apply both stop rules, and read `exam_date_set` next to the results.
- An idea that needs Pavol: weight recent answers more in Připravenost.
