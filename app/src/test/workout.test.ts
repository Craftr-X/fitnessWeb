import { describe, expect, it } from 'vitest'
import type { CheckMap, ExerciseLogMap, ExerciseLogRecord, WeekPlan, WorkoutSet } from '@/types'
import {
  appendSet,
  buildWorkoutSteps,
  checkKey,
  initialStepIndex,
  isSessionPr,
  markChecked,
  nextOpenStepIndex,
  prefillSet,
  removeSetAt,
  restSeconds,
  summarizeWorkout,
  updateSetAt,
  validateSet,
} from '@/lib/workout'

const TODAY = '2026-12-22'
const LAST = '2026-12-15'
const OLDER = '2026-12-08'

const BENCH = '哑铃卧推'
const PUSHUP = '俯卧撑'
const PLANK = '平板支撑'

const set = (weightKg: number | null, reps: number | null): WorkoutSet => ({ weightKg, reps })

const rec = (date: string, sets: WorkoutSet[], week = 1): ExerciseLogRecord => ({ date, week, sets })

/** 周一：热身 / 负重 / 自重 / 时间 / 拉伸；周二休息且无动作 */
const plan: WeekPlan = {
  week: 3,
  startDate: '2026-12-21',
  adjustmentNote: '',
  days: [
    {
      day: '周一',
      focus: '胸',
      type: 'strength',
      exercises: [
        { name: '热身：开合跳', sets: '5 分钟' },
        { name: BENCH, sets: '3 组 × 8-12 次' },
        { name: PUSHUP, sets: '3 组 × 10-12 次' },
        { name: PLANK, sets: '3 组 × 45 秒' },
        { name: '拉伸', sets: '10 分钟' },
      ],
    },
    { day: '周二', focus: '休息', type: 'rest', exercises: [] },
  ],
}

const checked = (...exIdx: number[]): CheckMap =>
  Object.fromEntries(exIdx.map((i) => [checkKey(3, 0, i), true]))

const stepsFor = (checks: CheckMap = {}, logs: ExerciseLogMap = {}) =>
  buildWorkoutSteps(plan, 0, checks, logs, TODAY)

describe('checkKey', () => {
  it('周次:日序号:动作序号', () => {
    expect(checkKey(3, 0, 4)).toBe('3:0:4')
  })
})

describe('buildWorkoutSteps', () => {
  it('热身 / 拉伸为 single，记组动作为 sets', () => {
    const steps = stepsFor()
    expect(steps.map((s) => s.index)).toEqual([0, 1, 2, 3, 4])
    expect(steps.map((s) => s.kind)).toEqual(['single', 'sets', 'sets', 'sets', 'single'])
    expect(steps.map((s) => s.loadType)).toEqual([null, 'weighted', 'bodyweight', 'timed', null])
    expect(steps.map((s) => s.target)).toEqual([
      null,
      { count: 3, repsHint: '8-12 次' },
      { count: 3, repsHint: '10-12 次' },
      { count: 3, repsHint: '45 秒' },
      null,
    ])
    expect(steps[1].exercise).toEqual(plan.days[0].exercises[1])
  })

  it('checked 按当前周打卡键，loggedSets 只取训练日期当天', () => {
    const logs: ExerciseLogMap = {
      [BENCH]: [rec(LAST, [set(20, 10)]), rec(TODAY, [set(22.5, 8), set(22.5, 7)])],
      [PUSHUP]: [rec(LAST, [set(null, 12)])],
    }
    const steps = stepsFor({ ...checked(0), '2:0:1': true }, logs)
    expect(steps.map((s) => s.checked)).toEqual([true, false, false, false, false])
    expect(steps.map((s) => s.loggedSets)).toEqual([[], [set(22.5, 8), set(22.5, 7)], [], [], []])
  })

  it('single 步骤即使同名有记录，loggedSets 也恒为空', () => {
    const logs: ExerciseLogMap = { 拉伸: [rec(TODAY, [set(null, 1)])] }
    expect(stepsFor({}, logs)[4].loggedSets).toEqual([])
  })

  it('dayIdx 越界返回空数组', () => {
    expect(buildWorkoutSteps(plan, -1, {}, {}, TODAY)).toEqual([])
    expect(buildWorkoutSteps(plan, 7, {}, {}, TODAY)).toEqual([])
  })
})

