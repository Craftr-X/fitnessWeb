import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WeekPlan } from '@/types'

const VALID_PLAN: WeekPlan = {
  week: 2,
  startDate: '2026-11-23',
  adjustmentNote: 'ok',
  days: Array.from({ length: 7 }, (_, i) => ({
    day: ['周一', '周二', '周三', '周四', '周五', '周六', '周日'][i],
    focus: '休息',
    type: 'rest' as const,
    exercises: [],
  })),
}

const mockSelectLimit = vi.hoisted(() => vi.fn())
const mockUpsert = vi.hoisted(() => vi.fn())

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          limit: mockSelectLimit,
        }),
      }),
      upsert: mockUpsert,
    }),
  },
}))

import { loadUserData, saveUserData } from '@/lib/sync'

describe('sync · loadUserData 与 saveUserData 真实边界', () => {
  afterEach(() => {
    mockSelectLimit.mockReset()
    mockUpsert.mockReset()
  })

  it('loadUserData：空数组 [] 视为新用户返回 null；有数据时做清洗并返回', async () => {
    mockSelectLimit.mockResolvedValueOnce({ data: [], error: null })
    await expect(loadUserData('u-new')).resolves.toBeNull()

    mockSelectLimit.mockResolvedValueOnce({
      data: [
        {
          data: {
            weekPlan: VALID_PLAN,
            weights: [
              { date: '2026-11-10', weight: 'bad-num' },
              { date: '2026-11-11', weight: 71.2 },
            ],
          },
        },
      ],
      error: null,
    })
    const loaded = await loadUserData('u-exist')
    expect(loaded?.weekPlan?.week).toBe(2)
    expect(loaded?.weights).toEqual([{ date: '2026-11-11', weight: 71.2, bodyFat: null }])
  })

  it('loadUserData：远端返回 error 时直接抛错（严禁返回 null 误判为新用户）', async () => {
    mockSelectLimit.mockResolvedValueOnce({ data: null, error: { message: 'RLS denied' } })
    await expect(loadUserData('u-err')).rejects.toThrow('RLS denied')
  })

  it('saveUserData：成功返回 true；失败或异常返回 false 且不抛错', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockUpsert.mockResolvedValueOnce({ error: null })
    await expect(saveUserData('u-ok', { weekPlan: VALID_PLAN })).resolves.toBe(true)

    mockUpsert.mockResolvedValueOnce({ error: { message: '503 upstream' } })
    await expect(saveUserData('u-fail', { weekPlan: VALID_PLAN })).resolves.toBe(false)

    mockUpsert.mockRejectedValueOnce(new Error('network down'))
    await expect(saveUserData('u-throw', { weekPlan: VALID_PLAN })).resolves.toBe(false)
    errSpy.mockRestore()
  })
})
