import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { Toaster } from '@/components/ui/sonner'
import TrainSession from '@/sections/TrainSession'
import type { ActivityMap, CheckMap, ExerciseLogMap, Profile, WeekFeedback, WeekPlan } from '@/types'

const { celebrateDayDoneMock } = vi.hoisted(() => ({
  celebrateDayDoneMock: vi.fn(),
}))

vi.mock('@/lib/celebrate', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/celebrate')>()),
  celebrateDayDone: celebrateDayDoneMock,
}))

vi.setConfig({ testTimeout: 15_000 })

const TODAY = '2026-12-21' // 周一
const LAST = '2026-12-14'

const BASE_PROFILE: Profile = {
  name: '测试',
  heightCm: 175,
  onboarded: true,
  weightGoal: 'gain',
  equipment: 'dumbbell',
  experience: 'beginner',
  trainDaysPerWeek: 3,
}

const PLAN_5_ITEMS: WeekPlan = {
  week: 1,
  startDate: TODAY,
  adjustmentNote: '测试计划',
  days: [
    {
      day: '周一',
      focus: '胸 + 三头',
      type: 'strength',
      exercises: [
        { name: '热身：开合跳', sets: '5 分钟' },
        { name: '哑铃卧推', sets: '3 组 × 8-12 次', loadType: 'weighted' },
        { name: '俯卧撑（跪姿可退阶）', sets: '2 组 × 10-12 次', loadType: 'bodyweight' },
        { name: '平板支撑', sets: '2 组 × 45 秒', loadType: 'timed' },
        { name: '胸部静态拉伸', sets: '3 分钟' },
      ],
    },
    ...Array.from({ length: 6 }, (_, i) => ({
      day: ['周二', '周三', '周四', '周五', '周六', '周日'][i],
      focus: '休息',
      type: 'rest' as const,
      exercises: [],
    })),
  ],
}

interface HarnessOptions {
  plan?: WeekPlan
  profile?: Profile
  initialChecks?: CheckMap
  initialLogs?: ExerciseLogMap
  initialFeedbacks?: WeekFeedback[]
  initialActivity?: ActivityMap
  onRestStart?: (seconds?: number) => void
  onRestStop?: () => void
  onExit?: () => void
}

