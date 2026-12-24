import { createHash } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { MOCK_URL, resetBackend } from './helpers'

const OUT_DIR = join(process.cwd(), '..', 'docs', 'e2e-screenshots', '2026-12-24-load-suggestion')

const VIEWPORTS = [
  { label: '390', width: 390, height: 844 },
  { label: '1440', width: 1440, height: 900 },
]

/** 与 mock 后端 userIdFor 相同的 id 规则（sha256 前 32 位按 uuid 摆位） */
function userIdFor(email: string): string {
  const hex = createHash('sha256').update(email.trim().toLowerCase()).digest('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

function localIso(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function daysAgoIso(n: number): string {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return localIso(d)
}

function mondayIso(): string {
  const now = new Date()
  const offset = (now.getDay() + 6) % 7 // 周一为 0
  const d = new Date(now)
  d.setDate(now.getDate() - offset)
  return localIso(d)
}

/**
 * 直接往 mock 后端种一份已 onboarded 的完整文档，绕过引导流程，
 * 使训练页能带着历史记录打开（有建议态的必要前提）。
 * 上次记录固定 7 天前 20kg×12×3 组：目标 3 组 × 8-12 次 → 建议 22.5 kg 加档。
 */
function seedDoc(withHistory: boolean) {
  return {
    profile: {
      name: 'E2E',
      heightCm: 175,
      onboarded: true,
      gender: 'male',
      age: 24,
      weightGoal: 'gain',
      experience: 'beginner',
      trainDaysPerWeek: 3,
      equipment: 'dumbbell',
    },
    weekPlan: {
      week: 1,
      startDate: mondayIso(),
      adjustmentNote: 'e2e 种子计划',
      days: ['周一', '周二', '周三', '周四', '周五', '周六', '周日'].map((day, i) =>
        i === 0
          ? {
              day,
              focus: '胸 + 三头',
              type: 'strength',
              exercises: [
                { name: '热身：开合跳', sets: '5 分钟', loadType: 'bodyweight' },
                { name: '哑铃卧推', sets: '3 组 × 8-12 次', loadType: 'weighted' },
                { name: '俯卧撑（跪姿可退阶）', sets: '2 组 × 10-12 次', loadType: 'bodyweight' },
                { name: '平板支撑', sets: '2 组 × 45 秒', loadType: 'timed' },
                { name: '胸部静态拉伸', sets: '3 分钟', loadType: 'bodyweight' },
              ],
            }
          : { day, focus: '休息', type: 'rest', exercises: [] },
      ),
    },
    checks: {},
    weights: [],
    feedbacks: [],
    setLogs: withHistory
      ? {
          哑铃卧推: [
            {
              date: daysAgoIso(7),
              week: 1,
              sets: [
                { weightKg: 20, reps: 12 },
                { weightKg: 20, reps: 12 },
                { weightKg: 20, reps: 12 },
              ],
            },
          ],
        }
      : {},
    activity: {},
  }
}

async function seedUser(request: APIRequestContext, email: string, withHistory: boolean) {
  const response = await request.post(`${MOCK_URL}/rest/v1/user_data`, {
    data: { user_id: userIdFor(email), data: seedDoc(withHistory) },
    maxRetries: 1,
  })
  expect(response.ok()).toBeTruthy()
}

/** 已 onboarded 的种子用户登录：验证码填满自动提交，直达今日页（不出现引导的「下一步」） */
async function loginSeeded(page: Page, email: string) {
  await page.goto('/')
  await page.getByPlaceholder('you@example.com').fill(email)
  await page.getByRole('button', { name: '发送验证码' }).click()
  await expect(page.getByText('输入验证码')).toBeVisible()
  await page.locator('input[autocomplete="one-time-code"]').fill('123456')
  await expect(page.getByRole('tab', { name: '今日' })).toBeVisible()
}

/** 完成热身进入哑铃卧推（第 1 个负重动作） */
async function openBench(page: Page) {
  await page.goto('/#/train/0')
  await expect(page.getByRole('heading', { name: /热身/ })).toBeVisible()
  await page.getByRole('button', { name: '完成这一项' }).click()
  await expect(page.getByRole('heading', { name: '哑铃卧推' })).toBeVisible()
}

async function clearToasts(page: Page) {
  await expect.poll(() => page.locator('[data-sonner-toast]').count(), { timeout: 10_000 }).toBe(0)
}

async function shootAllViewports(page: Page, name: string) {
  for (const viewport of VIEWPORTS) {
    for (const dark of [true, false]) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      await page.evaluate((isDark) => {
        document.documentElement.classList.toggle('dark', isDark)
        window.scrollTo(0, 0)
      }, dark)
      await page.screenshot({
        path: join(OUT_DIR, `${name}-${viewport.label}-${dark ? 'dark' : 'light'}.png`),
        animations: 'disabled',
      })
    }
  }
}

async function expectNoHorizontalOverflow(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 })
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  )
  expect(overflow).toBe(false)
}

test.beforeEach(async ({ request }) => {
  await resetBackend(request)
})

test('有历史：展示建议重量、兜底文案与预填（390/1440 深浅色）@visual', async ({ page, request }) => {
  mkdirSync(OUT_DIR, { recursive: true })
  const email = `e2e-load-sg-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.com`
  await seedUser(request, email, true)
  await loginSeeded(page, email)
  await clearToasts(page)

  await openBench(page)
  await expect(page.getByText('建议 22.5 kg · 上次每组都做到了上限')).toBeVisible()
  await expect(page.getByText('没有这个重量就用最近的一档')).toBeVisible()
  await expect(page.getByLabel('第 1 组重量（kg）')).toHaveValue('22.5')
  await expect(page.getByLabel('第 1 组次数')).toHaveValue('8')

  await shootAllViewports(page, 'load-suggestion')
  await expectNoHorizontalOverflow(page)
})

test('无历史：展示选重提示（390/1440 深浅色）@visual', async ({ page, request }) => {
  mkdirSync(OUT_DIR, { recursive: true })
  const email = `e2e-load-sg-empty-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.com`
  await seedUser(request, email, false)
  await loginSeeded(page, email)
  await clearToasts(page)

  await openBench(page)
  await expect(page.getByText('选一个能标准做完、还剩 2–3 次余力的重量')).toBeVisible()
  await expect(page.getByText(/建议 \d/)).not.toBeVisible()

  await shootAllViewports(page, 'load-suggestion-no-history')
  await expectNoHorizontalOverflow(page)
})
