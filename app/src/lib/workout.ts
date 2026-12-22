import type {
  CheckMap,
  Exercise,
  ExerciseLogMap,
  ExerciseLogRecord,
  LoadType,
  WeekPlan,
  WeightGoal,
  WorkoutSet,
} from '@/types'
import {
  exerciseWeekStats,
  getLastLogBefore,
  getLogForDate,
  inferLoadType,
  parseSetTarget,
  removeExerciseLog,
  upsertExerciseLog,
} from '@/lib/store'
import type { SetTarget } from '@/lib/store'
import { allTimeMaxWeight, isNewPr } from '@/lib/setLogTrend'

export interface WorkoutStep {
  index: number // 在 day.exercises 中的序号
  exercise: Exercise
  kind: 'sets' | 'single'
  target: SetTarget | null // kind='sets' 时有值
  loadType: LoadType | null // kind='sets' 时有值
  checked: boolean
  loggedSets: WorkoutSet[] // 训练日期当天已记录的组；single 恒为 []
}

export function checkKey(week: number, dayIdx: number, exIdx: number): string {
  return `${week}:${dayIdx}:${exIdx}`
}

export function buildWorkoutSteps(
  plan: WeekPlan,
  dayIdx: number,
  checks: CheckMap,
  logs: ExerciseLogMap,
  date: string,
): WorkoutStep[] {
  const exercises = plan.days[dayIdx]?.exercises ?? []
  return exercises.map((exercise, index) => {
    const target = parseSetTarget(exercise.sets)
    return {
      index,
      exercise,
      kind: target ? 'sets' : 'single',
      target,
      loadType: target ? inferLoadType(exercise) : null,
      checked: !!checks[checkKey(plan.week, dayIdx, index)],
      loggedSets: target ? (getLogForDate(logs, exercise.name, date)?.sets ?? []) : [],
    }
  })
}

/** 进入时的步骤；全部打卡返回 null */
export function initialStepIndex(steps: WorkoutStep[]): number | null {
  const halfway = steps.find(
    (s) => !s.checked && s.target && s.loggedSets.length > 0 && s.loggedSets.length < s.target.count,
  )
  return (halfway ?? steps.find((s) => !s.checked))?.index ?? null
}

/** from 之后的下一个未打卡步骤，到末尾后从头找，不含 from；没有返回 null */
export function nextOpenStepIndex(steps: WorkoutStep[], from: number): number | null {
  for (let offset = 1; offset < steps.length; offset++) {
    const step = steps[(from + offset) % steps.length]
    if (!step.checked) return step.index
  }
  return null
}

/** 自重 / 时间类不记重量，旧记录里带的重量一并剥离 */
function forLoadType(set: WorkoutSet, loadType: LoadType): WorkoutSet {
  return loadType === 'weighted' ? set : { ...set, weightKg: null }
}

/** 当前组预填；无来源时两个字段都是 null */
export function prefillSet(
  logs: ExerciseLogMap,
  name: string,
  date: string,
  loadType: LoadType,
  setIndex: number,
): WorkoutSet {
  const today = getLogForDate(logs, name, date)?.sets ?? []
  const last = getLastLogBefore(logs, name, date)?.sets ?? []
  const source = today[Math.min(setIndex, today.length) - 1] ?? last[setIndex] ?? last[last.length - 1]
  return source ? { ...forLoadType(source, loadType) } : { weightKg: null, reps: null }
}

/** 返回错误文案；通过返回 null */
export function validateSet(set: WorkoutSet, loadType: LoadType): string | null {
  if (loadType === 'weighted' && !((set.weightKg ?? 0) > 0)) return '请填写大于 0 的重量'
  if (!((set.reps ?? 0) > 0)) return `请填写大于 0 的${loadType === 'timed' ? '秒数' : '次数'}`
  return null
}

export function appendSet(
  logs: ExerciseLogMap,
  name: string,
  date: string,
  week: number,
  set: WorkoutSet,
  loadType: LoadType,
): ExerciseLogMap {
  const sets = [...(getLogForDate(logs, name, date)?.sets ?? []), set]
  return upsertExerciseLog(logs, name, {
    date,
    week,
    sets: sets.map((s) => forLoadType(s, loadType)),
  })
}

