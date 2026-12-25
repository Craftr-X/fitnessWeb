import {
  buildRestDay,
  groupFromFocus,
  listAlternatives,
  tuneByGoal,
  type MuscleGroup,
} from '@/lib/planEngine'
import { bumpActivity, clearChecksForDays, findWeekFeedback, parseSetTarget } from '@/lib/store'
import type {
  ActivityMap,
  CheckMap,
  Exercise,
  Profile,
  WeekFeedback,
  WeekPlan,
} from '@/types'

export const DAY_NAMES = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'] as const

export type EditableMuscleGroup = 'chest' | 'back' | 'shoulder' | 'arms' | 'legs' | 'core'

export const EDITABLE_GROUPS: { key: EditableMuscleGroup; label: string }[] = [
  { key: 'chest', label: '胸' },
  { key: 'back', label: '背' },
  { key: 'shoulder', label: '肩' },
  { key: 'arms', label: '手臂' },
  { key: 'legs', label: '腿' },
  { key: 'core', label: '核心' },
]

export type PlanEditResult =
  | { ok: true; plan: WeekPlan; checks: CheckMap }
  | { ok: false; reason: string }

export type SetCountResult =
  | { ok: true; plan: WeekPlan }
  | { ok: false; reason: string }

export type ReplaceExerciseResult =
  | { ok: true; plan: WeekPlan; checks: CheckMap; activity: ActivityMap }
  | { ok: false; reason: string }

function clonePlan(plan: WeekPlan): WeekPlan {
  return {
    ...plan,
    days: plan.days.map((d) => ({
      ...d,
      exercises: d.exercises.map((e) => ({ ...e })),
    })),
  }
}

function isEndStretch(ex: Exercise): boolean {
  return !parseSetTarget(ex.sets) && ex.name.includes('拉伸') && !ex.name.startsWith('热身')
}

function hasAnyDayCheck(checks: CheckMap, week: number, dayIdx: number, count: number): boolean {
  for (let i = 0; i < count; i += 1) {
    if (checks[`${week}:${dayIdx}:${i}`] === true) return true
  }
  return false
}

/**
 * 往某力量日新增一个动作：
 * - 不允许同天重名；
 * - 插到末尾静态拉伸之前（避开开头「热身：…动态拉伸」），无拉伸则放末尾；
 * - 顺移 `${week}:${dayIdx}:>=insertIdx` 的打卡键 +1，其余键不变。
 */
export function addExercise(
  plan: WeekPlan,
  dayIdx: number,
  exercise: Exercise,
  checks: CheckMap,
): PlanEditResult {
  const day = plan.days[dayIdx]
  if (!day || day.type !== 'strength') {
    return { ok: false, reason: '仅力量训练日支持添加动作' }
  }
  if (day.exercises.some((e) => e.name === exercise.name)) {
    return { ok: false, reason: `当天已包含「${exercise.name}」` }
  }

  let stretchIdx = -1
  for (let i = day.exercises.length - 1; i >= 0; i -= 1) {
    if (isEndStretch(day.exercises[i])) {
      stretchIdx = i
      break
    }
  }
  const insertIdx = stretchIdx >= 0 ? stretchIdx : day.exercises.length

  const nextPlan = clonePlan(plan)
  nextPlan.days[dayIdx].exercises.splice(insertIdx, 0, { ...exercise })

  const prefix = `${plan.week}:${dayIdx}:`
  const nextChecks: CheckMap = {}
  for (const [key, value] of Object.entries(checks)) {
    if (key.startsWith(prefix)) {
      const idx = Number(key.slice(prefix.length))
      if (Number.isInteger(idx) && idx >= insertIdx) {
        nextChecks[`${prefix}${idx + 1}`] = value
        continue
      }
    }
    nextChecks[key] = value
  }

  return { ok: true, plan: nextPlan, checks: nextChecks }
}

/**
 * 删除力量日内指定动作：
 * - 热身/拉伸（不可记组）拒绝删除；
 * - 至少保留 1 个可记组动作；
 * - 目标动作已打卡时拒绝删除；
 * - 删除后将该日后续下标的打卡键前移 -1。
 */
