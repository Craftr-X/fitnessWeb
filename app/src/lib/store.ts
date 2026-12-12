import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { differenceInCalendarWeeks, format, startOfWeek } from 'date-fns'
import type { ActivityMap, CheckMap, DayPlan, Exercise, ExerciseLogMap, ExerciseLogRecord, LoadType, Profile, WeekFeedback, WeekPlan, WeightEntry, WorkoutSet } from '@/types'
import type { WeightGoal } from '@/types'
import { clearLegacyData, loadUserData, readLegacyData, sanitizeRemoteUserData, saveUserData } from '@/lib/sync'

export const LS_KEYS = {
  profile: 'fitup:profile',
  weekPlan: 'fitup:weekPlan',
  checks: 'fitup:checks',
  weights: 'fitup:weights',
  feedback: 'fitup:feedback',
  setLogs: 'fitup:setLogs',
}

/** 登录用户的本地缓存 key（整文档，按用户隔离） */
export const cloudCacheKey = (userId: string) => `fitup:u:${userId}`

/** 未同步标记 key：本地有改动但尚未确认写入云端时置位（值为 '1'） */
export const cloudDirtyKey = (userId: string) => `fitup:u:${userId}:dirty`

/** 未同步标记存在 localStorage 里，React 无法自动感知变化；用外部 store 订阅驱动 UI */
const cloudDirtyListeners = new Set<() => void>()

/** 订阅「未同步标记」变化，返回取消订阅函数（供 useSyncExternalStore 使用） */
export function subscribeCloudDirty(listener: () => void): () => void {
  cloudDirtyListeners.add(listener)
  return () => {
    cloudDirtyListeners.delete(listener)
  }
}

function notifyCloudDirty(): void {
  for (const listener of cloudDirtyListeners) listener()
}

export function isCloudDirty(userId: string): boolean {
  try {
    return localStorage.getItem(cloudDirtyKey(userId)) === '1'
  } catch {
    return false
  }
}

export function markCloudDirty(userId: string): void {
  try {
    localStorage.setItem(cloudDirtyKey(userId), '1')
  } catch {
    /* ignore */
  }
  notifyCloudDirty()
}

export function clearCloudDirty(userId: string): void {
  try {
    localStorage.removeItem(cloudDirtyKey(userId))
  } catch {
    /* ignore */
  }
  notifyCloudDirty()
}

/** 体重目标的中文展示（Home 头部 / Onboarding / planEngine 共享） */
export const WEIGHT_GOAL_LABEL: Record<WeightGoal, string> = {
  gain: '增肌',
  lose: '减脂',
  recomp: '塑形',
  maintain: '保持',
}

export const DEFAULT_PROFILE: Profile = {
  name: '我',
  heightCm: 170,
}

export function currentMonday(): string {
  return format(startOfWeek(new Date(), { weekStartsOn: 1 }), 'yyyy-MM-dd')
}

/**
 * 计算两个周一日期字符串（yyyy-MM-dd）之间相隔的自然周数（向下取 0）。
 * 以周一为一周起点：to 早于 from 时返回 0，否则返回完整跨过的周数。
 * 用于跨周补齐——用户多周未打开 App 时，一次性推进到当前周。
 */
export function weeksBetween(from: string, to: string): number {
  const fromD = new Date(from + 'T00:00:00')
  const toD = new Date(to + 'T00:00:00')
  if (Number.isNaN(fromD.getTime()) || Number.isNaN(toD.getTime())) return 0
  return Math.max(
    0,
    differenceInCalendarWeeks(toD, fromD, { weekStartsOn: 1 }),
  )
}

/**
 * 把 onboarding 采集的体重合并进 weights 数组（纯函数，便于单测）。
 *
 * - weightKg 无效（<=0）：原样返回，不写入
 * - 已有真实历史记录（length>=1）：不动，由用户在 BodyData 页自行记录
 * - 空（length===0）：直接插入当天 entry
 *
 * 这样首页 BMI / 热量 / 蛋白质（均读 weights 末项）能立即基于真实体重展示。
 */
export function mergeOnboardingWeight(
  prev: WeightEntry[],
  weightKg: number,
  today: string,
): WeightEntry[] {
  if (weightKg <= 0) return prev
  if (prev.length >= 1) return prev
  return [{ date: today, weight: weightKg, bodyFat: null }]
}

/* ------------------------------------------------------------------ */
/* 训记式重量记录：解析计划组数、按动作名存取历史记录                  */
/* ------------------------------------------------------------------ */

/** 每个动作名最多保留的历史记录条数（防止云端文档无限增长） */
export const EXERCISE_LOG_CAP = 30

