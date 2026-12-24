import { expect, test } from '@playwright/test'
import { loginAndOnboard, MOCK_URL, resetBackend, waitForCloudSync } from './helpers'

interface CloudPlanRow {
  data?: {
    weekPlan?: {
      days?: Array<{
        exercises?: Array<{ name: string; sets: string }>
      }>
    }
  }
}

test.beforeEach(async ({ request }) => {
  await resetBackend(request)
})

test('计划页调整这天：周一加动作并改组数，刷新后保持 @smoke', async ({ page }) => {
  await loginAndOnboard(page)
  await waitForCloudSync(page)

  await page.getByRole('tab', { name: '计划' }).click()
  await page.locator('#fitup-day-0 button[aria-controls="day-body-0"]').click()

  const detail = page.getByTestId('desktop-day-detail')
  await detail.getByRole('button', { name: '调整这天' }).click()
  await expect(detail.getByRole('button', { name: '完成调整' })).toBeVisible()
  await expect(detail.getByText('只改本周；沿用本周计划时会一起带走')).toBeVisible()

  // 加动作：切到「背」并加入「超人式（练下背）」
  await detail.getByRole('button', { name: '加动作' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: '背' }).click()
  await dialog.getByRole('button', { name: /^超人式（练下背）/ }).click()
  await expect(dialog).toBeHidden()
  await expect(detail.getByText('超人式（练下背）')).toBeVisible()

  // 把首个可记组动作（俯卧撑）从 3 组加到 4 组
  await detail.getByRole('button', { name: '增加俯卧撑（跪姿可退阶）组数' }).click()
  await expect(detail.getByText('4 组 × 8-12 次')).toBeVisible()
  await detail.getByRole('button', { name: '完成调整' }).click()

  // 等待 800ms 防抖同步落盘到 mock 云端
  await expect
    .poll(
      async () => {
        const res = await page.request.get(`${MOCK_URL}/__state`, { maxRetries: 1 })
        const { rows } = (await res.json()) as { rows: Record<string, CloudPlanRow> }
        return Object.values(rows).some((row) => {
          const exs = row?.data?.weekPlan?.days?.[0]?.exercises ?? []
          return (
            exs.some((e) => e.name === '超人式（练下背）') &&
            exs.some((e) => e.name === '俯卧撑（跪姿可退阶）' && e.sets.startsWith('4 组'))
          )
        })
      },
      { timeout: 15_000 },
    )
    .toBe(true)

  // 刷新后仍在
  await page.reload()
  await page.getByRole('tab', { name: '计划' }).click()
  await page.locator('#fitup-day-0 button[aria-controls="day-body-0"]').click()
  await expect(detail.getByText('超人式（练下背）')).toBeVisible()
  await expect(detail.getByText('4 组 × 8-12 次')).toBeVisible()
})
