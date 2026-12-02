// OpenAI domain verification: GET /.well-known/openai-apps-challenge must return the exact token
// from the submission portal as plain text. Pavol sets it as the OPENAI_APPS_CHALLENGE variable of
// the `autoskola-mcp` Cloudflare Pages project (no commit needed); unset, this answers 404.
interface Ctx {
  env: { OPENAI_APPS_CHALLENGE?: string }
}

export const onRequestGet = ({ env }: Ctx): Response => {
  const token = env.OPENAI_APPS_CHALLENGE?.trim()
  return token
    ? new Response(token, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } })
    : new Response('Not configured', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
}
