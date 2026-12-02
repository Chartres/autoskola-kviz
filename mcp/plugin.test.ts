// @vitest-environment node
// Guards the ChatGPT app package (mcp/plugin/) against the limits in OpenAI's submission docs
// (developers.openai.com/plugins/deploy/submission, read 2026-12-02).
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const plugin = JSON.parse(readFileSync('mcp/plugin/plugin.json', 'utf8'))
const mcp = JSON.parse(readFileSync('mcp/plugin/mcp.json', 'utf8'))
const openai = plugin.extensions['com.openai']
const ui = openai.interface

function pngSize(path: string) {
  const b = readFileSync(path)
  expect(b.subarray(1, 4).toString()).toBe('PNG')
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }
}

describe('ChatGPT app package', () => {
  it('names the plugin and points at the one remote MCP server', () => {
    expect(plugin.name).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    expect(plugin.name.length).toBeLessThanOrEqual(64)
    expect(mcp.mcpServers).toEqual({
      'autoskola-kviz': { type: 'streamable-http', url: 'https://autoskola-mcp.dravec.org/mcp' },
    })
  })

  it('keeps the listing fields inside their limits', () => {
    expect(ui.displayName.length).toBeLessThanOrEqual(30)
    expect(ui.shortDescription.length).toBeLessThanOrEqual(30)
    expect(ui.longDescription.length).toBeLessThanOrEqual(4000)
    expect(ui.developerName.length).toBeLessThanOrEqual(80)
    expect(ui.defaultPrompt.length).toBeLessThanOrEqual(3)
    for (const p of ui.defaultPrompt) expect(p.length).toBeLessThanOrEqual(128)
    for (const c of [ui.brandColor, ui.brandColorDark]) expect(c).toMatch(/^#[0-9A-Fa-f]{6}$/)
    // Metadata may not mention pricing, nor append "MCP"/"Plugin" to the name.
    const listing = [ui.displayName, ui.shortDescription, ui.longDescription, plugin.description].join(' ')
    expect(listing).not.toMatch(/\b(free|zdarma|price|discount|premium)\b/i)
    expect(ui.displayName).not.toMatch(/MCP|Plugin/i)
  })

  it('has HTTPS website, support, privacy and terms URLs', () => {
    for (const k of ['websiteURL', 'supportURL', 'privacyPolicyURL', 'termsOfServiceURL']) {
      expect(ui[k]).toMatch(/^https:\/\/[^@\s]+$/)
      expect(ui[k].length).toBeLessThanOrEqual(1024)
    }
    expect(existsSync('mcp/public/privacy.html')).toBe(true)
    expect(existsSync('mcp/public/terms.html')).toBe(true)
  })

  it('ships square PNG icons of at least 48 px', () => {
    for (const k of ['logo', 'composerIcon']) {
      const { w, h } = pngSize(`mcp/plugin/${ui[k].replace(/^\.\//, '')}`)
      expect(w).toBe(h)
      expect(w).toBeGreaterThanOrEqual(48)
    }
    expect(pngSize('mcp/public/icon-512.png')).toEqual({ w: 512, h: 512 })
  })

  it('has five positive and three negative review cases naming real tools', async () => {
    const { toolDefs } = await import('./tools')
    const names = new Set(toolDefs().map((t) => t.name))
    expect(openai.review.test_cases.positive).toHaveLength(5)
    expect(openai.review.test_cases.negative).toHaveLength(3)
    for (const c of openai.review.test_cases.positive) {
      expect(c.description && c.prompt && c.expected_behavior).toBeTruthy()
      for (const t of c.tools_triggered) expect(names.has(t)).toBe(true)
    }
    expect(openai.review.commerce).toBe(false)
  })

  it('carries no credentials or reviewer-only fields', () => {
    const text = JSON.stringify({ plugin, mcp })
    for (const k of ['clientSecret', 'test_credentials', 'reviewer_instructions', 'headers']) expect(text).not.toContain(`"${k}"`)
  })
})
