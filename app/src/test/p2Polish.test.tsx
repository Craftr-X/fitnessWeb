import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Auth from '@/pages/Auth'
import Nutrition from '@/sections/Nutrition'

vi.mock('@/lib/supabase', () => ({
  supabase: {},
}))

describe('Auth 邮箱首尾空格裁剪', () => {
  it('输入末尾带空格的邮箱时不报格式错，并按 trim 后发送验证码', async () => {
    const user = userEvent.setup()
    const sendOtp = vi.fn(async () => null)
    const verifyOtp = vi.fn(async () => null)

    render(<Auth sendOtp={sendOtp} verifyOtp={verifyOtp} />)
    await user.type(screen.getByLabelText('邮箱'), ' test@example.com ')
    expect(screen.queryByText(/邮箱格式不正确/)).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '发送验证码' }))
    expect(sendOtp).toHaveBeenCalledWith('test@example.com')
  })
})

describe('Nutrition 饮水提示随专项运动联动', () => {
  it('跑步用户展示跑步日提示，无专项用户展示通用训练日提示', () => {
    const { rerender } = render(
      <Nutrition weights={[{ date: '2026-11-01', weight: 70 }]} weightGoal="lose" sport="running" />,
    )
    expect(screen.getByText(/跑步日额外补 500ml\+/)).toBeInTheDocument()

    rerender(
      <Nutrition weights={[{ date: '2026-11-01', weight: 70 }]} weightGoal="lose" sport="none" />,
    )
    expect(screen.getByText(/训练日额外补 500ml\+/)).toBeInTheDocument()
  })
})
