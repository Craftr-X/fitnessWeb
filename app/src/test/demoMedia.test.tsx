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

  it('上斜俯卧撑、哑铃罗马尼亚硬拉、臀桥、绳索卷腹、超人式已绑定精准原片视频且无近似标签', () => {
    const cases = [
      {
        name: '上斜俯卧撑',
        front: 'male-Bodyweight-incline-push-up-front.mp4',
        side: 'male-Bodyweight-incline-push-up-side.mp4',
        forbiddenFront: 'male-dumbbell-incline-bench-press-front',
        forbiddenSide: 'male-dumbbell-incline-bench-press-side',
      },
      {
        name: '哑铃罗马尼亚硬拉',
        front: 'male-Dumbbells-dumbbell-romanian-deadlift-front.mp4',
        side: 'male-Dumbbells-dumbbell-romanian-deadlift-side.mp4',
        forbiddenFront: 'male-Barbell-barbell-romanian-deadlift-front',
        forbiddenSide: 'male-Barbell-barbell-romanian-deadlift-side',
      },
      {
        name: '臀桥',
        front: 'male-Bodyweight-glute-bridge-front.mp4',
        side: 'male-Bodyweight-glute-bridge-side.mp4',
        forbiddenFront: 'male-barbell-glute-bridge-front',
        forbiddenSide: 'male-barbell-glute-bridge-side',
      },
      {
        name: '绳索卷腹',
        front: 'male-Cables-cable-kneeling-crunch-front.mp4',
        side: 'male-Cables-cable-kneeling-crunch-side.mp4',
        forbiddenFront: 'male-bodyweight-crunch-front',
        forbiddenSide: 'male-bodyweight-crunch-side',
      },
      {
        name: '超人式',
        front: 'male-Bodyweight-superman-hold-front.mp4',
        side: 'male-Bodyweight-superman-hold-side.mp4',
        forbiddenFront: 'male-Dumbbells-dumbbell-rear-delt-fly-front',
        forbiddenSide: 'male-Dumbbells-dumbbell-rear-delt-fly-side',
      },
    ]

    for (const c of cases) {
      const d = getDemo(c.name)
      expect(d, `${c.name} 应存在`).toBeDefined()
      if (!d) continue
      expect(d.mediaLabels, `${c.name} 不应有近似标签`).toBeUndefined()
      expect(d.front[0]?.type).toBe('video')
      expect(d.front[0]?.url, `${c.name} front 首项应为 ${c.front}`).toContain(c.front)
      expect(d.side[0]?.type).toBe('video')
      expect(d.side[0]?.url, `${c.name} side 首项应为 ${c.side}`).toContain(c.side)
      expect(d.front.some((s) => s.url.includes(c.forbiddenFront)), `${c.name} front 不应再含 ${c.forbiddenFront}`).toBe(false)
      expect(d.side.some((s) => s.url.includes(c.forbiddenSide)), `${c.name} side 不应再含 ${c.forbiddenSide}`).toBe(false)
    }

    const rdl = getDemo('哑铃罗马尼亚硬拉')
    expect(rdl).toBeDefined()
    if (!rdl) return
    const rdlFrontStiffIdx = rdl.front.findIndex((s) => s.type === 'img' && s.url.includes('Stiff-Legged_Dumbbell_Deadlift/0.jpg'))
    const rdlFrontBarbellIdx = rdl.front.findIndex((s) => s.url.includes('Romanian_Deadlift/0.jpg'))
    expect(rdlFrontStiffIdx).toBeGreaterThan(-1)
    expect(rdlFrontBarbellIdx).toBeGreaterThan(rdlFrontStiffIdx)
    const rdlSideStiffIdx = rdl.side.findIndex((s) => s.url.includes('Stiff-Legged_Dumbbell_Deadlift/1.jpg'))
    const rdlSideBarbellIdx = rdl.side.findIndex((s) => s.url.includes('Romanian_Deadlift/1.jpg'))
    expect(rdlSideStiffIdx).toBeGreaterThan(-1)
    expect(rdlSideBarbellIdx).toBeGreaterThan(rdlSideStiffIdx)

    const cableCrunch = getDemo('绳索卷腹')
    expect(cableCrunch).toBeDefined()
    if (!cableCrunch) return
    const ccFrontIdx = cableCrunch.front.findIndex((s) => s.url.includes('Cable_Crunch/0.jpg'))
    const ccFallbackFrontIdx = cableCrunch.front.findIndex((s) => s.url.includes('Crunches/0.jpg'))
    expect(ccFrontIdx).toBeGreaterThan(-1)
    expect(ccFallbackFrontIdx).toBeGreaterThan(ccFrontIdx)
    const ccSideIdx = cableCrunch.side.findIndex((s) => s.url.includes('Cable_Crunch/1.jpg'))
    const ccFallbackSideIdx = cableCrunch.side.findIndex((s) => s.url.includes('Crunches/1.jpg'))
    expect(ccSideIdx).toBeGreaterThan(-1)
    expect(ccFallbackSideIdx).toBeGreaterThan(ccSideIdx)
  })

  it('绳索飞鸟绑定蝴蝶机视频且保留近似警示，负重卷腹触发近似警示', () => {
    const cableFly = getDemo('绳索飞鸟 / 蝴蝶机')
    expect(cableFly).toBeDefined()
    if (!cableFly) return
    expect(cableFly.mediaLabels).toEqual(['蝴蝶机夹胸（近似）', '侧面'])
    expect(cableFly.front[0]?.type).toBe('video')
    expect(cableFly.front[0]?.url).toContain('male-Machine-machine-pec-fly-front.mp4')
    expect(cableFly.side[0]?.type).toBe('video')
    expect(cableFly.side[0]?.url).toContain('male-Machine-machine-pec-fly-side.mp4')
    const bfFrontIdx = cableFly.front.findIndex((s) => s.url.includes('Butterfly/0.jpg'))
    const dfFrontIdx = cableFly.front.findIndex((s) => s.url.includes('Dumbbell_Flyes/0.jpg'))
    expect(bfFrontIdx).toBeGreaterThan(-1)
    expect(dfFrontIdx).toBeGreaterThan(bfFrontIdx)
    const bfSideIdx = cableFly.side.findIndex((s) => s.url.includes('Butterfly/1.jpg'))
    const dfSideIdx = cableFly.side.findIndex((s) => s.url.includes('Dumbbell_Flyes/1.jpg'))
    expect(bfSideIdx).toBeGreaterThan(-1)
    expect(dfSideIdx).toBeGreaterThan(bfSideIdx)

    const weightedCrunch = getDemo('负重卷腹')
    expect(weightedCrunch).toBeDefined()
    if (!weightedCrunch) return
    expect(weightedCrunch.mediaLabels).toEqual(['卷腹（近似）', '侧面'])
    expect(weightedCrunch.front[0]?.type).toBe('video')
    expect(weightedCrunch.front[0]?.url).toContain('male-bodyweight-crunch-front.mp4')
    expect(weightedCrunch.side[0]?.type).toBe('video')
    expect(weightedCrunch.side[0]?.url).toContain('male-bodyweight-crunch-side.mp4')

    const { rerender } = render(<ExerciseDemoButton exerciseName="绳索飞鸟 / 蝴蝶机" demo={cableFly} />)
    fireEvent.click(screen.getByRole('button', { name: '查看 绳索飞鸟 / 蝴蝶机 标准动作示范' }))
    expect(screen.getByRole('note')).toHaveTextContent('当前视频为同肌群近似替代动作')
    fireEvent.keyDown(document, { key: 'Escape' })

    rerender(<ExerciseDemoButton exerciseName="负重卷腹" demo={weightedCrunch} />)
    fireEvent.click(screen.getByRole('button', { name: '查看 负重卷腹 标准动作示范' }))
    expect(screen.getByRole('note')).toHaveTextContent('当前视频为同肌群近似替代动作')
  })

  it('杠铃/哑铃肩上推举、肩上推举与热身：开合跳的双视角视频、备用图与 mediaLabels 对齐', () => {
    for (const name of ['杠铃/哑铃肩上推举', '肩上推举']) {
      const d = getDemo(name)
      expect(d).toBeDefined()
      if (!d) continue
      expect(d.mediaLabels).toEqual(['杠铃肩推', '哑铃肩推'])
      expect(d.front[0]?.type).toBe('video')
      expect(d.front[0]?.url).toContain('male-Barbell-barbell-overhead-press-front.mp4')
      expect(d.front.some((s) => s.url.includes('Barbell_Shoulder_Press/0.jpg'))).toBe(true)
      expect(d.side[0]?.type).toBe('video')
      expect(d.side[0]?.url).toContain('male-Dumbbells-dumbbell-overhead-press-side.mp4')
      expect(d.side.some((s) => s.url.includes('Dumbbell_Shoulder_Press/1.jpg'))).toBe(true)
    }

    const warmup = getDemo('热身：开合跳 + 目标肌群动态拉伸')
    expect(warmup).toBeDefined()
    if (!warmup) return
    expect(warmup.mediaLabels).toEqual(['开合跳', '肩部环绕'])
    expect(warmup.front[0]?.type).toBe('video')
    expect(warmup.front[0]?.url).toContain('male-Cardio-cardio-jumping-jacks-front.mp4')
    expect(warmup.front.some((s) => s.url.includes('Star_Jump/0.jpg'))).toBe(true)
    expect(warmup.side[0]?.type).toBe('video')
    expect(warmup.side[0]?.url).toContain('male-shoulders-stretch-variation-2-side.mp4')
    const scIdx = warmup.side.findIndex(
      (s) => s.type === 'img' && s.url.includes('Shoulder_Circles/0.jpg') && s.url2?.includes('Shoulder_Circles/1.jpg'),
    )
    const chestStretchIdx = warmup.side.findIndex((s) => s.url.includes('Dynamic_Chest_Stretch/1.jpg'))
    expect(scIdx).toBeGreaterThan(-1)
    expect(chestStretchIdx).toBeGreaterThan(scIdx)

    const ohp = getDemo('杠铃/哑铃肩上推举')
    expect(ohp).toBeDefined()
    if (!ohp) return
    const { rerender } = render(<ExerciseDemoButton exerciseName="杠铃/哑铃肩上推举" demo={ohp} />)
    fireEvent.click(screen.getByRole('button', { name: '查看 杠铃/哑铃肩上推举 标准动作示范' }))
    expect(screen.queryByRole('note')).toBeNull()
    fireEvent.keyDown(document, { key: 'Escape' })

    rerender(<ExerciseDemoButton exerciseName="热身：开合跳 + 目标肌群动态拉伸" demo={warmup} />)
    fireEvent.click(screen.getByRole('button', { name: '查看 热身：开合跳 + 目标肌群动态拉伸 标准动作示范' }))
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('动态热身正面备用图对齐 Star_Jump 且不含 Ankle_Circles', () => {
    const dyn = getDemo('动态热身')
    expect(dyn).toBeDefined()
    if (!dyn) return
    expect(dyn.mediaLabels).toEqual(['原地开合跳', '手臂画圆'])
    expect(dyn.front[0]?.type).toBe('video')
    expect(dyn.front[0]?.url).toContain('male-Cardio-cardio-jumping-jacks-front.mp4')
    expect(dyn.side[0]?.type).toBe('video')
    expect(dyn.side[0]?.url).toContain('male-yoga-yogi-arm-clock-side.mp4')
    const starIdx = dyn.front.findIndex(
      (s) => s.type === 'img' && s.url.includes('Star_Jump/0.jpg') && s.url2?.includes('Star_Jump/1.jpg'),
    )
    const armIdx = dyn.front.findIndex((s) => s.url.includes('Arm_Circles/0.jpg'))
    expect(starIdx).toBeGreaterThan(-1)
    expect(armIdx).toBeGreaterThan(starIdx)
    expect(dyn.front.every((s) => !s.url.includes('Ankle_Circles') && !s.url2?.includes('Ankle_Circles'))).toBe(true)
    expect(dyn.side.every((s) => !s.url.includes('Ankle_Circles') && !s.url2?.includes('Ankle_Circles'))).toBe(true)
  })
})
