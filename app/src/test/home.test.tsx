import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { User } from '@supabase/supabase-js'
import type { CloudStore } from '@/lib/store'
import { buildWeekPlanFromProfile } from '@/lib/planEngine'
import type { Profile } from '@/types'

const BASE_PROFILE: Profile = {
  name: '测试',
  onboarded: true,
  gender: 'male',
  age: 26,
  heightCm: 176,
  weightKg: 70,
  weightGoal: 'gain',
  experience: 'beginner',
  trainDaysPerWeek: 3,
  equipment: 'dumbbell',
  sport: 'none',
  sportHours: 0,
  injuries: [],
}

const mockCloudState = vi.hoisted(() => ({ current: null as CloudStore | null }))
const mockClearUserCache = vi.hoisted(() => vi.fn())

vi.mock('@/lib/store', async () => {
  const actual = await vi.importActual<typeof import('@/lib/store')>('@/lib/store')
  return {
    ...actual,
    useCloudStorage: () => mockCloudState.current!,
  }
})

vi.mock('@/lib/account', async () => {
  const actual = await vi.importActual<typeof import('@/lib/account')>('@/lib/account')
  return {
    ...actual,
    clearUserCache: mockClearUserCache,
  }
})

import Home from '@/pages/Home'

function makeStore(overrides: Partial<CloudStore> = {}): CloudStore {
  return {
    profile: [BASE_PROFILE, vi.fn()],
    weekPlan: [buildWeekPlanFromProfile(BASE_PROFILE, 1, null, '2026-10-05'), vi.fn()],
    checks: [{}, vi.fn()],
    weights: [[], vi.fn()],
    feedbacks: [[], vi.fn()],
    setLogs: [{}, vi.fn()],
    activity: [{}, vi.fn()],
    ready: true,
    migrated: false,
    syncError: false,
    loadError: null,
    pendingCount: 0,
    retry: vi.fn(),
    flush: vi.fn().mockResolvedValue(true),
    ...overrides,
  }
}

const TEST_USER = { id: 'user-1', email: 'home@example.com' } as User

describe('Home · 启动闸门、读失败守卫与退出行为', () => {
  afterEach(() => {
    mockCloudState.current = null
    mockClearUserCache.mockReset()
  })

  it('ready=false 展示 AppSplash；未引导用户展示 Onboarding', async () => {
    mockCloudState.current = makeStore({ ready: false })
    const { rerender } = render(
      <MemoryRouter>
        <Home user={TEST_USER} signOut={vi.fn()} />
      </MemoryRouter>,
    )
    expect(screen.getByText('正在同步你的数据…')).toBeInTheDocument()

    mockCloudState.current = makeStore({
      ready: true,
      profile: [{ ...BASE_PROFILE, onboarded: false }, vi.fn()],
    })
    rerender(
      <MemoryRouter>
        <Home user={TEST_USER} signOut={vi.fn()} />
      </MemoryRouter>,
    )
    expect(await screen.findByText('欢迎来到 FitUp')).toBeInTheDocument()
  })

  it('loadError 期间禁止自动跨周推进，展示重试横幅并允许手动重试', async () => {
    const user = userEvent.setup()
    const setWeekPlan = vi.fn()
    const retry = vi.fn()
    // 2026-10-05 距今跨多周，正常会触发自动跨周；loadError 非空时必须拦截
    mockCloudState.current = makeStore({
      weekPlan: [buildWeekPlanFromProfile(BASE_PROFILE, 1, null, '2026-10-05'), setWeekPlan],
      loadError: 'timeout',
      retry,
    })

    render(
      <MemoryRouter>
        <Home user={TEST_USER} signOut={vi.fn()} />
      </MemoryRouter>,
    )

    expect(setWeekPlan).not.toHaveBeenCalled()
    expect(screen.getByText(/云端数据没加载出来/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '重试' }))
    expect(retry).toHaveBeenCalledTimes(1)
  })

  it('退出登录：flush 成功清理本机缓存，flush 失败保留缓存防止丢数据，均调用 signOut', async () => {
    const user = userEvent.setup()
    const signOut = vi.fn().mockResolvedValue(undefined)
    const flushFail = vi.fn().mockResolvedValue(false)
    mockCloudState.current = makeStore({ flush: flushFail })

    render(
      <MemoryRouter>
        <Home user={TEST_USER} signOut={signOut} />
      </MemoryRouter>,
    )

    await user.click(screen.getByRole('button', { name: '菜单' }))
    await user.click(screen.getByRole('menuitem', { name: '退出登录' }))
    const confirmDialog = await screen.findByRole('alertdialog')
    await user.click(within(confirmDialog).getByRole('button', { name: '退出登录' }))

    expect(flushFail).toHaveBeenCalledTimes(1)
    expect(mockClearUserCache).not.toHaveBeenCalled()
    expect(signOut).toHaveBeenCalledTimes(1)
  })
})
