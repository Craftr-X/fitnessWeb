import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { resetBackend, waitForCloudSync } from './helpers'

/**
 * 任务 4（允许调整本周的课）视觉与几何验收用例：
 * 覆盖 调整模式、加动作弹层 两态 × 390 / 1440 × 深色 / 浅色（共 8 张截图），
 * 存放在 docs/e2e-screenshots/2026-12-24-plan-edit/。
 */
const OUT_DIR = join(process.cwd(), '..', 'docs', 'e2e-screenshots', '2026-12-24-plan-edit')

const VIEWPORTS = [
  { label: '390', width: 390, height: 844 },
  { label: '1440', width: 1440, height: 900 },
]

async function loginAndOnboardDumbbell(page: Page) {
  const email = `e2e-visual-edit-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.com`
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

/**
 * 确定性等待过渡/动画结束（Button 组件带 transition-all，量几何前必须等稳态）：
 * 每轮先过一帧让刚触发的过渡被 getAnimations 捕获，再对文档子树逐个 await finished，
 * 连续两轮无新动画才算稳态；无限动画（脉冲类）不等待、直接跳过。
 */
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

async function assertEditModeGeometry(page: Page) {
  for (const vp of [
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(vp)
    await page.evaluate(() => window.scrollTo(0, 0))
    await waitLayoutSettled(page)
    const check = await page.evaluate(() => {
      const overflow = document.documentElement.scrollWidth > document.documentElement.clientWidth
      const visibleDefaultButtons = Array.from(
        document.querySelectorAll('main button[data-variant="default"]'),
      ).filter((el) => {
        const style = window.getComputedStyle(el)
        return style.display !== 'none' && el.getClientRects().length > 0
      }).length

      // 调整模式操作按钮触控高度 >= 44px（排除 ExerciseDemoButton）
      const smallEditButtons = Array.from(document.querySelectorAll('main button'))
        .filter((el) => {
          const rect = el.getBoundingClientRect()
          if (rect.width === 0 || rect.height === 0) return false
          const label = el.getAttribute('aria-label') || el.textContent || ''
          const isEditCtrl =
            label.includes('完成调整') ||
            label.includes('组数') ||
            label.includes('更换动作') ||
            label.includes('删除') ||
            label.includes('加动作') ||
            label.includes('挪到')
          return isEditCtrl && rect.height < 44
        })
        .map((el) => ({
          text: el.textContent || el.getAttribute('aria-label') || '',
          height: el.getBoundingClientRect().height,
        }))

      return { overflow, visibleDefaultButtons, smallEditButtons }
    })

    expect(check.overflow).toBe(false)
    expect(check.visibleDefaultButtons).toBe(1)
    expect(check.smallEditButtons).toEqual([])
  }
}

test.beforeEach(async ({ request }) => {
  await resetBackend(request)
})

test('本周计划调整模式与加动作弹层 390/1440 深浅色截图与几何验收 @visual', async ({
  page,
}) => {
  mkdirSync(OUT_DIR, { recursive: true })
  await loginAndOnboardDumbbell(page)
  await waitForCloudSync(page)

  // 进入计划页，展开周一并打开调整模式
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('tab', { name: '计划' }).click()
  await page.locator('#fitup-day-0 button[aria-controls="day-body-0"]').click()
  await page.locator('#day-body-0').getByRole('button', { name: '调整这天' }).click()
  await expect(page.locator('#day-body-0').getByRole('button', { name: '完成调整' })).toBeVisible()

  await assertEditModeGeometry(page)
  await captureScreenshots(page, 'plan-edit-mode')

  // 打开加动作弹层：校验 390/768/1440 无横向溢出、触控高度 >= 44px 与无嵌套 button
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('#day-body-0').getByRole('button', { name: '加动作' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()

  for (const vp of [
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(vp)
    await waitLayoutSettled(page)
    const dialogCheck = await page.evaluate(() => {
      const dlg = document.querySelector('[role="dialog"]')
      if (!dlg) return { ok: false, overflow: true, nested: 1, smallBtns: 1 }
      const overflow = document.documentElement.scrollWidth > document.documentElement.clientWidth
      const nested = dlg.querySelectorAll('button button').length
      const smallBtns = Array.from(dlg.querySelectorAll('button'))
        .filter((b) => {
          const label = b.getAttribute('aria-label') || b.textContent || ''
          if (label.includes('Close') || label.includes('标准动作示范')) return false
          return b.getBoundingClientRect().height < 44
        })
        .length
      return { ok: true, overflow, nested, smallBtns }
    })
    expect(dialogCheck.ok).toBe(true)
    expect(dialogCheck.overflow).toBe(false)
    expect(dialogCheck.nested).toBe(0)
    expect(dialogCheck.smallBtns).toBe(0)
  }

  await captureScreenshots(page, 'plan-add-dialog')
})
