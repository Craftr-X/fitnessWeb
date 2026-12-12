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
})
