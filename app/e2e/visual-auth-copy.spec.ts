import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { resetBackend } from './helpers'

/**
 * 登录页新老用户文案区分（2026-11-28）的视觉留档。
 *
 * Auth 页固定深色单色系（页面内自带 dark class），无浅色变体；两态 × 两宽共 4 张：
 * - 新用户态：storage 为空（每个 test 独立 browser context，localStorage 天然干净）→「欢迎来到 FitUp」
 * - 回头客态：addInitScript 预置一个 `sb-` 前缀假 key（只复用 Supabase 自身的 key 格式，
 *   不写入任何 FitUp 业务 key）→「欢迎回来」
 *
 * 输出：docs/e2e-screenshots/2026-11-28-login-copy/
 */
const OUT_DIR = join(process.cwd(), '..', 'docs', 'e2e-screenshots', '2026-11-28-login-copy')

const VIEWPORTS = [
  { label: '390', width: 390, height: 844 },
  { label: '1440', width: 1440, height: 900 },
]

// 弱网用例可能给 mock 后端注入故障，显式清空，保证截图始终在正常环境下生成
test.beforeEach(async ({ request }) => {
  await resetBackend(request)
})

test('新用户态：标题「欢迎来到 FitUp」的 390/1440 截图 @visual', async ({ page }) => {
  mkdirSync(OUT_DIR, { recursive: true })
  await page.goto('/')
  await expect(page.getByText('欢迎来到 FitUp')).toBeVisible()
  await expect(page.getByText('邮箱验证码登录，新邮箱将自动创建账号，无需注册')).toBeVisible()

  for (const viewport of VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height })
    await expect(page.getByPlaceholder('you@example.com')).toBeVisible()
    await page.screenshot({
      path: join(OUT_DIR, `auth-new-${viewport.label}.png`),
      animations: 'disabled',
    })
  }
})

test('回头客态（预置 sb- key）：标题「欢迎回来」的 390/1440 截图 @visual', async ({ page }) => {
  mkdirSync(OUT_DIR, { recursive: true })
  await page.addInitScript(() => {
    localStorage.setItem('sb-test-auth-token', JSON.stringify({ access_token: 'e2e-visual-fixture' }))
  })
  await page.goto('/')
  await expect(page.getByText('欢迎回来')).toBeVisible()
  await expect(page.getByText('邮箱验证码登录，无需密码')).toBeVisible()

  for (const viewport of VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height })
    await expect(page.getByPlaceholder('you@example.com')).toBeVisible()
    await page.screenshot({
      path: join(OUT_DIR, `auth-returning-${viewport.label}.png`),
      animations: 'disabled',
    })
  }
})
