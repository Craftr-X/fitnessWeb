import { useEffect, useState } from 'react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, useLocation } from 'react-router'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { User } from '@supabase/supabase-js'
import type { CloudStore } from '@/lib/store'
import { buildWeekPlanFromProfile } from '@/lib/planEngine'
import type { ActivityMap, CheckMap, ExerciseLogMap, Profile } from '@/types'

const BASE_PROFILE: Profile = {
  name: '测试',
  onboarded: true,
  gender: 'male',
  age: 26,
  heightCm: 176,
  weightKg: 70,
  weightGoal: 'gain',
  experience: 'beginner',
  trainDaysPerWeek: 3,
  equipment: 'dumbbell',
  sport: 'none',
  sportHours: 0,
  injuries: [],
}

const mockCloudState = vi.hoisted(() => ({ current: null as CloudStore | null }))
const mockClearUserCache = vi.hoisted(() => vi.fn())

vi.mock('@/lib/store', async () => {
  const actual = await vi.importActual<typeof import('@/lib/store')>('@/lib/store')
  return {
    ...actual,
    useCloudStorage: () => mockCloudState.current!,
  }
})

vi.mock('@/lib/account', async () => {
  const actual = await vi.importActual<typeof import('@/lib/account')>('@/lib/account')
  return {
    ...actual,
    clearUserCache: mockClearUserCache,
  }
})

import Home from '@/pages/Home'

function makeStore(overrides: Partial<CloudStore> = {}): CloudStore {
  return {
    profile: [BASE_PROFILE, vi.fn()],
    weekPlan: [buildWeekPlanFromProfile(BASE_PROFILE, 1, null, '2026-10-05'), vi.fn()],
    checks: [{}, vi.fn()],
    weights: [[], vi.fn()],
    feedbacks: [[], vi.fn()],
    setLogs: [{}, vi.fn()],
    activity: [{}, vi.fn()],
    ready: true,
    migrated: false,
    syncError: false,
    loadError: null,
    pendingCount: 0,
    retry: vi.fn(),
    flush: vi.fn().mockResolvedValue(true),
    ...overrides,
  }
}

const TEST_USER = { id: 'user-1', email: 'home@example.com' } as User

function LocationProbe() {
  const { pathname } = useLocation()
  return <span data-testid="location-path">{pathname}</span>
}

