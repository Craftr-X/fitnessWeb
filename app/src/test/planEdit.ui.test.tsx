import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import WeeklyPlan from '@/sections/WeeklyPlan'
import { Toaster } from '@/components/ui/sonner'
import type { ActivityMap, CheckMap, ExerciseLogMap, Profile, WeekPlan } from '@/types'

vi.mock('@/lib/celebrate', () => ({
  celebrateDayDone: vi.fn(),
  celebrateWeekDone: vi.fn(),
  burstAt: vi.fn(),
}))

const PROFILE: Profile = {
  name: '测试',
  heightCm: 175,
  onboarded: true,
  gender: 'male',
  age: 26,
  weightKg: 70,
  weightGoal: 'gain',
  experience: 'beginner',
  trainDaysPerWeek: 3,
  equipment: 'dumbbell',
  sport: 'badminton',
  sportHours: 2,
  injuries: [],
}

function makePlan(): WeekPlan {
  return {
    week: 1,
    startDate: '2026-12-21',
    adjustmentNote: '第 1 周基础计划',
    days: [
      {
        day: '周一',
        focus: '胸 + 三头',
        type: 'strength',
        exercises: [
          { name: '热身：开合跳 + 目标肌群动态拉伸', sets: '5 分钟' },
          { name: '哑铃卧推（地板/凳子）', sets: '3 组 × 8-12 次', loadType: 'weighted' },
          { name: '哑铃飞鸟', sets: '3 组 × 12-15 次', loadType: 'weighted' },
          { name: '胸部 + 三头静态拉伸', sets: '3 分钟' },
        ],
      },
      {
        day: '周二',
        focus: '休息 / 主动恢复',
        type: 'rest',
        exercises: [{ name: '散步或轻松骑车', sets: '20-30 分钟' }],
      },
      {
        day: '周三',
        focus: '背 + 二头',
        type: 'strength',
        exercises: [
          { name: '热身：开合跳 + 目标肌群动态拉伸', sets: '5 分钟' },
          { name: '单臂哑铃划船', sets: '3 组 × 10-12 次', loadType: 'weighted' },
        ],
      },
      {
        day: '周四',
        focus: '休息 / 主动恢复',
        type: 'rest',
        exercises: [{ name: '散步或轻松骑车', sets: '20-30 分钟' }],
      },
      {
        day: '周五',
        focus: '腿 + 臀',
        type: 'strength',
        exercises: [
          { name: '热身：开合跳 + 目标肌群动态拉伸', sets: '5 分钟' },
          { name: '哑铃高脚杯深蹲', sets: '3 组 × 10-12 次', loadType: 'weighted' },
        ],
      },
      {
        day: '周六',
        focus: '羽毛球日（2 小时）',
        type: 'sport',
        exercises: [
          { name: '动态热身', sets: '10 分钟' },
          { name: '羽毛球训练 / 对抗', sets: '2 小时' },
          { name: '赛后静态拉伸', sets: '10 分钟' },
        ],
      },
      {
        day: '周日',
        focus: '完全休息 + 本周复盘',
        type: 'rest',
        exercises: [
          { name: '充足睡眠', sets: '7-9 小时' },
          { name: '填写本周反馈 & 生成下周计划', sets: '在「每周反馈」页完成' },
        ],
      },
    ],
  }
}

function renderWeeklyPlan(opts: { initialPlan?: WeekPlan; initialChecks?: CheckMap } = {}) {
  let latestPlan = opts.initialPlan ?? makePlan()
  let latestChecks = opts.initialChecks ?? {}

  const Harness = () => {
    const [weekPlan, setWeekPlan] = useState<WeekPlan>(latestPlan)
    const [checks, setChecks] = useState<CheckMap>(latestChecks)
    const [, setActivity] = useState<ActivityMap>({})

    return (
      <>
        <WeeklyPlan
          weekPlan={weekPlan}
          setWeekPlan={(updater) => {
            setWeekPlan((prev) => {
              const next = typeof updater === 'function' ? updater(prev) : updater
              latestPlan = next
              return next
            })
          }}
          checks={checks}
          setChecks={(updater) => {
            setChecks((prev) => {
              const next = typeof updater === 'function' ? updater(prev) : updater
              latestChecks = next
              return next
            })
          }}
          setLogs={{} as ExerciseLogMap}
          feedbacks={[]}
          onGoFeedback={vi.fn()}
          profile={PROFILE}
          setActivity={setActivity}
          focusToken={1}
          focusDayIdx={0}
          onStartTrain={vi.fn()}
        />
        <Toaster />
      </>
    )
  }

  const utils = render(<Harness />)
  return {
    ...utils,
    getPlan: () => latestPlan,
    getChecks: () => latestChecks,
  }
}

function dayBody(di = 0): HTMLElement {
  return document.getElementById(`day-body-${di}`)!
}

