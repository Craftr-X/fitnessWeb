import { lazy, Suspense, useMemo, useState } from 'react'
import { format } from 'date-fns'
import { Check, MessageSquareHeart, Scale, Trophy, Utensils } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import TodayHero from '@/components/TodayHero'
import { formatLocalDate } from '@/lib/date'
import { proteinRange } from '@/lib/store'
import { compareWeightEntries } from '@/lib/weightChart'
import {
  checkKey,
  classifyTodayCard,
  getFeedbackEntryState,
  type TodayCardState,
} from '@/lib/workout'
import type { ExerciseLogMap, Profile, WeekFeedback, WeekPlan, WeightEntry } from '@/types'

const TransformationDialog = lazy(() => import('@/components/TransformationDialog'))

interface Props {
  profile: Profile
  weekPlan: WeekPlan
  weights: WeightEntry[]
  checks: CheckMapProp
  feedbacks: WeekFeedback[]
  setLogs: ExerciseLogMap
  todayIdx?: number
  today?: string
  todayState?: TodayCardState
  onStartTrain?: (dayIdx: number) => void
  onGoPlan?: () => void
  onFocusPlanDay?: (dayIdx: number) => void
  onLogWeight?: () => void
  onOpenRebuild?: () => void
  onOpenFeedback?: () => void
  onOpenNutrition?: () => void
}

type CheckMapProp = Record<string, boolean>

