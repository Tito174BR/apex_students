import { test, expect } from '@playwright/test'

// See here how to get started:
// https://playwright.dev/docs/intro
test('visits the app root url', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('h1')).toContainText('Estude com clareza.')
})

test('compares retention scenarios in the future radar', async ({ page }) => {
  await page.route('**/api/v1/study/retention-forecast', async (route) => {
    await route.fulfill({
      json: {
        projections: [
          {
            scenario: 'NO_ACTION',
            points: [
              { day: 0, retention: 0.7 },
              { day: 30, retention: 0.28 },
            ],
          },
          {
            scenario: 'QUICK_REVIEW',
            points: [
              { day: 0, retention: 0.78 },
              { day: 30, retention: 0.61 },
            ],
          },
          {
            scenario: 'PRACTICE',
            points: [
              { day: 0, retention: 0.9 },
              { day: 30, retention: 0.74 },
            ],
          },
        ],
        recommendedScenario: 'QUICK_REVIEW',
        policy: 'KAIRYA_RETENTION_V1',
      },
    })
  })

  await page.goto('/radar-do-futuro?topic=Fotoss%C3%ADntese')
  await expect(page.getByLabel('Conteúdo')).toHaveValue('Fotossíntese')
  await page.getByRole('button', { name: 'Simular futuros' }).click()

  await expect(page.locator('.radar-result h2')).toContainText('Revisão curta')
  await expect(page.getByRole('img', { name: /retenção/i })).toBeVisible()
  await expect(page.getByText('61%')).toBeVisible()
})
