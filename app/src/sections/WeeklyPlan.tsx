import { useEffect, useMemo, useRef, useState } from 'react'
import { format } from 'date-fns'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { ArrowLeftRight, ArrowRightCircle, ArrowRightLeft, BedDouble, CalendarClock, ChevronDown, Copy, Dumbbell, History, Info, Leaf, Plus, Timer, Trash2, Trophy } from 'lucide-react'
import { toast } from 'sonner'
import { bumpActivity, calcWeekProgress, clearChecksForDays, currentMonday, defaultExpandedDayIndices, exerciseWeekStats, findWeekFeedback, getLastLogBefore, getLogForDate, inferLoadType, parseSetTarget, pruneChecksBeforeWeek, removeExerciseLog, rescheduleTrainingDay, shouldOfferWeekAdvance, upsertExerciseLog } from '@/lib/store'
import type { SetTarget } from '@/lib/store'
import { buildNextWeekPlan, buildWeekPlanFromProfile, copyWeekPlanFromProfile, groupFromFocus, listAlternatives, tuneByGoal } from '@/lib/planEngine'
import { describeChange, diffWeekPlans, summarizePlanDiff } from '@/lib/planDiff'
import { burstAt, celebrateDayDone, celebrateWeekDone } from '@/lib/celebrate'
import { getDemo } from '@/lib/demos'
import ExerciseDemoButton from '@/components/ExerciseDemoButton'
import SetLogMiniTrend from '@/components/SetLogMiniTrend'
import {
  allTimeMaxWeight,
  isNewPr,
  recentMaxWeightPoints,
  sessionMaxWeight,
} from '@/lib/setLogTrend'
import type { ActivityMap, CheckMap, Exercise, ExerciseLogMap, ExerciseLogRecord, LoadType, Profile, WeekFeedback, WeekPlan, WorkoutSet } from '@/types'

interface Props {
  weekPlan: WeekPlan
  setWeekPlan: (v: WeekPlan | ((p: WeekPlan) => WeekPlan)) => void
  checks: CheckMap
  setChecks: (v: CheckMap | ((p: CheckMap) => CheckMap)) => void
  setLogs: ExerciseLogMap
  setSetLogs: (v: ExerciseLogMap | ((p: ExerciseLogMap) => ExerciseLogMap)) => void
  feedbacks: WeekFeedback[]
  onGoFeedback: () => void
  /** 当前用户画像，用于已 onboarded 用户生成下周时走规则引擎 */
  profile?: Profile
  /** 开始组间休息倒计时（秒，缺省用 RestTimer 默认值）；由 Home 层的悬浮计时器承接 */
  onRestStart?: (seconds?: number) => void
  /** 训练活跃度写入（打卡勾选/取消时更新，训练日历数据源） */
  setActivity: (v: ActivityMap | ((p: ActivityMap) => ActivityMap)) => void
  /** 首页 CTA 触发：token 变化时把 focusDayIdx 日卡展开并滚进视口（0 = 不处理） */
  focusToken?: number
  focusDayIdx?: number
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

/** 训练容量 = Σ 重量 × 次数（自重/未填的组不计入） */
function totalVolume(sets: WorkoutSet[]): number {
  return sets.reduce((sum, s) => sum + (s.weightKg ?? 0) * (s.reps ?? 0), 0)
}

const WEEKDAY_LABEL = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

/** 今天那张日卡的 DOM id：首页「开始今日训练」滚动定位用 */
const dayAnchorId = (di: number) => `fitup-day-${di}`

/** "2026-08-10" → "8/10 周一"（日期非法时原样返回） */
function logDateLabel(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00')
  if (Number.isNaN(d.getTime())) return dateStr
  return `${d.getMonth() + 1}/${d.getDate()} ${WEEKDAY_LABEL[d.getDay()]}`
}

interface ExerciseLogDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  exerciseName: string
  target: SetTarget
  /** 负荷类型：决定弹窗形态（负重=重量+次数；自重=只记次数；时间=只记秒数） */
  loadType: LoadType
  /** 今天的记录（可能还没填） */
  todayRec: ExerciseLogRecord | undefined
  /** 上一次练这个动作的记录，用于预填和"上次"提示 */
  lastRec: ExerciseLogRecord | undefined
  /** 本周全部记录（含今天），用于顶部的容量/重量/1RM 纪录 */
  weekRecords: ExerciseLogRecord[]
  /** 本周（>= 周一）其他日期的记录，倒序展示 */
  weekHistory: ExerciseLogRecord[]
  /** 该动作全部训练记录（含跨周，受 cap 限制），用于迷你趋势与 PR */
  historyRecords: ExerciseLogRecord[]
  todayStr: string
  /** 校验通过后提交本次编辑（X / 遮罩关闭不会触发） */
  onSave: (sets: WorkoutSet[]) => void
  /** 清除今天的记录（仅当 todayRec 存在时展示入口） */
  onClear: () => void
  /** 「完成」保存成功后自动开始组间休息（可选；由上层悬浮计时器承接） */
  onRestStart?: () => void
}

