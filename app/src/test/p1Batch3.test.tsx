import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createRef } from 'react'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import Auth from '@/pages/Auth'
import Onboarding from '@/pages/Onboarding'
import Nutrition from '@/sections/Nutrition'
import BodyData from '@/sections/BodyData'
import Feedback from '@/sections/Feedback'
import WeeklyPlan from '@/sections/WeeklyPlan'
import TodayHero from '@/components/TodayHero'
import { classifyTodayCard } from '@/lib/workout'
import { RestTimer, type RestTimerHandle } from '@/components/RestTimer'
import SettingsDialog from '@/components/SettingsDialog'
import { buildWeekPlanFromProfile, currentMonday } from '@/lib/planEngine'
import type { ExerciseLogMap, Profile } from '@/types'

const PROFILE: Profile = {
  name: '测试',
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

describe('P1-4 · Tailwind v3.4 语法、OTP 边框与日历双圆点', () => {
  it('index.css 使用 ::before/::after 分离称重与反馈圆点且不包含旧版高冲突组合', () => {
    const css = readFileSync(resolve(__dirname, '../index.css'), 'utf8')
    expect(css).toContain('.rdp-dot-weigh::before')
    expect(css).toContain('.rdp-dot-feedback::after')
    expect(css).not.toContain('.rdp-dot-weigh::after')
    expect(css).toContain('--primary: 173 82% 26%;')
  })

  it('关键 UI 组件不含 Tailwind v4 失效类名', () => {
    const files = [
      '../components/ui/input.tsx',
      '../components/ui/textarea.tsx',
      '../components/ui/dialog.tsx',
      '../components/ui/calendar.tsx',
      '../components/ui/toggle-group.tsx',
      '../components/ui/input-otp.tsx',
      '../sections/WeeklyPlan.tsx',
      '../components/ExerciseDemoButton.tsx',
      '../components/ReplaceExerciseDialog.tsx',
      '../components/AddExerciseDialog.tsx',
      '../components/MoveDayDialog.tsx',
      '../pages/Home.tsx',
      '../components/AppSplash.tsx',
    ]
    const invalidPatterns = [
      /aria-invalid:/,
      /\boutline-hidden\b/,
      /\bhas-focus:/,
      /\bfield-sizing-content\b/,
      /\bh-4\.5\b/,
      /\bw-4\.5\b/,
      /bg-emerald-400\/8\b/,
      /gap-\[--spacing/,
    ]
    for (const rel of files) {
      const content = readFileSync(resolve(__dirname, rel), 'utf8')
      for (const re of invalidPatterns) {
        expect(content, `${rel} 不应包含 ${re}`).not.toMatch(re)
      }
    }
  })

  it('Onboarding 器械标签含键盘聚焦轮廓样式', async () => {
    const user = userEvent.setup()
    render(<Onboarding onComplete={() => {}} />)
    await user.click(screen.getByRole('button', { name: '下一步' }))
    const label = screen.getByText('无器械').closest('label')!
    expect(label.className).toContain('has-[:focus-visible]:ring-2')
  })

  it('Auth 非法邮箱触发 aria-invalid="true" 属性以配合 Tailwind v3.4 aria-[invalid=true]: 规则', async () => {
    const user = userEvent.setup()
    render(<Auth sendOtp={vi.fn()} verifyOtp={vi.fn()} />)
    const input = screen.getByPlaceholderText('you@example.com')
    await user.type(input, 'bad-email')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input.className).toContain('aria-[invalid=true]:border-destructive')
  })
})

describe('P1-5 · 移动端防溢出、表格卡片化与网格对齐', () => {
  it('Nutrition 食物速查表允许换行而不使用 whitespace-nowrap 撑爆窄屏', () => {
    const { container } = render(<Nutrition weights={[{ date: '2026-12-01', weight: 70 }]} />)
    const table = container.querySelector('table')!
    expect(table.className).toContain('table-fixed')
    const firstCell = table.querySelector('tbody td')!
    expect(firstCell.className).toContain('whitespace-normal')
  })

  it('BodyData 同时提供 390px 卡片列表与桌面表格且带完整删除标签', () => {
    render(
      <BodyData
        weights={[{ date: '2026-12-01', time: '08:00', weight: 71.25, bodyFat: 18.0 }]}
        setWeights={() => {}}
        heightCm={176}
        activity={{}}
        feedbacks={[]}
      />,
    )
    const delButtons = screen.getAllByRole('button', { name: /删除 2026年12月1日 体重记录/ })
    expect(delButtons.length).toBeGreaterThanOrEqual(2)
  })

  it('WeeklyPlan 日卡网格含 items-start 防止折叠卡片随同行展开项拉伸留白', () => {
    const plan = buildWeekPlanFromProfile(PROFILE, 1, null, currentMonday())
    const { container } = render(
      <WeeklyPlan
        weekPlan={plan}
        setWeekPlan={() => {}}
        checks={{}}
        setChecks={() => {}}
        setLogs={{} as ExerciseLogMap}
        setSetLogs={() => {}}
        feedbacks={[]}
        onGoFeedback={() => {}}
        profile={PROFILE}
        setActivity={() => {}}
      />,
    )
    const grid = container.querySelector('.lg\\:grid-cols-12')!
    expect(grid).not.toBeNull()
    expect(grid.className).toContain('items-start')
    expect(grid.querySelector('.lg\\:col-span-5')).not.toBeNull()
    expect(grid.querySelector('.lg\\:col-span-7')).not.toBeNull()
  })

  it('Feedback 表单在弹层内保持单栏，不出现 md:grid-cols-2 挤压下拉框', () => {
    const plan = buildWeekPlanFromProfile(PROFILE, 1, null, currentMonday())
    const { container } = render(
      <Feedback
        feedbacks={[]}
        setFeedbacks={() => {}}
        weekPlan={plan}
        setWeekPlan={() => {}}
        profile={PROFILE}
        checks={{}}
        draft={null}
        setDraft={() => {}}
        onGoPlan={() => {}}
      />,
    )
    expect(container.firstElementChild!.className).toBe('grid gap-4')
  })
})

describe('P1-6 · 对比度阶梯、RestTimer 避让、触控热区与 SettingsDialog', () => {
  it('TodayHero 使用 bg-card 边框无渐变，且主按钮触控高度 >= 40px（min-h-10）', () => {
    const monday = currentMonday()
    const plan = buildWeekPlanFromProfile(PROFILE, 1, null, monday)
    const state = classifyTodayCard({
      weekPlan: plan,
      todayIdx: 0,
      today: monday,
      checks: {},
      setLogs: {},
    })
    const { container } = render(
      <TodayHero weekPlan={plan} state={state} onStartTrain={() => {}} onGoPlan={() => {}} />,
    )
    const card = container.firstElementChild!
    expect(card.className).toContain('bg-card')
    expect(card.className).not.toContain('bg-gradient')
    expect(screen.getByRole('button', { name: /开始训练/ }).className).toContain('min-h-10')
  })

  it('RestTimer 使用 z-40 避让弹窗、带安全区留白且关闭与预设键热区达标', () => {
    const ref = createRef<RestTimerHandle>()
    render(<RestTimer ref={ref} />)
    act(() => ref.current?.start(75))

    const timer = screen.getByRole('timer')
    expect(timer.className).toContain('z-40')
    expect(timer.className).toContain('safe-area-inset-bottom')
    expect(screen.getByRole('button', { name: '60s' }).className).toContain('min-h-9')
    expect(screen.getByRole('button', { name: '取消休息计时' }).className).toContain('h-10 w-10')
  })

  it('SettingsDialog 只读邮箱以文本块渲染防打开全选，危险区使用高对比红色类', () => {
    render(
      <SettingsDialog
        open
        onOpenChange={() => {}}
        email="user@example.com"
        deleting={false}
        onExportJson={() => {}}
        onExportCsv={() => {}}
        onDeleteAccount={vi.fn()}
      />,
    )
    expect(screen.queryByDisplayValue('user@example.com')).not.toBeInTheDocument()
    expect(screen.getByText('user@example.com')).toBeInTheDocument()
    expect(screen.getByText('危险区').className).toContain('text-red-600')
  })
})
