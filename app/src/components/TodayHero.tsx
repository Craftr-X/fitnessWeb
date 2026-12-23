import { ArrowRight, Calendar, Check, CheckCircle2, Dumbbell, Moon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { formatLocalDate } from '@/lib/date'
import type { TodayCardState } from '@/lib/workout'
import type { WeekPlan } from '@/types'

interface Props {
  weekPlan: WeekPlan
  state: TodayCardState
  onStartTrain: (dayIdx: number) => void
  onGoPlan: () => void
}

const DAY_TYPE_BADGE: Record<string, string> = {
  strength: 'border-orange-200 bg-orange-500/10 text-orange-700 dark:border-orange-500/30 dark:text-orange-300',
  sport: 'border-emerald-200 bg-emerald-500/10 text-emerald-700 dark:border-emerald-500/30 dark:text-emerald-300',
  recovery: 'border-sky-200 bg-sky-500/10 text-sky-700 dark:border-sky-500/30 dark:text-sky-300',
  rest: 'border-border bg-muted text-muted-foreground',
}

export default function TodayHero({ weekPlan, state, onStartTrain, onGoPlan }: Props) {
  if (state.kind === 'future') {
    const startLabel = formatLocalDate(state.startDate, 'M月d日')
    return (
      <Card className="rounded-2xl border bg-card shadow-sm">
        <CardContent className="space-y-4 p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                <Calendar className="h-4 w-4 text-primary" />
                <span>下周计划已就绪</span>
              </div>
              <h2 className="text-lg font-bold leading-snug sm:text-xl">
                第 {state.week} 周从 {startLabel} 开始
              </h2>
            </div>
            <Badge variant="outline" className="shrink-0">
              第 {state.week} 周
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            新周期尚未开始，可先在计划页预览各日安排，开练当天会自动切换到今日课表。
          </p>
          <Button className="min-h-10 w-full sm:w-auto" onClick={onGoPlan}>
            查看计划
            <ArrowRight className="ml-1.5 h-4 w-4" />
          </Button>
        </CardContent>
      </Card>
    )
  }

  if (state.kind === 'done') {
    const { summary } = state
    return (
      <Card className="rounded-2xl border bg-card shadow-sm">
        <CardContent className="space-y-4 p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                <span>{state.day.day} · 今日已完成</span>
              </div>
              <h2 className="text-lg font-bold leading-snug sm:text-xl">今天练完了</h2>
              <p className="text-sm text-muted-foreground">{state.focus}</p>
            </div>
            <Badge variant="outline" className={DAY_TYPE_BADGE[state.day.type]}>
              {state.day.day}
            </Badge>
          </div>

          <div className="grid grid-cols-3 gap-2 rounded-xl bg-muted/40 p-3 text-center">
            <div>
              <div className="text-base font-bold tabular-nums">
                {summary.doneCount}/{summary.totalCount}
              </div>
              <div className="text-xs text-muted-foreground">完成动作</div>
            </div>
            <div>
              <div className="text-base font-bold tabular-nums">{summary.setCount} 组</div>
              <div className="text-xs text-muted-foreground">已记组数</div>
            </div>
            <div>
              <div className="text-base font-bold tabular-nums">
                {summary.volumeKg > 0 ? `${summary.volumeKg} kg` : '—'}
              </div>
              <div className="text-xs text-muted-foreground">负重容量</div>
            </div>
          </div>

          <Button
            variant="outline"
            className="min-h-10 w-full sm:w-auto"
            onClick={() => onStartTrain(state.dayIdx)}
          >
            查看记录
          </Button>
        </CardContent>
      </Card>
    )
  }

  if (state.kind === 'in_progress' || state.kind === 'ready') {
    const isProgress = state.kind === 'in_progress'
    return (
      <Card className="rounded-2xl border bg-card shadow-sm">
        <CardContent className="space-y-3.5 p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                <Dumbbell className="h-4 w-4 text-primary" />
                <span>{isProgress ? '今日训练进行中' : '今日训练'}</span>
              </div>
              <h2 className="text-lg font-bold leading-snug sm:text-xl">
                {state.day.day} · {state.focus}
              </h2>
            </div>
            <Badge variant="outline" className={DAY_TYPE_BADGE[state.day.type]}>
              {state.steps.length} 项
            </Badge>
          </div>

          <ul className="space-y-1.5 text-sm">
            {state.steps.map((step) => (
              <li
                key={step.index}
                className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-1.5"
              >
                <span className="flex min-w-0 items-center gap-2">
                  {step.checked ? (
                    <Check className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <span className="h-2 w-2 shrink-0 rounded-full bg-primary/70" aria-hidden />
                  )}
                  <span className={`truncate ${step.checked ? 'text-muted-foreground line-through' : 'font-medium'}`}>
                    {step.exercise.name}
                  </span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {step.checked
                    ? '已完成'
                    : step.loggedSets.length > 0
                      ? `已记 ${step.loggedSets.length} 组`
                      : step.exercise.sets}
                </span>
              </li>
            ))}
          </ul>

          <Button className="min-h-10 w-full sm:w-auto" onClick={() => onStartTrain(state.dayIdx)}>
            {isProgress ? `继续训练 ${state.doneCount}/${state.totalCount}` : '开始训练'}
            <ArrowRight className="ml-1.5 h-4 w-4" />
          </Button>
        </CardContent>
      </Card>
    )
  }

  const nextDay = state.nextDayIdx != null ? weekPlan.days[state.nextDayIdx] : undefined

  if (state.kind === 'first_week_rest') {
    return (
      <Card className="rounded-2xl border bg-card shadow-sm">
        <CardContent className="space-y-4 p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                <Moon className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                <span>今日休息</span>
              </div>
              <h2 className="text-lg font-bold leading-snug sm:text-xl">
                {state.day?.day ?? '今天'} · {state.day?.focus ?? '休息'}
              </h2>
            </div>
            <Badge variant="outline" className={DAY_TYPE_BADGE.rest}>
              第 1 周
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {nextDay
              ? `今天安排休息。如果你想立刻启动，可以直接练下一节「${nextDay.day} · ${nextDay.focus}」。`
              : '本周暂无训练课，可先查看或调整每周计划。'}
          </p>
          {state.nextDayIdx != null ? (
            <Button className="min-h-10 w-full sm:w-auto" onClick={() => onStartTrain(state.nextDayIdx!)}>
              现在就练第一课
              <ArrowRight className="ml-1.5 h-4 w-4" />
            </Button>
          ) : (
            <Button variant="outline" className="min-h-10 w-full sm:w-auto" onClick={onGoPlan}>
              查看计划
            </Button>
          )}
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className="rounded-2xl border bg-card shadow-sm">
      <CardContent className="space-y-3.5 p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <Moon className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              <span>休息与恢复</span>
            </div>
            <h2 className="text-lg font-bold leading-snug sm:text-xl">
              {state.day?.day ?? '今天'} · {state.day?.focus ?? '休息'}
            </h2>
          </div>
          <Badge variant="outline" className={DAY_TYPE_BADGE.rest}>
            休息日
          </Badge>
        </div>

        <p className="text-sm text-muted-foreground">
          {state.tip || '做好睡眠、补水与轻度拉伸，让肌肉充分恢复。'}
        </p>

        {state.day && state.day.exercises.length > 0 && (
          <ul className="space-y-1 text-xs text-muted-foreground">
            {state.day.exercises.map((ex, i) => (
              <li key={i} className="flex justify-between gap-2 rounded-lg bg-muted/40 px-3 py-1.5">
                <span className="truncate">{ex.name}</span>
                <span className="shrink-0">{ex.sets}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/40 px-3 py-2 text-sm">
          <span className="text-muted-foreground">
            {nextDay ? `下一节：${nextDay.day} · ${nextDay.focus}` : '本周的课都练完了'}
          </span>
          {state.nextDayIdx != null && (
            <Button
              variant="link"
              size="sm"
              className="h-auto min-h-10 px-2 font-medium"
              onClick={() => onStartTrain(state.nextDayIdx!)}
            >
              提前练
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