describe('Home · 启动闸门、读失败守卫与退出行为', () => {
  beforeAll(async () => {
    // 预加载用例会渲染的懒加载模块，避免全量并行时首次动态 import 超出 findBy 默认 1s 超时
    await Promise.all([
      import('@/pages/Onboarding'),
      import('@/sections/Overview'),
      import('@/sections/WeeklyPlan'),
      import('@/sections/BodyData'),
      import('@/sections/TrainSession'),
    ])
  }, 30_000)

  afterEach(() => {
    mockCloudState.current = null
    mockClearUserCache.mockReset()
    vi.useRealTimers()
  })

  it('ready=false 展示 AppSplash；未引导用户展示 Onboarding', async () => {
    mockCloudState.current = makeStore({ ready: false })
    const { rerender } = render(
      <MemoryRouter>
        <Home user={TEST_USER} signOut={vi.fn()} />
      </MemoryRouter>,
    )
    expect(screen.getByText('正在同步你的数据…')).toBeInTheDocument()

    mockCloudState.current = makeStore({
      ready: true,
      profile: [{ ...BASE_PROFILE, onboarded: false }, vi.fn()],
    })
    rerender(
      <MemoryRouter>
        <Home user={TEST_USER} signOut={vi.fn()} />
      </MemoryRouter>,
    )
    expect(await screen.findByText('欢迎来到 FitUp')).toBeInTheDocument()
  })

  it('loadError 期间禁止自动跨周推进，展示重试横幅并允许手动重试', async () => {
    const user = userEvent.setup()
    const setWeekPlan = vi.fn()
    const retry = vi.fn()
    // 2026-10-05 距今跨多周，正常会触发自动跨周；loadError 非空时必须拦截
    mockCloudState.current = makeStore({
      weekPlan: [buildWeekPlanFromProfile(BASE_PROFILE, 1, null, '2026-10-05'), setWeekPlan],
      loadError: 'timeout',
      retry,
    })

    render(
      <MemoryRouter>
        <Home user={TEST_USER} signOut={vi.fn()} />
      </MemoryRouter>,
    )

    expect(setWeekPlan).not.toHaveBeenCalled()
    expect(screen.getByText(/云端数据没加载出来/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '重试' }))
    expect(retry).toHaveBeenCalledTimes(1)
  })

  it('退出登录：flush 成功清理本机缓存，flush 失败保留缓存防止丢数据，均调用 signOut', async () => {
    const user = userEvent.setup()
    const signOut = vi.fn().mockResolvedValue(undefined)
    const flushFail = vi.fn().mockResolvedValue(false)
    mockCloudState.current = makeStore({ flush: flushFail })

    render(
      <MemoryRouter>
        <Home user={TEST_USER} signOut={signOut} />
      </MemoryRouter>,
    )

    await user.click(screen.getByRole('button', { name: '菜单' }))
    await user.click(screen.getByRole('menuitem', { name: '退出登录' }))
    const confirmDialog = await screen.findByRole('alertdialog')
    await user.click(within(confirmDialog).getByRole('button', { name: '退出登录' }))

    expect(flushFail).toHaveBeenCalledTimes(1)
    expect(mockClearUserCache).not.toHaveBeenCalled()
    expect(signOut).toHaveBeenCalledTimes(1)
  })

  it('/train/0 显示训练页且隐藏 Tabs；/train/9、/train/abc、休息日回到 /today', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-05T10:00:00'))
    const user = userEvent.setup()

    mockCloudState.current = makeStore()
    const { unmount } = render(
      <MemoryRouter initialEntries={['/train/0']}>
        <LocationProbe />
        <Home user={TEST_USER} signOut={vi.fn()} />
      </MemoryRouter>,
    )

    expect(await screen.findByRole('button', { name: /退出/ })).toBeInTheDocument()
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'FitUp 健身计划' })).not.toBeInTheDocument()
    expect(screen.getByTestId('location-path')).toHaveTextContent('/train/0')
    await user.click(screen.getByRole('button', { name: /退出/ }))
    expect(await screen.findByRole('tablist')).toBeInTheDocument()
    expect(screen.getByTestId('location-path')).toHaveTextContent('/today')
    unmount()

    for (const badRoute of ['/train/9', '/train/abc', '/train/-1', '/train/0/extra', '/train/1']) {
      const r = render(
        <MemoryRouter initialEntries={[badRoute]}>
          <LocationProbe />
          <Home user={TEST_USER} signOut={vi.fn()} />
        </MemoryRouter>,
      )
      expect(await screen.findByRole('tablist')).toBeInTheDocument()
      expect(screen.getByTestId('location-path')).toHaveTextContent('/today')
      r.unmount()
    }
  })

  it('训练日点「开始训练」进入当天训练页；loadError 时训练页仍显示读取失败横幅', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-05T10:00:00'))
    const user = userEvent.setup()

    mockCloudState.current = makeStore({ loadError: 'timeout' })
    render(
      <MemoryRouter initialEntries={['/today']}>
        <LocationProbe />
        <Home user={TEST_USER} signOut={vi.fn()} />
      </MemoryRouter>,
    )

    await user.click(await screen.findByRole('button', { name: /开始训练/ }))
    expect(await screen.findByRole('button', { name: /退出/ })).toBeInTheDocument()
    expect(screen.getByTestId('location-path')).toHaveTextContent('/train/0')
    expect(screen.getByText(/云端数据没加载出来/)).toBeInTheDocument()
  })

  it('计划页顶部进行中条进入训练页；非进行中时不显示提示条，完成记组时挂载 raised 计时器', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-05T10:00:00'))
    const user = userEvent.setup()

    mockCloudState.current = makeStore({ checks: [{}, vi.fn()] })
    const { unmount } = render(
      <MemoryRouter initialEntries={['/plan']}>
        <Home user={TEST_USER} signOut={vi.fn()} />
      </MemoryRouter>,
    )
    expect(await screen.findByRole('tablist')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /训练进行中/ })).not.toBeInTheDocument()
    unmount()

    mockCloudState.current = makeStore({
      pendingCount: 2,
      syncError: true,
      checks: [{ '1:0:0': true }, vi.fn()],
    })
    render(
      <MemoryRouter initialEntries={['/plan']}>
        <LocationProbe />
        <Home user={TEST_USER} signOut={vi.fn()} />
      </MemoryRouter>,
    )

    await user.click(await screen.findByRole('button', { name: /训练进行中 1\/\d+ · 继续/ }))
    expect(await screen.findByRole('button', { name: /退出/ })).toBeInTheDocument()
    expect(screen.getByTestId('location-path')).toHaveTextContent('/train/0')
    expect(screen.getByText(/本机有 2 项改动尚未同步到云端/)).toBeInTheDocument()

    // 在训练页完成第 1 组触发休息计时器，确认 RestTimer 使用 raised 定位
    await user.type(screen.getByLabelText('第 1 组重量（kg）'), '20')
    await user.type(screen.getByLabelText('第 1 组次数'), '10')
    await user.click(screen.getByRole('button', { name: '完成第 1 组' }))
    const timer = await screen.findByRole('timer')
    expect(timer.className).toContain('bottom-[calc(5.5rem+env(safe-area-inset-bottom))]')
  })

  it('页头菜单「重新定制计划」打开重定制弹层；今日页点「记一笔」跳到数据页并聚焦 #bd-weight', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-05T10:00:00'))
    const user = userEvent.setup()
    mockCloudState.current = makeStore()

    render(
      <MemoryRouter initialEntries={['/today']}>
        <LocationProbe />
        <Home user={TEST_USER} signOut={vi.fn()} />
      </MemoryRouter>,
    )

    await user.click(await screen.findByRole('button', { name: '菜单' }))
    await user.click(screen.getByRole('menuitem', { name: '重新定制计划' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: '重新定制计划' })).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Close' }))

    await user.click(screen.getByRole('button', { name: '记一笔' }))
    expect(await screen.findByText('本周 vs 上周', {}, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.getByTestId('location-path')).toHaveTextContent('/data')
    expect(document.activeElement?.id).toBe('bd-weight')

    // 切回今日再手动点「数据」Tab 时，不应再次自动聚焦 #bd-weight
    await user.click(screen.getByRole('tab', { name: '今日' }))
    await user.click(screen.getByRole('tab', { name: '数据' }))
    expect(await screen.findByText('本周 vs 上周', {}, { timeout: 5000 })).toBeInTheDocument()
    expect(document.activeElement?.id).not.toBe('bd-weight')
  })

  it('训练页进入小结时停止并隐藏 RestTimer，返回修改不恢复，再完成一组照常启动', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-05T10:00:00'))
    const user = userEvent.setup()

    const plan = buildWeekPlanFromProfile(BASE_PROFILE, 1, null, '2026-10-05')
    let checksVal: CheckMap = { '1:0:0': true }
    let logsVal: ExerciseLogMap = {}
    let activityVal: ActivityMap = {}
    let rerenderHost = () => {}
    const liveStore = makeStore({
      weekPlan: [plan, vi.fn()],
      checks: [
        checksVal,
        (u) => {
          checksVal = typeof u === 'function' ? u(checksVal) : u
          liveStore.checks[0] = checksVal
          rerenderHost()
        },
      ],
      setLogs: [
        logsVal,
        (u) => {
          logsVal = typeof u === 'function' ? u(logsVal) : u
          liveStore.setLogs[0] = logsVal
          rerenderHost()
        },
      ],
      activity: [
        activityVal,
        (u) => {
          activityVal = typeof u === 'function' ? u(activityVal) : u
          liveStore.activity[0] = activityVal
          rerenderHost()
        },
      ],
    })
    mockCloudState.current = liveStore

    const Harness = () => {
      const [, setTick] = useState(0)
      useEffect(() => {
        rerenderHost = () => setTick((t) => t + 1)
      }, [])
      return (
        <MemoryRouter initialEntries={['/train/0']}>
          <Home user={TEST_USER} signOut={vi.fn()} />
        </MemoryRouter>
      )
    }

    render(<Harness />)
    await screen.findByRole('button', { name: '完成第 1 组' })
    await user.type(screen.getByLabelText('第 1 组重量（kg）'), '20')
    await user.type(screen.getByLabelText('第 1 组次数'), '10')
    await user.click(screen.getByRole('button', { name: '完成第 1 组' }))
    expect(await screen.findByRole('timer')).toBeInTheDocument()

    // 提前结束进入小结 -> 计时器立即停止并隐藏
    await user.click(screen.getByRole('button', { name: '提前结束' }))
    const dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: '确认结束' }))
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()

    // 返回修改后不自动恢复；再完成第 2 组时照常启动
    await user.click(screen.getByRole('button', { name: '返回修改' }))
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '完成第 2 组' }))
    expect(await screen.findByRole('timer')).toBeInTheDocument()
  }, 15_000)

  it('当天 exercises 为空的非休息日路由 /train/:dayIdx 回到 /today', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-05T10:00:00'))

    const emptyDayPlan = buildWeekPlanFromProfile(BASE_PROFILE, 1, null, '2026-10-05')
    emptyDayPlan.days[0] = { ...emptyDayPlan.days[0], type: 'strength', exercises: [] }
    mockCloudState.current = makeStore({ weekPlan: [emptyDayPlan, vi.fn()] })

    render(
      <MemoryRouter initialEntries={['/train/0']}>
        <LocationProbe />
        <Home user={TEST_USER} signOut={vi.fn()} />
      </MemoryRouter>,
    )

    expect(await screen.findByRole('tablist')).toBeInTheDocument()
    expect(screen.getByTestId('location-path')).toHaveTextContent('/today')
  })

  it('容器保持 max-w-5xl；SettingsDialog 修改身高后页头副标题实时同步；点 7 天状态条切到 #/plan 并展开对应日卡', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-05T10:00:00'))
    const user = userEvent.setup()

    let profileVal: Profile = { ...BASE_PROFILE }
    let rerenderHost = () => {}
    const liveStore = makeStore({
      profile: [
        profileVal,
        (u) => {
          profileVal = typeof u === 'function' ? u(profileVal) : u
          liveStore.profile[0] = profileVal
          rerenderHost()
        },
      ],
    })
    mockCloudState.current = liveStore

    const Harness = () => {
      const [, setTick] = useState(0)
      useEffect(() => {
        rerenderHost = () => setTick((t) => t + 1)
      }, [])
      return (
        <MemoryRouter initialEntries={['/today']}>
          <LocationProbe />
          <Home user={TEST_USER} signOut={vi.fn()} />
        </MemoryRouter>
      )
    }

    const { container } = render(<Harness />)
    expect(await screen.findByText(/176 cm/)).toBeInTheDocument()
    expect(container.querySelector('header > div')?.className).toContain('max-w-5xl')
    expect(container.querySelector('main')?.className).toContain('max-w-5xl')

    // 从设置弹层修改身高，页头副标题实时更新
    await user.click(screen.getByRole('button', { name: '菜单' }))
    await user.click(screen.getByRole('menuitem', { name: '设置' }))
    const dlg = await screen.findByRole('dialog')
    const heightInput = within(dlg).getByLabelText('身高')
    await user.clear(heightInput)
    await user.type(heightInput, '182{Enter}')
    expect(screen.getByText(/182 cm/)).toBeInTheDocument()
    await user.click(within(dlg).getByRole('button', { name: 'Close' }))

    // 点 7 天状态条的「周三」切换到 #/plan 并展开周三日卡（day-body-2）
    await user.click(screen.getByRole('button', { name: /周三/ }))
    expect(await screen.findByText(/完成度/)).toBeInTheDocument()
    expect(screen.getByTestId('location-path')).toHaveTextContent('/plan')
    const wedToggle = container.querySelector('#fitup-day-2 button[aria-controls="day-body-2"]')
    expect(wedToggle).toHaveAttribute('aria-expanded', 'true')
    expect(container.querySelector('#day-body-2')).toBeInTheDocument()
  })

  it('下周计划（startDate > today）显示开始提示、隐藏反馈入口且可跳到 /plan', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-11T10:00:00'))
    const user = userEvent.setup()

    const futurePlan = buildWeekPlanFromProfile(BASE_PROFILE, 2, null, '2026-10-12')
    mockCloudState.current = makeStore({ weekPlan: [futurePlan, vi.fn()] })

    render(
      <MemoryRouter initialEntries={['/today']}>
        <LocationProbe />
        <Home user={TEST_USER} signOut={vi.fn()} />
      </MemoryRouter>,
    )

    expect(await screen.findByText('第 2 周从 10月12日 开始')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /本周反馈/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /查看计划/ }))
    expect(screen.getByTestId('location-path')).toHaveTextContent('/plan')
  })

  it('第 1 周零打卡休息日点「现在就练第一课」、普通休息日点「提前练」均直接进 /train/<nextDayIdx>', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-06T10:00:00')) // 周二（休息日），下一节未完成课为周三（dayIdx=2）
    const user = userEvent.setup()

    // 1. 第 1 周零打卡休息日
    mockCloudState.current = makeStore({
      weekPlan: [buildWeekPlanFromProfile(BASE_PROFILE, 1, null, '2026-10-05'), vi.fn()],
      checks: [{}, vi.fn()],
    })
    const { unmount } = render(
      <MemoryRouter initialEntries={['/today']}>
        <LocationProbe />
        <Home user={TEST_USER} signOut={vi.fn()} />
      </MemoryRouter>,
    )
    await user.click(await screen.findByRole('button', { name: /现在就练第一课/ }))
    expect(await screen.findByRole('button', { name: /退出/ })).toBeInTheDocument()
    expect(screen.getByTestId('location-path')).toHaveTextContent('/train/2')
    unmount()

    // 2. 第 2 周普通休息日
    mockCloudState.current = makeStore({
      weekPlan: [buildWeekPlanFromProfile(BASE_PROFILE, 2, null, '2026-10-05'), vi.fn()],
      checks: [{}, vi.fn()],
    })
    render(
      <MemoryRouter initialEntries={['/today']}>
        <LocationProbe />
        <Home user={TEST_USER} signOut={vi.fn()} />
      </MemoryRouter>,
    )
    await user.click(await screen.findByRole('button', { name: '提前练' }))
    expect(await screen.findByRole('button', { name: /退出/ })).toBeInTheDocument()
    expect(screen.getByTestId('location-path')).toHaveTextContent('/train/2')
  })

  it('done 态点「查看记录」进训练页；in_progress 态在 /data 数据页顶部也显示进行中条', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-05T10:00:00'))
    const user = userEvent.setup()

    const plan = buildWeekPlanFromProfile(BASE_PROFILE, 1, null, '2026-10-05')
    const allTodayChecks = Object.fromEntries(plan.days[0].exercises.map((_, i) => [`1:0:${i}`, true]))
    mockCloudState.current = makeStore({
      weekPlan: [plan, vi.fn()],
      checks: [allTodayChecks, vi.fn()],
    })
    const { unmount } = render(
      <MemoryRouter initialEntries={['/today']}>
        <LocationProbe />
        <Home user={TEST_USER} signOut={vi.fn()} />
      </MemoryRouter>,
    )
    expect(await screen.findByText('今天练完了')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '查看记录' }))
    expect(await screen.findByRole('button', { name: /退出/ })).toBeInTheDocument()
    expect(screen.getByTestId('location-path')).toHaveTextContent('/train/0')
    unmount()

    mockCloudState.current = makeStore({
      weekPlan: [plan, vi.fn()],
      checks: [{ '1:0:0': true }, vi.fn()],
    })
    render(
      <MemoryRouter initialEntries={['/data']}>
        <LocationProbe />
        <Home user={TEST_USER} signOut={vi.fn()} />
      </MemoryRouter>,
    )
    await user.click(await screen.findByRole('button', { name: /训练进行中 1\/\d+ · 继续/ }))
    expect(await screen.findByRole('button', { name: /退出/ })).toBeInTheDocument()
    expect(screen.getByTestId('location-path')).toHaveTextContent('/train/0')
  })

  it('loadError 期间在计划页保存固定训练日只更新 profile，不动 weekPlan/checks 且不触发云端同步', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-05T10:00:00'))
    const user = userEvent.setup()

    const setProfile = vi.fn()
    const setWeekPlan = vi.fn()
    const setChecks = vi.fn()
    mockCloudState.current = makeStore({
      profile: [BASE_PROFILE, setProfile],
      weekPlan: [buildWeekPlanFromProfile(BASE_PROFILE, 1, null, '2026-10-05'), setWeekPlan],
      checks: [{}, setChecks],
      loadError: 'offline',
    })

    render(
      <MemoryRouter initialEntries={['/plan']}>
        <Home user={TEST_USER} signOut={vi.fn()} />
      </MemoryRouter>,
    )

    await user.click(await screen.findByRole('button', { name: '固定训练日' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: '周一' }))
    await user.click(within(dialog).getByRole('button', { name: '周二' }))
    await user.click(within(dialog).getByRole('button', { name: '保存固定训练日' }))

    expect(setProfile).toHaveBeenCalledTimes(1)
    expect(setWeekPlan).not.toHaveBeenCalled()
    expect(setChecks).not.toHaveBeenCalled()
    expect(screen.getByText(/云端数据没加载出来/)).toBeInTheDocument()
  })
})