describe('initialStepIndex', () => {
  it('有做到一半的动作时优先它，即使前面有跳过的步骤', () => {
    const steps = stepsFor({}, { [PUSHUP]: [rec(TODAY, [set(null, 10)])] })
    expect(initialStepIndex(steps)).toBe(2)
  })

  it('没有做到一半的动作时取第一个未打卡', () => {
    expect(initialStepIndex(stepsFor(checked(0, 1)))).toBe(2)
  })

  it('已打卡的动作组数不足也不算做到一半', () => {
    const steps = stepsFor(checked(2), { [PUSHUP]: [rec(TODAY, [set(null, 10)])] })
    expect(initialStepIndex(steps)).toBe(0)
  })

  it('已达目标组数但未打卡的不算做到一半', () => {
    const full = [set(null, 10), set(null, 10), set(null, 10)]
    const steps = stepsFor({}, { [PUSHUP]: [rec(TODAY, full)] })
    expect(initialStepIndex(steps)).toBe(0)
  })

  it('全部打卡返回 null', () => {
    expect(initialStepIndex(stepsFor(checked(0, 1, 2, 3, 4)))).toBeNull()
  })
})

describe('nextOpenStepIndex', () => {
  it('向后找下一个未打卡步骤', () => {
    expect(nextOpenStepIndex(stepsFor(checked(2)), 1)).toBe(3)
  })

  it('到末尾后从头绕回', () => {
    expect(nextOpenStepIndex(stepsFor(checked(0, 4)), 3)).toBe(1)
  })

  it('不含 from', () => {
    expect(nextOpenStepIndex(stepsFor(checked(0, 1, 3, 4)), 2)).toBeNull()
  })

  it('全部打卡返回 null', () => {
    expect(nextOpenStepIndex(stepsFor(checked(0, 1, 2, 3, 4)), 0)).toBeNull()
  })
})

describe('prefillSet', () => {
  const history: ExerciseLogMap = {
    [BENCH]: [rec(OLDER, [set(15, 15)]), rec(LAST, [set(20, 12), set(22.5, 10)])],
  }
  const withToday: ExerciseLogMap = {
    [BENCH]: [...history[BENCH], rec(TODAY, [set(25, 6)])],
  }

  it('今天上一组优先', () => {
    expect(prefillSet(withToday, BENCH, TODAY, 'weighted', 1)).toEqual(set(25, 6))
  })

  it('今天没有上一组时取上次训练的同序号组', () => {
    expect(prefillSet(history, BENCH, TODAY, 'weighted', 0)).toEqual(set(20, 12))
    expect(prefillSet(history, BENCH, TODAY, 'weighted', 1)).toEqual(set(22.5, 10))
  })

  it('上次没有同序号组时取上次最后一组', () => {
    expect(prefillSet(history, BENCH, TODAY, 'weighted', 4)).toEqual(set(22.5, 10))
  })

  it('无来源时两个字段都是 null', () => {
    expect(prefillSet({}, BENCH, TODAY, 'weighted', 0)).toEqual(set(null, null))
  })

  it('训练日期之后的记录不作为来源', () => {
    const logs: ExerciseLogMap = { [BENCH]: [rec('2026-12-29', [set(40, 5)])] }
    expect(prefillSet(logs, BENCH, TODAY, 'weighted', 0)).toEqual(set(null, null))
  })

  it.each(['bodyweight', 'timed'] as const)('%s 剥离旧重量', (loadType) => {
    expect(prefillSet(history, BENCH, TODAY, loadType, 0)).toEqual(set(null, 12))
    expect(prefillSet(withToday, BENCH, TODAY, loadType, 1)).toEqual(set(null, 6))
  })
})

describe('validateSet', () => {
  it('负重：重量和次数都大于 0 才通过', () => {
    expect(validateSet(set(2.5, 1), 'weighted')).toBeNull()
    for (const weight of [0, null, -5]) {
      expect(validateSet(set(weight, 10), 'weighted')).toBe('请填写大于 0 的重量')
    }
    for (const reps of [0, null, -1]) {
      expect(validateSet(set(20, reps), 'weighted')).toBe('请填写大于 0 的次数')
    }
  })

  it('自重：只要求次数', () => {
    expect(validateSet(set(null, 12), 'bodyweight')).toBeNull()
    for (const reps of [0, null, -1]) {
      expect(validateSet(set(null, reps), 'bodyweight')).toBe('请填写大于 0 的次数')
    }
  })

  it('时间类：只要求秒数', () => {
    expect(validateSet(set(null, 45), 'timed')).toBeNull()
    for (const reps of [0, null, -1]) {
      expect(validateSet(set(null, reps), 'timed')).toBe('请填写大于 0 的秒数')
    }
  })
})

