import { parseLocalDate } from '@/lib/date'
import { INJURY_SUBSTITUTES, POOL, SPARE_POOL } from '@/lib/planEngine'
import { sessionMaxWeight } from '@/lib/setLogTrend'
import type { ActivityMap, ExerciseLogMap, WorkoutSet } from '@/types'

export interface DayExerciseDetail {
  name: string
  timed: boolean
  sets: WorkoutSet[]
}

export interface DayTrainingDetail {
  date: string
  exercises: DayExerciseDetail[]
  activityCount: number
}

export interface StrengthChangeItem {
  name: string
  startWeight: number
  latestWeight: number
  delta: number
  latestDate: string
}

function collectTimedNames(): Set<string> {
  const names = new Set<string>()
  for (const pool of [POOL, SPARE_POOL]) {
    for (const byEquip of Object.values(pool)) {
      for (const list of Object.values(byEquip)) {
        for (const seed of list ?? []) {
          if (seed.timed || seed.loadType === 'timed') names.add(seed.name)
        }
      }
    }
  }
  for (const sub of INJURY_SUBSTITUTES) {
    if (sub.seed.timed || sub.seed.loadType === 'timed') names.add(sub.seed.name)
  }
  return names
}

const TIMED_EXERCISE_NAMES = collectTimedNames()

/** 判断动作是否属于时间类（按秒计时）；未知动作按非计时（次）处理 */
export function isTimedExercise(name: string): boolean {
  return TIMED_EXERCISE_NAMES.has(name)
}

/** 格式化单组训练记录展示文本 */
export function formatWorkoutSet(set: WorkoutSet, timed: boolean): string {
  if (set.weightKg != null && set.weightKg > 0) {
    return set.reps != null ? `${set.weightKg}kg×${set.reps}` : `${set.weightKg}kg`
  }
  if (set.reps == null) return '—'
  return timed ? `${set.reps} 秒` : `${set.reps} 次`
}

/** 聚合指定日期的训练明细与打卡项数；不修改入参 */
export function dayTrainingDetail(
  setLogs: ExerciseLogMap,
  activity: ActivityMap,
  date: string,
): DayTrainingDetail {
  const exercises: DayExerciseDetail[] = []
  for (const [name, records] of Object.entries(setLogs)) {
    const rec = records.find((r) => r.date === date && r.sets.length > 0)
    if (!rec) continue
    exercises.push({
      name,
      timed: isTimedExercise(name),
      sets: rec.sets.map((s) => ({ ...s })),
    })
  }
  exercises.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
  const rawActivity = activity[date] ?? 0
  return {
    date,
    exercises,
    activityCount: Number.isFinite(rawActivity) ? Math.max(0, rawActivity) : 0,
  }
}

/**
 * 汇总各负重动作从现存最早一次到最近一次的最大重量变化；
 * 仅保留至少有 2 次有效重量记录的动作，按最近日期倒序、同日按名称升序截断。
 */
export function strengthChanges(
  setLogs: ExerciseLogMap,
  maxItems = 5,
): StrengthChangeItem[] {
  const items: StrengthChangeItem[] = []
  for (const [name, records] of Object.entries(setLogs)) {
    const sessions: Array<{ date: string; maxWeight: number }> = []
    for (const rec of records) {
      const maxWeight = sessionMaxWeight(rec.sets)
      if (maxWeight == null) continue
      sessions.push({ date: rec.date, maxWeight })
    }
    if (sessions.length < 2) continue
    sessions.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    const startWeight = sessions[0].maxWeight
    const latest = sessions[sessions.length - 1]
    items.push({
      name,
      startWeight,
      latestWeight: latest.maxWeight,
      delta: Math.round((latest.maxWeight - startWeight) * 100) / 100,
      latestDate: latest.date,
    })
  }
  items.sort((a, b) => {
    if (a.latestDate !== b.latestDate) return a.latestDate > b.latestDate ? -1 : 1
    return a.name.localeCompare(b.name, 'zh-CN')
  })
  return items.slice(0, Math.max(0, maxItems))
}

/** 返回不晚于 today 的最近一次训练日期；若无训练记录则回退 today */
export function defaultSelectedTrainingDate(
  setLogs: ExerciseLogMap,
  activity: ActivityMap,
  today: string,
): string {
  let latest: string | null = null
  const consider = (d: string) => {
    if (!parseLocalDate(d)) return
    if (d <= today && (latest === null || d > latest)) latest = d
  }
  for (const [d, count] of Object.entries(activity)) {
    if (count > 0) consider(d)
  }
  for (const records of Object.values(setLogs)) {
    for (const rec of records) {
      if (rec.sets.length > 0) consider(rec.date)
    }
  }
  return latest ?? today
}