export interface SetTarget {
  /** 计划组数 */
  count: number
  /** 计划每组目标描述，如 "8-12 次"、"45 秒"、"每侧 10 次" */
  repsHint: string
}

/**
 * 解析 Exercise.sets 描述中的组数目标。
 * "3 组 × 8-12 次" → { count: 3, repsHint: "8-12 次" }；
 * "5 分钟"、"3 小时" 这类纯时长描述 → null（该动作不适合按组记重量）。
 */
export function parseSetTarget(sets: string): SetTarget | null {
  const m = sets.match(/(\d+)\s*组\s*[×xX*]?\s*(.*)/)
  if (!m) return null
  const count = parseInt(m[1], 10)
  if (!Number.isFinite(count) || count <= 0) return null
  return { count, repsHint: m[2].trim() }
}

/** 名称中含这些关键词的动作按负重处理（用于旧数据缺 loadType 时的兜底推断） */
const WEIGHTED_KEYWORDS =
  /(哑铃|杠铃|绳索|蝴蝶机|高位下拉|腿举|牧师椅|飞鸟|划船|卧推|推举|弯举|硬拉|负重|俄罗斯转体)/

/**
 * 推断动作负荷类型（结构化字段 loadType 优先）：
 * - sets 描述含"秒" → timed（平板支撑等）
 * - 名称含负重关键词 → weighted；明显的自重例外（毛巾/装水水瓶/引体/悬垂举腿等）→ bodyweight
 * - 其余 → bodyweight（保守：宁可少记重量，不强迫自重动作填重量）
 */
export function inferLoadType(ex: Exercise): LoadType {
  if (ex.loadType) return ex.loadType
  if (ex.sets.includes('秒')) return 'timed'
  // 明显的自重例外优先于关键词：毛巾/水瓶开头、引体、悬垂举腿
  //（"哑铃飞鸟（或毛巾飞鸟）"开头是哑铃，不受影响）
  if (/^(毛巾)/.test(ex.name) || /(水瓶|引体向上|悬垂举腿)/.test(ex.name)) return 'bodyweight'
  if (WEIGHTED_KEYWORDS.test(ex.name)) return 'weighted'
  return 'bodyweight'
}

/**
 * 剔除空组：次数为 0/未填、或重量恰为 0 的组视为无效。
 * 历史脏数据（校验上线前的本地测试数据、其他设备写入等）可能带这种组，
 * 会让摘要的「N组」计数与容量对不上。注意 {weightKg: null, reps: 10} 是合法的
 * 自重组——自重动作重量就是 null，只有 weightKg === 0 才算脏。
 */
export function pruneEmptySets(sets: WorkoutSet[]): WorkoutSet[] {
  return sets.filter((s) => (s.reps ?? 0) > 0 && s.weightKg !== 0)
}

/**
 * 清洗整份动作记录：剔空组、剔除清洗后一整条都空的记录、不留空键。
 * 数据没变化时原样返回（引用不变，不触发多余的重渲染和云端同步）。
 * 在读取（缓存/远端/旧版迁移）与写入（upsertExerciseLog）两侧都过一道，
 * 保证落库与展示的数据始终干净；已污染的云端数据会在下次保存时被自愈。
 */
export function cleanExerciseLogMap(map: ExerciseLogMap): ExerciseLogMap {
  if (!map || typeof map !== 'object' || Array.isArray(map)) return {}
  let changed = false
  const out: ExerciseLogMap = {}
  for (const [name, list] of Object.entries(map)) {
    if (!Array.isArray(list)) {
      changed = true
      continue
    }
    const cleaned = list
      .filter(
        (r): r is ExerciseLogRecord =>
          !!r && typeof r === 'object' && typeof r.date === 'string' && Array.isArray(r.sets),
      )
      .map((r) => {
        const sets = pruneEmptySets(r.sets)
        if (sets.length === r.sets.length) return r
        changed = true
        return { ...r, sets }
      })
      .filter((r) => r.sets.length > 0)
    if (cleaned.length !== list.length) changed = true
    if (cleaned.length > 0) out[name] = cleaned
  }
  return changed ? out : map
}

/**
 * 写入某动作某一天的记录：同一天覆盖，否则按日期升序插入，超出上限裁掉最旧的。
 * 传入 weekStart（本周一 yyyy-MM-dd）时，丢弃早于本周的记录——产品决策：
 * 重量记录暂时只保留当前周数据。空组在写入前剔除；整条皆空视为无效写入。
 */
