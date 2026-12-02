// @vitest-environment node
import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import rawQuestions from '../data/questions.json'
import rawExplanations from '../data/explanations.json'
import { handleMcp, INSTRUCTIONS, LATEST_PROTOCOL, PROTOCOL_VERSIONS } from './server'
import { buildExam, EXAM } from '../src/domain/exam'
import { makeRng } from '../src/domain/rng'
import type { Question } from '../src/domain/types'
import type { Explanations } from '../src/domain/explanations'
import { questionPath } from '../scripts/question-pages.mjs'
import { onRequest } from '../functions/mcp'
import { onRequestGet as challenge } from '../functions/.well-known/openai-apps-challenge'

const QUESTIONS = rawQuestions as Question[]
const EXPLANATIONS = rawExplanations as Explanations
const SITE = 'https://autoskola.dravec.org'
const ENDPOINT = 'https://autoskola-mcp.dravec.org/mcp'

// ---------- helpers ----------

function post(body: unknown, headers: Record<string, string> = {}) {
  return handleMcp(
    new Request(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  )
}

let nextId = 1
async function rpc(method: string, params?: unknown) {
  const res = await post({ jsonrpc: '2.0', id: nextId++, method, ...(params === undefined ? {} : { params }) })
  expect(res.headers.get('content-type')).toMatch(/application\/json/)
  return (await res.json()) as { id: number; result?: any; error?: { code: number; message: string } }
}

async function call(name: string, args?: Record<string, unknown>) {
  const r = await rpc('tools/call', { name, ...(args === undefined ? {} : { arguments: args }) })
  expect(r.error).toBeUndefined()
  return r.result as {
    content: { type: string; text: string }[]
    structuredContent?: any
    isError?: boolean
  }
}

/** The subset of JSON Schema the tool output schemas use. Returns a list of problems. */
function validate(schema: any, value: unknown, path = '$'): string[] {
  const types: string[] = Array.isArray(schema.type) ? schema.type : schema.type ? [schema.type] : []
  const typeOf = (v: unknown) =>
    v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v
  const t = typeOf(value)
  if (types.length && !types.includes(t) && !(t === 'integer' && types.includes('number'))) {
    return [`${path}: expected ${types.join('|')}, got ${t}`]
  }
  if (schema.enum && !schema.enum.includes(value)) return [`${path}: ${JSON.stringify(value)} not in enum`]
  const out: string[] = []
  if (t === 'object') {
    const obj = value as Record<string, unknown>
    for (const k of schema.required ?? []) if (!(k in obj)) out.push(`${path}.${k}: required`)
    for (const [k, s] of Object.entries(schema.properties ?? {})) {
      if (k in obj) out.push(...validate(s, obj[k], `${path}.${k}`))
    }
  }
  if (t === 'array' && schema.items) (value as unknown[]).forEach((v, i) => out.push(...validate(schema.items, v, `${path}[${i}]`)))
  return out
}

async function toolDefs() {
  return (await rpc('tools/list')).result.tools as any[]
}

async function expectValid(name: string, result: { structuredContent?: unknown }) {
  const def = (await toolDefs()).find((t) => t.name === name)
  expect(validate(def.outputSchema, result.structuredContent)).toEqual([])
}

const fullUrl = (q: Question) => `${SITE}${questionPath(q)}`
const twoOption = QUESTIONS.find((q) => q.c === null)!
const flagged = QUESTIONS.find((q) => EXPLANATIONS[q.id]?.flag)!
const cited = QUESTIONS.find((q) => EXPLANATIONS[q.id]?.sources.length)!
const withVideo = QUESTIONS.find((q) => q.video)!
const withSign = QUESTIONS.find((q) => EXPLANATIONS[q.id]?.sign)!

// ---------- protocol ----------

describe('initialize', () => {
  it('echoes a supported protocol version and describes the server', async () => {
    for (const v of PROTOCOL_VERSIONS) {
      const r = await rpc('initialize', { protocolVersion: v, capabilities: {}, clientInfo: { name: 't', version: '1' } })
      expect(r.result.protocolVersion).toBe(v)
    }
    const r = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } })
    expect(r.result.serverInfo).toMatchObject({ name: 'autoskola-kviz', version: expect.any(String) })
    expect(r.result.capabilities).toEqual({ tools: { listChanged: false } })
    expect(r.result.instructions).toBe(INSTRUCTIONS)
  })

  it('answers an unknown or missing version with the latest it supports', async () => {
    expect((await rpc('initialize', { protocolVersion: '1999-01-01', capabilities: {} })).result.protocolVersion).toBe(LATEST_PROTOCOL)
    expect((await rpc('initialize', {})).result.protocolVersion).toBe(LATEST_PROTOCOL)
    expect(PROTOCOL_VERSIONS).toContain(LATEST_PROTOCOL)
  })

  it('keeps the instructions inside the 512 characters ChatGPT reads first', () => {
    expect(INSTRUCTIONS.length).toBeLessThanOrEqual(512)
    for (const t of ['get_practice_questions', 'mock_exam', 'check_answer', 'get_question']) expect(INSTRUCTIONS).toContain(t)
  })
})

