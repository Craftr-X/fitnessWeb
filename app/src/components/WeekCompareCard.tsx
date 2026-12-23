import { useMemo } from 'react'
import { CalendarCheck } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { compareWeeks } from '@/lib/weekCompare'
import { weightDeltaTone, weightToneClass } from '@/lib/store'
import type { ActivityMap, CheckMap, WeekFeedback, WeekPlan, WeightEntry, WeightGoal } from '@/types'

interface Props {
  weekPlan: WeekPlan
  checks: CheckMap
  feedbacks: WeekFeedback[]
  weights: WeightEntry[]
  activity: ActivityMap
  weightGoal?: WeightGoal
}

function CompareRow({
  label,
  current,
  previous,
}: {
  label: string
  current: string
  previous: string
}) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <span className="text-muted-foreground">{label}</span>
      <span className="flex items-baseline gap-2 tabular-nums">
        <span className="font-semibold">{current}</span>
        <span className="w-24 text-right text-muted-foreground">← {previous}</span>
      </span>
    </div>
  )
}

export default function WeekCompareCard({
  weekPlan,
  checks,
  feedbacks,
  weights,
  activity,
  weightGoal,
}: Props) {
  const comparison = useMemo(
    () => compareWeeks({ weekPlan, checks, feedbacks, weights, activity }),
    [weekPlan, checks, feedbacks, weights, activity],
  )
  const weightCompare = comparison.weight
  const weightCompareDelta =
    weightCompare.current != null && weightCompare.previous != null
      ? weightCompare.current - weightCompare.previous
      : null
  const weightCompareTone =
    weightCompareDelta == null ? 'neutral' : weightDeltaTone(weightGoal, weightCompareDelta)

  return (
    <Card className="rounded-2xl shadow-sm">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/15">
            <CalendarCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </span>
          本周 vs 上周
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-1.5 rounded-lg bg-muted/40 px-3 py-2 text-sm">
          <CompareRow
            label="完成度"
            current={comparison.completion.current != null ? `${comparison.completion.current}%` : '—'}
            previous={
              comparison.hasPrevious && comparison.completion.previous != null
                ? `${comparison.completion.previous}%`
                : '—'
            }
          />
          <CompareRow
            label="训练天数"
            current={`${comparison.trainedDays.current} 天`}
            previous={comparison.hasPrevious ? `${comparison.trainedDays.previous} 天` : '—'}
          />
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-muted-foreground">体重</span>
            <span className="flex items-baseline gap-2 tabular-nums">
              <span className="font-semibold">
                {weightCompare.current != null ? weightCompare.current.toFixed(1) : '—'}
              </span>
              <span className="flex w-24 items-baseline justify-end gap-1 text-muted-foreground">
                ←{' '}
                {comparison.hasPrevious && weightCompare.previous != null ? (
                  <>
                    {weightCompare.previous.toFixed(1)}
                    {weightCompareDelta != null && (
                      <span className={weightToneClass(weightCompareTone)}>
                        ({weightCompareDelta >= 0 ? '+' : ''}
                        {weightCompareDelta.toFixed(1)})
                      </span>
                    )}
                  </>
                ) : (
                  '—'
                )}
              </span>
            </span>
          </div>
        </div>
        {!comparison.hasPrevious && (
          <p className="text-xs text-muted-foreground">上周还没有可比数据。</p>
        )}
      </CardContent>
    </Card>
  )
}
