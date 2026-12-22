import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { ThemeProvider } from 'next-themes'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '@supabase/supabase-js'
import App from '@/App'
import { buildWeekPlanFromProfile } from '@/lib/planEngine'
import { cloudCacheKey, cloudDirtyKey, defaultCloudState } from '@/lib/store'
import type { UserData } from '@/lib/sync'

const { authState, loadUserDataMock, saveUserDataMock, signOutMock } = vi.hoisted(() => ({
  authState: {
    user: null as User | null,
    loading: false,
  },
  loadUserDataMock: vi.fn<(uid: string) => Promise<UserData | null>>(),
  saveUserDataMock: vi.fn<(uid: string, data: UserData) => Promise<boolean>>(),
  signOutMock: vi.fn<() => Promise<void>>(),
}))

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: authState.user,
    loading: authState.loading,
    sendOtp: vi.fn(async () => null),
    verifyOtp: vi.fn(async () => null),
    signOut: signOutMock,
  }),
}))

vi.mock('@/lib/sync', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/sync')>()),
  loadUserData: loadUserDataMock,
  saveUserData: saveUserDataMock,
}))

function makeUser(id: string, email: string): User {
  return { id, email, app_metadata: {}, user_metadata: {}, aud: 'authenticated', created_at: '' }
}

function makeOnboardedData(heightCm: number): UserData {
  const base = defaultCloudState()
  const profile = { ...base.profile, onboarded: true, heightCm, weightGoal: 'gain' as const }
  return {
    ...base,
    profile,
    weekPlan: buildWeekPlanFromProfile(profile, 1),
  }
}

function renderApp() {
  return render(
    <ThemeProvider attribute="class" defaultTheme="light">
      <MemoryRouter>
        <App />
      </MemoryRouter>
    </ThemeProvider>,
  )
}

beforeAll(async () => {
  // 预加载懒加载模块 Home，避免首条用例在全量并行时因首次动态 import 超出 findByText 默认 1s 超时
  await import('@/pages/Home')
}, 30_000)

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  authState.user = null
  authState.loading = false
  saveUserDataMock.mockResolvedValue(true)
  signOutMock.mockResolvedValue(undefined)
})

describe('T4 账号切换与退出清理', () => {
  it('账号 A 切换到账号 B 时重建 Home，B 首屏与缓存不得混入 A 的数据', async () => {
    authState.user = makeUser('user-a', 'a@example.com')
    loadUserDataMock.mockImplementation(async (uid) => {
      if (uid === 'user-a') return makeOnboardedData(199)
      return makeOnboardedData(162)
    })

    const { rerender } = renderApp()
    expect(await screen.findByText(/199 cm/)).toBeInTheDocument()

    // 模拟同页面切换到账号 B（不经过整页刷新），且 B 的远端请求暂未返回
    let resolveB: (d: UserData | null) => void = () => {}
    loadUserDataMock.mockImplementationOnce(
      () => new Promise<UserData | null>((r) => { resolveB = r }),
    )
    authState.user = makeUser('user-b', 'b@example.com')

    rerender(
      <ThemeProvider attribute="class" defaultTheme="light">
        <MemoryRouter>
          <App />
        </MemoryRouter>
      </ThemeProvider>,
    )

    // B 尚未加载完成前，绝不能看到 A 的 199 cm
    expect(screen.queryByText(/199 cm/)).not.toBeInTheDocument()
    expect(localStorage.getItem(cloudCacheKey('user-b'))).toBeNull()

    await act(async () => {
      resolveB(makeOnboardedData(162))
    })
    expect(await screen.findByText(/162 cm/)).toBeInTheDocument()
    expect(screen.queryByText(/199 cm/)).not.toBeInTheDocument()
  })

  it('退出登录且 flush 成功时清除当前用户的本地缓存', async () => {
    const user = userEvent.setup()
    authState.user = makeUser('user-a', 'a@example.com')
    loadUserDataMock.mockResolvedValue(makeOnboardedData(180))
    saveUserDataMock.mockResolvedValue(true)

    renderApp()
    expect(await screen.findByText(/180 cm/)).toBeInTheDocument()
    expect(localStorage.getItem(cloudCacheKey('user-a'))).not.toBeNull()

    await user.click(screen.getByRole('button', { name: '菜单' }))
    await user.click(screen.getByRole('menuitem', { name: '退出登录' }))
    await user.click(await screen.findByRole('button', { name: '退出登录' }))

    expect(signOutMock).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(cloudCacheKey('user-a'))).toBeNull()
    expect(localStorage.getItem(cloudDirtyKey('user-a'))).toBeNull()
  })

  it('退出登录但 flush 失败（断网）时保留本机缓存以便下次登录恢复', async () => {
    const user = userEvent.setup()
    authState.user = makeUser('user-a', 'a@example.com')
    localStorage.setItem(cloudCacheKey('user-a'), JSON.stringify(makeOnboardedData(180)))
    loadUserDataMock.mockRejectedValue(new Error('offline'))

    renderApp()
    expect(await screen.findByText(/云端数据没加载出来/)).toBeInTheDocument()
    expect(localStorage.getItem(cloudCacheKey('user-a'))).not.toBeNull()

    await user.click(screen.getByRole('button', { name: '菜单' }))
    await user.click(screen.getByRole('menuitem', { name: '退出登录' }))
    await user.click(await screen.findByRole('button', { name: '退出登录' }))

    expect(signOutMock).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(cloudCacheKey('user-a'))).not.toBeNull()
  })
})
