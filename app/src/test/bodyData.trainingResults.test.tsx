import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { format, subDays } from 'date-fns'
import BodyData from '@/sections/BodyData'
import { buildWeekPlanFromProfile, currentMonday } from '@/lib/planEngine'
import type { ActivityMap, ExerciseLogMap, Profile } from '@/types'

const PROFILE: Profile = {
  name: '测试',
  heightCm: 175,
  onboarded: true,
  gender: 'male',
  age: 26,
  weightKg: 72,
  weightGoal: 'gain',
  experience: 'beginner',
  trainDaysPerWeek: 3,
  equipment: 'dumbbell',
  sport: 'none',
  sportHours: 0,
  injuries: [],
}

const iso = (daysAgo: number) => format(subDays(new Date(), daysAgo), 'yyyy-MM-dd')

/** 找到指定 YYYY-MM-DD 在日历中的日期按钮（CalendarDayButton 使用 toLocaleDateString()） */
function calendarDayButton(container: HTMLElement, dateStr: string) {
  const localLabel = new Date(`${dateStr}T00:00:00`).toLocaleDateString()
  const btn = container.querySelector(`button[data-day="${localLabel}"]`)
  expect(btn, `日历中应存在日期按钮 ${dateStr}`).not.toBeNull()
  return btn as HTMLButtonElement
}

describe('BodyData · 力量变化卡', () => {
  it('标题旁标注最近 30 次记录，无合格记录时显示空态文案', () => {
    render(
      <BodyData
        weights={[]}
        setWeights={() => {}}
        heightCm={175}
        activity={{}}
        feedbacks={[]}
        setLogs={{
          哑铃卧推: [{ date: iso(1), week: 1, sets: [{ weightKg: 20, reps: 10 }] }],
        }}
      />,
    )

    expect(screen.getByText('力量变化')).toBeInTheDocument()
    expect(screen.getByText('按每个动作最近 30 次记录')).toBeInTheDocument()
    expect(screen.getByText('同一动作记满 2 次后显示')).toBeInTheDocument()
  })

  it('最多展示 5 项；上升绿色、持平与下降用普通文字色', () => {
    const setLogs: ExerciseLogMap = {
      哑铃卧推: [
        { date: iso(10), week: 1, sets: [{ weightKg: 20, reps: 10 }] },
        { date: iso(1), week: 2, sets: [{ weightKg: 24, reps: 10 }] },
      ],
      单臂哑铃划船: [
        { date: iso(10), week: 1, sets: [{ weightKg: 18, reps: 10 }] },
        { date: iso(2), week: 2, sets: [{ weightKg: 16, reps: 10 }] },
      ],
      高脚杯深蹲: [
        { date: iso(10), week: 1, sets: [{ weightKg: 24, reps: 10 }] },
        { date: iso(3), week: 2, sets: [{ weightKg: 24, reps: 10 }] },
      ],
      哑铃肩推: [
        { date: iso(10), week: 1, sets: [{ weightKg: 10, reps: 10 }] },
        { date: iso(4), week: 2, sets: [{ weightKg: 12, reps: 10 }] },
      ],
      哑铃飞鸟: [
        { date: iso(10), week: 1, sets: [{ weightKg: 8, reps: 12 }] },
        { date: iso(5), week: 2, sets: [{ weightKg: 10, reps: 12 }] },
      ],
      二头弯举: [
        { date: iso(10), week: 1, sets: [{ weightKg: 8, reps: 12 }] },
        { date: iso(6), week: 2, sets: [{ weightKg: 10, reps: 12 }] },
      ],
    }

    render(
      <BodyData
        weights={[]}
        setWeights={() => {}}
        heightCm={175}
        activity={{}}
        feedbacks={[]}
        setLogs={setLogs}
      />,
    )

    expect(screen.getByText('20 → 24 kg')).toBeInTheDocument()
    const upEl = screen.getByText('+4 kg')
    expect(upEl.className).toContain('text-emerald-600')

    const downEl = screen.getByText('-2 kg')
    expect(downEl.className).not.toContain('text-emerald-600')
    expect(downEl.className).not.toContain('text-red-')

    const flatEl = screen.getByText('持平')
    expect(flatEl.className).not.toContain('text-emerald-600')

    expect(screen.queryByText('二头弯举')).not.toBeInTheDocument()
  })
})