describe('appendSet / updateSetAt / removeSetAt', () => {
  const past = rec(LAST, [set(20, 10)], 2)
  const threeToday: ExerciseLogMap = {
    [BENCH]: [past, rec(TODAY, [set(20, 10), set(22.5, 8), set(25, 6)], 3)],
  }

  it('连续追加，历史记录不受影响，不修改入参', () => {
    const logs: ExerciseLogMap = { [BENCH]: [past] }
    const snapshot = structuredClone(logs)
    const first = appendSet(logs, BENCH, TODAY, 3, set(20, 10), 'weighted')
    const firstSnapshot = structuredClone(first)
    const second = appendSet(first, BENCH, TODAY, 3, set(22.5, 8), 'weighted')

    expect(second[BENCH]).toEqual([past, rec(TODAY, [set(20, 10), set(22.5, 8)], 3)])
    expect(logs).toEqual(snapshot)
    expect(first).toEqual(firstSnapshot)
  })

  it.each(['bodyweight', 'timed'] as const)('%s 存 weightKg=null，当天旧重量一并剥离', (loadType) => {
    const logs: ExerciseLogMap = { [PUSHUP]: [rec(LAST, [set(5, 10)]), rec(TODAY, [set(5, 10)])] }
    const appended = appendSet(logs, PUSHUP, TODAY, 1, set(8, 12), loadType)
    expect(appended[PUSHUP]).toEqual([
      rec(LAST, [set(5, 10)]),
      rec(TODAY, [set(null, 10), set(null, 12)]),
    ])
    const updated = updateSetAt(logs, PUSHUP, TODAY, 0, set(8, 15), loadType)
    expect(updated[PUSHUP][1].sets).toEqual([set(null, 15)])
  })

  it('修改中间组', () => {
    const snapshot = structuredClone(threeToday)
    const next = updateSetAt(threeToday, BENCH, TODAY, 1, set(24, 9), 'weighted')
    expect(next[BENCH]).toEqual([past, rec(TODAY, [set(20, 10), set(24, 9), set(25, 6)], 3)])
    expect(threeToday).toEqual(snapshot)
  })

  it('删中间组', () => {
    const snapshot = structuredClone(threeToday)
    const next = removeSetAt(threeToday, BENCH, TODAY, 1)
    expect(next[BENCH]).toEqual([past, rec(TODAY, [set(20, 10), set(25, 6)], 3)])
    expect(threeToday).toEqual(snapshot)
  })

  it('删到 0 组时移除当天记录，保留历史', () => {
    const logs: ExerciseLogMap = { [BENCH]: [past, rec(TODAY, [set(20, 10)], 3)] }
    const snapshot = structuredClone(logs)
    expect(removeSetAt(logs, BENCH, TODAY, 0)).toEqual({ [BENCH]: [past] })
    expect(logs).toEqual(snapshot)
  })

  it('删到 0 组且没有历史时连动作键一起移除', () => {
    const logs: ExerciseLogMap = { [BENCH]: [rec(TODAY, [set(20, 10)])] }
    expect(removeSetAt(logs, BENCH, TODAY, 0)).toEqual({})
  })

  it('序号越界或当天无记录时原样返回', () => {
    for (const index of [-1, 3, 1.5]) {
      expect(updateSetAt(threeToday, BENCH, TODAY, index, set(30, 5), 'weighted')).toBe(threeToday)
      expect(removeSetAt(threeToday, BENCH, TODAY, index)).toBe(threeToday)
    }
    expect(updateSetAt(threeToday, PUSHUP, TODAY, 0, set(null, 5), 'bodyweight')).toBe(threeToday)
    expect(removeSetAt(threeToday, PUSHUP, TODAY, 0)).toBe(threeToday)
  })
})

describe('markChecked', () => {
  it('首次打卡 changed=true，不修改入参', () => {
    const checks: CheckMap = { '3:0:0': true }
    const result = markChecked(checks, '3:0:1')
    expect(result).toEqual({ checks: { '3:0:0': true, '3:0:1': true }, changed: true })
    expect(checks).toEqual({ '3:0:0': true })
  })

  it('已打卡时 changed=false 且返回原引用', () => {
    const checks: CheckMap = { '3:0:0': true }
    const result = markChecked(checks, '3:0:0')
    expect(result.changed).toBe(false)
    expect(result.checks).toBe(checks)
  })
})

describe('restSeconds', () => {
  it('减脂 45 秒，其余和未设置 75 秒', () => {
    expect(restSeconds('lose')).toBe(45)
    expect(restSeconds('gain')).toBe(75)
    expect(restSeconds('recomp')).toBe(75)
    expect(restSeconds('maintain')).toBe(75)
    expect(restSeconds(undefined)).toBe(75)
  })
})