describe('JSON-RPC over Streamable HTTP', () => {
  it('accepts notifications/initialized with 202 and no body', async () => {
    const res = await post({ jsonrpc: '2.0', method: 'notifications/initialized' })
    expect(res.status).toBe(202)
    expect(await res.text()).toBe('')
    expect(res.headers.get('access-control-allow-origin')).toBe('*')
  })

  it('answers ping with an empty result', async () => {
    const r = await rpc('ping')
    expect(r.result).toEqual({})
  })

  it('returns -32601 for an unknown method, keeping the request id', async () => {
    const res = await post({ jsonrpc: '2.0', id: 'abc', method: 'resources/list' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ jsonrpc: '2.0', id: 'abc', error: { code: -32601, message: expect.stringContaining('resources/list') } })
  })

  it('returns -32700 for a body that is not JSON', async () => {
    const res = await post('{not json')
    expect(res.status).toBe(400)
    expect((await res.json()).error.code).toBe(-32700)
  })

  it('returns -32600 for a message that is not a JSON-RPC 2.0 request', async () => {
    for (const bad of [{ id: 1, method: 'ping' }, { jsonrpc: '2.0', id: 1 }, 42, { jsonrpc: '2.0', id: {}, method: 'ping' }]) {
      const body = await (await post(bad)).json()
      expect(body.error.code).toBe(-32600)
    }
    const empty = await post([])
    expect(empty.status).toBe(400)
  })

  it('returns -32602 when params is not an object', async () => {
    expect((await rpc('tools/list', [1, 2])).error!.code).toBe(-32602)
  })

  it('answers a batch with one reply per request and none for notifications', async () => {
    const res = await post([
      { jsonrpc: '2.0', id: 1, method: 'ping' },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'nope' },
    ])
    const body = await res.json()
    expect(body).toHaveLength(2)
    expect(body[0]).toEqual({ jsonrpc: '2.0', id: 1, result: {} })
    expect(body[1].error.code).toBe(-32601)
    const onlyNotes = await post([{ jsonrpc: '2.0', method: 'notifications/initialized' }])
    expect(onlyNotes.status).toBe(202)
  })

  it('accepts a client response without replying', async () => {
    expect((await post({ jsonrpc: '2.0', id: 5, result: {} })).status).toBe(202)
  })

  it('rejects an unsupported MCP-Protocol-Version header with 400 and accepts a supported one', async () => {
    const bad = await post({ jsonrpc: '2.0', id: 1, method: 'ping' }, { 'MCP-Protocol-Version': '2000-01-01' })
    expect(bad.status).toBe(400)
    const ok = await post({ jsonrpc: '2.0', id: 1, method: 'ping' }, { 'MCP-Protocol-Version': '2025-06-18' })
    expect(ok.status).toBe(200)
  })

  it('answers GET and DELETE with 405 (no SSE stream, no sessions)', async () => {
    for (const method of ['GET', 'DELETE']) {
      const res = await handleMcp(new Request(ENDPOINT, { method, headers: { Accept: 'text/event-stream' } }))
      expect(res.status).toBe(405)
      expect(res.headers.get('allow')).toBe('POST, OPTIONS')
    }
  })

  it('answers a CORS preflight with 204 and the MCP headers allowed', async () => {
    const res = await handleMcp(
      new Request(ENDPOINT, {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://chatgpt.com',
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'content-type, mcp-protocol-version',
        },
      }),
    )
    expect(res.status).toBe(204)
    expect(res.headers.get('access-control-allow-origin')).toBe('*')
    expect(res.headers.get('access-control-allow-methods')).toContain('POST')
    const allowed = res.headers.get('access-control-allow-headers')!.toLowerCase()
    for (const h of ['content-type', 'mcp-protocol-version', 'mcp-session-id', 'authorization']) expect(allowed).toContain(h)
  })

  it('sends CORS headers on JSON replies too', async () => {
    const res = await post({ jsonrpc: '2.0', id: 1, method: 'ping' })
    expect(res.headers.get('access-control-allow-origin')).toBe('*')
  })

  it('is what the Pages Function serves', async () => {
    const res = await onRequest({
      request: new Request(ENDPOINT, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'ping' }) }),
    })
    expect(await res.json()).toEqual({ jsonrpc: '2.0', id: 9, result: {} })
  })
})

