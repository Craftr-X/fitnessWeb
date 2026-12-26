import { describe, expect, it } from 'vitest'
import {
  WEEKDAY_LABELS,
  applySportToTrainWeekdays,
  currentStrengthWeekdays,
  defaultTrainWeekdaysForProfile,
  differsFromWeekStrengthDays,
  normalizeTrainWeekdays,
  validateTrainWeekdays,
} from '@/lib/trainWeekdays'
import type { Profile, WeekPlan } from '@/types'

const makePlan = (types: WeekPlan['days'][number]['type'][]): WeekPlan => ({
  week: 1,
  startDate: '2026-12-21',
  adjustmentNote: '',
  days: types.map((type, i) => ({
    day: WEEKDAY_LABELS[i],
    focus: type === 'strength' ? '全身' : '休息',
    type,
    exercises: [],
  })),
})

describe('trainWeekdays 纯函数', () => {
  it('normalizeTrainWeekdays 去重、过滤非法值并升序排序', () => {
    expect(normalizeTrainWeekdays([5, 1, 3, 1, -1, 7, 2.5])).toEqual([1, 3, 5])
  })

  it('defaultTrainWeekdaysForProfile 优先用有效 trainWeekdays，否则按 trainDaysPerWeek 回填，新用户默认一三五', () => {
    expect(defaultTrainWeekdaysForProfile(undefined)).toEqual([0, 2, 4])
    expect(defaultTrainWeekdaysForProfile({ name: '我', heightCm: 170 })).toEqual([0, 2, 4])
    expect(
      defaultTrainWeekdaysForProfile({
        name: '我',
        heightCm: 170,
        trainDaysPerWeek: 4,
      }),
    ).toEqual([0, 1, 3, 4])
    expect(
      defaultTrainWeekdaysForProfile({
        name: '我',
        heightCm: 170,
        trainDaysPerWeek: 6,
        sport: 'running',
        sportHours: 2,
      }),
    ).toEqual([0, 1, 2, 3, 4])
    expect(
      defaultTrainWeekdaysForProfile({
        name: '我',
        heightCm: 170,
        trainDaysPerWeek: 3,
        trainWeekdays: [1, 3, 6],
      } as Profile),
    ).toEqual([1, 3, 6])
    expect(
      defaultTrainWeekdaysForProfile({
        name: '我',
        heightCm: 170,
        trainDaysPerWeek: 2,
        trainWeekdays: [99] as unknown as number[],
      } as Profile),
    ).toEqual([0, 3])
  })

  it('validateTrainWeekdays 校验少于 2 天、上限、有运动禁周六及 2 天相邻提醒', () => {
    expect(validateTrainWeekdays([0]).valid).toBe(false)
    expect(validateTrainWeekdays([0, 1, 2, 3, 4, 5, 6]).valid).toBe(false)
    expect(validateTrainWeekdays([0, 1, 2, 3, 4, 6], 'running', 2).valid).toBe(false)
    expect(validateTrainWeekdays([0, 2, 5], 'badminton', 2).valid).toBe(false)

    // 2 天相邻（含周日 6 + 周一 0）：不阻止提交，给出温和提示
    const adj1 = validateTrainWeekdays([0, 1])
    expect(adj1.valid).toBe(true)
    expect(adj1.warning).toBe('两次都是全身训练，建议至少隔一天')

    const adj2 = validateTrainWeekdays([6, 0])
    expect(adj2.valid).toBe(true)
    expect(adj2.warning).toBe('两次都是全身训练，建议至少隔一天')

    // 2 天非相邻无提醒
    const spaced = validateTrainWeekdays([0, 3])
    expect(spaced.valid).toBe(true)
    expect(spaced.warning).toBeUndefined()
  })

  it('applySportToTrainWeekdays 切到有运动时先去周六，仍超 5 天再去周日', () => {
    const satOnly = applySportToTrainWeekdays([0, 2, 5], 'badminton', 2)
    expect(satOnly.days).toEqual([0, 2])
    expect(satOnly.removedNote).toContain('周六')
    expect(satOnly.removedNote).toContain('羽毛球')

    const sixWithSat = applySportToTrainWeekdays([0, 1, 2, 3, 4, 5], 'running', 2)
    expect(sixWithSat.days).toEqual([0, 1, 2, 3, 4])
    expect(sixWithSat.removedNote).toContain('周六')

    const sixWithoutSat = applySportToTrainWeekdays([0, 1, 2, 3, 4, 6], 'cycling', 2)
    expect(sixWithoutSat.days).toEqual([0, 1, 2, 3, 4])
    expect(sixWithoutSat.removedNote).toContain('周日')

    const noChange = applySportToTrainWeekdays([0, 2, 4], 'badminton', 2)
    expect(noChange.days).toEqual([0, 2, 4])
    expect(noChange.removedNote).toBeNull()
  })

  it('currentStrengthWeekdays 与 differsFromWeekStrengthDays 判断本周差异', () => {
    const plan = makePlan(['strength', 'rest', 'strength', 'rest', 'strength', 'rest', 'rest'])
    expect(currentStrengthWeekdays(plan)).toEqual([0, 2, 4])
    expect(differsFromWeekStrengthDays([0, 2, 4], plan)).toBe(false)
    expect(differsFromWeekStrengthDays([1, 3, 5], plan)).toBe(true)
  })
})