export function removeExercise(
  plan: WeekPlan,
  dayIdx: number,
  exIdx: number,
  checks: CheckMap,
): PlanEditResult {
  const day = plan.days[dayIdx]
  const ex = day?.exercises[exIdx]
  if (!day || !ex || day.type !== 'strength') {
    return { ok: false, reason: '未找到可删除的动作' }
  }
  if (!parseSetTarget(ex.sets)) {
    return { ok: false, reason: '热身和拉伸不能删除' }
  }
  const trackableCount = day.exercises.filter((e) => parseSetTarget(e.sets) !== null).length
  if (trackableCount <= 1) {
    return { ok: false, reason: '至少保留 1 个训练动作' }
  }
  if (checks[`${plan.week}:${dayIdx}:${exIdx}`] === true) {
    return { ok: false, reason: '该动作已打卡，不能删除' }
  }

  const nextPlan = clonePlan(plan)
  nextPlan.days[dayIdx].exercises.splice(exIdx, 1)

  const prefix = `${plan.week}:${dayIdx}:`
  const nextChecks: CheckMap = {}
  for (const [key, value] of Object.entries(checks)) {
    if (key.startsWith(prefix)) {
      const idx = Number(key.slice(prefix.length))
      if (Number.isInteger(idx)) {
        if (idx === exIdx) continue
        if (idx > exIdx) {
          nextChecks[`${prefix}${idx - 1}`] = value
          continue
        }
      }
    }
    nextChecks[key] = value
  }

  return { ok: true, plan: nextPlan, checks: nextChecks }
}

/**
 * 调整可记组动作的组数（钳制在 1–6），保持次数区间或秒数原样不变。
 */
export function changeSetCount(
  plan: WeekPlan,
  dayIdx: number,
  exIdx: number,
  nextCount: number,
): SetCountResult {
  const day = plan.days[dayIdx]
  const ex = day?.exercises[exIdx]
  if (!day || !ex || !parseSetTarget(ex.sets)) {
    return { ok: false, reason: '仅可记组动作支持调整组数' }
  }
  if (!Number.isFinite(nextCount)) {
    return { ok: false, reason: '组数无效' }
  }
  const clamped = Math.min(6, Math.max(1, Math.round(nextCount)))
  const nextPlan = clonePlan(plan)
  nextPlan.days[dayIdx].exercises[exIdx].sets = ex.sets.replace(/(\d+)\s*组/, `${clamped} 组`)
  return { ok: true, plan: nextPlan }
}

/**
 * 将某训练日挪到指定日期（0–6）：
 * - 仅允许来源日为训练日且无任何打卡；
 * - 目标日为有打卡的训练日时拒绝；
 * - 目标日为休息日时清除该休息日打卡；目标为周日复盘日时原位改为普通休息日；
 * - 交换并修正周几名称，不写 skippedDays；
 * - 清除 fromIdx / toIdx 残留的「已顺延」标记（顺延今日训练会写 skippedDays），入参无标记时不引入该字段。
 */
