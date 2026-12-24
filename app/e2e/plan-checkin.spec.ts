import { expect, test } from '@playwright/test'
import { loginAndOnboard, resetBackend } from './helpers'

test.beforeEach(async ({ request }) => {
  await resetBackend(request)
})

test('计划页进训练 → 逐组完成并启动休息计时 → 返回计划页看勾选与只读本次摘要 @smoke', async ({
  page,
}) => {
  await loginAndOnboard(page)
  await page.getByRole('tab', { name: '计划' }).click()

  await page.locator('#fitup-day-0 button[aria-controls="day-body-0"]').click()
  const enterTrainBtn = page.getByRole('button', { name: '进入训练' })
  await expect(enterTrainBtn).toBeVisible()
  await enterTrainBtn.click()
  await expect(page).toHaveURL(/#\/train\/0$/)

  // 完成热身进入首个记组动作
  await page.getByRole('button', { name: '完成这一项' }).click()

  // 完成全部 3 组；第 1 组完成后休息计时器可见
  const numbers = page.locator('input[id^="set-"]')
  const count = await numbers.count()
  expect(count).toBeGreaterThan(0)
  for (let i = 0; i < count; i += 1) {
    await numbers.nth(i).fill(count > 1 && i === 0 ? '12.5' : '10')
  }
  await page.getByRole('button', { name: '完成第 1 组' }).click()
  await expect(page.getByRole('timer')).toBeVisible()
  await page.getByRole('button', { name: '完成第 2 组' }).click()
  await page.getByRole('button', { name: '完成第 3 组' }).click()

  // 回到计划页展开/选中周一，断言已自动打卡且展示只读「本次：…」摘要
  await page.getByRole('button', { name: /退出/ }).click()
  await expect(page).toHaveURL(/#\/today$/)
  await page.getByRole('tab', { name: '计划' }).click()
  await page.locator('#fitup-day-0 button[aria-controls="day-body-0"]').click()

  await expect(page.locator('p:visible', { hasText: /本次：/ }).first()).toBeVisible()
  await expect(page.getByRole('checkbox', { checked: true }).first()).toBeVisible()
})
