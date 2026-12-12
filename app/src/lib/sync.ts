import { supabase } from '@/lib/supabase'
import { cleanExerciseLogMap, LS_KEYS } from '@/lib/store'
import type { ActivityMap, CheckMap, ExerciseLogMap, Profile, WeekFeedback, WeekPlan, WeightEntry } from '@/types'

/** 一个用户的全部应用数据（整文档存储在 user_data.data jsonb 中） */
export interface UserData {
  profile?: Profile
  weekPlan?: WeekPlan
  checks?: CheckMap
  weights?: WeightEntry[]
  feedbacks?: WeekFeedback[]
  setLogs?: ExerciseLogMap
  /** 每日训练活跃度（训练日历数据源；老文档缺省，读侧用默认 {} 兜底） */
  activity?: ActivityMap
}

/** 单次读取的超时（毫秒）：线上遇到过请求挂住，页面永久停在「正在同步」 */
export const LOAD_TIMEOUT_MS = 8000

/** 单次写入的超时（毫秒）：防止迁移分支的 await saveUserData 挂住导致永久 splash */
export const SAVE_TIMEOUT_MS = 8000

/**
 * 给 thenable 套一层超时；超时后原请求即使迟到达也被忽略。
 */
export function withTimeout<T>(thenable: PromiseLike<T>, ms: number, label = '加载'): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label}超时（${ms}ms）`)), ms)
    Promise.resolve(thenable).then(
      (v) => {
        clearTimeout(timer)
        resolve(v)
      },
      (e) => {
        clearTimeout(timer)
        reject(e)
      },
    )
  })
}

/**
 * 可中止的超时封装：超时触发 AbortController.abort()，防止慢网迟到写入在后端乱序覆盖更新状态。
 */
export function withAbortableTimeout<T>(
  run: (signal: AbortSignal) => PromiseLike<T>,
  ms: number,
  label = '加载',
): Promise<T> {
  const controller = new AbortController()
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      controller.abort()
      reject(new Error(`${label}超时（${ms}ms）`))
    }, ms)
    Promise.resolve(run(controller.signal)).then(
      (v) => {
        clearTimeout(timer)
        resolve(v)
      },
      (e) => {
        clearTimeout(timer)
        reject(e)
      },
    )
  })
}

/** 给 Supabase PostgREST 查询附加 abortSignal（兼容单测里的简版 thenable mock） */
export function attachAbortSignal<T>(query: T, signal: AbortSignal): T {
  const q = query as { abortSignal?: (s: AbortSignal) => T }
  return typeof q?.abortSignal === 'function' ? q.abortSignal(signal) : query
}

/**
 * 远端/缓存/旧版 JSONB 文档运行时兜底清洗：防缺损或类型错乱导致首页渲染崩溃。
 */
export function sanitizeRemoteUserData(raw: unknown): UserData | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const src = raw as Record<string, unknown>
  const out: UserData = {}
  if (src.profile && typeof src.profile === 'object' && !Array.isArray(src.profile)) {
    const p = src.profile as Partial<Profile>
    out.profile = {
      ...p,
      name: typeof p.name === 'string' ? p.name : '我',
      heightCm: typeof p.heightCm === 'number' && Number.isFinite(p.heightCm) && p.heightCm > 0 ? p.heightCm : 170,
    }
  }
  const wp = src.weekPlan as Partial<WeekPlan> | undefined
  if (
    wp &&
    typeof wp === 'object' &&
    !Array.isArray(wp) &&
    typeof wp.week === 'number' &&
    Number.isFinite(wp.week) &&
    wp.week >= 1 &&
    typeof wp.startDate === 'string' &&
    Array.isArray(wp.days) &&
    wp.days.length >= 7 &&
    wp.days.every(
      (d) =>
        d &&
        typeof d === 'object' &&
        !Array.isArray(d) &&
        typeof d.day === 'string' &&
        typeof d.type === 'string' &&
        Array.isArray(d.exercises),
    )
  ) {
    out.weekPlan = wp as WeekPlan
  }
  if (src.checks && typeof src.checks === 'object' && !Array.isArray(src.checks)) {
    out.checks = src.checks as CheckMap
  }
  if (Array.isArray(src.weights)) {
    const validWeights = (src.weights as unknown[]).filter(
      (w): w is WeightEntry =>
        !!w &&
        typeof w === 'object' &&
        !Array.isArray(w) &&
        typeof (w as WeightEntry).date === 'string' &&
        typeof (w as WeightEntry).weight === 'number' &&
        Number.isFinite((w as WeightEntry).weight),
    )
    out.weights = validWeights
      .map((w) => ({
        ...w,
        bodyFat:
          typeof w.bodyFat === 'number' && Number.isFinite(w.bodyFat) ? w.bodyFat : null,
      }))
      .sort((a, b) => `${a.date}T${a.time ?? ''}`.localeCompare(`${b.date}T${b.time ?? ''}`))
  }
  if (Array.isArray(src.feedbacks)) {
    out.feedbacks = (src.feedbacks as unknown[])
      .filter(
        (f): f is WeekFeedback =>
          !!f &&
          typeof f === 'object' &&
          !Array.isArray(f) &&
          typeof (f as WeekFeedback).week === 'number' &&
          typeof (f as WeekFeedback).date === 'string',
      )
      .map((f) => ({
        ...f,
        soreness: Array.isArray(f.soreness) ? f.soreness : [],
      }))
  }
  if (src.setLogs && typeof src.setLogs === 'object' && !Array.isArray(src.setLogs)) {
    out.setLogs = cleanExerciseLogMap(src.setLogs as ExerciseLogMap)
  }
  if (src.activity && typeof src.activity === 'object' && !Array.isArray(src.activity)) {
    out.activity = src.activity as ActivityMap
  }
  return out
}

/**
 * 拉取远端数据。
 * - 返回 null = 确认没有这行数据（新用户）
 * - 抛错 = 读取失败（断网 / 超时 / RLS 拒绝）
 *
 * 这两者必须区分开：调用方拿到 null 会写入一份默认状态，如果"读取失败"也返回 null，
 * 一次网络抖动就会用默认值覆盖掉云端真实数据。
 *
 * 注意这里用 `limit(1)` 拿数组，而不是 `maybeSingle()`：后者在「0 行」时会返回
 * 一个 PGRST116 错误（不是 data:null/error:null），跟真正的读失败混在一起没法区分。
 */
export async function loadUserData(userId: string, timeoutMs: number = LOAD_TIMEOUT_MS): Promise<UserData | null> {
  if (!supabase) return null
  type Row = { data: UserData | null }
  const { data, error } = await withAbortableTimeout(
    (signal) =>
      attachAbortSignal(
        supabase!
          .from('user_data')
          .select('data')
          .eq('user_id', userId)
          .limit(1),
        signal,
      ) as unknown as PromiseLike<{ data: Row[] | null; error: { message: string } | null }>,
    timeoutMs,
  )
  if (error) throw new Error(error.message)
  const row = Array.isArray(data) ? data[0] : null
  return sanitizeRemoteUserData(row?.data ?? null)
}

/**
 * 整文档 upsert 到远端。
 * 超时/异常一律返回 false（保持调用方的 boolean 语义），绝不抛错：
 * 加载阶段的迁移分支直接 await 这里，抛错会让页面永久停在 splash。
 */
export async function saveUserData(
  userId: string,
  data: UserData,
  timeoutMs: number = SAVE_TIMEOUT_MS,
): Promise<boolean> {
  if (!supabase) return false
  try {
    const { error } = await withAbortableTimeout(
      (signal) =>
        attachAbortSignal(
          supabase!
            .from('user_data')
            .upsert({ user_id: userId, data, updated_at: new Date().toISOString() }),
          signal,
        ) as unknown as PromiseLike<{ error: { message: string } | null }>,
      timeoutMs,
      '保存',
    )
    if (error) {
      console.error('[FitUp] 同步到云端失败：', error.message)
      return false
    }
    return true
  } catch (e) {
    console.error('[FitUp] 同步到云端失败：', e instanceof Error ? e.message : String(e))
    return false
  }
}

function readLegacy<T>(key: string): T | undefined {
  try {
    const raw = localStorage.getItem(key)
    return raw != null ? (JSON.parse(raw) as T) : undefined
  } catch {
    return undefined
  }
}

/**
 * 读取账号体系上线前的旧 localStorage 数据（无前缀的 fitup:* key），并经统一清洗。
 * 有任何有效数据则返回组装好的 UserData，否则返回 null。
 */
export function readLegacyData(): UserData | null {
  // 只收集实际存在的 key：缺省的字段不能写成 undefined，
  // 否则展开合并时会把默认值覆盖成 undefined（如 profile 缺失导致运行时崩溃）
  const data: UserData = {}
  const profile = readLegacy<Profile>(LS_KEYS.profile)
  if (profile !== undefined) data.profile = profile
  const weekPlan = readLegacy<WeekPlan>(LS_KEYS.weekPlan)
  if (weekPlan !== undefined) data.weekPlan = weekPlan
  const checks = readLegacy<CheckMap>(LS_KEYS.checks)
  if (checks !== undefined) data.checks = checks
  const weights = readLegacy<WeightEntry[]>(LS_KEYS.weights)
  if (weights !== undefined) data.weights = weights
  const feedbacks = readLegacy<WeekFeedback[]>(LS_KEYS.feedback)
  if (feedbacks !== undefined) data.feedbacks = feedbacks
  const setLogs = readLegacy<ExerciseLogMap>(LS_KEYS.setLogs)
  if (setLogs !== undefined) data.setLogs = setLogs
  const sanitized = sanitizeRemoteUserData(data)
  if (!sanitized) return null
  return Object.values(sanitized).some((v) => v !== undefined) ? sanitized : null
}

/**
 * 清理旧版无前缀 localStorage 数据（fitup:*），仅在迁移数据确认安全落云后调用，
 * 防止同一设备后续切换或新建其他账号时重复迁入他人历史健康数据。
 */
export function clearLegacyData(): void {
  for (const key of Object.values(LS_KEYS)) {
    try {
      localStorage.removeItem(key)
    } catch {
      /* ignore */
    }
  }
}