export function upsertExerciseLog(
  map: ExerciseLogMap,
  name: string,
  record: ExerciseLogRecord,
  weekStart?: string,
): ExerciseLogMap {
  const sets = pruneEmptySets(record.sets)
  if (sets.length === 0) return map
  const clean = sets.length === record.sets.length ? record : { ...record, sets }
  const list = map[name] ?? []
  const idx = list.findIndex((r) => r.date === clean.date)
  let next =
    idx >= 0
      ? list.map((r, i) => (i === idx ? clean : r))
      : [...list, clean].sort((a, b) => (a.date < b.date ? -1 : 1))
  if (weekStart) next = next.filter((r) => r.date >= weekStart)
  return { ...map, [name]: next.slice(-EXERCISE_LOG_CAP) }
}

/** 取某动作某一天的记录（没有则 undefined） */
export function getLogForDate(
  map: ExerciseLogMap,
  name: string,
  date: string,
): ExerciseLogRecord | undefined {
  return map[name]?.find((r) => r.date === date)
}

/**
 * 删除某动作某一天的记录（用于"清除本次记录"重置当天重量/次数）。
 * 删完后该动作没有其他记录时连键一起移除，不留下空数组；没删到东西时原样返回。
 */
export function removeExerciseLog(map: ExerciseLogMap, name: string, date: string): ExerciseLogMap {
  const list = map[name]
  if (!list) return map
  const next = list.filter((r) => r.date !== date)
  if (next.length === list.length) return map
  const out = { ...map }
  if (next.length === 0) delete out[name]
  else out[name] = next
  return out
}

/** 取某动作在指定日期之前最近一次的训练记录（用于"上次重量"预填） */
export function getLastLogBefore(
  map: ExerciseLogMap,
  name: string,
  date: string,
): ExerciseLogRecord | undefined {
  const list = map[name]
  if (!list) return undefined
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].date < date) return list[i]
  }
  return undefined
}

export interface ExerciseWeekStats {
  /** 单次训练最大容量 kg（Σ 重量×次数；无重量记录为 0） */
  maxVolume: number
  /** 单组最大重量 kg */
  maxWeight: number
  /** 最佳 1RM 预测 kg（Epley 公式：重量 × (1 + 次数/30)，需重量和次数都填） */
  best1RM: number
  /** 总次数（自重/时间类动作的统计维度；timed 动作即总秒数） */
  totalReps: number
  /** 单组最多次数（timed 动作即单组最长秒数） */
  maxReps: number
}

/**
 * 汇总一组训练记录的纪录数据（对齐训记"图表"页：容量 / 重量 / 1RM + 自重次数维度）。
 * 通常传入本周记录；空数组返回全 0。
 */
export function exerciseWeekStats(records: ExerciseLogRecord[]): ExerciseWeekStats {
  let maxVolume = 0
  let maxWeight = 0
  let best1RM = 0
  let totalReps = 0
  let maxReps = 0
  for (const rec of records) {
    let volume = 0
    for (const s of rec.sets) {
      const w = s.weightKg ?? 0
      const r = s.reps ?? 0
      volume += w * r
      totalReps += r
      if (r > maxReps) maxReps = r
      if (w > maxWeight) maxWeight = w
      if (s.weightKg != null && s.reps != null && s.reps > 0) {
        const e1rm = s.weightKg * (1 + s.reps / 30)
        if (e1rm > best1RM) best1RM = e1rm
      }
    }
    if (volume > maxVolume) maxVolume = volume
  }
  // 1RM 保留 1 位小数（Epley 会产出长小数）；容量/重量本身来自用户输入，原样返回
  return { maxVolume, maxWeight, best1RM: Math.round(best1RM * 10) / 10, totalReps, maxReps }
}

/* ------------------------------------------------------------------ */
/* 新老用户判定：决定首页是否走 onboarding 引导、老用户迁移时是否预填   */
/* ------------------------------------------------------------------ */

export interface UsageTrace {
  checks: CheckMap
  feedbacks: WeekFeedback[]
  weights: WeightEntry[]
  weekPlan: WeekPlan
}

/**
 * 是否有使用痕迹：任一维度非初始默认值即算。
 * 用于区分"真·新用户"和"账号体系上线前已有数据的老用户"——
 * 老用户走 onboarding 软迁移时按已有画像预填。
 * weights.length>1：仅 onboarding 写入的 1 条不算痕迹，至少 2 条才算。
 */
export function hasUsageTrace(trace: UsageTrace): boolean {
  return (
    Object.keys(trace.checks).length > 0 ||
    trace.feedbacks.length > 0 ||
    trace.weights.length > 1 ||
    trace.weekPlan.week > 1
  )
}

/**
 * 是否需要走 onboarding 引导：数据就绪 + 未 onboarded。
 * 老用户（有使用痕迹）同样要走——onboarding 是生成计划的唯一入口，
 * 完成即把老模板计划软迁移为规则引擎计划（历史体重/反馈保留，旧打卡清空）。
 */
export function needsOnboarding(state: { ready: boolean; onboarded: boolean | undefined }): boolean {
  return state.ready && !state.onboarded
}

