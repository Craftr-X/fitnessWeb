import { afterEach, describe, expect, it, vi } from 'vitest'
import { useState } from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('@/lib/celebrate', () => ({
  celebrateDayDone: vi.fn(),
  celebrateWeekDone: vi.fn(),
  burstAt: vi.fn(),
}))
import WeeklyPlan from '@/sections/WeeklyPlan'
import TodayHero from '@/components/TodayHero'
import { classifyTodayCard } from '@/lib/workout'
import Onboarding from '@/pages/Onboarding'
import { compareWeeks } from '@/lib/weekCompare'
import { computeTransformation } from '@/lib/transformation'
import { weightDeltaTone, weightToneClass } from '@/lib/store'
import {
  buildWeekPlanFromProfile,
  copyWeekPlanFromProfile,
  currentMonday,
  listAlternatives,
  tuneByGoal,
} from '@/lib/planEngine'
import type { ActivityMap, CheckMap, ExerciseLogMap, Profile, WeekFeedback } from '@/types'

const GAIN_PROFILE_3DAY: Profile = {
  name: '测试用户',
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

describe('P1-1 · 指标口径统一与语气对齐', () => {
  it('compareWeeks 排除 rest 日打卡项，与 calcWeekProgress 口径一致', () => {
    const plan = buildWeekPlanFromProfile(GAIN_PROFILE_3DAY, 1, null, '2026-11-23')
    const restIdx = plan.days.findIndex((d) => d.type === 'rest')
    expect(restIdx).toBeGreaterThanOrEqual(0)
    // 仅勾选休息日的提示项，不应算作训练完成度或已练天数
    const checks: CheckMap = { [`1:${restIdx}:0`]: true }
    const cmp = compareWeeks({
      weekPlan: plan,
      checks,
      feedbacks: [],
      weights: [],
      activity: {},
    })
    expect(cmp.completion.current).toBe(0)
    expect(cmp.trainedDays.current).toBe(0)
  })

  it('WeeklyPlan 勾选休息日项目时不累加训练日历 activity', async () => {
    const user = userEvent.setup()
    const plan = buildWeekPlanFromProfile(GAIN_PROFILE_3DAY, 1, null, '2026-11-23')
    const restIdx = plan.days.findIndex((d) => d.type === 'rest')
    let latestActivity: ActivityMap = {}

    const Harness = () => {
      const [checks, setChecks] = useState<CheckMap>({})
      return (
        <WeeklyPlan
          weekPlan={plan}
          setWeekPlan={() => {}}
          checks={checks}
          setChecks={setChecks}
          setLogs={{} as ExerciseLogMap}
          setSetLogs={() => {}}
          feedbacks={[]}
          onGoFeedback={() => {}}
          profile={GAIN_PROFILE_3DAY}
          focusToken={1}
          focusDayIdx={restIdx}
          setActivity={(updater) => {
            latestActivity = typeof updater === 'function' ? updater(latestActivity) : updater
          }}
        />
      )
    }

    render(<Harness />)
    const restItemName = plan.days[restIdx].exercises[0].name
    const body = document.getElementById(`day-body-${restIdx}`)!
    const label = within(body).getByText(restItemName).closest('label')!
    await user.click(within(label).getByRole('checkbox'))
    expect(latestActivity).toEqual({})
  })

  it('computeTransformation 有记录时周数取 weekPlan.week 与反馈数的较大值，空数据时为 0', () => {
    const week4 = buildWeekPlanFromProfile(GAIN_PROFILE_3DAY, 4, null, '2026-11-23')
    const stats = computeTransformation({
      weights: [
        { date: '2026-11-01', weight: 70 },
        { date: '2026-11-23', weight: 71 },
      ],
      feedbacks: [
        {
          week: 1,
          date: '2026-11-08',
          completion: 80,
          difficulty: 3,
          soreness: ['无明显酸痛'],
          sleep: '7-8',
          diet: '基本达标',
          note: '',
        },
      ],
      setLogs: {},
      profile: GAIN_PROFILE_3DAY,
      weekPlan: week4,
    })
    expect(stats.hasData).toBe(true)
    expect(stats.weeksPersisted).toBe(4)
  })

  it('weightDeltaTone 与 weightToneClass 在各目标与微弱波动下语义一致', () => {
    expect(weightDeltaTone('lose', -0.5)).toBe('good')
    expect(weightDeltaTone('gain', -0.5)).toBe('bad')
    expect(weightDeltaTone('recomp', -0.5)).toBe('neutral')
    expect(weightDeltaTone('lose', 0.004)).toBe('neutral')
    expect(weightToneClass('good')).toContain('emerald')
    expect(weightToneClass('bad')).toContain('red')
    expect(weightToneClass('neutral', '')).toBe('')
  })
})

describe('P1-2 · 计划生成、动作替换、折叠与确认隔离', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('3 天推拉腿与 2 天全身分化计划均能触发酸痛减量恢复', () => {
    const fb: WeekFeedback = {
      week: 1,
      date: '2026-11-23',
      completion: 80,
      difficulty: 3,
      soreness: ['胸', '腿'],
      sleep: '7-8',
      diet: '基本达标',
      note: '',
    }
    const split3 = buildWeekPlanFromProfile(GAIN_PROFILE_3DAY, 2, fb, '2026-11-30')
    const pushDay = split3.days.find((d) => d.focus.includes('推'))!
    const pullDay = split3.days.find((d) => d.focus.includes('拉'))!
    const legsDay = split3.days.find((d) => d.focus.includes('腿'))!
    expect(pushDay.tip).toContain('（上周酸痛，减量恢复）')
    expect(legsDay.tip).toContain('（上周酸痛，减量恢复）')
    expect(pullDay.tip).not.toContain('减量恢复')

    const split2 = buildWeekPlanFromProfile({ ...GAIN_PROFILE_3DAY, trainDaysPerWeek: 2 }, 2, fb, '2026-11-30')
    const fullDays = split2.days.filter((d) => d.type === 'strength')
    expect(fullDays.every((d) => d.tip?.includes('（上周酸痛，减量恢复）'))).toBe(true)
  })

  it('listAlternatives 传入 excludeNames 时候选与当天现有动作零重叠且来自备用池', () => {
    const plan = buildWeekPlanFromProfile(GAIN_PROFILE_3DAY, 1, null, '2026-11-23')
    const pushDay = plan.days.find((d) => d.focus.includes('推'))!
    const dayNames = pushDay.exercises.map((e) => e.name)
    const targetEx = pushDay.exercises[1]
    const candidates = listAlternatives({
      group: 'push',
      equipment: GAIN_PROFILE_3DAY.equipment ?? 'dumbbell',
      experience: GAIN_PROFILE_3DAY.experience ?? 'beginner',
      week: 1,
      tuning: tuneByGoal('gain'),
      excludeName: targetEx.name,
      excludeNames: dayNames,
    })
    expect(candidates.length).toBeGreaterThanOrEqual(2)
    for (const c of candidates) {
      expect(dayNames).not.toContain(c.name)
    }
  })

  it('copyWeekPlanFromProfile 在规划未来周次时从 plan.startDate 顺延 7 天而非写死当周下周一', () => {
    const week2 = buildWeekPlanFromProfile(GAIN_PROFILE_3DAY, 2, null, '2099-01-05')
    const week3 = copyWeekPlanFromProfile(week2)
    expect(week3.week).toBe(3)
    expect(week3.startDate).toBe('2099-01-12')
  })

  it('首页 CTA 聚焦某日后仍允许点击折叠该日卡片', async () => {
    const user = userEvent.setup()
    const plan = buildWeekPlanFromProfile(GAIN_PROFILE_3DAY, 1, null, currentMonday())
    const restIdx = plan.days.findIndex((d) => d.type === 'rest')

    render(
      <WeeklyPlan
        weekPlan={plan}
        setWeekPlan={() => {}}
        checks={{}}
        setChecks={() => {}}
        setLogs={{} as ExerciseLogMap}
        setSetLogs={() => {}}
        feedbacks={[]}
        onGoFeedback={() => {}}
        profile={GAIN_PROFILE_3DAY}
        focusToken={1}
        focusDayIdx={restIdx}
        setActivity={() => {}}
      />,
    )

    const toggleBtn = document.querySelector(`#fitup-day-${restIdx} button[aria-controls="day-body-${restIdx}"]`)!
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true')
    await user.click(toggleBtn)
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false')
  })

  it('多个生成下周按钮互不串扰确认状态，且换动作弹窗按 week-1 反馈计算组数', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    // 设为周日（2026-11-29 属于 startDate=2026-11-23 这一周）
    vi.setSystemTime(new Date('2026-11-29T10:00:00'))
    const user = userEvent.setup()

    const interProfile: Profile = { ...GAIN_PROFILE_3DAY, experience: 'intermediate', trainDaysPerWeek: 4 }
    const fbWeek4: WeekFeedback = {
      week: 4,
      date: '2026-11-22',
      completion: 80,
      difficulty: 4,
      soreness: ['无明显酸痛'],
      sleep: '7-8',
      diet: '基本达标',
      note: '',
    }
    // 第 5 周计划；Week 4 太难，所以第 5 周不应 addSet（维持 3 组而非 4 组）
    const week5 = buildWeekPlanFromProfile(interProfile, 5, fbWeek4, '2026-11-23')
    const chestDay = week5.days[0]
    const targetEx = chestDay.exercises[1]
    // 预勾超过 50% 动作，使周日「下周计划」区同时出现「生成下周计划」与「沿用本周计划」
    const halfChecks: CheckMap = {}
    week5.days.slice(0, 4).forEach((d, di) => {
      if (d.type !== 'rest') {
        d.exercises.forEach((_, ei) => {
          halfChecks[`5:${di}:${ei}`] = true
        })
      }
    })

    render(
      <WeeklyPlan
        weekPlan={week5}
        setWeekPlan={() => {}}
        checks={halfChecks}
        setChecks={() => {}}
        setLogs={{} as ExerciseLogMap}
        setSetLogs={() => {}}
        feedbacks={[fbWeek4]}
        onGoFeedback={() => {}}
        profile={interProfile}
        focusToken={1}
        focusDayIdx={0}
        setActivity={() => {}}
      />,
    )

    // 点击「生成下周计划」进入二次确认，同区内「沿用本周计划」仍保持未确认态（互不串扰）
    const nextSection = document.querySelector('[data-testid="next-week-section"]')! as HTMLElement
    await user.click(within(nextSection).getByRole('button', { name: '生成下周计划' }))
    expect(within(nextSection).getByRole('button', { name: '再点一次确认' })).toBeInTheDocument()
    expect(within(nextSection).getByRole('button', { name: '沿用本周计划' })).toBeInTheDocument()

    // 打开换动作弹窗：候选组数依据 week 4（week-1）difficulty=4 → 保持 3 组，而非误用 week 5 未填写的反馈得出 4 组
    await user.click(within(document.getElementById('day-body-0')!).getByRole('button', { name: `为${targetEx.name}更换动作` }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getAllByText(/^3 组 ×/).length).toBeGreaterThan(0)
    expect(within(dialog).queryByText(/^4 组 ×/)).not.toBeInTheDocument()
  })
})

