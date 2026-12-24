import { useEffect, useMemo, useRef, useState } from 'react'
import { addDays, format } from 'date-fns'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  ArrowLeftRight,
  ArrowRightCircle,
  ArrowRightLeft,
  BedDouble,
  CalendarClock,
  ChevronDown,
  Copy,
  Dumbbell,
  Leaf,
  Trophy,
} from 'lucide-react'
import { toast } from 'sonner'
import { formatLocalDate, parseLocalDate } from '@/lib/date'
import {
  bumpActivity,
  calcWeekProgress,
  clearChecksForDays,
  currentMonday,
  defaultExpandedDayIndices,
  findWeekFeedback,
  getLastLogBefore,
  getLogForDate,
  inferLoadType,
  parseSetTarget,
  pruneChecksBeforeWeek,
  rescheduleTrainingDay,
  shouldOfferWeekAdvance,
} from '@/lib/store'
import {
  buildNextWeekPlan,
  buildWeekPlanFromProfile,
  copyWeekPlanFromProfile,
  groupFromFocus,
  listAlternatives,
  tuneByGoal,
} from '@/lib/planEngine'
import { describeChange, diffWeekPlans, summarizePlanDiff } from '@/lib/planDiff'
import { burstAt, celebrateDayDone, celebrateWeekDone } from '@/lib/celebrate'
import { getDemo } from '@/lib/demos'
import ExerciseDemoButton from '@/components/ExerciseDemoButton'
import type {
  ActivityMap,
  CheckMap,
  DayPlan,
  Exercise,
  ExerciseLogMap,
  LoadType,
  Profile,
  WeekFeedback,
  WeekPlan,
  WorkoutSet,
} from '@/types'

interface Props {
  weekPlan: WeekPlan
  setWeekPlan: (v: WeekPlan | ((p: WeekPlan) => WeekPlan)) => void
  checks: CheckMap
  setChecks: (v: CheckMap | ((p: CheckMap) => CheckMap)) => void
  setLogs: ExerciseLogMap
  /** 保留可选属性以兼容历史测试夹具，计划页不再直接写记组 */
  setSetLogs?: (v: ExerciseLogMap | ((p: ExerciseLogMap) => ExerciseLogMap)) => void
  feedbacks: WeekFeedback[]
  onGoFeedback: () => void
  /** 当前用户画像，用于已 onboarded 用户生成下周时走规则引擎 */
  profile?: Profile
  /** 训练活跃度写入（打卡勾选/取消时更新，训练日历数据源） */
  setActivity: (v: ActivityMap | ((p: ActivityMap) => ActivityMap)) => void
  /** 首页 CTA 触发：token 变化时把 focusDayIdx 日卡展开并滚进视口（0 = 不处理） */
  focusToken?: number
  focusDayIdx?: number
  /** 进入专注训练页（#/train/:dayIdx） */
  onStartTrain?: (dayIdx: number) => void
}

/**
 * 把一条记录压缩成摘要：负重 "12.5kg×10 · 3组"，自重 "10 次 · 3组"，时间类 "45 秒 · 3组"。
 * 自重/时间类忽略记录里的 weightKg——动作类型调整前可能按负重录过，展示以当前类型为准。
 */
function summarizeSets(sets: WorkoutSet[], loadType: LoadType = 'weighted'): string {
  const first = sets[0]
  if (!first) return ''
  const r = first.reps != null ? `${first.reps}` : '?'
  const head =
    loadType === 'weighted'
      ? `${first.weightKg != null ? `${first.weightKg}kg` : '自重'}×${r}`
      : `${r} ${loadType === 'timed' ? '秒' : '次'}`
  return `${head} · ${sets.length}组`
}

/** 今天那张日卡的 DOM id：首页「开始今日训练」滚动定位用 */
const dayAnchorId = (di: number) => `fitup-day-${di}`

