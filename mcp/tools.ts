// The five read-only tools of the Autoškola kvíz MCP server. Data comes straight from the app's
// own files (data/*.json); the mock exam is drawn by the app's own buildExam(); page URLs use the
// same questionPath() the prerender writes the pages with. Every result links back to the site.

import rawQuestions from '../data/questions.json'
import rawExplanations from '../data/explanations.json'
import rawTopics from '../data/topics.json'
import { META } from '../src/domain/questions'
import { buildExam, EXAM } from '../src/domain/exam'
import { makeRng, sample } from '../src/domain/rng'
import type { Choice, ExamGroup, Question } from '../src/domain/types'
import type { Explanations } from '../src/domain/explanations'
import { questionPath, sourceLabel, sourceUrl } from '../scripts/question-pages.mjs'

export const SITE = 'https://autoskola.dravec.org'
export const EXAM_GUIDE_URL = `${SITE}/zkouska-nanecisto/`

const QUESTIONS = rawQuestions as Question[]
const EXPLANATIONS = rawExplanations as Explanations
const TOPICS = rawTopics as { slug: string; category: string }[]
const BY_ID = new Map(QUESTIONS.map((q) => [q.id, q]))
const LETTERS: Choice[] = ['a', 'b', 'c']

// ---------- shared shapes ----------

export interface ToolResult {
  content: { type: 'text'; text: string }[]
  structuredContent?: Record<string, unknown>
  isError?: boolean
}

export interface ToolDef {
  name: string
  title: string
  description: string
  inputSchema: Record<string, unknown>
  outputSchema: Record<string, unknown>
  annotations: {
    title: string
    readOnlyHint: true
    destructiveHint: false
    idempotentHint: true
    openWorldHint: false
  }
}

class ToolInputError extends Error {}

const fail = (message: string): ToolResult => ({
  content: [{ type: 'text', text: message }],
  isError: true,
})

const annotations = (title: string): ToolDef['annotations'] => ({
  title,
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
})

// ---------- topics ----------

const topicSlug = (cat: string) => TOPICS.find((t) => t.category === cat)?.slug ?? ''
const topicUrl = (cat: string) => `${SITE}/okruh/${topicSlug(cat)}/`
const TOPIC_IDS = META.categories.map((c) => c.id) as ExamGroup[]
const topicId = (cat: string) => META.categories.find((c) => c.name === cat)?.id ?? ''

// ---------- question views ----------

export const pageUrl = (q: Question) => `${SITE}${questionPath(q)}`
const mediaUrl = (name: string | null | undefined) => (name ? `${SITE}/media/${name}` : null)

function options(q: Question) {
  return LETTERS.filter((l) => q[l] !== null && q[l] !== undefined).map((l) => ({
    letter: l,
    text: q[l] ?? '',
    imageUrl: mediaUrl(q[`${l}Img` as 'aImg' | 'bImg' | 'cImg']),
  }))
}

/** A question as the learner sees it before answering: no answer key, no explanation. */
function practiceView(q: Question) {
  return {
    id: q.id,
    topic: topicId(q.cat),
    topicName: q.cat,
    points: q.points,
    text: q.q,
    options: options(q),
    imageUrl: mediaUrl(q.image),
    videoUrl: mediaUrl(q.video),
    pageUrl: pageUrl(q),
  }
}

function explanationView(q: Question) {
  const e = EXPLANATIONS[String(q.id)]
  if (!e) return { why: null, flag: null, sign: null, sources: [] }
  return {
    why: e.why,
    flag: e.flag ?? null,
    sign: e.sign ?? null,
    sources: e.sources.map((s) => ({ citation: sourceLabel(s), quote: s.quote, url: sourceUrl(s) })),
  }
}

const optionLine = (o: { letter: string; text: string; imageUrl: string | null }) =>
  `  ${o.letter.toUpperCase()}) ${o.text || '(obrázek)'}${o.imageUrl ? ` [obrázek: ${o.imageUrl}]` : ''}`

