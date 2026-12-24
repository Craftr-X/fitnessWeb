import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { useState } from 'react'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SettingsDialog from '@/components/SettingsDialog'
import BodyData from '@/sections/BodyData'
import Nutrition from '@/sections/Nutrition'
import Feedback from '@/sections/Feedback'
import WeeklyPlan from '@/sections/WeeklyPlan'
import Auth from '@/pages/Auth'
import ExerciseDemoButton from '@/components/ExerciseDemoButton'
import { Toaster } from '@/components/ui/sonner'
import { mapAuthError } from '@/hooks/useAuth'
import { useCountUp } from '@/hooks/useCountUp'
import { deleteAccount } from '@/lib/account'
import { pruneChecksBeforeWeek } from '@/lib/store'
import { buildWeekPlanFromProfile, currentMonday } from '@/lib/planEngine'
import type { CheckMap, ExerciseLogMap, FeedbackDraft, Profile, WeekFeedback } from '@/types'

vi.mock('@/lib/supabase', () => ({
  supabase: {},
}))

vi.mock('@/lib/celebrate', () => ({
  celebrateDayDone: vi.fn(),
  celebrateWeekDone: vi.fn(),
  burstAt: vi.fn(),
}))

const PROFILE: Profile = {
  name: '测试',
  onboarded: true,
  gender: 'male',
  age: 26,
  heightCm: 175,
  weightKg: 70,
  weightGoal: 'gain',
  experience: 'beginner',
  trainDaysPerWeek: 3,
  equipment: 'dumbbell',
  sport: 'none',
  sportHours: 0,
  injuries: [],
}

describe('P2-1 & P2-2 · 表单打磨、目标一致与可访问性', () => {
  it('SettingsDialog 身高输入缓冲草稿：失焦与 Enter 合法提交、非法回退原值、Esc 撤销不关弹层且关弹层清草稿', async () => {
    const user = userEvent.setup()
    const onHeightChange = vi.fn()
    const onOpenChange = vi.fn()
    const { rerender } = render(
      <SettingsDialog
        open
        onOpenChange={onOpenChange}
        email="u@example.com"
        heightCm={175}
        onHeightChange={onHeightChange}
        deleting={false}
        onExportJson={vi.fn()}
        onExportCsv={vi.fn()}
        onDeleteAccount={vi.fn()}
      />,
    )

    const input = screen.getByLabelText('身高') as HTMLInputElement
    await user.clear(input)
    await user.type(input, '50')
    expect(onHeightChange).not.toHaveBeenCalled()
    fireEvent.blur(input)
    expect(onHeightChange).not.toHaveBeenCalled()
    expect(input.value).toBe('175')

    await user.clear(input)
    await user.type(input, '182')
    await user.keyboard('{Enter}')
    expect(onHeightChange).toHaveBeenCalledWith(182)

    // 未编辑身高草稿时按 Esc 应正常关闭弹层（即使焦点在身高框）
    input.focus()
    await user.keyboard('{Escape}')
    expect(onOpenChange).toHaveBeenCalledWith(false)
    onOpenChange.mockClear()

    // Esc 撤销草稿且不触发关闭设置弹层
    await user.clear(input)
    await user.type(input, '190')
    await user.keyboard('{Escape}')
    expect(onHeightChange).toHaveBeenCalledTimes(1)
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
    expect(input.value).toBe('175')

    // 关闭弹层再重开时清草稿
    await user.clear(input)
    await user.type(input, '188')
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)

    rerender(
      <SettingsDialog
        open
        onOpenChange={onOpenChange}
        email="u@example.com"
        heightCm={175}
        onHeightChange={onHeightChange}
        deleting={false}
        onExportJson={vi.fn()}
        onExportCsv={vi.fn()}
        onDeleteAccount={vi.fn()}
      />,
    )
    expect((screen.getByLabelText('身高') as HTMLInputElement).value).toBe('175')
  })

  it('BodyData 支持表单回车提交、保存提示与减脂期节奏说明；Nutrition 支持回退体重', async () => {
    const user = userEvent.setup()
    const setWeights = vi.fn()
    render(
      <>
        <BodyData
          weights={[]}
          setWeights={setWeights}
          heightCm={175}
          activity={{}}
          feedbacks={[]}
          weightGoal="lose"
        />
        <Nutrition weights={[]} fallbackWeightKg={70} weightGoal="lose" />
        <Toaster />
      </>,
    )

    expect(screen.getByText(/减脂期理想节奏/)).toBeInTheDocument()
    expect(screen.getAllByText(/112–140 g/).length).toBeGreaterThanOrEqual(1)

    const wInput = screen.getByLabelText('体重 (kg)')
    await user.type(wInput, '69.5{Enter}')
    expect(setWeights).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('已保存身体数据')).toBeInTheDocument()
  })
})