describe('domain verification', () => {
  it('serves the OpenAI challenge token as plain text when set, 404 when not', async () => {
    const set = challenge({ env: { OPENAI_APPS_CHALLENGE: ' tok_123 \n' } })
    expect(set.status).toBe(200)
    expect(await set.text()).toBe('tok_123')
    expect(set.headers.get('content-type')).toMatch(/text\/plain/)
    expect(challenge({ env: {} }).status).toBe(404)
  })
})

// ---------- tools ----------

describe('tools/list', () => {
  it('lists the five read-only tools with descriptions, schemas and explicit annotations', async () => {
    const tools = await toolDefs()
    expect(tools.map((t) => t.name)).toEqual(['list_topics', 'get_practice_questions', 'check_answer', 'get_question', 'mock_exam'])
    for (const t of tools) {
      expect(t.name).toMatch(/^[a-z_]+$/)
      expect(t.title).toBeTruthy()
      expect(t.description.length).toBeGreaterThan(80)
      expect(t.inputSchema.type).toBe('object')
      expect(t.outputSchema.type).toBe('object')
      expect(t.annotations).toEqual({
        title: t.title,
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      })
    }
  })
})

describe('tools/call protocol errors', () => {
  it('returns -32602 for an unknown tool', async () => {
    expect((await rpc('tools/call', { name: 'delete_everything' })).error!.code).toBe(-32602)
  })
  it('returns -32602 for a missing name or non-object arguments', async () => {
    expect((await rpc('tools/call', {})).error!.code).toBe(-32602)
    expect((await rpc('tools/call', { name: 'get_question', arguments: [1] })).error!.code).toBe(-32602)
  })
})

describe('list_topics', () => {
  it('gives the seven okruhy with counts and exam points adding up to the real exam', async () => {
    const r = await call('list_topics')
    await expectValid('list_topics', r)
    const s = r.structuredContent
    expect(s.topics).toHaveLength(7)
    expect(s.topics.reduce((n: number, t: any) => n + t.questionCount, 0)).toBe(1136)
    expect(s.topics.reduce((n: number, t: any) => n + t.examQuestions, 0)).toBe(25)
    expect(s.topics.reduce((n: number, t: any) => n + t.examPoints, 0)).toBe(50)
    expect(s.exam).toEqual({ questions: 25, maxPoints: 50, passPoints: 43, timeLimitMinutes: 30 })
    expect(s.topics.find((t: any) => t.id === 'znacky')).toMatchObject({
      name: 'Dopravní značky',
      questionCount: 222,
      topicUrl: `${SITE}/okruh/dopravni-znacky/`,
    })
    expect(r.content[0].type).toBe('text')
    expect(r.content[0].text).toContain(`${SITE}/okruh/`)
    expect(r.isError).toBeUndefined()
  })
})