function renderSession(opts: HarnessOptions = {}) {
  let latestPlan: WeekPlan = opts.plan ?? PLAN_5_ITEMS
  let latestChecks: CheckMap = opts.initialChecks ?? {}
  let latestLogs: ExerciseLogMap = opts.initialLogs ?? {}
  const latestFeedbacks: WeekFeedback[] = opts.initialFeedbacks ?? []
  let latestActivity: ActivityMap = opts.initialActivity ?? {}
  const onRestStart = opts.onRestStart ?? vi.fn()
  const onRestStop = opts.onRestStop ?? vi.fn()
  const onExit = opts.onExit ?? vi.fn()

  const Harness = () => {
    const [weekPlan, setWeekPlan] = useState<WeekPlan>(latestPlan)
    const [checks, setChecks] = useState<CheckMap>(latestChecks)
    const [setLogs, setSetLogs] = useState<ExerciseLogMap>(latestLogs)
    const [activity, setActivity] = useState<ActivityMap>(latestActivity)
    return (
      <>
        <TrainSession
          weekPlan={weekPlan}
          setWeekPlan={(updater) => {
            setWeekPlan((prev) => {
              const next = typeof updater === 'function' ? updater(prev) : updater
              latestPlan = next
              return next
            })
          }}
          dayIdx={0}
          checks={checks}
          setChecks={(updater) => {
            setChecks((prev) => {
              const next = typeof updater === 'function' ? updater(prev) : updater
              latestChecks = next
              return next
            })
          }}
          setLogs={setLogs}
          setSetLogs={(updater) => {
            setSetLogs((prev) => {
              const next = typeof updater === 'function' ? updater(prev) : updater
              latestLogs = next
              return next
            })
          }}
          setActivity={(updater) => {
            setActivity((prev) => {
              const next = typeof updater === 'function' ? updater(prev) : updater
              latestActivity = next
              return next
            })
          }}
          feedbacks={latestFeedbacks}
          profile={opts.profile ?? BASE_PROFILE}
          onRestStart={onRestStart}
          onRestStop={onRestStop}
          onExit={onExit}
        />
        {/* 读取最新 activity 防止未使用变量报错 */}
        <span className="sr-only" data-testid="activity-count">
          {activity[TODAY] ?? 0}
        </span>
        <Toaster />
      </>
    )
  }

  const utils = render(<Harness />)
  return {
    ...utils,
    onRestStart,
    onRestStop,
    onExit,
    getPlan: () => latestPlan,
    getChecks: () => latestChecks,
    getLogs: () => latestLogs,
    getActivity: () => latestActivity,
  }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(`${TODAY}T10:00:00`))
  celebrateDayDoneMock.mockReset()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('TrainSession · 逐组记录、预填与半完成恢复', () => {
  it('完成一组后 setLogs 立即包含该组（含小数），当前组变为下一组并按规则预填', async () => {
    const user = userEvent.setup()
    const { getLogs } = renderSession({
      initialChecks: { '1:0:0': true },
      initialLogs: {
        哑铃卧推: [{ date: LAST, week: 1, sets: [{ weightKg: 10, reps: 10 }, { weightKg: 12.5, reps: 8 }] }],
      },
    })

    // 首次进入从第 1 组开始：重量预填建议值（保持上次单场最大 12.5），次数预填上次同序号组
    const w1 = screen.getByLabelText('第 1 组重量（kg）') as HTMLInputElement
    const r1 = screen.getByLabelText('第 1 组次数') as HTMLInputElement
    expect(w1.value).toBe('12.5')
    expect(r1.value).toBe('10')

    await user.clear(w1)
    await user.type(w1, '12.5')
    await user.clear(r1)
    await user.type(r1, '11')
    await user.click(screen.getByRole('button', { name: '完成第 1 组' }))

    // 立即落入 setLogs
    expect(getLogs()['哑铃卧推']).toEqual([
      { date: LAST, week: 1, sets: [{ weightKg: 10, reps: 10 }, { weightKg: 12.5, reps: 8 }] },
      { date: TODAY, week: 1, sets: [{ weightKg: 12.5, reps: 11 }] },
    ])

    // 切到第 2 组，且优先用今天上一组（12.5 / 11）预填
    expect(screen.getByRole('button', { name: '完成第 2 组' })).toBeInTheDocument()
    expect((screen.getByLabelText('第 2 组重量（kg）') as HTMLInputElement).value).toBe('12.5')
    expect((screen.getByLabelText('第 2 组次数') as HTMLInputElement).value).toBe('11')
  })

  it('用半完成的记录重新挂载，停在同一动作的下一组', () => {
    renderSession({
      initialLogs: {
        哑铃卧推: [{ date: TODAY, week: 1, sets: [{ weightKg: 15, reps: 10 }] }],
      },
    })
    // 即使热身未打卡，仍优先恢复到半完成的哑铃卧推第 2 组
    expect(screen.getByRole('heading', { name: '哑铃卧推' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '完成第 2 组' })).toBeInTheDocument()
    expect((screen.getByLabelText('第 2 组重量（kg）') as HTMLInputElement).value).toBe('15')
  })

  it('负重无历史时给出选重提示；可展开「这个动作的记录」', async () => {
    const user = userEvent.setup()
    renderSession({ initialChecks: { '1:0:0': true } })

    expect(screen.getByText('选一个能标准做完、还剩 2–3 次余力的重量')).toBeInTheDocument()
    const toggle = screen.getByRole('button', { name: /这个动作的记录/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
  })
})

describe('TrainSession · 自动打卡、5 项闭环与 activity 计数', () => {
  it('达到目标组数自动打卡并进入下一步；热身单击完成；5 项全部完成后 checks=5 且 activity=+5', async () => {
    const user = userEvent.setup()
    const { getChecks, getActivity } = renderSession()

    // 1. 热身单击完成 -> 自动进入哑铃卧推
    await user.click(screen.getByRole('button', { name: '完成这一项' }))
    expect(getChecks()['1:0:0']).toBe(true)
    expect(getActivity()[TODAY]).toBe(1)
    expect(screen.getByRole('heading', { name: '哑铃卧推' })).toBeInTheDocument()

    // 2. 哑铃卧推 3 组 -> 自动打卡并进入俯卧撑
    for (let s = 1; s <= 3; s++) {
      if (s === 1) {
        await user.type(screen.getByLabelText('第 1 组重量（kg）'), '20')
        await user.type(screen.getByLabelText('第 1 组次数'), '10')
      }
      await user.click(screen.getByRole('button', { name: `完成第 ${s} 组` }))
    }
    expect(getChecks()['1:0:1']).toBe(true)
    expect(getActivity()[TODAY]).toBe(2)
    expect(screen.getByRole('heading', { name: '俯卧撑（跪姿可退阶）' })).toBeInTheDocument()

    // 3. 俯卧撑 2 组 -> 自动打卡并进入平板支撑
    for (let s = 1; s <= 2; s++) {
      if (s === 1) await user.type(screen.getByLabelText('第 1 组次数'), '12')
      await user.click(screen.getByRole('button', { name: `完成第 ${s} 组` }))
    }
    expect(getChecks()['1:0:2']).toBe(true)
    expect(getActivity()[TODAY]).toBe(3)
    expect(screen.getByRole('heading', { name: '平板支撑' })).toBeInTheDocument()

    // 4. 平板支撑 2 组 -> 自动打卡并进入胸部静态拉伸
    for (let s = 1; s <= 2; s++) {
      if (s === 1) await user.type(screen.getByLabelText('第 1 组秒数'), '45')
      await user.click(screen.getByRole('button', { name: `完成第 ${s} 组` }))
    }
    expect(getChecks()['1:0:3']).toBe(true)
    expect(getActivity()[TODAY]).toBe(4)
    expect(screen.getByRole('heading', { name: '胸部静态拉伸' })).toBeInTheDocument()

    // 5. 拉伸单击完成 -> 5 项完成，celebrateDayDone 触发一次，进入小结
    await user.click(screen.getByRole('button', { name: '完成这一项' }))
    expect(Object.values(getChecks()).filter(Boolean)).toHaveLength(5)
    expect(getActivity()[TODAY]).toBe(5)
    expect(celebrateDayDoneMock).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: '回到今日' })).toBeInTheDocument()
  })

  it('已打卡动作再加组或改组，activity 不变', async () => {
    const user = userEvent.setup()
    const { getLogs, getActivity } = renderSession({
      initialChecks: { '1:0:0': true, '1:0:1': true },
      initialLogs: {
        哑铃卧推: [
          {
            date: TODAY,
            week: 1,
            sets: [
              { weightKg: 20, reps: 10 },
              { weightKg: 20, reps: 10 },
              { weightKg: 20, reps: 10 },
            ],
          },
        ],
      },
      initialActivity: { [TODAY]: 2 },
    })

    // 通过动作列表切回已打卡的哑铃卧推
    await user.click(screen.getAllByRole('button', { name: /哑铃卧推/ })[0])
    expect(screen.getByRole('heading', { name: '哑铃卧推' })).toBeInTheDocument()

    // 改第 1 组
    await user.click(screen.getByRole('button', { name: '编辑第 1 组' }))
    const r1 = screen.getByLabelText('第 1 组次数')
    await user.clear(r1)
    await user.type(r1, '12')
    await user.click(screen.getByRole('button', { name: '保存' }))
    expect(getLogs()['哑铃卧推'][0].sets[0].reps).toBe(12)
    expect(getActivity()[TODAY]).toBe(2)

    // 再加一组（第 4 组）
    await user.click(screen.getByRole('button', { name: '加一组' }))
    await user.click(screen.getByRole('button', { name: '完成第 4 组' }))
    expect(getLogs()['哑铃卧推'][0].sets).toHaveLength(4)
    expect(getActivity()[TODAY]).toBe(2)
  })

  it('删除组需二次确认；删到 0 组时移除当天记录，打卡仍保留', async () => {
    const user = userEvent.setup()
    const { getLogs, getChecks } = renderSession({
      initialChecks: { '1:0:0': true, '1:0:1': true },
      initialLogs: {
        哑铃卧推: [{ date: TODAY, week: 1, sets: [{ weightKg: 20, reps: 10 }] }],
      },
    })

    await user.click(screen.getAllByRole('button', { name: /哑铃卧推/ })[0])
    await user.click(screen.getByRole('button', { name: '删除第 1 组' }))

    // 二次确认弹层出现且记录尚未被删除
    const dialog = await screen.findByRole('alertdialog')
    expect(getLogs()['哑铃卧推']).toHaveLength(1)

    await user.click(within(dialog).getByRole('button', { name: '确认删除' }))
    expect(getLogs()['哑铃卧推']).toBeUndefined()
    expect(getChecks()['1:0:1']).toBe(true)
  })
})

