import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { MOCK_URL, mockBrowserDate, resetBackend, waitForCloudSync } from './helpers'

/**
 * 任务 2（今日页重排）视觉与首屏几何验收用例。
 *
 * 5 个状态构造方法（固定浏览器时间到周一训练日 2026-12-21，星期无关）：
 * 1. ready（未开始）：引导选哑铃后停在 `#/today`（周一在 3 天计划里为训练日且未开始）。
 * 2. in_progress（训练中）：点击「开始训练」进入 `#/train/<todayIdx>`，完成热身并在第 2 项记 1 组后点「退出」回到 `#/today`。
 * 3. done（已完成）：点击「继续训练」回到 `#/train/<todayIdx>`，通过「完成这一项」/「不记录，直接完成」完成剩余项并点「回到今日」。
 * 4. rest（休息日）：因本周已有打卡，将今天槽位调为休息日（并确保本周仍有未完成训练日）后刷新，展示恢复建议与「提前练」文字按钮。
 * 5. future（下周已就绪）：点击「填写本周反馈」→「保存本周反馈」→「应用第 2 周计划」后切回 `#/today`，展示「第 2 周从 … 开始」且隐藏反馈入口。
 *
 * 输出：docs/e2e-screenshots/2026-12-22-today/today-{ready,in-progress,done,rest,future}-{390,1440}-{dark,light}.png（共 20 张）。
 */
const OUT_DIR = join(process.cwd(), '..', 'docs', 'e2e-screenshots', '2026-12-22-today')

const VIEWPORTS = [
  { label: '390', width: 390, height: 844 },
  { label: '1440', width: 1440, height: 900 },
]

const DAY_NAMES = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']

interface CloudDay {
  day: string
  focus: string
  type: string
  exercises: Array<{ name: string; sets: string; note?: string }>
  tip?: string
}

interface CloudDoc {
  weekPlan: {
    week: number
    startDate: string
    adjustmentNote: string
    days: CloudDay[]
    cycleId?: string
  }
  checks?: Record<string, boolean>
  [key: string]: unknown
}

async function loginAndOnboardDumbbell(page: Page) {
  const email = `e2e-visual-today-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.com`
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

async function mutateCloudDoc(
  page: Page,
  request: APIRequestContext,
  mutator: (doc: CloudDoc) => CloudDoc,
) {
  const stateRes = await request.get(`${MOCK_URL}/__state`, { maxRetries: 1 })
  expect(stateRes.ok()).toBeTruthy()
  const { rows } = (await stateRes.json()) as {
    rows: Record<string, { user_id: string; data: CloudDoc }>
  }
  const entry = Object.entries(rows)[0]
  expect(entry).toBeTruthy()
  const [userId, row] = entry
  const nextData = mutator(structuredClone(row.data))

  const postRes = await request.post(`${MOCK_URL}/rest/v1/user_data`, {
    data: { user_id: userId, data: nextData },
    maxRetries: 1,
  })
  expect(postRes.ok()).toBeTruthy()

  await page.evaluate(
    ({ uid, data }) => {
      localStorage.setItem(`fitup:u:${uid}`, JSON.stringify(data))
      localStorage.removeItem(`fitup:u:${uid}:dirty`)
    },
    { uid: userId, data: nextData },
  )
  await page.reload()
  await expect(page.getByRole('tab', { name: '今日' })).toBeVisible()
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
      await expect(page.locator('main [data-slot="card"]').first()).toBeVisible()
      await page.screenshot({
        path: join(OUT_DIR, `today-${stateSlug}-${viewport.label}-${dark ? 'dark' : 'light'}.png`),
        animations: 'disabled',
      })
    }
  }
}