describe('get_practice_questions', () => {
  it('returns 10 questions by default, without answers, each linking to its page', async () => {
    const r = await call('get_practice_questions', {})
    await expectValid('get_practice_questions', r)
    const qs = r.structuredContent.questions
    expect(qs).toHaveLength(10)
    expect(new Set(qs.map((q: any) => q.id)).size).toBe(10)
    const json = JSON.stringify(r.structuredContent)
    expect(json).not.toMatch(/"correct/i)
    expect(json).not.toContain('"why"')
    expect(r.content[0].text).not.toContain('Správná odpověď:')
    for (const q of qs) {
      const src = QUESTIONS.find((x) => x.id === q.id)!
      expect(q.pageUrl).toBe(fullUrl(src))
      expect(r.content[0].text).toContain(q.pageUrl)
      expect(q.options.map((o: any) => o.letter)).toEqual(src.c === null ? ['a', 'b'] : ['a', 'b', 'c'])
    }
  })

  it('filters by topic and honours count 1..20', async () => {
    const r = await call('get_practice_questions', { topic: 'znacky', count: 20, seed: 7 })
    expect(r.structuredContent.questions).toHaveLength(20)
    expect(r.structuredContent.topic).toBe('znacky')
    for (const q of r.structuredContent.questions) expect(q.topicName).toBe('Dopravní značky')
    expect((await call('get_practice_questions', { count: 1 })).structuredContent.questions).toHaveLength(1)
  })

  it('accepts the Czech topic name as well as the id', async () => {
    const r = await call('get_practice_questions', { topic: 'Zdravotnická příprava', count: 3 })
    expect(r.structuredContent.topic).toBe('zdravoveda')
  })

  it('repeats the same draw for the same seed and reports the seed it used', async () => {
    const a = await call('get_practice_questions', { seed: 12345, count: 5 })
    const b = await call('get_practice_questions', { seed: 12345, count: 5 })
    expect(a.structuredContent).toEqual(b.structuredContent)
    const c = await call('get_practice_questions', {})
    expect(Number.isInteger(c.structuredContent.seed)).toBe(true)
  })

  it('gives absolute media URLs on the site for pictures, answer pictures and videos', async () => {
    const r = await call('get_practice_questions', { topic: 'situace', count: 20, seed: 1 })
    for (const q of r.structuredContent.questions) {
      for (const url of [q.imageUrl, q.videoUrl, ...q.options.map((o: any) => o.imageUrl)].filter(Boolean)) {
        expect(url.startsWith(`${SITE}/media/`)).toBe(true)
        expect(existsSync(`public/media/${url.slice(`${SITE}/media/`.length)}`)).toBe(true)
      }
    }
  })

  it('reports bad arguments as tool errors the model can correct', async () => {
    for (const args of [{ count: 0 }, { count: 21 }, { count: 2.5 }, { count: '5' }, { topic: 'motorky' }, { topic: 3 }, { seed: -1 }, { seed: 1.5 }]) {
      const r = await call('get_practice_questions', args)
      expect(r.isError).toBe(true)
      expect(r.content[0].text.length).toBeGreaterThan(10)
      expect(r.structuredContent).toBeUndefined()
    }
  })
})

describe('check_answer', () => {
  it('says right or wrong, gives the correct option, why, the law and the page', async () => {
    const wrong = (['a', 'b', 'c'] as const).find((l) => l !== cited.correct && cited[l] !== null)!
    const right = await call('check_answer', { question_id: cited.id, answer: cited.correct })
    await expectValid('check_answer', right)
    expect(right.structuredContent).toMatchObject({ questionId: cited.id, isCorrect: true, pageUrl: fullUrl(cited) })
    expect(right.structuredContent.correctOption.letter).toBe(cited.correct)
    expect(right.structuredContent.why).toBe(EXPLANATIONS[cited.id].why)
    expect(right.structuredContent.sources[0]).toMatchObject({
      quote: EXPLANATIONS[cited.id].sources[0].quote,
      url: expect.stringMatching(/^https:\/\/www\.zakonyprolidi\.cz\//),
      citation: expect.stringContaining(EXPLANATIONS[cited.id].sources[0].law),
    })
    expect(right.content[0].text).toContain(fullUrl(cited))
    expect(right.content[0].text).toContain('správně')

    const bad = await call('check_answer', { question_id: cited.id, answer: wrong.toUpperCase() })
    expect(bad.structuredContent.isCorrect).toBe(false)
    expect(bad.structuredContent.answer).toBe(wrong)
    expect(bad.content[0].text).toContain('špatně')
  })

  it('carries the flag where the official answer is older than current law', async () => {
    const r = await call('check_answer', { question_id: flagged.id, answer: flagged.correct })
    expect(r.structuredContent.flag).toBe(EXPLANATIONS[flagged.id].flag)
  })

  it('accepts a numeric string id', async () => {
    const r = await call('check_answer', { question_id: String(cited.id), answer: cited.correct })
    expect(r.structuredContent.isCorrect).toBe(true)
  })

  it('rejects bad ids and letters as tool errors', async () => {
    for (const args of [
      { question_id: 0, answer: 'a' },
      { question_id: 1137, answer: 'a' },
      { question_id: 'abc', answer: 'a' },
      { question_id: 1.5, answer: 'a' },
      { answer: 'a' },
      { question_id: 1 },
      { question_id: 1, answer: 'd' },
      { question_id: twoOption.id, answer: 'c' },
    ]) {
      const r = await call('check_answer', args)
      expect(r.isError, JSON.stringify(args)).toBe(true)
    }
  })

  it('validates for every question in the bank', async () => {
    const def = (await toolDefs()).find((t) => t.name === 'check_answer')
    for (const q of QUESTIONS) {
      const r = await call('check_answer', { question_id: q.id, answer: q.correct })
      expect(r.structuredContent.isCorrect).toBe(true)
      expect(validate(def.outputSchema, r.structuredContent)).toEqual([])
    }
  })
})

describe('get_question', () => {
  it('returns the question with its answer, explanation, law and page', async () => {
    const r = await call('get_question', { question_id: withSign.id })
    await expectValid('get_question', r)
    expect(r.structuredContent).toMatchObject({
      id: withSign.id,
      text: withSign.q,
      correctAnswer: withSign.correct,
      sign: EXPLANATIONS[withSign.id].sign,
      pageUrl: fullUrl(withSign),
    })
    expect(r.content[0].text).toContain(`Správná odpověď: ${withSign.correct.toUpperCase()}`)
    expect(r.content[0].text).toContain(fullUrl(withSign))
  })

  it('gives the video of an animated question', async () => {
    const r = await call('get_question', { question_id: withVideo.id })
    expect(r.structuredContent.videoUrl).toBe(`${SITE}/media/${withVideo.video}`)
  })

  it('matches the prerendered page URL (as in llms.txt)', async () => {
    const r = await call('get_question', { question_id: 13 })
    expect(r.structuredContent.pageUrl).toBe(`${SITE}/otazka/13-chodec-smi-vstoupit-na-prechod-pro-chodce/`)
  })

  it('rejects an unknown id as a tool error', async () => {
    for (const id of [0, 99999, -3, 'x', null]) expect((await call('get_question', { question_id: id })).isError).toBe(true)
  })

  it('validates for every question in the bank', async () => {
    const def = (await toolDefs()).find((t) => t.name === 'get_question')
    for (const q of QUESTIONS) {
      const r = await call('get_question', { question_id: q.id })
      expect(validate(def.outputSchema, r.structuredContent)).toEqual([])
    }
  })
})

describe('mock_exam', () => {
  it('draws 25 questions per the official composition, without answers', async () => {
    const r = await call('mock_exam', { seed: 2026 })
    await expectValid('mock_exam', r)
    const s = r.structuredContent
    expect(s.questions).toHaveLength(25)
    expect(s.rules).toEqual({ questions: 25, maxPoints: 50, passPoints: 43, timeLimitMinutes: 30 })
    expect(s.questions.reduce((n: number, q: any) => n + q.points, 0)).toBe(50)
    for (const part of EXAM.composition) {
      expect(s.questions.filter((q: any) => q.topic === part.group)).toHaveLength(part.count)
    }
    expect(JSON.stringify(s)).not.toMatch(/"correct/i)
    expect(s.examUrl).toBe(`${SITE}/zkouska-nanecisto/`)
    expect(r.content[0].text).toContain('43 z 50')
    expect(r.content[0].text).toContain(`${SITE}/zkouska-nanecisto/`)
  })

  it('is the app\'s own buildExam draw for the same seed', async () => {
    const r = await call('mock_exam', { seed: 42 })
    expect(r.structuredContent.questions.map((q: any) => q.id)).toEqual(buildExam(makeRng(42)).map((q) => q.id))
  })

  it('draws a fresh exam without a seed and rejects a bad seed', async () => {
    const r = await call('mock_exam')
    expect(r.structuredContent.questions).toHaveLength(25)
    expect((await call('mock_exam', { seed: 'abc' })).isError).toBe(true)
  })
})
