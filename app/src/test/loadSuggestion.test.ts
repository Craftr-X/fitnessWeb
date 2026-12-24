import { describe, expect, it } from 'vitest'
import type {
  ExerciseLogMap,
  ExerciseLogRecord,
  LoadType,
  WeekFeedback,
  WeekPlan,
  WorkoutSet,
} from '@/types'
import type { SetTarget } from '@/lib/store'
import { shouldHoldProgression, suggestLoad } from '@/lib/loadSuggestion'
import { prefillSet } from '@/lib/workout'

const TODAY = '2026-12-24'
const BENCH = '哑铃卧推'

const set = (weightKg: number | null, reps: number | null): WorkoutSet => ({ weightKg, reps })
const rec = (date: string, sets: WorkoutSet[], week = 2): ExerciseLogRecord => ({ date, week, sets })

const TARGET: SetTarget = { count: 3, repsHint: '8-12 次' }

const input = (overrides: Partial<Parameters<typeof suggestLoad>[0]> = {}) => ({
  records: [] as ExerciseLogRecord[],
  target: TARGET as SetTarget | null,
  loadType: 'weighted' as LoadType,
  today: TODAY,
  holdBack: false,
  ...overrides,
})

const planOf = (week: number, cycleId?: string): WeekPlan => ({
  week,
  startDate: '2026-12-21',
  adjustmentNote: '',
  days: [],
  ...(cycleId !== undefined ? { cycleId } : {}),
})

const fb = (week: number, overrides: Partial<WeekFeedback> = {}, cycleId?: string): WeekFeedback => ({
  week,
  date: '2026-12-20',
  completion: 80,
  difficulty: 3,
  soreness: [],
  sleep: '良好',
  diet: '达标',
  note: '',
  ...(cycleId !== undefined ? { cycleId } : {}),
  ...overrides,
})

describe('shouldHoldProgression', () => {
  it('week <= 1 一律不暂缓（即使上周反馈很累）', () => {
    expect(shouldHoldProgression([fb(0, { difficulty: 5 })], planOf(1))).toBe(false)
    expect(shouldHoldProgression([fb(0, { difficulty: 5 })], planOf(0))).toBe(false)
  })

  it('没有上周（week-1）反馈时不暂缓；只有本周反馈也不算', () => {
    expect(shouldHoldProgression([], planOf(2))).toBe(false)
    expect(shouldHoldProgression([fb(2, { difficulty: 5 })], planOf(2))).toBe(false)
  })

  it('跨 cycleId 的上周反馈不串入当前周期', () => {
    expect(shouldHoldProgression([fb(1, { difficulty: 5 }, 'c1')], planOf(2, 'c2'))).toBe(false)
  })

  it('同 cycleId 上周反馈 difficulty >= 4 时暂缓；3 不暂缓', () => {
    expect(shouldHoldProgression([fb(1, { difficulty: 4 }, 'c2')], planOf(2, 'c2'))).toBe(true)
    expect(shouldHoldProgression([fb(1, { difficulty: 3 }, 'c2')], planOf(2, 'c2'))).toBe(false)
  })

  it('上周 completion < 60 时暂缓；60 不暂缓', () => {
    expect(shouldHoldProgression([fb(1, { completion: 59 })], planOf(2))).toBe(true)
    expect(shouldHoldProgression([fb(1, { completion: 60 })], planOf(2))).toBe(false)
  })

  it("上周 sleep === '<6' 时暂缓", () => {
    expect(shouldHoldProgression([fb(1, { sleep: '<6' })], planOf(2))).toBe(true)
  })
})