const DAY_STYLE: Record<string, { label: string; icon: typeof Dumbbell; badge: string }> = {
  strength: {
    label: '力量训练',
    icon: Dumbbell,
    badge: 'bg-orange-500/15 text-orange-700 border-orange-200 dark:text-orange-300 dark:border-orange-500/30',
  },
  sport: {
    label: '运动',
    icon: Trophy,
    badge: 'bg-sky-500/15 text-sky-700 border-sky-200 dark:text-sky-300 dark:border-sky-500/30',
  },
  recovery: {
    label: '主动恢复',
    icon: Leaf,
    badge: 'bg-sky-500/15 text-sky-700 border-sky-200 dark:text-sky-300 dark:border-sky-500/30',
  },
  rest: {
    label: '休息',
    icon: BedDouble,
    badge: 'bg-muted text-muted-foreground border-border',
  },
}

// 防御性兜底：规则引擎若产出未知 type（未来扩展），用 rest 样式兜底而不是崩溃
const FALLBACK_STYLE = DAY_STYLE.rest

interface ReplaceExerciseDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 当前动作名（弹窗标题说明用） */
  exerciseName: string
  /** 同肌群 + 同器械 + 避开伤病的候选（planEngine.listAlternatives 产出） */
  candidates: Exercise[]
  onPick: (replacement: Exercise) => void
}