describe('TrainSession · 三种负荷校验、计时、新纪录与防双击', () => {
  it('负重、自重、计时三种类型的输入框标签与校验文案准确', async () => {
    const user = userEvent.setup()
    const { getLogs } = renderSession({ initialChecks: { '1:0:0': true } })

    // 负重：重量 + 次数
    expect(screen.getByLabelText('第 1 组重量（kg）')).toBeInTheDocument()
    expect(screen.getByLabelText('第 1 组次数')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '完成第 1 组' }))
    expect(await screen.findByText('请填写大于 0 的重量')).toBeInTheDocument()

    await user.type(screen.getByLabelText('第 1 组重量（kg）'), '20')
    await user.click(screen.getByRole('button', { name: '完成第 1 组' }))
    expect(await screen.findByText('请填写大于 0 的次数')).toBeInTheDocument()

    // 切到自重（俯卧撑）：无重量框，只填次数
    await user.click(screen.getAllByRole('button', { name: /俯卧撑/ })[0])
    expect(screen.queryByLabelText('第 1 组重量（kg）')).not.toBeInTheDocument()
    expect(screen.getByLabelText('第 1 组次数')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '完成第 1 组' }))
    expect(await screen.findByText('请填写大于 0 的次数')).toBeInTheDocument()

    // 切到计时（平板支撑）：无重量/次数框，只填秒数
    await user.click(screen.getAllByRole('button', { name: /平板支撑/ })[0])
    expect(screen.queryByLabelText('第 1 组重量（kg）')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('第 1 组次数')).not.toBeInTheDocument()
    expect(screen.getByLabelText('第 1 组秒数')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '完成第 1 组' }))
    expect(await screen.findByText('请填写大于 0 的秒数')).toBeInTheDocument()
    expect(getLogs()).toEqual({})
  })

  it('减脂目标休息 45 秒，其余 75 秒；最后一组不启动计时', async () => {
    const user = userEvent.setup()
    const loseRest = vi.fn()
    const { unmount } = renderSession({
      profile: { ...BASE_PROFILE, weightGoal: 'lose' },
      initialChecks: { '1:0:0': true },
      onRestStart: loseRest,
    })

    await user.type(screen.getByLabelText('第 1 组重量（kg）'), '15')
    await user.type(screen.getByLabelText('第 1 组次数'), '10')
    await user.click(screen.getByRole('button', { name: '完成第 1 组' }))
    expect(loseRest).toHaveBeenCalledWith(45)

    await user.click(screen.getByRole('button', { name: '完成第 2 组' }))
    expect(loseRest).toHaveBeenCalledTimes(2)
    expect(loseRest).toHaveBeenLastCalledWith(45)

    // 第 3 组（最后一组）不启动计时
    await user.click(screen.getByRole('button', { name: '完成第 3 组' }))
    expect(loseRest).toHaveBeenCalledTimes(2)
    unmount()

    const gainRest = vi.fn()
    renderSession({
      profile: { ...BASE_PROFILE, weightGoal: 'gain' },
      initialChecks: { '1:0:0': true },
      onRestStart: gainRest,
    })
    await user.type(screen.getByLabelText('第 1 组重量（kg）'), '15')
    await user.type(screen.getByLabelText('第 1 组次数'), '10')
    await user.click(screen.getByRole('button', { name: '完成第 1 组' }))
    expect(gainRest).toHaveBeenCalledWith(75)
  })

  it('首次训练逐组加重不提示新纪录，超过历史才提示', async () => {
    const user = userEvent.setup()
    const { unmount } = renderSession({ initialChecks: { '1:0:0': true } })

    await user.type(screen.getByLabelText('第 1 组重量（kg）'), '20')
    await user.type(screen.getByLabelText('第 1 组次数'), '10')
    await user.click(screen.getByRole('button', { name: '完成第 1 组' }))
    await user.clear(screen.getByLabelText('第 2 组重量（kg）'))
    await user.type(screen.getByLabelText('第 2 组重量（kg）'), '25')
    await user.click(screen.getByRole('button', { name: '完成第 2 组' }))
    expect(screen.queryByText(/新纪录/)).not.toBeInTheDocument()
    unmount()

    renderSession({
      initialChecks: { '1:0:0': true },
      initialLogs: { 哑铃卧推: [{ date: LAST, week: 1, sets: [{ weightKg: 20, reps: 10 }] }] },
    })
    const w1 = screen.getByLabelText('第 1 组重量（kg）')
    await user.clear(w1)
    await user.type(w1, '20')
    await user.click(screen.getByRole('button', { name: '完成第 1 组' }))
    expect(screen.queryByText(/新纪录/)).not.toBeInTheDocument()

    const w2 = screen.getByLabelText('第 2 组重量（kg）')
    await user.clear(w2)
    await user.type(w2, '22.5')
    await user.click(screen.getByRole('button', { name: '完成第 2 组' }))
    expect(await screen.findByText(/新纪录/)).toBeInTheDocument()
  })

  it('双击的第二下（event.detail > 1）不重复记组', async () => {
    const user = userEvent.setup()
    const { getLogs } = renderSession({ initialChecks: { '1:0:0': true } })

    await user.type(screen.getByLabelText('第 1 组重量（kg）'), '20')
    await user.type(screen.getByLabelText('第 1 组次数'), '10')
    const btn = screen.getByRole('button', { name: '完成第 1 组' })
    fireEvent.click(btn, { detail: 2 })
    expect(getLogs()['哑铃卧推']).toBeUndefined()

    fireEvent.click(btn, { detail: 1 })
    expect(getLogs()['哑铃卧推'][0].sets).toHaveLength(1)
  })
})

describe('TrainSession · 跳过、提前结束、小结、返回修改与下周提示', () => {
  it('跳过切换到下一未打卡步骤，无其他未打卡步骤时打开提前结束确认', async () => {
    const user = userEvent.setup()
    const onExit = vi.fn()
    renderSession({
      initialChecks: { '1:0:2': true, '1:0:3': true, '1:0:4': true },
      initialLogs: {
        哑铃卧推: [{ date: LAST, week: 1, sets: [{ weightKg: 20, reps: 10 }] }],
      },
      onExit,
    })

    // 跳过热身 -> 进入哑铃卧推
    await user.click(screen.getByRole('button', { name: '跳过' }))
    expect(screen.getByRole('heading', { name: '哑铃卧推' })).toBeInTheDocument()

    // 记 1 组 25kg×10 后点「不记录，直接完成」? 不，先记 1 组，再跳过热身回到唯一未完成项
    await user.clear(screen.getByLabelText('第 1 组重量（kg）'))
    await user.type(screen.getByLabelText('第 1 组重量（kg）'), '25')
    await user.clear(screen.getByLabelText('第 1 组次数'))
    await user.type(screen.getByLabelText('第 1 组次数'), '10')
    await user.click(screen.getByRole('button', { name: '完成第 1 组' }))

    // 完成哑铃卧推直接打卡 -> 仅剩热身未打卡
    await user.click(screen.getByRole('button', { name: '不记录，直接完成' }))
    expect(screen.getByRole('heading', { name: '热身：开合跳' })).toBeInTheDocument()

    // 只剩这 1 个未打卡步骤，再跳过 -> 打开提前结束确认
    await user.click(screen.getByRole('button', { name: '跳过' }))
    const dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: '确认结束' }))

    // 小结展示完成动作数、总组数、总容量、新纪录与上次对比
    expect(screen.getAllByText('4/5').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('250 kg')).toBeInTheDocument()
    expect(screen.getByText(/上次 20 kg/)).toBeInTheDocument()

    // 返回修改回到训练视图
    await user.click(screen.getByRole('button', { name: '返回修改' }))
    expect(screen.getByRole('heading', { name: '热身：开合跳' })).toBeInTheDocument()

    // 回到小结并退出
    await user.click(screen.getByRole('button', { name: '跳过' }))
    const dialog2 = await screen.findByRole('alertdialog')
    await user.click(within(dialog2).getByRole('button', { name: '确认结束' }))
    await user.click(screen.getByRole('button', { name: '回到今日' }))
    expect(onExit).toHaveBeenCalledTimes(1)
  })

  it('已全部完成时直接进入小结，且不再触发 celebrateDayDone', () => {
    renderSession({
      initialChecks: {
        '1:0:0': true,
        '1:0:1': true,
        '1:0:2': true,
        '1:0:3': true,
        '1:0:4': true,
      },
      initialLogs: {
        哑铃卧推: [{ date: TODAY, week: 1, sets: [{ weightKg: 20, reps: 10 }] }],
      },
    })

    expect(screen.getByRole('button', { name: '回到今日' })).toBeInTheDocument()
    expect(screen.getAllByText('5/5').length).toBeGreaterThanOrEqual(1)
    expect(celebrateDayDoneMock).not.toHaveBeenCalled()
  })

  it('weekPlan.startDate 晚于今天时顶部提示「这是下周的课，记录会算在今天」', () => {
    renderSession({
      plan: { ...PLAN_5_ITEMS, week: 2, startDate: '2026-12-28' },
    })
    expect(screen.getByText('这是下周的课，记录会算在今天')).toBeInTheDocument()
  })
})