describe('WeeklyPlan · 调整模式 UI 与交互', () => {
  it('力量日进入调整模式：主按钮变为「完成调整」，显示本周提示文案与可记组动作编辑控件', async () => {
    const user = userEvent.setup()
    renderWeeklyPlan()

    const body = dayBody(0)
    expect(within(body).getByRole('button', { name: '进入训练' })).toBeInTheDocument()
    await user.click(within(body).getByRole('button', { name: '调整这天' }))

    expect(within(body).getByRole('button', { name: '完成调整' })).toBeInTheDocument()
    expect(within(body).queryByRole('button', { name: '进入训练' })).not.toBeInTheDocument()
    expect(within(body).getByText('只改本周；沿用本周计划时会一起带走')).toBeInTheDocument()
    expect(within(body).getByRole('button', { name: '加动作' })).toBeInTheDocument()
    expect(within(body).getByRole('button', { name: '挪到…' })).toBeInTheDocument()

    // 可记组动作有加减组数与删除按钮，热身/拉伸无
    expect(within(body).getByRole('button', { name: '增加哑铃卧推（地板/凳子）组数' })).toBeInTheDocument()
    expect(within(body).getByRole('button', { name: '减少哑铃卧推（地板/凳子）组数' })).toBeInTheDocument()
    expect(within(body).getByRole('button', { name: '删除哑铃卧推（地板/凳子）' })).toBeInTheDocument()
    expect(within(body).queryByRole('button', { name: /删除热身/ })).not.toBeInTheDocument()
    expect(within(body).queryByRole('button', { name: /删除胸部/ })).not.toBeInTheDocument()
  })

  it('组数 − / + 限制在 1–6 组并保留次数区间', async () => {
    const user = userEvent.setup()
    const { getPlan } = renderWeeklyPlan()

    const body = dayBody(0)
    await user.click(within(body).getByRole('button', { name: '调整这天' }))

    const decBtn = within(body).getByRole('button', { name: '减少哑铃卧推（地板/凳子）组数' })
    const incBtn = within(body).getByRole('button', { name: '增加哑铃卧推（地板/凳子）组数' })

    // 3 -> 2 -> 1，1 时减号禁用
    await user.click(decBtn)
    await user.click(decBtn)
    expect(getPlan().days[0].exercises[1].sets).toBe('1 组 × 8-12 次')
    expect(decBtn).toBeDisabled()

    // 1 -> 6，6 时加号禁用
    for (let i = 0; i < 5; i += 1) {
      await user.click(incBtn)
    }
    expect(getPlan().days[0].exercises[1].sets).toBe('6 组 × 8-12 次')
    expect(incBtn).toBeDisabled()
  })

  it('删除动作：未打卡且 >1 个时经二次确认后删除并前移 checks；已打卡或仅剩 1 个时拒绝', async () => {
    const user = userEvent.setup()
    const { getPlan, getChecks } = renderWeeklyPlan({
      initialChecks: { '1:0:2': true, '1:0:3': true },
    })

    const body = dayBody(0)
    await user.click(within(body).getByRole('button', { name: '调整这天' }))

    // 已打卡的哑铃飞鸟点删 -> 拒绝且不弹确认框
    await user.click(within(body).getByRole('button', { name: '删除哑铃飞鸟' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(await screen.findByText('该动作已打卡，不能删除')).toBeInTheDocument()

    // 未打卡的哑铃卧推点删 -> 弹二次确认 -> 删除后飞鸟和拉伸 checks 前移
    await user.click(within(body).getByRole('button', { name: '删除哑铃卧推（地板/凳子）' }))
    const confirm = await screen.findByRole('alertdialog')
    await user.click(within(confirm).getByRole('button', { name: '确认删除' }))

    expect(getPlan().days[0].exercises.map((e) => e.name)).toEqual([
      '热身：开合跳 + 目标肌群动态拉伸',
      '哑铃飞鸟',
      '胸部 + 三头静态拉伸',
    ])
    expect(getChecks()).toEqual({ '1:0:1': true, '1:0:2': true })
  })

  it('加动作弹层：6 个肌群切换、含动作示范按钮且无嵌套 button，点选插入到拉伸之前', async () => {
    const user = userEvent.setup()
    const { getPlan } = renderWeeklyPlan()

    const body = dayBody(0)
    await user.click(within(body).getByRole('button', { name: '调整这天' }))
    await user.click(within(body).getByRole('button', { name: '加动作' }))

    const dialog = await screen.findByRole('dialog')
    for (const label of ['胸', '背', '肩', '手臂', '腿', '核心']) {
      expect(within(dialog).getByRole('button', { name: label })).toBeInTheDocument()
    }
    // 验证无 button 嵌套 button
    const nestedButtons = dialog.querySelectorAll('button button')
    expect(nestedButtons).toHaveLength(0)

    // 切到「背」并添加「单臂哑铃划船」（同时存在独立的动作示范按钮）
    await user.click(within(dialog).getByRole('button', { name: '背' }))
    expect(
      within(dialog).getByRole('button', { name: '查看 单臂哑铃划船 标准动作示范' }),
    ).toBeInTheDocument()
    const pickBtn = within(dialog).getByRole('button', { name: /^单臂哑铃划船/ })
    await user.click(pickBtn)

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(getPlan().days[0].exercises.map((e) => e.name)).toEqual([
      '热身：开合跳 + 目标肌群动态拉伸',
      '哑铃卧推（地板/凳子）',
      '哑铃飞鸟',
      '单臂哑铃划船',
      '胸部 + 三头静态拉伸',
    ])
  })

  it('挪到…弹层：可挪到周日复盘日（原位变普通休息日且不写 skippedDays）；已有打卡不可挪', async () => {
    const user = userEvent.setup()
    const { getPlan } = renderWeeklyPlan({ initialChecks: { '1:2:1': true } })

    const body = dayBody(0)
    await user.click(within(body).getByRole('button', { name: '调整这天' }))
    await user.click(within(body).getByRole('button', { name: '挪到…' }))

    const dialog = await screen.findByRole('dialog')
    // 周一（当前日）与周三（有打卡训练日）禁用
    expect(within(dialog).getByRole('button', { name: /周一/ })).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: /周三/ })).toBeDisabled()

    // 挪到周日
    await user.click(within(dialog).getByRole('button', { name: /周日/ }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(getPlan().days[0].type).toBe('rest')
    expect(getPlan().days[0].focus).toBe('休息 / 主动恢复')
    expect(getPlan().days[6].type).toBe('strength')
    expect(getPlan().days[6].focus).toBe('胸 + 三头')
    expect(getPlan().skippedDays).toBeUndefined()
  })

  it('专项运动日仅提供「挪到…」，不提供「调整这天」', async () => {
    const user = userEvent.setup()
    renderWeeklyPlan()

    // 展开周六（专项运动日）
    await user.click(document.querySelector('#fitup-day-5 button[aria-controls="day-body-5"]')!)
    const sportBody = dayBody(5)
    expect(within(sportBody).getByRole('button', { name: '挪到…' })).toBeInTheDocument()
    expect(within(sportBody).queryByRole('button', { name: '调整这天' })).not.toBeInTheDocument()
  })

  it('沿用本周计划会带走本周的加动作与改组数结果', async () => {
    const user = userEvent.setup()
    // 超过 50% 打卡才显示「沿用本周计划」按钮
    const { getPlan } = renderWeeklyPlan({
      initialChecks: {
        '1:0:0': true,
        '1:0:1': true,
        '1:0:2': true,
        '1:0:3': true,
        '1:2:0': true,
        '1:2:1': true,
        '1:4:0': true,
        '1:4:1': true,
      },
    })

    const body = dayBody(0)
    await user.click(within(body).getByRole('button', { name: '调整这天' }))
    await user.click(within(body).getByRole('button', { name: '增加哑铃卧推（地板/凳子）组数' }))

    // 加动作：切到「背」加入「单臂哑铃划船」
    await user.click(within(body).getByRole('button', { name: '加动作' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: '背' }))
    await user.click(within(dialog).getByRole('button', { name: /^单臂哑铃划船/ }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.click(within(body).getByRole('button', { name: '完成调整' }))

    // 确认窗口（4 秒后弹回「沿用本周计划」）由组件用真实 setTimeout 实现，高负载下
    // 两次点击间隔可能超窗导致偶发失败；这里把 4 秒窗口透传延长，消除用例对墙钟的依赖
    const realSetTimeout = globalThis.setTimeout.bind(globalThis)
    const setTimeoutSpy = vi
      .spyOn(globalThis, 'setTimeout')
      .mockImplementation(
        ((handler: TimerHandler, timeout?: number) =>
          realSetTimeout(handler, timeout === 4000 ? 3_600_000 : timeout)) as unknown as typeof setTimeout,
      )

    await user.click(screen.getByRole('button', { name: '沿用本周计划' }))
    await user.click(screen.getByRole('button', { name: '再点一次确认沿用' }))
    setTimeoutSpy.mockRestore()

    expect(getPlan().week).toBe(2)
    expect(getPlan().days[0].exercises[1].sets).toBe('4 组 × 8-12 次')
    // 加的动作也被带走，且仍插在末尾拉伸之前
    expect(getPlan().days[0].exercises.map((e) => e.name)).toEqual([
      '热身：开合跳 + 目标肌群动态拉伸',
      '哑铃卧推（地板/凳子）',
      '哑铃飞鸟',
      '单臂哑铃划船',
      '胸部 + 三头静态拉伸',
    ])
  }, 30_000) // 本用例交互步数多，放宽 vitest 默认 5 秒用例超时，避免全量并行高负载下偶发超时
})
