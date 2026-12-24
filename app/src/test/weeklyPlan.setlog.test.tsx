import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import WeeklyPlan from '@/sections/WeeklyPlan'
import { buildWeekPlanFromProfile, currentMonday } from '@/lib/planEngine'
import { Toaster } from '@/components/ui/sonner'
import type { ActivityMap, CheckMap, ExerciseLogMap, Profile, WeekFeedback, WeekPlan } from '@/types'

const WEIGHTED_EX = '哑铃弯举'
const BODYWEIGHT_EX = '俯卧撑（跪姿可退阶）'
const TIMED_EX = '平板支撑'
const WARMUP_EX = '热身：开合跳 + 肩胸动态拉伸'

const TEST_PROFILE: Profile = {
  name: '测试用户',
  onboarded: true,
  gender: 'male',
  age: 26,
  heightCm: 176,
  weightKg: 70,
  weightGoal: 'gain',
  experience: 'beginner',
  trainDaysPerWeek: 3,
  equipment: 'dumbbell',
  sport: 'none',
  sportHours: 0,
  injuries: [],
}

const TEST_PLAN: WeekPlan = {
  week: 1,
  startDate: '2026-12-21',
  days: [
    {
      day: '周一',
      focus: '胸 + 三头',
      type: 'strength',
      exercises: [
        { name: WARMUP_EX, sets: '5 分钟' },
        { name: WEIGHTED_EX, sets: '3 组 × 12 次', loadType: 'weighted' },
        { name: BODYWEIGHT_EX, sets: '3 组 × 8-12 次', loadType: 'bodyweight' },
        { name: TIMED_EX, sets: '3 组 × 60 秒', loadType: 'timed' },
      ],
      tip: '注意控制离心节奏',
    },
    {
      day: '周二',
      focus: '休息',
      type: 'rest',
      exercises: [{ name: '散步 20 分钟', sets: '可选' }],
    },
    {
      day: '周三',
      focus: '背 + 二头',
      type: 'strength',
      exercises: [
        { name: '热身：肩袖激活', sets: '5 分钟' },
        { name: '哑铃划船', sets: '3 组 × 10-12 次', loadType: 'weighted' },
      ],
    },
    ...Array.from({ length: 4 }, (_, i) => ({
      day: ['周四', '周五', '周六', '周日'][i],
      focus: '休息',
      type: 'rest' as const,
      exercises: [],
    })),
  ],
  adjustmentNote: '第 1 周先打好动作基础，循序渐进提升容量。',
}

interface HarnessProps {
  plan?: WeekPlan
  initialChecks?: CheckMap
  initialLogs?: ExerciseLogMap
  feedbacks?: WeekFeedback[]
  profile?: Profile
  focusToken?: number
  focusDayIdx?: number
  onStartTrain?: (dayIdx: number) => void
  onGoFeedback?: () => void
}

function Harness({
  plan = TEST_PLAN,
  initialChecks = {},
  initialLogs = {},
  feedbacks = [],
  profile = TEST_PROFILE,
  focusToken,
  focusDayIdx,
  onStartTrain = vi.fn(),
  onGoFeedback = vi.fn(),
}: HarnessProps) {
  const [weekPlan, setWeekPlan] = useState<WeekPlan>(plan)
  const [checks, setChecks] = useState<CheckMap>(initialChecks)
  const [setLogs] = useState<ExerciseLogMap>(initialLogs)
  const [, setActivity] = useState<ActivityMap>({})

  return (
    <>
      <WeeklyPlan
        weekPlan={weekPlan}
        setWeekPlan={setWeekPlan}
        checks={checks}
        setChecks={setChecks}
        setLogs={setLogs}
        setSetLogs={() => {}}
        feedbacks={feedbacks}
        onGoFeedback={onGoFeedback}
        profile={profile}
        setActivity={setActivity}
        focusToken={focusToken}
        focusDayIdx={focusDayIdx}
        onStartTrain={onStartTrain}
      />
      <Toaster />
    </>
  )
}

function mobileDayBody(di: number): HTMLElement {
  const el = document.getElementById(`day-body-${di}`)
  if (!el) throw new Error(`#day-body-${di} not found`)
  return el
}