describe('TrainSession · 审阅回归（双击、删组错位与零打卡提前结束）', () => {
  it('双击最后一组不误打卡下一项；「完成这一项」「不记录，直接完成」「保存」均忽略 detail > 1', () => {
    const s1 = renderSession({
      initialChecks: { '1:0:0': true, '1:0:1': true, '1:0:2': true },
      initialLogs: {
        平板支撑: [{ date: TODAY, week: 1, sets: [{ weightKg: null, reps: 45 }] }],
      },
    })

    // 平板支撑最后第 2 组：先 detail=1 完成第 2 组（进入胸部静态拉伸），紧接着 detail=2 落在「完成这一项」上
    fireEvent.change(screen.getByLabelText('第 2 组秒数'), { target: { value: '45' } })
    fireEvent.click(screen.getByRole('button', { name: '完成第 2 组' }), { detail: 1 })
    expect(screen.getByRole('heading', { name: '胸部静态拉伸' })).toBeInTheDocument()

    // 双击的第二下（detail: 2）落在「完成这一项」上：不得误打卡胸部静态拉伸
    fireEvent.click(screen.getByRole('button', { name: '完成这一项' }), { detail: 2 })
    expect(s1.getChecks()['1:0:4']).toBeUndefined()
    expect(screen.getByRole('heading', { name: '胸部静态拉伸' })).toBeInTheDocument()
    s1.unmount()

    // 测试「不记录，直接完成」与「保存」的 detail > 1 守卫
    const s2 = renderSession({
      initialChecks: { '1:0:0': true },
      initialLogs: {
        哑铃卧推: [{ date: TODAY, week: 1, sets: [{ weightKg: 20, reps: 10 }] }],
      },
    })
    fireEvent.click(screen.getByRole('button', { name: '不记录，直接完成' }), { detail: 2 })
    expect(s2.getChecks()['1:0:1']).toBeUndefined()

    fireEvent.click(screen.getByRole('button', { name: '编辑第 1 组' }))
    fireEvent.change(screen.getByLabelText('第 1 组重量（kg）'), { target: { value: '99' } })
    fireEvent.click(screen.getByRole('button', { name: '保存' }), { detail: 2 })
    expect(s2.getLogs()['哑铃卧推'][0].sets[0].weightKg).toBe(20)
    s2.unmount()
  })

  it('编辑第 2 组时删除第 1 组，立即关闭编辑状态，避免误改原第 3 组', async () => {
    const user = userEvent.setup()
    const { getLogs } = renderSession({
      initialChecks: { '1:0:0': true, '1:0:1': true },
      initialLogs: {
        哑铃卧推: [
          {
            date: TODAY,
            week: 1,
            sets: [
              { weightKg: 20, reps: 10 },
              { weightKg: 25, reps: 8 },
              { weightKg: 30, reps: 6 },
            ],
          },
        ],
      },
    })

    await user.click(screen.getAllByRole('button', { name: /哑铃卧推/ })[0])
    await user.click(screen.getByRole('button', { name: '编辑第 2 组' }))
    expect(screen.getByRole('button', { name: '保存' })).toBeInTheDocument()

    // 删除第 1 组
    await user.click(screen.getByRole('button', { name: '删除第 1 组' }))
    const dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: '确认删除' }))

    expect(screen.queryByRole('button', { name: '保存' })).not.toBeInTheDocument()
    expect(getLogs()['哑铃卧推'][0].sets).toEqual([
      { weightKg: 25, reps: 8 },
      { weightKg: 30, reps: 6 },
    ])
  })

  it('有组记录但打卡数为 0 时也显示「提前结束」，且可正常进入小结', async () => {
    const user = userEvent.setup()
    renderSession()

    // 跳过热身 -> 哑铃卧推（此时 doneCount === 0）
    await user.click(screen.getByRole('button', { name: '跳过' }))
    expect(screen.queryByRole('button', { name: '提前结束' })).not.toBeInTheDocument()

    // 完成第 1 组（有组记录，但未达 3 组，doneCount 仍为 0）
    await user.type(screen.getByLabelText('第 1 组重量（kg）'), '20')
    await user.type(screen.getByLabelText('第 1 组次数'), '10')
    await user.click(screen.getByRole('button', { name: '完成第 1 组' }))

    // 应出现「提前结束」并可进小结
    await user.click(screen.getByRole('button', { name: '提前结束' }))
    const dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: '确认结束' }))
    expect(screen.getAllByText('0/5').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('200 kg')).toBeInTheDocument()
  })
})

