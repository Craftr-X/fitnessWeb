import { beforeEach, describe, expect, it } from 'vitest'
import { readLegacyData, sanitizeRemoteUserData } from '@/lib/sync'
import { buildWeekPlanFromProfile } from '@/lib/planEngine'
import { LS_KEYS } from '@/lib/store'

/* ------------------------------------------------------------------ */
/* readLegacyData —— 旧版本地数据读取（账号体系上线前的无前缀 key）      */
/* ------------------------------------------------------------------ */
describe('readLegacyData', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('全部 key 缺失时返回 null', () => {
    expect(readLegacyData()).toBeNull()
  })

  it('只返回实际存在的 key，缺失字段不得带 undefined（防止展开合并覆盖默认值）', () => {
    // 老用户场景：有打卡和体重数据，但从来没有过 profile
    localStorage.setItem(LS_KEYS.checks, JSON.stringify({ '1:0:0': true }))
    localStorage.setItem(LS_KEYS.weights, JSON.stringify([{ date: '2026-08-01', weight: 60, bodyFat: null }]))

    const data = readLegacyData()
    expect(data).not.toBeNull()
    expect(data?.checks).toEqual({ '1:0:0': true })
    expect(data?.weights).toHaveLength(1)
    // 关键断言：缺失字段连 key 都不存在，{ ...defaults, ...data } 才不会把 profile 覆盖成 undefined
    expect('profile' in data!).toBe(false)
    expect('weekPlan' in data!).toBe(false)
    expect('feedbacks' in data!).toBe(false)
  })

  it('全部 key 存在时完整返回', () => {
    const validDays = Array.from({ length: 7 }, (_, i) => ({
      day: ['周一', '周二', '周三', '周四', '周五', '周六', '周日'][i],
      focus: '休息',
      type: 'rest' as const,
      exercises: [],
    }))
    localStorage.setItem(LS_KEYS.profile, JSON.stringify({ name: '我', heightCm: 170 }))
    localStorage.setItem(LS_KEYS.weekPlan, JSON.stringify({ week: 3, startDate: '2026-08-03', days: validDays }))
    localStorage.setItem(LS_KEYS.checks, JSON.stringify({}))
    localStorage.setItem(LS_KEYS.weights, JSON.stringify([]))
    localStorage.setItem(LS_KEYS.feedback, JSON.stringify([]))

    const data = readLegacyData()
    expect(data?.profile?.heightCm).toBe(170)
    expect(data?.weekPlan?.week).toBe(3)
  })

  it('旧版 weekPlan 缺损（days 不足 7 天）时安全剔除，防止首页渲染崩溃', () => {
    localStorage.setItem(LS_KEYS.profile, JSON.stringify({ name: '我', heightCm: 170 }))
    localStorage.setItem(LS_KEYS.weekPlan, JSON.stringify({ week: 3, startDate: '2026-08-03', days: [] }))

    const data = readLegacyData()
    expect(data?.profile?.heightCm).toBe(170)
    expect(data?.weekPlan).toBeUndefined()
  })

  it('单个 key 的 JSON 损坏时跳过该 key，不影响其他字段', () => {
    localStorage.setItem(LS_KEYS.checks, '{broken json')
    localStorage.setItem(LS_KEYS.weights, JSON.stringify([{ date: '2026-08-01', weight: 60, bodyFat: null }]))

    const data = readLegacyData()
    expect('checks' in data!).toBe(false)
    expect(data?.weights).toHaveLength(1)
  })

  it('所有 key 的 JSON 都损坏时返回 null', () => {
    localStorage.setItem(LS_KEYS.checks, '{broken')
    expect(readLegacyData()).toBeNull()
  })
})

describe('sanitizeRemoteUserData —— 远端数据结构兜底', () => {
  it('非对象或数组返回 null', () => {
    expect(sanitizeRemoteUserData(null)).toBeNull()
    expect(sanitizeRemoteUserData([])).toBeNull()
    expect(sanitizeRemoteUserData('bad')).toBeNull()
  })

  it('剔除 days 不足 7 天的损坏 weekPlan 与非法字段，保留合法域', () => {
    const out = sanitizeRemoteUserData({
      profile: { name: '我', heightCm: 175 },
      weekPlan: { week: 2, startDate: '2026-11-23', days: [{ day: '周一' }], adjustmentNote: '' },
      weights: 'not-array',
      checks: { '1:0:0': true },
    })
    expect(out?.profile?.heightCm).toBe(175)
    expect(out?.weekPlan).toBeUndefined()
    expect(out?.weights).toBeUndefined()
    expect(out?.checks).toEqual({ '1:0:0': true })
  })

  it('trainWeekdays 往返保留合法字段，缺失或损坏字段不崩溃且排课回退原规则', () => {
    const withDays = sanitizeRemoteUserData({
      profile: { name: '我', heightCm: 175, trainDaysPerWeek: 3, trainWeekdays: [1, 3, 5] },
    })
    expect((withDays?.profile as { trainWeekdays?: number[] })?.trainWeekdays).toEqual([1, 3, 5])

    const legacy = sanitizeRemoteUserData({
      profile: { name: '老用户', heightCm: 170, trainDaysPerWeek: 4 },
    })
    expect(legacy?.profile?.trainDaysPerWeek).toBe(4)
    const legacyPlan = buildWeekPlanFromProfile(legacy!.profile!, 1, null, '2026-12-21')
    expect(legacyPlan.days.map((d, i) => (d.type === 'strength' ? i : -1)).filter((i) => i >= 0)).toEqual([0, 1, 3, 4])

    for (const bad of ['invalid', 123, [99, -1, 1.2, 'x']]) {
      const corrupted = sanitizeRemoteUserData({
        profile: { name: '坏数据', heightCm: 175, trainDaysPerWeek: 3, trainWeekdays: bad },
      })
      expect(corrupted?.profile?.name).toBe('坏数据')
      const plan = buildWeekPlanFromProfile(corrupted!.profile!, 1, null, '2026-12-21')
      expect(plan.days.map((d, i) => (d.type === 'strength' ? i : -1)).filter((i) => i >= 0)).toEqual([0, 2, 4])
    }
  })
})
