import { expect, test, type Page } from '@playwright/test'
import { format } from 'date-fns'
import {
  cloudRows,
  readLocalCloud,
  resetBackend,
  setFault,
  waitForCloudSync,
} from './helpers'

async function loginAndOnboardDumbbell(page: Page) {
  const email = `e2e-train-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.com`
  await page.goto('/')
  await page.getByPlaceholder('you@example.com').fill(email)
  await page.getByRole('button', { name: '发送验证码' }).click()
  await expect(page.getByText('输入验证码')).toBeVisible()
  await page.locator('input[autocomplete="one-time-code"]').fill('123456')

  await expect(page.getByRole('button', { name: '下一步' })).toBeVisible()
  await page.getByRole('button', { name: '下一步' }).click()
  await page.getByText('哑铃', { exact: true }).click()
  await page.getByRole('button', { name: '生成我的计划' }).click()
  await page.getByRole('button', { name: '开始第 1 周' }).click()
  await expect(page.getByRole('tab', { name: '今日' })).toBeVisible()
}

test.beforeEach(async ({ request }) => {
  await resetBackend(request)
})

test.afterEach(async ({ request }) => {
  await resetBackend(request)
})

test('引导选哑铃 → #/train/0 → 完成一组负重动作 → 刷新仍在并停在第 2 组 @smoke', async ({ page }) => {
  await loginAndOnboardDumbbell(page)
  await waitForCloudSync(page)

  await page.goto('/#/train/0')
  await expect(page.getByRole('button', { name: /退出/ })).toBeVisible()

  // 选中第一个负重动作「哑铃卧推」并完成第 1 组
  await page.getByRole('button', { name: /哑铃卧推/ }).first().click()
  await expect(page.getByRole('heading', { name: '哑铃卧推' })).toBeVisible()

  await page.getByLabel('第 1 组重量（kg）').fill('22.5')
  await page.getByLabel('第 1 组次数').fill('10')
  await page.getByRole('button', { name: '完成第 1 组' }).click()

  await expect(page.getByText('22.5 kg × 10 次')).toBeVisible()
  await expect(page.getByRole('button', { name: '完成第 2 组' })).toBeVisible()
  await expect(page.getByRole('timer')).toBeVisible()

  // 等待防抖同步落盘后刷新页面，确认恢复到同一动作的第 2 组
  await expect
    .poll(async () => (await readLocalCloud(page)).dirty, { timeout: 10_000 })
    .toBeNull()

  await page.reload()
  await expect(page).toHaveURL(/#\/train\/0$/)
  await expect(page.getByRole('heading', { name: '哑铃卧推' })).toBeVisible()
  await expect(page.getByText('22.5 kg × 10 次')).toBeVisible()
  await expect(page.getByRole('button', { name: '完成第 2 组' })).toBeVisible()
  await expect(page.getByLabel('第 2 组重量（kg）')).toHaveValue('22.5')
  await expect(page.getByLabel('第 2 组次数')).toHaveValue('10')
})

test('完成整节课 → 小结显示全部完成 → 回到今日 → 刷新打卡仍在且 activity 等于动作数 @smoke', async ({
  page,
  request,
}) => {
  await loginAndOnboardDumbbell(page)
  await waitForCloudSync(page)

  await page.goto('/#/train/0')
  await expect(page.getByRole('heading', { name: /热身/ })).toBeVisible()

  // 1. 热身（单项完成）
  await page.getByRole('button', { name: '完成这一项' }).click()

  // 2–4. 三个 3 组负重动作
  const weightedExercises = [
    { name: '哑铃卧推', weight: '20', reps: '10' },
    { name: '哑铃肩上推举', weight: '12.5', reps: '10' },
    { name: '哑铃三头臂屈伸', weight: '10', reps: '12' },
  ]
  for (const ex of weightedExercises) {
    await expect(page.getByRole('heading', { name: ex.name })).toBeVisible()
    await page.getByLabel('第 1 组重量（kg）').fill(ex.weight)
    await page.getByLabel('第 1 组次数').fill(ex.reps)
    await page.getByRole('button', { name: '完成第 1 组' }).click()
    await expect(page.getByRole('button', { name: '完成第 2 组' })).toBeVisible()
    await page.getByRole('button', { name: '完成第 2 组' }).click()
    await expect(page.getByRole('button', { name: '完成第 3 组' })).toBeVisible()
    await page.getByRole('button', { name: '完成第 3 组' }).click()
  }

  // 5. 拉伸（单项完成）
  await expect(page.getByRole('heading', { name: /拉伸/ })).toBeVisible()
  await page.getByRole('button', { name: '完成这一项' }).click()

  // 小结显示全部完成
  await expect(page.getByRole('heading', { name: '今日训练完成' })).toBeVisible()
  await expect(page.getByText('全部完成', { exact: true })).toBeVisible()
  await expect(page.getByText('5/5').first()).toBeVisible()

  // 回到今日
  await page.getByRole('button', { name: '回到今日' }).click()
  await expect(page).toHaveURL(/#\/today$/)
  await expect(page.getByRole('tab', { name: '今日' })).toBeVisible()

  // 等待同步完成后，校验云端与本地 checks=5、activity 等于动作数 5（不多加）
  const today = format(new Date(), 'yyyy-MM-dd')
  await expect
    .poll(async () => (await readLocalCloud(page)).dirty, { timeout: 10_000 })
    .toBeNull()

  const rows = Object.values(await cloudRows(request))
  expect(rows).toHaveLength(1)
  expect(Object.values(rows[0].data?.checks ?? {}).filter(Boolean)).toHaveLength(5)
  expect(rows[0].data?.activity?.[today]).toBe(5)

  // 刷新后打卡仍在
  await page.reload()
  await expect(page.getByRole('tab', { name: '今日' })).toBeVisible()
  await page.getByRole('tab', { name: '计划' }).click()
  const monBtn = page.locator('#fitup-day-0 button[aria-controls="day-body-0"]')
  if ((await monBtn.getAttribute('aria-expanded')) !== 'true') {
    await monBtn.click()
  }
  await expect(page.locator('#day-body-0').getByRole('checkbox', { checked: true })).toHaveCount(5)

  const afterReload = await readLocalCloud(page)
  expect((afterReload.cache?.activity as Record<string, number>)?.[today]).toBe(5)
})

test('断网完成一组 → 刷新仍在 → 恢复网络后云端有该组 @offline', async ({ page, request }) => {
  await setFault(request, 'offline')
  try {
    await loginAndOnboardDumbbell(page)
    await expect(page.getByText(/云端数据没加载出来/)).toBeVisible()

    await page.goto('/#/train/0')
    await page.getByRole('button', { name: /哑铃卧推/ }).first().click()
    await expect(page.getByRole('heading', { name: '哑铃卧推' })).toBeVisible()

    await page.getByLabel('第 1 组重量（kg）').fill('25')
    await page.getByLabel('第 1 组次数').fill('8')
    await page.getByRole('button', { name: '完成第 1 组' }).click()

    await expect(page.getByText('25 kg × 8 次')).toBeVisible()
    await expect(page.getByRole('button', { name: '完成第 2 组' })).toBeVisible()
    await expect(page.getByText(/本机有 \d+ 项改动尚未同步到云端/)).toBeVisible()

    // 断网期间云端不应有数据，本机已标脏
    expect(Object.keys(await cloudRows(request))).toHaveLength(0)
    expect((await readLocalCloud(page)).dirty).toBe('1')

    // 刷新后仍在同一动作第 2 组且第 1 组数据不丢
    await page.reload()
    await expect(page).toHaveURL(/#\/train\/0$/)
    await expect(page.getByRole('heading', { name: '哑铃卧推' })).toBeVisible()
    await expect(page.getByText('25 kg × 8 次')).toBeVisible()
    await expect(page.getByRole('button', { name: '完成第 2 组' })).toBeVisible()

    // 恢复网络并触发 online 重推
    await setFault(request, 'none')
    await page.evaluate(() => window.dispatchEvent(new Event('online')))

    await expect
      .poll(
        async () => {
          const rows = await cloudRows(request)
          return Object.values(rows).some((row) => {
            const logs = row?.data?.setLogs as
              | Record<string, Array<{ sets?: Array<{ weightKg: number | null; reps: number | null }> }>>
              | undefined
            const bench = logs?.['哑铃卧推']
            return bench?.some((r) => r.sets?.some((s) => s.weightKg === 25 && s.reps === 8))
          })
        },
        { timeout: 15_000 },
      )
      .toBe(true)

    await expect
      .poll(async () => (await readLocalCloud(page)).dirty, { timeout: 10_000 })
      .toBeNull()
  } finally {
    await setFault(request, 'none')
  }
})
