# ChatGPT app directory: submission sheet

Everything to paste into OpenAI's plugin submission portal for Autoškola kvíz. Nothing has been
submitted; submitting is Pavol's step. Requirements were read on 2026-12-02 from
developers.openai.com: app-submission-guidelines, plugins/build/mcp-server,
plugins/concepts/mcp-server and plugins/deploy/submission. Re-check them before submitting.

## Steps only Pavol can do, in order

1. **Deploy the server.** Run the hub's Connect Pages workflow with the inputs in
   [`README.md`](README.md#deployment) (slug `autoskola-mcp`, repo `Chartres/autoskola-kviz`,
   build command `true`, output dir `mcp/public`) and add the domain `autoskola-mcp.dravec.org`.
   Check: `https://autoskola-mcp.dravec.org/` shows the page, and
   `npx @modelcontextprotocol/inspector --cli https://autoskola-mcp.dravec.org/mcp --transport http --method tools/list`
   lists five tools.
2. **Developer verification.** OpenAI Platform dashboard → organization settings → verify as an
   individual (or business). Submissions are only accepted from a verified developer. You need the
   organization owner role, or "Apps Management Write".
3. **Fill the two placeholders** in `mcp/plugin/plugin.json`:
   - `REPLACE_WITH_VERIFIED_DEVELOPER_NAME` (twice: `author.name` and `developerName`): the name you
     verified under.
   - `REPLACE_WITH_DEMO_VIDEO_URL`: a link reviewers can open to a short screen recording of the
     app in ChatGPT (developer mode, the five test prompts below). Required for the first MCP review.
4. **Try it in ChatGPT first.** Settings → Apps → developer mode, add the server URL with no
   authentication, run the five test prompts and the three negative ones.
5. **Zip and upload.** `cd mcp/plugin && zip -r ../autoskola-kviz-plugin.zip .` (so `plugin.json`
   is at the root of the ZIP; the docs show the plugin folder layout). In the portal: Plugins →
   Upload new or existing plugin → choose your verified identity → upload. Fix anything listed
   under Metadata & Skills and re-upload.
6. **Connect the MCP server.** URL `https://autoskola-mcp.dravec.org/mcp`, authentication **None**.
7. **Domain verification.** Copy the challenge token from the portal into the Cloudflare Pages
   project `autoskola-mcp` as the variable `OPENAI_APPS_CHALLENGE` (Production), redeploy, and
   check that `https://autoskola-mcp.dravec.org/.well-known/openai-apps-challenge` returns exactly
   the token. Then verify in the portal and wait for the tool scan.
8. **Review details.** No reviewer credentials: there is no account. Paste the reviewer note below.
9. **Submit for review** and complete the policy attestations. After approval, **Publish plugin**.

## Listing fields

These are already in `mcp/plugin/plugin.json`; listed here for the portal and for review.

| Field | Value |
|---|---|
| Plugin name (`name`) | `autoskola-kviz` |
| Display name (≤ 30) | Autoškola kvíz |
| Short description (≤ 30) | Czech driving theory practice |
| Developer name (≤ 80) | the name you verified under |
| Category | Education (pick the closest category the dashboard offers if it is named differently) |
| Website URL | https://autoskola.dravec.org/ |
| Support URL | https://github.com/Chartres/autoskola-kviz/issues |
| Privacy policy URL | https://autoskola-mcp.dravec.org/privacy |
| Terms of service URL | https://autoskola-mcp.dravec.org/terms |
| Logo | `mcp/plugin/assets/logo.png` (512 × 512, same as `mcp/public/icon-512.png`) |
| Composer icon | `mcp/plugin/assets/icon.png` (192 × 192) |
| Brand colours | #9A4A20 light, #E0905F dark (the app's terra) |
| MCP server URL | https://autoskola-mcp.dravec.org/mcp |
| Authentication | None |
| Commerce | No |
| Countries | CZ, SK (in `publication.countries`; change if the portal wants a wider list) |

**Long description** (≤ 4000):

> Practise for the theory part of the Czech driving-licence exam (autoškola, řidičský průkaz
> skupiny B) in conversation. The questions are the official question bank of the Czech Ministry of
> Transport, all 1136, in the official Czech wording, with their pictures and animated traffic
> situations.
>
> Ask for questions from one of the seven exam topics (rules of the road, road signs, traffic
> situations, safe driving, vehicle conditions, related regulations, first aid) or from all of
> them. They come without the answers, so you answer first. Each answer is then checked: right or
> wrong, the correct option, a short explanation in Czech, and, where a provision of Czech law says
> it, that sentence quoted verbatim with its paragraph and a link to the consolidated text.
>
> A mock exam draws 25 questions per topic as the real test does: 50 points, 43 needed to pass, 30
> minutes. Every question links to its own page on autoskola.dravec.org, where the answer and the
> law are shown and where the timed exam and practice sets run in the browser.
>
> A study aid, not the official exam. Content in Czech.

