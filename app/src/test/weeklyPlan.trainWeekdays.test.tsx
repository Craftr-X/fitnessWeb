import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import WeeklyPlan from '@/sections/WeeklyPlan'
import { Toaster } from '@/components/ui/sonner'
import { buildWeekPlanFromProfile } from '@/lib/planEngine'
import type { ActivityMap, CheckMap, ExerciseLogMap, Profile, WeekPlan } from '@/types'

vi.mock('@/lib/celebrate', () => ({
  celebrateDayDone: vi.fn(),
  celebrateWeekDone: vi.fn(),
  burstAt: vi.fn(),
}))

const BASE_PROFILE: Profile = {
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
  sport: 'none',
  sportHours: 0,
  injuries: [],
}

function renderHarness(opts: { initialProfile?: Profile; initialChecks?: CheckMap } = {}) {
  const initProfile = opts.initialProfile ?? BASE_PROFILE
  const initPlan = buildWeekPlanFromProfile(initProfile, 1, null, '2026-12-21')
  const initChecks = opts.initialChecks ?? {}

  let latestProfile = initProfile
  let latestPlan = initPlan
  let latestChecks = initChecks

  const Harness = () => {
    const [profile, setProfile] = useState<Profile>(initProfile)
    const [weekPlan, setWeekPlan] = useState<WeekPlan>(initPlan)
    const [checks, setChecks] = useState<CheckMap>(initChecks)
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
          profile={profile}
          setProfile={(updater) => {
            setProfile((prev) => {
              const next = typeof updater === 'function' ? updater(prev) : updater
              latestProfile = next
              return next
            })
          }}
          setActivity={setActivity}
        />
        <Toaster />
      </>
    )
  }

  const utils = render(<Harness />)
  return {
    ...utils,
    initPlan,
    initChecks,
    getProfile: () => latestProfile,
    getPlan: () => latestPlan,
    getChecks: () => latestChecks,
  }
}

describe('WeeklyPlan · 固定训练日', () => {
  it('「下周计划」区提供「固定训练日」次按钮，保存只更新 profile 两个字段，本周 weekPlan 与 checks 引用不变', async () => {
    const user = userEvent.setup()
    const { initPlan, initChecks, getProfile, getPlan, getChecks } = renderHarness()

    const nextSection = document.querySelector('[data-testid="next-week-section"]')! as HTMLElement
    const btn = within(nextSection).getByRole('button', { name: '固定训练日' })
    expect(btn).toHaveAttribute('data-variant', 'outline')

    await user.click(btn)
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/从 12月28日 那周开始生效，本周不变/)).toBeInTheDocument()

    // 改为二四六（天数仍为 3，不提示部位重分配）
    await user.click(within(dialog).getByRole('button', { name: '周一' }))
    await user.click(within(dialog).getByRole('button', { name: '周三' }))
    await user.click(within(dialog).getByRole('button', { name: '周五' }))
    await user.click(within(dialog).getByRole('button', { name: '周二' }))
    await user.click(within(dialog).getByRole('button', { name: '周四' }))
    await user.click(within(dialog).getByRole('button', { name: '周六' }))
    expect(within(dialog).queryByText(/每天练的部位也会重新分配/)).not.toBeInTheDocument()

    // 再多加一天（周日）→ 天数变化，出现部位重分配提醒
    await user.click(within(dialog).getByRole('button', { name: '周日' }))
    expect(within(dialog).getByText(/每天练的部位也会重新分配/)).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: '保存固定训练日' }))
    expect(await screen.findByText(/从 12月28日 那周开始生效，本周不变/)).toBeInTheDocument()

    expect((getProfile() as Profile & { trainWeekdays?: number[] }).trainWeekdays).toEqual([1, 3, 5, 6])
    expect(getProfile().trainDaysPerWeek).toBe(4)
    expect(getPlan()).toBe(initPlan)
    expect(getChecks()).toBe(initChecks)
  })

  it('固定日期与本周力量日不同时，「沿用本周计划」旁提示「会保留本周的日期安排」', async () => {
    // 一三五计划，先勾选 >50% 露出「沿用本周计划」
    const initPlan = buildWeekPlanFromProfile(BASE_PROFILE, 1, null, '2026-12-21')
    const halfChecks: CheckMap = {}
    initPlan.days.forEach((d, di) => {
      if (d.type !== 'rest' && di <= 2) {
        d.exercises.forEach((_, ei) => {
          halfChecks[`1:${di}:${ei}`] = true
        })
      }
    })
    const profileWithDiff = {
      ...BASE_PROFILE,
      trainWeekdays: [1, 3, 5],
    } as Profile

    const user = userEvent.setup()
    renderHarness({ initialProfile: BASE_PROFILE, initialChecks: halfChecks })
    expect(screen.queryByText('会保留本周的日期安排')).not.toBeInTheDocument()

    // 改为二四六后，提示出现
    await user.click(screen.getByRole('button', { name: '固定训练日' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: '周一' }))
    await user.click(within(dialog).getByRole('button', { name: '周二' }))
    await user.click(within(dialog).getByRole('button', { name: '保存固定训练日' }))

    expect(screen.getByText('会保留本周的日期安排')).toBeInTheDocument()
    expect(profileWithDiff.trainWeekdays).toEqual([1, 3, 5])
  })
})