describe('TrainSession · 补测缺口（跨零点、剥离旧重、同天再破纪录、加组目标、编辑校验、记录面板）', () => {
  it('跨零点训练时，新增组数、自动打卡、activity 与小结日期均固定为进入时的日期', async () => {
    vi.setSystemTime(new Date(`${TODAY}T23:55:00`))
    const user = userEvent.setup()
    const { getLogs, getActivity } = renderSession({
      initialChecks: { '1:0:0': true, '1:0:2': true, '1:0:3': true },
    })

    // 进入时是 2026-12-21 23:55，推进时间跨过零点到 2026-12-22 00:05
    vi.setSystemTime(new Date('2026-12-22T00:05:00'))

    await user.type(screen.getByLabelText('第 1 组重量（kg）'), '20')
    await user.type(screen.getByLabelText('第 1 组次数'), '10')
    await user.click(screen.getByRole('button', { name: '完成第 1 组' }))
    await user.click(screen.getByRole('button', { name: '完成第 2 组' }))
    await user.click(screen.getByRole('button', { name: '完成第 3 组' }))

    expect(getLogs()['哑铃卧推']).toEqual([
      {
        date: TODAY,
        week: 1,
        sets: [
          { weightKg: 20, reps: 10 },
          { weightKg: 20, reps: 10 },
          { weightKg: 20, reps: 10 },
        ],
      },
    ])

    await user.click(screen.getByRole('button', { name: '完成这一项' }))

    expect(getActivity()[TODAY]).toBe(2)
    expect(getActivity()['2026-12-22']).toBeUndefined()
    expect(screen.getByText(new RegExp(`^${TODAY}\\s*·`))).toBeInTheDocument()
  })

  it('旧自重与计时记录带 weightKg 时不展示重量、不预填重量，并在写入后剥离为 null', async () => {
    const user = userEvent.setup()
    const { getLogs } = renderSession({
      initialChecks: { '1:0:0': true, '1:0:1': true },
      initialLogs: {
        '俯卧撑（跪姿可退阶）': [
          { date: LAST, week: 1, sets: [{ weightKg: 10, reps: 12 }] },
          { date: TODAY, week: 1, sets: [{ weightKg: 15, reps: 10 }] },
        ],
        平板支撑: [{ date: TODAY, week: 1, sets: [{ weightKg: 20, reps: 45 }] }],
      },
    })

    // 自重动作不展示旧重量 10kg / 15kg，也不渲染重量输入框
    expect(screen.getByRole('heading', { name: '俯卧撑（跪姿可退阶）' })).toBeInTheDocument()
    expect(screen.getByText('上次：12 次 · 1组')).toBeInTheDocument()
    expect(screen.getByText('10 次')).toBeInTheDocument()
    expect(screen.queryByText(/15\s*kg/)).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/重量/)).not.toBeInTheDocument()
    expect((screen.getByLabelText('第 2 组次数') as HTMLInputElement).value).toBe('10')

    // 编辑第 1 组只显示次数框，保存后把旧 weightKg 一并剥离成 null
    await user.click(screen.getByRole('button', { name: '编辑第 1 组' }))
    expect(screen.queryByLabelText(/第 1 组重量/)).not.toBeInTheDocument()
    const editReps = screen.getByLabelText('第 1 组次数')
    await user.clear(editReps)
    await user.type(editReps, '14')
    await user.click(screen.getByRole('button', { name: '保存' }))

    expect(getLogs()['俯卧撑（跪姿可退阶）'][1].sets).toEqual([{ weightKg: null, reps: 14 }])

    // 第 2 组优先预填今天上一组（14 次），写入后 weightKg 也是 null
    await user.click(screen.getByRole('button', { name: '完成第 2 组' }))
    expect(getLogs()['俯卧撑（跪姿可退阶）'][1].sets).toEqual([
      { weightKg: null, reps: 14 },
      { weightKg: null, reps: 14 },
    ])

    // 自动进入平板支撑：同样不展示旧 20kg，完成第 2 组后旧记录的重量也被剥离
    expect(screen.getByRole('heading', { name: '平板支撑' })).toBeInTheDocument()
    expect(screen.queryByText(/20\s*kg/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '完成第 2 组' }))
    expect(getLogs()['平板支撑'][0].sets).toEqual([
      { weightKg: null, reps: 45 },
      { weightKg: null, reps: 45 },
    ])
  })

  it('同一天再次刷新纪录才再次提示，持平当天最高不重复提示；编辑刷新纪录也会提示', async () => {
    const user = userEvent.setup()
    const successSpy = vi.spyOn(toast, 'success')
    try {
      renderSession({
        initialChecks: { '1:0:0': true },
        initialLogs: {
          哑铃卧推: [{ date: LAST, week: 1, sets: [{ weightKg: 20, reps: 10 }] }],
        },
      })

      // 第 1 组 20kg 持平历史 -> 不提示
      await user.click(screen.getByRole('button', { name: '完成第 1 组' }))
      expect(successSpy).not.toHaveBeenCalledWith(expect.stringContaining('新纪录'))

      // 第 2 组 22.5kg 首次刷新 -> 提示第 1 次
      const w2 = screen.getByLabelText('第 2 组重量（kg）')
      await user.clear(w2)
      await user.type(w2, '22.5')
      await user.click(screen.getByRole('button', { name: '完成第 2 组' }))
      expect(successSpy).toHaveBeenCalledTimes(1)
      expect(successSpy).toHaveBeenLastCalledWith(expect.stringContaining('新纪录'))

      // 先加一组，使目标变为 4 组，再测第 3 组持平 22.5kg 不提示
      await user.click(screen.getByRole('button', { name: '加一组' }))
      await user.click(screen.getByRole('button', { name: '完成第 3 组' }))
      expect(successSpy).toHaveBeenCalledTimes(1)

      // 第 4 组 25kg 同一天再次刷新 -> 再次提示（第 2 次）
      const w4 = screen.getByLabelText('第 4 组重量（kg）')
      await user.clear(w4)
      await user.type(w4, '25')
      await user.click(screen.getByRole('button', { name: '完成第 4 组' }))
      expect(successSpy).toHaveBeenCalledTimes(2)

      // 切回哑铃卧推，编辑第 1 组改为 27.5kg 再次刷新 -> 第 3 次提示
      await user.click(screen.getAllByRole('button', { name: /哑铃卧推/ })[0])
      await user.click(screen.getByRole('button', { name: '编辑第 1 组' }))
      const editW = screen.getByLabelText('第 1 组重量（kg）')
      await user.clear(editW)
      await user.type(editW, '27.5')
      await user.click(screen.getByRole('button', { name: '保存' }))
      expect(successSpy).toHaveBeenCalledTimes(3)
    } finally {
      successSpy.mockRestore()
    }
  })

  it('未打卡动作点「加一组」后目标组数 +1，第 3 组不自动打卡且继续休息，第 4 组才打卡推进', async () => {
    const user = userEvent.setup()
    const onRestStart = vi.fn()
    const { getChecks, getActivity } = renderSession({
      initialChecks: { '1:0:0': true },
      onRestStart,
    })

    expect(screen.getByText(/目标 3 组/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '加一组' }))
    expect(screen.getByText(/目标 4 组/)).toBeInTheDocument()

    await user.type(screen.getByLabelText('第 1 组重量（kg）'), '20')
    await user.type(screen.getByLabelText('第 1 组次数'), '10')
    await user.click(screen.getByRole('button', { name: '完成第 1 组' }))
    await user.click(screen.getByRole('button', { name: '完成第 2 组' }))
    // 原目标是 3 组，加一组后完成第 3 组仍不得自动打卡，且应继续启动休息计时
    await user.click(screen.getByRole('button', { name: '完成第 3 组' }))
    expect(getChecks()['1:0:1']).toBeUndefined()
    expect(getActivity()[TODAY]).toBeUndefined()
    expect(onRestStart).toHaveBeenCalledTimes(3)
    expect(screen.getByRole('heading', { name: '哑铃卧推' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '完成第 4 组' })).toBeInTheDocument()

    // 第 4 组才自动打卡并推进到俯卧撑
    await user.click(screen.getByRole('button', { name: '完成第 4 组' }))
    expect(getChecks()['1:0:1']).toBe(true)
    expect(getActivity()[TODAY]).toBe(1)
    expect(onRestStart).toHaveBeenCalledTimes(3)
    expect(screen.getByRole('heading', { name: '俯卧撑（跪姿可退阶）' })).toBeInTheDocument()
  })

  it('编辑已记录组点保存时执行三种负荷校验，不合法时报错且不修改数据', async () => {
    const user = userEvent.setup()
    const errorSpy = vi.spyOn(toast, 'error')
    try {
      const { getLogs } = renderSession({
        initialChecks: { '1:0:0': true },
        initialLogs: {
          哑铃卧推: [{ date: TODAY, week: 1, sets: [{ weightKg: 20, reps: 10 }] }],
          '俯卧撑（跪姿可退阶）': [{ date: TODAY, week: 1, sets: [{ weightKg: null, reps: 12 }] }],
          平板支撑: [{ date: TODAY, week: 1, sets: [{ weightKg: null, reps: 45 }] }],
        },
      })

      // 负重：重量改为 0 -> 拦截；次数改为 0 -> 拦截
      await user.click(screen.getByRole('button', { name: '编辑第 1 组' }))
      const wInput = screen.getByLabelText('第 1 组重量（kg）')
      await user.clear(wInput)
      await user.type(wInput, '0')
      await user.click(screen.getByRole('button', { name: '保存' }))
      expect(errorSpy).toHaveBeenLastCalledWith('请填写大于 0 的重量', { id: 'train-validation' })
      expect(screen.getByRole('button', { name: '保存' })).toBeInTheDocument()
      expect(getLogs()['哑铃卧推'][0].sets[0]).toEqual({ weightKg: 20, reps: 10 })

      await user.clear(wInput)
      await user.type(wInput, '20')
      const rInput = screen.getByLabelText('第 1 组次数')
      await user.clear(rInput)
      await user.type(rInput, '0')
      await user.click(screen.getByRole('button', { name: '保存' }))
      expect(errorSpy).toHaveBeenLastCalledWith('请填写大于 0 的次数', { id: 'train-validation' })
      expect(getLogs()['哑铃卧推'][0].sets[0]).toEqual({ weightKg: 20, reps: 10 })

      // 自重：次数清空 -> 拦截
      await user.click(screen.getAllByRole('button', { name: /俯卧撑/ })[0])
      await user.click(screen.getByRole('button', { name: '编辑第 1 组' }))
      await user.clear(screen.getByLabelText('第 1 组次数'))
      await user.click(screen.getByRole('button', { name: '保存' }))
      expect(errorSpy).toHaveBeenLastCalledWith('请填写大于 0 的次数', { id: 'train-validation' })
      expect(getLogs()['俯卧撑（跪姿可退阶）'][0].sets[0]).toEqual({ weightKg: null, reps: 12 })

      // 计时：秒数改为 0 -> 拦截
      await user.click(screen.getAllByRole('button', { name: /平板支撑/ })[0])
      await user.click(screen.getByRole('button', { name: '编辑第 1 组' }))
      const tInput = screen.getByLabelText('第 1 组秒数')
      await user.clear(tInput)
      await user.type(tInput, '0')
      await user.click(screen.getByRole('button', { name: '保存' }))
      expect(errorSpy).toHaveBeenLastCalledWith('请填写大于 0 的秒数', { id: 'train-validation' })
      expect(getLogs()['平板支撑'][0].sets[0]).toEqual({ weightKg: null, reps: 45 })
    } finally {
      errorSpy.mockRestore()
    }
  })

  it('展开「这个动作的记录」按负荷类型显示本周统计数据', async () => {
    const user = userEvent.setup()
    renderSession({
      initialChecks: { '1:0:0': true },
      initialLogs: {
        哑铃卧推: [{ date: TODAY, week: 1, sets: [{ weightKg: 20, reps: 10 }] }],
        平板支撑: [{ date: TODAY, week: 1, sets: [{ weightKg: null, reps: 45 }, { weightKg: null, reps: 60 }] }],
      },
    })

    // 负重：本周容量 / 重量纪录 / 1RM 预测
    await user.click(screen.getByRole('button', { name: /这个动作的记录/ }))
    const panel1 = document.getElementById('exercise-history-panel')!
    expect(within(panel1).getByText('本周容量')).toBeInTheDocument()
    expect(within(panel1).getByText('200 kg')).toBeInTheDocument()
    expect(within(panel1).getByText('重量纪录')).toBeInTheDocument()
    expect(within(panel1).getByText('20 kg')).toBeInTheDocument()
    expect(within(panel1).getByText('1RM 预测')).toBeInTheDocument()

    // 计时：本周总时长 / 单组最长
    await user.click(screen.getAllByRole('button', { name: /平板支撑/ })[0])
    await user.click(screen.getByRole('button', { name: /这个动作的记录/ }))
    const panel2 = document.getElementById('exercise-history-panel')!
    expect(within(panel2).getByText('本周总时长')).toBeInTheDocument()
    expect(within(panel2).getByText('105 秒')).toBeInTheDocument()
    expect(within(panel2).getByText('单组最长')).toBeInTheDocument()
    expect(within(panel2).getByText('60 秒')).toBeInTheDocument()
  })
})