async function assertTodayGeometry(page: Page, opts: { expectPrimary: boolean }) {
  // 1. 390×844 首屏几何校验：今日课卡（含主按钮）完整在首屏内，且无横向溢出
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => window.scrollTo(0, 0))
  const mobile = await page.evaluate(() => {
    const card = document.querySelector('main [data-slot="card"]')
    const cardRect = card?.getBoundingClientRect()
    const primaryBtn = card?.querySelector('button[data-variant="default"]')
    const primaryRect = primaryBtn?.getBoundingClientRect()
    return {
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      hasCard: !!cardRect,
      cardTop: cardRect?.top ?? -1,
      cardBottom: cardRect?.bottom ?? 9999,
      hasPrimary: !!primaryRect,
      primaryTop: primaryRect?.top ?? -1,
      primaryBottom: primaryRect?.bottom ?? 9999,
    }
  })
  expect(mobile.overflow).toBe(false)
  expect(mobile.hasCard).toBe(true)
  expect(mobile.cardTop).toBeGreaterThanOrEqual(0)
  expect(mobile.cardBottom).toBeLessThanOrEqual(844)
  expect(mobile.hasPrimary).toBe(opts.expectPrimary)
  if (opts.expectPrimary) {
    expect(mobile.primaryTop).toBeGreaterThanOrEqual(0)
    expect(mobile.primaryBottom).toBeLessThanOrEqual(844)
  }

  // 2. 768 与 1440 无横向溢出
  for (const vp of [
    { width: 768, height: 1024 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(vp)
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    )
    expect(overflow).toBe(false)
  }
}

test.beforeEach(async ({ request }) => {
  await resetBackend(request)
})

