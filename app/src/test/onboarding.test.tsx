import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Onboarding from '@/pages/Onboarding'
import { Toaster } from '@/components/ui/sonner'
import type { Profile } from '@/types'

describe('Onboarding · 2 步引导与校验闭环', () => {
  it('完成 2 步填写并生成第 1 周计划，触发 onComplete', async () => {
    const user = userEvent.setup()
    const onComplete = vi.fn()
    render(<Onboarding onComplete={onComplete} />)

    await user.click(screen.getByRole('button', { name: '下一步' }))
    expect(screen.getByText('你的目标、器械、频率和运动习惯')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '生成我的计划' }))
    expect(screen.getByText('你的第 1 周计划已准备好')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '开始第 1 周' }))
    expect(onComplete).toHaveBeenCalledTimes(1)
    const [profile, weekPlan] = onComplete.mock.calls[0]
    expect(profile.onboarded).toBe(true)
    expect(weekPlan.week).toBe(1)
    expect(weekPlan.days).toHaveLength(7)
  })

  it('基础信息越界（身高为 0 / 清空年龄）拦截「下一步」，不生成 NaN 画像', async () => {
    const user = userEvent.setup()
    render(
      <>
        <Onboarding onComplete={vi.fn()} />
        <Toaster />
      </>,
    )

    const ageInput = screen.getByLabelText('年龄')
    await user.clear(ageInput)
    await user.click(screen.getByRole('button', { name: '下一步' }))

    expect(await screen.findByText('请检查基础信息填写是否合理')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '生成我的计划' })).not.toBeInTheDocument()
  })

  it('老用户重新定制（existing）回填画像并显示「取消」与「重新生成计划」', async () => {
    const user = userEvent.setup()
    const onCancel = vi.fn()
    const existing: Profile = {
      name: '老用户',
      onboarded: true,
      gender: 'female',
      age: 30,
      heightCm: 165,
      weightKg: 58,
      weightGoal: 'lose',
      experience: 'intermediate',
      trainDaysPerWeek: 4,
      equipment: 'gym',
      sport: 'none',
      sportHours: 0,
      injuries: [],
    }
    render(<Onboarding existing={existing} onComplete={vi.fn()} onCancel={onCancel} />)

    expect(screen.getByText('重新定制计划')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '取消' }))
    expect(onCancel).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: '下一步' }))
    expect(screen.getByRole('button', { name: '重新生成计划' })).toBeInTheDocument()
  })

  it('第 2 步用星期多选替换滑块：默认一三五，选二四六写入 trainWeekdays 与 trainDaysPerWeek', async () => {
    const user = userEvent.setup()
    const onComplete = vi.fn()
    render(<Onboarding onComplete={onComplete} />)

    await user.click(screen.getByRole('button', { name: '下一步' }))
    expect(screen.getByText('每周哪几天练力量')).toBeInTheDocument()
    expect(screen.queryByText('每周能练几天（力量）')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '周一' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '周三' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '周五' })).toHaveAttribute('aria-pressed', 'true')

    // 取消一三五，选中二四六
    await user.click(screen.getByRole('button', { name: '周一' }))
    await user.click(screen.getByRole('button', { name: '周三' }))
    await user.click(screen.getByRole('button', { name: '周五' }))
    await user.click(screen.getByRole('button', { name: '周二' }))
    await user.click(screen.getByRole('button', { name: '周四' }))
    await user.click(screen.getByRole('button', { name: '周六' }))

    await user.click(screen.getByRole('button', { name: '生成我的计划' }))
    await user.click(screen.getByRole('button', { name: '开始第 1 周' }))

    const [profile, weekPlan] = onComplete.mock.calls[0]
    expect((profile as Profile & { trainWeekdays?: number[] }).trainWeekdays).toEqual([1, 3, 5])
    expect(profile.trainDaysPerWeek).toBe(3)
    expect(weekPlan.days.map((d: { type: string }, i: number) => (d.type === 'strength' ? i : -1)).filter((i: number) => i >= 0)).toEqual([1, 3, 5])
  })

  it('老用户按 trainDaysPerWeek 回填默认星期；少于 2 天禁用提交；切运动自动去周六；「先看计划」保持一三五', async () => {
    Element.prototype.hasPointerCapture ??= () => false
    Element.prototype.scrollIntoView ??= () => {}

    const user = userEvent.setup()
    const existingNoWeekdays: Profile = {
      name: '老用户',
      onboarded: true,
      gender: 'male',
      age: 28,
      heightCm: 175,
      weightKg: 70,
      weightGoal: 'gain',
      experience: 'beginner',
      trainDaysPerWeek: 4,
      equipment: 'dumbbell',
      sport: 'none',
      sportHours: 0,
      injuries: [],
    }
    const { unmount } = render(<Onboarding existing={existingNoWeekdays} onComplete={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: '下一步' }))
    expect(screen.getByRole('button', { name: '周一' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '周二' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '周四' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '周五' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('共 4 天')).toBeInTheDocument()

    // 取消到 1 天 → 禁用提交；再补上「周六」后切「羽毛球」→ 自动去周六
    await user.click(screen.getByRole('button', { name: '周一' }))
    await user.click(screen.getByRole('button', { name: '周二' }))
    await user.click(screen.getByRole('button', { name: '周四' }))
    expect(screen.getByRole('button', { name: '重新生成计划' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: '周六' }))
    await user.click(screen.getByRole('button', { name: '周一' }))
    expect(screen.getByRole('button', { name: '重新生成计划' })).toBeEnabled()

    await user.click(screen.getByRole('combobox'))
    await user.click(await screen.findByRole('option', { name: '羽毛球' }))
    expect(screen.getByRole('button', { name: '周六' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '周六' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText('周六留给羽毛球')).toBeInTheDocument()
    unmount()

    // 「先看计划」保持默认一三五
    const onQuick = vi.fn()
    render(<Onboarding onComplete={onQuick} />)
    await user.click(screen.getByRole('button', { name: '先看计划' }))
    await user.click(screen.getByRole('button', { name: '按默认直接开练' }))
    const [quickProfile, quickPlan] = onQuick.mock.calls[0]
    expect((quickProfile as Profile & { trainWeekdays?: number[] }).trainWeekdays).toEqual([0, 2, 4])
    expect(quickProfile.trainDaysPerWeek).toBe(3)
    expect(quickPlan.days.map((d: { type: string }, i: number) => (d.type === 'strength' ? i : -1)).filter((i: number) => i >= 0)).toEqual([0, 2, 4])
  })
})