describe('suggestLoad · 返回 null 的分支', () => {
  it('自重与计时动作一律返回 null', () => {
    const records = [rec('2026-12-17', [set(20, 12)])]
    for (const loadType of ['bodyweight', 'timed'] as const) {
      expect(suggestLoad(input({ loadType, records }))).toBeNull()
    }
  })

  it('无目标或目标组数 <= 0 返回 null', () => {
    const records = [rec('2026-12-17', [set(20, 12)])]
    expect(suggestLoad(input({ target: null, records }))).toBeNull()
    expect(suggestLoad(input({ target: { count: 0, repsHint: '8-12 次' }, records }))).toBeNull()
  })

  it.each(['12 次', '力竭', '0-5 次', '12-8 次'])('次数区间解析失败（%s）返回 null', (repsHint) => {
    const records = [rec('2026-12-17', [set(20, 12)])]
    expect(suggestLoad(input({ target: { count: 3, repsHint }, records }))).toBeNull()
  })

  it('每侧 10-12 次也能解析出区间', () => {
    const records = [rec('2026-12-17', [set(20, 12), set(20, 12), set(20, 12)])]
    const s = suggestLoad(input({ target: { count: 3, repsHint: '每侧 10-12 次' }, records }))
    expect(s).toMatchObject({ action: 'increase', weightKg: 22.5, minReps: 10, maxReps: 12 })
  })

  it('没有历史记录返回 null', () => {
    expect(suggestLoad(input({ records: [] }))).toBeNull()
  })

  it('当天记录不参与判断：只有当天有重量记录时返回 null', () => {
    expect(suggestLoad(input({ records: [rec(TODAY, [set(20, 12)])] }))).toBeNull()
  })

  it('今天之后的记录不参与判断', () => {
    expect(suggestLoad(input({ records: [rec('2026-12-31', [set(20, 12)])] }))).toBeNull()
  })

  it('历史全是无重量记录（自重组）时返回 null', () => {
    expect(
      suggestLoad(input({ records: [rec('2026-12-17', [set(null, 15)])] })),
    ).toBeNull()
  })

  it('混合记录里当天与无重量记录被排除，最近有效记录作为 last1', () => {
    const records = [
      rec('2026-12-03', [set(18, 10)]),
      rec(TODAY, [set(25, 5)]),
      rec('2026-12-31', [set(30, 5)]),
      rec('2026-12-17', [set(20, 10), set(20, 10)]),
    ]
    // last1 = 12-17（20kg，2 组未达上限 3 组）→ 保持
    expect(suggestLoad(input({ records }))).toMatchObject({
      action: 'hold',
      weightKg: 20,
      reason: '先把每组做到 12 次再加重',
    })
  })
})

describe('suggestLoad · 分支 a：间隔 >= 14 天', () => {
  const maxed = [set(20, 12), set(20, 12), set(20, 12)]

  it('恰好 14 天：保持上次重量，不用加档也不用减档', () => {
    const s = suggestLoad(input({ records: [rec('2026-12-10', maxed)] }))
    expect(s).toMatchObject({
      action: 'hold',
      weightKg: 20,
      reason: '隔了一段时间，先用上次重量找回状态',
    })
  })

  it('13 天不走间隔分支（落到默认保持）', () => {
    const s = suggestLoad(input({ records: [rec('2026-12-11', [set(20, 10)])] }))
    expect(s).toMatchObject({ action: 'hold', weightKg: 20, reason: '先把每组做到 12 次再加重' })
  })

  it('间隔 >= 14 天优先于连续两次低于下限（不建议减档）', () => {
    const records = [
      rec('2026-12-03', [set(20, 7)]),
      rec('2026-12-10', [set(20, 7)]),
    ]
    const s = suggestLoad(input({ records }))
    expect(s).toMatchObject({
      action: 'hold',
      weightKg: 20,
      reason: '隔了一段时间，先用上次重量找回状态',
    })
  })

  it('间隔 >= 14 天优先于全部达上限（不建议加档）', () => {
    const s = suggestLoad(input({ records: [rec('2026-12-10', maxed)] }))
    expect(s?.action).toBe('hold')
  })
})