/**
 * 本周训练完成度：只统计力量/运动日动作，休息日的睡眠/复盘提示不计入分母。
 */
export function calcWeekProgress(weekPlan: WeekPlan, checks: CheckMap): {
  done: number
  total: number
  pct: number
  dayChecked: boolean[]
} {
  let done = 0
  let total = 0
  const dayChecked = new Array<boolean>(7).fill(false)
  weekPlan.days.forEach((day, di) => {
    if (day.type === 'rest') return
    day.exercises.forEach((_, ei) => {
      total += 1
      if (checks[`${weekPlan.week}:${di}:${ei}`]) {
        done += 1
        dayChecked[di] = true
      }
    })
  })
  return {
    done,
    total,
    pct: total === 0 ? 0 : Math.round((done / total) * 100),
    dayChecked,
  }
}

/** 达标周数：历史反馈完成度 ≥80，或本周实时完成度 ≥80。 */
export function countCompletedWeeks(
  feedbacks: WeekFeedback[],
  currentWeek: number,
  currentPct: number,
): number {
  const weeks = new Set(feedbacks.filter((f) => f.completion >= 80).map((f) => f.week))
  if (currentPct >= 80) weeks.add(currentWeek)
  return weeks.size
}

/** 按「周次 + 计划周期」精确匹配反馈，防止重新定制后旧周期的同周反馈串入新周期。 */
export function findWeekFeedback(
  feedbacks: WeekFeedback[],
  week: number,
  cycleId?: string,
): WeekFeedback | undefined {
  const targetCycle = cycleId ?? ''
  return feedbacks.find((f) => f.week === week && (f.cycleId ?? '') === targetCycle)
}

const DAY_NAMES = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'] as const

/**
 * 将某训练日顺延到其后最近且非周日（保留周日复盘日）的休息日；无可顺延休息日时返回 null。
 * 不修改入参，返回新 plan + 目标日索引。
 */
export function rescheduleTrainingDay(
  plan: WeekPlan,
  fromIdx: number,
): { plan: WeekPlan; targetIdx: number } | null {
  if (fromIdx < 0 || fromIdx >= plan.days.length) return null
  if (plan.days[fromIdx]?.type === 'rest') return null
  const targetIdx = plan.days.findIndex((day, i) => i > fromIdx && i < 6 && day.type === 'rest')
  if (targetIdx < 0) return null

  const days = plan.days.map((day) => ({
    ...day,
    exercises: day.exercises.map((ex) => ({ ...ex })),
  }))
  ;[days[fromIdx], days[targetIdx]] = [days[targetIdx], days[fromIdx]]
  days.forEach((day, i) => {
    day.day = DAY_NAMES[i]
  })

  return {
    targetIdx,
    plan: {
      ...plan,
      days,
      skippedDays: { ...plan.skippedDays, [String(fromIdx)]: true },
      adjustmentNote: `${plan.adjustmentNote} 已将今日训练顺延至${DAY_NAMES[targetIdx]}。`,
    },
  }
}

/** 清除指定周内若干天的全部打卡 key（顺延交换后避免完成态错位）。 */
export function clearChecksForDays(checks: CheckMap, week: number, dayIndices: number[]): CheckMap {
  const drop = new Set(dayIndices)
  const next: CheckMap = {}
  for (const [key, value] of Object.entries(checks)) {
    const [w, di] = key.split(':')
    if (Number(w) === week && drop.has(Number(di))) continue
    next[key] = value
  }
  return next
}

/** 从 fromIdx 起找下一个力量/运动日（含当天）；没有则返回 null。 */
export function nextTrainDayIndex(days: DayPlan[], fromIdx: number): number | null {
  if (!days.length) return null
  const start = Math.min(Math.max(fromIdx, 0), days.length - 1)
  for (let i = start; i < days.length; i++) {
    const t = days[i]?.type
    if (t === 'strength' || t === 'sport') return i
  }
  for (let i = 0; i < start; i++) {
    const t = days[i]?.type
    if (t === 'strength' || t === 'sport') return i
  }
  return null
}

/**
 * 计划页默认展开：今天；若今天是休息日，再展开本周下一次训练日，
 * 避免新用户周中打开看到「全空休息」却找不到练什么。
 */
export function defaultExpandedDayIndices(days: DayPlan[], todayIdx: number): number[] {
  const set = new Set<number>()
  if (todayIdx >= 0 && todayIdx < days.length) set.add(todayIdx)
  const today = days[todayIdx]
  if (today && today.type === 'rest') {
    const next = nextTrainDayIndex(days, todayIdx + 1)
    if (next != null) set.add(next)
  }
  return [...set].sort((a, b) => a - b)
}

