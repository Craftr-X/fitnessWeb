import { useEffect, useMemo, useRef, useState } from 'react'
import { format } from 'date-fns'
import { toast } from 'sonner'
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
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import ExerciseDemoButton from '@/components/ExerciseDemoButton'
import ReplaceExerciseDialog from '@/components/ReplaceExerciseDialog'
import SetLogMiniTrend from '@/components/SetLogMiniTrend'
import { celebrateDayDone } from '@/lib/celebrate'
import { getDemo } from '@/lib/demos'
import { shouldHoldProgression, suggestLoad } from '@/lib/loadSuggestion'
import { buildExerciseCandidates, replaceExercise } from '@/lib/planEdit'
import { groupFromFocus } from '@/lib/planEngine'
import { allTimeMaxWeight, recentMaxWeightPoints } from '@/lib/setLogTrend'
import { bumpActivity, exerciseWeekStats, getLastLogBefore, getLogForDate } from '@/lib/store'
import {
  appendSet,
  buildWorkoutSteps,
  checkKey,
  initialStepIndex,
  isSessionPr,
  markChecked,
  nextOpenStepIndex,
  prefillSet,
  removeSetAt,
  restSeconds,
  summarizeWorkout,
  updateSetAt,
  validateSet,
  type WorkoutStep,
} from '@/lib/workout'
import type {
  ActivityMap,
  CheckMap,
  Exercise,
  ExerciseLogMap,
  LoadType,
  Profile,
  WeekFeedback,
  WeekPlan,
  WorkoutSet,
} from '@/types'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  Check,
  ChevronDown,
  History,
  Pencil,
  Plus,
  SkipForward,
  Trash2,
  Trophy,
} from 'lucide-react'

interface Props {
  weekPlan: WeekPlan
  setWeekPlan?: (v: WeekPlan | ((p: WeekPlan) => WeekPlan)) => void
  dayIdx: number
  checks: CheckMap
  setChecks: (v: CheckMap | ((p: CheckMap) => CheckMap)) => void
  setLogs: ExerciseLogMap
  setSetLogs: (v: ExerciseLogMap | ((p: ExerciseLogMap) => ExerciseLogMap)) => void
  setActivity: (v: ActivityMap | ((p: ActivityMap) => ActivityMap)) => void
  /** 历史周反馈；用于判定「上周偏累，暂缓加重」，缺省视为无反馈 */
  feedbacks?: WeekFeedback[]
  profile: Profile
  onRestStart?: (seconds?: number) => void
  onRestStop?: () => void
  onExit: () => void
}

function formatSetText(set: WorkoutSet, loadType: LoadType): string {
  const r = set.reps ?? 0
  if (loadType === 'weighted') return `${set.weightKg ?? 0} kg × ${r} 次`
  return `${r} ${loadType === 'timed' ? '秒' : '次'}`
}

function formatLastSummary(sets: WorkoutSet[], loadType: LoadType): string {
  const first = sets[0]
  if (!first) return ''
  const r = first.reps != null ? `${first.reps}` : '?'
  const head =
    loadType === 'weighted'
      ? `${first.weightKg != null ? `${first.weightKg}kg` : '自重'}×${r}`
      : `${r} ${loadType === 'timed' ? '秒' : '次'}`
  return `${head} · ${sets.length}组`
}

function parseNum(raw: string): number | null {
  const trimmed = raw.trim()
  if (trimmed === '') return null
  const n = Number(trimmed)
  return Number.isFinite(n) ? n : null
}

function buildSetFromDraft(wRaw: string, rRaw: string, loadType: LoadType): WorkoutSet {
  const parsedR = parseNum(rRaw)
  return {
    weightKg: loadType === 'weighted' ? parseNum(wRaw) : null,
    reps: parsedR == null ? null : Math.round(parsedR),
  }
}

