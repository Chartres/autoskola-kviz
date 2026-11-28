import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

// llms.txt is what assistants read about the app: it must describe the live product.
const llms = readFileSync('public/llms.txt', 'utf8')

describe('llms.txt describes the live app', () => {
  it('names the sets of 20 with a results screen, resuming a set, and expected points against 43', () => {
    expect(llms).toMatch(/sets of 20/)
    expect(llms).toMatch(/results screen/)
    expect(llms).toMatch(/left unfinished|unfinished set/)
    expect(llms).toMatch(/expected exam points per okruh/)
    expect(llms).toMatch(/43 of 50|43\/50/)
  })

  it('no longer claims mastery per okruh is what Home shows', () => {
    expect(llms).not.toMatch(/mastery per okruh instead of grades/)
  })
})