function desktopDetail(): HTMLElement {
  const el = document.querySelector('[data-testid="desktop-day-detail"]') as HTMLElement | null
  if (!el) throw new Error('desktop-day-detail not found')
  return el
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-21T10:00:00'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('WeeklyPlan · 只读记录摘要、清理旧弹窗与「进入训练」入口', () => {
  it('不再渲染记录重量/次数/时长按钮、休息计时按钮与 ExerciseLogDialog', () => {
    render(<Harness focusToken={1} focusDayIdx={0} />)
    const body = mobileDayBody(0)

    expect(within(body).queryByRole('button', { name: /记录(重量|次数|时长)/ })).not.toBeInTheDocument()
    expect(within(body).queryByRole('button', { name: /休息计时/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('按类型与日期展示只读「本次：…」「上次：…」摘要，自重/计时忽略旧 weightKg，纯时长无摘要', () => {
    const todayStr = '2026-12-21'
    const lastStr = '2026-12-14'
    const initialLogs: ExerciseLogMap = {
      [WARMUP_EX]: [{ date: todayStr, week: 1, sets: [{ weightKg: 10, reps: 5 }] }],
      [WEIGHTED_EX]: [
        { date: lastStr, week: 1, sets: [{ weightKg: 10, reps: 12 }] },
        { date: todayStr, week: 1, sets: [{ weightKg: 15, reps: 8 }] },
      ],
      [BODYWEIGHT_EX]: [{ date: todayStr, week: 1, sets: [{ weightKg: 2.5, reps: 10 }] }],
      [TIMED_EX]: [{ date: lastStr, week: 1, sets: [{ weightKg: 20, reps: 45 }] }],
    }

    render(<Harness focusToken={1} focusDayIdx={0} initialLogs={initialLogs} />)
    const body = mobileDayBody(0)

    expect(within(body).getByText('本次：15kg×8 · 1组')).toBeInTheDocument()
    expect(within(body).queryByText(/上次：10kg×12/)).not.toBeInTheDocument()
    expect(within(body).getByText('本次：10 次 · 1组')).toBeInTheDocument()
    expect(within(body).getByText('上次：45 秒 · 1组')).toBeInTheDocument()
    expect(body.textContent).not.toContain('2.5kg')
    expect(body.textContent).not.toContain('20kg')
    // 纯时长热身即使有同名记录也不显示摘要
    expect(body.textContent).not.toContain('10kg×5')
  })

  it('无任何历史记录时不显示「本次」或「上次」摘要；无今日有历史时展示「上次：…」', () => {
    const { unmount } = render(<Harness focusToken={1} focusDayIdx={0} />)
    expect(mobileDayBody(0).textContent).not.toMatch(/本次：|上次：/)
    unmount()

    render(
      <Harness
        focusToken={1}
        focusDayIdx={0}
        initialLogs={{
          [WEIGHTED_EX]: [
            {
              date: '2026-12-14',
              week: 1,
              sets: [
                { weightKg: 10, reps: 12 },
                { weightKg: 10, reps: 12 },
                { weightKg: 12.5, reps: 10 },
              ],
            },
          ],
        }}
      />,
    )
    expect(within(mobileDayBody(0)).getByText('上次：10kg×12 · 3组')).toBeInTheDocument()
  })

  it('训练日详情提供「进入训练」实心主色按钮并触发 onStartTrain(di)；休息日不显示', async () => {
    const user = userEvent.setup()
    const onStartTrain = vi.fn()
    render(<Harness focusToken={1} focusDayIdx={0} onStartTrain={onStartTrain} />)

    const body = mobileDayBody(0)
    const trainBtn = within(body).getByRole('button', { name: '进入训练' })
    expect(trainBtn).toHaveAttribute('data-variant', 'default')
    await user.click(trainBtn)
    expect(onStartTrain).toHaveBeenCalledWith(0)

    // 切到周二休息日，详情内无「进入训练」
    await user.click(document.querySelector('#fitup-day-1 button[aria-controls="day-body-1"]')!)
    expect(within(mobileDayBody(1)).queryByRole('button', { name: '进入训练' })).not.toBeInTheDocument()
  })
})

describe('WeeklyPlan · 顶部概览、调整说明展开、单开手风琴与 1440 分栏', () => {
  it('顶部一行展示周次、安全起止日期与完成度；无蓝紫/橙色渐变横幅', () => {
    const { container, unmount } = render(
      <Harness initialChecks={{ '1:0:0': true }} />,
    )

    expect(screen.getByText('第 1 周')).toBeInTheDocument()
    expect(screen.getByText('12月21日 – 12月27日')).toBeInTheDocument()
    expect(screen.getByText('完成度 17%（1/6）')).toBeInTheDocument()
    expect(container.innerHTML).not.toMatch(/from-sky-700|to-indigo-700|from-amber-700|to-orange-700/)
    unmount()

    // 非法 startDate 不崩溃
    render(<Harness plan={{ ...TEST_PLAN, startDate: 'bad-date' }} />)
    expect(screen.getByText('bad-date')).toBeInTheDocument()
  })

  it('有 planDiff 时默认单行显示概括与反馈来源，可展开/收起明细', async () => {
    const user = userEvent.setup()
    const fbWeek1: WeekFeedback = {
      week: 1,
      date: '2026-12-20',
      completion: 80,
      difficulty: 4,
      soreness: ['胸', '腿'],
      sleep: '7-8',
      diet: '基本达标',
      note: '',
    }
    const week2 = buildWeekPlanFromProfile(TEST_PROFILE, 2, fbWeek1, '2026-12-21')

    render(<Harness plan={week2} feedbacks={[fbWeek1]} />)
    expect(screen.getByText(/依据第 1 周反馈/)).toBeInTheDocument()

    const expandBtn = screen.getByRole('button', { name: /展开明细/ })
    await user.click(expandBtn)
    expect(screen.getByRole('button', { name: '收起明细' })).toBeInTheDocument()
    expect(screen.getByText(week2.adjustmentNote)).toBeInTheDocument()
  })

  it('390 默认全折叠；点击任一天展开并自动收起前一天（单开手风琴）', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    for (let i = 0; i < 7; i++) {
      const btn = document.querySelector(`#fitup-day-${i} button[aria-controls="day-body-${i}"]`)!
      expect(btn).toHaveAttribute('aria-expanded', 'false')
      expect(document.getElementById(`day-body-${i}`)).not.toBeInTheDocument()
    }

    await user.click(document.querySelector('#fitup-day-0 button[aria-controls="day-body-0"]')!)
    expect(document.querySelector('#fitup-day-0 button[aria-controls="day-body-0"]')).toHaveAttribute('aria-expanded', 'true')
    expect(document.getElementById('day-body-0')).toBeInTheDocument()

    await user.click(document.querySelector('#fitup-day-2 button[aria-controls="day-body-2"]')!)
    expect(document.querySelector('#fitup-day-2 button[aria-controls="day-body-2"]')).toHaveAttribute('aria-expanded', 'true')
    expect(document.querySelector('#fitup-day-0 button[aria-controls="day-body-0"]')).toHaveAttribute('aria-expanded', 'false')
    expect(document.getElementById('day-body-0')).not.toBeInTheDocument()
    expect(document.getElementById('day-body-2')).toBeInTheDocument()
  })

  it('1440 采用 lg:grid-cols-12 items-start 分栏；休息日默认选中下一次训练日详情', () => {
    // 2026-12-22 是周二（休息日），下一次训练日是周三（index 2）
    vi.setSystemTime(new Date('2026-12-22T10:00:00'))
    const { container } = render(<Harness />)

    const grid = container.querySelector('.lg\\:grid-cols-12')!
    expect(grid).not.toBeNull()
    expect(grid.className).toContain('items-start')
    expect(grid.querySelector('.lg\\:col-span-5')).not.toBeNull()
    expect(grid.querySelector('.lg\\:col-span-7')).not.toBeNull()

    // 390 折叠区全收起，但桌面右侧详情已默认展示周三（背 + 二头）
    expect(document.getElementById('day-body-2')).not.toBeInTheDocument()
    const detail = desktopDetail()
    expect(within(detail).getByText('周三')).toBeInTheDocument()
    expect(within(detail).getByText('哑铃划船')).toBeInTheDocument()
  })
})

describe('WeeklyPlan · 下周计划区（平时/周日位置、替换提示与默认态规范）', () => {
  it('平时完成度 < 50% 在列表下方展示「提前进入下周」且写明「本周剩余的课会被替换」', () => {
    const { container } = render(<Harness />)
    const nextSection = container.querySelector('[data-testid="next-week-section"]')! as HTMLElement
    const grid = container.querySelector('.lg\\:grid-cols-12')!
    // 位于列表下方
    expect(grid.compareDocumentPosition(nextSection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(nextSection).getByText(/本周剩余的课会被替换/)).toBeInTheDocument()

    const earlyBtn = within(nextSection).getByRole('button', { name: '提前进入下周' })
    expect(earlyBtn).toHaveAttribute('data-variant', 'outline')
  })

  it('平时完成度 >= 50% 展示「沿用本周计划」与「完成本周，生成下周计划」，默认均不用实心主色', () => {
    // 6 个动作勾 3 个 = 50%
    render(<Harness initialChecks={{ '1:0:0': true, '1:0:1': true, '1:0:2': true }} />)
    const nextSection = document.querySelector('[data-testid="next-week-section"]')! as HTMLElement
    const copyBtn = within(nextSection).getByRole('button', { name: '沿用本周计划' })
    const advBtn = within(nextSection).getByRole('button', { name: '完成本周，生成下周计划' })
    expect(copyBtn.getAttribute('data-variant')).not.toBe('default')
    expect(advBtn.getAttribute('data-variant')).not.toBe('default')
  })

  it('周日满足提醒条件时「下周计划」移到列表上方，提供「去填反馈」+「生成下周计划」；≥50% 保留「沿用本周计划」', async () => {
    const user = userEvent.setup()
    vi.setSystemTime(new Date('2026-12-27T10:00:00')) // 周日
    const monday = currentMonday()
    const sundayPlan: WeekPlan = { ...TEST_PLAN, week: 2, startDate: monday }

    const { container, unmount } = render(<Harness plan={sundayPlan} />)
    const nextSection1 = container.querySelector('[data-testid="next-week-section"]')! as HTMLElement
    const grid1 = container.querySelector('.lg\\:grid-cols-12')!
    // 位于列表上方
    expect(grid1.compareDocumentPosition(nextSection1) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
    expect(within(nextSection1).getByRole('button', { name: '去填反馈' })).toBeInTheDocument()
    expect(within(nextSection1).getByRole('button', { name: '生成下周计划' })).toBeInTheDocument()
    expect(within(nextSection1).getByText(/本周剩余的课会被替换/)).toBeInTheDocument()
    expect(within(nextSection1).queryByRole('button', { name: '沿用本周计划' })).not.toBeInTheDocument()
    unmount()

    // 完成度 >= 50% 时保留「沿用本周计划」，且两按钮确认态互不串扰
    render(
      <Harness
        plan={sundayPlan}
        initialChecks={{ '2:0:0': true, '2:0:1': true, '2:0:2': true }}
      />,
    )
    const nextSection2 = document.querySelector('[data-testid="next-week-section"]')! as HTMLElement
    const copyBtn = within(nextSection2).getByRole('button', { name: '沿用本周计划' })
    const genBtn = within(nextSection2).getByRole('button', { name: '生成下周计划' })
    await user.click(genBtn)
    expect(within(nextSection2).getByRole('button', { name: '再点一次确认' })).toBeInTheDocument()
    expect(copyBtn).toHaveTextContent('沿用本周计划')
  })

  it('绿色只表示完成：sport 训练日未使用 emerald 绿色类', () => {
    const sportPlan: WeekPlan = {
      ...TEST_PLAN,
      days: TEST_PLAN.days.map((d, i) =>
        i === 0
          ? { day: '周一', focus: '羽毛球', type: 'sport', exercises: [{ name: '羽毛球对打', sets: '60 分钟' }] }
          : d,
      ),
    }
    const { container } = render(<Harness plan={sportPlan} focusToken={1} focusDayIdx={0} />)
    const monCard = container.querySelector('#fitup-day-0')!
    expect(monCard.innerHTML).not.toContain('emerald')
    expect(desktopDetail().innerHTML).not.toContain('emerald')
  })
})
