import { Label } from '@/components/ui/label'
import {
  WEEKDAY_LABELS,
  getSportLabel,
  isActiveSport,
  normalizeTrainWeekdays,
  validateTrainWeekdays,
} from '@/lib/trainWeekdays'
import type { Sport } from '@/types'

interface TrainWeekdaysPickerProps {
  value: number[]
  onChange: (next: number[]) => void
  sport?: Sport
  sportHours?: number
  disabled?: boolean
}

/**
 * 周一到周日多选器（引导与计划页共用）：
 * 390px 一行 7 按钮不换行、高度 ≥ 44px、支持键盘切换与 aria-pressed 朗读。
 */
export default function TrainWeekdaysPicker({
  value,
  onChange,
  sport,
  sportHours,
  disabled = false,
}: TrainWeekdaysPickerProps) {
  const selected = normalizeTrainWeekdays(value)
  const hasSport = isActiveSport(sport, sportHours)
  const sportLabel = getSportLabel(sport)
  const validation = validateTrainWeekdays(selected, sport, sportHours)

  const toggleDay = (idx: number) => {
    if (disabled || (hasSport && idx === 5)) return
    const next = selected.includes(idx)
      ? selected.filter((d) => d !== idx)
      : [...selected, idx].sort((a, b) => a - b)
    onChange(next)
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label>每周哪几天练力量</Label>
        <span className="text-sm font-medium text-primary tabular-nums">
          共 {selected.length} 天
        </span>
      </div>

      <div className="grid grid-cols-7 gap-1" role="group" aria-label="每周哪几天练力量">
        {WEEKDAY_LABELS.map((label, idx) => {
          const isSelected = selected.includes(idx)
          const isSaturdayDisabled = hasSport && idx === 5
          return (
            <button
              key={label}
              type="button"
              aria-label={label}
              aria-pressed={isSelected}
              disabled={disabled || isSaturdayDisabled}
              onClick={() => toggleDay(idx)}
              className={`min-h-11 whitespace-nowrap rounded-xl border px-0.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-45 ${
                isSelected
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-input bg-background text-foreground hover:bg-muted/50'
              }`}
            >
              {label}
            </button>
          )
        })}
      </div>

      <p className="text-xs text-muted-foreground">
        {hasSport && sportLabel
          ? `周六留给${sportLabel}`
          : '每周最少 2 天，最多 6 天，至少保留 1 个休息日'}
      </p>

      {!validation.valid && validation.reason && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">
          {validation.reason}
        </p>
      )}

      {validation.valid && validation.warning && (
        <p className="text-xs text-amber-700 dark:text-amber-300">
          {validation.warning}
        </p>
      )}
    </div>
  )
}
