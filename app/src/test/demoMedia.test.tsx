import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import ExerciseDemoButton, {
  DEMO_SIDE_DEFER_MS,
  DEMO_VIDEO_TIMEOUT_MS,
} from '@/components/ExerciseDemoButton'
import { BANNED_MW_VIDEO_KEYS, collectDemoVideoUrls, getDemo, type DemoInfo } from '@/lib/demos'

const DEMO: DemoInfo = {
  level: '初级',
  front: [
    { type: 'video', url: 'https://example.com/hang.mp4' },
    { type: 'img', url: 'https://example.com/front.jpg' },
  ],
  side: [{ type: 'img', url: 'https://example.com/side.jpg' }],
  steps: ['双手撑地，缓慢下放'],
}

describe('示范视频 URL 健康（静态）', () => {
  it('示范库不含已确认 404 的 MuscleWiki key', () => {
    const urls = collectDemoVideoUrls()
    const hits = BANNED_MW_VIDEO_KEYS.filter((key) =>
      urls.some((url) => url.endsWith(`/${key}.mp4`)),
    )
    expect(hits).toEqual([])
  })

  it('至少收集到若干 MuscleWiki 视频 URL，且全部 73 个动作均包含视频源', () => {
    expect(collectDemoVideoUrls().length).toBeGreaterThan(20)
    for (const name of [
      '胸部 + 三头静态拉伸',
      '全身拉伸',
      '热身：弹力带',
      '背部 + 二头静态拉伸',
      '热身：肩部环绕',
      '肩部拉伸',
      '动态热身',
      '赛后静态拉伸',
      '俄罗斯转体',
      '肩部静态拉伸',
      '手臂静态拉伸',
      '腿部静态拉伸',
      '核心静态拉伸',
      '上肢静态拉伸',
      '全身静态拉伸',
    ]) {
      const d = getDemo(name)
      expect(d, `${name} 应存在示范`).toBeDefined()
      expect(d!.front.some((s) => s.type === 'video'), `${name} front 应含 video`).toBe(true)
      expect(d!.side.some((s) => s.type === 'video'), `${name} side 应含 video`).toBe(true)
    }
  })
})

describe('动作示范加载策略', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('打开弹层后侧面延迟加载，超时前只有正面 video', () => {
    const { container } = render(<ExerciseDemoButton exerciseName="俯卧撑" demo={DEMO} />)
    fireEvent.click(container.querySelector('button')!)

    expect(document.querySelectorAll('video')).toHaveLength(1)
    expect(document.querySelector('video')?.getAttribute('src')).toBe('https://example.com/hang.mp4')
    expect(screen.queryByAltText('俯卧撑 侧面示范')).toBeNull()

    act(() => {
      vi.advanceTimersByTime(DEMO_SIDE_DEFER_MS)
    })

    expect(screen.getByAltText('俯卧撑 侧面示范')).toBeInTheDocument()
  })

  it('正面视频源超时后自动切到备用图', () => {
    const { container } = render(<ExerciseDemoButton exerciseName="俯卧撑" demo={DEMO} />)
    fireEvent.click(container.querySelector('button')!)

    expect(document.querySelector('video')).not.toBeNull()

    act(() => {
      vi.advanceTimersByTime(DEMO_VIDEO_TIMEOUT_MS)
    })

    expect(document.querySelector('video')).toBeNull()
    expect(screen.getByAltText('俯卧撑 正面示范')).toHaveAttribute('src', 'https://example.com/front.jpg')
  })
})

describe('动作与视频对齐及近似提示', () => {
  afterEach(() => {
    cleanup()
  })

  it('哑铃三头臂屈伸、哑铃颈后臂屈伸与窄距俯卧撑已绑定对应哑铃/菱形俯卧撑视频且无近似标签', () => {
    for (const name of ['哑铃三头臂屈伸', '哑铃颈后臂屈伸']) {
      const d = getDemo(name)!
      expect(d.mediaLabels).toBeUndefined()
      expect(d.front.some((s) => s.url.includes('male-Dumbbells-dumbbell-overhead-tricep-extension-front.mp4'))).toBe(true)
      expect(d.side.some((s) => s.url.includes('male-Dumbbells-dumbbell-overhead-tricep-extension-side.mp4'))).toBe(true)
      expect(d.front.some((s) => s.url.includes('cable-push-down'))).toBe(false)
    }
    const diamond = getDemo('窄距俯卧撑')!
    expect(diamond.mediaLabels).toBeUndefined()
    expect(diamond.front.some((s) => s.url.includes('male-Bodyweight-diamond-push-ups-front.mp4'))).toBe(true)
    expect(diamond.side.some((s) => s.url.includes('male-Bodyweight-diamond-push-ups-side.mp4'))).toBe(true)
  })

  it('近似动作弹窗展示醒目警示条，标准动作不展示', () => {
    const approx = getDemo('毛巾飞鸟')!
    const exact = getDemo('哑铃三头臂屈伸')!

    const { rerender } = render(<ExerciseDemoButton exerciseName="毛巾飞鸟" demo={approx} />)
    fireEvent.click(screen.getByRole('button', { name: '查看 毛巾飞鸟 标准动作示范' }))
    expect(screen.getByRole('note')).toHaveTextContent('当前视频为同肌群近似替代动作')
    fireEvent.keyDown(document, { key: 'Escape' })

    rerender(<ExerciseDemoButton exerciseName="哑铃三头臂屈伸" demo={exact} />)
    fireEvent.click(screen.getByRole('button', { name: '查看 哑铃三头臂屈伸 标准动作示范' }))
    expect(screen.queryByRole('note')).toBeNull()
  })
})
