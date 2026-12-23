import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import TodayHero from '@/components/TodayHero'
import Overview from '@/sections/Overview'
import BodyData from '@/sections/BodyData'
import { checkKey, classifyTodayCard } from '@/lib/workout'
import type { CheckMap, ExerciseLogMap, Profile, WeekFeedback, WeekPlan } from '@/types'

const PROFILE: Profile = {
  name: '测试',
  heightCm: 175,
  onboarded: true,
  weightKg: 70,
  weightGoal: 'gain',
}

const makePlan = (overrides: Partial<WeekPlan> = {}): WeekPlan => ({
  week: 2,
  startDate: '2026-12-21',
  adjustmentNote: '',
  days: [
    {
      day: '周一',
      focus: '胸与三头',
      type: 'strength',
      exercises: [
        { name: '哑铃卧推', sets: '3 组 × 10 次' },
        { name: '俯卧撑', sets: '3 组 × 12 次' },
      ],
    },
    { day: '周二', focus: '休息', type: 'rest', exercises: [], tip: '补充睡眠与水分' },
    {
      day: '周三',
      focus: '背与二头',
      type: 'strength',
      exercises: [{ name: '哑铃划船', sets: '3 组 × 10 次' }],
    },
    { day: '周四', focus: '休息', type: 'rest', exercises: [] },
    {
      day: '周五',
      focus: '下肢',
      type: 'strength',
      exercises: [{ name: '深蹲', sets: '3 组 × 10 次' }],
    },
    { day: '周六', focus: '休息', type: 'rest', exercises: [] },
    { day: '周日', focus: '主动恢复', type: 'rest', exercises: [], tip: '轻度拉伸与复盘' },
  ],
  ...overrides,
})