/** 动作替换弹窗：列出候选平替动作，点选即替换；无候选时给空态说明 */
function ReplaceExerciseDialog({
  open,
  onOpenChange,
  exerciseName,
  candidates,
  onPick,
}: ReplaceExerciseDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto p-0 sm:max-w-sm">
        <DialogHeader className="border-b px-5 py-4 text-left">
          <DialogTitle className="text-base leading-tight">换一个动作</DialogTitle>
          <DialogDescription className="mt-0.5 text-xs">
            「{exerciseName}」的同肌群平替，组数次数按当前周进度换算；替换后该动作的打卡会清空。
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2 px-5 py-4">
          {candidates.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              当前器械与伤病设置下没有可替换的动作。
            </p>
          ) : (
            candidates.map((c) => {
              const demo = getDemo(c.name)
              return (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => {
                    onPick(c)
                    onOpenChange(false)
                  }}
                  className="flex min-h-11 w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors hover:border-primary/50 hover:bg-muted/50"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{c.name}</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {c.sets}
                      {c.note ? ` · ${c.note}` : ''}
                    </span>
                  </span>
                  {demo && (
                    <Badge variant="secondary" className="mt-0.5 shrink-0 text-xs">
                      有示范
                    </Badge>
                  )}
                </button>
              )
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

export default function WeeklyPlan({
  weekPlan,
  setWeekPlan,
  checks,
  setChecks,
  setLogs,
  feedbacks,
  onGoFeedback,
  profile,
  setActivity,
  focusToken,
  focusDayIdx,
  onStartTrain,
}: Props) {
  const [confirmSource, setConfirmSource] = useState<'sunday' | 'advance' | 'early' | null>(null)
  const [confirmingCopy, setConfirmingCopy] = useState(false)

  const todayIdx = (new Date().getDay() + 6) % 7
  // 390（< lg）单开手风琴：默认全折叠（null）
  const [expandedDay, setExpandedDay] = useState<number | null>(null)
  // 1440（>= lg）右栏默认选中日：训练日选今天，休息日选下一次训练日
  const [selectedDay, setSelectedDay] = useState<number>(
    () => defaultExpandedDayIndices(weekPlan.days, todayIdx).at(-1) ?? 0,
  )
  // 记录已被用户手动交互覆盖的 focusToken，避免 render 期强制锁死展开/选中态
  const [handledFocusToken, setHandledFocusToken] = useState<number | null>(null)
  // 明细展开开关：把 adjustmentNote 换成完整说明及「哪个动作、组数怎么变」的可读列表
  const [showDiff, setShowDiff] = useState(false)
  // 动作替换弹窗当前操作的动作位置，null = 关闭
  const [swapPos, setSwapPos] = useState<{ di: number; ei: number } | null>(null)
  const clickPos = useRef<{ x: number; y: number } | null>(null)
  const todayStr = format(new Date(), 'yyyy-MM-dd')
  const weekProgress = calcWeekProgress(weekPlan, checks)
  const weekPct = weekProgress.pct
  const offerAdvance = shouldOfferWeekAdvance(weekPct)

  useEffect(() => {
    if (!confirmSource) return
    const timer = setTimeout(() => setConfirmSource(null), 4000)
    return () => clearTimeout(timer)
  }, [confirmSource])

  useEffect(() => {
    if (!confirmingCopy) return
    const timer = setTimeout(() => setConfirmingCopy(false), 4000)
    return () => clearTimeout(timer)
  }, [confirmingCopy])

  /**
   * 本周计划 vs「同样画像、不带上周反馈」的基准计划。
   * 规则引擎是确定性的，所以可以按需重算基准来反推"反馈到底改了什么"，
   * 不用额外存字段，历史周也能算。第 1 周没有上一周反馈，跳过。
   */
  const planDiff = useMemo(() => {
    if (!profile || weekPlan.week <= 1) return null
    if (!findWeekFeedback(feedbacks, weekPlan.week - 1, weekPlan.cycleId)) return null
    return diffWeekPlans(buildWeekPlanFromProfile(profile, weekPlan.week), weekPlan, {
      ignoreManualEdits: true,
    })
  }, [profile, weekPlan, feedbacks])

  const startDateObj = parseLocalDate(weekPlan.startDate)
  const startLabel = formatLocalDate(weekPlan.startDate, 'M月d日')
  const dateRangeLabel = startDateObj
    ? `${startLabel} – ${format(addDays(startDateObj, 6), 'M月d日')}`
    : startLabel

  const focusDi = focusToken ? (focusDayIdx ?? todayIdx) : null
  const focusOverrideActive =
    !!focusToken && focusDi != null && handledFocusToken !== focusToken
  const visibleExpandedDay = focusOverrideActive ? focusDi : expandedDay
  const visibleSelectedDay = focusOverrideActive ? focusDi : selectedDay

  const handleDaySelect = (di: number) => {
    setSelectedDay(di)
    if (focusOverrideActive && focusToken) {
      setHandledFocusToken(focusToken)
      setExpandedDay(di === focusDi ? null : di)
      return
    }
    setExpandedDay((prev) => (prev === di ? null : di))
  }

  useEffect(() => {
    if (!focusOverrideActive || focusDi == null) return
    const behavior: ScrollBehavior =
      typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        ? 'auto'
        : 'smooth'
    requestAnimationFrame(() => {
      document.getElementById(dayAnchorId(focusDi))?.scrollIntoView?.({ behavior, block: 'start' })
    })
  }, [focusOverrideActive, focusDi, focusToken])

  // 动作替换：槽位就地更新（随 weekPlan 云同步、多端可见）。
  // 清除该槽位本周打卡——动作变了旧打卡不再成立；若原本已勾选，
  // 同步扣减当日活跃度保持训练日历一致。
  const handleReplace = (di: number, ei: number, replacement: Exercise) => {
    const key = `${weekPlan.week}:${di}:${ei}`
    const hadCheck = checks[key] === true
    setWeekPlan((prev) => ({
      ...prev,
      days: prev.days.map((d, i) =>
        i === di
          ? { ...d, exercises: d.exercises.map((e, j) => (j === ei ? replacement : e)) }
          : d,
      ),
    }))
    setChecks((prev) => {
      if (!(key in prev)) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
    if (hadCheck) setActivity((prev) => bumpActivity(prev, todayStr, -1))
    toast.success(`已替换为「${replacement.name}」`)
  }

  // 今日训练顺延到下一个休息日：交换两天后清理两天的勾选并同步扣减今日活跃度，
  // 避免原日期的完成状态与训练日历计数错位。
  const rescheduleToday = (di: number) => {
    const result = rescheduleTrainingDay(weekPlan, di)
    if (!result) {
      toast.error('本周已无可用休息日（周日建议保持休息复盘）')
      return
    }
    const checkedTodayCount =
      weekPlan.days[di]?.exercises.filter((_, ei) => checks[`${weekPlan.week}:${di}:${ei}`]).length ?? 0
    setWeekPlan(result.plan)
    if (focusToken) setHandledFocusToken(focusToken)
    setExpandedDay(result.targetIdx)
    setSelectedDay(result.targetIdx)
    setChecks((prev) => clearChecksForDays(prev, weekPlan.week, [di, result.targetIdx]))
    if (checkedTodayCount > 0) {
      setActivity((prev) => bumpActivity(prev, todayStr, -checkedTodayCount))
    }
    toast.success(`已将今日训练顺延至${result.plan.days[result.targetIdx].day}`)
  }

  const toggle = (di: number, ei: number) => {
    const key = `${weekPlan.week}:${di}:${ei}`
    const willCheck = !checks[key]
    setChecks((prev) => {
      if (!willCheck) {
        if (!(key in prev)) return prev
        const next = { ...prev }
        delete next[key]
        return next
      }
      return { ...prev, [key]: true }
    })
    // 同步累计每日活跃度（训练日历数据源）：休息日放松提示不计入训练日历
    const day = weekPlan.days[di]
    if (day?.type !== 'rest') {
      setActivity((prev) => bumpActivity(prev, todayStr, willCheck ? 1 : -1))
    }
    if (!willCheck) return
    const dayAllDone = day.exercises.every((_, i) => i === ei || checks[`${weekPlan.week}:${di}:${i}`])
    if (dayAllDone) {
      celebrateDayDone()
      toast.success(`🎉 ${day.day}全部完成，干得漂亮！`)
    } else if (clickPos.current) {
      burstAt(clickPos.current.x, clickPos.current.y)
    }
  }

  const nextWeek = (source: 'sunday' | 'advance' | 'early') => {
    if (confirmSource !== source) {
      setConfirmSource(source)
      setConfirmingCopy(false)
      return
    }
    const lastFb = findWeekFeedback(feedbacks, weekPlan.week, weekPlan.cycleId)
    const next = buildNextWeekPlan(profile, weekPlan, lastFb)
    setWeekPlan(next)
    setChecks((prev) => pruneChecksBeforeWeek(prev, next.week))
    setExpandedDay(null)
    setSelectedDay(defaultExpandedDayIndices(next.days, todayIdx).at(-1) ?? 0)
    setConfirmSource(null)
    setConfirmingCopy(false)
    celebrateWeekDone()
    toast.success(`🚀 第 ${weekPlan.week} 周完成！新计划已生成，继续加油！`)
  }

  const copyLast = () => {
    if (!confirmingCopy) {
      setConfirmingCopy(true)
      setConfirmSource(null)
      return
    }
    const next = copyWeekPlanFromProfile(weekPlan)
    setWeekPlan(next)
    setChecks((prev) => pruneChecksBeforeWeek(prev, next.week))
    setExpandedDay(null)
    setSelectedDay(defaultExpandedDayIndices(next.days, todayIdx).at(-1) ?? 0)
    setConfirmingCopy(false)
    setConfirmSource(null)
    celebrateWeekDone()
    toast.success(`📋 已沿用本周计划，生成第 ${weekPlan.week + 1} 周计划！`)
  }

  // 周日且计划仍是本周时，提醒填反馈并生成下周计划；第 1 周零打卡的周末新用户暂不打扰
  const showSundayReminder =
    new Date().getDay() === 0 &&
    weekPlan.startDate === currentMonday() &&
    (weekPlan.week > 1 || weekProgress.done > 0)

  const hasDiff = !!(planDiff && planDiff.changes.length > 0)
  const noteHeadline = hasDiff
    ? `${summarizePlanDiff(planDiff)}（依据第 ${weekPlan.week - 1} 周反馈）`
    : weekPlan.adjustmentNote

  const renderDayDetail = (day: DayPlan, di: number, showHeader: boolean) => {
    const style = DAY_STYLE[day.type] ?? FALLBACK_STYLE
    const Icon = style.icon
    const doneCount = day.exercises.filter((_, ei) => checks[`${weekPlan.week}:${di}:${ei}`]).length
    const allDone = doneCount === day.exercises.length && day.exercises.length > 0
    const isToday = di === todayIdx
    const isSkipped = !!weekPlan.skippedDays?.[String(di)]
    const isTrainDay = day.type !== 'rest' && day.exercises.length > 0
    const canReschedule = isToday && day.type !== 'rest' && !isSkipped

    return (
      <div className="space-y-3">
        {showHeader && (
          <div className="flex items-center justify-between gap-3 border-b pb-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${style.badge}`}>
                <Icon className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-semibold">{day.day}</span>
                  <span className="text-xs text-muted-foreground">{style.label}</span>
                  {isToday && (
                    <Badge variant="secondary" className="text-xs">
                      今天
                    </Badge>
                  )}
                </div>
                <p className="truncate text-xs text-muted-foreground">{day.focus}</p>
              </div>
            </div>
            <Badge
              variant="outline"
              className={
                allDone
                  ? 'shrink-0 border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 tabular-nums'
                  : 'shrink-0 tabular-nums'
              }
            >
              {isSkipped ? '已顺延' : allDone ? '✓ 完成' : `${doneCount}/${day.exercises.length}`}
            </Badge>
          </div>
        )}

        {(isTrainDay || canReschedule) && (
          <div className="flex flex-wrap items-center gap-2">
            {isTrainDay && (
              <Button
                type="button"
                variant="default"
                className="min-h-10 flex-1 sm:flex-none"
                onClick={() => onStartTrain?.(di)}
              >
                进入训练
              </Button>
            )}
            {canReschedule && (
              <Button
                type="button"
                variant="outline"
                className="min-h-10"
                aria-label="顺延今日训练"
                onClick={() => rescheduleToday(di)}
              >
                <ArrowRightLeft className="h-4 w-4" />
                顺延今日训练
              </Button>
            )}
          </div>
        )}

        <div className="space-y-2">
          {day.exercises.map((ex, ei) => {
            const checked = !!checks[`${weekPlan.week}:${di}:${ei}`]
            const demo = getDemo(ex.name)
            const target = parseSetTarget(ex.sets)
            const todayRec = target ? getLogForDate(setLogs, ex.name, todayStr) : undefined
            const lastRec = target ? getLastLogBefore(setLogs, ex.name, todayStr) : undefined
            const loadType = target ? inferLoadType(ex) : null
            const summaryText = target
              ? todayRec
                ? `本次：${summarizeSets(todayRec.sets, loadType ?? 'bodyweight')}`
                : lastRec
                  ? `上次：${summarizeSets(lastRec.sets, loadType ?? 'bodyweight')}`
                  : null
              : null

            return (
              <div
                key={ei}
                className={`rounded-xl border p-2.5 transition-colors ${
                  checked
                    ? 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-500/30 dark:bg-emerald-500/10'
                    : 'bg-card hover:bg-muted/40'
                }`}
              >
                <div className="flex items-center gap-2">
                  <label
                    className="flex min-h-10 flex-1 cursor-pointer items-center gap-3"
                    onClickCapture={(e) => {
                      clickPos.current = { x: e.clientX, y: e.clientY }
                    }}
                  >
                    <Checkbox
                      checked={checked}
                      onCheckedChange={() => toggle(di, ei)}
                    />
                    <span className="min-w-0 flex-1">
                      <span className={`block text-sm ${checked ? 'text-muted-foreground line-through' : ''}`}>
                        {ex.name}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {ex.sets}
                        {ex.note ? ` · ${ex.note}` : ''}
                      </span>
                    </span>
                  </label>
                  {demo && <ExerciseDemoButton exerciseName={ex.name} demo={demo} />}
                  {target && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      onClick={() => setSwapPos({ di, ei })}
                      title="换一个动作"
                      aria-label={`为${ex.name}更换动作`}
                      className="h-10 w-10 shrink-0 text-muted-foreground hover:text-foreground"
                    >
                      <ArrowLeftRight className="h-4 w-4" />
                    </Button>
                  )}
                </div>
                {summaryText && (
                  <p className="mt-1 pl-7 text-xs text-muted-foreground tabular-nums">
                    {summaryText}
                  </p>
                )}
              </div>
            )
          })}
        </div>

        {day.tip && (
          <p className="rounded-xl bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
            💡 {day.tip}
          </p>
        )}
      </div>
    )
  }

  const nextWeekSection = (
    <Card
      data-testid="next-week-section"
      className="rounded-2xl border bg-card py-0 shadow-sm"
    >
      <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 items-start gap-2.5 text-sm">
          {showSundayReminder && (
            <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          )}
          <div className="min-w-0 space-y-0.5">
            <p className="font-medium text-foreground">
              {showSundayReminder
                ? '今天是周日，本周即将结束，记得填写每周反馈并生成下周计划。'
                : offerAdvance
                  ? `本周完成度 ${weekPct}%，可以生成第 ${weekPlan.week + 1} 周计划`
                  : `本周进度 ${weekPct}% · 完成一半后再生成下周`}
            </p>
            {!offerAdvance && (
              <p className="text-xs text-muted-foreground">
                本周剩余的课会被替换。
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {showSundayReminder && (
            <Button
              type="button"
              variant="outline"
              onClick={onGoFeedback}
              className="min-h-10"
            >
              去填反馈
            </Button>
          )}
          {offerAdvance && (
            <Button
              type="button"
              variant={confirmingCopy ? 'secondary' : 'outline'}
              onClick={copyLast}
              className="min-h-10"
            >
              <Copy className="h-4 w-4" />
              {confirmingCopy ? '再点一次确认沿用' : '沿用本周计划'}
            </Button>
          )}
          {showSundayReminder ? (
            <Button
              type="button"
              variant={confirmSource === 'sunday' ? 'secondary' : 'outline'}
              onClick={() => nextWeek('sunday')}
              className="min-h-10"
            >
              {confirmSource === 'sunday' ? '再点一次确认' : '生成下周计划'}
            </Button>
          ) : offerAdvance ? (
            <Button
              type="button"
              variant={confirmSource === 'advance' ? 'secondary' : 'outline'}
              onClick={() => nextWeek('advance')}
              className="min-h-10"
            >
              <ArrowRightCircle className="h-4 w-4" />
              {confirmSource === 'advance' ? '再点一次确认进入下一周' : '完成本周，生成下周计划'}
            </Button>
          ) : (
            <Button
              type="button"
              variant={confirmSource === 'early' ? 'secondary' : 'outline'}
              onClick={() => nextWeek('early')}
              className="min-h-10"
            >
              {confirmSource === 'early' ? '再点确认' : '提前进入下周'}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  )

  const selectedDayPlan = weekPlan.days[visibleSelectedDay] ?? weekPlan.days[0]

  return (
    <div className="space-y-4">
      {/* 顶部概览（一行）+ 单行调整说明 */}
      <Card className="rounded-2xl border bg-card py-0 shadow-sm">
        <CardContent className="space-y-2 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="font-semibold">第 {weekPlan.week} 周</span>
              <span className="text-xs text-muted-foreground">{dateRangeLabel}</span>
            </div>
            <span className="text-xs font-medium text-muted-foreground tabular-nums">
              完成度 {weekPct}%（{weekProgress.done}/{weekProgress.total}）
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 border-t pt-2">
            <p
              className={
                showDiff
                  ? 'min-w-0 flex-1 text-xs text-muted-foreground'
                  : 'min-w-0 flex-1 truncate text-xs text-muted-foreground'
              }
            >
              {noteHeadline}
            </p>
            {(hasDiff || weekPlan.adjustmentNote) && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowDiff((v) => !v)}
                className="min-h-10 shrink-0 px-2.5 text-xs"
              >
                {hasDiff
                  ? showDiff
                    ? '收起明细'
                    : `展开明细（${planDiff.changes.length} 处）`
                  : showDiff
                    ? '收起说明'
                    : '展开说明'}
              </Button>
            )}
          </div>

          {showDiff && hasDiff && planDiff && (
            <div className="space-y-1.5 border-t pt-2 text-xs text-muted-foreground">
              <p>{weekPlan.adjustmentNote}</p>
              <ul className="space-y-1">
                {planDiff.changes.slice(0, 8).map((c, i) => (
                  <li key={`${c.day}-${c.name}-${i}`} className="flex items-baseline justify-between gap-3">
                    <span className="truncate">
                      {c.day} · {c.name}
                    </span>
                    <span className="shrink-0 tabular-nums">{describeChange(c)}</span>
                  </li>
                ))}
                {planDiff.changes.length > 8 && (
                  <li>…另有 {planDiff.changes.length - 8} 处（同一天多个动作一起调整）</li>
                )}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>

      {showSundayReminder && nextWeekSection}

      {/* 390 单列手风琴 / 1440 左 5/12 列表 + 右 7/12 详情 */}
      <div className="lg:grid lg:grid-cols-12 lg:items-start lg:gap-6">
        <div className="space-y-2 lg:col-span-5">
          {weekPlan.days.map((day, di) => {
            const style = DAY_STYLE[day.type] ?? FALLBACK_STYLE
            const Icon = style.icon
            const doneCount = day.exercises.filter(
              (_, ei) => checks[`${weekPlan.week}:${di}:${ei}`],
            ).length
            const allDone = doneCount === day.exercises.length && day.exercises.length > 0
            const isToday = di === todayIdx
            const isSkipped = !!weekPlan.skippedDays?.[String(di)]
            const open = visibleExpandedDay === di
            const selected = visibleSelectedDay === di

            return (
              <Card
                key={day.day}
                id={dayAnchorId(di)}
                className={`overflow-hidden rounded-2xl border bg-card py-0 shadow-sm transition-colors ${
                  selected ? 'lg:border-primary/60' : ''
                } scroll-mt-24`}
              >
                <button
                  type="button"
                  onClick={() => handleDaySelect(di)}
                  aria-expanded={open}
                  aria-controls={`day-body-${di}`}
                  className="flex min-h-11 w-full items-center gap-2.5 px-3.5 py-2 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${style.badge}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold">{day.day}</span>
                      <span className="text-xs text-muted-foreground">{style.label}</span>
                      {isToday && (
                        <Badge variant="secondary" className="text-xs">
                          今天
                        </Badge>
                      )}
                    </div>
                    <p className="truncate text-xs text-muted-foreground">{day.focus}</p>
                  </div>
                  <Badge
                    variant="outline"
                    className={
                      allDone
                        ? 'shrink-0 border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 tabular-nums'
                        : 'shrink-0 tabular-nums'
                    }
                  >
                    {isSkipped ? '已顺延' : allDone ? '✓ 完成' : `${doneCount}/${day.exercises.length}`}
                  </Badge>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform lg:hidden ${
                      open ? '' : '-rotate-90'
                    }`}
                    aria-hidden
                  />
                </button>

                {open && (
                  <CardContent id={`day-body-${di}`} className="border-t p-3 lg:hidden">
                    {renderDayDetail(day, di, false)}
                  </CardContent>
                )}
              </Card>
            )
          })}
        </div>

        <div className="hidden lg:col-span-7 lg:block" data-testid="desktop-day-detail">
          {selectedDayPlan && (
            <Card className="rounded-2xl border bg-card py-0 shadow-sm">
              <CardContent className="p-4">
                {renderDayDetail(selectedDayPlan, visibleSelectedDay, true)}
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {!showSundayReminder && nextWeekSection}

      {/* 动作替换弹窗：单实例渲染 */}
      {swapPos &&
        (() => {
          const day = weekPlan.days[swapPos.di]
          const ex = day?.exercises[swapPos.ei]
          // 仅力量训练日可换：rest/sport 日的 focus 反查不到肌群，自然不渲染
          const group = ex && day.type === 'strength' ? groupFromFocus(day.focus) : undefined
          if (!ex || !group) return null
          const candidates = listAlternatives({
            group,
            equipment: profile?.equipment ?? 'none',
            experience: profile?.experience ?? 'beginner',
            week: weekPlan.week,
            difficulty:
              weekPlan.week > 1
                ? findWeekFeedback(feedbacks, weekPlan.week - 1, weekPlan.cycleId)?.difficulty
                : undefined,
            tuning: tuneByGoal(profile?.weightGoal ?? 'gain'),
            injuries: profile?.injuries,
            excludeName: ex.name,
            excludeNames: day.exercises.map((e) => e.name),
          })
          return (
            <ReplaceExerciseDialog
              open
              onOpenChange={(o) => {
                if (!o) setSwapPos(null)
              }}
              exerciseName={ex.name}
              candidates={candidates}
              onPick={(replacement) => handleReplace(swapPos.di, swapPos.ei, replacement)}
            />
          )
        })()}
    </div>
  )
}