describe('suggestLoad · 分支 b：连续两次同重量低于下限', () => {
  it('连续两次 20kg 都有低于下限的组：减一档到 17.5', () => {
    const records = [
      rec('2026-12-10', [set(20, 7)]),
      rec('2026-12-17', [set(20, 7), set(20, 10)]),
    ]
    expect(suggestLoad(input({ records }))).toMatchObject({
      action: 'decrease',
      weightKg: 17.5,
      reason: '连续两次没做到下限',
    })
  })

  it('两次重量不同（W2 !== W）不减档，落到默认保持', () => {
    const records = [
      rec('2026-12-10', [set(18, 7)]),
      rec('2026-12-17', [set(20, 7)]),
    ]
    expect(suggestLoad(input({ records }))).toMatchObject({
      action: 'hold',
      weightKg: 20,
      reason: '先把每组做到 12 次再加重',
    })
  })

  it('只有一次记录时不减档', () => {
    expect(suggestLoad(input({ records: [rec('2026-12-17', [set(20, 7)])] }))).toMatchObject({
      action: 'hold',
      weightKg: 20,
    })
  })

  it('上周确实全部达上限时不被减档分支拦截（减重不覆盖加重）', () => {
    const records = [
      rec('2026-12-10', [set(20, 7)]),
      rec('2026-12-17', [set(20, 12), set(20, 12), set(20, 12)]),
    ]
    expect(suggestLoad(input({ records }))).toMatchObject({
      action: 'increase',
      weightKg: 22.5,
    })
  })
})

describe('suggestLoad · 分支 c：上次全部目标组达上限', () => {
  const maxed = [set(20, 12), set(20, 12), set(20, 12)]

  it('3 组全部达上限：加一档（20 → 22.5），次数回填下限 8', () => {
    expect(suggestLoad(input({ records: [rec('2026-12-17', maxed)] }))).toEqual({
      action: 'increase',
      weightKg: 22.5,
      minReps: 8,
      maxReps: 12,
      reason: '上次每组都做到了上限',
    })
  })

  it('holdBack（上周偏累）时达上限也只保持', () => {
    expect(suggestLoad(input({ records: [rec('2026-12-17', maxed)], holdBack: true }))).toMatchObject({
      action: 'hold',
      weightKg: 20,
      reason: '上周偏累，本周先稳住',
    })
  })

  it('重量为 W 的组数不足目标组数时不加档', () => {
    const records = [rec('2026-12-17', [set(20, 12), set(20, 12)])]
    expect(suggestLoad(input({ records }))).toMatchObject({
      action: 'hold',
      weightKg: 20,
      reason: '先把每组做到 12 次再加重',
    })
  })

  it('组数够了但有未达上限的组时不加档', () => {
    const records = [rec('2026-12-17', [set(20, 12), set(20, 12), set(20, 11)])]
    expect(suggestLoad(input({ records }))).toMatchObject({ action: 'hold', weightKg: 20 })
  })

  it('重量为 W 的组数才计入目标组数（W 取单场最大重量）', () => {
    const records = [rec('2026-12-17', [set(20, 12), set(20, 12), set(22.5, 12)])]
    // W = 22.5，该重量只有 1 组 < 目标 3 组 → 不加档
    expect(suggestLoad(input({ records }))).toMatchObject({ action: 'hold', weightKg: 22.5 })
  })
})

