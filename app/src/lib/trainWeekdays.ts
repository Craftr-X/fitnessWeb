import { resolveTrainWeekdays } from '@/lib/planEngine'
import type { Profile, Sport, WeekPlan } from '@/types'

export const WEEKDAY_LABELS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'] as const

const SPORT_NAMES: Record<Exclude<Sport, 'none'>, string> = {
  badminton: '羽毛球',
  running: '跑步',
  cycling: '骑行',
}

const DEFAULT_SLOTS_BY_COUNT: Record<number, number[]> = {
  2: [0, 3],
  3: [0, 2, 4],
  4: [0, 1, 3, 4],
  5: [0, 1, 2, 3, 4],
  6: [0, 1, 2, 3, 4, 5],
}

export interface TrainWeekdaysValidation {
  valid: boolean
  reason?: string
  warning?: string
}

export function isActiveSport(sport?: Sport, sportHours?: number): sport is Exclude<Sport, 'none'> {
  return !!sport && sport !== 'none' && (sportHours ?? 0) > 0
}

export function getSportLabel(sport?: Sport): string | null {
  if (!sport || sport === 'none') return null
  return SPORT_NAMES[sport]
}

/** 仅保留 0..6 整数，去重并升序排列 */
export function normalizeTrainWeekdays(days: readonly number[]): number[] {
  const set = new Set<number>()
  for (const d of days) {
    if (Number.isInteger(d) && d >= 0 && d <= 6) set.add(d)
  }
  return [...set].sort((a, b) => a - b)
}

/**
 * 计算画像回填的默认星期：
 * 优先使用有效的 profile.trainWeekdays；否则按 trainDaysPerWeek 回填既有默认槽位；
 * 均缺失时默认一三五（[0, 2, 4]）。
 */
export function defaultTrainWeekdaysForProfile(profile?: Profile): number[] {
  const resolved = resolveTrainWeekdays(profile)
  if (resolved) return [...resolved]

  const hasSport = isActiveSport(profile?.sport, profile?.sportHours)
  const rawDays = profile?.trainDaysPerWeek
  if (rawDays == null || !Number.isFinite(rawDays)) return [0, 2, 4]
  const clamped = Math.min(Math.max(Math.round(rawDays), 2), hasSport ? 5 : 6)
  return [...(DEFAULT_SLOTS_BY_COUNT[clamped] ?? [0, 2, 4])]
}

/** 校验所选固定训练日是否合法，以及 2 天相邻提醒 */
export function validateTrainWeekdays(
  days: readonly number[],
  sport?: Sport,
  sportHours?: number,
): TrainWeekdaysValidation {
  const normalized = normalizeTrainWeekdays(days)
  const hasSport = isActiveSport(sport, sportHours)
  const sportLabel = hasSport ? SPORT_NAMES[sport] : null

  if (hasSport && normalized.includes(5)) {
    return { valid: false, reason: `周六留给${sportLabel}，不能选周六练力量` }
  }
  if (normalized.length < 2) {
    return { valid: false, reason: '每周至少选择 2 天练力量' }
  }
  const maxDays = hasSport ? 5 : 6
  if (normalized.length > maxDays) {
    return {
      valid: false,
      reason: hasSport
        ? `有${sportLabel}安排时，每周最多选择 5 天练力量`
        : '每周最多选择 6 天练力量，至少保留 1 个休息日',
    }
  }
  if (normalized.length === 2) {
    const [a, b] = normalized
    if (Math.abs(a - b) === 1 || (a === 0 && b === 6)) {
      return { valid: true, warning: '两次都是全身训练，建议至少隔一天' }
    }
  }
  return { valid: true }
}

/**
 * 切换专项运动时自动裁剪固定训练日：
 * 先去掉周六（5），若仍超过 5 天再去掉周日（6），并返回可读提示。
 */
export function applySportToTrainWeekdays(
  days: readonly number[],
  nextSport: Sport,
  nextSportHours: number,
): { days: number[]; removedNote: string | null } {
  const normalized = normalizeTrainWeekdays(days)
  if (!isActiveSport(nextSport, nextSportHours)) {
    return { days: normalized, removedNote: null }
  }

  let next = [...normalized]
  const removed: number[] = []
  if (next.includes(5)) {
    next = next.filter((d) => d !== 5)
    removed.push(5)
  }
  if (next.length > 5 && next.includes(6)) {
    next = next.filter((d) => d !== 6)
    removed.push(6)
  }

  if (removed.length === 0) {
    return { days: next, removedNote: null }
  }
  const sportLabel = SPORT_NAMES[nextSport]
  const removedLabels = removed.map((d) => WEEKDAY_LABELS[d]).join('、')
  return {
    days: next,
    removedNote: `已开启${sportLabel}日，已自动取消${removedLabels}的力量训练`,
  }
}

/** 返回当前周计划中力量训练日的星期索引（0..6） */
export function currentStrengthWeekdays(weekPlan: WeekPlan): number[] {
  return weekPlan.days
    .map((d, i) => (d.type === 'strength' ? i : -1))
    .filter((i) => i >= 0)
}

/** 判断固定训练日与当前周计划的力量日是否不一致 */
export function differsFromWeekStrengthDays(weekdays: readonly number[], weekPlan: WeekPlan): boolean {
  const configured = normalizeTrainWeekdays(weekdays)
  const current = currentStrengthWeekdays(weekPlan)
  if (configured.length !== current.length) return true
  return configured.some((d, i) => d !== current[i])
}