function practiceText(v: ReturnType<typeof practiceView>, n?: number) {
  const head = `${n !== undefined ? `${n}. ` : ''}[otázka ${v.id} · ${v.topicName} · ${v.points} b.] ${v.text}`
  const media = [v.imageUrl && `  Obrázek: ${v.imageUrl}`, v.videoUrl && `  Video: ${v.videoUrl}`].filter(Boolean)
  return [head, ...media, ...v.options.map(optionLine), `  Stránka otázky: ${v.pageUrl}`].join('\n')
}

function sourcesText(x: ReturnType<typeof explanationView>) {
  return x.sources.map((s) => `„${s.quote}“ — ${s.citation} (${s.url})`)
}

// ---------- input validation ----------

type Args = Record<string, unknown>

function questionIdArg(args: Args): Question {
  const raw = args.question_id
  const id = typeof raw === 'string' && /^\d+$/.test(raw.trim()) ? Number(raw) : raw
  if (typeof id !== 'number' || !Number.isInteger(id)) {
    throw new ToolInputError('question_id must be an integer between 1 and 1136.')
  }
  const q = BY_ID.get(id)
  if (!q) throw new ToolInputError(`No question with id ${id}. Valid ids are 1 to ${QUESTIONS.length}.`)
  return q
}

function seedArg(args: Args): number {
  const raw = args.seed
  if (raw === undefined || raw === null) return crypto.getRandomValues(new Uint32Array(1))[0]
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0 || raw > 0xffffffff) {
    throw new ToolInputError('seed must be an integer between 0 and 4294967295.')
  }
  return raw
}

function topicArg(args: Args): ExamGroup | null {
  const raw = args.topic
  if (raw === undefined || raw === null || raw === '') return null
  if (typeof raw !== 'string') throw new ToolInputError(`topic must be one of: ${TOPIC_IDS.join(', ')}.`)
  const key = raw.trim().toLowerCase()
  const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const hit = META.categories.find((c) => c.id === key || fold(c.name) === fold(key) || topicSlug(c.name) === key)
  if (!hit) throw new ToolInputError(`Unknown topic "${raw}". Use one of: ${TOPIC_IDS.join(', ')}.`)
  return hit.id as ExamGroup
}

// ---------- schemas ----------

const str = { type: 'string' }
const int = { type: 'integer' }
const nullableStr = { type: ['string', 'null'] }
const topicEnum = { type: 'string', enum: TOPIC_IDS }

const optionSchema = {
  type: 'object',
  properties: { letter: { type: 'string', enum: LETTERS }, text: str, imageUrl: nullableStr },
  required: ['letter', 'text', 'imageUrl'],
}

const practiceQuestionSchema = {
  type: 'object',
  properties: {
    id: int,
    topic: topicEnum,
    topicName: str,
    points: int,
    text: str,
    options: { type: 'array', items: optionSchema },
    imageUrl: nullableStr,
    videoUrl: nullableStr,
    pageUrl: str,
  },
  required: ['id', 'topic', 'topicName', 'points', 'text', 'options', 'imageUrl', 'videoUrl', 'pageUrl'],
}

const explanationProps = {
  why: nullableStr,
  flag: nullableStr,
  sign: {
    type: ['object', 'null'],
    properties: { code: str, name: str },
    required: ['code', 'name'],
  },
  sources: {
    type: 'array',
    items: {
      type: 'object',
      properties: { citation: str, quote: str, url: str },
      required: ['citation', 'quote', 'url'],
    },
  },
}

const examRulesSchema = {
  type: 'object',
  properties: {
    questions: int,
    maxPoints: int,
    passPoints: int,
    timeLimitMinutes: int,
  },
  required: ['questions', 'maxPoints', 'passPoints', 'timeLimitMinutes'],
}

const examRules = () => ({
  questions: EXAM.totalQuestions,
  maxPoints: EXAM.maxPoints,
  passPoints: EXAM.passThreshold,
  timeLimitMinutes: EXAM.timeLimitMinutes,
})

// ---------- tools ----------

interface Tool {
  def: ToolDef
  run: (args: Args) => ToolResult
}

