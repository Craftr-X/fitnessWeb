import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import TransformationDialog from '@/components/TransformationDialog'
import { buildWeekPlanFromProfile } from '@/lib/planEngine'
import type { Profile } from '@/types'

const toPngMock = vi.hoisted(() => vi.fn().mockResolvedValue('data:image/png;base64,abc'))

vi.mock('html-to-image', () => ({
  toPng: toPngMock,
}))

const PROFILE: Profile = {
  name: '测试',
  onboarded: true,
  gender: 'male',
  age: 26,
  heightCm: 176,
  weightKg: 70,
  weightGoal: 'lose',
  experience: 'beginner',
  trainDaysPerWeek: 3,
  equipment: 'dumbbell',
  sport: 'none',
  sportHours: 0,
  injuries: [],
}

describe('TransformationDialog · 我的蜕变报告与海报导出', () => {
  afterEach(() => {
    toPngMock.mockReset()
    toPngMock.mockResolvedValue('data:image/png;base64,abc')
  })

  it('无数据时展示引导空态文案', () => {
    render(
      <TransformationDialog
        open
        onOpenChange={vi.fn()}
        weights={[]}
        feedbacks={[]}
        setLogs={{}}
        profile={PROFILE}
        weekPlan={buildWeekPlanFromProfile(PROFILE, 1, null, '2026-11-23')}
      />,
    )
    expect(screen.getByText(/再记录 1-2 周体重和训练/)).toBeInTheDocument()
  })

  it('第 4 周仅有体重变化也准确显示「4 周」，减脂降重呈绿色并可导出海报', async () => {
    const user = userEvent.setup()
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    render(
      <TransformationDialog
        open
        onOpenChange={vi.fn()}
        weights={[
          { date: '2026-11-01', weight: 72.0, bodyFat: 20.0 },
          { date: '2026-11-28', weight: 70.2, bodyFat: 18.8 },
        ]}
        feedbacks={[]}
        setLogs={{}}
        profile={PROFILE}
        weekPlan={buildWeekPlanFromProfile(PROFILE, 4, null, '2026-11-23')}
      />,
    )

    expect(screen.getByText('坚持周数')).toBeInTheDocument()
    expect(screen.getAllByText('4 周').length).toBeGreaterThanOrEqual(1)
    const deltaText = screen.getAllByText('-1.80 kg')[0]
    expect(deltaText.className).toContain('text-emerald-600')

    await user.click(screen.getByRole('button', { name: '下载海报' }))
    expect(toPngMock).toHaveBeenCalledTimes(1)
    expect(anchorClick).toHaveBeenCalledTimes(1)
    anchorClick.mockRestore()
  })
})