describe('TrainSession · 小结停止休息计时', () => {
  it('全部完成进小结时调用 onRestStop，动作之间不停止；返回修改加组后进「查看小结」再停止', async () => {
    const user = userEvent.setup()
    const onRestStart = vi.fn()
    const onRestStop = vi.fn()
    renderSession({
      initialChecks: { '1:0:0': true, '1:0:1': true, '1:0:2': true },
      initialLogs: {
        平板支撑: [{ date: TODAY, week: 1, sets: [{ weightKg: null, reps: 45 }] }],
      },
      onRestStart,
      onRestStop,
    })

    // 未完成动作之间（或加组过程）不调用 onRestStop
    await user.click(screen.getByRole('button', { name: '加一组' }))
    await user.click(screen.getByRole('button', { name: '完成第 2 组' }))
    expect(onRestStart).toHaveBeenCalledTimes(1)
    expect(onRestStop).not.toHaveBeenCalled()

    // 跳过平板支撑进入拉伸，仍不停止计时
    await user.click(screen.getByRole('button', { name: '跳过' }))
    expect(onRestStop).not.toHaveBeenCalled()

    // 切回平板支撑完成第 3 组自动打卡进入拉伸，仍未全部完成，不调用 onRestStop
    await user.click(screen.getAllByRole('button', { name: /平板支撑/ })[0])
    await user.click(screen.getByRole('button', { name: '完成第 3 组' }))
    expect(onRestStop).not.toHaveBeenCalled()

    // 完成最后一项拉伸进入小结 -> 调用 onRestStop
    await user.click(screen.getByRole('button', { name: '完成这一项' }))
    expect(screen.getByRole('heading', { name: '今日训练完成' })).toBeInTheDocument()
    expect(onRestStop).toHaveBeenCalledTimes(1)

    // 返回修改后不自动启动计时，点「查看小结」再次调用 onRestStop
    await user.click(screen.getByRole('button', { name: '返回修改' }))
    expect(onRestStart).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: '查看小结' }))
    expect(onRestStop).toHaveBeenCalledTimes(2)
  })

  it('提前结束进入小结时调用 onRestStop；返回修改后再完成一组照常启动 onRestStart', async () => {
    const user = userEvent.setup()
    const onRestStart = vi.fn()
    const onRestStop = vi.fn()
    renderSession({
      initialChecks: { '1:0:0': true },
      onRestStart,
      onRestStop,
    })

    await user.type(screen.getByLabelText('第 1 组重量（kg）'), '20')
    await user.type(screen.getByLabelText('第 1 组次数'), '10')
    await user.click(screen.getByRole('button', { name: '完成第 1 组' }))
    expect(onRestStart).toHaveBeenCalledTimes(1)
    expect(onRestStop).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: '提前结束' }))
    const dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: '确认结束' }))
    expect(onRestStop).toHaveBeenCalledTimes(1)

    // 返回修改不恢复计时，再完成第 2 组时照常启动
    await user.click(screen.getByRole('button', { name: '返回修改' }))
    expect(onRestStart).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: '完成第 2 组' }))
    expect(onRestStart).toHaveBeenCalledTimes(2)
  })
})

describe('TrainSession · 审阅意见修复', () => {
  it('提前练下周的课时，「这个动作的记录」从今天起算，记一组后展开可见本次统计', async () => {
    const user = userEvent.setup()
    const nextWeekPlan: WeekPlan = {
      ...PLAN_5_ITEMS,
      week: 2,
      startDate: '2026-12-28',
    }
    renderSession({
      plan: nextWeekPlan,
      initialChecks: { '2:0:0': true },
      initialLogs: {
        哑铃卧推: [{ date: LAST, week: 1, sets: [{ weightKg: 40, reps: 10 }] }],
      },
    })

    expect(screen.getByText(/这是下周的课，记录会算在今天/)).toBeInTheDocument()
    const wInput = screen.getByLabelText('第 1 组重量（kg）')
    const rInput = screen.getByLabelText('第 1 组次数')
    await user.clear(wInput)
    await user.type(wInput, '20')
    await user.clear(rInput)
    await user.type(rInput, '10')
    await user.click(screen.getByRole('button', { name: '完成第 1 组' }))

    await user.click(screen.getByRole('button', { name: /这个动作的记录/ }))
    const panel = document.getElementById('exercise-history-panel')!
    expect(within(panel).getByText('本周容量')).toBeInTheDocument()
    expect(within(panel).getByText('200 kg')).toBeInTheDocument()
    expect(within(panel).getByText('重量纪录')).toBeInTheDocument()
    expect(within(panel).getByText('20 kg')).toBeInTheDocument()
  })

  it('已打卡动作正在加组时隐藏「加一组」，仅留「取消加组」；取消后重新显示', async () => {
    const user = userEvent.setup()
    renderSession({
      initialChecks: { '1:0:0': true, '1:0:1': true },
      initialLogs: {
        哑铃卧推: [{ date: TODAY, week: 1, sets: [{ weightKg: 20, reps: 10 }] }],
      },
    })

    // 切回已打卡的哑铃卧推
    await user.click(screen.getAllByRole('button', { name: /哑铃卧推/ })[0])
    expect(screen.getByRole('button', { name: '加一组' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '取消加组' })).not.toBeInTheDocument()

    // 点「加一组」进入加组输入状态：隐藏「加一组」，保留「取消加组」
    await user.click(screen.getByRole('button', { name: '加一组' }))
    expect(screen.queryByRole('button', { name: '加一组' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '取消加组' })).toBeInTheDocument()

    // 取消加组后恢复显示「加一组」
    await user.click(screen.getByRole('button', { name: '取消加组' }))
    expect(screen.getByRole('button', { name: '加一组' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '取消加组' })).not.toBeInTheDocument()
  })
})

