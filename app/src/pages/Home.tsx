import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { format } from 'date-fns'
import { toast } from 'sonner'
import { useLocation, useNavigate } from 'react-router'
import type { User } from '@supabase/supabase-js'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Spinner } from '@/components/ui/spinner'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ArrowRight, Dumbbell, EllipsisVertical, FileSpreadsheet, LogOut, MessageCircle, Settings, Sparkles } from 'lucide-react'
import { currentMonday, findWeekFeedback, hasUsageTrace, mergeOnboardingWeight, needsOnboarding, pruneChecksBeforeWeek, useCloudStorage, WEIGHT_GOAL_LABEL, weeksBetween } from '@/lib/store'
import { classifyTodayCard } from '@/lib/workout'
import { buildExportPayload, clearLocalData, clearUserCache, deleteAccount, deleteCloudRow, downloadExport } from '@/lib/account'
import { checksCsv, csvFileName, downloadCsv, trainingCsv, weightsCsv } from '@/lib/exportCsv'
import { buildNextWeekPlan } from '@/lib/planEngine'
import ThemeToggle from '@/components/ThemeToggle'
import AppSplash from '@/components/AppSplash'
import FeedbackDialog from '@/components/FeedbackDialog'
import SettingsDialog from '@/components/SettingsDialog'
import { RestTimer, type RestTimerHandle } from '@/components/RestTimer'
import type { FeedbackDraft, Profile, WeekPlan } from '@/types'

// 路由与弹层级懒加载：按需加载，减轻首屏 bundle
const Onboarding = lazy(() => import('@/pages/Onboarding'))
const Overview = lazy(() => import('@/sections/Overview'))
const WeeklyPlan = lazy(() => import('@/sections/WeeklyPlan'))
const BodyData = lazy(() => import('@/sections/BodyData'))
const Feedback = lazy(() => import('@/sections/Feedback'))
const Nutrition = lazy(() => import('@/sections/Nutrition'))
const TrainSession = lazy(() => import('@/sections/TrainSession'))

/** 一级 Tab 与 URL 的对应关系（HashRouter：#/today、#/plan、#/data） */
const TAB_KEYS = ['today', 'plan', 'data'] as const
type TabKey = (typeof TAB_KEYS)[number]

/** 从路由路径解析当前 Tab；未知路径（含根路径 #/）回落到今日 */
function tabFromPath(pathname: string): TabKey {
  const seg = pathname.split('/')[1]
  return (TAB_KEYS as readonly string[]).includes(seg) ? (seg as TabKey) : 'today'
}