/** 完成度够高才在计划页露出「完成本周 / 沿用」强 CTA，避免第 1 周 0% 时催收尾。 */
export function shouldOfferWeekAdvance(completionPct: number): boolean {
  return completionPct >= 50
}

/** 计算 BMI */
export function bmi(weightKg: number, heightCm: number): number {
  const m = heightCm / 100
  return weightKg / (m * m)
}

export function bmiLabel(v: number): string {
  if (v < 18.5) return '偏瘦'
  if (v < 24) return '正常'
  if (v < 28) return '超重'
  return '肥胖'
}

/** 每日蛋白质建议（增肌 1.6-2.0 g/kg） */
export function proteinRange(weightKg: number): [number, number] {
  return [Math.round(weightKg * 1.6), Math.round(weightKg * 2.0)]
}

/**
 * 按体重目标判定体重变化方向是否符合预期（Overview delta 着色用）。
 * - 增肌：上涨为 good，下降为 bad
 * - 减脂：下降为 good，上涨为 bad
 * - 塑形/保持：方向中性（关注体脂/围度而非体重绝对值），返回 neutral
 * |delta|<0.01kg（浮点噪声）一律视为 neutral。
 */
export function weightDeltaTone(
  goal: WeightGoal | undefined,
  delta: number,
): 'good' | 'bad' | 'neutral' {
  if (Math.abs(delta) < 0.01) return 'neutral'
  switch (goal) {
    case 'gain':
      return delta > 0 ? 'good' : 'bad'
    case 'lose':
      return delta < 0 ? 'good' : 'bad'
    case 'recomp':
    case 'maintain':
      return 'neutral'
    default:
      return delta > 0 ? 'good' : 'bad'
  }
}

/** 体重变化方向对应的语义颜色类，避免多个视图重复三元判断 */
export function weightToneClass(
  tone: 'good' | 'bad' | 'neutral',
  neutralClass = 'text-muted-foreground',
): string {
  if (tone === 'good') return 'text-emerald-600 dark:text-emerald-400'
  if (tone === 'bad') return 'text-red-500 dark:text-red-400'
  return neutralClass
}

/**
 * 更新某天的训练活跃度计数（打卡勾选 +1 / 取消勾选 -1，训练日历数据源）。
 * 结果 clamp 到 ≥0；减到 0（或从 0 再减）时删除键，不在文档里留无意义条目。
 * 数据无变化时原样返回（引用不变，避免触发多余重渲染与云端同步）。
 */
export function bumpActivity(map: ActivityMap, date: string, delta: number): ActivityMap {
  const prev = map[date] ?? 0
  const next = Math.max(0, prev + delta)
  if (next === prev) return map
  const out = { ...map }
  if (next === 0) delete out[date]
  else out[date] = next
  return out
}

/** 清理早于目标周次的旧打卡键，防止 checks JSONB 随周数无限膨胀 */
export function pruneChecksBeforeWeek(checks: CheckMap, minWeek: number): CheckMap {
  let changed = false
  const next: CheckMap = {}
  for (const [k, v] of Object.entries(checks)) {
    const w = Number(k.split(':')[0])
    if (!Number.isFinite(w) || w >= minWeek) {
      next[k] = v
    } else {
      changed = true
    }
  }
  return changed ? next : checks
}

/** 一个用户的全部应用状态（与远端 user_data.data 对应） */
export interface CloudState {
  profile: Profile
  weekPlan: WeekPlan
  checks: CheckMap
  weights: WeightEntry[]
  feedbacks: WeekFeedback[]
  setLogs: ExerciseLogMap
  /** 每日训练活跃度（训练日历数据源；打卡勾选时更新） */
  activity: ActivityMap
}

export type Setter<T> = (v: T | ((p: T) => T)) => void

export interface CloudStore {
  profile: [Profile, Setter<Profile>]
  weekPlan: [WeekPlan, Setter<WeekPlan>]
  checks: [CheckMap, Setter<CheckMap>]
  weights: [WeightEntry[], Setter<WeightEntry[]>]
  feedbacks: [WeekFeedback[], Setter<WeekFeedback[]>]
  setLogs: [ExerciseLogMap, Setter<ExerciseLogMap>]
  /** 每日训练活跃度（训练日历数据源） */
  activity: [ActivityMap, Setter<ActivityMap>]
  /** 远端数据加载（或迁移）完成前为 false，界面应显示加载态 */
  ready: boolean
  /** 本次登录触发了旧本地数据迁移 */
  migrated: boolean
  /** 最近一次防抖同步是否失败（断网/超时等）。数据已暂存本地，下次启动会自动重推 */
  syncError: boolean
  /** 首次拉取云端数据失败的错误信息；null = 正常。此时界面用本机缓存，且不会回写云端 */
  loadError: string | null
  /**
   * 本机尚未同步到云端的改动数（未同步标记为 1，无标记为 0）。
   * 与 cloudDirtyKey 同源，由外部 store 订阅驱动，界面可据此显示真实状态。
   */
  pendingCount: number
  /**
   * 重新同步：本机有未同步改动时改为「整份重推」（不能重拉，会冲掉离线写入），
   * 否则重新拉取远端。网络恢复事件也走这里。
   */
  retry: () => void
  /** 立即把最新状态写入云端（退出登录前调用，避免防抖窗口丢数据）。返回是否成功 */
  flush: () => Promise<boolean>
}