describe('P1-3 · 新手快速预览层级与周末软着陆', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('快速预览页突出默认画像前提，主按钮「继续完善偏好」可退回详情步骤', async () => {
    const user = userEvent.setup()
    render(<Onboarding onComplete={() => {}} />)

    await user.click(screen.getByRole('button', { name: '先看计划' }))
    expect(screen.getByText(/默认画像（增肌 · 徒手 · 每周 3 天）/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '按默认直接开练' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /继续完善偏好/ }))
    expect(screen.getByText('你的目标、器械、频率和运动习惯')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '生成我的计划' })).toBeInTheDocument()
  })

  it('TodayHero 普通休息日有未完成课时仅提供「提前练」文字按钮，全完成时提示「本周的课都练完了」', () => {
    const plan = buildWeekPlanFromProfile(GAIN_PROFILE_3DAY, 2, null, '2026-11-23')
    const restState = classifyTodayCard({
      weekPlan: plan,
      todayIdx: 6,
      today: '2026-11-29',
      checks: {},
      setLogs: {},
    })
    const { unmount } = render(
      <TodayHero weekPlan={plan} state={restState} onStartTrain={() => {}} onGoPlan={() => {}} />,
    )
    const linkBtn = screen.getByRole('button', { name: '提前练' })
    expect(linkBtn).toBeInTheDocument()
    expect(linkBtn.className).not.toContain('bg-primary')
    unmount()

    const allDone: CheckMap = {}
    plan.days.forEach((d, di) => {
      if (d.type !== 'rest') {
        d.exercises.forEach((_, ei) => {
          allDone[`2:${di}:${ei}`] = true
        })
      }
    })
    const doneRestState = classifyTodayCard({
      weekPlan: plan,
      todayIdx: 6,
      today: '2026-11-29',
      checks: allDone,
      setLogs: {},
    })
    render(
      <TodayHero weekPlan={plan} state={doneRestState} onStartTrain={() => {}} onGoPlan={() => {}} />,
    )
    expect(screen.getByText('本周的课都练完了')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '提前练' })).not.toBeInTheDocument()
  })

  it('第 1 周周日零打卡新用户不展示紧迫型周日催交反馈卡片', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-29T10:00:00'))
    const week1 = buildWeekPlanFromProfile(GAIN_PROFILE_3DAY, 1, null, '2026-11-23')

    render(
      <WeeklyPlan
        weekPlan={week1}
        setWeekPlan={() => {}}
        checks={{}}
        setChecks={() => {}}
        setLogs={{} as ExerciseLogMap}
        setSetLogs={() => {}}
        feedbacks={[]}
        onGoFeedback={() => {}}
        profile={GAIN_PROFILE_3DAY}
        setActivity={() => {}}
      />,
    )
    expect(screen.queryByText(/今天是周日，本周即将结束/)).not.toBeInTheDocument()
  })
})
