import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Auth from '@/pages/Auth'

vi.mock('@/lib/supabase', () => ({
  supabase: {},
}))

interface MockWidgetCallbacks {
  callback?: (token: string) => void
  'expired-callback'?: () => void
  'error-callback'?: () => void
}

describe('Auth Turnstile 登录防刷（P0-3）', () => {
  let latestCallbacks: MockWidgetCallbacks = {}
  const renderMock = vi.fn()
  const resetMock = vi.fn()
  const removeMock = vi.fn()

  const originalElementFromPoint = document.elementFromPoint

  beforeEach(() => {
    sessionStorage.clear()
    vi.clearAllMocks()
    latestCallbacks = {}
    // jsdom 未实现 elementFromPoint，input-otp 的异步定时器会调用它
    document.elementFromPoint = () => null
    renderMock.mockImplementation((_el: HTMLElement, opts: MockWidgetCallbacks) => {
      latestCallbacks = opts
      return 'widget-1'
    })
    window.turnstile = {
      render: renderMock,
      reset: resetMock,
      remove: removeMock,
    }
  })

  afterEach(() => {
    cleanup()
    delete window.turnstile
    document.elementFromPoint = originalElementFromPoint
  })

  afterAll(async () => {
    await new Promise((r) => setTimeout(r, 60))
  })

  it('配置 siteKey 时未完成人机验证拦截发送；完成验证后透传 token 并在失败后重置', async () => {
    const user = userEvent.setup()
    const sendOtp = vi.fn().mockResolvedValueOnce('发送频率过快').mockResolvedValueOnce(null)
    const verifyOtp = vi.fn(async () => null)

    render(<Auth sendOtp={sendOtp} verifyOtp={verifyOtp} turnstileSiteKey="test-site-key" />)
    await waitFor(() => expect(renderMock).toHaveBeenCalledTimes(1))

    await user.type(screen.getByLabelText('邮箱'), 'user@example.com')
    await user.click(screen.getByRole('button', { name: '发送验证码' }))
    expect(await screen.findByText('请先完成人机验证')).toBeInTheDocument()
    expect(sendOtp).not.toHaveBeenCalled()

    // 模拟 Turnstile 通过回调
    await act(async () => {
      latestCallbacks.callback?.('cf-tok-1')
    })
    await user.click(screen.getByRole('button', { name: '发送验证码' }))
    expect(sendOtp).toHaveBeenCalledWith('user@example.com', 'cf-tok-1')
    // 一次性 token 已消耗并触发 widget reset
    expect(await screen.findByText('发送频率过快')).toBeInTheDocument()
    expect(resetMock).toHaveBeenCalledWith('widget-1')

    // 未拿到新 token 前不能直接重发
    await user.click(screen.getByRole('button', { name: '发送验证码' }))
    expect(sendOtp).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('请先完成人机验证')).toBeInTheDocument()

    // 新 token 通过后成功进入验证码步骤
    await act(async () => {
      latestCallbacks.callback?.('cf-tok-2')
    })
    await user.click(screen.getByRole('button', { name: '发送验证码' }))
    expect(sendOtp).toHaveBeenLastCalledWith('user@example.com', 'cf-tok-2')
    expect(await screen.findByText('输入验证码')).toBeInTheDocument()
  })

  it('发送成功后 60s 冷却写入 sessionStorage，刷新重挂载不归零', async () => {
    const user = userEvent.setup()
    const sendOtp = vi.fn(async () => null)
    const verifyOtp = vi.fn(async () => null)

    const { unmount } = render(<Auth sendOtp={sendOtp} verifyOtp={verifyOtp} turnstileSiteKey="" />)
    await user.type(screen.getByLabelText('邮箱'), 'user@example.com')
    await user.click(screen.getByRole('button', { name: '发送验证码' }))
    expect(await screen.findByText(/60s 后可重发/)).toBeInTheDocument()

    // 模拟页面刷新重新挂载，冷却期内仍拦截重发
    unmount()
    render(<Auth sendOtp={sendOtp} verifyOtp={verifyOtp} turnstileSiteKey="" />)
    await user.type(screen.getByLabelText('邮箱'), 'user@example.com')
    await user.click(screen.getByRole('button', { name: '发送验证码' }))
    expect(await screen.findByText(/请等待 \d+ 秒后再试/)).toBeInTheDocument()
    expect(sendOtp).toHaveBeenCalledTimes(1)
  })

  it('登录成功后清除 sessionStorage 冷却，退出或删号重登不被误拦截', async () => {
    const user = userEvent.setup()
    const sendOtp = vi.fn(async () => null)
    const verifyOtp = vi.fn(async () => null)

    const { container, unmount } = render(
      <Auth sendOtp={sendOtp} verifyOtp={verifyOtp} turnstileSiteKey="" />,
    )
    await user.type(screen.getByLabelText('邮箱'), 'user@example.com')
    await user.click(screen.getByRole('button', { name: '发送验证码' }))
    expect(await screen.findByText('输入验证码')).toBeInTheDocument()

    const otpInput = container.querySelector('input[autocomplete="one-time-code"]')
    expect(otpInput).not.toBeNull()
    await user.type(otpInput as HTMLElement, '123456')
    await waitFor(() => expect(verifyOtp).toHaveBeenCalledWith('user@example.com', '123456'))
    expect(sessionStorage.getItem('fitup:otp-cooldown-until')).toBeNull()

    // 模拟退出/删号后重新回到登录页：立即可再次发送验证码
    unmount()
    render(<Auth sendOtp={sendOtp} verifyOtp={verifyOtp} turnstileSiteKey="" />)
    await user.type(screen.getByLabelText('邮箱'), 'user@example.com')
    await user.click(screen.getByRole('button', { name: '发送验证码' }))
    expect(sendOtp).toHaveBeenCalledTimes(2)
  })
})