const listTopics: Tool = {
  def: {
    name: 'list_topics',
    title: 'List exam topics',
    description:
      'Lists the seven topics (okruhy) of the Czech driving-licence theory exam (řidičský průkaz, autoškola) with how many official questions each has, how many questions and points each carries in the real exam, and a link to its practice page on autoskola.dravec.org. Use it when the user asks what the exam covers or how it is scored, or to get topic ids for get_practice_questions. Data is the official question bank of the Czech Ministry of Transport; texts are in Czech.',
    inputSchema: { type: 'object', properties: {} },
    outputSchema: {
      type: 'object',
      properties: {
        topics: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: topicEnum,
              name: str,
              questionCount: int,
              examQuestions: int,
              pointsPerQuestion: int,
              examPoints: int,
              topicUrl: str,
            },
            required: ['id', 'name', 'questionCount', 'examQuestions', 'pointsPerQuestion', 'examPoints', 'topicUrl'],
          },
        },
        totalQuestions: int,
        exam: examRulesSchema,
        source: str,
        siteUrl: str,
      },
      required: ['topics', 'totalQuestions', 'exam', 'source', 'siteUrl'],
    },
    annotations: annotations('List exam topics'),
  },
  run() {
    const topics = META.categories.map((c) => {
      const part = EXAM.composition.find((p) => p.group === c.group)!
      return {
        id: c.id as ExamGroup,
        name: c.name,
        questionCount: QUESTIONS.filter((q) => q.cat === c.name).length,
        examQuestions: part.count,
        pointsPerQuestion: part.pointsPerQuestion,
        examPoints: part.count * part.pointsPerQuestion,
        topicUrl: topicUrl(c.name),
      }
    })
    const rules = examRules()
    const lines = topics.map(
      (t) => `- ${t.name} (${t.id}): ${t.questionCount} otázek; u zkoušky ${t.examQuestions} × ${t.pointsPerQuestion} b. = ${t.examPoints} b. ${t.topicUrl}`,
    )
    const text = [
      `Okruhy teoretické zkoušky (${QUESTIONS.length} oficiálních otázek):`,
      ...lines,
      `Zkouška: ${rules.questions} otázek, ${rules.timeLimitMinutes} minut, k úspěchu ${rules.passPoints} z ${rules.maxPoints} bodů. ${EXAM_GUIDE_URL}`,
    ].join('\n')
    return {
      content: [{ type: 'text', text }],
      structuredContent: {
        topics,
        totalQuestions: QUESTIONS.length,
        exam: rules,
        source: META.source,
        siteUrl: SITE,
      },
    }
  },
}

const getPracticeQuestions: Tool = {
  def: {
    name: 'get_practice_questions',
    title: 'Get practice questions',
    description:
      'Returns official Czech driving-licence theory exam questions to practise, WITHOUT the correct answers, so the user can answer them first. Each question has its id, Czech text, lettered options (a, b, sometimes c), a picture or video URL when the question has one, its points, and the URL of its page on autoskola.dravec.org (the page shows the answer and the law it rests on, so share it after the user has answered). Use it when the user wants to practise or be quizzed. Optional topic (from list_topics), count 1-20 (default 10), and seed to repeat the same draw. After the user answers, call check_answer with the question id and their letter. Do not reveal answers before the user has answered.',
    inputSchema: {
      type: 'object',
      properties: {
        topic: {
          type: 'string',
          enum: TOPIC_IDS,
          description: 'Topic id from list_topics (e.g. "znacky" for road signs). Omit for questions from all topics.',
        },
        count: { type: 'integer', minimum: 1, maximum: 20, default: 10, description: 'How many questions (1-20).' },
        seed: {
          type: 'integer',
          minimum: 0,
          maximum: 4294967295,
          description: 'Optional. The same seed, topic and count return the same questions.',
        },
      },
    },
    outputSchema: {
      type: 'object',
      properties: {
        topic: { type: ['string', 'null'], enum: [...TOPIC_IDS, null] },
        seed: int,
        questions: { type: 'array', items: practiceQuestionSchema },
        siteUrl: str,
      },
      required: ['topic', 'seed', 'questions', 'siteUrl'],
    },
    annotations: annotations('Get practice questions'),
  },
  run(args) {
    const topic = topicArg(args)
    const rawCount = args.count ?? 10
    if (typeof rawCount !== 'number' || !Number.isInteger(rawCount) || rawCount < 1 || rawCount > 20) {
      throw new ToolInputError('count must be an integer from 1 to 20.')
    }
    const seed = seedArg(args)
    const pool = topic ? QUESTIONS.filter((q) => topicId(q.cat) === topic) : QUESTIONS
    const questions = sample(pool, rawCount, makeRng(seed)).map(practiceView)
    const text = [
      `${questions.length} cvičných otázek${topic ? ` z okruhu ${questions[0]?.topicName}` : ''} (seed ${seed}). Správné odpovědi nejsou uvedeny; po odpovědi zavolej check_answer.`,
      '',
      ...questions.map((v, i) => practiceText(v, i + 1)),
      '',
      `Procvičování na webu: ${topic ? topicUrl(questions[0].topicName) : SITE}`,
    ].join('\n')
    return {
      content: [{ type: 'text', text }],
      structuredContent: { topic, seed, questions, siteUrl: SITE },
    }
  },
}