/** 初始状态：未 onboarding 的占位空计划 + 各数据域空集合（导出/测试也用） */
export function defaultCloudState(): CloudState {
  return {
    // 浅拷贝：避免每个默认实例共享同一个模块级对象引用，
    // 防止某处误做 profile.xxx = y 时污染全局默认值
    profile: { ...DEFAULT_PROFILE },
    // 占位空计划：未 onboarding 的用户在 AppSplash 短暂看到此默认值，
    // onboarding 完成后由规则引擎写入真实计划（buildWeekPlanFromProfile）
    weekPlan: {
      week: 1,
      startDate: currentMonday(),
      days: Array.from({ length: 7 }, (_, i) => ({
        day: ['周一', '周二', '周三', '周四', '周五', '周六', '周日'][i],
        focus: '休息',
        type: 'rest' as const,
        exercises: [],
      })),
      adjustmentNote: '完成引导后生成你的专属计划。',
    },
    checks: {},
    weights: [],
    feedbacks: [],
    setLogs: {},
    activity: {},
  }
}

function readCache(userId: string): CloudState | null {
  try {
    const raw = localStorage.getItem(cloudCacheKey(userId))
    if (raw == null) return null
    const parsed = JSON.parse(raw) as unknown
    const sanitized = sanitizeRemoteUserData(parsed)
    if (!sanitized) return null
    return { ...defaultCloudState(), ...sanitized }
  } catch {
    return null
  }
}

/**
 * 把远端文档合并进本机状态（纯函数，便于单测）。
 *
 * - `protectLocal=false`（默认）：远端整份覆盖，沿用历史行为。
 * - `protectLocal=true`：**只补本机缺失的域**，本机已有域一律保留。
 *   用于本机存在未同步改动的竞态——此时远端是旧版本，整份覆盖会抹掉
 *   离线期间的打卡 / 记组 / 体重。只做域级兜底，不做字段级合并：
 *   字段级合并属于 T7b，提前做反而会引入难以察觉的静默覆盖。
 */
export function mergeRemoteState(
  local: CloudState,
  remote: Partial<CloudState>,
  protectLocal = false,
): CloudState {
  if (!protectLocal) return { ...local, ...remote }
  const out: CloudState = { ...local }
  for (const key of Object.keys(remote) as (keyof CloudState)[]) {
    const value = remote[key]
    if (value !== undefined && out[key] === undefined) {
      Object.assign(out, { [key]: value })
    }
  }
  return out
}

/**
 * 云端同步存储：登录用户的单一数据源。
 * 启动时先用本地缓存秒开，再拉远端覆盖；远端为空则自动迁移旧版本地数据。
 * 之后每次变更写缓存并防抖 800ms 同步到 Supabase。
 *
 * 防丢数据：变更在防抖窗口内（或断网/保存失败时）只落了本地缓存，若下次启动
 * 直接让远端覆盖，这部分改动就丢了。因此每次变更先置「未同步标记」，保存成功
 * 才清除；启动时检测到标记就以本地缓存为准、跳过远端拉取，由持久化 effect 重推。
 *
 * T7a：云端读取失败（loadError）期间也照常写缓存并置标记，只是禁止自动 upsert，
 * 等用户点「重试」或网络恢复再整份重推；这样离线输入不会因刷新而蒸发。
 * 注意整文档 last-write-wins：本机有未同步改动时，重推会覆盖期间其他设备的写入。
 */