describe('TrainSession · 补齐旧弹窗迁移对照缺口（趋势、自重统计、跨周、编辑取消、删至0组保留历史）', () => {
  it('「这个动作的记录」展示迷你趋势：1 次历史带 PR 徽标，≥2 次展示最近场次折线且非最高无 PR', async () => {
    const user = userEvent.setup()
    const s1 = renderSession({
      initialChecks: { '1:0:0': true },
      initialLogs: {
        哑铃卧推: [{ date: LAST, week: 1, sets: [{ weightKg: 20, reps: 10 }] }],
      },
    })
    await user.click(screen.getByRole('button', { name: /这个动作的记录/ }))
    const panel1 = document.getElementById('exercise-history-panel')!
    expect(within(panel1).getByTestId('setlog-mini-trend')).toBeInTheDocument()
    expect(within(panel1).getByText('仅 1 次记录')).toBeInTheDocument()
    expect(within(panel1).getByTestId('setlog-pr-badge')).toBeInTheDocument()
    s1.unmount()

    renderSession({
      initialChecks: { '1:0:0': true },
      initialLogs: {
        哑铃卧推: [
          { date: '2026-12-07', week: 1, sets: [{ weightKg: 25, reps: 8 }] },
          { date: LAST, week: 2, sets: [{ weightKg: 20, reps: 10 }] },
        ],
      },
    })
    await user.click(screen.getByRole('button', { name: /这个动作的记录/ }))
    const panel2 = document.getElementById('exercise-history-panel')!
    expect(within(panel2).getByTestId('setlog-mini-trend')).toBeInTheDocument()
    expect(within(panel2).getByText('最近 2 次')).toBeInTheDocument()
    expect(within(panel2).queryByTestId('setlog-pr-badge')).not.toBeInTheDocument()
  })

  it('自重动作「这个动作的记录」显示本周总次数与单组最多，记组保存后统计实时更新', async () => {
    const user = userEvent.setup()
    renderSession({
      initialChecks: { '1:0:0': true, '1:0:1': true },
      initialLogs: {
        '俯卧撑（跪姿可退阶）': [
          {
            date: '2026-12-22',
            week: 1,
            sets: [
              { weightKg: null, reps: 10 },
              { weightKg: null, reps: 12 },
            ],
          },
        ],
      },
    })

    await user.click(screen.getByRole('button', { name: /这个动作的记录/ }))
    const panelBefore = document.getElementById('exercise-history-panel')!
    expect(within(panelBefore).getByText('本周总次数')).toBeInTheDocument()
    expect(within(panelBefore).getByText('22 次')).toBeInTheDocument()
    expect(within(panelBefore).getByText('单组最多')).toBeInTheDocument()
    expect(within(panelBefore).getByText('12 次')).toBeInTheDocument()
    expect(within(panelBefore).queryByText('本周容量')).not.toBeInTheDocument()

    // 今天再记第 1 组 15 次，统计更新为总 37 次 / 单组最多 15 次
    const repsInput = screen.getByLabelText('第 1 组次数')
    await user.clear(repsInput)
    await user.type(repsInput, '15')
    await user.click(screen.getByRole('button', { name: '完成第 1 组' }))

    const panelAfter = document.getElementById('exercise-history-panel')!
    expect(within(panelAfter).getByText('37 次')).toBeInTheDocument()
    expect(within(panelAfter).getByText('15 次')).toBeInTheDocument()
  })

  it('跨周保存新记录不清空第 1 周记录，两条不同日期记录共存', async () => {
    const user = userEvent.setup()
    const { getLogs } = renderSession({
      plan: { ...PLAN_5_ITEMS, week: 2, startDate: TODAY },
      initialChecks: { '2:0:0': true },
      initialLogs: {
        哑铃卧推: [{ date: LAST, week: 1, sets: [{ weightKg: 60, reps: 8 }] }],
      },
    })

    const w1 = screen.getByLabelText('第 1 组重量（kg）')
    const r1 = screen.getByLabelText('第 1 组次数')
    await user.clear(w1)
    await user.type(w1, '62.5')
    await user.clear(r1)
    await user.type(r1, '8')
    await user.click(screen.getByRole('button', { name: '完成第 1 组' }))

    expect(getLogs()['哑铃卧推']).toEqual([
      { date: LAST, week: 1, sets: [{ weightKg: 60, reps: 8 }] },
      { date: TODAY, week: 2, sets: [{ weightKg: 62.5, reps: 8 }] },
    ])
  })

  it('编辑某组修改数值后点「取消」丢弃草稿，保留原值', async () => {
    const user = userEvent.setup()
    const { getLogs } = renderSession({
      initialChecks: { '1:0:0': true },
      initialLogs: {
        哑铃卧推: [{ date: TODAY, week: 1, sets: [{ weightKg: 20, reps: 10 }] }],
      },
    })

    await user.click(screen.getByRole('button', { name: '编辑第 1 组' }))
    const wInput = screen.getByLabelText('第 1 组重量（kg）')
    const rInput = screen.getByLabelText('第 1 组次数')
    await user.clear(wInput)
    await user.type(wInput, '35')
    await user.clear(rInput)
    await user.type(rInput, '15')
    await user.click(screen.getByRole('button', { name: '取消' }))

    expect(screen.queryByRole('button', { name: '保存' })).not.toBeInTheDocument()
    expect(screen.getByText('20 kg × 10 次')).toBeInTheDocument()
    expect(getLogs()['哑铃卧推'][0].sets).toEqual([{ weightKg: 20, reps: 10 }])
  })

  it('有历史记录时删到 0 组仅移除今天记录、保留历史并恢复「上次」预填提示', async () => {
    const user = userEvent.setup()
    const { getLogs } = renderSession({
      initialChecks: { '1:0:0': true },
      initialLogs: {
        哑铃卧推: [
          { date: LAST, week: 1, sets: [{ weightKg: 15, reps: 8 }] },
          { date: TODAY, week: 1, sets: [{ weightKg: 20, reps: 10 }] },
        ],
      },
    })

    expect(screen.getByText('已完成 1 组')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '删除第 1 组' }))
    const dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: '确认删除' }))

    expect(getLogs()['哑铃卧推']).toEqual([{ date: LAST, week: 1, sets: [{ weightKg: 15, reps: 8 }] }])
    expect(screen.queryByText(/已完成 \d+ 组/)).not.toBeInTheDocument()
    expect(screen.getByText('上次：15kg×8 · 1组')).toBeInTheDocument()
    expect((screen.getByLabelText('第 1 组重量（kg）') as HTMLInputElement).value).toBe('15')
    expect((screen.getByLabelText('第 1 组次数') as HTMLInputElement).value).toBe('8')
  })
})

