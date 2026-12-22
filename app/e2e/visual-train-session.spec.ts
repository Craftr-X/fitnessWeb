import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { resetBackend, waitForCloudSync } from './helpers'

const OUT_DIR = join(process.cwd(), '..', 'docs', 'e2e-screenshots', '2026-12-22-train-session')

const VIEWPORTS = [
  { label: '390', width: 390, height: 844 },
  { label: '1440', width: 1440, height: 900 },
]

async function loginAndOnboardDumbbell(page: Page) {
  const email = `e2e-visual-train-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.com`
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

test('生成训练页（训练中与小结）390/1440 深浅色截图 @visual', async ({ page }) => {
  mkdirSync(OUT_DIR, { recursive: true })
  await loginAndOnboardDumbbell(page)
  await waitForCloudSync(page)
  await expect
    .poll(() => page.locator('[data-sonner-toast]').count(), { timeout: 10_000 })
    .toBe(0)

  await page.goto('/#/train/0')
  await expect(page.getByRole('heading', { name: /热身/ })).toBeVisible()

  // 完成热身，进入哑铃卧推
  await page.getByRole('button', { name: '完成这一项' }).click()
  await expect(page.getByRole('heading', { name: '哑铃卧推' })).toBeVisible()

  // 完成前 2 组，停在「已完成 2 组、正在填第 3 组、计时器运行中」
  await page.getByLabel('第 1 组重量（kg）').fill('20')
  await page.getByLabel('第 1 组次数').fill('10')
  await page.getByRole('button', { name: '完成第 1 组' }).click()
  await expect(page.getByRole('button', { name: '完成第 2 组' })).toBeVisible()

  await page.getByLabel('第 2 组重量（kg）').fill('22.5')
  await page.getByLabel('第 2 组次数').fill('8')
  await page.getByRole('button', { name: '完成第 2 组' }).click()

  await expect(page.getByText('已完成 2 组')).toBeVisible()
  await expect(page.getByRole('button', { name: '完成第 3 组' })).toBeVisible()
  await expect(page.getByRole('timer')).toBeVisible()

  // 确保第 3 组有输入值呈现
  await page.getByLabel('第 3 组重量（kg）').fill('22.5')
  await page.getByLabel('第 3 组次数').fill('8')

  for (const viewport of VIEWPORTS) {
    for (const dark of [true, false]) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      await page.evaluate((isDark) => {
        document.documentElement.classList.toggle('dark', isDark)
        window.scrollTo(0, 0)
      }, dark)
      await expect(page.getByRole('timer')).toBeVisible()
      await page.screenshot({
        path: join(OUT_DIR, `train-in-progress-${viewport.label}-${dark ? 'dark' : 'light'}.png`),
        animations: 'disabled',
      })
    }
  }

  // 390 几何验证：同屏、不遮挡、无横向溢出、滚到底不被遮挡
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => window.scrollTo(0, 0))
  const inProgressCheck = await page.evaluate(() => {
    const h = window.innerHeight
    const overflow = document.documentElement.scrollWidth > document.documentElement.clientWidth
    const heading = document.querySelector('h2')?.getBoundingClientRect()
    const logged = Array.from(document.querySelectorAll('p')).find((p) =>
      p.textContent?.includes('已完成 2 组'),
    )?.getBoundingClientRect()
    const input = document.querySelector('input[id^="set-w-"]')?.getBoundingClientRect()
    const primaryBtn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('完成第 3 组'),
    )?.getBoundingClientRect()
    const timer = document.querySelector('[role="timer"]')?.getBoundingClientRect()
    const overlaps = (a?: DOMRect, b?: DOMRect) =>
      !!a &&
      !!b &&
      !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom)
    return {
      overflow,
      sameScreen:
        !!heading &&
        heading.top >= 0 &&
        heading.bottom <= h &&
        !!logged &&
        logged.top >= 0 &&
        logged.bottom <= h &&
        !!input &&
        input.top >= 0 &&
        input.bottom <= h &&
        !!primaryBtn &&
        primaryBtn.top >= 0 &&
        primaryBtn.bottom <= h,
      timerHitsInput: overlaps(timer, input),
      timerHitsPrimary: overlaps(timer, primaryBtn),
    }
  })
  expect(inProgressCheck).toEqual({
    overflow: false,
    sameScreen: true,
    timerHitsInput: false,
    timerHitsPrimary: false,
  })

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  const scrollBottomInProgress = await page.evaluate(() => {
    const lastStepBtn = Array.from(document.querySelectorAll('button'))
      .filter((b) => b.textContent?.includes('上肢静态拉伸'))
      .pop()
      ?.getBoundingClientRect()
    const timer = document.querySelector('[role="timer"]')?.getBoundingClientRect()
    const primaryBar = Array.from(document.querySelectorAll('button'))
      .find((b) => b.textContent?.includes('完成第 3 组'))
      ?.closest('.fixed')
      ?.getBoundingClientRect()
    return {
      lastStepBottom: lastStepBtn?.bottom ?? 0,
      timerTop: timer?.top ?? 9999,
      primaryBarTop: primaryBar?.top ?? 9999,
    }
  })
  expect(scrollBottomInProgress.lastStepBottom).toBeLessThanOrEqual(scrollBottomInProgress.timerTop)
  expect(scrollBottomInProgress.lastStepBottom).toBeLessThanOrEqual(
    scrollBottomInProgress.primaryBarTop,
  )

  // 完成剩余动作进入小结
  await page.getByRole('button', { name: '完成第 3 组' }).click()

  for (const ex of [
    { name: '哑铃肩上推举', weight: '12.5', reps: '10' },
    { name: '哑铃三头臂屈伸', weight: '10', reps: '12' },
  ]) {
    await expect(page.getByRole('heading', { name: ex.name })).toBeVisible()
    await page.getByLabel('第 1 组重量（kg）').fill(ex.weight)
    await page.getByLabel('第 1 组次数').fill(ex.reps)
    await page.getByRole('button', { name: '完成第 1 组' }).click()
    await page.getByRole('button', { name: '完成第 2 组' }).click()
    await page.getByRole('button', { name: '完成第 3 组' }).click()
  }

  await expect(page.getByRole('heading', { name: /拉伸/ })).toBeVisible()
  await page.getByRole('button', { name: '完成这一项' }).click()

  await expect(page.getByRole('heading', { name: '今日训练完成' })).toBeVisible()
  await expect(page.getByText('全部完成', { exact: true })).toBeVisible()
  // 移除可能还在绘制的 confetti canvas，避免影响截图对比
  await page.evaluate(() => {
    document.querySelectorAll('canvas').forEach((c) => c.remove())
  })

  for (const viewport of VIEWPORTS) {
    for (const dark of [true, false]) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      await page.evaluate((isDark) => {
        document.documentElement.classList.toggle('dark', isDark)
        window.scrollTo(0, 0)
      }, dark)
      await page.screenshot({
        path: join(OUT_DIR, `train-summary-${viewport.label}-${dark ? 'dark' : 'light'}.png`),
        animations: 'disabled',
      })
    }
  }

  // 390 小结页检查：无横向溢出、滚到底时「返回修改」不被主按钮或计时器遮住
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  const summaryCheck = await page.evaluate(() => {
    const overflow = document.documentElement.scrollWidth > document.documentElement.clientWidth
    const backBtn = Array.from(document.querySelectorAll('button'))
      .find((b) => b.textContent?.includes('返回修改'))
      ?.getBoundingClientRect()
    const timer = document.querySelector('[role="timer"]')?.getBoundingClientRect()
    const primaryBar = Array.from(document.querySelectorAll('button'))
      .find((b) => b.textContent?.includes('回到今日'))
      ?.closest('.fixed')
      ?.getBoundingClientRect()
    return {
      overflow,
      backBtnBottom: backBtn?.bottom ?? 0,
      timerTop: timer?.top ?? 9999,
      primaryBarTop: primaryBar?.top ?? 9999,
    }
  })
  expect(summaryCheck.overflow).toBe(false)
  expect(summaryCheck.backBtnBottom).toBeLessThanOrEqual(summaryCheck.primaryBarTop)
  expect(summaryCheck.backBtnBottom).toBeLessThanOrEqual(summaryCheck.timerTop)
})