export function updateSetAt(
  logs: ExerciseLogMap,
  name: string,
  date: string,
  index: number,
  set: WorkoutSet,
  loadType: LoadType,
): ExerciseLogMap {
  const record = getLogForDate(logs, name, date)
  if (!record?.sets[index]) return logs
  const sets = record.sets.map((s, i) => forLoadType(i === index ? set : s, loadType))
  return upsertExerciseLog(logs, name, { ...record, sets })
}

/** 删到 0 组时移除当天记录 */
export function removeSetAt(
  logs: ExerciseLogMap,
  name: string,
  date: string,
  index: number,
): ExerciseLogMap {
  const record = getLogForDate(logs, name, date)
  if (!record?.sets[index]) return logs
  const sets = record.sets.filter((_, i) => i !== index)
  // upsert 会把空记录当作无效写入忽略，删光必须走 remove
  if (sets.length === 0) return removeExerciseLog(logs, name, date)
  return upsertExerciseLog(logs, name, { ...record, sets })
}

/** 打卡；changed=false 表示原本已打卡，调用方不得再加 activity */
export function markChecked(checks: CheckMap, key: string): { checks: CheckMap; changed: boolean } {
  if (checks[key]) return { checks, changed: false }
  return { checks: { ...checks, [key]: true }, changed: true }
}

export function restSeconds(goal: WeightGoal | undefined): number {
  return goal === 'lose' ? 45 : 75
}

/** 加入 weightKg 之前判断是否刷新纪录；没有训练日期之前的历史时不算 */
export function isSessionPr(
  records: ExerciseLogRecord[],
  date: string,
  weightKg: number | null,
): boolean {
  if (weightKg == null) return false
  const baseline = allTimeMaxWeight(records.filter((r) => r.date < date))
  if (baseline === 0) return false
  const session = allTimeMaxWeight(records.filter((r) => r.date === date))
  return isNewPr(Math.max(baseline, session), weightKg)
}

export interface ExerciseSummary {
  name: string
  loadType: LoadType
  sets: WorkoutSet[]
  /** 负重=最大重量 kg；自重=单组最多次数；时间类=单组最长秒数 */
  best: number
  /** 上一次训练的同口径数值；没有历史为 null */
  previousBest: number | null
  isPr: boolean
}

export interface WorkoutSummary {
  doneCount: number
  totalCount: number
  setCount: number
  volumeKg: number // 只计负重动作
  exercises: ExerciseSummary[] // 只含当天有记录的记组动作
}

export function summarizeWorkout(
  steps: WorkoutStep[],
  logs: ExerciseLogMap,
  date: string,
): WorkoutSummary {
  const exercises: ExerciseSummary[] = []
  // 记录按动作名存取，同名步骤共用一份，只能汇总一次
  const seen = new Set<string>()
  let setCount = 0
  let volumeKg = 0

  for (const { exercise, loadType } of steps) {
    const { name } = exercise
    if (!loadType || seen.has(name)) continue
    const record = getLogForDate(logs, name, date)
    if (!record) continue
    seen.add(name)

    const bestKey = loadType === 'weighted' ? 'maxWeight' : 'maxReps'
    const stats = exerciseWeekStats([record])
    const best = stats[bestKey]
    const last = getLastLogBefore(logs, name, date)

    setCount += record.sets.length
    if (loadType === 'weighted') volumeKg += stats.maxVolume
    exercises.push({
      name,
      loadType,
      sets: record.sets,
      best,
      previousBest: (last && exerciseWeekStats([last])[bestKey]) || null,
      isPr:
        loadType === 'weighted' &&
        isSessionPr((logs[name] ?? []).filter((r) => r.date < date), date, best),
    })
  }

  return {
    doneCount: steps.filter((s) => s.checked).length,
    totalCount: steps.length,
    setCount,
    volumeKg,
    exercises,
  }
}