describe('TrainSession · 重量建议（任务 5）', () => {
  const maxedHistory: ExerciseLogMap = {
    哑铃卧推: [
      {
        date: LAST,
        week: 1,
        sets: [
          { weightKg: 20, reps: 12 },
          { weightKg: 20, reps: 12 },
          { weightKg: 20, reps: 12 },
        ],
      },
    ],
  }

  it('上次全部目标组达上限：展示加档建议与兜底文案，并按建议预填（加重填下限）', () => {
    renderSession({ initialChecks: { '1:0:0': true }, initialLogs: maxedHistory })

    expect(screen.getByText('建议 22.5 kg · 上次每组都做到了上限')).toBeInTheDocument()
    expect(screen.getByText('没有这个重量就用最近的一档')).toBeInTheDocument()
    expect((screen.getByLabelText('第 1 组重量（kg）') as HTMLInputElement).value).toBe('22.5')
    expect((screen.getByLabelText('第 1 组次数') as HTMLInputElement).value).toBe('8')
  })

  it('其余情况保持上次重量：预填上次次数，用户修改后保存实际值且下一组优先今天上一组', async () => {
    const user = userEvent.setup()
    const { getLogs } = renderSession({
      initialChecks: { '1:0:0': true },
      initialLogs: {
        哑铃卧推: [
          { date: LAST, week: 1, sets: [{ weightKg: 20, reps: 10 }, { weightKg: 20, reps: 10 }] },
        ],
      },
    })

    expect(screen.getByText('建议 20 kg · 先把每组做到 12 次再加重')).toBeInTheDocument()
    expect(screen.queryByText('没有这个重量就用最近的一档')).not.toBeInTheDocument()
    expect((screen.getByLabelText('第 1 组重量（kg）') as HTMLInputElement).value).toBe('20')
    expect((screen.getByLabelText('第 1 组次数') as HTMLInputElement).value).toBe('10')

    // 用户可自由修改预填值，落库按实际输入
    const w1 = screen.getByLabelText('第 1 组重量（kg）')
    await user.clear(w1)
    await user.type(w1, '21')
    const r1 = screen.getByLabelText('第 1 组次数')
    await user.clear(r1)
    await user.type(r1, '9')
    await user.click(screen.getByRole('button', { name: '完成第 1 组' }))
    expect(getLogs()['哑铃卧推'][1].sets).toEqual([{ weightKg: 21, reps: 9 }])

    // 第 2 组优先预填今天上一组，而非建议值
    expect((screen.getByLabelText('第 2 组重量（kg）') as HTMLInputElement).value).toBe('21')
    expect((screen.getByLabelText('第 2 组次数') as HTMLInputElement).value).toBe('9')
  })

  it('连续两次同重量低于下限：建议减一档并预填减档重量与上次次数', () => {
    renderSession({
      initialChecks: { '1:0:0': true },
      initialLogs: {
        哑铃卧推: [
          { date: '2026-12-11', week: 1, sets: [{ weightKg: 20, reps: 7 }] },
          { date: LAST, week: 1, sets: [{ weightKg: 20, reps: 7 }, { weightKg: 20, reps: 10 }] },
        ],
      },
    })

    expect(screen.getByText('建议 17.5 kg · 连续两次没做到下限')).toBeInTheDocument()
    expect(screen.getByText('没有这个重量就用最近的一档')).toBeInTheDocument()
    expect((screen.getByLabelText('第 1 组重量（kg）') as HTMLInputElement).value).toBe('17.5')
    expect((screen.getByLabelText('第 1 组次数') as HTMLInputElement).value).toBe('7')
  })

  it('自重与计时动作不显示重量建议；无历史负重动作的选重提示只出现一次且为普通文字', async () => {
    const user = userEvent.setup()
    renderSession({
      initialChecks: { '1:0:0': true },
      initialLogs: {
        '俯卧撑（跪姿可退阶）': [{ date: LAST, week: 1, sets: [{ weightKg: null, reps: 12 }] }],
        平板支撑: [{ date: LAST, week: 1, sets: [{ weightKg: null, reps: 45 }] }],
      },
    })

    // 哑铃卧推无历史：选重提示为普通文字（非琥珀色卡片），且不与旧样式重复出现
    const hint = screen.getByText('选一个能标准做完、还剩 2–3 次余力的重量')
    expect(screen.getAllByText('选一个能标准做完、还剩 2–3 次余力的重量')).toHaveLength(1)
    expect(hint.className).toContain('text-muted-foreground')
    expect(hint.className).not.toContain('border-amber')

    // 自重：有历史也不显示重量建议与选重提示
    await user.click(screen.getAllByRole('button', { name: /俯卧撑/ })[0])
    expect(screen.queryByText(/建议 \d/)).not.toBeInTheDocument()
    expect(screen.queryByText('选一个能标准做完、还剩 2–3 次余力的重量')).not.toBeInTheDocument()

    // 计时：同样不显示
    await user.click(screen.getAllByRole('button', { name: /平板支撑/ })[0])
    expect(screen.queryByText(/建议 \d/)).not.toBeInTheDocument()
    expect(screen.queryByText('选一个能标准做完、还剩 2–3 次余力的重量')).not.toBeInTheDocument()
  })

  it('传入 feedbacks（上周偏累）时暂缓加重：达上限也只保持并给出理由', () => {
    renderSession({
      plan: { ...PLAN_5_ITEMS, week: 2 },
      initialChecks: { '2:0:0': true },
      initialFeedbacks: [
        {
          week: 1,
          date: '2026-12-20',
          completion: 90,
          difficulty: 5,
          soreness: [],
          sleep: '良好',
          diet: '达标',
          note: '',
        },
      ],
      initialLogs: maxedHistory,
    })

    expect(screen.getByText('建议 20 kg · 上周偏累，本周先稳住')).toBeInTheDocument()
    expect(screen.queryByText('没有这个重量就用最近的一档')).not.toBeInTheDocument()
    expect((screen.getByLabelText('第 1 组重量（kg）') as HTMLInputElement).value).toBe('20')
    expect((screen.getByLabelText('第 1 组次数') as HTMLInputElement).value).toBe('12')
  })
})

describe('TrainSession · 训练中换动作（任务 4）', () => {
  it('热身步骤不显示「换动作」；记组步骤替换后保留旧动作已记录组、提示用户并按新动作历史预填', async () => {
    const user = userEvent.setup()
    const { getLogs, getPlan } = renderSession({
      initialLogs: {
        哑铃上斜卧推: [{ date: LAST, week: 1, sets: [{ weightKg: 15, reps: 10 }] }],
      },
    })

    // 热身步骤不显示换动作
    expect(screen.queryByRole('button', { name: '换动作' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '完成这一项' }))

    // 哑铃卧推先记录 1 组
    expect(screen.getByRole('heading', { name: '哑铃卧推' })).toBeInTheDocument()
    await user.type(screen.getByLabelText('第 1 组重量（kg）'), '20')
    await user.type(screen.getByLabelText('第 1 组次数'), '10')
    await user.click(screen.getByRole('button', { name: '完成第 1 组' }))
    expect(screen.getByText('已完成 1 组')).toBeInTheDocument()

    // 打开换动作弹层并选择「哑铃上斜卧推」
    await user.click(screen.getByRole('button', { name: '换动作' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /哑铃上斜卧推/ }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '哑铃上斜卧推' })).toBeInTheDocument()
    expect(getPlan().days[0].exercises[1].name).toBe('哑铃上斜卧推')
    // 旧动作已记录组保留在 setLogs 下
    expect(getLogs()['哑铃卧推']).toEqual([
      { date: TODAY, week: 1, sets: [{ weightKg: 20, reps: 10 }] },
    ])
    // 明确提示旧动作已记录组已保留
    expect(
      await screen.findByText(/已替换为「哑铃上斜卧推」，「哑铃卧推」已记录的 1 组已保留/),
    ).toBeInTheDocument()
    // 按新动作自身历史预填第 1 组
    expect((screen.getByLabelText('第 1 组重量（kg）') as HTMLInputElement).value).toBe('15')
    expect((screen.getByLabelText('第 1 组次数') as HTMLInputElement).value).toBe('10')
  })
})