function StepListPanel({
  steps,
  activeIdx,
  onSelect,
}: {
  steps: WorkoutStep[]
  activeIdx: number
  onSelect: (index: number) => void
}) {
  return (
    <Card className="bg-card">
      <CardContent className="space-y-1.5 p-3">
        <p className="px-1 pb-1 text-xs font-medium text-muted-foreground">本课动作（{steps.length}）</p>
        {steps.map((s) => {
          const isCurrent = s.index === activeIdx
          return (
            <button
              key={s.index}
              type="button"
              onClick={() => onSelect(s.index)}
              className={`flex min-h-11 w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                isCurrent
                  ? 'border-primary bg-primary/10 text-foreground'
                  : s.checked
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-foreground'
                    : 'border-border bg-card text-foreground hover:bg-muted/50'
              }`}
            >
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                  s.checked
                    ? 'bg-emerald-600 text-white'
                    : isCurrent
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-muted-foreground'
                }`}
              >
                {s.checked ? <Check className="h-3.5 w-3.5" aria-hidden /> : s.index + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{s.exercise.name}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {s.kind === 'sets' && s.target
                    ? `${s.loggedSets.length}/${s.target.count} 组`
                    : s.exercise.sets}
                </span>
              </span>
            </button>
          )
        })}
      </CardContent>
    </Card>
  )
}

export default function TrainSession({
  weekPlan,
  setWeekPlan,
  dayIdx,
  checks,
  setChecks,
  setLogs,
  setSetLogs,
  setActivity,
  feedbacks = [],
  profile,
  onRestStart,
  onRestStop,
  onExit,
}: Props) {
  // 进入训练页时固定当天日期，跨零点不拆成两天
  const [sessionDate] = useState(() => format(new Date(), 'yyyy-MM-dd'))
  const steps = useMemo(
    () => buildWorkoutSteps(weekPlan, dayIdx, checks, setLogs, sessionDate),
    [weekPlan, dayIdx, checks, setLogs, sessionDate],
  )
  const dayPlan = weekPlan.days[dayIdx]
  const isFutureWeek = weekPlan.startDate > sessionDate

  const [activeIdx, setActiveIdx] = useState<number>(() => initialStepIndex(steps) ?? 0)
  const [showSummary, setShowSummary] = useState<boolean>(() => initialStepIndex(steps) === null)
  const prevSummaryRef = useRef(false)
  useEffect(() => {
    if (showSummary && !prevSummaryRef.current) {
      onRestStop?.()
    }
    prevSummaryRef.current = showSummary
  }, [showSummary, onRestStop])
  const [extraTargets, setExtraTargets] = useState<Record<number, number>>({})
  const [addingExtra, setAddingExtra] = useState<Record<number, boolean>>({})
  const [showHistory, setShowHistory] = useState(false)
  const [confirmEarlyEnd, setConfirmEarlyEnd] = useState(false)
  const [deleteSetIdx, setDeleteSetIdx] = useState<number | null>(null)
  const [swapOpen, setSwapOpen] = useState(false)
  const [editing, setEditing] = useState<{
    stepIdx: number
    setIdx: number
    w: string
    r: string
  } | null>(null)
  const [draft, setDraft] = useState<{ key: string; w: string; r: string } | null>(null)

  const step = steps[activeIdx] ?? steps[0]
  const doneCount = steps.filter((s) => s.checked).length
  const totalCount = steps.length
  const allDone = totalCount > 0 && doneCount === totalCount
  const hasAnyLoggedSets = steps.some((s) => s.loggedSets.length > 0)

  const summary = useMemo(
    () => summarizeWorkout(steps, setLogs, sessionDate),
    [steps, setLogs, sessionDate],
  )

  if (!dayPlan || !step) {
    return null
  }

  const loadType = step.loadType ?? 'bodyweight'
  const setIndex = step.loggedSets.length
  const setNumber = setIndex + 1
  const draftKey = `${step.index}:${setIndex}`
  const lastRec =
    step.kind === 'sets' ? getLastLogBefore(setLogs, step.exercise.name, sessionDate) : undefined
  const records = setLogs[step.exercise.name] ?? []
  const suggestion =
    step.kind === 'sets' && step.loadType === 'weighted'
      ? suggestLoad({
          records,
          target: step.target,
          loadType: step.loadType,
          today: sessionDate,
          holdBack: shouldHoldProgression(feedbacks, weekPlan),
        })
      : null
  const prefill =
    step.kind === 'sets' && step.loadType
      ? prefillSet(setLogs, step.exercise.name, sessionDate, step.loadType, setIndex, suggestion)
      : { weightKg: null, reps: null }
  const currentW =
    draft?.key === draftKey ? draft.w : prefill.weightKg != null ? String(prefill.weightKg) : ''
  const currentR =
    draft?.key === draftKey ? draft.r : prefill.reps != null ? String(prefill.reps) : ''

  const effectiveTarget = (step.target?.count ?? 0) + (extraTargets[step.index] ?? 0)
  const showCurrentSetForm =
    step.kind === 'sets' && (!step.checked || !!addingExtra[step.index])
  const statsStartDate = isFutureWeek ? sessionDate : weekPlan.startDate
  const weekRecords = records.filter((r) => r.date >= statsStartDate)
  const trendPoints =
    loadType === 'weighted' ? recentMaxWeightPoints(records, sessionDate, 5) : []
  const allTimeMax = loadType === 'weighted' ? allTimeMaxWeight(records) : 0
  const stats = exerciseWeekStats(weekRecords)
  const demo = getDemo(step.exercise.name)

  const updateCurrentDraft = (patch: Partial<{ w: string; r: string }>) => {
    setDraft({
      key: draftKey,
      w: patch.w ?? currentW,
      r: patch.r ?? currentR,
    })
  }

  const selectStep = (idx: number) => {
    setActiveIdx(idx)
    setEditing(null)
    setShowHistory(false)
  }

  const advanceAfterCheck = (nextChecks: CheckMap) => {
    const nextSteps = buildWorkoutSteps(weekPlan, dayIdx, nextChecks, setLogs, sessionDate)
    if (nextSteps.length > 0 && nextSteps.every((s) => s.checked)) {
      celebrateDayDone()
      setShowSummary(true)
      return
    }
    const nextIdx = nextOpenStepIndex(nextSteps, step.index)
    if (nextIdx !== null) {
      selectStep(nextIdx)
    }
  }

  const handleCompleteSet = () => {
    if (!step.target || !step.loadType) return
    const nextSet = buildSetFromDraft(currentW, currentR, step.loadType)
    const err = validateSet(nextSet, step.loadType)
    if (err) {
      toast.error(err, { id: 'train-validation' })
      return
    }

    const prevRecords = setLogs[step.exercise.name] ?? []
    const hitPr =
      step.loadType === 'weighted' && isSessionPr(prevRecords, sessionDate, nextSet.weightKg)
    const nextLogs = appendSet(
      setLogs,
      step.exercise.name,
      sessionDate,
      weekPlan.week,
      nextSet,
      step.loadType,
    )
    const newSetCount = step.loggedSets.length + 1
    const wasChecked = step.checked
    const key = checkKey(weekPlan.week, dayIdx, step.index)

    setSetLogs(nextLogs)
    setDraft(null)

    if (hitPr) {
      toast.success('新纪录 🎉 刷新个人最好重量')
    }

    if (wasChecked) {
      setAddingExtra((prev) => ({ ...prev, [step.index]: false }))
      toast.success(`已记录第 ${setNumber} 组`)
      return
    }

    if (newSetCount >= effectiveTarget) {
      const checkRes = markChecked(checks, key)
      if (checkRes.changed) {
        setChecks(checkRes.checks)
        setActivity((prev) => bumpActivity(prev, sessionDate, 1))
      }
      const nextSteps = buildWorkoutSteps(weekPlan, dayIdx, checkRes.checks, nextLogs, sessionDate)
      if (nextSteps.length > 0 && nextSteps.every((s) => s.checked)) {
        celebrateDayDone()
        setShowSummary(true)
        return
      }
      const nextIdx = nextOpenStepIndex(nextSteps, step.index)
      if (nextIdx !== null) selectStep(nextIdx)
      return
    }

    onRestStart?.(restSeconds(profile.weightGoal))
  }

  const handleCompleteSingle = () => {
    const key = checkKey(weekPlan.week, dayIdx, step.index)
    const checkRes = markChecked(checks, key)
    if (checkRes.changed) {
      setChecks(checkRes.checks)
      setActivity((prev) => bumpActivity(prev, sessionDate, 1))
    }
    advanceAfterCheck(checkRes.checks)
  }

  const handleSkip = () => {
    const nextIdx = nextOpenStepIndex(steps, step.index)
    if (nextIdx === null) {
      setConfirmEarlyEnd(true)
      return
    }
    selectStep(nextIdx)
  }

  const handleAddExtraSet = () => {
    if (step.checked) {
      setAddingExtra((prev) => ({ ...prev, [step.index]: true }))
      return
    }
    setExtraTargets((prev) => ({ ...prev, [step.index]: (prev[step.index] ?? 0) + 1 }))
    toast.info(`目标组数已调整为 ${effectiveTarget + 1} 组`)
  }

  const handleSaveEdit = (setIdx: number) => {
    if (!editing || editing.stepIdx !== step.index || editing.setIdx !== setIdx || !step.loadType) {
      return
    }
    const nextSet = buildSetFromDraft(editing.w, editing.r, step.loadType)
    const err = validateSet(nextSet, step.loadType)
    if (err) {
      toast.error(err, { id: 'train-validation' })
      return
    }
    const prevRecords = setLogs[step.exercise.name] ?? []
    const hitPr =
      step.loadType === 'weighted' && isSessionPr(prevRecords, sessionDate, nextSet.weightKg)
    setSetLogs((prev) =>
      updateSetAt(prev, step.exercise.name, sessionDate, setIdx, nextSet, step.loadType!),
    )
    setEditing(null)
    if (hitPr) {
      toast.success('新纪录 🎉 刷新个人最好重量')
    }
  }

  const handleConfirmDeleteSet = () => {
    if (deleteSetIdx === null) return
    const idx = deleteSetIdx
    setSetLogs((prev) => removeSetAt(prev, step.exercise.name, sessionDate, idx))
    setDeleteSetIdx(null)
    setEditing(null)
  }

  const repsLabel = loadType === 'timed' ? '秒数' : '次数'
  const repsUnit = loadType === 'timed' ? '秒' : '次'
  const prCount = summary.exercises.filter((e) => e.isPr).length

  if (showSummary) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 pb-28">
        <div className="flex items-center justify-between gap-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onExit}
            className="min-h-11 px-2"
            aria-label="退出训练"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>退出</span>
          </Button>
          <p className="min-w-0 flex-1 truncate text-center text-sm font-semibold">
            {dayPlan.day} · {dayPlan.focus}
          </p>
          <Badge variant="secondary" className="shrink-0 tabular-nums">
            {doneCount}/{totalCount}
          </Badge>
        </div>

        {isFutureWeek && (
          <div
            role="note"
            className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>这是下周的课，记录会算在今天</span>
          </div>
        )}

        <Card className="bg-card">
          <CardContent className="space-y-4 p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold">{allDone ? '今日训练完成' : '本次训练小结'}</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {sessionDate} · {allDone ? '全部项目已打卡' : '已记录组数已自动保存'}
                </p>
              </div>
              {allDone && (
                <Badge className="border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                  全部完成
                </Badge>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border bg-card p-3 text-center">
                <div className="text-xl font-bold tabular-nums">
                  {summary.doneCount}/{summary.totalCount}
                </div>
                <div className="text-xs text-muted-foreground">完成动作</div>
              </div>
              <div className="rounded-xl border bg-card p-3 text-center">
                <div className="text-xl font-bold tabular-nums">{summary.setCount}</div>
                <div className="text-xs text-muted-foreground">总组数</div>
              </div>
              <div className="rounded-xl border bg-card p-3 text-center">
                <div className="text-xl font-bold tabular-nums">
                  {summary.volumeKg.toLocaleString()} kg
                </div>
                <div className="text-xs text-muted-foreground">总容量</div>
              </div>
              <div className="rounded-xl border bg-card p-3 text-center">
                <div className="text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
                  {prCount}
                </div>
                <div className="text-xs text-muted-foreground">新纪录</div>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card">
          <CardContent className="space-y-3 p-5">
            <h3 className="text-sm font-semibold">记组对比</h3>
            {summary.exercises.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">本次没有记录组数。</p>
            ) : (
              <div className="space-y-2.5">
                {summary.exercises.map((ex) => {
                  const unit =
                    ex.loadType === 'weighted' ? 'kg' : ex.loadType === 'timed' ? '秒' : '次'
                  const diff = ex.previousBest != null ? ex.best - ex.previousBest : null
                  return (
                    <div key={ex.name} className="rounded-xl border bg-card p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{ex.name}</span>
                        <div className="flex items-center gap-1.5">
                          {ex.isPr && (
                            <Badge className="border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300">
                              <Trophy className="mr-1 h-3 w-3" />
                              新纪录
                            </Badge>
                          )}
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {formatLastSummary(ex.sets, ex.loadType)}
                          </span>
                        </div>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                        {ex.previousBest != null && diff != null
                          ? `最佳 ${ex.best} ${unit}（上次 ${ex.previousBest} ${unit}，${diff >= 0 ? '+' : ''}${Number(diff.toFixed(2))} ${unit}）`
                          : `最佳 ${ex.best} ${unit} · 首次记录`}
                      </p>
                    </div>
                  )
                })}
              </div>
            )}

            <Button
              type="button"
              variant="outline"
              onClick={() => setShowSummary(false)}
              className="min-h-11 w-full"
            >
              返回修改
            </Button>
          </CardContent>
        </Card>

        <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
          <div className="mx-auto max-w-2xl">
            <Button type="button" onClick={onExit} className="min-h-12 w-full text-base font-semibold">
              回到今日
            </Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4 pb-32">
      {/* 顶部栏：退出、课名、进度 */}
      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onExit}
          className="min-h-11 px-2"
          aria-label="退出训练"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>退出</span>
        </Button>
        <p className="min-w-0 flex-1 truncate text-center text-sm font-semibold">
          {dayPlan.day} · {dayPlan.focus}
        </p>
        <Badge variant="secondary" className="shrink-0 tabular-nums">
          {doneCount}/{totalCount}
        </Badge>
      </div>

      {isFutureWeek && (
        <div
          role="note"
          className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>这是下周的课，记录会算在今天</span>
        </div>
      )}

      <div className="lg:grid lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start lg:gap-6">
        {/* 1440 桌面端：左侧 320px 吸顶动作列表 */}
        <aside className="hidden lg:sticky lg:top-6 lg:block">
          <StepListPanel steps={steps} activeIdx={step.index} onSelect={selectStep} />
        </aside>

        {/* 右侧主体（最宽 640px） */}
        <div className="w-full max-w-[640px] space-y-4">
          <Card className="bg-card">
            <CardContent className="space-y-4 p-4 sm:p-5">
              {/* 动作标题、目标与示范 */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium text-primary tabular-nums">
                      第 {step.index + 1}/{totalCount} 项
                    </span>
                    {step.checked && (
                      <Badge className="border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                        已完成
                      </Badge>
                    )}
                  </div>
                  <h2 className="mt-1 text-xl font-bold leading-snug">{step.exercise.name}</h2>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {step.kind === 'sets' && step.target
                      ? `目标 ${effectiveTarget} 组${step.target.repsHint ? ` × ${step.target.repsHint}` : ''}`
                      : step.exercise.sets}
                    {step.exercise.note ? ` · ${step.exercise.note}` : ''}
                  </p>
                </div>
                {demo && <ExerciseDemoButton exerciseName={step.exercise.name} demo={demo} />}
              </div>

              {/* 今天的重量建议 / 无历史选重提示：普通文字，紧贴目标行之下 */}
              {step.kind === 'sets' && loadType === 'weighted' && (
                suggestion ? (
                  <div className="space-y-0.5 text-xs leading-relaxed text-muted-foreground">
                    <p>
                      建议 {suggestion.weightKg} kg · {suggestion.reason}
                    </p>
                    {(suggestion.action === 'increase' || suggestion.action === 'decrease') && (
                      <p>没有这个重量就用最近的一档</p>
                    )}
                  </div>
                ) : (
                  !lastRec &&
                  step.loggedSets.length === 0 && (
                    <p className="text-xs text-muted-foreground">
                      选一个能标准做完、还剩 2–3 次余力的重量
                    </p>
                  )
                )
              )}

              {/* 上次成绩 */}
              {step.kind === 'sets' && lastRec && (
                <p className="flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                  <History className="h-3.5 w-3.5 shrink-0" />
                  <span>上次：{formatLastSummary(lastRec.sets, loadType)}</span>
                </p>
              )}

              {/* 已完成的组列表 */}
              {step.kind === 'sets' && step.loggedSets.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">
                    已完成 {step.loggedSets.length} 组
                  </p>
                  {step.loggedSets.map((s, idx) => {
                    const isEditingThis =
                      editing?.stepIdx === step.index && editing.setIdx === idx
                    const n = idx + 1
                    return (
                      <div
                        key={idx}
                        className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2.5"
                      >
                        {isEditingThis ? (
                          <div className="space-y-2.5">
                            <div
                              className={`grid gap-2 ${
                                loadType === 'weighted' ? 'grid-cols-2' : 'grid-cols-1'
                              }`}
                            >
                              {loadType === 'weighted' && (
                                <div className="space-y-1">
                                  <Label htmlFor={`edit-w-${idx}`} className="text-xs">
                                    第 {n} 组重量（kg）
                                  </Label>
                                  <Input
                                    id={`edit-w-${idx}`}
                                    type="number"
                                    inputMode="decimal"
                                    step="0.5"
                                    min={0}
                                    value={editing.w}
                                    onChange={(e) =>
                                      setEditing((prev) =>
                                        prev ? { ...prev, w: e.target.value } : prev,
                                      )
                                    }
                                    className="h-12 text-center text-2xl font-bold tabular-nums md:text-2xl"
                                  />
                                </div>
                              )}
                              <div className="space-y-1">
                                <Label htmlFor={`edit-r-${idx}`} className="text-xs">
                                  第 {n} 组{repsLabel}
                                </Label>
                                <Input
                                  id={`edit-r-${idx}`}
                                  type="number"
                                  inputMode="numeric"
                                  step="1"
                                  min={0}
                                  value={editing.r}
                                  onChange={(e) =>
                                    setEditing((prev) =>
                                      prev ? { ...prev, r: e.target.value } : prev,
                                    )
                                  }
                                  className="h-12 text-center text-2xl font-bold tabular-nums md:text-2xl"
                                />
                              </div>
                            </div>
                            <div className="flex justify-end gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                className="min-h-11"
                                onClick={() => setEditing(null)}
                              >
                                取消
                              </Button>
                              <Button
                                type="button"
                                variant="secondary"
                                className="min-h-11"
                                onClick={(e) => {
                                  if (e.detail > 1) return
                                  handleSaveEdit(idx)
                                }}
                              >
                                保存
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-xs font-semibold text-white">
                              {n}
                            </span>
                            <span className="min-w-0 flex-1 text-sm font-medium tabular-nums">
                              {formatSetText(s, loadType)}
                            </span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`编辑第 ${n} 组`}
                              className="h-11 w-11 shrink-0"
                              onClick={() =>
                                setEditing({
                                  stepIdx: step.index,
                                  setIdx: idx,
                                  w: s.weightKg != null ? String(s.weightKg) : '',
                                  r: s.reps != null ? String(s.reps) : '',
                                })
                              }
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`删除第 ${n} 组`}
                              className="h-11 w-11 shrink-0 text-red-600 hover:bg-red-500/10 hover:text-red-700 dark:text-red-400"
                              onClick={() => setDeleteSetIdx(idx)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}

              {/* 当前组输入区（每次只填当前组） */}
              {showCurrentSetForm && (
                <div className="space-y-3 rounded-xl border border-primary/40 bg-primary/5 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-primary">第 {setNumber} 组</span>
                    <span className="text-xs text-muted-foreground">
                      目标 {step.target?.repsHint || repsUnit}
                    </span>
                  </div>
                  <div
                    className={`grid gap-3 ${
                      loadType === 'weighted' ? 'grid-cols-2' : 'grid-cols-1'
                    }`}
                  >
                    {loadType === 'weighted' && (
                      <div className="space-y-1">
                        <Label htmlFor={`set-w-${step.index}`} className="text-xs">
                          第 {setNumber} 组重量（kg）
                        </Label>
                        <Input
                          id={`set-w-${step.index}`}
                          type="number"
                          inputMode="decimal"
                          step="0.5"
                          min={0}
                          placeholder="0"
                          value={currentW}
                          onChange={(e) => updateCurrentDraft({ w: e.target.value })}
                          className="h-12 text-center text-2xl font-bold tabular-nums md:text-2xl"
                        />
                      </div>
                    )}
                    <div className="space-y-1">
                      <Label htmlFor={`set-r-${step.index}`} className="text-xs">
                        第 {setNumber} 组{repsLabel}
                      </Label>
                      <Input
                        id={`set-r-${step.index}`}
                        type="number"
                        inputMode="numeric"
                        step="1"
                        min={0}
                        placeholder="0"
                        value={currentR}
                        onChange={(e) => updateCurrentDraft({ r: e.target.value })}
                        className="h-12 text-center text-2xl font-bold tabular-nums md:text-2xl"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* 次要操作区 */}
              <div className="flex flex-wrap items-center gap-2">
                {step.kind === 'sets' && !(step.checked && addingExtra[step.index]) && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleAddExtraSet}
                    className="min-h-11"
                  >
                    <Plus className="h-4 w-4" />
                    加一组
                  </Button>
                )}
                {step.kind === 'sets' &&
                  dayPlan.type === 'strength' &&
                  !!groupFromFocus(dayPlan.focus) &&
                  !!setWeekPlan && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setSwapOpen(true)}
                      className="min-h-11"
                    >
                      <ArrowLeftRight className="h-4 w-4" />
                      换动作
                    </Button>
                  )}
                {!step.checked && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleSkip}
                    className="min-h-11"
                  >
                    <SkipForward className="h-4 w-4" />
                    跳过
                  </Button>
                )}
                {step.kind === 'sets' && !step.checked && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={(e) => {
                      if (e.detail > 1) return
                      handleCompleteSingle()
                    }}
                    className="min-h-11"
                  >
                    不记录，直接完成
                  </Button>
                )}
                {step.checked && addingExtra[step.index] && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() =>
                      setAddingExtra((prev) => ({ ...prev, [step.index]: false }))
                    }
                    className="min-h-11"
                  >
                    取消加组
                  </Button>
                )}
                {!allDone && (doneCount > 0 || hasAnyLoggedSets) && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setConfirmEarlyEnd(true)}
                    className="ml-auto min-h-11 text-muted-foreground"
                  >
                    提前结束
                  </Button>
                )}
              </div>

              {/* 可折叠区：这个动作的记录 */}
              {step.kind === 'sets' && (
                <div className="border-t pt-2">
                  <button
                    type="button"
                    aria-expanded={showHistory}
                    aria-controls="exercise-history-panel"
                    onClick={() => setShowHistory((v) => !v)}
                    className="flex min-h-11 w-full items-center justify-between text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>这个动作的记录</span>
                    <ChevronDown
                      className={`h-4 w-4 transition-transform ${showHistory ? 'rotate-180' : ''}`}
                      aria-hidden
                    />
                  </button>
                  {showHistory && (
                    <div id="exercise-history-panel" className="space-y-2.5 pt-2">
                      {loadType === 'weighted' && trendPoints.length > 0 && (
                        <SetLogMiniTrend points={trendPoints} allTimeMax={allTimeMax} />
                      )}
                      {weekRecords.length > 0 ? (
                        loadType === 'weighted' ? (
                          <div className="grid grid-cols-3 gap-2 rounded-xl border bg-card px-3 py-2.5">
                            <div>
                              <p className="text-xs text-muted-foreground">本周容量</p>
                              <p className="text-sm font-bold tabular-nums">
                                {stats.maxVolume > 0 ? `${stats.maxVolume} kg` : '—'}
                              </p>
                            </div>
                            <div>
                              <p className="text-xs text-muted-foreground">重量纪录</p>
                              <p className="text-sm font-bold tabular-nums">
                                {stats.maxWeight > 0 ? `${stats.maxWeight} kg` : '—'}
                              </p>
                            </div>
                            <div>
                              <p className="text-xs text-muted-foreground">1RM 预测</p>
                              <p className="text-sm font-bold tabular-nums">
                                {stats.best1RM > 0 ? `${stats.best1RM} kg` : '—'}
                              </p>
                            </div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-2 rounded-xl border bg-card px-3 py-2.5">
                            <div>
                              <p className="text-xs text-muted-foreground">
                                {loadType === 'timed' ? '本周总时长' : '本周总次数'}
                              </p>
                              <p className="text-sm font-bold tabular-nums">
                                {stats.totalReps} {repsUnit}
                              </p>
                            </div>
                            <div>
                              <p className="text-xs text-muted-foreground">
                                {loadType === 'timed' ? '单组最长' : '单组最多'}
                              </p>
                              <p className="text-sm font-bold tabular-nums">
                                {stats.maxReps} {repsUnit}
                              </p>
                            </div>
                          </div>
                        )
                      ) : (
                        <p className="text-xs text-muted-foreground">暂无本周记录</p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* 390 移动端：动作列表放在当前动作下方 */}
          <div className="lg:hidden">
            <StepListPanel steps={steps} activeIdx={step.index} onSelect={selectStep} />
          </div>
        </div>
      </div>

      {/* 底部固定唯一实心主按钮 */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="mx-auto max-w-5xl">
          {showCurrentSetForm ? (
            <Button
              type="button"
              onClick={(e) => {
                if (e.detail > 1) return
                handleCompleteSet()
              }}
              className="min-h-12 w-full text-base font-semibold"
            >
              完成第 {setNumber} 组
            </Button>
          ) : !step.checked ? (
            <Button
              type="button"
              onClick={(e) => {
                if (e.detail > 1) return
                handleCompleteSingle()
              }}
              className="min-h-12 w-full text-base font-semibold"
            >
              完成这一项
            </Button>
          ) : (
            <Button
              type="button"
              onClick={() => {
                if (allDone) {
                  setShowSummary(true)
                  return
                }
                const nextIdx = nextOpenStepIndex(steps, step.index)
                if (nextIdx !== null) selectStep(nextIdx)
              }}
              className="min-h-12 w-full text-base font-semibold"
            >
              {allDone ? '查看小结' : '下一项'}
            </Button>
          )}
        </div>
      </div>

      {/* 删除某组二次确认 */}
      <AlertDialog
        open={deleteSetIdx !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteSetIdx(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              删除第 {deleteSetIdx !== null ? deleteSetIdx + 1 : ''} 组？
            </AlertDialogTitle>
            <AlertDialogDescription>
              删除后不可恢复，若删到 0 组将移除该动作的今日记录（保留打卡状态）。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                if (e.detail > 1) return
                handleConfirmDeleteSet()
              }}
              className="min-h-11 bg-destructive text-white hover:bg-destructive/90"
            >
              确认删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 提前结束二次确认 */}
      <AlertDialog open={confirmEarlyEnd} onOpenChange={setConfirmEarlyEnd}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>提前结束训练？</AlertDialogTitle>
            <AlertDialogDescription>
              还有 {totalCount - doneCount} 项未完成，已记录的组数已保存。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">继续训练</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmEarlyEnd(false)
                setShowSummary(true)
              }}
              className="min-h-11"
            >
              确认结束
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 训练中换动作 */}
      {swapOpen &&
        step.kind === 'sets' &&
        dayPlan.type === 'strength' &&
        !!setWeekPlan &&
        (() => {
          const swapGroup = groupFromFocus(dayPlan.focus)
          if (!swapGroup) return null
          const candidates = buildExerciseCandidates({
            group: swapGroup,
            profile,
            week: weekPlan.week,
            feedbacks,
            cycleId: weekPlan.cycleId,
            excludeName: step.exercise.name,
            excludeNames: dayPlan.exercises.map((e) => e.name),
          })
          return (
            <ReplaceExerciseDialog
              open
              onOpenChange={setSwapOpen}
              exerciseName={step.exercise.name}
              candidates={candidates}
              description={`「${step.exercise.name}」的同肌群平替；旧动作已记录的组数会保留，新动作按自身历史预填。`}
              onPick={(replacement: Exercise) => {
                const oldName = step.exercise.name
                const oldTodayCount =
                  getLogForDate(setLogs, oldName, sessionDate)?.sets.length ?? 0
                const hadCheck = checks[`${weekPlan.week}:${dayIdx}:${step.index}`] === true
                const res = replaceExercise({
                  plan: weekPlan,
                  dayIdx,
                  exIdx: step.index,
                  replacement,
                  checks,
                  activity: {},
                  date: sessionDate,
                })
                if (!res.ok) {
                  toast.error(res.reason)
                  return
                }
                setWeekPlan(res.plan)
                setChecks(res.checks)
                if (hadCheck) setActivity((prev) => bumpActivity(prev, sessionDate, -1))
                setDraft(null)
                setEditing((prev) => (prev?.stepIdx === step.index ? null : prev))
                setExtraTargets((prev) => {
                  if (!(step.index in prev)) return prev
                  const next = { ...prev }
                  delete next[step.index]
                  return next
                })
                setAddingExtra((prev) => {
                  if (!(step.index in prev)) return prev
                  const next = { ...prev }
                  delete next[step.index]
                  return next
                })
                if (oldTodayCount > 0) {
                  toast.success(
                    `已替换为「${replacement.name}」，「${oldName}」已记录的 ${oldTodayCount} 组已保留`,
                  )
                } else {
                  toast.success(`已替换为「${replacement.name}」`)
                }
              }}
            />
          )
        })()}
    </div>
  )
}
