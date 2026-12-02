// Cloudflare Pages Function: https://autoskola-mcp.dravec.org/mcp — the Autoškola kvíz MCP server.
// Only the `autoskola-mcp` Cloudflare Pages project reads this folder; the GitHub Pages build of
// the app (vite → dist/) never touches it. The server itself lives in mcp/server.ts.
import { handleMcp } from '../mcp/server'

export const onRequest = ({ request }: { request: Request }): Promise<Response> => handleMcp(request)