const checkAnswer: Tool = {
  def: {
    name: 'check_answer',
    title: 'Check an answer',
    description:
      'Checks the user\'s answer to one official Czech driving-licence theory exam question. Returns whether it is right, the correct option, why (in Czech), the quoted provision of Czech law it rests on with a link, and the question\'s page on autoskola.dravec.org. Use it after the user answers a question from get_practice_questions or mock_exam. The answer is the option letter: a, b or c.',
    inputSchema: {
      type: 'object',
      properties: {
        question_id: { type: 'integer', minimum: 1, maximum: QUESTIONS.length, description: 'Question id (1-1136).' },
        answer: { type: 'string', enum: LETTERS, description: 'The letter the user chose: a, b or c.' },
      },
      required: ['question_id', 'answer'],
    },
    outputSchema: {
      type: 'object',
      properties: {
        questionId: int,
        answer: { type: 'string', enum: LETTERS },
        isCorrect: { type: 'boolean' },
        correctOption: optionSchema,
        points: int,
        ...explanationProps,
        pageUrl: str,
      },
      required: ['questionId', 'answer', 'isCorrect', 'correctOption', 'points', 'why', 'flag', 'sign', 'sources', 'pageUrl'],
    },
    annotations: annotations('Check an answer'),
  },
  run(args) {
    const q = questionIdArg(args)
    const raw = typeof args.answer === 'string' ? args.answer.trim().toLowerCase().replace(/[).]$/, '') : ''
    const valid = options(q).map((o) => o.letter)
    if (!valid.includes(raw as Choice)) {
      throw new ToolInputError(`answer must be one of ${valid.join(', ')} for question ${q.id}.`)
    }
    const answer = raw as Choice
    const isCorrect = answer === q.correct
    const correctOption = options(q).find((o) => o.letter === q.correct)!
    const x = explanationView(q)
    const text = [
      `Otázka ${q.id}: ${isCorrect ? 'správně' : 'špatně'}. Správná odpověď: ${q.correct.toUpperCase()}) ${correctOption.text || '(obrázek)'}`,
      x.why && `Proč: ${x.why}`,
      x.flag && `Pozor: ${x.flag}`,
      ...sourcesText(x),
      `Stránka otázky: ${pageUrl(q)}`,
    ]
      .filter(Boolean)
      .join('\n')
    return {
      content: [{ type: 'text', text }],
      structuredContent: { questionId: q.id, answer, isCorrect, correctOption, points: q.points, ...x, pageUrl: pageUrl(q) },
    }
  },
}

