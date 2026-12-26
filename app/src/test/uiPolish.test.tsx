import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it, expect } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import Overview from '@/sections/Overview'
import TodayHero from '@/components/TodayHero'
import WeekCompareCard from '@/components/WeekCompareCard'
import BodyData from '@/sections/BodyData'
import ExerciseDemoButton from '@/components/ExerciseDemoButton'
import { pickVideoPoster } from '@/lib/demos'
import { buildWeekPlanFromProfile } from '@/lib/planEngine'
import { classifyTodayCard } from '@/lib/workout'
import type { DemoInfo } from '@/lib/demos'
import type { Profile } from '@/types'

/**
 * T8 页面整洁与体验打磨的回归测试：
 * 折叠行为、数字去重、读写性约定、空态文案、弱网首帧。
 * 详见 docs/2026-11-10-t8-ui-polish-plan.md §2 / §3。
 */
const PROFILE: Profile = {
  name: '我',
  heightCm: 178,
  onboarded: true,
  gender: 'male',
  age: 25,
  weightKg: 72.4,
  weightGoal: 'gain',
  experience: 'beginner',
  trainDaysPerWeek: 3,
  equipment: 'dumbbell',
  sport: 'badminton',
  sportHours: 2,
  injuries: [],
}

const WEEK_PLAN = buildWeekPlanFromProfile(PROFILE, 1, null, '2026-11-02')

function renderOverview() {
  return render(
    <Overview
      profile={PROFILE}
      weekPlan={WEEK_PLAN}
      weights={[{ date: '2026-11-02', weight: 72.4 }]}
      checks={{}}
      feedbacks={[]}
      setLogs={{}}
      todayIdx={0}
      today="2026-11-02"
      onStartTrain={() => {}}
      onGoPlan={() => {}}
      onFocusPlanDay={() => {}}
      onLogWeight={() => {}}
      onOpenRebuild={() => {}}
      onOpenFeedback={() => {}}
      onOpenNutrition={() => {}}
    />,
  )
}

describe('今日页精简要素', () => {
  it('展示 7 天状态条、一行最近体重与一行蛋白质目标，不再渲染旧 5 条提醒与 #key-tips', () => {
    const { container } = renderOverview()
    expect(container.querySelector('#key-tips')).toBeNull()
    expect(screen.queryByRole('button', { name: /查看全部/ })).not.toBeInTheDocument()
    for (const d of ['周一', '周二', '周三', '周四', '周五', '周六', '周日']) {
      expect(screen.getByRole('button', { name: new RegExp(`^${d}`) })).toBeInTheDocument()
    }
    expect(screen.getByText('最近体重')).toBeInTheDocument()
    expect(screen.getByText('72.40 kg')).toBeInTheDocument()
    expect(screen.getByText('每日蛋白质目标')).toBeInTheDocument()
  })
})

describe('完成度数字去重与本周 vs 上周迁移', () => {
  it('Overview 不再出现「已打卡 x / y」与旧周对比卡，但保留反馈入口', () => {
    renderOverview()
    expect(screen.queryByText(/已打卡/)).not.toBeInTheDocument()
    expect(screen.queryByText('本周 vs 上周')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /填写本周反馈/ })).toBeInTheDocument()
  })

  it('WeekCompareCard 渲染三行对比且无「已打卡」「周进度」与反馈按钮', () => {
    render(
      <WeekCompareCard
        weekPlan={WEEK_PLAN}
        checks={{}}
        feedbacks={[]}
        weights={[{ date: '2026-11-02', weight: 72.4 }]}
        activity={{}}
      />,
    )
    expect(screen.getByText('本周 vs 上周')).toBeInTheDocument()
    expect(screen.queryByText(/周进度/)).not.toBeInTheDocument()
    expect(screen.queryByText(/已打卡/)).not.toBeInTheDocument()
    expect(screen.getByText('完成度')).toBeInTheDocument()
    expect(screen.getByText('训练天数')).toBeInTheDocument()
    expect(screen.getByText('体重', { exact: true })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /填写本周反馈/ })).not.toBeInTheDocument()
  })
})

