import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { resetBackend, waitForCloudSync } from './helpers'

/**
 * 任务 7（固定每周训练日）视觉与几何验收用例：
 * 覆盖 引导选择、有运动时周六不可选、计划页弹层 三态 × 390 / 1440 × 深色 / 浅色（共 12 张截图），
 * 存放在 docs/e2e-screenshots/2026-12-22-train-weekdays/。
 */
const OUT_DIR = join(process.cwd(), '..', 'docs', 'e2e-screenshots', '2026-12-22-train-weekdays')

const VIEWPORTS = [
  { label: '390', width: 390, height: 844 },
  { label: '1440', width: 1440, height: 900 },
]

const WEEKDAY_NAMES = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']

async function waitForToastsGone(page: Page) {
  await expect
    .poll(() => page.locator('[data-sonner-toast]').count(), { timeout: 10_000 })
    .toBe(0)
}

async function waitLayoutSettled(page: Page) {
  await page.evaluate(async () => {
    const raf = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    let quietRounds = 0
    for (let round = 0; round < 30 && quietRounds < 2; round++) {
      await raf()
      const anims = document.documentElement.getAnimations({ subtree: true })
      if (anims.length === 0) {
        quietRounds += 1
        continue
      }
      quietRounds = 0
      await Promise.all(
        anims.map((a) =>
          a.effect?.getTiming().iterations === Infinity
            ? Promise.resolve()
            : a.finished.catch(() => {}),
        ),
      )
    }
    await raf()
    await raf()
  })
}

async function assertPickerGeometry390(page: Page, scopeSelector: string) {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => window.scrollTo(0, 0))
  await waitLayoutSettled(page)

  const metrics = await page.evaluate(
    ({ scope, names }) => {
      const root = document.querySelector(scope)
      if (!root) return { ok: false, overflow: true, buttons: [], singleRow: false, allTallEnough: false }
      const overflow = document.documentElement.scrollWidth > document.documentElement.clientWidth
      const buttons = names.map((name) => {
        const btn = root.querySelector(`button[aria-label="${name}"]`)
        const rect = btn?.getBoundingClientRect()
        return rect
          ? { name, top: Math.round(rect.top), height: Math.round(rect.height), width: Math.round(rect.width), right: Math.round(rect.right) }
          : null
      })
      const valid = buttons.filter((b): b is NonNullable<typeof b> => b !== null)
      const tops = valid.map((b) => b.top)
      const singleRow = valid.length === 7 && Math.max(...tops) - Math.min(...tops) <= 2
      const allTallEnough = valid.length === 7 && valid.every((b) => b.height >= 44)
      const withinViewport = valid.every((b) => b.right <= document.documentElement.clientWidth)
      return { ok: valid.length === 7, overflow, buttons: valid, singleRow, allTallEnough, withinViewport }
    },
    { scope: scopeSelector, names: WEEKDAY_NAMES },
  )

  expect(metrics.ok).toBe(true)
  expect(metrics.overflow).toBe(false)
  expect(metrics.singleRow).toBe(true)
  expect(metrics.allTallEnough).toBe(true)
  expect(metrics.withinViewport).toBe(true)

  // 1440 也校验无横向滚动
  await page.setViewportSize({ width: 1440, height: 900 })
  await waitLayoutSettled(page)
  const overflow1440 = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  )
  expect(overflow1440).toBe(false)
}

async function captureScreenshots(page: Page, prefix: string) {
  await waitForToastsGone(page)
  for (const viewport of VIEWPORTS) {
    for (const dark of [true, false]) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      await page.evaluate((isDark) => {
        document.documentElement.classList.toggle('dark', isDark)
        window.scrollTo(0, 0)
      }, dark)
      await waitLayoutSettled(page)
      await page.screenshot({
        path: join(OUT_DIR, `${prefix}-${viewport.label}-${dark ? 'dark' : 'light'}.png`),
        animations: 'disabled',
      })
    }
  }
}

test.beforeEach(async ({ request }) => {
  await resetBackend(request)
})

test('固定每周训练日 3 态 390/1440 深浅色截图与几何验收 @visual', async ({ page }) => {
  mkdirSync(OUT_DIR, { recursive: true })
  const email = `e2e-visual-weekdays-${Date.now()}@example.com`
  await page.goto('/')
  await page.getByPlaceholder('you@example.com').fill(email)
  await page.getByRole('button', { name: '发送验证码' }).click()
  await expect(page.getByText('输入验证码')).toBeVisible()
  await page.locator('input[autocomplete="one-time-code"]').fill('123456')

  await expect(page.getByRole('button', { name: '下一步' })).toBeVisible()
  await page.getByRole('button', { name: '下一步' }).click()
  await expect(page.getByText('每周哪几天练力量')).toBeVisible()

  // 1. 引导选择（默认一三五）
  await assertPickerGeometry390(page, '[role="group"][aria-label="每周哪几天练力量"]')
  await captureScreenshots(page, 'onboarding-weekdays')

  // 2. 有专项运动时周六不可选
  await page.getByRole('combobox').click()
  await page.getByRole('option', { name: '羽毛球' }).click()
  await expect(page.getByRole('button', { name: '周六' })).toBeDisabled()
  await expect(page.getByText('周六留给羽毛球')).toBeVisible()
  await assertPickerGeometry390(page, '[role="group"][aria-label="每周哪几天练力量"]')
  await captureScreenshots(page, 'onboarding-sport-disabled-sat')

  // 切回无运动并完成引导，进入计划页打开「固定训练日」弹层
  await page.getByRole('combobox').click()
  await page.getByRole('option', { name: '不专门安排运动日' }).click()
  await page.getByRole('button', { name: '生成我的计划' }).click()
  await page.getByRole('button', { name: '开始第 1 周' }).click()
  await expect(page.getByRole('tab', { name: '今日' })).toBeVisible()
  await waitForCloudSync(page)

  await page.getByRole('tab', { name: '计划' }).click()
  await page.getByRole('button', { name: '固定训练日' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: '周二' }).click()
  await expect(dialog.getByText('每天练的部位也会重新分配')).toBeVisible()

  await assertPickerGeometry390(page, '[role="dialog"]')
  await captureScreenshots(page, 'plan-weekdays-dialog')
})