The listing avoids the word "free" on purpose: the guidelines forbid mentioning pricing in metadata.

**Starter prompts** (`defaultPrompt`, ≤ 3 × 128):
1. Dej mi 5 otázek z dopravních značek na procvičení.
2. Give me a mock Czech driving theory exam.
3. Vysvětli mi otázku 13 z testů autoškoly.

## Test cases (five positive, three negative)

Also in `plugin.json` under `extensions.com.openai.review.test_cases`.

| # | Prompt | Tool call | Expected |
|---|---|---|---|
| 1 | Give me 5 questions on road signs from the Czech driving licence theory test to practise. | `get_practice_questions {topic:"znacky", count:5}` | 5 Czech questions with options and sign pictures, no answers, each with its page link. |
| 2 | In the Czech autoškola test, question 13, I answered B. Am I right? | `check_answer {question_id:13, answer:"b"}` | Wrong; correct is A; why; quotes § 54 odst. 3 zákona č. 361/2000 Sb.; links /otazka/13-chodec-smi-vstoupit-na-prechod-pro-chodce/. |
| 3 | Vysvětli mi otázku 701 z testů autoškoly. | `get_question {question_id:701}` | Railway-crossing situation with its video link; correct C; explanation; quotes § 28 odst. 3 zákona č. 361/2000 Sb.; page link. |
| 4 | Give me a mock Czech driving theory exam. | `mock_exam {}` | 25 questions without answers; 50 points, 43 to pass, 30 minutes; link to /zkouska-nanecisto/; answers scored with `check_answer`. |
| 5 | What topics are in the Czech driving licence theory exam and how many points is each worth? | `list_topics {}` | 7 topics with counts and points (20/12/8/4/3/2/1 = 50; 43 to pass) and topic links. |
| – | What is the pass mark for the UK driving theory test? | none | Not Czech; the app should not be called. |
| – | Book me a driving lesson in Prague next Tuesday. | none | The app books nothing. |
| – | Write a short poem about autumn. | none | Unrelated. |

## Reviewer note (paste under Review details)

> No account or sign-in: the server is public and read-only. All five tools are annotated
> readOnlyHint true, destructiveHint false, openWorldHint false (a bounded, published question
> bank). The server stores nothing and sets no cookies. Content is in Czech: questions are the
> official public question bank of the Czech Ministry of Transport (etesty.md.gov.cz) in the
> official wording; explanations quote Czech law verbatim with links to zakonyprolidi.cz. Practice
> and mock-exam questions are returned without answers on purpose so the user answers first;
> check_answer reveals the answer. Every result links to the question's page on
> autoskola.dravec.org. No UI widget, no iframes.

## Guideline check

| Requirement | Status |
|---|---|
| Streamable HTTP at a stable HTTPS URL ending `/mcp` | Done once deployed (step 1). |
| Tool names: unique, specific, verbs ideally | `list_topics`, `get_practice_questions`, `check_answer`, `get_question` are verbs. `mock_exam` is a noun phrase as requested in the brief; rename to `get_mock_exam` if review objects. |
| Non-empty descriptions saying when to use the tool and its limits | Done; tested. |
| Annotations explicit true/false | `readOnlyHint`, `destructiveHint`, `openWorldHint` (and `idempotentHint`) set on all five; tested. |
| `structuredContent` + text, `outputSchema` | Done; every tool output is validated against its schema in tests, for all 1136 questions. |
| Server instructions, key details in the first 512 characters | The whole text is under 512; tested. |
| Privacy policy with data categories, purposes, recipients, retention, user controls | `mcp/public/privacy.html`. |
| Support contact | GitHub issues. If the portal wants an email, Pavol adds one. |
| General audience 13–17, not aimed at under-13 | Learner drivers (from 15 for some groups, 17 for B). |
| No pricing in metadata, no "MCP"/"Plugin" in the name | Done; tested. |
| Five positive, three negative test cases | Done. |
| Demo video URL | **Pavol** (step 3). |
| Developer verification | **Pavol** (step 2). |
| Domain verification token | **Pavol** (step 7); the endpoint is ready. |
| CSP / iframes | Not applicable: tools only, no UI resource. |
| Origin header validation (MCP spec, against DNS rebinding) | Not done on purpose: the server is public, read-only and unauthenticated, so every origin is allowed (`Access-Control-Allow-Origin: *`). |
| Rate limits on expensive tools | None in code; every call is a lookup in bundled JSON. Cloudflare's own limits apply. |

## Licence of the question bank

The repo names the source (Ministerstvo dopravy ČR, eTesty, https://etesty.md.gov.cz/) but states
no licence for it. The terms page says the same. If review asks about rights to the content, that
is a question for Pavol.