describe('suggestLoad · 档位与取整边界', () => {
  const maxed = (w: number) => [set(w, 12), set(w, 12), set(w, 12)]

  it('19 kg 用 1 kg 档：加重到 20', () => {
    expect(suggestLoad(input({ records: [rec('2026-12-17', maxed(19))] }))).toMatchObject({
      action: 'increase',
      weightKg: 20,
    })
  })

  it('20 kg 用 2.5 kg 档：加重到 22.5', () => {
    expect(suggestLoad(input({ records: [rec('2026-12-17', maxed(20))] }))).toMatchObject({
      action: 'increase',
      weightKg: 22.5,
    })
  })

  it('20 kg 减档到 17.5', () => {
    const records = [
      rec('2026-12-10', [set(20, 7)]),
      rec('2026-12-17', [set(20, 7)]),
    ]
    expect(suggestLoad(input({ records }))).toMatchObject({ action: 'decrease', weightKg: 17.5 })
  })

  it('减档不低于 1 kg：1.5 kg 减到 1', () => {
    const records = [
      rec('2026-12-10', [set(1.5, 2)]),
      rec('2026-12-17', [set(1.5, 2)]),
    ]
    expect(suggestLoad(input({ records }))).toMatchObject({ action: 'decrease', weightKg: 1 })
  })

  it('W < 1 kg 时减档不高于 W：0.5 kg 减档仍为 0.5', () => {
    const records = [
      rec('2026-12-10', [set(0.5, 2)]),
      rec('2026-12-17', [set(0.5, 2)]),
    ]
    const s = suggestLoad(input({ records }))
    expect(s).toMatchObject({ action: 'decrease' })
    expect(s!.weightKg).toBeLessThanOrEqual(0.5)
  })
})

describe('suggestLoad · 不修改入参', () => {
  it('乱序传入记录也不被排序改写，结果与升序输入一致', () => {
    const records = [
      rec('2026-12-17', [set(20, 12), set(20, 12), set(20, 12)]),
      rec('2026-12-03', [set(18, 10)]),
    ]
    const snapshot = structuredClone(records)
    const s = suggestLoad(input({ records }))
    expect(s).toMatchObject({ action: 'increase', weightKg: 22.5 })
    expect(records).toEqual(snapshot)
  })
})

describe('prefillSet · 带建议的预填优先级', () => {
  const history: ExerciseLogMap = { [BENCH]: [rec('2026-12-17', [set(20, 10), set(20, 11)])] }
  const withToday: ExerciseLogMap = {
    [BENCH]: [rec('2026-12-17', [set(20, 10)]), rec(TODAY, [set(21, 9)])],
  }
  const increase = {
    action: 'increase',
    weightKg: 22.5,
    minReps: 8,
    maxReps: 12,
    reason: '上次每组都做到了上限',
  } as const
  const hold = {
    action: 'hold',
    weightKg: 20,
    minReps: 8,
    maxReps: 12,
    reason: '先把每组做到 12 次再加重',
  } as const
  const decrease = { ...hold, action: 'decrease', reason: '连续两次没做到下限' } as const

  it('今天已有记录时优先今天上一组，忽略建议', () => {
    expect(prefillSet(withToday, BENCH, TODAY, 'weighted', 1, increase)).toEqual(set(21, 9))
  })

  it('加重建议：预填建议重量 + 次数下限', () => {
    expect(prefillSet(history, BENCH, TODAY, 'weighted', 0, increase)).toEqual(set(22.5, 8))
    expect(prefillSet(history, BENCH, TODAY, 'weighted', 1, increase)).toEqual(set(22.5, 8))
  })

  it('保持建议：预填建议重量 + 上次同序号组次数', () => {
    expect(prefillSet(history, BENCH, TODAY, 'weighted', 0, hold)).toEqual(set(20, 10))
    expect(prefillSet(history, BENCH, TODAY, 'weighted', 1, hold)).toEqual(set(20, 11))
  })

  it('减重建议：与保持一致，预填上次同序号组次数', () => {
    expect(prefillSet(history, BENCH, TODAY, 'weighted', 0, decrease)).toEqual(set(20, 10))
  })

  it('上次没有同序号组时取末组次数', () => {
    expect(prefillSet(history, BENCH, TODAY, 'weighted', 4, hold)).toEqual(set(20, 11))
  })

  it('没有建议时维持原行为：上次记录 > 空', () => {
    expect(prefillSet(history, BENCH, TODAY, 'weighted', 0)).toEqual(set(20, 10))
    expect(prefillSet({}, BENCH, TODAY, 'weighted', 0, null)).toEqual(set(null, null))
  })

  it('自重动作即使传入建议也剥离重量', () => {
    expect(prefillSet(history, BENCH, TODAY, 'bodyweight', 0, increase)).toEqual(set(null, 10))
  })
})