describe('TodayHero · 6 态渲染与按钮规范', () => {
  it('future 态：显示「第 N 周从 M月d日 开始」与「查看计划」按钮', async () => {
    const user = userEvent.setup()
    const onGoPlan = vi.fn()
    const wp = makePlan({ week: 3, startDate: '2026-12-28' })
    const state = classifyTodayCard({
      weekPlan: wp,
      todayIdx: 0,
      today: '2026-12-27',
      checks: {},
      setLogs: {},
    })
    render(<TodayHero weekPlan={wp} state={state} onStartTrain={vi.fn()} onGoPlan={onGoPlan} />)
    expect(screen.getByText('第 3 周从 12月28日 开始')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /查看计划/ }))
    expect(onGoPlan).toHaveBeenCalledTimes(1)
  })

  it('done 态：展示汇总且仅提供次按钮「查看记录」，无实心主色按钮', async () => {
    const user = userEvent.setup()
    const onStartTrain = vi.fn()
    const wp = makePlan()
    const checks: CheckMap = {
      [checkKey(2, 0, 0)]: true,
      [checkKey(2, 0, 1)]: true,
    }
    const setLogs: ExerciseLogMap = {
      哑铃卧推: [{ date: '2026-12-21', week: 2, sets: [{ weightKg: 20, reps: 10 }] }],
    }
    const state = classifyTodayCard({
      weekPlan: wp,
      todayIdx: 0,
      today: '2026-12-21',
      checks,
      setLogs,
    })
    render(<TodayHero weekPlan={wp} state={state} onStartTrain={onStartTrain} onGoPlan={vi.fn()} />)
    expect(screen.getByText('今天练完了')).toBeInTheDocument()
    expect(screen.getByText('2/2')).toBeInTheDocument()
    expect(screen.getByText('1 组')).toBeInTheDocument()
    expect(screen.getByText('200 kg')).toBeInTheDocument()

    const btn = screen.getByRole('button', { name: '查看记录' })
    expect(btn).toHaveAttribute('data-variant', 'outline')
    expect(btn.className).not.toContain('bg-primary')
    await user.click(btn)
    expect(onStartTrain).toHaveBeenCalledWith(0)
  })

  it('done 态无负重容量时显示「—」且不含实心主按钮', () => {
    const wp = makePlan()
    const checks: CheckMap = {
      [checkKey(2, 0, 0)]: true,
      [checkKey(2, 0, 1)]: true,
    }
    const state = classifyTodayCard({
      weekPlan: wp,
      todayIdx: 0,
      today: '2026-12-21',
      checks,
      setLogs: {},
    })
    const { container } = render(
      <TodayHero weekPlan={wp} state={state} onStartTrain={vi.fn()} onGoPlan={vi.fn()} />,
    )
    expect(screen.getByText('—')).toBeInTheDocument()
    expect(container.querySelectorAll('[data-variant="default"]')).toHaveLength(0)
  })

  it('in_progress 态：标出已完成项与已记组数，点击「继续训练 x/y」进入当天训练', async () => {
    const user = userEvent.setup()
    const onStartTrain = vi.fn()
    const wp = makePlan()
    const checks: CheckMap = { [checkKey(2, 0, 0)]: true }
    const setLogs: ExerciseLogMap = {
      俯卧撑: [{ date: '2026-12-21', week: 2, sets: [{ weightKg: null, reps: 12 }] }],
    }
    const state = classifyTodayCard({
      weekPlan: wp,
      todayIdx: 0,
      today: '2026-12-21',
      checks,
      setLogs,
    })
    render(<TodayHero weekPlan={wp} state={state} onStartTrain={onStartTrain} onGoPlan={vi.fn()} />)
    expect(screen.getByText('已完成')).toBeInTheDocument()
    expect(screen.getByText('已记 1 组')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /继续训练 1\/2/ }))
    expect(onStartTrain).toHaveBeenCalledWith(0)
  })

  it('ready 态：列出动作与组次，点击「开始训练」进入当天训练', async () => {
    const user = userEvent.setup()
    const onStartTrain = vi.fn()
    const wp = makePlan()
    const state = classifyTodayCard({
      weekPlan: wp,
      todayIdx: 0,
      today: '2026-12-21',
      checks: {},
      setLogs: {},
    })
    render(<TodayHero weekPlan={wp} state={state} onStartTrain={onStartTrain} onGoPlan={vi.fn()} />)
    expect(screen.getByText('哑铃卧推')).toBeInTheDocument()
    expect(screen.getByText('3 组 × 10 次')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /开始训练/ }))
    expect(onStartTrain).toHaveBeenCalledWith(0)
  })

  it('first_week_rest 态：有课直接「现在就练第一课」跳下一节，全周无课退回「查看计划」', async () => {
    const user = userEvent.setup()
    const onStartTrain = vi.fn()
    const onGoPlan = vi.fn()
    const wp = makePlan({ week: 1 })
    const s1 = classifyTodayCard({
      weekPlan: wp,
      todayIdx: 1,
      today: '2026-12-22',
      checks: {},
      setLogs: {},
    })
    const { unmount } = render(
      <TodayHero weekPlan={wp} state={s1} onStartTrain={onStartTrain} onGoPlan={onGoPlan} />,
    )
    await user.click(screen.getByRole('button', { name: /现在就练第一课/ }))
    expect(onStartTrain).toHaveBeenCalledWith(2)
    unmount()

    const allRest = makePlan({
      week: 1,
      days: makePlan().days.map((d) => ({ ...d, type: 'rest', exercises: [] })),
    })
    const s2 = classifyTodayCard({
      weekPlan: allRest,
      todayIdx: 1,
      today: '2026-12-22',
      checks: {},
      setLogs: {},
    })
    render(<TodayHero weekPlan={allRest} state={s2} onStartTrain={onStartTrain} onGoPlan={onGoPlan} />)
    await user.click(screen.getByRole('button', { name: /查看计划/ }))
    expect(onGoPlan).toHaveBeenCalledTimes(1)
  })

  it('rest 态：展示恢复建议，「提前练」为链接按钮跳转下一节未完成课', async () => {
    const user = userEvent.setup()
    const onStartTrain = vi.fn()
    const wp = makePlan()
    const state = classifyTodayCard({
      weekPlan: wp,
      todayIdx: 1,
      today: '2026-12-22',
      checks: {},
      setLogs: {},
    })
    render(<TodayHero weekPlan={wp} state={state} onStartTrain={onStartTrain} onGoPlan={vi.fn()} />)
    expect(screen.getByText('补充睡眠与水分')).toBeInTheDocument()
    const btn = screen.getByRole('button', { name: '提前练' })
    expect(btn).toHaveAttribute('data-variant', 'link')
    expect(btn.className).not.toContain('bg-primary')
    await user.click(btn)
    expect(onStartTrain).toHaveBeenCalledWith(2)
  })

  it('rest 态带恢复动作时展示恢复列表；全周练完显示「本周的课都练完了」且无实心主按钮', () => {
    const wp = makePlan({
      days: makePlan().days.map((d, i) =>
        i === 6 ? { ...d, exercises: [{ name: '泡沫轴放松', sets: '10 分钟' }] } : d,
      ),
    })
    const allDone: CheckMap = {
      [checkKey(2, 0, 0)]: true,
      [checkKey(2, 0, 1)]: true,
      [checkKey(2, 2, 0)]: true,
      [checkKey(2, 4, 0)]: true,
    }
    const state = classifyTodayCard({
      weekPlan: wp,
      todayIdx: 6,
      today: '2026-12-27',
      checks: allDone,
      setLogs: {},
    })
    const { container } = render(
      <TodayHero weekPlan={wp} state={state} onStartTrain={vi.fn()} onGoPlan={vi.fn()} />,
    )
    expect(screen.getByText('泡沫轴放松')).toBeInTheDocument()
    expect(screen.getByText('本周的课都练完了')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '提前练' })).not.toBeInTheDocument()
    expect(container.querySelectorAll('[data-variant="default"]')).toHaveLength(0)
  })
})