describe('P2-3 · ExerciseDemoButton 顶部角标、暂停与失败重试', () => {
  it('角标位于 top-1.5，双图含暂停开关，图片连续失败后展示「点击重试」', async () => {
    const user = userEvent.setup()
    render(
      <ExerciseDemoButton
        exerciseName="测试动作"
        demo={{
          level: '初级',
          steps: ['保持核心收紧'],
          front: [{ type: 'img', url: 'https://example.com/a.jpg', url2: 'https://example.com/b.jpg' }],
          side: [{ type: 'img', url: 'https://example.com/s.jpg' }],
        }}
      />,
    )

    await user.click(screen.getByRole('button', { name: '查看 测试动作 标准动作示范' }))
    const dialog = await screen.findByRole('dialog')
    const badge = within(dialog).getByText('正面')
    expect(badge.className).toContain('top-1.5')
    expect(badge.className).not.toContain('bottom-1.5')

    const pauseBtn = within(dialog).getByRole('button', { name: /双帧示范/ })
    await user.click(pauseBtn)

    const img = within(dialog).getByAltText('测试动作 正面示范')
    fireEvent.error(img)
    expect(await within(dialog).findByRole('button', { name: /点击重试/ })).toBeInTheDocument()
  })
})

describe('P2-4 & P2-5 · Auth 邮箱绑定冷却、错误中文化、CountUp、删除异常与草稿/打卡清理', () => {
  afterEach(() => {
    cleanup()
    sessionStorage.clear()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  afterAll(async () => {
    await new Promise((r) => setTimeout(r, 60))
  })

  it('Auth 冷却按邮箱绑定：账号 A 冷却不影响切换到账号 B 发送验证码', async () => {
    const user = userEvent.setup()
    const sendOtp = vi.fn().mockResolvedValue(null)
    const { unmount } = render(<Auth sendOtp={sendOtp} verifyOtp={vi.fn()} turnstileSiteKey="" />)

    await user.type(screen.getByPlaceholderText('you@example.com'), 'a@example.com')
    await user.click(screen.getByRole('button', { name: '发送验证码' }))
    await screen.findByText('输入验证码')
    unmount()

    render(<Auth sendOtp={sendOtp} verifyOtp={vi.fn()} turnstileSiteKey="" />)
    await user.type(screen.getByPlaceholderText('you@example.com'), 'b@example.com')
    await user.click(screen.getByRole('button', { name: '发送验证码' }))
    expect(sendOtp).toHaveBeenLastCalledWith('b@example.com')
    expect(await screen.findByText('输入验证码')).toBeInTheDocument()
  })

  it('mapAuthError 与 deleteAccount 登出容错、useCountUp duration<=0 无 NaN', async () => {
    expect(mapAuthError('Email rate limit exceeded')).toBe('请求过于频繁，请稍后再试')
    expect(mapAuthError('Token has expired')).toBe('验证码已过期，请重新获取')
    expect(mapAuthError('Failed to fetch')).toBe('网络连接异常，请检查网络后重试')

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const onSuccess = vi.fn()
    const ok = await deleteAccount('u1', {
      flush: async () => true,
      deleteCloud: async () => true,
      clearLocal: vi.fn(),
      signOut: async () => {
        throw new Error('signOut blip')
      },
      onError: vi.fn(),
      onSuccess,
    })
    expect(ok).toBe(true)
    expect(onSuccess).toHaveBeenCalledTimes(1)
    errSpy.mockRestore()

    const { result } = renderHook(({ target }) => useCountUp(target, 0), { initialProps: { target: 50 } })
    expect(Number.isNaN(result.current)).toBe(false)
  })

  it('Feedback 拒绝串周草稿并回填本周已有反馈；pruneChecksBeforeWeek 与取消打卡删键', () => {
    const week2 = buildWeekPlanFromProfile(PROFILE, 2, null, currentMonday())
    const staleDraft: FeedbackDraft = { week: 1, difficulty: 5, note: '上周草稿' }
    const existingFb: WeekFeedback = {
      week: 2,
      date: '2026-12-12',
      completion: 85,
      difficulty: 2,
      soreness: ['无明显酸痛'],
      sleep: '>8',
      diet: '完全达标',
      note: '本周已有反馈',
    }

    render(
      <Feedback
        feedbacks={[existingFb]}
        setFeedbacks={vi.fn()}
        weekPlan={week2}
        setWeekPlan={vi.fn()}
        profile={PROFILE}
        checks={{}}
        draft={staleDraft}
        setDraft={vi.fn()}
        onGoPlan={vi.fn()}
      />,
    )

    const textarea = screen.getByLabelText(/其他想说的/) as HTMLTextAreaElement
    expect(textarea.value).toBe('本周已有反馈')
    expect(textarea).toHaveAttribute('maxLength', '500')

    expect(pruneChecksBeforeWeek({ '1:0:0': true, '2:0:0': true, '3:1:0': true }, 2)).toEqual({
      '2:0:0': true,
      '3:1:0': true,
    })
  })

  it('WeeklyPlan 取消勾选时移除 checks 键而非保留 false', async () => {
    // WeeklyPlan 用 new Date() 算「今天」并默认展开今天的日卡，热身又是每个训练日的第一个动作：
    // 今天若不是周一（todayIdx ≠ 0），除 focusDayIdx={0} 展开的第 0 天外还会多展开一张今天的日卡，
    // getByText 就会找到多个同名热身元素。必须固定到周一，让 todayIdx = 0，只展开第 0 天，消除星期依赖。
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-23T10:00:00')) // 周一：todayIdx = 0
    expect(new Date().getDay()).toBe(1) // 守卫：不是周一会报 Found multiple elements，而不是原因不明
    const user = userEvent.setup()
    const plan = buildWeekPlanFromProfile(PROFILE, 1, null, currentMonday())
    let latestChecks: CheckMap = { '1:0:0': true }
    const Harness = () => {
      const [checks, setChecks] = useState<CheckMap>(latestChecks)
      return (
        <WeeklyPlan
          weekPlan={plan}
          setWeekPlan={() => {}}
          checks={checks}
          setChecks={(updater) => {
            setChecks((prev) => {
              const next = typeof updater === 'function' ? updater(prev) : updater
              latestChecks = next
              return next
            })
          }}
          setLogs={{} as ExerciseLogMap}
          setSetLogs={() => {}}
          feedbacks={[]}
          onGoFeedback={() => {}}
          profile={PROFILE}
          focusToken={1}
          focusDayIdx={0}
          setActivity={() => {}}
        />
      )
    }

    render(<Harness />)
    const body = document.getElementById('day-body-0')!
    const exName = plan.days[0].exercises[0].name
    const label = within(body).getByText(exName).closest('label')!
    await user.click(within(label).getByRole('checkbox'))
    expect('1:0:0' in latestChecks).toBe(false)
  })
})

describe('P2-7 · Schema / Storage / mirror-demos / keepalive 加固检查', () => {
  it('SQL 约束、触发器与脚本超时/幂等条款存在', () => {
    const schema = readFileSync(resolve(__dirname, '../../supabase/schema.sql'), 'utf8')
    expect(schema).toContain("jsonb_typeof(data) = 'object'")
    expect(schema).toContain('pg_column_size(data) <= 524288')
    expect(schema).toContain('drop policy if exists')
    expect(schema).toContain('to authenticated')
    expect(schema).toContain('public.keepalive_ping')

    const storageSql = readFileSync(resolve(__dirname, '../../supabase/storage-exercise-demos.sql'), 'utf8')
    expect(storageSql).toContain('5242880')
    expect(storageSql).toContain("array['video/mp4']")
    expect(storageSql).toContain('drop policy if exists')

    const mirror = readFileSync(resolve(__dirname, '../../scripts/mirror-demos.mjs'), 'utf8')
    expect(mirror).toContain('sb_publishable_')
    expect(mirror).toContain('AbortSignal.timeout(30_000)')
    expect(mirror).toContain('public, max-age=2592000')

    const keepalive = readFileSync(resolve(__dirname, '../../../.github/workflows/keepalive.yml'), 'utf8')
    expect(keepalive).toContain('run: node scripts/keepalive.mjs')
  })
})