test('生成今日页 5 态 × 390/1440 × 深浅色截图并验证首屏与无横向溢出 @visual', async ({
  page,
  request,
}) => {
  mkdirSync(OUT_DIR, { recursive: true })
  await mockBrowserDate(page, '2026-12-21T10:00:00')
  await loginAndOnboardDumbbell(page)
  await waitForCloudSync(page)

  const todayIdx = await page.evaluate(() => (new Date().getDay() + 6) % 7)

  // 1. ready（未开始）
  await expect(page.getByRole('button', { name: /开始训练/ })).toBeVisible()
  await assertTodayGeometry(page, { expectPrimary: true })
  await captureStateScreenshots(page, 'ready')

  // 2. in_progress（训练中）：完成第 1 项热身 + 在第 2 项记 1 组后退出回今日页
  await page.getByRole('button', { name: /开始训练/ }).click()
  await expect(page).toHaveURL(new RegExp(`#/train/${todayIdx}$`))
  await expect(page.getByRole('button', { name: '完成这一项' })).toBeVisible()
  await page.getByRole('button', { name: '完成这一项' }).click()

  const logSetBtn = page.getByRole('button', { name: '完成第 1 组' })
  if (await logSetBtn.isVisible()) {
    const wInput = page.getByLabel('第 1 组重量（kg）')
    if (await wInput.isVisible()) await wInput.fill('20')
    const rInput = page.getByLabel('第 1 组次数')
    if (await rInput.isVisible()) await rInput.fill('10')
    const sInput = page.getByLabel('第 1 组秒数')
    if (await sInput.isVisible()) await sInput.fill('30')
    await logSetBtn.click()
    await expect(page.getByText('已完成 1 组')).toBeVisible()
  }

  await page.getByRole('button', { name: /退出/ }).click()
  await expect(page).toHaveURL(/#\/today$/)
  await expect(page.getByRole('button', { name: /继续训练 1\// })).toBeVisible()
  await expect(page.getByText('已完成').first()).toBeVisible()
  await assertTodayGeometry(page, { expectPrimary: true })
  await captureStateScreenshots(page, 'in-progress')

  // 3. done（已完成）：继续并完成当日剩余动作，回到今日页
  await page.getByRole('button', { name: /继续训练 1\// }).click()
  await expect(page).toHaveURL(new RegExp(`#/train/${todayIdx}$`))
  const summaryHeading = page.getByRole('heading', { name: '今日训练完成' })
  for (let guard = 0; guard < 20; guard++) {
    if (await summaryHeading.isVisible()) break
    const singleBtn = page.getByRole('button', { name: '完成这一项' })
    const skipSetsBtn = page.getByRole('button', { name: '不记录，直接完成' })
    if (await singleBtn.isVisible()) {
      await singleBtn.click()
    } else if (await skipSetsBtn.isVisible()) {
      await skipSetsBtn.click()
    }
    await page.waitForTimeout(100)
  }
  await expect(summaryHeading).toBeVisible()
  await page.getByRole('button', { name: '回到今日' }).click()
  await expect(page).toHaveURL(/#\/today$/)
  await expect(page.getByText('今天练完了')).toBeVisible()
  await expect(page.getByRole('button', { name: '查看记录' })).toBeVisible()
  await assertTodayGeometry(page, { expectPrimary: false })
  await captureStateScreenshots(page, 'done')

  // 4. rest（休息日）：等待第 3 步全部打卡落盘到 mock 云端，再将今天与本周一个休息日对调（并迁移对应打卡键），
  // 保证 weekDone > 0（不触发首周零打卡）且本周仍有其他未完成训练日
  await expect
    .poll(
      async () => {
        const res = await request.get(`${MOCK_URL}/__state`, { maxRetries: 1 })
        const { rows } = (await res.json()) as {
          rows: Record<string, { data?: CloudDoc }>
        }
        const data = Object.values(rows)[0]?.data
        if (!data) return false
        const prefix = `${data.weekPlan.week}:${todayIdx}:`
        const dayLen = data.weekPlan.days[todayIdx]?.exercises.length ?? 0
        const doneCount = Object.entries(data.checks ?? {}).filter(
          ([k, v]) => k.startsWith(prefix) && v,
        ).length
        return dayLen > 0 && doneCount === dayLen
      },
      { timeout: 15_000 },
    )
    .toBe(true)
  await mutateCloudDoc(page, request, (doc) => {
    const days = doc.weekPlan.days
    const restIdx = days.findIndex((d, i) => i !== todayIdx && d.type === 'rest')
    if (restIdx >= 0) {
      const restDay = { ...days[restIdx], day: DAY_NAMES[todayIdx] }
      const doneDay = { ...days[todayIdx], day: DAY_NAMES[restIdx] }
      days[todayIdx] = restDay
      days[restIdx] = doneDay

      const nextChecks: Record<string, boolean> = {}
      for (const [k, v] of Object.entries(doc.checks ?? {})) {
        const [w, di, ei] = k.split(':')
        if (Number(w) === doc.weekPlan.week && Number(di) === todayIdx) {
          nextChecks[`${w}:${restIdx}:${ei}`] = v
        } else {
          nextChecks[k] = v
        }
      }
      doc.checks = nextChecks
    }
    return doc
  })
  await expect(page.getByText('休息与恢复')).toBeVisible()
  await expect(page.getByRole('button', { name: '提前练' })).toBeVisible()
  await assertTodayGeometry(page, { expectPrimary: false })
  await captureStateScreenshots(page, 'rest')

  // 5. future（下周已就绪）：填完本周反馈并应用第 2 周计划，回今日页
  await page.getByRole('button', { name: '填写本周反馈' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('第 1 周反馈')).toBeVisible()
  await dialog.getByRole('button', { name: '保存本周反馈' }).click()
  await expect(dialog.getByText(/第 2 周计划已按本次反馈算好/)).toBeVisible()
  await dialog.getByRole('button', { name: '应用第 2 周计划' }).click()
  await expect(page).toHaveURL(/#\/plan$/)
  await page.getByRole('tab', { name: '今日' }).click()
  await expect(page).toHaveURL(/#\/today$/)
  await expect(page.getByText(/第 2 周从 .* 开始/)).toBeVisible()
  await expect(page.getByRole('button', { name: /填写本周反馈/ })).toHaveCount(0)
  await assertTodayGeometry(page, { expectPrimary: true })
  await captureStateScreenshots(page, 'future')
})
