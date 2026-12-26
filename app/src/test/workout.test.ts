import { describe, expect, it } from 'vitest'
import type { CheckMap, ExerciseLogMap, ExerciseLogRecord, WeekFeedback, WeekPlan, WorkoutSet } from '@/types'
import { calcWeekProgress } from '@/lib/store'
import {
  appendSet,
  buildWorkoutSteps,
  checkKey,
  classifyTodayCard,
  findNextIncompleteDay,
  getFeedbackEntryState,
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

const fullWeekPlan = (overrides: Partial<WeekPlan> = {}): WeekPlan => ({
  week: 3,
  startDate: '2026-12-21', // 周一
  adjustmentNote: '',
  days: [
    {
      day: '周一',
      focus: '胸',
      type: 'strength',
      exercises: [
        { name: BENCH, sets: '3 组 × 8-12 次' },
        { name: PUSHUP, sets: '3 组 × 10-12 次' },
      ],
    },
    { day: '周二', focus: '休息', type: 'rest', exercises: [], tip: '保证睡眠与补水' },
    {
      day: '周三',
      focus: '背',
      type: 'strength',
      exercises: [
        { name: '哑铃划船', sets: '3 组 × 10 次' },
        { name: PLANK, sets: '3 组 × 45 秒' },
      ],
    },
    { day: '周四', focus: '异常空训练日', type: 'strength', exercises: [] },
    {
      day: '周五',
      focus: '有氧',
      type: 'sport',
      exercises: [{ name: '慢跑', sets: '30 分钟' }],
    },
    { day: '周六', focus: '休息', type: 'rest', exercises: [] },
    { day: '周日', focus: '主动恢复', type: 'rest', exercises: [], tip: '轻度拉伸与复盘' },
  ],
  ...overrides,
})

const feedbackOf = (week: number, cycleId?: string): WeekFeedback => ({
  week,
  date: '2026-12-27',
  completion: 80,
  difficulty: 3,
  soreness: [],
  sleep: '良好',
  diet: '达标',
  note: '',
  ...(cycleId !== undefined ? { cycleId } : {}),
})

describe('findNextIncompleteDay', () => {
  it('优先返回 todayIdx 之后最近的未完成训练日，跳过休息日、空动作日与已全部打卡日', () => {
    const wp = fullWeekPlan()
    const checks: CheckMap = {
      [checkKey(3, 2, 0)]: true,
      [checkKey(3, 2, 1)]: true,
    }
    expect(findNextIncompleteDay(wp, 0, checks)).toBe(4)
  })

  it('todayIdx 之后无未完成训练日时，回绕到 0..todayIdx-1', () => {
    const wp = fullWeekPlan()
    const checks: CheckMap = {
      [checkKey(3, 4, 0)]: true,
    }
    expect(findNextIncompleteDay(wp, 5, checks)).toBe(0)
  })

  it('回绕查找不包含 todayIdx 本身', () => {
    const wp = fullWeekPlan()
    const checks: CheckMap = {
      [checkKey(3, 2, 0)]: true,
      [checkKey(3, 2, 1)]: true,
      [checkKey(3, 4, 0)]: true,
    }
    expect(findNextIncompleteDay(wp, 0, checks)).toBeNull()
  })

  it('部分打卡的训练日仍视为未完成', () => {
    const wp = fullWeekPlan()
    const checks: CheckMap = {
      [checkKey(3, 2, 0)]: true,
    }
    expect(findNextIncompleteDay(wp, 1, checks)).toBe(2)
  })

  it('忽略其他周次的打卡键，只按当前 weekPlan.week 判定', () => {
    const wp = fullWeekPlan({ week: 3 })
    const checks: CheckMap = {
      [checkKey(2, 2, 0)]: true,
      [checkKey(2, 2, 1)]: true,
    }
    expect(findNextIncompleteDay(wp, 1, checks)).toBe(2)
  })

  it('全周练完或全周无动作时返回 null', () => {
    const wp = fullWeekPlan()
    const allDone: CheckMap = {
      [checkKey(3, 0, 0)]: true,
      [checkKey(3, 0, 1)]: true,
      [checkKey(3, 2, 0)]: true,
      [checkKey(3, 2, 1)]: true,
      [checkKey(3, 4, 0)]: true,
    }
    expect(findNextIncompleteDay(wp, 1, allDone)).toBeNull()

    const allRest = fullWeekPlan({
      days: fullWeekPlan().days.map((d) => ({ ...d, type: 'rest', exercises: [] })),
    })
    expect(findNextIncompleteDay(allRest, 0, {})).toBeNull()
  })

  it('days 为空返回 null；todayIdx 越界时钳制到合法范围不崩溃', () => {
    expect(findNextIncompleteDay(fullWeekPlan({ days: [] }), 0, {})).toBeNull()
    const wp = fullWeekPlan()
    // -1 钳制到 0，向后找到第 2 天（周三）
    expect(findNextIncompleteDay(wp, -1, {})).toBe(2)
    // 99 钳制到 6，向后无，回绕从 0 找到第 0 天（周一）
    expect(findNextIncompleteDay(wp, 99, {})).toBe(0)
  })
})

describe('classifyTodayCard', () => {
  it('优先级最高：weekPlan.startDate > today 返回 future（即使当天有课已打卡或 week=1 休息）', () => {
    const wp = fullWeekPlan({ week: 2, startDate: '2026-12-28' })
    const checks: CheckMap = {
      [checkKey(2, 0, 0)]: true,
      [checkKey(2, 0, 1)]: true,
    }
    expect(
      classifyTodayCard({ weekPlan: wp, todayIdx: 0, today: '2026-12-27', checks, setLogs: {} }),
    ).toMatchObject({ kind: 'future', week: 2, startDate: '2026-12-28' })

    const w1Rest = fullWeekPlan({ week: 1, startDate: '2026-12-28' })
    expect(
      classifyTodayCard({ weekPlan: w1Rest, todayIdx: 1, today: '2026-12-27', checks: {}, setLogs: {} }),
    ).toMatchObject({ kind: 'future', week: 1, startDate: '2026-12-28' })
  })

  it('今天有课且全部已打卡返回 done，并汇总 doneCount / totalCount / setCount / volumeKg', () => {
    const wp = fullWeekPlan()
    const checks: CheckMap = {
      [checkKey(3, 0, 0)]: true,
      [checkKey(3, 0, 1)]: true,
    }
    const setLogs: ExerciseLogMap = {
      [BENCH]: [rec('2026-12-21', [set(20, 10), set(22.5, 8)], 3)],
      [PUSHUP]: [rec('2026-12-21', [set(null, 12)], 3)],
    }
    const state = classifyTodayCard({
      weekPlan: wp,
      todayIdx: 0,
      today: '2026-12-21',
      checks,
      setLogs,
    })
    expect(state).toMatchObject({
      kind: 'done',
      summary: {
        doneCount: 2,
        totalCount: 2,
        setCount: 3,
        volumeKg: 20 * 10 + 22.5 * 8,
      },
    })
  })

  it('今天有课且部分打卡返回 in_progress 并给出已完成步骤数', () => {
    const wp = fullWeekPlan()
    const checks: CheckMap = { [checkKey(3, 0, 0)]: true }
    const state = classifyTodayCard({
      weekPlan: wp,
      todayIdx: 0,
      today: '2026-12-21',
      checks,
      setLogs: {},
    })
    expect(state).toMatchObject({
      kind: 'in_progress',
      doneCount: 1,
      totalCount: 2,
    })
  })

  it('仅当天有组记录但无打卡也算 in_progress（doneCount 为 0）', () => {
    const wp = fullWeekPlan()
    const setLogs: ExerciseLogMap = {
      [BENCH]: [rec('2026-12-21', [set(20, 10)], 3)],
    }
    const state = classifyTodayCard({
      weekPlan: wp,
      todayIdx: 0,
      today: '2026-12-21',
      checks: {},
      setLogs,
    })
    expect(state).toMatchObject({
      kind: 'in_progress',
      doneCount: 0,
      totalCount: 2,
    })
  })

  it('昨天的组记录不触发今天 in_progress，返回 ready', () => {
    const wp = fullWeekPlan()
    const setLogs: ExerciseLogMap = {
      [BENCH]: [rec('2026-12-20', [set(20, 10)], 2)],
    }
    const state = classifyTodayCard({
      weekPlan: wp,
      todayIdx: 0,
      today: '2026-12-21',
      checks: {},
      setLogs,
    })
    expect(state).toMatchObject({ kind: 'ready' })
  })

  it('今天有课且未开始返回 ready', () => {
    const wp = fullWeekPlan()
    const state = classifyTodayCard({
      weekPlan: wp,
      todayIdx: 0,
      today: '2026-12-21',
      checks: {},
      setLogs: {},
    })
    expect(state).toMatchObject({ kind: 'ready' })
    if (state.kind === 'ready') {
      expect(state.steps).toHaveLength(2)
    }
  })

  it('week=1 今天休息且本周零打卡返回 first_week_rest，并指向下一节未完成课', () => {
    const wp = fullWeekPlan({ week: 1 })
    const state = classifyTodayCard({
      weekPlan: wp,
      todayIdx: 1,
      today: '2026-12-22',
      checks: {},
      setLogs: {},
    })
    expect(state).toMatchObject({ kind: 'first_week_rest', nextDayIdx: 2 })
  })

  it('week=1 全周无训练课时 first_week_rest 的 nextDayIdx 为 null', () => {
    const wp = fullWeekPlan({
      week: 1,
      days: fullWeekPlan().days.map((d) => ({ ...d, type: 'rest', exercises: [] })),
    })
    const state = classifyTodayCard({
      weekPlan: wp,
      todayIdx: 1,
      today: '2026-12-22',
      checks: {},
      setLogs: {},
    })
    expect(state).toMatchObject({ kind: 'first_week_rest', nextDayIdx: null })
  })

  it('空动作非休息日降级不卡死：week=1 零打卡为 first_week_rest，否则为 rest', () => {
    const w1 = fullWeekPlan({ week: 1 })
    expect(
      classifyTodayCard({ weekPlan: w1, todayIdx: 3, today: '2026-12-24', checks: {}, setLogs: {} }),
    ).toMatchObject({ kind: 'first_week_rest', nextDayIdx: 4 })

    const w3 = fullWeekPlan({ week: 3 })
    expect(
      classifyTodayCard({ weekPlan: w3, todayIdx: 3, today: '2026-12-24', checks: {}, setLogs: {} }),
    ).toMatchObject({ kind: 'rest', nextDayIdx: 4 })
  })

  it('week=1 已有打卡的休息日与 week>1 的休息日返回 rest，并带下一节与恢复建议', () => {
    const w1 = fullWeekPlan({ week: 1 })
    const state1 = classifyTodayCard({
      weekPlan: w1,
      todayIdx: 1,
      today: '2026-12-22',
      checks: { [checkKey(1, 0, 0)]: true },
      setLogs: {},
    })
    expect(state1).toMatchObject({ kind: 'rest', nextDayIdx: 2, tip: '保证睡眠与补水' })

    const w3 = fullWeekPlan({ week: 3 })
    const state3 = classifyTodayCard({
      weekPlan: w3,
      todayIdx: 1,
      today: '2026-12-22',
      checks: {},
      setLogs: {},
    })
    expect(state3).toMatchObject({ kind: 'rest', nextDayIdx: 2, tip: '保证睡眠与补水' })
  })

  it('休息日且全周已练完时返回 rest 且 nextDayIdx 为 null', () => {
    const wp = fullWeekPlan({ week: 3 })
    const allDone: CheckMap = {
      [checkKey(3, 0, 0)]: true,
      [checkKey(3, 0, 1)]: true,
      [checkKey(3, 2, 0)]: true,
      [checkKey(3, 2, 1)]: true,
      [checkKey(3, 4, 0)]: true,
    }
    expect(
      classifyTodayCard({ weekPlan: wp, todayIdx: 6, today: '2026-12-27', checks: allDone, setLogs: {} }),
    ).toMatchObject({ kind: 'rest', nextDayIdx: null })
  })

  it('todayIdx 越界或带动作的休息日按休息日降级，不崩溃', () => {
    const wp = fullWeekPlan({ week: 1 })
    expect(
      classifyTodayCard({ weekPlan: wp, todayIdx: 9, today: '2026-12-22', checks: {}, setLogs: {} }),
    ).toMatchObject({ kind: 'first_week_rest', nextDayIdx: 0 })

    const restWithExercises = fullWeekPlan({
      week: 2,
      days: fullWeekPlan().days.map((d, i) =>
        i === 1 ? { ...d, exercises: [{ name: '泡沫轴放松', sets: '10 分钟' }] } : d,
      ),
    })
    expect(
      classifyTodayCard({
        weekPlan: restWithExercises,
        todayIdx: 1,
        today: '2026-12-22',
        checks: {},
        setLogs: {},
      }),
    ).toMatchObject({ kind: 'rest', nextDayIdx: 2 })
  })
})

describe('getFeedbackEntryState', () => {
  it('weekPlan.startDate > today 返回 none（隐藏所有反馈入口）', () => {
    const wp = fullWeekPlan({ week: 2, startDate: '2026-12-28' })
    expect(
      getFeedbackEntryState({
        weekPlan: wp,
        todayIdx: 6,
        today: '2026-12-27',
        checks: { [checkKey(2, 0, 0)]: true },
        feedbacks: [],
        todayStateKind: 'future',
      }),
    ).toEqual({ kind: 'none' })
  })

  it('周日 week=1 且本周零打卡不出现周日反馈大卡，返回低调入口', () => {
    const wp = fullWeekPlan({ week: 1 })
    expect(
      getFeedbackEntryState({
        weekPlan: wp,
        todayIdx: 6,
        today: '2026-12-27',
        checks: {},
        feedbacks: [],
        todayStateKind: 'first_week_rest',
      }),
    ).toEqual({ kind: 'subtle', filled: false })
  })

  it('周日 week=1 但本周有打卡时返回周日卡（休息日设为主按钮）', () => {
    const wp = fullWeekPlan({ week: 1 })
    expect(
      getFeedbackEntryState({
        weekPlan: wp,
        todayIdx: 6,
        today: '2026-12-27',
        checks: { [checkKey(1, 0, 0)]: true },
        feedbacks: [],
        todayStateKind: 'rest',
      }),
    ).toEqual({ kind: 'sunday_card', filled: false, primary: true })

    expect(
      getFeedbackEntryState({
        weekPlan: wp,
        todayIdx: 6,
        today: '2026-12-27',
        checks: { [checkKey(1, 0, 0)]: true },
        feedbacks: [],
        todayStateKind: 'ready',
      }),
    ).toEqual({ kind: 'sunday_card', filled: false, primary: false })
  })

  it('周日 week>1：休息日或当天训练已完成为主按钮，训练未完成为次按钮', () => {
    const wp = fullWeekPlan({ week: 2 })
    for (const todayStateKind of ['rest', 'first_week_rest', 'done'] as const) {
      expect(
        getFeedbackEntryState({
          weekPlan: wp,
          todayIdx: 6,
          today: '2026-12-27',
          checks: {},
          feedbacks: [],
          todayStateKind,
        }),
      ).toEqual({ kind: 'sunday_card', filled: false, primary: true })
    }

    for (const todayStateKind of ['ready', 'in_progress'] as const) {
      expect(
        getFeedbackEntryState({
          weekPlan: wp,
          todayIdx: 6,
          today: '2026-12-27',
          checks: {},
          feedbacks: [],
          todayStateKind,
        }),
      ).toEqual({ kind: 'sunday_card', filled: false, primary: false })
    }
  })

  it('周日已填过本周反馈时标记 filled=true 且降为次按钮', () => {
    const wp = fullWeekPlan({ week: 2, cycleId: 'c2' })
    expect(
      getFeedbackEntryState({
        weekPlan: wp,
        todayIdx: 6,
        today: '2026-12-27',
        checks: {},
        feedbacks: [feedbackOf(2, 'c2')],
        todayStateKind: 'rest',
      }),
    ).toEqual({ kind: 'sunday_card', filled: true, primary: false })
  })

  it('隔离旧 cycleId 的同周次反馈，不误判为已填', () => {
    const wp = fullWeekPlan({ week: 2, cycleId: 'c2' })
    expect(
      getFeedbackEntryState({
        weekPlan: wp,
        todayIdx: 6,
        today: '2026-12-27',
        checks: {},
        feedbacks: [feedbackOf(2, 'c1'), feedbackOf(2)],
        todayStateKind: 'rest',
      }),
    ).toEqual({ kind: 'sunday_card', filled: false, primary: true })
  })

  it('周一至周六返回低调入口，并正确反映本周是否已填', () => {
    const wp = fullWeekPlan({ week: 3, cycleId: 'c3' })
    for (const todayIdx of [0, 1, 2, 3, 4, 5]) {
      expect(
        getFeedbackEntryState({
          weekPlan: wp,
          todayIdx,
          today: '2026-12-22',
          checks: { [checkKey(3, 0, 0)]: true },
          feedbacks: [],
          todayStateKind: 'ready',
        }),
      ).toEqual({ kind: 'subtle', filled: false })
    }

    expect(
      getFeedbackEntryState({
        weekPlan: wp,
        todayIdx: 2,
        today: '2026-12-23',
        checks: {},
        feedbacks: [feedbackOf(3, 'c3')],
        todayStateKind: 'ready',
      }),
    ).toEqual({ kind: 'subtle', filled: true })
  })

  it('周日有力量课时 calcWeekProgress 计入周日，getFeedbackEntryState 正常保留周日反馈入口', () => {
    const base = fullWeekPlan({ week: 2 })
    const withSunday = {
      ...base,
      days: base.days.map((d, i) =>
        i === 6
          ? {
              day: '周日',
              focus: '腿 + 臀',
              type: 'strength' as const,
              exercises: [
                { name: '热身：开合跳', sets: '5 分钟' },
                { name: '哑铃高脚杯深蹲', sets: '3 组 × 10-12 次', loadType: 'weighted' as const },
              ],
            }
          : d,
      ),
    }

    const checks: CheckMap = { [checkKey(2, 6, 0)]: true }
    const progress = calcWeekProgress(withSunday, checks)
    expect(progress.total).toBe(7)
    expect(progress.done).toBe(1)
    expect(progress.dayChecked[6]).toBe(true)

    expect(
      getFeedbackEntryState({
        weekPlan: withSunday,
        todayIdx: 6,
        today: '2026-12-27',
        checks,
        feedbacks: [],
        todayStateKind: 'in_progress',
      }),
    ).toEqual({ kind: 'sunday_card', filled: false, primary: false })

    expect(
      getFeedbackEntryState({
        weekPlan: withSunday,
        todayIdx: 6,
        today: '2026-12-27',
        checks: { ...checks, [checkKey(2, 6, 1)]: true },
        feedbacks: [],
        todayStateKind: 'done',
      }),
    ).toEqual({ kind: 'sunday_card', filled: false, primary: true })
  })
})
