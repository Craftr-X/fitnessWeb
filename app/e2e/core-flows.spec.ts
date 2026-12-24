import { expect, test } from '@playwright/test'
import { cloudRows, loginAndOnboard, resetBackend, setFault, waitForCloudSync } from './helpers'

test.beforeEach(async ({ request }) => {
  await resetBackend(request)
})

test.afterEach(async ({ request }) => {
  await resetBackend(request)
})

test('768px 平板：动作替换（零重叠）+ 负重记组 + 体重增删 + 退出登录 @smoke', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 })
  await page.goto('/')
  await page.getByPlaceholder('you@example.com').fill(`tablet-${Date.now()}@example.com`)
  await page.getByRole('button', { name: '发送验证码' }).click()
  await expect(page.getByText('输入验证码')).toBeVisible()
  await page.locator('input[autocomplete="one-time-code"]').fill('123456')

  await page.getByRole('button', { name: '下一步' }).click()
  await page.getByText('哑铃', { exact: true }).click()
  await page.getByRole('button', { name: '生成我的计划' }).click()
  await page.getByRole('button', { name: '开始第 1 周' }).click()

  // 进入计划页：验证默认无横向溢出，进训练页完成 1 组后回到计划页看只读摘要并换动作
  await page.getByRole('tab', { name: '计划' }).click()
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
  expect(overflow).toBe(true)

  const monBtn = page.locator('#fitup-day-0 button[aria-controls="day-body-0"]')
  if ((await monBtn.getAttribute('aria-expanded')) !== 'true') {
    await monBtn.click()
  }

  // 进入训练页完成热身与负重第 1 组（15 kg × 10 次）
  await page.locator('#day-body-0').getByRole('button', { name: '进入训练' }).click()
  await expect(page).toHaveURL(/#\/train\/0$/)
  await page.getByRole('button', { name: '完成这一项' }).click()
  await page.getByLabel('第 1 组重量（kg）').fill('15')
  await page.getByLabel('第 1 组次数').fill('10')
  await page.getByRole('button', { name: '完成第 1 组' }).click()
  await expect(page.getByText('已完成 1 组')).toBeVisible()

  await page.getByRole('button', { name: /退出/ }).click()
  await expect(page).toHaveURL(/#\/today$/)
  await page.getByRole('tab', { name: '计划' }).click()
  if ((await monBtn.getAttribute('aria-expanded')) !== 'true') {
    await monBtn.click()
  }
  await expect(page.locator('#day-body-0').getByText(/本次：.*15/)).toBeVisible()

  // 动作替换：候选必须不含当天现有动作，选第一项完成替换
  const daySwapLabels = await page.locator('#day-body-0 button[aria-label*="更换动作"]').evaluateAll((els) =>
    els.map((el) => el.getAttribute('aria-label') || ''),
  )
  await page.locator('#day-body-0 button[aria-label*="更换动作"]').first().click()
  const swapDlg = page.getByRole('dialog')
  const firstCandidateBtn = swapDlg.locator('button').first()
  const pickedName = (await firstCandidateBtn.innerText()).split('\n')[0].trim()
  expect(daySwapLabels.some((lbl) => lbl.includes(`为${pickedName}更换动作`))).toBe(false)
  await firstCandidateBtn.click()
  await expect(page.locator('#day-body-0').getByText(pickedName)).toBeVisible()

  // 数据页：体重新增与删除
  await page.getByRole('tab', { name: '数据' }).click()
  await page.getByLabel('体重 (kg)').fill('72.34')
  await page.getByRole('button', { name: '保存' }).click()
  await expect(page.getByText('72.34', { exact: true }).first()).toBeVisible()
  await page.getByRole('button', { name: /^删除 .* 体重记录$/ }).first().click()

  // 退出登录回到 Auth
  await page.getByRole('button', { name: '菜单' }).click()
  await page.getByRole('menuitem', { name: '退出登录' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '退出登录' }).click()
  await expect(page.getByPlaceholder('you@example.com')).toBeVisible()
})

test('老用户重新定制计划：切换健身房后生成新周期计划 @smoke', async ({ page }) => {
  await loginAndOnboard(page)
  await page.getByRole('button', { name: '菜单' }).click()
  await page.getByRole('menuitem', { name: '重新定制计划' }).click()
  const dlg = page.getByRole('dialog')
  await dlg.getByRole('button', { name: '下一步' }).click()
  await dlg.getByText('健身房', { exact: true }).click()
  await dlg.getByRole('button', { name: '重新生成计划' }).click()

  await expect(page.getByText(/计划已按最新情况重置为第 1 周/)).toBeVisible()
})

test('503 服务端读失败降级提示 → 恢复网络点「重试」完成同步 @offline', async ({ page, request }) => {
  await setFault(request, 'error')
  await loginAndOnboard(page)

  await expect(page.getByText(/云端数据没加载出来/)).toBeVisible()
  expect(Object.keys(await cloudRows(request))).toHaveLength(0)

  await setFault(request, 'none')
  await page.getByRole('button', { name: '重试' }).click()
  await expect(page.getByText(/云端数据没加载出来/)).toHaveCount(0)
  await waitForCloudSync(page)
})
