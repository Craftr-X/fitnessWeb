import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { ThemeProvider } from 'next-themes'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '@supabase/supabase-js'
import Home from '@/pages/Home'
import Onboarding from '@/pages/Onboarding'
import ErrorBoundary from '@/components/ErrorBoundary'
import TurnstileWidget from '@/components/TurnstileWidget'
import { formatLocalDate, parseLocalDate } from '@/lib/date'
import { buildWeekPlanFromProfile } from '@/lib/planEngine'
import { dailyChartData } from '@/lib/weightChart'
import { compareWeeks } from '@/lib/weekCompare'
import { cloudCacheKey, defaultCloudState, isCloudDirty } from '@/lib/store'
import type { UserData } from '@/lib/sync'

const { loadUserDataMock, saveUserDataMock } = vi.hoisted(() => ({
  loadUserDataMock: vi.fn<(uid: string) => Promise<UserData | null>>(),
  saveUserDataMock: vi.fn<(uid: string, data: UserData) => Promise<boolean>>(),
}))

vi.mock('@/lib/sync', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/sync')>()),
  loadUserData: loadUserDataMock,
  saveUserData: saveUserDataMock,
}))

function makeUser(id = 'u-p0', email = 'p0@example.com'): User {
  return { id, email, app_metadata: {}, user_metadata: {}, aud: 'authenticated', created_at: '' }
}

describe('P0-1：Home 读失败期间禁止自动跨周标脏覆盖云端', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
    saveUserDataMock.mockResolvedValue(true)
  })

  it('loadError 期间即使缓存 weekPlan.startDate 落后当前周，也不推进周次、不置 dirty', async () => {
    const uid = 'u-p0-rollover'
    const base = defaultCloudState()
    const profile = { ...base.profile, onboarded: true, weightGoal: 'gain' as const }
    const oldPlan = buildWeekPlanFromProfile(profile, 1, null, '2026-01-05')
    localStorage.setItem(
      cloudCacheKey(uid),
      JSON.stringify({ ...base, profile, weekPlan: oldPlan }),
    )
    loadUserDataMock.mockRejectedValueOnce(new Error('network error'))

    render(
      <ThemeProvider attribute="class" defaultTheme="light">
        <MemoryRouter>
          <Home user={makeUser(uid)} signOut={vi.fn(async () => {})} />
        </MemoryRouter>
      </ThemeProvider>,
    )

    expect(await screen.findByText(/云端数据没加载出来/)).toBeInTheDocument()
    expect(screen.getByText('第 1 周')).toBeInTheDocument()
    expect(isCloudDirty(uid)).toBe(false)
    expect(saveUserDataMock).not.toHaveBeenCalled()
  })
})

describe('P0-3：日期安全解析与异常日期不崩溃', () => {
  it('parseLocalDate / formatLocalDate 对非法日期返回安全兜底', () => {
    expect(parseLocalDate('bad')).toBeNull()
    expect(parseLocalDate('')).toBeNull()
    expect(formatLocalDate('bad', 'M月d日')).toBe('bad')
    expect(formatLocalDate('', 'M月d日')).toBe('—')
  })

  it('dailyChartData 与 compareWeeks 遇非法日期不抛 RangeError', () => {
    expect(() =>
      dailyChartData([{ date: 'not-a-date', weight: 70, bodyFat: null }], 'all'),
    ).not.toThrow()
    expect(dailyChartData([{ date: 'not-a-date', weight: 70, bodyFat: null }], 'all')).toEqual([])

    const plan = buildWeekPlanFromProfile({ name: '我', heightCm: 170 }, 2, null, 'not-a-date')
    expect(() =>
      compareWeeks({ weekPlan: plan, checks: {}, feedbacks: [], weights: [], activity: {} }),
    ).not.toThrow()
  })
})

describe('P0-6：Onboarding 先看计划校验与 NaN 拦截 / ErrorBoundary TTL / Turnstile 脚本恢复', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    sessionStorage.clear()
    delete window.turnstile
    document.head.querySelectorAll('script').forEach((s) => s.remove())
  })

  it('Onboarding 清空年龄点「先看计划」会被拦截，不会写入 NaN 或进入预览', async () => {
    const user = userEvent.setup()
    const onComplete = vi.fn()
    render(<Onboarding onComplete={onComplete} />)

    const ageInput = screen.getByLabelText('年龄')
    await user.clear(ageInput)
    await user.click(screen.getByRole('button', { name: '先看计划' }))

    expect(screen.queryByText('你的第 1 周计划已准备好')).not.toBeInTheDocument()
    expect(onComplete).not.toHaveBeenCalled()
  })

  it('ErrorBoundary 自动刷新带 15s TTL 防环，超期后仍允许二次发版恢复', () => {
    const reloadSpy = vi.fn()
    Object.defineProperty(window, 'location', {
      value: { ...window.location, reload: reloadSpy },
      configurable: true,
    })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(100_000)

    const Boom = (): never => {
      throw new Error('Failed to fetch dynamically imported module: /x.js')
    }

    const { unmount } = render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    )
    expect(reloadSpy).toHaveBeenCalledTimes(1)
    unmount()

    // 5 秒内再次出错：抑制死循环刷新
    nowSpy.mockReturnValue(105_000)
    const r2 = render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    )
    expect(reloadSpy).toHaveBeenCalledTimes(1)
    r2.unmount()

    // 20 秒后再次遇到发版 chunk 404：允许再次自动刷新
    nowSpy.mockReturnValue(120_000)
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    )
    expect(reloadSpy).toHaveBeenCalledTimes(2)
  })

  it('TurnstileWidget 脚本加载失败后清理失效 script 节点，再次挂载可重新加载', async () => {
    const onLoadError = vi.fn()
    const onVerify = vi.fn()

    const { unmount } = render(
      <TurnstileWidget siteKey="k1" onVerify={onVerify} onLoadError={onLoadError} />,
    )

    const s1 = document.head.querySelector('script[src*="turnstile"]') as HTMLScriptElement | null
    expect(s1).not.toBeNull()

    await act(async () => {
      s1?.onerror?.(new Event('error'))
    })
    expect(onLoadError).toHaveBeenCalledTimes(1)
    // 失败的 script 节点已被移除，避免下次命中 existing 死锁
    expect(document.head.querySelector('script[src*="turnstile"]')).toBeNull()
    unmount()

    // 第二次挂载：重新创建 script 并加载成功
    const renderMock = vi.fn(() => 'w2')
    render(<TurnstileWidget siteKey="k1" onVerify={onVerify} onLoadError={onLoadError} />)
    const s2 = document.head.querySelector('script[src*="turnstile"]') as HTMLScriptElement | null
    expect(s2).not.toBeNull()
    window.turnstile = { render: renderMock, reset: vi.fn(), remove: vi.fn() }
    await act(async () => {
      s2?.onload?.(new Event('load'))
    })
    expect(renderMock).toHaveBeenCalledTimes(1)
  })
})