export default function Overview({
  profile,
  weekPlan,
  weights,
  checks,
  feedbacks,
  setLogs,
  todayIdx,
  today,
  todayState,
  onStartTrain,
  onGoPlan,
  onFocusPlanDay,
  onLogWeight,
  onOpenRebuild,
  onOpenFeedback,
  onOpenNutrition,
}: Props) {
  const [showTransformation, setShowTransformation] = useState(false)

  const resolvedToday = today ?? format(new Date(), 'yyyy-MM-dd')
  const resolvedTodayIdx = todayIdx ?? (new Date().getDay() + 6) % 7
  const resolvedState = useMemo(
    () =>
      todayState ??
      classifyTodayCard({
        weekPlan,
        todayIdx: resolvedTodayIdx,
        today: resolvedToday,
        checks,
        setLogs,
      }),
    [todayState, weekPlan, resolvedTodayIdx, resolvedToday, checks, setLogs],
  )

  const feedbackEntry = useMemo(
    () =>
      getFeedbackEntryState({
        weekPlan,
        todayIdx: resolvedTodayIdx,
        today: resolvedToday,
        checks,
        feedbacks,
        todayStateKind: resolvedState.kind,
      }),
    [weekPlan, resolvedTodayIdx, resolvedToday, checks, feedbacks, resolvedState.kind],
  )

  const sortedWeights = useMemo(() => [...weights].sort(compareWeightEntries), [weights])
  const latestWeightEntry = sortedWeights[sortedWeights.length - 1]
  const proteinWeight = latestWeightEntry?.weight ?? profile.weightKg ?? 0
  const [pMin, pMax] = proteinRange(proteinWeight)
  const canShowTransformation = weekPlan.week >= 4 && weights.length >= 2

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* 左栏（7/12）：今日课卡 + 7 天状态条 */}
      <div className="space-y-4 lg:col-span-7">
        <TodayHero
          weekPlan={weekPlan}
          state={resolvedState}
          onStartTrain={(di) => onStartTrain?.(di)}
          onGoPlan={() => onGoPlan?.()}
        />

        <div className="rounded-2xl border bg-card p-3 shadow-sm">
          <div className="grid grid-cols-7 gap-1">
            {weekPlan.days.map((d, di) => {
              const isRest = d.type === 'rest' || d.exercises.length === 0
              const allDone =
                !isRest && d.exercises.every((_, ei) => !!checks[checkKey(weekPlan.week, di, ei)])
              const anyDone =
                !isRest && d.exercises.some((_, ei) => !!checks[checkKey(weekPlan.week, di, ei)])
              const isToday = resolvedState.kind !== 'future' && di === resolvedTodayIdx
              const statusText = allDone ? '已完成' : isRest ? '休息' : anyDone ? '进行中' : '待练'

              return (
                <button
                  key={di}
                  type="button"
                  aria-label={`${d.day} ${statusText}${isToday ? '（今天）' : ''}`}
                  aria-current={isToday ? 'date' : undefined}
                  onClick={() => onFocusPlanDay?.(di)}
                  className={`flex min-h-11 flex-col items-center justify-center gap-1 rounded-xl border px-0.5 py-1.5 text-xs transition-colors hover:border-primary/50 ${
                    isToday
                      ? 'border-primary bg-primary/10 font-semibold text-foreground'
                      : 'border-transparent bg-muted/40 text-muted-foreground'
                  }`}
                >
                  <span>{d.day}</span>
                  {allDone ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden />
                  ) : isRest ? (
                    <span className="text-xs leading-none" aria-hidden>
                      休
                    </span>
                  ) : (
                    <span
                      className={`h-2 w-2 rounded-full ${anyDone ? 'bg-primary' : 'bg-orange-500'}`}
                      aria-hidden
                    />
                  )}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* 右栏（5/12）：周反馈入口 + 补填目标 + 一行体重 + 一行蛋白质 + 蜕变入口 */}
      <div className="space-y-3 lg:col-span-5">
        {feedbackEntry.kind === 'sunday_card' && onOpenFeedback && (
          <Card className="rounded-2xl border bg-card shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <MessageSquareHeart className="h-4 w-4 text-pink-500" />
                第 {weekPlan.week} 周反馈
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-muted-foreground">
                {feedbackEntry.filled
                  ? '本周反馈已保存，可随时查看或修改。'
                  : '花 1 分钟记录本周体感与完成度，用来微调下周计划。'}
              </p>
              <Button
                variant={feedbackEntry.primary ? 'default' : 'outline'}
                size="sm"
                className="min-h-10 w-full"
                onClick={onOpenFeedback}
              >
                {feedbackEntry.filled ? '本周反馈已填 · 修改' : '填写本周反馈'}
              </Button>
            </CardContent>
          </Card>
        )}

        {feedbackEntry.kind === 'subtle' && onOpenFeedback && (
          <Button
            variant="outline"
            className="min-h-11 w-full justify-between rounded-2xl bg-card px-4 shadow-sm"
            onClick={onOpenFeedback}
          >
            <span className="flex items-center gap-2 text-sm font-medium">
              <MessageSquareHeart className="h-4 w-4 text-pink-500" />
              {feedbackEntry.filled ? '本周反馈已填 · 修改' : '填写本周反馈'}
            </span>
            <span className="text-xs text-muted-foreground" aria-hidden>
              ›
            </span>
          </Button>
        )}

        {!profile.weightGoal && (
          <button
            type="button"
            onClick={() => onOpenRebuild?.()}
            className="flex min-h-11 w-full items-center justify-between gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-left text-xs text-amber-700 transition-colors hover:bg-amber-500/15 dark:text-amber-300"
          >
            <span>还没设置训练目标（增肌 / 减脂 / 塑形 / 保持），点此补充</span>
            <span className="shrink-0 font-medium">去补充 ›</span>
          </button>
        )}

        <div className="flex min-h-12 items-center justify-between gap-3 rounded-2xl border bg-card px-4 py-2.5 shadow-sm">
          <div className="flex min-w-0 items-center gap-2.5">
            <Scale className="h-4 w-4 shrink-0 text-orange-500" />
            <div className="min-w-0">
              <div className="text-xs text-muted-foreground">最近体重</div>
              {latestWeightEntry ? (
                <div className="flex items-baseline gap-2">
                  <span className="text-sm font-semibold tabular-nums">
                    {latestWeightEntry.weight.toFixed(2)} kg
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {formatLocalDate(latestWeightEntry.date, 'M月d日')}
                  </span>
                </div>
              ) : (
                <div className="text-sm text-muted-foreground">暂无体重记录</div>
              )}
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="min-h-10 shrink-0"
            onClick={() => onLogWeight?.()}
          >
            记一笔
          </Button>
        </div>

        <button
          type="button"
          onClick={() => onOpenNutrition?.()}
          className="flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl border bg-card px-4 py-2.5 text-left shadow-sm transition-colors hover:border-primary/40"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <Utensils className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
            <div className="min-w-0">
              <div className="text-xs text-muted-foreground">每日蛋白质目标</div>
              <div className="text-sm font-semibold tabular-nums">
                {proteinWeight > 0 ? `${pMin}–${pMax} g` : '先记录体重以计算'}
              </div>
            </div>
          </div>
          <span className="shrink-0 text-xs text-muted-foreground">营养建议 ›</span>
        </button>

        {canShowTransformation && (
          <Button
            variant="outline"
            className="min-h-11 w-full rounded-2xl bg-card shadow-sm"
            onClick={() => setShowTransformation(true)}
          >
            <Trophy className="mr-1.5 h-4 w-4 text-orange-500" />
            我的蜕变
          </Button>
        )}
      </div>

      {canShowTransformation && (
        <Suspense fallback={null}>
          <TransformationDialog
            open={showTransformation}
            onOpenChange={setShowTransformation}
            weights={weights}
            feedbacks={feedbacks}
            setLogs={setLogs}
            profile={profile}
            weekPlan={weekPlan}
          />
        </Suspense>
      )}
    </div>
  )
}
