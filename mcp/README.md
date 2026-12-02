# Autoškola kvíz MCP server

A read-only MCP server that lets ChatGPT (or any MCP client) quiz a learner on the official
question bank of the Czech driving-licence theory exam, and links every answer back to the
question's page on https://autoskola.dravec.org. It exists to be listed in OpenAI's ChatGPT app
directory; the submission materials are in [`SUBMISSION.md`](SUBMISSION.md).

- **Endpoint:** `https://autoskola-mcp.dravec.org/mcp` (planned; Cloudflare Pages project `autoskola-mcp`)
- **Transport:** MCP Streamable HTTP, stateless. `POST /mcp` takes JSON-RPC 2.0 (single or batch)
  and answers `application/json`. `GET`/`DELETE` answer 405 (no SSE stream, no sessions).
  `OPTIONS` answers the CORS preflight; every response has `Access-Control-Allow-Origin: *`.
- **Protocol versions:** 2025-11-25, 2025-06-18, 2025-03-26, 2024-11-05. `initialize` echoes a
  supported version and otherwise answers 2025-06-18. An unsupported `MCP-Protocol-Version`
  header gets 400.
- **Methods:** `initialize`, `notifications/*` (202, no body), `ping`, `tools/list`, `tools/call`.
  Anything else: -32601.
- **Auth:** none. All data is public, nothing is stored, no tool changes anything.
- **Dependencies:** none at runtime. Hand-rolled JSON-RPC on the Workers `Request`/`Response` API.

## Tools

All five are annotated `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`,
`openWorldHint: false`, and each has an `outputSchema`. Every result has `structuredContent` plus
one Czech text block, and links to autoskola.dravec.org.

| Tool | Arguments | Returns |
|---|---|---|
| `list_topics` | none | The 7 okruhy: id, name, question count, exam questions × points, topic page URL; the exam rules. |
| `get_practice_questions` | `topic?` (id from list_topics; Czech name also accepted), `count` 1–20 (default 10), `seed?` | Questions **without answers**: id, text, options a/b/(c) with answer pictures, picture/video URL, points, page URL; the seed used. |
| `check_answer` | `question_id`, `answer` (a/b/c) | Right or wrong, the correct option, why, the flag where the official answer is outdated, the quoted law with citation and link, page URL. |
| `get_question` | `question_id` | The question with its correct answer, explanation, sign plate, quoted law and page URL. |
| `mock_exam` | `seed?` | 25 questions **without answers**, drawn by the app's own `buildExam()` (10×2 pravidla, 3×1 značky, 3×4 situace, 4×2 zásady, 2×1 podmínky, 2×2 předpisy, 1×1 zdravověda), the rules (50 points, 43 to pass, 30 minutes) and the link to the timed exam. |

Bad arguments (unknown id, letter `c` on a two-option question, count 21, unknown topic) come back
as `isError: true` results with a sentence the model can act on. An unknown tool, a missing tool
name or non-object arguments are JSON-RPC -32602.

## Where things are

| Path | What |
|---|---|
| `mcp/server.ts` | HTTP + JSON-RPC handling, protocol negotiation, CORS. |
| `mcp/tools.ts` | The five tools. Reads `data/questions.json`, `data/explanations.json`, `data/topics.json`; reuses `src/domain/exam.ts` (`buildExam`), `src/domain/rng.ts` and the page URL/law-label helpers in `scripts/question-pages.mjs`, so URLs and citations match the prerendered pages. |
| `functions/mcp.ts` | The Cloudflare Pages Function serving `/mcp`. |
| `functions/.well-known/openai-apps-challenge.ts` | OpenAI domain verification: returns the `OPENAI_APPS_CHALLENGE` variable as plain text, 404 while unset. |
| `mcp/public/` | The static site of the Pages project: `index.html`, `privacy.html` (served at `/privacy`), `terms.html` (`/terms`), `favicon.svg`, `icon-512.png`. |
| `mcp/plugin/` | The ChatGPT app package to zip and upload: `plugin.json`, `mcp.json`, `assets/`. |
| `mcp/*.test.ts` | Vitest: protocol, every tool, every question id, the package limits. |
| `tsconfig.mcp.json` | Typechecks `mcp/` and `functions/` (part of `npm run typecheck`). |

The `@data` path in the root `tsconfig.json` is there for esbuild: when Cloudflare bundles
`functions/`, it follows `src/domain/questions.ts`, which imports `@data/*.json`.

## Run and test

```bash
npm ci
npm run test:mcp          # the MCP tests only (also part of npm test)
npm run typecheck
```

Local end to end, with Cloudflare's own runtime:

```bash
npx wrangler@4 pages dev mcp/public --port 8788 --binding OPENAI_APPS_CHALLENGE=test-token
curl -s -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"curl","version":"1"}}}' \
  http://localhost:8788/mcp
curl -s -H 'Content-Type: application/json' -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"check_answer","arguments":{"question_id":13,"answer":"b"}}}' http://localhost:8788/mcp
npx @modelcontextprotocol/inspector --cli http://localhost:8788/mcp --transport http --method tools/list
```

Or open the MCP Inspector UI (`npx @modelcontextprotocol/inspector`), choose Streamable HTTP and
enter `http://localhost:8788/mcp`.

## Deployment

A separate Cloudflare Pages project, git-connected to this repo. It does not touch the app: the
GitHub Pages deploy in `.github/workflows/ci.yml` builds `dist/` with Vite and never reads
`functions/` or `mcp/public/` (checked: `npm run build` output is byte-identical with and
without this folder).

Connect Pages inputs (flywheel hub workflow):

| Input | Value |
|---|---|
| slug / project name | `autoskola-mcp` |
| repo | `Chartres/autoskola-kviz` |
| production branch | `main` |
| root_dir | repo root (empty) |
| build_command | `true` (nothing to build; Pages bundles `functions/` itself) |
| output_dir | `mcp/public` |
| custom domain | `autoskola-mcp.dravec.org` (CNAME to `autoskola-mcp.pages.dev`) |

Optional project variables:
- `SKIP_DEPENDENCY_INSTALL=1`: skips Pages' automatic `npm ci` of the app's dev dependencies; the
  function needs none.
- `OPENAI_APPS_CHALLENGE=<token>`: the domain-verification token from OpenAI's submission portal.

Pages builds a preview for every branch push as well; only `main` is production. Tool changes
reach ChatGPT after OpenAI's daily rescan, or at once with Rescan in the portal.