export function moveTrainingDay(
  plan: WeekPlan,
  fromIdx: number,
  toIdx: number,
  checks: CheckMap,
): PlanEditResult {
  if (
    !Number.isInteger(fromIdx) ||
    !Number.isInteger(toIdx) ||
    fromIdx < 0 ||
    fromIdx >= plan.days.length ||
    toIdx < 0 ||
    toIdx >= plan.days.length ||
    fromIdx === toIdx
  ) {
    return { ok: false, reason: '请选择其他日期' }
  }

  const fromDay = plan.days[fromIdx]
  const toDay = plan.days[toIdx]
  if (!fromDay || fromDay.type === 'rest' || fromDay.exercises.length === 0) {
    return { ok: false, reason: '仅训练日支持挪动' }
  }
  if (hasAnyDayCheck(checks, plan.week, fromIdx, fromDay.exercises.length)) {
    return { ok: false, reason: `${fromDay.day}已有打卡记录，不能挪动` }
  }
  if (toDay.type !== 'rest' && hasAnyDayCheck(checks, plan.week, toIdx, toDay.exercises.length)) {
    return { ok: false, reason: `${toDay.day}已有打卡记录，不能交换` }
  }

  const nextPlan = clonePlan(plan)
  ;[nextPlan.days[fromIdx], nextPlan.days[toIdx]] = [nextPlan.days[toIdx], nextPlan.days[fromIdx]]

  // 挪日 = 两个位置都重新开始：清掉残留的「已顺延」标记（「顺延今日训练」会写 skippedDays），
  // 否则交换后的训练日仍被列表/详情与 planDiff 当成已顺延；入参没有标记时不引入该字段
  if (plan.skippedDays && Object.keys(plan.skippedDays).length > 0) {
    const nextSkipped: Record<string, boolean> = {}
    for (const [key, value] of Object.entries(plan.skippedDays)) {
      if (key !== String(fromIdx) && key !== String(toIdx)) nextSkipped[key] = value
    }
    nextPlan.skippedDays = Object.keys(nextSkipped).length > 0 ? nextSkipped : undefined
  }

  let nextChecks: CheckMap = { ...checks }
  if (toDay.type === 'rest') {
    nextChecks = clearChecksForDays(nextChecks, plan.week, [toIdx])
    if (toIdx === 6) {
      nextPlan.days[fromIdx] = buildRestDay(DAY_NAMES[fromIdx], false)
    }
  }

  nextPlan.days.forEach((d, i) => {
    d.day = DAY_NAMES[i] ?? d.day
  })

  return { ok: true, plan: nextPlan, checks: nextChecks }
}

/**
 * 就地替换指定槽位的动作，清除该槽位本周打卡，并在原已打卡时扣减当日活跃度。
 */
export function replaceExercise(opts: {
  plan: WeekPlan
  dayIdx: number
  exIdx: number
  replacement: Exercise
  checks: CheckMap
  activity: ActivityMap
  date: string
}): ReplaceExerciseResult {
  const { plan, dayIdx, exIdx, replacement, checks, activity, date } = opts
  const day = plan.days[dayIdx]
  const ex = day?.exercises[exIdx]
  if (!day || !ex) {
    return { ok: false, reason: '未找到要替换的动作' }
  }

  const nextPlan = clonePlan(plan)
  nextPlan.days[dayIdx].exercises[exIdx] = { ...replacement }

  const key = `${plan.week}:${dayIdx}:${exIdx}`
  const hadCheck = checks[key] === true
  let nextChecks = checks
  if (key in checks) {
    nextChecks = { ...checks }
    delete nextChecks[key]
  }
  const nextActivity = hadCheck ? bumpActivity(activity, date, -1) : activity

  return { ok: true, plan: nextPlan, checks: nextChecks, activity: nextActivity }
}

/** 把训练日 focus 映射到「加动作」的 6 个可选肌群之一 */
export function editableGroupFromFocus(focus: string): EditableMuscleGroup {
  const group = groupFromFocus(focus)
  if (!group) return 'chest'
  if (group === 'push' || group === 'fullbody') return 'chest'
  if (group === 'pull') return 'back'
  return group
}

/** 封装 listAlternatives，沿用当前画像与周进度生成候选列表 */
export function buildExerciseCandidates(opts: {
  group: MuscleGroup
  profile?: Profile
  week: number
  feedbacks?: WeekFeedback[]
  cycleId?: string
  excludeName?: string
  excludeNames?: string[]
}): Exercise[] {
  const difficulty =
    opts.week > 1 && opts.feedbacks
      ? findWeekFeedback(opts.feedbacks, opts.week - 1, opts.cycleId)?.difficulty
      : undefined
  return listAlternatives({
    group: opts.group,
    equipment: opts.profile?.equipment ?? 'none',
    experience: opts.profile?.experience ?? 'beginner',
    week: opts.week,
    difficulty,
    tuning: tuneByGoal(opts.profile?.weightGoal ?? 'gain'),
    injuries: opts.profile?.injuries,
    excludeName: opts.excludeName ?? '',
    excludeNames: opts.excludeNames,
  })
}