describe('isSessionPr', () => {
  const history = [rec(OLDER, [set(30, 5)]), rec(LAST, [set(25, 8)])]

  it('没有历史时恒为 false（首次练逐组加重不误报）', () => {
    expect(isSessionPr([], TODAY, 20)).toBe(false)
    expect(isSessionPr([rec(TODAY, [set(20, 10)])], TODAY, 25)).toBe(false)
  })

  it('超过历史最大为 true', () => {
    expect(isSessionPr(history, TODAY, 32.5)).toBe(true)
  })

  it('持平或低于历史最大为 false', () => {
    expect(isSessionPr(history, TODAY, 30)).toBe(false)
    expect(isSessionPr(history, TODAY, 27.5)).toBe(false)
  })

  it('同一场内已有更高或相同重量时为 false', () => {
    const records = [...history, rec(TODAY, [set(35, 5)])]
    expect(isSessionPr(records, TODAY, 35)).toBe(false)
    expect(isSessionPr(records, TODAY, 32.5)).toBe(false)
  })

  it('同一场再次刷新为 true', () => {
    const records = [...history, rec(TODAY, [set(32.5, 5)])]
    expect(isSessionPr(records, TODAY, 35)).toBe(true)
  })

  it('weightKg 为 null 时 false', () => {
    expect(isSessionPr(history, TODAY, null)).toBe(false)
  })

  it('训练日期之后的记录不算基线', () => {
    const records = [...history, rec('2026-12-29', [set(100, 1)])]
    expect(isSessionPr(records, TODAY, 32.5)).toBe(true)
  })
})

describe('summarizeWorkout', () => {
  const logs: ExerciseLogMap = {
    [BENCH]: [
      rec(OLDER, [set(30, 5)]),
      rec(LAST, [set(25, 8), set(22.5, 10)]),
      rec(TODAY, [set(30, 10), set(32.5, 4)]),
    ],
    [PUSHUP]: [rec(LAST, [set(null, 10), set(null, 12)]), rec(TODAY, [set(5, 15), set(null, 11)])],
    [PLANK]: [rec(TODAY, [set(null, 45), set(null, 60)])],
  }

  it('完成数、总组数、只计负重的容量、三种负荷的 best / previousBest / isPr', () => {
    const steps = stepsFor(checked(0, 1, 2), logs)
    expect(summarizeWorkout(steps, logs, TODAY)).toEqual({
      doneCount: 3,
      totalCount: 5,
      setCount: 6,
      volumeKg: 30 * 10 + 32.5 * 4,
      exercises: [
        {
          name: BENCH,
          loadType: 'weighted',
          sets: [set(30, 10), set(32.5, 4)],
          best: 32.5,
          previousBest: 25,
          isPr: true,
        },
        {
          name: PUSHUP,
          loadType: 'bodyweight',
          sets: [set(5, 15), set(null, 11)],
          best: 15,
          previousBest: 12,
          isPr: false,
        },
        {
          name: PLANK,
          loadType: 'timed',
          sets: [set(null, 45), set(null, 60)],
          best: 60,
          previousBest: null,
          isPr: false,
        },
      ],
    })
  })

  it('负重动作首次练：previousBest=null 且不算新纪录', () => {
    const first: ExerciseLogMap = { [BENCH]: [rec(TODAY, [set(20, 10), set(25, 8)])] }
    const [bench] = summarizeWorkout(stepsFor({}, first), first, TODAY).exercises
    expect(bench).toMatchObject({ best: 25, previousBest: null, isPr: false })
  })

  it('超过上次但未超过历史最大不算新纪录', () => {
    const l: ExerciseLogMap = {
      [BENCH]: [rec(OLDER, [set(30, 5)]), rec(LAST, [set(25, 8)]), rec(TODAY, [set(30, 5)])],
    }
    const [bench] = summarizeWorkout(stepsFor({}, l), l, TODAY).exercises
    expect(bench).toMatchObject({ best: 30, previousBest: 25, isPr: false })
  })

  it('只含当天有记录的记组动作', () => {
    const l: ExerciseLogMap = { [BENCH]: [rec(LAST, [set(25, 8)])] }
    expect(summarizeWorkout(stepsFor(checked(0, 4), l), l, TODAY)).toEqual({
      doneCount: 2,
      totalCount: 5,
      setCount: 0,
      volumeKg: 0,
      exercises: [],
    })
  })

  it('同一天出现同名动作时记录只汇总一次', () => {
    const l: ExerciseLogMap = { [BENCH]: [rec(TODAY, [set(20, 10)])] }
    const steps = stepsFor({}, l)
    const summary = summarizeWorkout([...steps, { ...steps[1], index: 5 }], l, TODAY)
    expect(summary).toMatchObject({ totalCount: 6, setCount: 1, volumeKg: 200 })
    expect(summary.exercises).toHaveLength(1)
  })
})
