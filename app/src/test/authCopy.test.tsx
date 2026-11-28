import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Auth from '@/pages/Auth'

vi.mock('@/lib/supabase', () => ({
  supabase: {},
}))

/**
 * 隐私模式模拟：对 localStorage 的任何访问都抛异常。
 * Auth 页依赖的组件（FeedbackDialog / TurnstileWidget）不读 localStorage，
 * 抛错夹具只影响被测的登录痕迹判定路径。
 */
function stubThrowingLocalStorage(): void {
  const boom = (): never => {
    throw new Error('SecurityError: 模拟隐私模式下 localStorage 被禁用')
  }
  vi.stubGlobal('localStorage', {
    get length(): number {
      return boom()
    },
    key: (): string | null => boom(),
    getItem: (): string | null => boom(),
    setItem: () => boom(),
    removeItem: () => boom(),
    clear: () => boom(),
  })
}

describe('登录页文案区分新老用户（邮箱步骤标题/副标题）', () => {
  const originalElementFromPoint = document.elementFromPoint

  const renderAuth = () =>
    render(
      <Auth sendOtp={vi.fn(async () => null)} verifyOtp={vi.fn(async () => null)} turnstileSiteKey="" />,
    )

  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    // jsdom 未实现 elementFromPoint，input-otp 的异步定时器会调用它（沿用 turnstile.test.tsx 模式）
    document.elementFromPoint = () => null
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    document.elementFromPoint = originalElementFromPoint
  })

  it('新用户（storage 为空）：标题「欢迎来到 FitUp」，副标题含自动创建账号', () => {
    renderAuth()
    expect(screen.getByText('欢迎来到 FitUp')).toBeInTheDocument()
    expect(screen.getByText(/自动创建账号/)).toBeInTheDocument()
    // 不应再出现对全新用户的「欢迎回来」
    expect(screen.queryByText('欢迎回来')).not.toBeInTheDocument()
  })

  it('回头客（本机有 sb- session key）：标题「欢迎回来」，副标题维持无需密码', () => {
    localStorage.setItem('sb-test-auth-token', JSON.stringify({ access_token: 't' }))
    renderAuth()
    expect(screen.getByText('欢迎回来')).toBeInTheDocument()
    expect(screen.getByText('邮箱验证码登录，无需密码')).toBeInTheDocument()
    expect(screen.queryByText('欢迎来到 FitUp')).not.toBeInTheDocument()
  })

  it('回头客（仅有旧版迁移 key fitup:profile）：同样「欢迎回来」', () => {
    localStorage.setItem('fitup:profile', '{}')
    renderAuth()
    expect(screen.getByText('欢迎回来')).toBeInTheDocument()
    expect(screen.queryByText('欢迎来到 FitUp')).not.toBeInTheDocument()
  })

  it('localStorage 抛异常（隐私模式）：退化为新用户文案，不崩溃', () => {
    stubThrowingLocalStorage()
    renderAuth()
    expect(screen.getByText('欢迎来到 FitUp')).toBeInTheDocument()
    expect(screen.getByText(/自动创建账号/)).toBeInTheDocument()
    expect(screen.queryByText('欢迎回来')).not.toBeInTheDocument()
  })

  it('OTP 步骤标题不受新老区分影响：仍为「输入验证码」', async () => {
    const user = userEvent.setup()
    renderAuth()
    await user.type(screen.getByLabelText('邮箱'), 'user@example.com')
    await user.click(screen.getByRole('button', { name: '发送验证码' }))
    expect(await screen.findByText('输入验证码')).toBeInTheDocument()
    expect(screen.getByText('验证码已发送至 user@example.com')).toBeInTheDocument()
  })
})
