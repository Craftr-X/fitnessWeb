import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import TrainWeekdaysPicker from '@/components/TrainWeekdaysPicker'

describe('TrainWeekdaysPicker', () => {
  it('渲染标题、天数计数、7 个星期按钮与 aria-pressed', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<TrainWeekdaysPicker value={[0, 2, 4]} onChange={onChange} />)

    expect(screen.getByText('每周哪几天练力量')).toBeInTheDocument()
    expect(screen.getByText('共 3 天')).toBeInTheDocument()

    const mon = screen.getByRole('button', { name: '周一' })
    const tue = screen.getByRole('button', { name: '周二' })
    expect(mon).toHaveAttribute('aria-pressed', 'true')
    expect(tue).toHaveAttribute('aria-pressed', 'false')

    await user.click(tue)
    expect(onChange).toHaveBeenCalledWith([0, 1, 2, 4])

    await user.click(mon)
    expect(onChange).toHaveBeenCalledWith([2, 4])
  })

  it('支持键盘焦点与空格/回车切换', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<TrainWeekdaysPicker value={[0, 2, 4]} onChange={onChange} />)

    const tue = screen.getByRole('button', { name: '周二' })
    tue.focus()
    expect(tue).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(onChange).toHaveBeenCalledWith([0, 1, 2, 4])
  })

  it('有专项运动时禁用周六并显示运动名称说明', () => {
    render(
      <TrainWeekdaysPicker
        value={[0, 2, 4]}
        onChange={vi.fn()}
        sport="badminton"
        sportHours={2}
      />,
    )

    const sat = screen.getByRole('button', { name: '周六' })
    expect(sat).toBeDisabled()
    expect(screen.getByText('周六留给羽毛球')).toBeInTheDocument()
  })

  it('少于 2 天显示错误原因；仅选 2 天且周日+周一相邻显示温和提醒', () => {
    const { rerender } = render(<TrainWeekdaysPicker value={[0]} onChange={vi.fn()} />)
    expect(screen.getByRole('alert')).toHaveTextContent('2 天')

    rerender(<TrainWeekdaysPicker value={[0, 6]} onChange={vi.fn()} />)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText('两次都是全身训练，建议至少隔一天')).toBeInTheDocument()
  })
})
