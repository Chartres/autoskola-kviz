// Persona journeys from docs/PERSONAS.md that no other spec walks. P1–P3 and P6 live in
// sets/resume/signature, readiness, exam-result and jizdy journey specs; P7 is a documented gap.
import { test, expect } from '@playwright/test'
import { answerFromMemory } from './answers'

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

test('P4 Jiří: back after 12 points — a full mock exam, scored in points against 43, then his mistakes', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Procvičovat' }).click()
  await page.getByRole('button', { name: /Zkušební test/ }).click()
  await expect(page.getByText('01 / 25')).toBeVisible()
  await expect(page.getByRole('timer')).toBeVisible()

  // He answers on what he remembers from twenty years of driving: here, the first option each time.
  for (let i = 1; i <= 25; i++) {
    await expect(page.getByText(`${String(i).padStart(2, '0')} / 25`)).toBeVisible()
    await page.locator('button[data-state="idle"]').first().click()
    await expect(page.locator('button[data-state="correct"]')).toHaveCount(0) // no reveal in the exam
    await page.getByRole('button', { name: i === 25 ? 'Dokončit' : /^Další/ }).click()
  }

  // The verdict in the official model: points out of 50, the 43 needed, a bar per okruh.
  await expect(page.getByText(/^(Prospěl|Neprospěl)\(a\)$/)).toBeVisible()
  await expect(page.getByText('/ 50')).toBeVisible()
  await expect(page.getByText('Pro úspěch 43 z 50 bodů.')).toBeVisible()
  await expect(page.getByRole('progressbar', { name: 'Dopravní situace' })).toBeVisible()
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
  await page.screenshot({ path: 'e2e/shots/persona-jiri-exam-result.png' })

  // What he got wrong, with the right answer next to it, and a round to drill exactly those.
  await expect(page.getByText(/^Chybné odpovědi \(\d+\)$/)).toBeVisible()
  await page.getByText(/^Chybné odpovědi/).scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'e2e/shots/persona-jiri-mistakes.png' })
  await page.getByRole('button', { name: 'Opakovat chyby' }).click()
  await expect(page.getByRole('group', { name: 'Možnosti odpovědi' })).toBeVisible()
})

test('P5 Lucie: a search lands on one question — the answer, the law behind it, then the okruh', async ({ page }) => {
  // Her search: "chodec smí vstoupit na přechod pro chodce" → the static page of question 13.
  await page.goto('/otazka/13-chodec-smi-vstoupit-na-prechod-pro-chodce/')
  await expect(page).toHaveTitle(/přechod pro chodce/i)
  await expect(page.getByRole('heading', { level: 2, name: /přechod pro chodce/ })).toBeVisible()

  // She tries it before reading: the app reveals the right option and why, quoting § 54.
  const known = new Map<string, number>()
  await answerFromMemory(page, known)
  await expect(page.locator('button[data-state="correct"]')).toHaveCount(1)
  const why = page.getByRole('region', { name: 'Proč' })
  await expect(why).toContainText('§ 54')
  await expect(why.getByRole('link').first()).toHaveAttribute('href', /zakonyprolidi\.cz/)
  await why.scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'e2e/shots/persona-lucie-search-answer.png' })

  // And keeps going in the same okruh without finding a menu.
  await page.getByRole('button', { name: /^Další/ }).click()
  await expect(page.getByText(/^02 \/ \d+$/)).toBeVisible()
  await expect(page.locator('button[data-state="correct"]')).toHaveCount(0)
})
