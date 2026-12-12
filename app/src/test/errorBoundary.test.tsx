import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ErrorBoundary from '@/components/ErrorBoundary'

function Bomb({ error }: { error: Error }): ReactNode {
  throw error
}

describe('ErrorBoundary · 渲染异常与 Chunk 失败刷新保护', () => {
  const originalLocation = window.location

  beforeEach(() => {
    sessionStorage.clear()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    Object.defineProperty(window, 'location', { value: originalLocation, configurable: true })
    vi.restoreAllMocks()
  })

  it('正常子组件原样渲染', () => {
    render(
      <ErrorBoundary>
        <span>ok-content</span>
      </ErrorBoundary>,
    )
    expect(screen.getByText('ok-content')).toBeInTheDocument()
  })

  it('普通运行时错误展示兜底卡片且不自动 reload，点「刷新重试」触发 reload 并清标记', async () => {
    const user = userEvent.setup()
    const reload = vi.fn()
    Object.defineProperty(window, 'location', {
      value: { ...originalLocation, reload },
      configurable: true,
    })
    sessionStorage.setItem('fitup:chunk-reload', '12345')

    render(
      <ErrorBoundary>
        <Bomb error={new Error('boom')} />
      </ErrorBoundary>,
    )

    expect(screen.getByText('页面出错了')).toBeInTheDocument()
    expect(screen.getByText('boom')).toBeInTheDocument()
    expect(reload).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: '刷新重试' }))
    expect(reload).toHaveBeenCalledTimes(1)
    expect(sessionStorage.getItem('fitup:chunk-reload')).toBeNull()
  })

  it('ChunkLoadError 触发一次自动 reload，15s TTL 内不重复触发防死循环', () => {
    const reload = vi.fn()
    Object.defineProperty(window, 'location', {
      value: { ...originalLocation, reload },
      configurable: true,
    })

    const { unmount } = render(
      <ErrorBoundary>
        <Bomb error={new Error('Failed to fetch dynamically imported module: chunk.js')} />
      </ErrorBoundary>,
    )
    expect(reload).toHaveBeenCalledTimes(1)
    expect(sessionStorage.getItem('fitup:chunk-reload')).not.toBeNull()
    unmount()

    render(
      <ErrorBoundary>
        <Bomb error={new Error('Failed to fetch dynamically imported module: chunk2.js')} />
      </ErrorBoundary>,
    )
    expect(reload).toHaveBeenCalledTimes(1)
  })
})
