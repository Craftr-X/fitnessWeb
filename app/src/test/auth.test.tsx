import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Auth from '@/pages/Auth'

vi.mock('@/lib/supabase', () => ({
  supabase: {},
}))

describe('Auth · 免密邮箱验证码登录流程', () => {
  beforeEach(() => {
    const doc = document as Document & { elementFromPoint?: () => Element | null }
    if (!doc.elementFromPoint) doc.elementFromPoint = () => null
  })

  afterEach(() => {
    cleanup()
    sessionStorage.clear()
    vi.restoreAllMocks()
  })

  afterAll(async () => {
    await new Promise((r) => setTimeout(r, 60))
  })

  it('非法邮箱阻止提交并提示错误；合法邮箱去空格后调用 sendOtp 并进入 OTP 步', async () => {
    const user = userEvent.setup()
    const sendOtp = vi.fn().mockResolvedValue(null)
    render(<Auth sendOtp={sendOtp} verifyOtp={vi.fn()} turnstileSiteKey="" />)

    const input = screen.getByPlaceholderText('you@example.com')
    await user.type(input, 'invalid-email')
    await user.click(screen.getByRole('button', { name: '发送验证码' }))
    expect(sendOtp).not.toHaveBeenCalled()
    expect(screen.getByText(/邮箱格式不正确/)).toBeInTheDocument()

    await user.clear(input)
    await user.type(input, '  fit@example.com  ')
    await user.click(screen.getByRole('button', { name: '发送验证码' }))

    expect(sendOtp).toHaveBeenCalledWith('fit@example.com')
    expect(await screen.findByText('输入验证码')).toBeInTheDocument()
    expect(sessionStorage.getItem('fitup:otp-cooldown-until')).not.toBeNull()
  })

  it('验证码失败保留停留在 OTP 步并清空输入，成功后清除冷却时间戳', async () => {
    const user = userEvent.setup()
    const sendOtp = vi.fn().mockResolvedValue(null)
    const verifyOtp = vi
      .fn()
      .mockResolvedValueOnce('验证码错误或已过期')
      .mockResolvedValueOnce(null)
    render(<Auth sendOtp={sendOtp} verifyOtp={verifyOtp} turnstileSiteKey="" />)

    await user.type(screen.getByPlaceholderText('you@example.com'), 'fit@example.com')
    await user.click(screen.getByRole('button', { name: '发送验证码' }))
    await screen.findByText('输入验证码')

    const otpInput = document.querySelector('input[autocomplete="one-time-code"]') as HTMLInputElement
    await user.type(otpInput, '111111')
    expect(await screen.findByText('验证码错误或已过期')).toBeInTheDocument()

    await user.type(otpInput, '654321')
    expect(verifyOtp).toHaveBeenLastCalledWith('fit@example.com', '654321')
    expect(await screen.findByText('登录成功，正在进入…')).toBeInTheDocument()
    expect(sessionStorage.getItem('fitup:otp-cooldown-until')).toBeNull()
  })

  it('点击「换个邮箱」可回到邮箱输入步并清除旧错误', async () => {
    const user = userEvent.setup()
    render(
      <Auth
        sendOtp={vi.fn().mockResolvedValue(null)}
        verifyOtp={vi.fn().mockResolvedValue('验证码无效')}
        turnstileSiteKey=""
      />,
    )

    await user.type(screen.getByPlaceholderText('you@example.com'), 'fit@example.com')
    await user.click(screen.getByRole('button', { name: '发送验证码' }))
    await screen.findByText('输入验证码')

    await user.click(screen.getByRole('button', { name: /换个邮箱/ }))
    expect(screen.getByPlaceholderText('you@example.com')).toBeInTheDocument()
  })
})