describe('今日课卡去环去周数与休息日区分', () => {
  it('新 TodayHero 不再包含进度环和「计划周数」', () => {
    const state = classifyTodayCard({
      weekPlan: WEEK_PLAN,
      todayIdx: 0,
      today: '2026-11-02',
      checks: {},
      setLogs: {},
    })
    const { container } = render(
      <TodayHero weekPlan={WEEK_PLAN} state={state} onStartTrain={() => {}} onGoPlan={() => {}} />,
    )
    expect(container.querySelector('svg circle')).toBeNull()
    expect(screen.queryByText('计划周数')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /开始训练/ })).toBeInTheDocument()
  })

  it('第 1 周零打卡休息日展示「现在就练第一课」，普通休息日仅展示「提前练」文字按钮', () => {
    const restDayIdx = WEEK_PLAN.days.findIndex((d) => d.type === 'rest')
    const w1State = classifyTodayCard({
      weekPlan: WEEK_PLAN,
      todayIdx: restDayIdx,
      today: '2026-11-02',
      checks: {},
      setLogs: {},
    })
    const { unmount } = render(
      <TodayHero weekPlan={WEEK_PLAN} state={w1State} onStartTrain={() => {}} onGoPlan={() => {}} />,
    )
    expect(screen.getByRole('button', { name: /现在就练第一课/ })).toBeInTheDocument()
    unmount()

    const week2 = { ...WEEK_PLAN, week: 2 }
    const w2State = classifyTodayCard({
      weekPlan: week2,
      todayIdx: restDayIdx,
      today: '2026-11-02',
      checks: {},
      setLogs: {},
    })
    render(<TodayHero weekPlan={week2} state={w2State} onStartTrain={() => {}} onGoPlan={() => {}} />)
    expect(screen.getByRole('button', { name: '提前练' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /现在就练第一课/ })).not.toBeInTheDocument()
  })
})

describe('数据页空态说明', () => {
  const renderBodyData = (weights: { date: string; weight: number }[]) =>
    render(
      <BodyData
        weights={weights}
        setWeights={() => {}}
        heightCm={178}
        activity={{}}
        feedbacks={[]}
      />,
    )

  it('无记录时四个统计块都有说明文案，不再是孤立「—」', () => {
    renderBodyData([])
    expect(screen.getByText('还没有体重记录')).toBeInTheDocument()
    expect(screen.getByText('记录体脂后显示')).toBeInTheDocument()
    expect(screen.getByText('满 7 天后显示')).toBeInTheDocument()
    expect(screen.getByText('填体重后自动计算')).toBeInTheDocument()
    expect(screen.getByText('BMI（自动计算）')).toBeInTheDocument()
  })

  it('有记录时说明让位给正常标签', () => {
    renderBodyData([{ date: '2026-11-02', weight: 72.4 }])
    expect(screen.getByText('当前 BMI')).toBeInTheDocument()
    expect(screen.queryByText('填体重后自动计算')).not.toBeInTheDocument()
  })
})

const DEMO: DemoInfo = {
  level: '初级',
  front: [
    { type: 'video', url: 'https://example.com/front.mp4' },
    { type: 'img', url: 'https://example.com/front.jpg' },
  ],
  side: [{ type: 'img', url: 'https://example.com/side.jpg' }],
  steps: ['双手撑地，缓慢下放'],
}

describe('动作示范首帧', () => {
  it('复用同组备用静态图作为 poster', () => {
    expect(pickVideoPoster(DEMO.front)).toBe('https://example.com/front.jpg')
  })

  it('没有静态图源时返回 undefined，交给 CSS 占位', () => {
    expect(pickVideoPoster([{ type: 'video', url: 'https://example.com/a.mp4' }])).toBeUndefined()
  })

  it('弹层里的 video 带上 poster 属性', () => {
    const { container } = render(<ExerciseDemoButton exerciseName="俯卧撑" demo={DEMO} />)
    fireEvent.click(container.querySelector('button')!)
    const video = document.querySelector('video')
    expect(video).not.toBeNull()
    expect(video?.getAttribute('poster')).toBe('https://example.com/front.jpg')
  })
})

describe('可读性约定（防止低对比度类名回流）', () => {
  const files = [
    'src/components/TodayHero.tsx',
    'src/components/WeekCompareCard.tsx',
    'src/components/TransformationDialog.tsx',
    'src/components/RestTimer.tsx',
    'src/components/ExerciseDemoButton.tsx',
    'src/components/ReplaceExerciseDialog.tsx',
    'src/components/AddExerciseDialog.tsx',
    'src/components/MoveDayDialog.tsx',
    'src/components/TrainWeekdaysPicker.tsx',
    'src/sections/Overview.tsx',
    'src/sections/BodyData.tsx',
    'src/sections/WeeklyPlan.tsx',
    'src/sections/TrainSession.tsx',
  ]
  const sourceOf = (f: string) => readFileSync(resolve(process.cwd(), f), 'utf-8')

  it('不再有 10/11px 的小字', () => {
    for (const f of files) expect(sourceOf(f)).not.toMatch(/text-\[(10|11)px\]/)
  })

  it('深色卡片文字不再二次降透明度', () => {
    for (const f of files) expect(sourceOf(f)).not.toMatch(/text-white\/(40|50|60|70|75|80)\b/)
  })

  it('次要文字不再在 muted 上再降透明度', () => {
    for (const f of files) expect(sourceOf(f)).not.toMatch(/text-muted-foreground\/(60|70)\b/)
  })
})