describe('BodyData · 训练日历单日明细与交互', () => {
  it('默认选中最近训练日并渲染三态明细；再点已选日不取消；翻月不改变选中日', async () => {
    const user = userEvent.setup()
    const now = new Date()
    const year = now.getFullYear()
    const month = now.getMonth()
    const pad = (n: number) => String(n).padStart(2, '0')

    // 保证日期都在当前月且 <= 今天（若今天是 1/2/3 号，改用上月并在同月翻月）
    const safeDay = now.getDate() >= 4 ? 0 : -1
    const baseMonthDate = new Date(year, month + safeDay, 1)
    const bY = baseMonthDate.getFullYear()
    const bM = baseMonthDate.getMonth() + 1
    const day1 = `${bY}-${pad(bM)}-01`
    const day2 = `${bY}-${pad(bM)}-02`
    const day3 = `${bY}-${pad(bM)}-03`

    const setLogs: ExerciseLogMap = {
      哑铃卧推: [{ date: day3, week: 1, sets: [{ weightKg: 20, reps: 10 }] }],
      '俯卧撑（跪姿可退阶）': [{ date: day3, week: 1, sets: [{ weightKg: null, reps: 10 }] }],
      平板支撑: [{ date: day3, week: 1, sets: [{ weightKg: null, reps: 45 }] }],
    }
    const activity: ActivityMap = {
      [day2]: 3, // 仅打卡无组数
    }

    const { container } = render(
      <BodyData
        weights={[]}
        setWeights={() => {}}
        heightCm={175}
        activity={activity}
        feedbacks={[]}
        setLogs={setLogs}
      />,
    )

    // 默认选中 day3（最近训练日），显示三种组数格式
    expect(screen.getByText('20kg×10')).toBeInTheDocument()
    expect(screen.getByText('10 次')).toBeInTheDocument()
    expect(screen.getByText('45 秒')).toBeInTheDocument()
    expect(calendarDayButton(container, day3)).toHaveAttribute('data-selected-single', 'true')

    // 再次点击已选中日期不取消选中
    await user.click(calendarDayButton(container, day3))
    expect(calendarDayButton(container, day3)).toHaveAttribute('data-selected-single', 'true')
    expect(screen.getByText('20kg×10')).toBeInTheDocument()

    // 翻月（点上一月按钮）不改变选中日与明细
    const prevBtn = container.querySelector('.rdp-button_previous') as HTMLButtonElement
    expect(prevBtn).not.toBeNull()
    await user.click(prevBtn)
    expect(screen.getByText('20kg×10')).toBeInTheDocument()

    // 翻回当月，点仅打卡日 day2
    const nextBtn = container.querySelector('.rdp-button_next') as HTMLButtonElement
    await user.click(nextBtn)
    await user.click(calendarDayButton(container, day2))
    expect(screen.getByText('完成 3 项，没有记录组数')).toBeInTheDocument()

    // 点空白日 day1
    await user.click(calendarDayButton(container, day1))
    expect(screen.getByText('这天没有训练记录')).toBeInTheDocument()
  })

  it('仅 setLogs 无 activity 的日期也标为训练日并计入本月统计', () => {
    const todayStr = format(new Date(), 'yyyy-MM-dd')
    const { container } = render(
      <BodyData
        weights={[]}
        setWeights={() => {}}
        heightCm={175}
        activity={{}}
        feedbacks={[]}
        setLogs={{
          哑铃卧推: [{ date: todayStr, week: 1, sets: [{ weightKg: 20, reps: 10 }] }],
        }}
      />,
    )

    expect(screen.getByText(/本月训练 1 天/)).toBeInTheDocument()
    const cell = calendarDayButton(container, todayStr).closest('td')!
    expect(cell.className).toContain('bg-teal-500')
  })

  it('空数据时默认选中今天并显示空白日提示，支持不传 setLogs 兼容旧调用', () => {
    render(
      <BodyData
        weights={[]}
        setWeights={() => {}}
        heightCm={175}
        activity={{}}
        feedbacks={[]}
      />,
    )

    expect(screen.getByText('这天没有训练记录')).toBeInTheDocument()
    expect(screen.getByText('同一动作记满 2 次后显示')).toBeInTheDocument()
  })

  it('桌面端使用 lg:grid-cols-12 两栏加底部横跨布局，且卡片顺序符合 390/1440 方案', () => {
    const plan = buildWeekPlanFromProfile(PROFILE, 1, null, currentMonday())
    const { container } = render(
      <BodyData
        weights={[{ date: iso(1), weight: 72 }]}
        setWeights={vi.fn()}
        heightCm={175}
        activity={{}}
        feedbacks={[]}
        weekPlan={plan}
        checks={{}}
        setLogs={{}}
      />,
    )

    const grid = container.firstElementChild as HTMLElement
    expect(grid.className).toContain('lg:grid-cols-12')
    const children = Array.from(grid.children) as HTMLElement[]
    expect(children).toHaveLength(3)
    expect(children[0].className).toContain('lg:col-span-6')
    expect(children[1].className).toContain('lg:col-span-6')
    expect(children[2].className).toContain('lg:col-span-12')

    // 左列：本周对比 -> 力量变化 -> 训练日历
    expect(within(children[0]).getByText('本周 vs 上周')).toBeInTheDocument()
    expect(within(children[0]).getByText('力量变化')).toBeInTheDocument()
    expect(within(children[0]).getByText('训练日历')).toBeInTheDocument()

    // 右列：体重录入 -> 趋势
    expect(within(children[1]).getByText('记录身体数据')).toBeInTheDocument()
    expect(within(children[1]).getByText('趋势')).toBeInTheDocument()

    // 底部跨栏：历史记录
    expect(within(children[2]).getByText('历史记录')).toBeInTheDocument()
  })
})