const getQuestion: Tool = {
  def: {
    name: 'get_question',
    title: 'Get a question with its answer',
    description:
      'Returns one official Czech driving-licence theory exam question by id, WITH its correct answer, the explanation (in Czech), the quoted provision of Czech law and the question\'s page on autoskola.dravec.org. Use it when the user asks about a specific question number or wants the answer and reasoning explained. To quiz the user instead, use get_practice_questions.',
    inputSchema: {
      type: 'object',
      properties: {
        question_id: { type: 'integer', minimum: 1, maximum: QUESTIONS.length, description: 'Question id (1-1136).' },
      },
      required: ['question_id'],
    },
    outputSchema: {
      type: 'object',
      properties: {
        ...practiceQuestionSchema.properties,
        correctAnswer: { type: 'string', enum: LETTERS },
        ...explanationProps,
      },
      required: [...practiceQuestionSchema.required, 'correctAnswer', 'why', 'flag', 'sign', 'sources'],
    },
    annotations: annotations('Get a question with its answer'),
  },
  run(args) {
    const q = questionIdArg(args)
    const v = practiceView(q)
    const x = explanationView(q)
    const text = [
      practiceText(v),
      `Správná odpověď: ${q.correct.toUpperCase()}`,
      x.why && `Proč: ${x.why}`,
      x.flag && `Pozor: ${x.flag}`,
      ...sourcesText(x),
    ]
      .filter(Boolean)
      .join('\n')
    return {
      content: [{ type: 'text', text }],
      structuredContent: { ...v, correctAnswer: q.correct, ...x },
    }
  },
}

const mockExam: Tool = {
  def: {
    name: 'mock_exam',
    title: 'Draw a mock exam',
    description:
      'Draws a mock Czech driving-licence theory exam in the official format: 25 questions drawn per topic as in the real test (10 rules, 3 signs, 3 traffic situations, 4 safe driving, 2 vehicle conditions, 2 related regulations, 1 first aid), 50 points in total, pass at 43 points, 30 minutes. Questions come WITHOUT answers. Use it when the user wants a practice test or to check whether they are ready. Score their answers with check_answer (each question\'s points are included). Optional seed repeats the same exam. The timed version runs at autoskola.dravec.org/zkouska-nanecisto/.',
    inputSchema: {
      type: 'object',
      properties: {
        seed: {
          type: 'integer',
          minimum: 0,
          maximum: 4294967295,
          description: 'Optional. The same seed returns the same exam.',
        },
      },
    },
    outputSchema: {
      type: 'object',
      properties: {
        seed: int,
        rules: examRulesSchema,
        composition: {
          type: 'array',
          items: {
            type: 'object',
            properties: { topic: topicEnum, questions: int, pointsPerQuestion: int },
            required: ['topic', 'questions', 'pointsPerQuestion'],
          },
        },
        questions: { type: 'array', items: practiceQuestionSchema },
        examUrl: str,
      },
      required: ['seed', 'rules', 'composition', 'questions', 'examUrl'],
    },
    annotations: annotations('Draw a mock exam'),
  },
  run(args) {
    const seed = seedArg(args)
    const questions = buildExam(makeRng(seed)).map(practiceView)
    const rules = examRules()
    const text = [
      `Zkušební test nanečisto (seed ${seed}): ${rules.questions} otázek, ${rules.timeLimitMinutes} minut, k úspěchu ${rules.passPoints} z ${rules.maxPoints} bodů. Správné odpovědi nejsou uvedeny; vyhodnoť je přes check_answer.`,
      '',
      ...questions.map((v, i) => practiceText(v, i + 1)),
      '',
      `Test s časomírou: ${EXAM_GUIDE_URL}`,
    ].join('\n')
    return {
      content: [{ type: 'text', text }],
      structuredContent: {
        seed,
        rules,
        composition: EXAM.composition.map((p) => ({ topic: p.group, questions: p.count, pointsPerQuestion: p.pointsPerQuestion })),
        questions,
        examUrl: EXAM_GUIDE_URL,
      },
    }
  },
}

const TOOLS: Tool[] = [listTopics, getPracticeQuestions, checkAnswer, getQuestion, mockExam]
const BY_NAME = new Map(TOOLS.map((t) => [t.def.name, t]))

export const toolDefs = (): ToolDef[] => TOOLS.map((t) => t.def)
export const hasTool = (name: string) => BY_NAME.has(name)

/** Runs a tool; bad arguments come back as an isError result the model can read and correct. */
export function callTool(name: string, args: Args): ToolResult {
  const tool = BY_NAME.get(name)
  if (!tool) return fail(`Unknown tool: ${name}`)
  try {
    return tool.run(args)
  } catch (e) {
    if (e instanceof ToolInputError) return fail(e.message)
    throw e
  }
}