export default function Home({ user, signOut }: { user: User; signOut: () => Promise<void> }) {
  const cloud = useCloudStorage(user.id)
  const { ready, migrated, syncError, loadError, pendingCount, retry } = cloud
  const [profile, setProfile] = cloud.profile
  const [weekPlan, setWeekPlan] = cloud.weekPlan
  const [checks, setChecks] = cloud.checks
  const [weights, setWeights] = cloud.weights
  const [feedbacks, setFeedbacks] = cloud.feedbacks
  const [setLogs, setSetLogs] = cloud.setLogs
  const [activity, setActivity] = cloud.activity
  // 反馈表单位于弹层内（关闭即卸载），草稿放在页面层避免关闭/重开弹层丢失输入。
  const [feedbackDraft, setFeedbackDraft] = useState<FeedbackDraft | null>(null)
  // 一级导航收成 3 个：今日（原「总览」）/ 计划 / 数据。
  // 导航状态放进 URL（#/today、#/plan、#/data）：刷新能保持，返回键回上一个 Tab 而不是退出应用
  const location = useLocation()
  const navigate = useNavigate()
  const pathParts = location.pathname.split('/').filter(Boolean)
  const isTrainRoute = pathParts[0] === 'train'
  const parsedTrainDayIdx =
    isTrainRoute && pathParts.length === 2 && /^[0-6]$/.test(pathParts[1])
      ? Number(pathParts[1])
      : null
  const trainDayPlan = parsedTrainDayIdx !== null ? weekPlan.days[parsedTrainDayIdx] : undefined
  const isValidTrain =
    isTrainRoute &&
    parsedTrainDayIdx !== null &&
    !!trainDayPlan &&
    trainDayPlan.type !== 'rest' &&
    trainDayPlan.exercises.length > 0
  const tab = tabFromPath(location.pathname)
  const setTab = useCallback((next: TabKey) => {
    if (next !== 'data') setFocusWeightToken(0)
    void navigate(`/${next}`)
  }, [navigate])
  // 「开始今日训练」：每次点击 +1，计划区据此把今天那张日卡滚进视口
  // token 递增触发滚动；dayIdx 指向要展开/滚到的日（休息日会导向下次训练）
  const [planFocus, setPlanFocus] = useState({ token: 0, dayIdx: 0 })
  const [focusWeightToken, setFocusWeightToken] = useState(0)
  // 二级弹层：每周反馈 / 营养建议 / 重新定制计划
  const [weekFeedbackOpen, setWeekFeedbackOpen] = useState(false)
  const [nutritionOpen, setNutritionOpen] = useState(false)
  const [rebuildOpen, setRebuildOpen] = useState(false)
  // 页头菜单：重新定制计划 / 意见反馈 / 设置 / 退出登录；导出、身高与删除都收进设置弹层
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [signOutOpen, setSignOutOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [csvOpen, setCsvOpen] = useState(false)
  // 组间休息计时器：挂 Home 层，切 tab 不中断；TrainSession 经回调触发
  const restTimerRef = useRef<RestTimerHandle>(null)

  // 未 onboarded 一律走引导：真·新用户首次配置；老用户（账号体系上线前已有数据）
  // 借此软迁移到规则引擎计划——onboarding 是生成计划的唯一入口
  const trace = { checks, feedbacks, weights, weekPlan }
  const needsOnboardingVal = needsOnboarding({ ready, onboarded: profile.onboarded })
  // 老用户迁移：走引导时带上已有画像预填（最新真实体重取自 weights，仅 onboarding 写入的 1 条不算）
  const isLegacyMigration = needsOnboardingVal && hasUsageTrace(trace)

  // 进入新自然周后自动生成新一周计划：跨多周时一次性补齐到当前周
  // 读失败（loadError）期间禁止自动推进：防止未同步旧缓存被标脏并在重试时覆盖云端新周数据
  const rolledOver = useRef(false) // 防止 StrictMode 下 effect 双跑重复弹提示
  useEffect(() => {
    if (!ready || loadError || rolledOver.current || needsOnboardingVal) return
    const gap = weeksBetween(weekPlan.startDate, currentMonday())
    if (gap <= 0) return
    rolledOver.current = true
    // 多周未打开 App：跳到当前周；gap=1 为正常跨周
    const targetWeek = weekPlan.week + gap
    const lastFb = findWeekFeedback(feedbacks, weekPlan.week, weekPlan.cycleId)
    const next = buildNextWeekPlan(profile, weekPlan, lastFb, targetWeek)
    setWeekPlan(next)
    setChecks((prev) => pruneChecksBeforeWeek(prev, next.week))
    setFeedbackDraft(null)
    toast.success(
      gap === 1
        ? `📅 新的一周开始了，已为你生成第 ${targetWeek} 周计划！`
        : `📅 你离开了 ${gap} 周，已把计划推进到第 ${targetWeek} 周（中间周未打卡，可按需补练）。`,
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, loadError, needsOnboardingVal])

  // 旧版本地数据迁移提示
  const migrationNotified = useRef(false)
  useEffect(() => {
    if (!ready || !migrated || migrationNotified.current) return
    migrationNotified.current = true
    toast.success('📦 已把本机的历史数据迁移到你的云端账号！')
  }, [ready, migrated])

  // 同步状态提示：失败时驻留 toast，重推成功（syncError 转 false）后自动消失。
  // 用固定 id 去重，避免每次防抖都弹新 toast。文案如实区分「本机已保存」与「尚未上云」。
  useEffect(() => {
    if (syncError) {
      toast.error('云端同步失败：改动已保存在本机，尚未上云，联网后会自动重试', {
        id: 'sync-error',
        duration: Infinity,
      })
    } else {
      toast.dismiss('sync-error')
    }
  }, [syncError])

  // 网络恢复时把离线期间的改动重推到云端。retry() 内部按 dirty 判断：
  // 有未同步改动 → 整份重推（不能重拉，会冲掉离线写入）；没有 → 重拉远端。
  // 只在确实有错误时触发，避免每次 online 事件都做一次无谓的重新加载。
  useEffect(() => {
    const handleOnline = () => {
      // pendingCount>0 也要算：刷新后 dirty 短路会让 loadError 清空，但改动仍没上云，
      // 只判 loadError/syncError 会漏掉这条路径，网络恢复时没人触发重推。
      if (loadError || syncError || pendingCount > 0) retry()
    }
    window.addEventListener('online', handleOnline)
    return () => window.removeEventListener('online', handleOnline)
  }, [loadError, syncError, pendingCount, retry])

  // 非法或休息日训练地址自动退回今日页
  useEffect(() => {
    if (!ready || needsOnboardingVal || !isTrainRoute) return
    if (!isValidTrain) {
      void navigate('/today', { replace: true })
    }
  }, [ready, needsOnboardingVal, isTrainRoute, isValidTrain, navigate])

  // 把 onboarding 采集的体重落到 weights（逻辑见 store.mergeOnboardingWeight，已单测覆盖）
  const syncWeightFromProfile = (weightKg: number) => {
    if (weightKg <= 0) return
    const today = format(new Date(), 'yyyy-MM-dd')
    setWeights((prev) => mergeOnboardingWeight(prev, weightKg, today))
  }

  // onboarding 完成：写入 profile + 生成匹配的第 1 周计划
  const handleOnboard = (newProfile: Profile, newPlan: WeekPlan) => {
    setProfile({ ...newProfile, onboarded: true })
    setWeekPlan(isLegacyMigration && feedbacks.length > 0 ? { ...newPlan, cycleId: String(Date.now()) } : newPlan)
    setFeedbackDraft(null)
    // 旧打卡 key（周:日:动作序号）会错配到新计划，直接清空；
    // 历史完成度已快照在 feedbacks.completion，体重历史保留
    setChecks({})
    syncWeightFromProfile(newProfile.weightKg ?? 0)
    rolledOver.current = true // 防止刚生成的计划立即触发 rollover
    toast.success(
      isLegacyMigration
        ? '🎉 已按你的画像生成新计划！历史体重与反馈已保留。'
        : '🎉 你的专属健身计划已生成！',
    )
  }

  // 重新定制完成（老用户）：重置为第 1 周，分配新 cycleId 隔离旧周期反馈
  const handleRebuild = (newProfile: Profile, newPlan: WeekPlan) => {
    setProfile({ ...newProfile, onboarded: true })
    setWeekPlan({ ...newPlan, cycleId: String(Date.now()) })
    setFeedbackDraft(null)
    setChecks({}) // 同 handleOnboard：防止旧打卡错配到新计划
    syncWeightFromProfile(newProfile.weightKg ?? 0)
    toast.success('🔄 计划已按最新情况重置为第 1 周（历史体重与记组已保留）')
  }

  const handleSignOut = async () => {
    const ok = await cloud.flush() // 把防抖窗口内的最新数据先写入云端
    if (ok) {
      clearUserCache(user.id)
    } else {
      // 数据未同步但不丢：T7a 之后 loadError 期间的改动也已落本机缓存并置 dirty，
      // 下次登录会跳过远端拉取、以缓存为准重推，这句提示才真正成立
      toast.warning('部分数据尚未同步到云端，已保存在本机，下次登录会自动重试')
    }
    await signOut()
  }

  const handleExport = () => {
    try {
      downloadExport(
        buildExportPayload(user.email, { profile, weekPlan, checks, weights, feedbacks, setLogs, activity }),
      )
      toast.success('数据已导出，请在下载目录查收')
    } catch {
      toast.error('导出失败，请重试')
    }
  }

  // CSV 导出（T5）：UTF-8 BOM + CRLF，Excel 双击直开
  const handleExportCsv = (kind: '体重' | '训练记录' | '打卡') => {
    try {
      if (kind === '体重') {
        downloadCsv(weightsCsv(weights, profile.heightCm), csvFileName('体重'))
      } else if (kind === '训练记录') {
        downloadCsv(trainingCsv(setLogs), csvFileName('训练记录'))
      } else {
        downloadCsv(checksCsv(weekPlan, checks), csvFileName('打卡'))
      }
      toast.success(`${kind} CSV 已导出，Excel 可直接打开`)
    } catch {
      toast.error('导出失败，请重试')
    }
  }

  // 删除账号：编排仍留在 Home，具体顺序交给 account.ts（可单测）。
  // 关键守卫：flush() 返回 false（loadError 期间）时必须中止，
  // 否则会在数据没同步到云端的情况下删掉云端行。
  const handleDeleteAccount = async () => {
    setDeleting(true)
    try {
      await deleteAccount(user.id, {
        flush: () => cloud.flush(),
        deleteCloud: deleteCloudRow,
        clearLocal: clearLocalData,
        signOut,
        onError: (msg) => toast.error(msg),
        onSuccess: (msg) => toast.success(msg),
      })
    } finally {
      setDeleting(false)
    }
  }

  const now = new Date()
  const today = format(now, 'yyyy-MM-dd')
  const todayIdx = (now.getDay() + 6) % 7
  const latestWeight = weights[weights.length - 1]?.weight

  const todayCard = useMemo(
    () => classifyTodayCard({ weekPlan, todayIdx, today, checks, setLogs }),
    [weekPlan, todayIdx, today, checks, setLogs],
  )

  // 新用户首次进入 / 老用户软迁移：走 onboarding 引导（老用户带画像预填）
  if (needsOnboardingVal) {
    const existing: Profile | undefined = isLegacyMigration
      ? { ...profile, weightKg: weights.length > 1 ? latestWeight : profile.weightKg }
      : undefined
    return (
      <Suspense fallback={<AppSplash tip="正在准备引导…" />}>
        <Onboarding existing={existing} onComplete={handleOnboard} />
      </Suspense>
    )
  }

  if (!ready) {
    return <AppSplash />
  }

  return (
    <div className="relative min-h-screen bg-gradient-to-b from-primary/5 via-background to-background">
      {/* 背景装饰：与登录页呼应的点阵网格 + 极光光斑（浅色下更淡） */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
        <div className="auth-grid absolute inset-0 opacity-50 dark:opacity-100" />
        <div
          className="auth-aurora -top-24 left-[8%] h-72 w-72 bg-teal-400/10 dark:bg-teal-500/20"
          style={{ animation: 'aurora-1 20s ease-in-out infinite' }}
        />
        <div
          className="auth-aurora right-[4%] top-48 h-64 w-64 bg-emerald-400/[0.08] dark:bg-emerald-500/15"
          style={{ animation: 'aurora-2 24s ease-in-out infinite' }}
        />
      </div>

      {!isTrainRoute && (
        <header className="sticky top-0 z-10 border-b bg-background/80 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-emerald-500 text-white shadow-md shadow-teal-500/30">
            <Dumbbell className="h-5 w-5" />
          </div>
          {/* min-w-0 允许标题块在移动端收缩，truncate 保证单行省略不折行 */}
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-bold leading-tight">FitUp 健身计划</h1>
            <p className="truncate text-xs text-muted-foreground">
              {profile.heightCm} cm · 目标：{profile.weightGoal ? WEIGHT_GOAL_LABEL[profile.weightGoal] : '未设置'}
            </p>
          </div>
          <span className="hidden max-w-40 truncate text-xs text-muted-foreground sm:block">
            {user.email}
          </span>
          <ThemeToggle />
          <Badge variant="secondary" className="shrink-0 bg-primary/10 text-primary">
            第 {weekPlan.week} 周
          </Badge>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="icon" variant="ghost" aria-label="菜单">
                <EllipsisVertical className="h-4 w-4 text-muted-foreground" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem onSelect={() => setRebuildOpen(true)}>
                <Sparkles />
                重新定制计划
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setFeedbackOpen(true)}>
                <MessageCircle />
                意见反馈
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setSettingsOpen(true)}>
                <Settings />
                设置
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-red-600 focus:text-red-600 dark:text-red-400 dark:focus:text-red-400"
                onSelect={() => setSignOutOpen(true)}
              >
                <LogOut />
                退出登录
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
      )}

      {/* 退出登录二次确认：防止误触；确认后才走 flush + signOut */}
      <AlertDialog open={signOutOpen} onOpenChange={setSignOutOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确定要退出登录吗？</AlertDialogTitle>
            <AlertDialogDescription>
              退出前会把未同步的数据写入云端，下次登录后数据都在。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={() => void handleSignOut()}>退出登录</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <FeedbackDialog open={feedbackOpen} onOpenChange={setFeedbackOpen} />

      {/* 设置（T4）：账号信息 / 身高 / 两个导出 / 危险区输入邮箱确认删除 */}
      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        email={user.email}
        heightCm={profile.heightCm}
        onHeightChange={(heightCm) => setProfile((p) => ({ ...p, heightCm }))}
        deleting={deleting}
        onExportJson={handleExport}
        onExportCsv={() => setCsvOpen(true)}
        onDeleteAccount={handleDeleteAccount}
      />

      {/* 重新定制计划：由页头菜单或今日页缺失目标提示触发 */}
      <Dialog open={rebuildOpen} onOpenChange={setRebuildOpen}>
        <DialogContent
          className="max-h-[90dvh] gap-0 overflow-y-auto p-0 sm:max-w-lg"
          aria-describedby={undefined}
        >
          <DialogTitle className="sr-only">重新定制计划</DialogTitle>
          <Suspense
            fallback={
              <div className="flex items-center justify-center py-12">
                <Spinner className="h-6 w-6" />
              </div>
            }
          >
            <Onboarding
              embedded
              existing={profile.onboarded ? profile : undefined}
              onComplete={(p, plan) => {
                handleRebuild(p, plan)
                setRebuildOpen(false)
              }}
            />
          </Suspense>
        </DialogContent>
      </Dialog>

      {/* 导出 CSV（T5）：三个 Excel 可直接打开的表；训练记录只保留当前周，需标注 */}
      <Dialog open={csvOpen} onOpenChange={setCsvOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-sm" aria-describedby={undefined}>
          <DialogTitle className="flex items-center gap-2 text-base">
            <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            导出 CSV
          </DialogTitle>
          <div className="space-y-2">
            <Button variant="outline" className="w-full justify-between" onClick={() => handleExportCsv('体重')}>
              体重记录（含体脂 / BMI）
              <span aria-hidden>↓</span>
            </Button>
            <Button
              variant="outline"
              className="w-full justify-between"
              onClick={() => handleExportCsv('训练记录')}
            >
              训练记录（重量 / 次数）
              <span aria-hidden>↓</span>
            </Button>
            <Button variant="outline" className="w-full justify-between" onClick={() => handleExportCsv('打卡')}>
              本周打卡（完成情况）
              <span aria-hidden>↓</span>
            </Button>
            <p className="pt-1 text-xs text-muted-foreground">
              文件带 UTF-8 BOM，Excel / Numbers 双击即可打开，中文不乱码。训练记录最多包含每个动作最近 30 次记录。
            </p>
          </div>
        </DialogContent>
      </Dialog>

      <main className="relative mx-auto max-w-5xl px-4 pt-5 pb-24">
        {/* 云端读取失败 / 有待同步改动且上次推送失败：不阻塞使用，但必须说真话并给重试入口。
            loadError 期间改动仍会写本机缓存并置 dirty，只是不会自动回写云端（防旧缓存覆盖）。 */}
        {(loadError || (pendingCount > 0 && syncError)) && (
          <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
            <span className="min-w-0 flex-1">
              {loadError
                ? '云端数据没加载出来，当前显示的是本机缓存（可能不是最新）。'
                : '云端同步还没完成，当前显示的是本机数据。'}
              {loadError && <span className="ml-1 text-xs text-muted-foreground">{loadError}</span>}
              {pendingCount > 0 && (
                <span className="mt-1 block text-xs text-amber-700 dark:text-amber-300">
                  本机有 {pendingCount} 项改动尚未同步到云端，已保存在本机；联网或点「重试」后会重推，本机版本将覆盖云端版本。
                </span>
              )}
            </span>
            <Button size="sm" variant="outline" onClick={retry}>
              重试
            </Button>
          </div>
        )}

        {isTrainRoute ? (
          isValidTrain && parsedTrainDayIdx !== null ? (
            <Suspense
              fallback={
                <div className="flex items-center justify-center py-20">
                  <Spinner className="h-6 w-6" />
                </div>
              }
            >
              <TrainSession
                key={`${weekPlan.week}:${parsedTrainDayIdx}`}
                weekPlan={weekPlan}
                setWeekPlan={setWeekPlan}
                dayIdx={parsedTrainDayIdx}
                checks={checks}
                setChecks={setChecks}
                setLogs={setLogs}
                setSetLogs={setSetLogs}
                setActivity={setActivity}
                feedbacks={feedbacks}
                profile={profile}
                onRestStart={(seconds) => restTimerRef.current?.start(seconds)}
                onRestStop={() => restTimerRef.current?.stop()}
                onExit={() => void navigate('/today', { replace: true })}
              />
            </Suspense>
          ) : null
        ) : (
        /* 导航置于作战卡上方：切换 3 个一级 Tab 时导航栏 Y 轴位置恒定，不再跳动 */
        <Tabs value={tab} onValueChange={(v) => setTab(v as TabKey)}>
          {/* 一级导航 5 → 3：总览并入「今日」，每周反馈 / 营养建议降级为弹层 */}
          <TabsList className="mb-4 grid h-11 w-full grid-cols-3 rounded-full bg-card p-1 shadow-sm">
            <TabsTrigger value="today" className="rounded-full">今日</TabsTrigger>
            <TabsTrigger value="plan" className="rounded-full">计划</TabsTrigger>
            <TabsTrigger value="data" className="rounded-full">数据</TabsTrigger>
          </TabsList>

          {/* 计划 / 数据页顶部进行中条：仅当今天训练进行中时显示 */}
          {tab !== 'today' && todayCard.kind === 'in_progress' && (
            <button
              type="button"
              onClick={() => void navigate(`/train/${todayCard.dayIdx}`)}
              className="mb-4 flex min-h-10 w-full items-center justify-between rounded-xl border bg-card px-3.5 py-2 text-sm font-medium shadow-sm transition-colors hover:border-primary/50"
            >
              <span>
                训练进行中 {todayCard.doneCount}/{todayCard.totalCount} · 继续
              </span>
              <ArrowRight className="h-4 w-4 text-primary" />
            </button>
          )}

          {/* Suspense 包整个 Tabs：Radix Tabs 默认只挂载当前 Tab，切 Tab 时触发对应 section 的懒加载 */}
          <Suspense
            fallback={
              <div className="flex items-center justify-center py-20">
                <Spinner className="h-6 w-6" />
              </div>
            }
          >
            <TabsContent value="today" className="fade-enter">
              <Overview
                profile={profile}
                weekPlan={weekPlan}
                weights={weights}
                checks={checks}
                feedbacks={feedbacks}
                setLogs={setLogs}
                todayIdx={todayIdx}
                today={today}
                todayState={todayCard}
                onStartTrain={(di) => void navigate(`/train/${di}`)}
                onGoPlan={() => setTab('plan')}
                onFocusPlanDay={(di) => {
                  setTab('plan')
                  setPlanFocus((p) => ({ token: p.token + 1, dayIdx: di }))
                }}
                onLogWeight={() => {
                  setTab('data')
                  setFocusWeightToken((t) => t + 1)
                }}
                onOpenRebuild={() => setRebuildOpen(true)}
                onOpenFeedback={() => setWeekFeedbackOpen(true)}
                onOpenNutrition={() => setNutritionOpen(true)}
              />
            </TabsContent>
            <TabsContent value="plan" className="fade-enter">
              <WeeklyPlan
                weekPlan={weekPlan}
                setWeekPlan={setWeekPlan}
                checks={checks}
                setChecks={setChecks}
                setLogs={setLogs}
                feedbacks={feedbacks}
                onGoFeedback={() => setWeekFeedbackOpen(true)}
                profile={profile}
                setProfile={setProfile}
                setActivity={setActivity}
                focusToken={planFocus.token}
                focusDayIdx={planFocus.dayIdx}
                onStartTrain={(di) => void navigate(`/train/${di}`)}
              />
            </TabsContent>
            <TabsContent value="data" className="fade-enter">
              <BodyData
                weights={weights}
                setWeights={setWeights}
                heightCm={profile.heightCm}
                activity={activity}
                feedbacks={feedbacks}
                weightGoal={profile.weightGoal}
                weekPlan={weekPlan}
                checks={checks}
                setLogs={setLogs}
                focusWeightToken={focusWeightToken}
                onWeightFocused={() => setFocusWeightToken(0)}
              />
            </TabsContent>
          </Suspense>
        </Tabs>
        )}
      </main>

      {/* 每周反馈（原第 4 个 Tab）：周日的收尾流程，从「今日」或计划页进入即可 */}
      <Dialog open={weekFeedbackOpen} onOpenChange={setWeekFeedbackOpen}>
        <DialogContent
          className="max-h-[90dvh] gap-0 overflow-y-auto p-4 sm:max-w-2xl"
          aria-describedby={undefined}
        >
          <DialogHeader className="pb-3 pr-8 text-left">
            <DialogTitle className="text-base">每周反馈</DialogTitle>
          </DialogHeader>
          <Suspense
            fallback={
              <div className="flex items-center justify-center py-16">
                <Spinner className="h-6 w-6" />
              </div>
            }
          >
            <Feedback
              key={`${weekPlan.week}:${weekPlan.cycleId ?? ''}`}
              feedbacks={feedbacks}
              setFeedbacks={setFeedbacks}
              weekPlan={weekPlan}
              setWeekPlan={setWeekPlan}
              profile={profile}
              checks={checks}
              draft={feedbackDraft}
              setDraft={setFeedbackDraft}
              onGoPlan={() => {
                setWeekFeedbackOpen(false)
                setTab('plan')
              }}
            />
          </Suspense>
        </DialogContent>
      </Dialog>

      {/* 营养建议（原第 5 个 Tab）：静态参考内容，从今日页的蛋白质目标进入 */}
      <Dialog open={nutritionOpen} onOpenChange={setNutritionOpen}>
        <DialogContent
          className="max-h-[90dvh] gap-0 overflow-y-auto p-4 sm:max-w-2xl"
          aria-describedby={undefined}
        >
          <DialogHeader className="pb-3 pr-8 text-left">
            <DialogTitle className="text-base">营养建议</DialogTitle>
          </DialogHeader>
          <Suspense
            fallback={
              <div className="flex items-center justify-center py-16">
                <Spinner className="h-6 w-6" />
              </div>
            }
          >
            <Nutrition
              weights={weights}
              fallbackWeightKg={profile.weightKg}
              weightGoal={profile.weightGoal}
              sport={profile.sport}
            />
          </Suspense>
        </DialogContent>
      </Dialog>

      {/* 组间休息悬浮计时器（无计时时不渲染） */}
      <RestTimer ref={restTimerRef} raised={isValidTrain} />
    </div>
  )
}