/** 纪录带单项：彩色小标签 + 大数字 + 单位（对齐训记图表页的三栏纪录样式） */
function StatItem({ label, value, unit, color }: { label: string; value: number; unit: string; color: string }) {
  return (
    <div className="min-w-0">
      <p className={`text-xs font-medium ${color}`}>{label}</p>
      <p className="mt-0.5 text-xl font-bold leading-tight tracking-tight">
        {value > 0 ? value.toLocaleString() : '—'}
        <span className="ml-0.5 text-xs font-normal text-muted-foreground">{unit}</span>
      </p>
    </div>
  )
}

/**
 * 训记式重量记录弹窗：每行一组「重量 × 次数」，可加组 / 删组 / 改数。
 * 未开始填写时按计划组数渲染，并用上次记录预填重量和次数；
 * 底部列出本周历史记录，方便回看之前用的重量。
 *
 * 关键设计：弹窗内所有编辑只落在本地草稿（sets state），不直接写全局数据。
 * 只有点「完成」且校验通过才提交；X / 遮罩 / Esc 关闭 = 丢弃本次修改。
 * 已有当天记录时底部出现「清除」（两段确认），删除整条今日记录、回到未填写状态。
 * 避免"输入一半关掉却被静默保存"的脏数据问题。
 */
function ExerciseLogDialog({
  open,
  onOpenChange,
  exerciseName,
  target,
  loadType,
  todayRec,
  lastRec,
  weekRecords,
  weekHistory,
  historyRecords,
  todayStr,
  onSave,
  onClear,
  onRestStart,
}: ExerciseLogDialogProps) {
  const weighted = loadType === 'weighted'
  const trendPoints = useMemo(
    () => (weighted ? recentMaxWeightPoints(historyRecords, todayStr, 5) : []),
    [weighted, historyRecords, todayStr],
  )
  const allTimeMax = useMemo(
    () => (weighted ? allTimeMaxWeight(historyRecords) : 0),
    [weighted, historyRecords],
  )
  /** 次数列的单位与文案（时间类动作记秒数） */
  const repsUnit = loadType === 'timed' ? '秒' : '次'
  // 编辑草稿：弹窗打开期间的唯一真相，完成时才提交
  const [sets, setSets] = useState<WorkoutSet[]>(
    () => {
      // 非负重动作剥离历史记录里的 weightKg：动作类型调整前可能按负重录过，
      // 编辑/保存以当前类型为准，避免旧重量数据被再次写回
      const normalize = (s: WorkoutSet): WorkoutSet =>
        weighted ? { ...s } : { weightKg: null, reps: s.reps }
      if (todayRec) return todayRec.sets.map(normalize)
      return Array.from({ length: target.count }, (_, i) => {
        const ref = lastRec?.sets[i] ?? lastRec?.sets[lastRec.sets.length - 1]
        // 无上次记录时默认 0，由"完成"时的校验提示用户填写；
        // 自重/时间类动作重量固定 null（不展示重量列）
        return ref ? normalize(ref) : { weightKg: weighted ? 0 : null, reps: 0 }
      })
    },
  )
  // 输入框文本草稿：显示用户输入的原始文本（如 "12."），只把合法数字写入 sets，
  // 避免受控 number 输入把 "12.5" 的中间态吞成 "125"
  const [drafts, setDrafts] = useState<Record<string, string>>({})

  const updateSet = (i: number, patch: Partial<WorkoutSet>) => {
    setSets((prev) => prev.map((s, idx) => (idx === i ? { ...s, ...patch } : s)))
  }
  const addSet = () => {
    setDrafts({})
    setSets((prev) => {
      const last = prev[prev.length - 1]
      return [...prev, last ? { ...last } : { weightKg: weighted ? 0 : null, reps: 0 }]
    })
  }
  const removeSet = (i: number) => {
    if (sets.length <= 1) return
    setDrafts({})
    setSets((prev) => prev.filter((_, idx) => idx !== i))
  }
  const fieldValue = (i: number, field: 'w' | 'r', num: number | null) =>
    drafts[`${i}:${field}`] ?? (num == null ? '' : String(num))
  const onField = (i: number, field: 'w' | 'r', raw: string) => {
    setDrafts((d) => ({ ...d, [`${i}:${field}`]: raw }))
    if (raw === '') {
      updateSet(i, field === 'w' ? { weightKg: null } : { reps: null })
      return
    }
    const n = Number(raw)
    if (!Number.isFinite(n) || n < 0) return
    updateSet(i, field === 'w' ? { weightKg: n } : { reps: Math.round(n) })
  }

  // 容量实时跟随编辑草稿（未保存也能看到反馈）
  const volume = totalVolume(sets)
  const stats = exerciseWeekStats(weekRecords)

  // 清除本次记录：与「生成下周」一致的两段确认，第一次点击只进入确认态
  const [confirmClear, setConfirmClear] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const hasDraftEdits = Object.keys(drafts).length > 0
  const handleClear = () => {
    if (!confirmClear) {
      setConfirmClear(true)
      return
    }
    onClear()
    onOpenChange(false)
    toast.success('已清除本次记录')
  }

  // 完成前校验：只校验"已开始填写"的组。末尾连续空组视为"今天少做了一组"，
  // 直接忽略（落库时 store.pruneEmptySets 也会剔除），不再阻断保存——
  // 训练现场少做一组是常态，之前要求每一行都填满，用户必须先删组才能保存。
  // 负重动作校验重量+次数，自重/时间类只校验次数/秒数。校验通过才提交草稿并关闭
  const handleDone = () => {
    const touched = (s: WorkoutSet) => (s.reps ?? 0) > 0 || (s.weightKg ?? 0) > 0
    let lastFilled = -1
    sets.forEach((s, i) => {
      if (touched(s)) lastFilled = i
    })
    // 一组都没填时保留第 1 行做提示，避免"没填"被当成"合法空记录"静默通过
    const effective = lastFilled >= 0 ? sets.slice(0, lastFilled + 1) : sets.slice(0, 1)
    const idx = effective.findIndex((s) => (weighted && !s.weightKg) || !s.reps)
    if (idx >= 0) {
      const s = effective[idx]
      const fields = weighted
        ? [!s.weightKg ? '重量' : '', !s.reps ? '次数' : ''].filter(Boolean).join('和')
        : repsUnit === '秒' ? '秒数' : '次数'
      toast.error(`第 ${idx + 1} 组的${fields}为 0，请填写实际数值后再完成`)
      return
    }
    if (weighted) {
      const newSessionMax = sessionMaxWeight(effective)
      if (allTimeMax > 0 && newSessionMax != null && isNewPr(allTimeMax, newSessionMax)) {
        toast.success('新纪录 🎉 刷新个人最好重量')
      }
    }
    onSave(sets)
    onOpenChange(false)
    onRestStart?.() // 保存成功 = 训练在继续，自动开始组间休息
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[92dvh] gap-0 overflow-y-auto p-0 sm:max-w-md"
        onPointerDownOutside={(e) => {
          if (hasDraftEdits && !confirmDiscard) {
            e.preventDefault()
            setConfirmDiscard(true)
            toast.info('有未保存修改，再点一次空白处放弃或点「完成」保存')
          }
        }}
        onEscapeKeyDown={(e) => {
          if (hasDraftEdits && !confirmDiscard) {
            e.preventDefault()
            setConfirmDiscard(true)
            toast.info('有未保存修改，再按一次 Esc 放弃或点「完成」保存')
          }
        }}
      >
        {/* 头部：动作名 + 当天日期 + 计划目标 */}
        <DialogHeader className="border-b bg-gradient-to-r from-orange-500/10 to-transparent px-5 py-4 text-left">
          <div className="flex items-center gap-2.5 pr-6">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-orange-500/15 text-orange-600 dark:text-orange-400">
              <Dumbbell className="h-[18px] w-[18px]" />
            </span>
            <div className="min-w-0">
              <DialogTitle className="truncate text-base leading-tight">{exerciseName}</DialogTitle>
              <DialogDescription className="mt-0.5 text-xs">
                {logDateLabel(todayStr)} · 目标 {target.count} 组{target.repsHint ? ` × ${target.repsHint}` : ''}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 px-5 py-4">
          {/* 本周纪录：负重动作出 容量/重量/1RM，自重/时间类出 总量/单组最佳 */}
          {weekRecords.length > 0 && weighted && (
            <div className="grid grid-cols-3 gap-2 rounded-xl border bg-card px-4 py-3">
              <StatItem label="容量纪录" value={stats.maxVolume} unit="kg" color="text-rose-500 dark:text-rose-400" />
              <StatItem label="重量纪录" value={stats.maxWeight} unit="kg" color="text-emerald-600 dark:text-emerald-400" />
              <StatItem label="1RM 预测" value={stats.best1RM} unit="kg" color="text-sky-600 dark:text-sky-400" />
            </div>
          )}
          {weekRecords.length > 0 && !weighted && (
            <div className="grid grid-cols-2 gap-2 rounded-xl border bg-card px-4 py-3">
              <StatItem
                label={loadType === 'timed' ? '总时长' : '总次数'}
                value={stats.totalReps}
                unit={repsUnit === '秒' ? '秒' : '次'}
                color="text-emerald-600 dark:text-emerald-400"
              />
              <StatItem
                label={loadType === 'timed' ? '单组最长' : '单组最多'}
                value={stats.maxReps}
                unit={repsUnit === '秒' ? '秒' : '次'}
                color="text-sky-600 dark:text-sky-400"
              />
            </div>
          )}

          {weighted && trendPoints.length > 0 && (
            <SetLogMiniTrend points={trendPoints} allTimeMax={allTimeMax} />
          )}

          {/* 上次记录提示（训记式预填来源） */}
          {lastRec && !todayRec && (
            <p className="flex items-center gap-1.5 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
              <History className="h-3.5 w-3.5 shrink-0" />
              上次（{logDateLabel(lastRec.date)}）：{summarizeSets(lastRec.sets, loadType)}，已为你预填
            </p>
          )}

          {/* 组编辑列表 */}
          <div>
            <div
              className={`mb-1.5 grid items-center gap-2 px-1 text-xs text-muted-foreground ${
                weighted ? 'grid-cols-[2rem_1fr_auto_1fr_2.75rem]' : 'grid-cols-[2rem_1fr_2.75rem]'
              }`}
            >
              <span>组</span>
              {weighted && (
                <>
                  <span>重量 kg</span>
                  <span />
                </>
              )}
              <span>{repsUnit === '秒' ? '秒数' : '次数'}</span>
              <span />
            </div>
            <div className="space-y-2">
              {sets.map((s, i) => (
                <div
                  key={i}
                  className={`grid items-center gap-2 rounded-xl border bg-card p-1.5 ${
                    weighted ? 'grid-cols-[2rem_1fr_auto_1fr_2.75rem]' : 'grid-cols-[2rem_1fr_2.75rem]'
                  }`}
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-500/10 text-xs font-semibold text-orange-600 dark:text-orange-400">
                    {i + 1}
                  </span>
                  {weighted && (
                    <>
                      <Input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step={0.5}
                        placeholder="0"
                        aria-label={`第 ${i + 1} 组重量（kg）`}
                        className="h-10 px-2 text-center text-base"
                        value={fieldValue(i, 'w', s.weightKg)}
                        onFocus={(e) => {
                          if (e.currentTarget.value === '0') e.currentTarget.select()
                        }}
                        onChange={(e) => onField(i, 'w', e.target.value)}
                      />
                      <span className="text-sm text-muted-foreground">×</span>
                    </>
                  )}
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={1}
                    placeholder={target.repsHint || (repsUnit === '秒' ? '秒数' : '次数')}
                    aria-label={`第 ${i + 1} 组次数`}
                    className="h-10 px-2 text-center text-base"
                    value={fieldValue(i, 'r', s.reps)}
                    onFocus={(e) => {
                      if (e.currentTarget.value === '0') e.currentTarget.select()
                    }}
                    onChange={(e) => onField(i, 'r', e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => removeSet(i)}
                    disabled={sets.length <= 1}
                    aria-label={`删除第 ${i + 1} 组`}
                    className="flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400 disabled:pointer-events-none disabled:opacity-30"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={addSet}
              className="mt-2 flex w-full items-center justify-center gap-1 rounded-xl border border-dashed border-orange-300 py-2.5 text-sm font-medium text-orange-600 transition-colors hover:bg-orange-500/10 dark:border-orange-500/40 dark:text-orange-400"
            >
              <Plus className="h-4 w-4" />
              加一组
            </button>
          </div>

          {/* 容量 + 清除/完成 */}
          <div className="flex items-center justify-between rounded-xl bg-muted/60 px-3 py-2.5">
            <span className="text-xs text-muted-foreground">
              {weighted
                ? volume > 0
                  ? `本次容量 ${volume.toLocaleString()} kg`
                  : '填重量和次数后自动计算容量'
                : `本次共 ${sets.reduce((sum, s) => sum + (s.reps ?? 0), 0)} ${repsUnit === '秒' ? '秒' : '次'}`}
            </span>
            <div className="flex items-center gap-2">
              {todayRec && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={handleClear}
                  className={
                    confirmClear
                      ? 'bg-red-500/15 text-red-600 hover:bg-red-500/20 dark:text-red-400'
                      : 'text-muted-foreground hover:text-red-600 dark:hover:text-red-400'
                  }
                >
                  {confirmClear ? '确认清除？' : '清除'}
                </Button>
              )}
              <Button size="sm" onClick={handleDone} className="bg-orange-600 text-white hover:bg-orange-700">
                完成
              </Button>
            </div>
          </div>

          {/* 本周历史：回看之前用的重量 */}
          {weekHistory.length > 0 && (
            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <History className="h-3.5 w-3.5" />
                本周记录
              </p>
              <div className="divide-y rounded-xl border">
                {weekHistory.map((r) => (
                  <div key={r.date} className="flex items-center justify-between px-3 py-2 text-xs">
                    <span className="text-muted-foreground">{logDateLabel(r.date)}</span>
                    <span className="font-medium">{summarizeSets(r.sets, loadType)}</span>
                    {weighted && totalVolume(r.sets) > 0 && (
                      <span className="text-muted-foreground">{totalVolume(r.sets).toLocaleString()} kg</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

const DAY_STYLE: Record<
  string,
  { label: string; icon: typeof Dumbbell; header: string; badge: string; ring: string }
> = {
  strength: {
    label: '力量训练',
    icon: Dumbbell,
    header: 'from-orange-500/15 to-orange-400/5',
    badge: 'bg-orange-500/15 text-orange-700 border-orange-200 dark:text-orange-300 dark:border-orange-500/30',
    ring: 'ring-orange-400',
  },
  sport: {
    label: '运动',
    icon: Trophy,
    header: 'from-emerald-500/15 to-emerald-400/5',
    badge: 'bg-emerald-500/15 text-emerald-700 border-emerald-200 dark:text-emerald-300 dark:border-emerald-500/30',
    ring: 'ring-emerald-400',
  },
  recovery: {
    label: '主动恢复',
    icon: Leaf,
    header: 'from-sky-500/15 to-sky-400/5',
    badge: 'bg-sky-500/15 text-sky-700 border-sky-200 dark:text-sky-300 dark:border-sky-500/30',
    ring: 'ring-sky-400',
  },
  rest: {
    label: '休息',
    icon: BedDouble,
    header: 'from-slate-400/10 to-slate-300/5',
    badge: 'bg-slate-500/10 text-slate-600 border-slate-200 dark:text-slate-300 dark:border-slate-500/30',
    ring: 'ring-slate-300',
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
        <DialogHeader className="border-b bg-gradient-to-r from-teal-500/10 to-transparent px-5 py-4 text-left">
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
                  className="flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors hover:border-teal-300 hover:bg-teal-500/5"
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

export default function WeeklyPlan({ weekPlan, setWeekPlan, checks, setChecks, setLogs, setSetLogs, feedbacks, onGoFeedback, profile, onRestStart, setActivity, focusToken, focusDayIdx }: Props) {
  const [confirmSource, setConfirmSource] = useState<'sunday' | 'advance' | 'early' | null>(null)
  const [confirmingCopy, setConfirmingCopy] = useState(false)
  // 日卡折叠：默认只展开今天（休息日再展开下次训练），避免 7 天全开成墙
  const todayIdx = (new Date().getDay() + 6) % 7
  const [expandedDays, setExpandedDays] = useState<number[]>(() =>
    defaultExpandedDayIndices(weekPlan.days, todayIdx),
  )
  // 若用户手动收起首页 CTA 跳过来的卡片，记录对应 token+di，避免被 render-time 强制锁死
  const [collapsedFocus, setCollapsedFocus] = useState<{ token: number; di: number } | null>(null)
  // 明细展开开关：把 adjustmentNote 换成「哪个动作、组数怎么变」的可读列表
  const [showDiff, setShowDiff] = useState(false)
  // 重量记录弹窗当前编辑的动作位置（day index + exercise index），null = 关闭
  const [loggerPos, setLoggerPos] = useState<{ di: number; ei: number } | null>(null)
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

  // 首页 CTA 目标日：仅在未被用户主动折叠时于渲染期并入展开集合，避免锁死且满足 hooks 规范
  const focusDi = focusToken ? (focusDayIdx ?? todayIdx) : null
  const focusSuppressed =
    collapsedFocus != null && collapsedFocus.token === focusToken && collapsedFocus.di === focusDi
  const visibleExpanded =
    focusDi != null && !focusSuppressed && !expandedDays.includes(focusDi)
      ? [...expandedDays, focusDi]
      : expandedDays

  const toggleDay = (di: number) => {
    if (focusToken && focusDi === di) {
      if (visibleExpanded.includes(di)) {
        setCollapsedFocus({ token: focusToken, di })
        setExpandedDays((prev) => prev.filter((x) => x !== di))
        return
      }
      setCollapsedFocus(null)
    }
    setExpandedDays((prev) => (prev.includes(di) ? prev.filter((x) => x !== di) : [...prev, di]))
  }

  useEffect(() => {
    if (focusDi == null || focusSuppressed) return
    const behavior: ScrollBehavior =
      typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        ? 'auto'
        : 'smooth'
    requestAnimationFrame(() => {
      document.getElementById(dayAnchorId(focusDi))?.scrollIntoView?.({ behavior, block: 'start' })
    })
  }, [focusToken, focusDi, focusSuppressed])

  // 动作替换：槽位就地更新（随 weekPlan 云同步、多端可见）。
  // 清除该槽位本周打卡——动作变了旧打卡不再成立；若原本已勾选，
  // 同步扣减当日活跃度保持训练日历一致。setLogs 按动作名索引：
  // 旧动作历史保留，新动作从零开始（有历史则「上次记录」正常预填）。
  // 「沿用本周」会带走替换结果；「生成下周 / 重新定制」按画像重新生成——替换是当周选择。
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
  const rescheduleToday = (todayIdx: number) => {
    const result = rescheduleTrainingDay(weekPlan, todayIdx)
    if (!result) {
      toast.error('本周已无可用休息日（周日建议保持休息复盘）')
      return
    }
    const checkedTodayCount =
      weekPlan.days[todayIdx]?.exercises.filter((_, ei) => checks[`${weekPlan.week}:${todayIdx}:${ei}`]).length ?? 0
    setWeekPlan(result.plan)
    setExpandedDays((prev) => (prev.includes(result.targetIdx) ? prev : [...prev, result.targetIdx]))
    setChecks((prev) => clearChecksForDays(prev, weekPlan.week, [todayIdx, result.targetIdx]))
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
    setExpandedDays(defaultExpandedDayIndices(next.days, todayIdx))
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
    setExpandedDays(defaultExpandedDayIndices(next.days, todayIdx))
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

  return (
    <div className="space-y-4">
      {showSundayReminder && (
        <Card className="overflow-hidden rounded-2xl border-0 bg-gradient-to-r from-amber-700 to-orange-700 text-white shadow-lg shadow-amber-900/20">
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
            <div className="flex flex-1 items-start gap-2 text-sm">
              <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 opacity-80" />
              <span className="text-white/90">今天是周日，本周即将结束，记得填写每周反馈并生成下周计划。</span>
            </div>
            <div className="flex gap-2">
              <Button
                onClick={onGoFeedback}
                variant="secondary"
                className="bg-white/15 text-white hover:bg-white/25 border border-white/30"
              >
                去填反馈
              </Button>
              <Button
                onClick={() => nextWeek('sunday')}
                variant={confirmSource === 'sunday' ? 'default' : 'secondary'}
                className={confirmSource === 'sunday' ? 'bg-white text-orange-700 hover:bg-white/90' : 'bg-white/15 text-white hover:bg-white/25 border border-white/30'}
              >
                {confirmSource === 'sunday' ? '再点一次确认' : '生成下周计划'}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
      {/* 进阶说明 + 生成下周 */}
      <Card className="overflow-hidden rounded-2xl border-0 bg-gradient-to-r from-sky-700 to-indigo-700 text-white shadow-lg shadow-sky-900/20">
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
          <div className="flex flex-1 flex-col gap-1 text-sm">
            <span className="flex items-start gap-2 text-white/90">
              <Info className="mt-0.5 h-4 w-4 shrink-0 opacity-80" />
              {planDiff && planDiff.changes.length > 0 ? (
                <span>
                  {summarizePlanDiff(planDiff)}
                  <span className="ml-1 text-xs text-white/90">（依据第 {weekPlan.week - 1} 周反馈）</span>
                </span>
              ) : (
                <span>{weekPlan.adjustmentNote}</span>
              )}
            </span>
            {planDiff && planDiff.changes.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => setShowDiff((v) => !v)}
                  className="ml-6 w-fit text-xs text-white/90 underline underline-offset-2 hover:text-white"
                >
                  {showDiff ? '收起明细' : `展开明细（${planDiff.changes.length} 处）`}
                </button>
                {showDiff && (
                  <ul className="ml-6 mt-1 space-y-1 text-xs text-white/85">
                    {planDiff.changes.slice(0, 8).map((c, i) => (
                      <li key={`${c.day}-${c.name}-${i}`} className="flex items-baseline justify-between gap-3">
                        <span className="truncate">
                          {c.day} · {c.name}
                        </span>
                        <span className="shrink-0 tabular-nums text-white/90">{describeChange(c)}</span>
                      </li>
                    ))}
                    {planDiff.changes.length > 8 && (
                      <li className="text-white/90">…另有 {planDiff.changes.length - 8} 处（同一天多个动作一起调整）</li>
                    )}
                  </ul>
                )}
              </>
            )}
          </div>
          {offerAdvance ? (
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                onClick={copyLast}
                variant={confirmingCopy ? 'default' : 'secondary'}
                className={confirmingCopy ? 'bg-white text-sky-700 hover:bg-white/90' : 'bg-white/15 text-white hover:bg-white/25 border border-white/30'}
              >
                <Copy className="mr-1 h-4 w-4" />
                {confirmingCopy ? '再点一次确认沿用' : '沿用本周计划'}
              </Button>
              <Button
                onClick={() => nextWeek('advance')}
                variant={confirmSource === 'advance' ? 'default' : 'secondary'}
                className={confirmSource === 'advance' ? 'bg-white text-sky-700 hover:bg-white/90' : 'bg-white/15 text-white hover:bg-white/25 border border-white/30'}
              >
                <ArrowRightCircle className="mr-1 h-4 w-4" />
                {confirmSource === 'advance' ? '再点一次确认进入下一周' : '完成本周，生成下周计划'}
              </Button>
            </div>
          ) : (
            <p className="text-xs text-white/90 sm:max-w-xs sm:text-right">
              本周进度 {weekPct}% · 完成一半后再生成下周
              <button
                type="button"
                onClick={() => nextWeek('early')}
                className="ml-2 underline underline-offset-2 hover:text-white"
              >
                {confirmSource === 'early' ? '再点确认' : '提前进入下周'}
              </button>
            </p>
          )}
        </CardContent>
      </Card>

      <div className="grid items-start gap-4 md:grid-cols-2">
        {weekPlan.days.map((day, di) => {
          const style = DAY_STYLE[day.type] ?? FALLBACK_STYLE
          const Icon = style.icon
          const doneCount = day.exercises.filter(
            (_, ei) => checks[`${weekPlan.week}:${di}:${ei}`],
          ).length
          const allDone = doneCount === day.exercises.length && day.exercises.length > 0
          const isToday = di === todayIdx
          const open = visibleExpanded.includes(di)
          return (
            <Card
              key={day.day}
              id={dayAnchorId(di)}
              className={`overflow-hidden rounded-2xl py-0 shadow-sm transition-shadow hover:shadow-md ${
                isToday ? `scroll-mt-24 ring-2 ${style.ring}` : 'scroll-mt-24'
              }`}
            >
              {/* 头部色条 */}
              {/* 头部即折叠开关：折叠时仍保留「周几 · 练什么 · 完成度」，不丢信息 */}
              <div className={`flex items-center bg-gradient-to-r transition-colors hover:brightness-[1.03] ${style.header}`}>
              <button
                type="button"
                onClick={() => toggleDay(di)}
                aria-expanded={open}
                aria-controls={`day-body-${di}`}
                className="flex min-w-0 flex-1 items-center gap-2.5 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${style.badge}`}>
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className={`font-semibold ${isToday ? 'text-orange-600 dark:text-orange-400' : ''}`}>{day.day}</span>
                    {isToday && (
                      <Badge className="bg-orange-600 text-white hover:bg-orange-600">今天</Badge>
                    )}
                  </div>
                  <p className="truncate text-xs text-muted-foreground">
                    {open
                      ? day.focus
                      : `${day.focus} · ${day.exercises.slice(0, 2).map((e) => e.name).join('、')}${
                          day.exercises.length > 2 ? '…' : ''
                        }`}
                  </p>
                </div>
                <Badge variant="outline" className={style.badge}>
                  {weekPlan.skippedDays?.[String(di)] ? '已顺延' : allDone ? '✓ 完成' : `${doneCount}/${day.exercises.length}`}
                </Badge>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? '' : '-rotate-90'}`}
                  aria-hidden
                />
              </button>
              {/* 顺延按钮不能嵌在头部 <button> 内（按钮嵌套非法），与折叠开关并列放在头部行 */}
              {isToday && day.type !== 'rest' && !weekPlan.skippedDays?.[String(di)] && (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="mr-2 h-10 w-10 shrink-0 text-muted-foreground hover:bg-background/60"
                  aria-label="顺延今日训练"
                  title="顺延到下一个休息日"
                  onClick={() => rescheduleToday(di)}
                >
                  <ArrowRightLeft className="h-4 w-4" />
                </Button>
              )}
              </div>

              {open && (
                <CardContent id={`day-body-${di}`} className="space-y-2 p-3">
                {day.exercises.map((ex, ei) => {
                  const checked = !!checks[`${weekPlan.week}:${di}:${ei}`]
                  const demo = getDemo(ex.name)
                  const target = parseSetTarget(ex.sets)
                  const todayRec = target ? getLogForDate(setLogs, ex.name, todayStr) : undefined
                  const lastRec = target ? getLastLogBefore(setLogs, ex.name, todayStr) : undefined
                  const loadType = target ? inferLoadType(ex) : null
                  // 入口文案按负荷类型区分：负重记重量，自重记次数，时间类记时长
                  const entryLabel = loadType === 'weighted' ? '记录重量' : loadType === 'timed' ? '记录时长' : '记录次数'
                  return (
                    <div
                      key={ei}
                      className={`rounded-xl border p-2 transition-colors ${
                        checked ? 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-500/30 dark:bg-emerald-500/10' : 'hover:bg-muted/50'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <label
                          className="flex flex-1 cursor-pointer items-start gap-3"
                          onClickCapture={(e) => {
                            clickPos.current = { x: e.clientX, y: e.clientY }
                          }}
                        >
                          <Checkbox
                            checked={checked}
                            onCheckedChange={() => toggle(di, ei)}
                            className="mt-0.5"
                          />
                          <span className="flex-1">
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
                      </div>
                      {target && (
                        <div className="mt-1.5 flex items-stretch gap-1.5 pl-8">
                          <button
                            type="button"
                            onClick={() => setLoggerPos({ di, ei })}
                            className={`flex min-w-0 flex-1 items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                              todayRec
                                ? 'border-emerald-200 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-300 dark:hover:bg-emerald-500/20'
                                : 'border-orange-200 bg-orange-500/5 text-orange-700 hover:bg-orange-500/15 dark:border-orange-500/30 dark:text-orange-300 dark:hover:bg-orange-500/20'
                            }`}
                          >
                            <Dumbbell className="h-3.5 w-3.5 shrink-0" />
                            {todayRec ? (
                              <>
                                <span className="truncate">本次：{summarizeSets(todayRec.sets, loadType ?? 'bodyweight')}</span>
                                <span className="ml-auto shrink-0 opacity-70">修改</span>
                              </>
                            ) : (
                              <>
                                <span>{entryLabel}</span>
                                {lastRec && (
                                  <span className="ml-auto flex shrink-0 items-center gap-1 font-normal opacity-70">
                                    <History className="h-3 w-3" />
                                    上次 {summarizeSets(lastRec.sets, loadType ?? 'bodyweight')}
                                  </span>
                                )}
                              </>
                            )}
                          </button>
                          {/* 组间休息：一键开始倒计时（悬浮计时器在 Home 层，切 tab 不中断） */}
                          {onRestStart && (
                            <button
                              type="button"
                              onClick={() => onRestStart()}
                              title="组间休息 75 秒"
                              aria-label={`开始组间休息计时（${ex.name}）`}
                              className="flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg border border-muted-foreground/20 px-3 text-muted-foreground transition-colors hover:border-teal-300 hover:bg-teal-500/10 hover:text-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:text-teal-300"
                            >
                              <Timer className="h-4 w-4" />
                            </button>
                          )}
                          {/* 换一个动作：同肌群平替（替换弹窗单实例渲染在列表下方） */}
                          <button
                            type="button"
                            onClick={() => setSwapPos({ di, ei })}
                            title="换一个动作"
                            aria-label={`为${ex.name}更换动作`}
                            className="flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg border border-muted-foreground/20 px-3 text-muted-foreground transition-colors hover:border-sky-300 hover:bg-sky-500/10 hover:text-sky-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:text-sky-300"
                          >
                            <ArrowLeftRight className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  )
                })}
                {day.tip && (
                  <p className="rounded-lg bg-muted/60 p-2 text-xs text-muted-foreground">💡 {day.tip}</p>
                )}
                </CardContent>
              )}
            </Card>
          )
        })}
      </div>

      {/* 重量记录弹窗：单实例渲染，避免每个动作各挂一个 Dialog */}
      {loggerPos &&
        (() => {
          const ex = weekPlan.days[loggerPos.di]?.exercises[loggerPos.ei]
          const target = ex ? parseSetTarget(ex.sets) : null
          if (!ex || !target) return null
          const records = setLogs[ex.name] ?? []
          return (
            <ExerciseLogDialog
              key={`${weekPlan.week}:${loggerPos.di}:${loggerPos.ei}:${ex.name}`}
              open
              onOpenChange={(o) => {
                if (!o) setLoggerPos(null)
              }}
              exerciseName={ex.name}
              target={target}
              loadType={inferLoadType(ex)}
              todayRec={getLogForDate(setLogs, ex.name, todayStr)}
              lastRec={getLastLogBefore(setLogs, ex.name, todayStr)}
              weekRecords={records.filter((r) => r.date >= weekPlan.startDate)}
              weekHistory={records
                .filter((r) => r.date >= weekPlan.startDate && r.date !== todayStr)
                .slice()
                .reverse()}
              historyRecords={records}
              todayStr={todayStr}
              onSave={(sets) => {
                setSetLogs((prev) =>
                  upsertExerciseLog(prev, ex.name, { date: todayStr, week: weekPlan.week, sets }),
                )
                // 记完这一组就等于做完了这个动作 → 自动打卡，省掉"记完再点一次勾"的重复操作
                const key = `${weekPlan.week}:${loggerPos.di}:${loggerPos.ei}`
                if (!checks[key]) toggle(loggerPos.di, loggerPos.ei)
              }}
              onClear={() => setSetLogs((prev) => removeExerciseLog(prev, ex.name, todayStr))}
              onRestStart={() => onRestStart?.()}
            />
          )
        })()}

      {/* 动作替换弹窗：单实例渲染，避免每个动作各挂一个 Dialog（与记录弹窗同模式） */}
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
            difficulty: weekPlan.week > 1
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
