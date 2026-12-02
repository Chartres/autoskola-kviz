// A stateless MCP server over Streamable HTTP (spec 2025-06-18; also answers 2025-11-25,
// 2025-03-26 and 2024-11-05 clients). POST /mcp takes JSON-RPC 2.0 and answers with
// application/json; no sessions, no SSE stream, no auth (every tool is read-only, public data).
// Runs on Cloudflare Pages Functions (functions/mcp.ts) and in Vitest (mcp/server.test.ts).

import { callTool, hasTool, SITE, toolDefs } from './tools'

export const SERVER_INFO = {
  name: 'autoskola-kviz',
  title: 'Autoškola kvíz',
  version: '1.0.0',
  websiteUrl: SITE,
}

/** Newest first; a client asking for something else gets the newest. */
export const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
export const LATEST_PROTOCOL = '2025-06-18'

export const INSTRUCTIONS =
  'Practice for the Czech driving-licence theory exam (autoškola) with the official question bank of the Czech Ministry of Transport (1136 questions, in Czech). ' +
  'To quiz the user: get_practice_questions or mock_exam (no answers), then check_answer for each answer. ' +
  'get_question gives one question with its answer and the quoted law. ' +
  'Always share the question page link (autoskola.dravec.org) the results include.'

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id, Mcp-Protocol-Version',
  'Access-Control-Max-Age': '86400',
}

type Id = string | number | null

interface RpcRequest {
  jsonrpc: '2.0'
  id?: Id
  method: string
  params?: unknown
}

export const ERR = {
  parse: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internal: -32603,
} as const

const rpcError = (id: Id, code: number, message: string) => ({ jsonrpc: '2.0' as const, id, error: { code, message } })
const rpcResult = (id: Id, result: unknown) => ({ jsonrpc: '2.0' as const, id, result })

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS, ...extra },
  })
}

const empty = (status: number, extra: Record<string, string> = {}) =>
  new Response(null, { status, headers: { ...CORS_HEADERS, ...extra } })

export function negotiate(requested: unknown): string {
  return typeof requested === 'string' && PROTOCOL_VERSIONS.includes(requested) ? requested : LATEST_PROTOCOL
}

/** Handles one JSON-RPC message; returns null for notifications (nothing to send back). */
export function handleMessage(msg: unknown): object | null {
  if (!isObject(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    // A JSON-RPC response from the client (we never send requests, but be tolerant): no reply.
    if (isObject(msg) && msg.jsonrpc === '2.0' && !('method' in msg) && ('result' in msg || 'error' in msg)) return null
    const id = isObject(msg) && (typeof msg.id === 'string' || typeof msg.id === 'number') ? msg.id : null
    return rpcError(id, ERR.invalidRequest, 'Invalid Request: expected a JSON-RPC 2.0 request')
  }
  const req = msg as unknown as RpcRequest
  const isNotification = !('id' in req)
  if (isNotification) return null // notifications/initialized, notifications/cancelled, …
  const id = req.id as Id
  if (id !== null && typeof id !== 'string' && typeof id !== 'number') {
    return rpcError(null, ERR.invalidRequest, 'Invalid Request: id must be a string or number')
  }
  if (req.params !== undefined && !isObject(req.params)) {
    return rpcError(id, ERR.invalidParams, 'Invalid params: params must be an object')
  }
  const params = (req.params ?? {}) as Record<string, unknown>

  switch (req.method) {
    case 'initialize':
      return rpcResult(id, {
        protocolVersion: negotiate(params.protocolVersion),
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      })
    case 'ping':
      return rpcResult(id, {})
    case 'tools/list':
      return rpcResult(id, { tools: toolDefs() })
    case 'tools/call': {
      const name = params.name
      if (typeof name !== 'string') return rpcError(id, ERR.invalidParams, 'Invalid params: name is required')
      if (!hasTool(name)) return rpcError(id, ERR.invalidParams, `Unknown tool: ${name}`)
      const args = params.arguments ?? {}
      if (!isObject(args)) return rpcError(id, ERR.invalidParams, 'Invalid params: arguments must be an object')
      try {
        return rpcResult(id, callTool(name, args))
      } catch {
        return rpcError(id, ERR.internal, 'Internal error')
      }
    }
    default:
      return rpcError(id, ERR.methodNotFound, `Method not found: ${req.method}`)
  }
}

/** The HTTP endpoint: POST JSON-RPC, OPTIONS preflight, GET/DELETE answered 405 (no SSE, no sessions). */
export async function handleMcp(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') return empty(204)
  if (request.method !== 'POST') {
    // No server-initiated stream and no sessions to delete: per the Streamable HTTP spec, 405.
    return json(rpcError(null, ERR.invalidRequest, 'Method not allowed: POST JSON-RPC to this endpoint'), 405, {
      Allow: 'POST, OPTIONS',
    })
  }

  const version = request.headers.get('mcp-protocol-version')
  if (version !== null && !PROTOCOL_VERSIONS.includes(version)) {
    return json(rpcError(null, ERR.invalidRequest, `Unsupported MCP-Protocol-Version: ${version}`), 400)
  }

  let body: unknown
  try {
    body = JSON.parse(await request.text())
  } catch {
    return json(rpcError(null, ERR.parse, 'Parse error'), 400)
  }

  if (Array.isArray(body)) {
    // JSON-RPC batch (allowed by protocol 2025-03-26; harmless to accept for others).
    if (body.length === 0) return json(rpcError(null, ERR.invalidRequest, 'Invalid Request: empty batch'), 400)
    const replies = body.map(handleMessage).filter((r): r is object => r !== null)
    return replies.length ? json(replies) : empty(202)
  }
  const reply = handleMessage(body)
  return reply ? json(reply) : empty(202)
}
