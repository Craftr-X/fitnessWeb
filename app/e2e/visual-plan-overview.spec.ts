import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { resetBackend, waitForCloudSync } from './helpers'

/**
 * 任务 3（计划页改为看和调）视觉与首屏几何验收用例：
 * 覆盖普通日、周日、展开训练日三态 × 390 / 1440 × 深色 / 浅色（共 12 张截图），
 * 存放在 docs/e2e-screenshots/2026-12-23-plan/。
 */
const OUT_DIR = join(process.cwd(), '..', 'docs', 'e2e-screenshots', '2026-12-23-plan')

const VIEWPORTS = [
  { label: '390', width: 390, height: 844 },
  { label: '1440', width: 1440, height: 900 },
]

async function loginAndOnboardDumbbell(page: Page) {
  const email = `e2e-visual-plan-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.com`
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

async function waitForToastsGone(page: Page) {
  await expect
    .poll(() => page.locator('[data-sonner-toast]').count(), { timeout: 10_000 })
    .toBe(0)
}

async function captureStateScreenshots(page: Page, stateSlug: string) {
  await waitForToastsGone(page)
  for (const viewport of VIEWPORTS) {
    for (const dark of [true, false]) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      await page.evaluate((isDark) => {
        document.documentElement.classList.toggle('dark', isDark)
        window.scrollTo(0, 0)
      }, dark)
      await expect(page.locator('#fitup-day-0')).toBeVisible()
      await page.screenshot({
        path: join(OUT_DIR, `plan-${stateSlug}-${viewport.label}-${dark ? 'dark' : 'light'}.png`),
        animations: 'disabled',
      })
    }
  }
}

async function assertPlanGeometry(
  page: Page,
  opts: { checkSevenDaysInFold?: boolean; expected390PrimaryCount: number; expected1440PrimaryCount: number },
) {
  // 1. 390×844 检查（可选验证周一到周日 7 天全部落在首屏内、主按钮数量、无横向溢出）
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => window.scrollTo(0, 0))
  const mobile = await page.evaluate((checkSevenDays) => {
    const overflow = document.documentElement.scrollWidth > document.documentElement.clientWidth
    const visibleDefaultButtons = Array.from(
      document.querySelectorAll('main button[data-variant="default"]'),
    ).filter((el) => {
      const style = window.getComputedStyle(el)
      return style.display !== 'none' && el.getClientRects().length > 0
    }).length

    const days = Array.from({ length: 7 }, (_, i) => {
      const rect = document.getElementById(`fitup-day-${i}`)?.getBoundingClientRect()
      return rect ? { top: rect.top, bottom: rect.bottom } : null
    })
    const allInFold = checkSevenDays
      ? days.every((d) => d !== null && d.top >= 0 && d.bottom <= 844)
      : true

    return { overflow, visibleDefaultButtons, days, allInFold }
  }, !!opts.checkSevenDaysInFold)

  expect(mobile.overflow).toBe(false)
  expect(mobile.visibleDefaultButtons).toBeLessThanOrEqual(1)
  expect(mobile.visibleDefaultButtons).toBe(opts.expected390PrimaryCount)
  if (opts.checkSevenDaysInFold) {
    expect(mobile.allInFold).toBe(true)
  }

  // 2. 768 与 1440 无横向溢出，且 1440 可见实心主按钮不超过 1 个
  await page.setViewportSize({ width: 768, height: 1024 })
  const overflow768 = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  )
  expect(overflow768).toBe(false)

  await page.setViewportSize({ width: 1440, height: 900 })
  const desktop = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    visibleDefaultButtons: Array.from(
      document.querySelectorAll('main button[data-variant="default"]'),
    ).filter((el) => {
      const style = window.getComputedStyle(el)
      return style.display !== 'none' && el.getClientRects().length > 0
    }).length,
  }))
  expect(desktop.overflow).toBe(false)
  expect(desktop.visibleDefaultButtons).toBeLessThanOrEqual(1)
  expect(desktop.visibleDefaultButtons).toBe(opts.expected1440PrimaryCount)
}

