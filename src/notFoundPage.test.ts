import { existsSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

// Cloudflare Pages serves a top-level 404.html with status 404; without it, unknown paths
// return the home page with status 200 (a soft 404). public/ is copied into dist/ by the build.
it('ships public/404.html with a link home', () => {
  expect(existsSync('public/404.html')).toBe(true)
  expect(readFileSync('public/404.html', 'utf8')).toContain('href="/"')
})
