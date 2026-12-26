import { createHash } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { MOCK_URL, resetBackend } from './helpers'

const OUT_DIR = join(process.cwd(), '..', 'docs', 'e2e-screenshots', '2026-12-22-data')

const VIEWPORTS = [
  { label: '390', width: 390, height: 844 },
  { label: '1440', width: 1440, height: 900 },
]

function userIdFor(email: string): string {
  const hex = createHash('sha256').update(email.trim().toLowerCase()).digest('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

function localIso(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function mondayIso(): string {
  const now = new Date()
  const offset = (now.getDay() + 6) % 7
  const d = new Date(now)
  d.setDate(now.getDate() - offset)
  return localIso(d)
}

function prevMondayIso(): string {
  const now = new Date()
  const offset = (now.getDay() + 6) % 7 + 7
  const d = new Date(now)
  d.setDate(now.getDate() - offset)
  return localIso(d)
}

/**
 * 选取同一个月内且不晚于今天的 5 个日期（月初 1–5 号改用上月最后 6 天），
 * 确保默认选中日、仅打卡日与空白日位于同一月历视图，且今天（6 号起）可同时独立展示今天框。
 */
function pickSameMonthDates() {
  const now = new Date()
  const usePrevMonth = now.getDate() < 6
  const ref = usePrevMonth
    ? new Date(now.getFullYear(), now.getMonth(), 0)
    : now
  const y = ref.getFullYear()
  const m = ref.getMonth()
  const d = usePrevMonth ? ref.getDate() : ref.getDate() - 1
  const pad = (n: number) => String(n).padStart(2, '0')
  const fmt = (day: number) => `${y}-${pad(m + 1)}-${pad(day)}`
  return {
    latestSetLogDay: fmt(d),
    midDay: fmt(d - 1),
    earlyDay: fmt(d - 2),
    checkInOnlyDay: fmt(d - 3),
    blankDay: fmt(d - 4),
  }
}

function buildSeedDoc(withData: boolean) {
  const dates = pickSameMonthDates()
  const days = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'].map((day, i) =>
    i === 0 || i === 2 || i === 4
      ? {
          day,
          focus: i === 0 ? '胸 + 三头' : i === 2 ? '背 + 二头' : '腿 + 核心',
          type: 'strength',
          exercises: [
            { name: '哑铃卧推', sets: '3 组 × 8-12 次', loadType: 'weighted' },
            { name: '俯卧撑（跪姿可退阶）', sets: '2 组 × 10-12 次', loadType: 'bodyweight' },
            { name: '平板支撑', sets: '2 组 × 45 秒', loadType: 'timed' },
          ],
        }
      : { day, focus: '休息', type: 'rest', exercises: [] },
  )

  return {
    dates,
    doc: {
      profile: {
        name: 'E2E',
        heightCm: 176,
        onboarded: true,
        gender: 'male',
        age: 25,
        weightKg: 72.4,
        weightGoal: 'gain',
        experience: 'beginner',
        trainDaysPerWeek: 3,
        equipment: 'dumbbell',
      },
      weekPlan: {
        week: withData ? 2 : 1,
        startDate: mondayIso(),
        adjustmentNote: 'e2e 种子计划',
        days,
      },
      checks: withData ? { '2:0:0': true, '2:0:1': true, '2:0:2': true } : {},
      weights: withData
        ? [
            { date: dates.earlyDay, time: '08:00', weight: 71.2, bodyFat: 17.5 },
            { date: dates.midDay, time: '08:00', weight: 71.8, bodyFat: 17.9 },
            { date: dates.latestSetLogDay, time: '08:00', weight: 72.4, bodyFat: 18.2 },
          ]
        : [],
      feedbacks: withData
        ? [
            {
              week: 1,
              date: prevMondayIso(),
              completion: 85,
              difficulty: 3,
              soreness: [],
              sleep: '一般',
              diet: '达标',
              note: '状态不错',
            },
          ]
        : [],
      setLogs: withData
        ? {
            哑铃卧推: [
              {
                date: dates.earlyDay,
                week: 1,
                sets: [{ weightKg: 20, reps: 10 }],
              },
              {
                date: dates.latestSetLogDay,
                week: 2,
                sets: [
                  { weightKg: 24, reps: 10 },
                  { weightKg: 24, reps: 10 },
                ],
              },
            ],
            单臂哑铃划船: [
              {
                date: dates.earlyDay,
                week: 1,
                sets: [{ weightKg: 18, reps: 10 }],
              },
              {
                date: dates.midDay,
                week: 2,
                sets: [{ weightKg: 16, reps: 10 }],
              },
            ],
            高脚杯深蹲: [
              {
                date: dates.earlyDay,
                week: 1,
                sets: [{ weightKg: 24, reps: 10 }],
              },
              {
                date: dates.midDay,
                week: 2,
                sets: [{ weightKg: 24, reps: 10 }],
              },
            ],
            '俯卧撑（跪姿可退阶）': [
              {
                date: dates.latestSetLogDay,
                week: 2,
                sets: [{ weightKg: null, reps: 12 }],
              },
            ],
            平板支撑: [
              {
                date: dates.latestSetLogDay,
                week: 2,
                sets: [{ weightKg: null, reps: 45 }],
              },
            ],
          }
        : {},
      activity: withData
        ? {
            [dates.latestSetLogDay]: 4,
            [dates.midDay]: 2,
            [dates.checkInOnlyDay]: 3,
          }
        : {},
    },
  }
}

async function seedAndOpenDataTab(page: Page, request: APIRequestContext, email: string, withData: boolean) {
  const { dates, doc } = buildSeedDoc(withData)
  const response = await request.post(`${MOCK_URL}/rest/v1/user_data`, {
    data: { user_id: userIdFor(email), data: doc },
    maxRetries: 1,
  })
  expect(response.ok()).toBeTruthy()

  await page.goto('/')
  await page.getByPlaceholder('you@example.com').fill(email)
  await page.getByRole('button', { name: '发送验证码' }).click()
  await expect(page.getByText('输入验证码')).toBeVisible()
  await page.locator('input[autocomplete="one-time-code"]').fill('123456')
  await expect(page.getByRole('tab', { name: '今日' })).toBeVisible()
  await expect.poll(() => page.locator('[data-sonner-toast]').count(), { timeout: 10_000 }).toBe(0)

  await page.getByRole('tab', { name: '数据' }).click()
  await expect(page.getByText('力量变化')).toBeVisible()
  await expect(page.getByText('训练日历')).toBeVisible()
  return dates
}

async function assertResponsiveAndCalendarTouch(page: Page) {
  for (const vp of [
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(vp)
    await expect
      .poll(
        () =>
          page.evaluate(
            () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
          ),
        { message: `${vp.width}px 不应出现横向滚动`, timeout: 3_000 },
      )
      .toBe(true)

    const minButtonSize = await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button[data-day]'))
      return btns.reduce(
        (acc, btn) => {
          const rect = btn.getBoundingClientRect()
          return {
            minW: Math.min(acc.minW, rect.width),
            minH: Math.min(acc.minH, rect.height),
          }
        },
        { minW: Infinity, minH: Infinity },
      )
    })
    expect(minButtonSize.minW).toBeGreaterThanOrEqual(35.5)
    expect(minButtonSize.minH).toBeGreaterThanOrEqual(35.5)
  }
}

async function waitChartReady(page: Page) {
  const surface = page.locator('svg.recharts-surface').first()
  if ((await surface.count()) === 0) return
  await expect(surface).toBeVisible()
  let prevPath = ''
  await expect
    .poll(
      async () => {
        const cur =
          (await page
            .locator('svg.recharts-surface path.recharts-line-curve')
            .first()
            .getAttribute('d')) ?? ''
        const stable = cur.length > 0 && cur === prevPath
        prevPath = cur
        return stable
      },
      { intervals: [150, 200, 250], timeout: 5_000 },
    )
    .toBe(true)
}

async function captureAll(page: Page, stateSlug: 'populated' | 'empty') {
  for (const viewport of VIEWPORTS) {
    for (const dark of [true, false]) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      await page.evaluate((isDark) => {
        document.documentElement.classList.toggle('dark', isDark)
        window.scrollTo(0, 0)
      }, dark)
      await waitChartReady(page)
      await page.screenshot({
        path: join(OUT_DIR, `data-${stateSlug}-${viewport.label}-${dark ? 'dark' : 'light'}.png`),
        fullPage: true,
        animations: 'disabled',
      })
    }
  }
}

