import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { getDemo } from '@/lib/demos'
import type { Exercise } from '@/types'

interface ReplaceExerciseDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 当前动作名（弹窗标题说明用） */
  exerciseName: string
  /** 同肌群 + 同器械 + 避开伤病的候选（planEngine.listAlternatives 产出） */
  candidates: Exercise[]
  onPick: (replacement: Exercise) => void
  description?: string
}

/** 动作替换弹窗：列出候选平替动作，点选即替换；无候选时给空态说明 */
export default function ReplaceExerciseDialog({
  open,
  onOpenChange,
  exerciseName,
  candidates,
  onPick,
  description,
}: ReplaceExerciseDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto p-0 sm:max-w-sm">
        <DialogHeader className="border-b px-5 py-4 text-left">
          <DialogTitle className="text-base leading-tight">换一个动作</DialogTitle>
          <DialogDescription className="mt-0.5 text-xs">
            {description ??
              `「${exerciseName}」的同肌群平替，组数次数按当前周进度换算；替换后该动作的打卡会清空。`}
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
                  className="flex min-h-11 w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors hover:border-primary/50 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
