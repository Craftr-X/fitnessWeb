import { describe, it, expect, vi, afterEach } from 'vitest'
import { createRef } from 'react'
import { act, render, screen } from '@testing-library/react'
import { RestTimer, type RestTimerHandle } from '@/components/RestTimer'

/**
 * 组间休息计时器：结束时除三连音外还要振动一次（静音场景下手机放口袋也能感知）。
 * 振动在 Android Chrome 生效，iOS Safari / 桌面没有实现，走可选链静默跳过。
 */
describe('组间休息计时器', () => {
  afterEach(() => {
    vi.useRealTimers()
    Reflect.deleteProperty(navigator, 'vibrate')
  })

  it('倒计时结束触发一次振动', () => {
    vi.useFakeTimers()
    const vibrate = vi.fn()
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true })

    const ref = createRef<RestTimerHandle>()
    render(<RestTimer ref={ref} />)

    act(() => ref.current!.start(1))
    act(() => void vi.advanceTimersByTime(1200))

    expect(vibrate).toHaveBeenCalledTimes(1)
    expect(vibrate).toHaveBeenCalledWith([120, 80, 120])
  })

  it('环境不支持振动时不抛错（桌面 / iOS）', () => {
    vi.useFakeTimers()
    const ref = createRef<RestTimerHandle>()
    render(<RestTimer ref={ref} />)

    act(() => ref.current!.start(1))
    expect(() => act(() => void vi.advanceTimersByTime(1200))).not.toThrow()
  })

  it('raised 时上移；默认位置、z-40、safe-area 不变', () => {
    const defaultRef = createRef<RestTimerHandle>()
    const { unmount } = render(<RestTimer ref={defaultRef} />)
    act(() => defaultRef.current!.start(75))
    const defaultTimer = screen.getByRole('timer')
    expect(defaultTimer.className).toContain('z-40')
    expect(defaultTimer.className).toContain('safe-area-inset-bottom')
    expect(defaultTimer.className).toContain('bottom-[max(1rem,env(safe-area-inset-bottom))]')
    unmount()

    const raisedRef = createRef<RestTimerHandle>()
    render(<RestTimer ref={raisedRef} raised />)
    act(() => raisedRef.current!.start(75))
    const raisedTimer = screen.getByRole('timer')
    expect(raisedTimer.className).toContain('z-40')
    expect(raisedTimer.className).toContain('safe-area-inset-bottom')
    expect(raisedTimer.className).not.toContain('bottom-[max(1rem,env(safe-area-inset-bottom))]')
  })

  it('stop() 立即停止并隐藏运行中的计时器，不再触发结束振动', () => {
    vi.useFakeTimers()
    const vibrate = vi.fn()
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true })

    const ref = createRef<RestTimerHandle>()
    render(<RestTimer ref={ref} />)
    act(() => ref.current!.start(10))
    expect(screen.getByRole('timer')).toBeInTheDocument()

    act(() => ref.current!.stop())
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()

    act(() => void vi.advanceTimersByTime(15_000))
    expect(vibrate).not.toHaveBeenCalled()
  })
})