function dayButtonLocator(page: Page, dateStr: string) {
  return page.locator(`button[data-day]`).filter({
    hasText: new RegExp(`^${Number(dateStr.slice(8, 10))}$`),
  })
}

test.beforeEach(async ({ request }) => {
  await resetBackend(request)
})

test('数据页有数据：力量变化、日历三态切换、390/768/1440 布局与深浅色截图 @visual', async ({
  page,
  request,
}) => {
  mkdirSync(OUT_DIR, { recursive: true })
  const email = `e2e-data-pop-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.com`
  const dates = await seedAndOpenDataTab(page, request, email, true)

  // 力量变化验证
  await expect(page.getByText('按每个动作最近 30 次记录')).toBeVisible()
  await expect(page.getByText('20 → 24 kg')).toBeVisible()
  await expect(page.getByText('+4 kg')).toBeVisible()
  await expect(page.getByText('-2 kg')).toBeVisible()
  await expect(page.getByText('持平')).toBeVisible()

  // 默认选中最近训练日（含负重/自重/计时三类格式）
  await expect(page.getByText('24kg×10').first()).toBeVisible()
  await expect(page.getByText('12 次')).toBeVisible()
  await expect(page.getByText('45 秒')).toBeVisible()

  // 点仅打卡日 -> 仅打卡无组数空态
  const clickInCurrentMonth = async (dateStr: string) => {
    const targetDay = await page.evaluate((ds) => new Date(`${ds}T00:00:00`).toLocaleDateString(), dateStr)
    const exact = page.locator(`button[data-day="${targetDay}"]`)
    if ((await exact.count()) > 0) {
      await exact.first().click()
    } else {
      await dayButtonLocator(page, dateStr).first().click()
    }
  }

  await clickInCurrentMonth(dates.checkInOnlyDay)
  await expect(page.getByText('完成 3 项，没有记录组数')).toBeVisible()

  // 点空白日 -> 无记录空态
  await clickInCurrentMonth(dates.blankDay)
  await expect(page.getByText('这天没有训练记录')).toBeVisible()

  // 切回有组记录日再做布局校验与截图
  await clickInCurrentMonth(dates.latestSetLogDay)
  await expect(page.getByText('24kg×10').first()).toBeVisible()

  // 验证 390 卡片顺序
  await page.setViewportSize({ width: 390, height: 844 })
  const yOrder = await page.evaluate(() => {
    const titles = ['本周 vs 上周', '力量变化', '训练日历', '记录身体数据', '趋势', '历史记录']
    return titles.map((t) => {
      const el = Array.from(document.querySelectorAll('[data-slot="card-title"]')).find((n) =>
        n.textContent?.includes(t),
      )
      return el?.getBoundingClientRect().top ?? -1
    })
  })
  for (let i = 1; i < yOrder.length; i++) {
    expect(yOrder[i]).toBeGreaterThan(yOrder[i - 1])
  }

  // 验证 1440 两栏 + 底部跨栏
  await page.setViewportSize({ width: 1440, height: 900 })
  const layout1440 = await page.evaluate(() => {
    const findCard = (title: string) =>
      Array.from(document.querySelectorAll('[data-slot="card-title"]'))
        .find((n) => n.textContent?.includes(title))
        ?.closest('[data-slot="card"]')
        ?.getBoundingClientRect()
    return {
      strength: findCard('力量变化'),
      input: findCard('记录身体数据'),
      history: findCard('历史记录'),
    }
  })
  expect(layout1440.strength!.left).toBeLessThan(layout1440.input!.left)
  expect(layout1440.history!.width).toBeGreaterThan(layout1440.strength!.width * 1.5)

  await assertResponsiveAndCalendarTouch(page)
  await captureAll(page, 'populated')
})

test('数据页空数据：力量变化空态、空白日明细、无溢出与深浅色截图 @visual', async ({
  page,
  request,
}) => {
  mkdirSync(OUT_DIR, { recursive: true })
  const email = `e2e-data-empty-${Date.now()}-${Math.floor(Math.random() * 10000)}@example.com`
  await seedAndOpenDataTab(page, request, email, false)

  await expect(page.getByText('同一动作记满 2 次后显示')).toBeVisible()
  await expect(page.getByText('这天没有训练记录')).toBeVisible()

  await assertResponsiveAndCalendarTouch(page)
  await captureAll(page, 'empty')
})
