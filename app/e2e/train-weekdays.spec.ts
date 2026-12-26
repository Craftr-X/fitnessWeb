import { expect, test } from '@playwright/test'
import { cloudRows, resetBackend, waitForCloudSync } from './helpers'

test.beforeEach(async ({ request }) => {
  await resetBackend(request)
})

test.afterEach(async ({ request }) => {
  await resetBackend(request)
})

test('固定每周训练日：引导选二四六 → 刷新后改一三五本周不变 → 应用下周日期已变 @smoke', async ({
  page,
  request,
}) => {
  const email = `e2e-weekdays-${Date.now()}@example.com`
  await page.goto('/')
  await page.getByPlaceholder('you@example.com').fill(email)
  await page.getByRole('button', { name: '发送验证码' }).click()
  await expect(page.getByText('输入验证码')).toBeVisible()
  await page.locator('input[autocomplete="one-time-code"]').fill('123456')

  await expect(page.getByRole('button', { name: '下一步' })).toBeVisible()
  await page.getByRole('button', { name: '下一步' }).click()

  // 引导第 2 步：取消一三五，选中二四六
  await page.getByRole('button', { name: '周一' }).click()
  await page.getByRole('button', { name: '周三' }).click()
  await page.getByRole('button', { name: '周五' }).click()
  await page.getByRole('button', { name: '周二' }).click()
  await page.getByRole('button', { name: '周四' }).click()
  await page.getByRole('button', { name: '周六' }).click()

  await page.getByRole('button', { name: '生成我的计划' }).click()
  await page.getByRole('button', { name: '开始第 1 周' }).click()
  await expect(page.getByRole('tab', { name: '今日' })).toBeVisible()
  await waitForCloudSync(page)

  // 进入计划页：确认第 1 周排在二四六
  await page.getByRole('tab', { name: '计划' }).click()
  await expect(page.locator('#fitup-day-1')).toContainText('力量训练')
  await expect(page.locator('#fitup-day-3')).toContainText('力量训练')
  await expect(page.locator('#fitup-day-5')).toContainText('力量训练')
  await expect(page.locator('#fitup-day-0')).toContainText('休息')
  await expect(page.locator('#fitup-day-2')).toContainText('休息')
  await expect(page.locator('#fitup-day-4')).toContainText('休息')

  // 刷新后仍在二四六，打开「固定训练日」改成一三五
  await page.reload()
  await expect(page.locator('#fitup-day-1')).toContainText('力量训练')
  await page.getByRole('button', { name: '固定训练日' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText(/那周开始生效，本周不变/)).toBeVisible()
  await dialog.getByRole('button', { name: '周二' }).click()
  await dialog.getByRole('button', { name: '周四' }).click()
  await dialog.getByRole('button', { name: '周六' }).click()
  await dialog.getByRole('button', { name: '周一' }).click()
  await dialog.getByRole('button', { name: '周三' }).click()
  await dialog.getByRole('button', { name: '周五' }).click()
  await dialog.getByRole('button', { name: '保存固定训练日' }).click()

  // 保存后本周安排不变
  await expect(page.locator('#fitup-day-1')).toContainText('力量训练')
  await expect(page.locator('#fitup-day-3')).toContainText('力量训练')
  await expect(page.locator('#fitup-day-5')).toContainText('力量训练')
  await expect(page.locator('#fitup-day-0')).toContainText('休息')

  await expect
    .poll(async () => {
      const rows = await cloudRows(request)
      return Object.values(rows).some(
        (r) => JSON.stringify(r?.data?.profile?.trainWeekdays) === JSON.stringify([0, 2, 4]),
      )
    })
    .toBe(true)

  // 应用下周计划后，第 2 周日期变为一三五
  await page.getByRole('button', { name: '提前进入下周' }).click()
  await page.getByRole('button', { name: '再点确认' }).click()
  await expect(page.getByText('第 2 周', { exact: true }).first()).toBeVisible()
  await expect(page.locator('#fitup-day-0')).toContainText('力量训练')
  await expect(page.locator('#fitup-day-2')).toContainText('力量训练')
  await expect(page.locator('#fitup-day-4')).toContainText('力量训练')
  await expect(page.locator('#fitup-day-1')).toContainText('休息')
  await expect(page.locator('#fitup-day-3')).toContainText('休息')
  await expect(page.locator('#fitup-day-5')).toContainText('休息')
})
