import type { ExerciseLogRecord, LoadType, WeekFeedback, WeekPlan } from '@/types'
import type { SetTarget } from '@/lib/store'
import { findWeekFeedback } from '@/lib/store'
import { sessionMaxWeight } from '@/lib/setLogTrend'
import { parseLocalDate } from '@/lib/date'

export type LoadSuggestionAction = 'increase' | 'hold' | 'decrease'

export interface LoadSuggestion {
  action: LoadSuggestionAction
  weightKg: number
  minReps: number
  maxReps: number
  reason: string
}

/**
 * 是否暂缓本周加重：同 cycleId 上周反馈显示偏累
 * （难度 >= 4 / 完成度 < 60 / 睡眠 < 6 小时任一命中）。
 * 第 1 周或查不到上周反馈时不暂缓。
 */
export function shouldHoldProgression(feedbacks: WeekFeedback[], weekPlan: WeekPlan): boolean {
  if (weekPlan.week <= 1) return false
  const fb = findWeekFeedback(feedbacks, weekPlan.week - 1, weekPlan.cycleId)
  if (!fb) return false
  return fb.difficulty >= 4 || fb.completion < 60 || fb.sleep === '<6'
}

export interface SuggestLoadInput {
  /** 该动作的全部历史记录（函数不改写、不要求有序） */
  records: ExerciseLogRecord[]
  /** 计划组数目标；null 视为不适用 */
  target: SetTarget | null
  loadType: LoadType
  /** 今天 yyyy-MM-dd；当天与之后的记录不参与判断 */
  today: string
  /** 暂缓加重（上周偏累）时达上限也只保持 */
  holdBack: boolean
}

/**
 * 按实际记录建议今天的负重（方案 §2.1，命中即停）：
 * 1. 间隔 >= 14 天 → 保持，先找回状态；
 * 2. 连续两次同重量都有低于下限的组 → 减一档；
 * 3. 上次重量为 W 的组数达目标组数且全部达次数上限 → 加一档（holdBack 时保持）；
 * 4. 其余 → 保持，提示先做到上限。
 * 仅负重动作有建议；解析失败 / 无有效历史返回 null。不修改入参。
 */
export function suggestLoad(input: SuggestLoadInput): LoadSuggestion | null {
  // 0. 负荷过滤：仅负重动作
  if (input.loadType !== 'weighted') return null

  // 1. 解析次数区间（如 "8-12 次"、"每侧 10-12 次"）；单值或异常区间解析失败
  if (!input.target || input.target.count <= 0) return null
  const m = input.target.repsHint.match(/(\d+)\s*[-–—~]\s*(\d+)/)
  if (!m) return null
  const minReps = parseInt(m[1], 10)
  const maxReps = parseInt(m[2], 10)
  if (!(minReps > 0) || !(maxReps >= minReps)) return null

  // 2. 提取今天之前的有效负重历史（排除当天/之后与无重量记录），按日期升序
  const history = input.records
    .filter((r) => r.date < input.today && sessionMaxWeight(r.sets) != null)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  if (history.length === 0) return null
  const last1 = history[history.length - 1]
  const W = sessionMaxWeight(last1.sets)!
  const last2 = history.length >= 2 ? history[history.length - 2] : undefined
  const W2 = last2 ? sessionMaxWeight(last2.sets)! : null

  // 3. 档位与取整：>= 20 kg 用 2.5 kg 档，否则 1 kg 档；下限 1 kg 且减档不高于 W
  const step = W >= 20 ? 2.5 : 1
  const round2 = (n: number) => Math.round(n * 100) / 100
  const nextUp = Math.max(1, round2(W + step))
  const nextDown = Math.min(W, Math.max(1, round2(W - step)))

  // 4. 规则判定（命中即停）
  const todayDate = parseLocalDate(input.today)
  const lastDate = parseLocalDate(last1.date)
  if (todayDate && lastDate) {
    const daysGap = Math.round((todayDate.getTime() - lastDate.getTime()) / 86_400_000)
    if (daysGap >= 14) {
      return {
        action: 'hold',
        weightKg: W,
        minReps,
        maxReps,
        reason: '隔了一段时间，先用上次重量找回状态',
      }
    }
  }

  const hasBelowMin = (r: ExerciseLogRecord) =>
    r.sets.some((s) => s.weightKg === W && s.reps != null && s.reps < minReps)
  if (last2 && W2 === W && hasBelowMin(last1) && hasBelowMin(last2)) {
    return { action: 'decrease', weightKg: nextDown, minReps, maxReps, reason: '连续两次没做到下限' }
  }

  const atMaxWeight = last1.sets.filter((s) => s.weightKg === W)
  const allAtMaxReps = atMaxWeight.every((s) => (s.reps ?? 0) >= maxReps)
  if (atMaxWeight.length >= input.target.count && allAtMaxReps) {
    if (input.holdBack) {
      return { action: 'hold', weightKg: W, minReps, maxReps, reason: '上周偏累，本周先稳住' }
    }
    return { action: 'increase', weightKg: nextUp, minReps, maxReps, reason: '上次每组都做到了上限' }
  }

  return {
    action: 'hold',
    weightKg: W,
    minReps,
    maxReps,
    reason: `先把每组做到 ${maxReps} 次再加重`,
  }
}