async function mockBrowserDate(page: Page, isoDateTime: string) {
  // 固定浏览器时间（保持原生 setTimeout/rAF 不受影响）
  await page.addInitScript((target) => {
    const RealDate = window.Date
    const offset = new RealDate(target).getTime() - RealDate.now()
    class MockDate extends RealDate {
      constructor(...args: unknown[]) {
        if (args.length === 0) super(RealDate.now() + offset)
        else super(...(args as [string | number]))
      }
      static now() {
        return RealDate.now() + offset
      }
    }
    window.Date = MockDate as DateConstructor
  }, isoDateTime)
}

test.beforeEach(async ({ request }) => {
  await resetBackend(request)
})

test('计划页普通日与展开训练日 390/1440 深浅色截图与几何验收 @visual', async ({ page }) => {
  mkdirSync(OUT_DIR, { recursive: true })
  // 固定到周一训练日（2026-12-21），消除周末默认选中休息日导致 1440 右栏无「进入训练」按钮的星期依赖
  await mockBrowserDate(page, '2026-12-21T10:00:00')
  await loginAndOnboardDumbbell(page)
  await waitForCloudSync(page)

  // 1. 普通日：第 1 周 0 打卡进入 #/plan（默认全折叠，390 首屏看完 7 天）
  await page.getByRole('tab', { name: '计划' }).click()
  await expect(page.locator('#fitup-day-6')).toBeVisible()
  await assertPlanGeometry(page, {
    checkSevenDaysInFold: true,
    expected390PrimaryCount: 0,
    expected1440PrimaryCount: 1,
  })
  await captureStateScreenshots(page, 'normal')

  // 2. 展开训练日：进 #/train/0 完成热身并记 1 组 20kg×10，再回到 #/plan 展开周一
  await page.locator('#fitup-day-0 button[aria-controls="day-body-0"]').click()
  await page.getByRole('button', { name: '进入训练' }).click()
  await expect(page).toHaveURL(/#\/train\/0$/)
  await page.getByRole('button', { name: '完成这一项' }).click()
  await page.getByLabel('第 1 组重量（kg）').fill('20')
  await page.getByLabel('第 1 组次数').fill('10')
  await page.getByRole('button', { name: '完成第 1 组' }).click()
  await expect(page.getByText('已完成 1 组')).toBeVisible()

  await page.getByRole('button', { name: /退出/ }).click()
  await expect(page).toHaveURL(/#\/today$/)
  await page.getByRole('tab', { name: '计划' }).click()
  await page.locator('#fitup-day-0 button[aria-controls="day-body-0"]').click()
  await expect(page.locator('p:visible', { hasText: /本次：20kg×10/ }).first()).toBeVisible()

  await assertPlanGeometry(page, {
    expected390PrimaryCount: 1,
    expected1440PrimaryCount: 1,
  })
  await captureStateScreenshots(page, 'expanded')
})

test('计划页周日态 390/1440 深浅色截图与几何验收 @visual', async ({ page }) => {
  mkdirSync(OUT_DIR, { recursive: true })
  await mockBrowserDate(page, '2026-12-27T10:00:00')

  await loginAndOnboardDumbbell(page)
  await waitForCloudSync(page)

  // 勾选 1 项使 weekProgress.done > 0，触发周日「下周计划」上移至列表上方
  await page.getByRole('tab', { name: '计划' }).click()
  await page.locator('#fitup-day-0 button[aria-controls="day-body-0"]').click()
  await page.getByRole('checkbox').first().click()
  // 再点一次收起周一，使 390 周日态处于周日横幅+7天折叠列表态
  await page.locator('#fitup-day-0 button[aria-controls="day-body-0"]').click()

  await expect(page.getByRole('button', { name: '去填反馈' })).toBeVisible()
  await expect(page.getByRole('button', { name: '生成下周计划' })).toBeVisible()
  await assertPlanGeometry(page, {
    expected390PrimaryCount: 0,
    expected1440PrimaryCount: 1,
  })
  await captureStateScreenshots(page, 'sunday')
})
