import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import ExerciseDemoButton from '@/components/ExerciseDemoButton'
import { getDemo } from '@/lib/demos'
import {
  buildExerciseCandidates,
  EDITABLE_GROUPS,
  type EditableMuscleGroup,
} from '@/lib/planEdit'
import type { Exercise, Profile, WeekFeedback } from '@/types'

interface AddExerciseDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  dayLabel: string
  defaultGroup: EditableMuscleGroup
  profile?: Profile
  week: number
  feedbacks?: WeekFeedback[]
  cycleId?: string
  existingNames: string[]
  onPick: (exercise: Exercise) => void
}

/** 新增动作弹窗：支持 6 个肌群切换，候选来自规则引擎且排除当天已有动作 */
export default function AddExerciseDialog({
  open,
  onOpenChange,
  dayLabel,
  defaultGroup,
  profile,
  week,
  feedbacks,
  cycleId,
  existingNames,
  onPick,
}: AddExerciseDialogProps) {
  const [pickedGroup, setPickedGroup] = useState<EditableMuscleGroup | null>(null)
  const group = pickedGroup ?? defaultGroup

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) setPickedGroup(null)
    onOpenChange(nextOpen)
  }

  const candidates = useMemo(
    () =>
      buildExerciseCandidates({
        group,
        profile,
        week,
        feedbacks,
        cycleId,
        excludeNames: existingNames,
      }),
    [group, profile, week, feedbacks, cycleId, existingNames],
  )

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto p-0 sm:max-w-md">
        <DialogHeader className="border-b px-5 py-4 text-left">
          <DialogTitle className="text-base leading-tight">添加动作（{dayLabel}）</DialogTitle>
          <DialogDescription className="mt-0.5 text-xs">
            按当前器械与本周进度推荐，点选即加入当天训练（排在拉伸之前）。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 px-5 py-4">
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {EDITABLE_GROUPS.map((g) => {
              const active = group === g.key
              return (
                <Button
                  key={g.key}
                  type="button"
                  size="sm"
                  variant={active ? 'secondary' : 'outline'}
                  aria-pressed={active}
                  onClick={() => setPickedGroup(g.key)}
                  className={`min-h-11 text-xs sm:text-sm ${
                    active ? 'border-primary/60 font-semibold text-foreground' : ''
                  }`}
                >
                  {g.label}
                </Button>
              )
            })}
          </div>

          <div className="space-y-2">
            {candidates.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                该肌群下当前没有可新增的动作（可能已全部在当天计划中）。
              </p>
            ) : (
              candidates.map((c) => {
                const demo = getDemo(c.name)
                return (
                  <div
                    key={c.name}
                    className="flex items-center gap-2 rounded-xl border p-2.5 transition-colors hover:border-primary/50 hover:bg-muted/40"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onPick(c)
                        handleOpenChange(false)
                      }}
                      className="min-h-11 min-w-0 flex-1 rounded-lg px-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="block text-sm font-medium">{c.name}</span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        {c.sets}
                        {c.note ? ` · ${c.note}` : ''}
                      </span>
                    </button>
                    {demo && <ExerciseDemoButton exerciseName={c.name} demo={demo} />}
                  </div>
                )
              })
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