describe('Overview · 7 天条、体重唯一性、反馈入口与互动入口', () => {
  it('7 天状态条标记今天与已完成日，点击任意天触发 onFocusPlanDay', async () => {
    const user = userEvent.setup()
    const onFocusPlanDay = vi.fn()
    const wp = makePlan()
    render(
      <Overview
        profile={PROFILE}
        weekPlan={wp}
        weights={[]}
        checks={{ [checkKey(2, 2, 0)]: true }}
        feedbacks={[]}
        setLogs={{}}
        todayIdx={0}
        today="2026-12-21"
        onFocusPlanDay={onFocusPlanDay}
      />,
    )

    expect(screen.getByRole('button', { name: /周一.*今天/ })).toHaveAttribute('aria-current', 'date')
    const wedBtn = screen.getByRole('button', { name: /周三 已完成/ })
    await user.click(wedBtn)
    expect(onFocusPlanDay).toHaveBeenCalledWith(2)
  })

  it('体重在今日页只出现一次：weights 为空不回退展示 profile.weightKg，蛋白质目标仍按回退计算且不露体重', async () => {
    const user = userEvent.setup()
    const onLogWeight = vi.fn()
    const onOpenNutrition = vi.fn()
    const onOpenRebuild = vi.fn()
    const wp = makePlan()

    const { rerender } = render(
      <Overview
        profile={{ ...PROFILE, weightGoal: undefined }}
        weekPlan={wp}
        weights={[]}
        checks={{}}
        feedbacks={[]}
        setLogs={{}}
        todayIdx={0}
        today="2026-12-21"
        onLogWeight={onLogWeight}
        onOpenNutrition={onOpenNutrition}
        onOpenRebuild={onOpenRebuild}
      />,
    )

    expect(screen.getByText('暂无体重记录')).toBeInTheDocument()
    expect(screen.queryByText(/70(\.00)?\s*kg/)).not.toBeInTheDocument()
    // 70kg * 1.6..2.0 = 112-140 g
    expect(screen.getByText('112–140 g')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '记一笔' }))
    expect(onLogWeight).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: /每日蛋白质目标/ }))
    expect(onOpenNutrition).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: /还没设置训练目标/ }))
    expect(onOpenRebuild).toHaveBeenCalledTimes(1)

    rerender(
      <Overview
        profile={PROFILE}
        weekPlan={wp}
        weights={[
          { date: '2026-12-20', weight: 71.0 },
          { date: '2026-12-21', weight: 71.5 },
        ]}
        checks={{}}
        feedbacks={[]}
        setLogs={{}}
        todayIdx={0}
        today="2026-12-21"
      />,
    )
    expect(screen.getAllByText(/71\.50/)).toHaveLength(1)
  })

  it('反馈入口：下周计划隐藏反馈；周日第 1 周零打卡用低调入口；周日第 2 周按填报状态区分', () => {
    const futurePlan = makePlan({ week: 2, startDate: '2026-12-28' })
    const { rerender } = render(
      <Overview
        profile={PROFILE}
        weekPlan={futurePlan}
        weights={[]}
        checks={{}}
        feedbacks={[]}
        setLogs={{}}
        todayIdx={6}
        today="2026-12-27"
        onOpenFeedback={vi.fn()}
      />,
    )
    expect(screen.queryByRole('button', { name: /本周反馈/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /今天/ })).not.toBeInTheDocument()

    const w1 = makePlan({ week: 1 })
    rerender(
      <Overview
        profile={PROFILE}
        weekPlan={w1}
        weights={[]}
        checks={{}}
        feedbacks={[]}
        setLogs={{}}
        todayIdx={6}
        today="2026-12-27"
        onOpenFeedback={vi.fn()}
      />,
    )
    expect(screen.queryByText('第 1 周反馈')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '填写本周反馈' })).toBeInTheDocument()

    const w2 = makePlan({ week: 2, cycleId: 'c2' })
    const fb: WeekFeedback = {
      week: 2,
      cycleId: 'c2',
      date: '2026-12-27',
      completion: 85,
      difficulty: 3,
      soreness: [],
      sleep: '良好',
      diet: '达标',
      note: '',
    }
    rerender(
      <Overview
        profile={PROFILE}
        weekPlan={w2}
        weights={[]}
        checks={{}}
        feedbacks={[fb]}
        setLogs={{}}
        todayIdx={6}
        today="2026-12-27"
        onOpenFeedback={vi.fn()}
      />,
    )
    expect(screen.getByText('第 2 周反馈')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '本周反馈已填 · 修改' })).toBeInTheDocument()
  })

  it('布局关键类：1440 为 lg:grid-cols-12（7/12 + 5/12），7 天条等分无横向滚动，每屏最多一个实心主色按钮', () => {
    const sundayTrainPlan = makePlan({
      week: 2,
      days: makePlan().days.map((d, i) =>
        i === 6
          ? {
              day: '周日',
              focus: '核心巩固',
              type: 'strength',
              exercises: [{ name: '平板支撑', sets: '3 组 × 45 秒' }],
            }
          : d,
      ),
    })

    // 1. 周日有课未完成：TodayHero 主按钮「开始训练」，周日反馈卡为次按钮（outline）
    const { container, rerender } = render(
      <Overview
        profile={PROFILE}
        weekPlan={sundayTrainPlan}
        weights={[]}
        checks={{ [checkKey(2, 0, 0)]: true }}
        feedbacks={[]}
        setLogs={{}}
        todayIdx={6}
        today="2026-12-27"
        onOpenFeedback={vi.fn()}
      />,
    )
    const grid = container.firstElementChild!
    expect(grid.className).toContain('lg:grid-cols-12')
    expect(grid.children[0].className).toContain('lg:col-span-7')
    expect(grid.children[1].className).toContain('lg:col-span-5')

    const stripGrid = screen.getByRole('button', { name: /周一/ }).parentElement!
    expect(stripGrid.className).toContain('grid-cols-7')
    expect(stripGrid.className).not.toContain('overflow-x-auto')
    expect(screen.getByRole('button', { name: /周一 进行中/ }).className).toContain('min-h-11')
    expect(screen.getByRole('button', { name: /周二 休息/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /周三 待练/ })).toBeInTheDocument()

    expect(screen.getByRole('button', { name: /开始训练/ })).toHaveAttribute('data-variant', 'default')
    expect(screen.getByRole('button', { name: '填写本周反馈' })).toHaveAttribute('data-variant', 'outline')
    expect(container.querySelectorAll('[data-variant="default"]')).toHaveLength(1)

    // 2. 周日有课已完成：TodayHero 仅次按钮「查看记录」，周日反馈卡为主按钮（default）
    rerender(
      <Overview
        profile={PROFILE}
        weekPlan={sundayTrainPlan}
        weights={[]}
        checks={{ [checkKey(2, 6, 0)]: true }}
        feedbacks={[]}
        setLogs={{}}
        todayIdx={6}
        today="2026-12-27"
        onOpenFeedback={vi.fn()}
      />,
    )
    expect(screen.getByRole('button', { name: '查看记录' })).toHaveAttribute('data-variant', 'outline')
    expect(screen.getByRole('button', { name: '填写本周反馈' })).toHaveAttribute('data-variant', 'default')
    expect(container.querySelectorAll('[data-variant="default"]')).toHaveLength(1)
  })
})

describe('BodyData · 周对比卡与体重聚焦', () => {
  it('传入 weekPlan 与 checks 时在顶部渲染本周 vs 上周，且 focusWeightToken 递增聚焦 #bd-weight', () => {
    const wp = makePlan()
    const { rerender } = render(
      <BodyData
        weights={[]}
        setWeights={vi.fn()}
        heightCm={175}
        activity={{}}
        feedbacks={[]}
        weekPlan={wp}
        checks={{}}
        focusWeightToken={0}
      />,
    )
    expect(screen.getByText('本周 vs 上周')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /填写本周反馈/ })).not.toBeInTheDocument()

    rerender(
      <BodyData
        weights={[]}
        setWeights={vi.fn()}
        heightCm={175}
        activity={{}}
        feedbacks={[]}
        weekPlan={wp}
        checks={{}}
        focusWeightToken={1}
      />,
    )
    expect(document.activeElement?.id).toBe('bd-weight')
  })
})