export function useCloudStorage(userId: string): CloudStore {
  const [state, setState] = useState<CloudState>(() => readCache(userId) ?? defaultCloudState())
  const [ready, setReady] = useState(false)
  const [migrated, setMigrated] = useState(false)
  const [syncError, setSyncError] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  // 递增即重新触发加载 effect（重试）
  const [reloadKey, setReloadKey] = useState(0)
  const stateRef = useRef(state)
  useEffect(() => {
    stateRef.current = state
  }, [state])
  // 最近一次「已确认同步到云端」的状态引用。用来区分「真的有新改动」与
  // 「只是 ready / loadError 变了导致 effect 重跑」：后者不该重新标脏或重复推云端。
  // 每次保存成功后会更新为对应 snapshot。
  const syncedStateRef = useRef(state)
  const pendingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const saveSeqRef = useRef(0)
  const clearedExternallyRef = useRef(false)
  const cachedStateRef = useRef<CloudState | null>(null)
  // 未同步标记存在 localStorage，用外部 store 订阅让它能驱动 UI（无需在 effect 里 setState）
  const hasPending = useSyncExternalStore(subscribeCloudDirty, () => isCloudDirty(userId))

  // 同浏览器多标签页同步：感知另一标签删号/清缓存（中止防抖，防止复活已删账号）或更新数据
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === cloudDirtyKey(userId)) {
        notifyCloudDirty()
        return
      }
      if (e.key !== cloudCacheKey(userId)) return
      if (e.newValue === null) {
        clearedExternallyRef.current = true
        if (pendingTimerRef.current) {
          clearTimeout(pendingTimerRef.current)
          pendingTimerRef.current = null
        }
        notifyCloudDirty()
        return
      }
      const next = readCache(userId)
      if (!next) return
      // 本标签没有未提交改动时跟进另一标签的最新缓存，降低陈旧标签页 LWW 覆盖概率
      if (stateRef.current === syncedStateRef.current) {
        syncedStateRef.current = next
        stateRef.current = next
        setState(next)
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [userId])

  // 初次加载：远端优先；无远端数据时尝试迁移旧本地数据
  useEffect(() => {
    let cancelled = false
    clearedExternallyRef.current = false
    void (async () => {
      // 本地有未确认同步的改动且缓存完好：跳过拉取以免远端旧数据覆盖新改动。
      // 若 dirty 在但本地缓存缺失/损坏，说明本机已无待推副本，必须清 dirty 并重拉远端，
      // 绝不能拿 defaultCloudState() 冒充离线写入清空云端数据。
      const hadDirty = isCloudDirty(userId)
      const localCached = hadDirty ? readCache(userId) : null
      if (hadDirty && !localCached) {
        clearCloudDirty(userId)
      }
      if (hadDirty && localCached) {
        if (!cancelled) setReady(true)
        return
      }
      let remote
      try {
        remote = await loadUserData(userId)
      } catch (e) {
        // 读失败 ≠ 没有数据：绝不能走"新建默认文档"的分支，否则会用默认值覆盖云端。
        // 这里只把错误抛给界面，用本机缓存先让用户用起来，并阻止自动回写直到重试成功。
        if (cancelled) return
        setLoadError(e instanceof Error ? e.message : '云端数据加载失败')
        setReady(true)
        return
      }
      if (cancelled) return
      setLoadError(null)
      if (remote && Object.values(remote).some((v) => v !== undefined)) {
        // 本机确实存在带缓存的未同步改动时不整份覆盖，只补本机缺失的域；
        // 无本地未同步改动时把合并后的远端快照同步记录为基线，避免误标脏和冗余回写。
        const dirty = isCloudDirty(userId) && readCache(userId) !== null
        const merged = mergeRemoteState(stateRef.current, remote, dirty)
        if (!dirty) syncedStateRef.current = merged
        stateRef.current = merged
        setState(merged)
      } else {
        const legacy = readLegacyData()
        const next = { ...defaultCloudState(), ...readCache(userId), ...legacy }
        stateRef.current = next
        setState(next)
        if (legacy) setMigrated(true)
        const ok = await saveUserData(userId, next)
        if (cancelled) return
        if (ok) {
          syncedStateRef.current = next
          if (legacy) clearLegacyData()
        }
      }
      if (!cancelled) setReady(true)
    })()
    return () => {
      cancelled = true
    }
  }, [userId, reloadKey])

  // 变更持久化：本地缓存 + 防抖同步云端。
  // T7a 把「写本机」与「写云端」拆成两件事：云端读取失败时仍要落本机缓存
  //（否则离线期间的打卡 / 记组 / 体重只存在 React 内存里，刷新即丢），
  // 但绝不能自动 upsert —— 本机缓存可能是旧的，推上去会覆盖云端真实数据。
  useEffect(() => {
    if (!ready || clearedExternallyRef.current) return

    // ① 无论 loadError，只在状态引用变化时写入本机缓存（避免 loadError/ready 变动触发冗余序列化）
    if (state !== cachedStateRef.current) {
      try {
        localStorage.setItem(cloudCacheKey(userId), JSON.stringify(state))
        cachedStateRef.current = state
      } catch {
        /* ignore */
      }
    }
    // 只有真的产生了新改动、或启动前就带着未同步标记时才置 dirty。
    // 读失败但用户什么都没改时不置位：缓存可能比云端旧，不能误报「有待同步改动」，
    // 更不能让下次启动的 dirty 短路把旧缓存整份推上云端。
    const changed = state !== syncedStateRef.current
    if (changed || isCloudDirty(userId)) markCloudDirty(userId)

    // ② 云端读取失败时禁止自动 upsert；改动已安全落本机，等「重试」或联网事件重推
    if (loadError) return
    // 没有新改动也没有待同步标记时不必再推一次（重推成功后 loadError 变 null
    // 会让本 effect 重跑，这里拦掉那次无谓的重复 upsert）
    if (!changed && !isCloudDirty(userId)) return

    // ③ 800ms 防抖 + snapshot / seq 竞态保护
    const snapshot = state
    const timer = setTimeout(() => {
      pendingTimerRef.current = null
      if (clearedExternallyRef.current) return
      const seq = ++saveSeqRef.current
      void saveUserData(userId, snapshot).then((ok) => {
        if (clearedExternallyRef.current) return
        // 保存期间又有了新变更或更晚发出的写请求时不能清标记：
        // 新一轮防抖保存会负责清，或由下次启动重推
        if (ok && stateRef.current === snapshot && seq === saveSeqRef.current) {
          syncedStateRef.current = snapshot
          clearCloudDirty(userId)
          setSyncError(false)
        } else if (!ok && seq === saveSeqRef.current) {
          setSyncError(true)
        }
        // ok=true 但 stateRef!==snapshot：新一轮防抖会负责，保持当前 syncError
      })
    }, 800)
    pendingTimerRef.current = timer
    return () => {
      clearTimeout(timer)
      if (pendingTimerRef.current === timer) pendingTimerRef.current = null
    }
  }, [state, ready, userId, loadError])

  const retry = useCallback(() => {
    // 本机有未同步改动时**不能重拉**：远端是旧版本，整份覆盖会抹掉离线期间的写入。
    // 改为把本机整份重推。注意：只要本次推送成功（ok=true），必须更新 syncedStateRef
    // 并清掉 loadError——即便期间又有新编辑，清空 loadError 后持久化 effect 会自动
    // 为最新状态调度防抖重推，不能锁死在 loadError 态。
    if (isCloudDirty(userId)) {
      const snapshot = stateRef.current
      const seq = ++saveSeqRef.current
      setSyncError(false)
      void saveUserData(userId, snapshot).then((ok) => {
        if (ok) {
          syncedStateRef.current = snapshot
          setLoadError(null)
          setSyncError(false)
          if (stateRef.current === snapshot && seq === saveSeqRef.current) {
            clearCloudDirty(userId)
          }
        } else if (seq === saveSeqRef.current) {
          setSyncError(true)
        }
      })
      return
    }
    // 没有本机改动：走原有重拉路径，把云端最新数据取回来
    setLoadError(null)
    setReady(false)
    setReloadKey((k) => k + 1)
  }, [userId])

  const flush = useCallback(async () => {
    // 云端数据没拉下来时不允许回写（否则用本地旧数据覆盖云端）
    if (loadError) return false
    const snapshot = stateRef.current
    const seq = ++saveSeqRef.current
    const ok = await saveUserData(userId, snapshot)
    if (ok && stateRef.current === snapshot && seq === saveSeqRef.current) {
      syncedStateRef.current = snapshot
      clearCloudDirty(userId)
      setSyncError(false)
    } else if (!ok && seq === saveSeqRef.current) {
      setSyncError(true)
    }
    return ok
  }, [userId, loadError])

  const makeSetter = useCallback(
    <K extends keyof CloudState>(key: K): Setter<CloudState[K]> =>
      (v) =>
        setState((prev) => ({
          ...prev,
          [key]: typeof v === 'function' ? (v as (p: CloudState[K]) => CloudState[K])(prev[key]) : v,
        })),
    [],
  )

  const setters = useMemo(
    () => ({
      profile: makeSetter('profile'),
      weekPlan: makeSetter('weekPlan'),
      checks: makeSetter('checks'),
      weights: makeSetter('weights'),
      feedbacks: makeSetter('feedbacks'),
      setLogs: makeSetter('setLogs'),
      activity: makeSetter('activity'),
    }),
    [makeSetter],
  )

  return {
    profile: [state.profile, setters.profile],
    weekPlan: [state.weekPlan, setters.weekPlan],
    checks: [state.checks, setters.checks],
    weights: [state.weights, setters.weights],
    feedbacks: [state.feedbacks, setters.feedbacks],
    setLogs: [state.setLogs, setters.setLogs],
    activity: [state.activity, setters.activity],
    ready,
    migrated,
    syncError,
    loadError,
    pendingCount: hasPending ? 1 : 0,
    retry,
    flush,
  }
}
