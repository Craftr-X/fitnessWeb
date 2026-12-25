import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { CheckMap, WeekPlan } from '@/types'

interface MoveDayDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  weekPlan: WeekPlan
  fromIdx: number
  checks: CheckMap
  onPick: (toIdx: number) => void
}

const TYPE_LABEL: Record<string, string> = {
  strength: '力量训练',
  sport: '运动',
  recovery: '主动恢复',
  rest: '休息',
}

/** 挪动训练日弹窗：列出周一到周日 7 天状态，禁用当前日与已有打卡的训练日 */
export default function MoveDayDialog({
  open,
  onOpenChange,
  weekPlan,
  fromIdx,
  checks,
  onPick,
}: MoveDayDialogProps) {
  const fromDay = weekPlan.days[fromIdx]

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto p-0 sm:max-w-sm">
        <DialogHeader className="border-b px-5 py-4 text-left">
          <DialogTitle className="text-base leading-tight">
            把{fromDay?.day ?? ''}挪到…
          </DialogTitle>
          <DialogDescription className="mt-0.5 text-xs">
            选择目标日期进行交换。已有打卡记录的训练日不可交换；挪到周日时原位置会变为普通休息日。
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2 px-5 py-4">
          {weekPlan.days.map((d, di) => {
            const isCurrent = di === fromIdx
            const hasCheck = d.exercises.some(
              (_, ei) => checks[`${weekPlan.week}:${di}:${ei}`] === true,
            )
            const isBlockedTrain = d.type !== 'rest' && hasCheck
            const disabled = isCurrent || isBlockedTrain

            const statusNote = isCurrent
              ? '当前日'
              : isBlockedTrain
                ? '已有打卡，不可交换'
                : di === 6 && d.type === 'rest'
                  ? '周日复盘日 · 挪入后原日变普通休息日'
                  : d.type === 'rest' && hasCheck
                    ? '休息日已有打卡 · 挪入后将清除'
                    : d.type === 'rest'
                      ? '空闲休息日'
                      : '未打卡训练日 · 可互换'

            return (
              <button
                key={d.day}
                type="button"
                disabled={disabled}
                onClick={() => {
                  onPick(di)
                  onOpenChange(false)
                }}
                className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors hover:border-primary/50 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-border disabled:hover:bg-transparent"
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="text-sm font-medium">{d.day}</span>
                    <Badge variant="outline" className="text-xs">
                      {TYPE_LABEL[d.type] ?? '休息'}
                    </Badge>
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                    {d.focus} · {statusNote}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      </DialogContent>
    </Dialog>
  )
}
