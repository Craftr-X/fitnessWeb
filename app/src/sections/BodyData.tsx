import { useEffect, useMemo, useRef, useState } from 'react'
import { format, subDays } from 'date-fns'
import { zhCN } from 'date-fns/locale'
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { CalendarCheck, LineChart as LineChartIcon, Plus, Trash2, TrendingUp } from 'lucide-react'
import { toast } from 'sonner'
import WeekCompareCard from '@/components/WeekCompareCard'
import { bmi, weightDeltaTone, weightToneClass } from '@/lib/store'
import { formatLocalDate, parseLocalDate } from '@/lib/date'
import {
  dayTrainingDetail,
  defaultSelectedTrainingDate,
  formatWorkoutSet,
  strengthChanges,
} from '@/lib/trainingHistory'
import { compareWeightEntries, dailyChartData, weightEntryKey } from '@/lib/weightChart'
import type {
  ActivityMap,
  CheckMap,
  ExerciseLogMap,
  WeekFeedback,
  WeekPlan,
  WeightEntry,
  WeightGoal,
} from '@/types'

interface Props {
  weights: WeightEntry[]
  setWeights: (v: WeightEntry[] | ((p: WeightEntry[]) => WeightEntry[])) => void
  heightCm: number
  /** 每日训练活跃度（训练日历数据源） */
  activity: ActivityMap
  feedbacks: WeekFeedback[]
  /** 体重目标，用于近 7 天变化的方向着色（减脂降为绿、增肌涨为绿） */
  weightGoal?: WeightGoal
  /** 周对比数据源（可选，兼容独立单测） */
  weekPlan?: WeekPlan
  checks?: CheckMap
  /** 动作组记录（可选，兼容独立单测） */
  setLogs?: ExerciseLogMap
  /** 从今日页「记一笔」进入时递增，触发自动聚焦 #bd-weight */
  focusWeightToken?: number
  onWeightFocused?: () => void
}

function StrengthChangesCard({ setLogs }: { setLogs: ExerciseLogMap }) {
  const items = useMemo(() => strengthChanges(setLogs, 5), [setLogs])

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex flex-wrap items-baseline justify-between gap-2 text-base">
          <span className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            力量变化
          </span>
          <span className="text-xs font-normal text-muted-foreground">
            按每个动作最近 30 次记录
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            同一动作记满 2 次后显示
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {items.map((item) => {
              const deltaText =
                item.delta > 0
                  ? `+${item.delta} kg`
                  : item.delta < 0
                    ? `${item.delta} kg`
                    : '持平'
              const deltaClass =
                item.delta > 0
                  ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                  : 'font-medium text-foreground'
              return (
                <li
                  key={item.name}
                  className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5 text-sm first:pt-0 last:pb-0"
                >
                  <span className="min-w-0 flex-1 truncate font-medium">{item.name}</span>
                  <div className="flex shrink-0 items-baseline gap-2.5 tabular-nums">
                    <span className="text-muted-foreground">
                      {item.startWeight} → {item.latestWeight} kg
                    </span>
                    <span className={deltaClass}>{deltaText}</span>
                    <span className="text-xs text-muted-foreground">
                      {formatLocalDate(item.latestDate, 'M月d日')}
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

/**
 * 训练日历卡片：月历上标记 训练日（底色加粗）/ 今天（边框环）/ 选中日（主色实心）/
 * 称重（橙点）/ 每周反馈（蓝点），支持单日点选查看当天训练明细与底部当月统计。
 */
function TrainingCalendarCard({
  activity,
  weights,
  feedbacks,
  setLogs,
}: {
  activity: ActivityMap
  weights: WeightEntry[]
  feedbacks: WeekFeedback[]
  setLogs: ExerciseLogMap
}) {
  const todayStr = format(new Date(), 'yyyy-MM-dd')
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    defaultSelectedTrainingDate(setLogs, activity, todayStr),
  )
  // 受控展示月份：初始对齐默认选中日，翻月时不改变选中日
  const [month, setMonth] = useState<Date>(
    () => parseLocalDate(selectedDate) ?? new Date(),
  )
  const keyOf = (d: Date) => format(d, 'yyyy-MM-dd')
  const weighDates = useMemo(() => new Set(weights.map((w) => w.date)), [weights])
  const feedbackDates = useMemo(() => new Set(feedbacks.map((f) => f.date)), [feedbacks])
  const loggedDates = useMemo(() => {
    const dates = new Set<string>()
    for (const records of Object.values(setLogs)) {
      for (const rec of records) {
        if (rec.sets.length > 0) dates.add(rec.date)
      }
    }
    return dates
  }, [setLogs])
  const isTrained = (key: string) => (activity[key] ?? 0) > 0 || loggedDates.has(key)

  const selectedObj = useMemo(() => parseLocalDate(selectedDate) ?? undefined, [selectedDate])
  const detail = useMemo(
    () => dayTrainingDetail(setLogs, activity, selectedDate),
    [setLogs, activity, selectedDate],
  )
  const selectedLabel = formatLocalDate(selectedDate, 'M月d日')

  const stats = useMemo(() => {
    const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
    let trained = 0
    let weigh = 0
    let fb = 0
    for (let i = 1; i <= daysInMonth; i++) {
      const key = format(new Date(month.getFullYear(), month.getMonth(), i), 'yyyy-MM-dd')
      if ((activity[key] ?? 0) > 0 || loggedDates.has(key)) trained += 1
      if (weighDates.has(key)) weigh += 1
      if (feedbackDates.has(key)) fb += 1
    }
    return { trained, weigh, fb }
  }, [month, activity, loggedDates, weighDates, feedbackDates])

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <CalendarCheck className="h-4 w-4 text-teal-500" /> 训练日历
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-col items-center gap-3">
          <div className="w-full max-w-sm">
            <Calendar
              locale={zhCN}
              mode="single"
              selected={selectedObj}
              onSelect={(d) => {
                if (d) setSelectedDate(keyOf(d))
              }}
              month={month}
              onMonthChange={setMonth}
              classNames={{
                today: 'rounded-md ring-1 ring-inset ring-primary/75 font-semibold',
              }}
              modifiers={{
                trained: (d) => isTrained(keyOf(d)),
                weighIn: (d) => weighDates.has(keyOf(d)),
                feedback: (d) => feedbackDates.has(keyOf(d)),
              }}
              modifiersClassNames={{
                trained:
                  'rounded-md bg-teal-500/20 font-bold text-teal-800 dark:bg-teal-500/25 dark:text-teal-200',
                weighIn: 'rdp-dot-weigh relative',
                feedback: 'rdp-dot-feedback relative',
              }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded bg-teal-500/30 border border-teal-500/40" />训练日
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded ring-1 ring-primary/75" />今天
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded bg-primary" />选中
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-orange-500" />称重
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-sky-500" />每周反馈
            </span>
          </div>
          <p className="text-center text-xs text-muted-foreground">
            本月训练 {stats.trained} 天 · 称重 {stats.weigh} 次 · 反馈 {stats.fb} 次
          </p>
        </div>

        <div className="border-t pt-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-sm font-semibold">
              {selectedLabel}
              {selectedDate === todayStr ? '（今天）' : ''} 训练明细
            </span>
            {detail.exercises.length > 0 && (
              <span className="text-xs text-muted-foreground">
                {detail.exercises.length} 个动作
              </span>
            )}
          </div>

          {detail.exercises.length > 0 ? (
            <div className="space-y-2">
              {detail.exercises.map((ex) => (
                <div key={ex.name} className="rounded-lg border bg-muted/30 px-3 py-2">
                  <div className="mb-1.5 text-sm font-medium">{ex.name}</div>
                  <div className="flex flex-wrap gap-1.5">
                    {ex.sets.map((s, idx) => (
                      <Badge key={idx} variant="secondary" className="font-normal tabular-nums">
                        {formatWorkoutSet(s, ex.timed)}
                      </Badge>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : detail.activityCount > 0 ? (
            <p className="rounded-lg bg-muted/40 px-3 py-3 text-sm text-muted-foreground">
              完成 {detail.activityCount} 项，没有记录组数
            </p>
          ) : (
            <p className="rounded-lg bg-muted/40 px-3 py-3 text-sm text-muted-foreground">
              这天没有训练记录
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

export default function BodyData({
  weights,
  setWeights,
  heightCm,
  activity,
  feedbacks,
  weightGoal,
  weekPlan,
  checks,
  setLogs = {},
  focusWeightToken,
  onWeightFocused,
}: Props) {
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [time, setTime] = useState(format(new Date(), 'HH:mm'))
  const [weight, setWeight] = useState('')
  const [bodyFat, setBodyFat] = useState('')
  const [range, setRange] = useState<'7' | '30' | 'all'>('30')
  const weightInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!focusWeightToken) return
    const el = weightInputRef.current
    if (!el) return
    el.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
    el.focus()
    onWeightFocused?.()
  }, [focusWeightToken, onWeightFocused])

  const sorted = useMemo(
    () => [...weights].sort(compareWeightEntries),
    [weights],
  )

  // 趋势图一天一个点：窗口过滤 + 按天聚合（同天取最后一条）见 weightChart.ts
  const chartData = useMemo(() => dailyChartData(weights, range), [weights, range])

  const latest = sorted[sorted.length - 1]
  const weekAgo = useMemo(() => {
    const cutoff = format(subDays(new Date(), 7), 'yyyy-MM-dd')
    const past = sorted.filter((e) => e.date <= cutoff)
    return past[past.length - 1]
  }, [sorted])
  const weekDelta = latest && weekAgo && latest.date !== weekAgo.date ? latest.weight - weekAgo.weight : null
  const weekTone = weekDelta == null ? 'neutral' : weightDeltaTone(weightGoal, weekDelta)

  const addEntry = () => {
    const w = parseFloat(weight)
    if (!date || Number.isNaN(w)) {
      toast.error('请填写有效的日期和体重')
      return
    }
    if (w < 20 || w > 300) {
      toast.error('体重需在 20–300 kg 之间')
      return
    }
    const hasFat = bodyFat.trim() !== ''
    const bf = hasFat ? parseFloat(bodyFat) : null
    if (hasFat && (bf == null || Number.isNaN(bf) || bf < 3 || bf > 60)) {
      toast.error('体脂率需在 3%–60% 之间')
      return
    }
    const entry: WeightEntry = {
      date,
      time: time || undefined,
      weight: Math.round(w * 100) / 100,
      bodyFat: bf == null ? null : Math.round(bf * 10) / 10,
    }
    setWeights((prev) => {
      // 同一日期+时间覆盖，否则新增（同一天早晚可各记一条）
      const rest = prev.filter((e) => weightEntryKey(e) !== weightEntryKey(entry))
      return [...rest, entry].sort(compareWeightEntries)
    })
    setWeight('')
    setBodyFat('')
    toast.success('已保存身体数据')
  }

  const remove = (key: string) => setWeights((prev) => prev.filter((e) => weightEntryKey(e) !== key))

  return (
    <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
      <div className="min-w-0 space-y-4 lg:col-span-6">
        {/* 本周 vs 上周（从今日页迁入，不含反馈按钮） */}
        {weekPlan && checks && (
          <WeekCompareCard
            weekPlan={weekPlan}
            checks={checks}
            feedbacks={feedbacks}
            weights={weights}
            activity={activity}
            weightGoal={weightGoal}
          />
        )}

        <StrengthChangesCard setLogs={setLogs} />

        {/* 训练日历：打卡/称重/反馈的月度回看 + 单日明细 */}
        <TrainingCalendarCard
          activity={activity}
          weights={weights}
          feedbacks={feedbacks}
          setLogs={setLogs}
        />
      </div>

      <div className="min-w-0 space-y-4 lg:col-span-6">
        {/* 录入 */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex flex-wrap items-center gap-x-2 gap-y-1 text-base">
            <Plus className="h-4 w-4 text-orange-500" /> 记录身体数据
            <span className="text-xs font-normal text-muted-foreground">
              同一天可记多次（如早/晚各一次），建议早晨空腹上秤数据最稳定
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              addEntry()
            }}
            className="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap"
          >
            <div className="col-span-2 space-y-1 sm:col-span-1">
              <Label htmlFor="bd-date">日期</Label>
              <Input id="bd-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full sm:w-40" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="bd-time">时间</Label>
              <Input id="bd-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} className="w-full sm:w-28" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="bd-weight">体重 (kg)</Label>
              <Input
                ref={weightInputRef}
                id="bd-weight"
                type="number"
                step="0.01"
                placeholder="如 72.5"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                className="w-full sm:w-28"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="bd-fat">体脂率 (%) 可选</Label>
              <Input
                id="bd-fat"
                type="number"
                step="0.1"
                placeholder="电子秤数据"
                value={bodyFat}
                onChange={(e) => setBodyFat(e.target.value)}
                className="w-full sm:w-28"
              />
            </div>
            <div className="space-y-1">
              <Label>BMI（自动计算）</Label>
              <div className="flex h-9 w-full items-center justify-center rounded-md border bg-muted/60 text-sm font-semibold sm:w-24">
                {(() => {
                  const w = parseFloat(weight)
                  return !isNaN(w) && w > 0 ? bmi(w, heightCm).toFixed(1) : '—'
                })()}
              </div>
            </div>
            <Button type="submit" className="col-span-2 bg-primary text-primary-foreground hover:bg-primary/90 sm:col-span-1">
              <Plus className="mr-1 h-4 w-4" /> 保存
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* 趋势图 */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            <span className="flex items-center gap-2">
              <LineChartIcon className="h-4 w-4 text-sky-500" /> 趋势
            </span>
            <span className="ml-auto flex gap-1.5 sm:gap-2">
              <Button size="sm" variant={range === '7' ? 'default' : 'outline'} onClick={() => setRange('7')}>
                近 7 天
              </Button>
              <Button size="sm" variant={range === '30' ? 'default' : 'outline'} onClick={() => setRange('30')}>
                近 30 天
              </Button>
              <Button size="sm" variant={range === 'all' ? 'default' : 'outline'} onClick={() => setRange('all')}>
                全部
              </Button>
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {/* 统计摘要 */}
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg bg-muted/60 p-3 text-center">
              <div className="text-xl font-bold">{latest ? latest.weight.toFixed(2) : '—'} kg</div>
              <div className="text-xs text-muted-foreground">{latest ? '最新体重' : '还没有体重记录'}</div>
            </div>
            <div className="rounded-lg bg-muted/60 p-3 text-center">
              <div className="text-xl font-bold">
                {latest?.bodyFat ? `${latest.bodyFat.toFixed(1)}%` : '—'}
              </div>
              <div className="text-xs text-muted-foreground">{latest?.bodyFat ? '最新体脂率' : '记录体脂后显示'}</div>
            </div>
            <div className="rounded-lg bg-muted/60 p-3 text-center">
              <div className={`text-xl font-bold ${weightToneClass(weekTone, '')}`}>
                {weekDelta == null ? '—' : `${weekDelta >= 0 ? '+' : ''}${weekDelta.toFixed(2)} kg`}
              </div>
              <div className="text-xs text-muted-foreground">{weekDelta == null ? '满 7 天后显示' : '近 7 天变化'}</div>
            </div>
            <div className="rounded-lg bg-muted/60 p-3 text-center">
              <div className="text-xl font-bold">{latest ? bmi(latest.weight, heightCm).toFixed(1) : '—'}</div>
              <div className="text-xs text-muted-foreground">{latest ? '当前 BMI' : '填体重后自动计算'}</div>
            </div>
          </div>

          {chartData.length >= 2 ? (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="date" fontSize={12} tick={{ fill: 'hsl(var(--muted-foreground))' }} stroke="hsl(var(--border))" />
                  <YAxis yAxisId="w" domain={['dataMin - 1', 'dataMax + 1']} fontSize={12} tickFormatter={(v: number) => v.toFixed(1)} tick={{ fill: 'hsl(var(--muted-foreground))' }} stroke="hsl(var(--border))" />
                  <YAxis yAxisId="f" orientation="right" domain={['dataMin - 2', 'dataMax + 2']} fontSize={12} hide={!chartData.some((d) => d.体脂 != null)} tick={{ fill: 'hsl(var(--muted-foreground))' }} stroke="hsl(var(--border))" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'hsl(var(--popover))',
                      border: '1px solid hsl(var(--border))',
                      borderRadius: 'var(--radius)',
                      color: 'hsl(var(--popover-foreground))',
                    }}
                    labelStyle={{ color: 'hsl(var(--popover-foreground))' }}
                  />
                  <Legend />
                  <Line yAxisId="w" type="monotone" dataKey="体重" stroke="#f97316" strokeWidth={2} dot={{ r: 3 }} unit=" kg" />
                  <Line yAxisId="f" type="monotone" dataKey="体脂" stroke="#0ea5e9" strokeWidth={2} dot={{ r: 3 }} unit=" %" connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="py-10 text-center text-sm text-muted-foreground">
              至少记录 2 天数据后，这里会显示体重 / 体脂趋势图。
            </p>
          )}
          <p className="mt-2 text-xs text-muted-foreground">
            {weightGoal === 'lose'
              ? '减脂期理想节奏：体重每周下降约 0.25-0.5 kg，体脂率稳步降低。短期 1-2 天的波动大多是水分，不用焦虑。'
              : weightGoal === 'recomp' || weightGoal === 'maintain'
                ? '塑形/保持期理想节奏：体重维持平稳，重点关注体脂率与力量表现。短期 1-2 天的波动大多是水分，不用焦虑。'
                : '增肌期理想节奏：体重每周上涨约 0.1-0.25 kg，体脂率尽量保持稳定。短期 1-2 天的波动大多是水分，不用焦虑。'}
          </p>
        </CardContent>
      </Card>

      </div>

      {/* 历史记录 */}
      <div className="min-w-0 lg:col-span-12">
        <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">历史记录 <Badge variant="secondary">{sorted.length} 条</Badge></CardTitle>
        </CardHeader>
        <CardContent>
          {/* 390px 窄屏使用紧凑卡片行，完整呈现 BMI 与删除按钮，不横向裁切 */}
          <div className="space-y-2 sm:hidden">
            {[...sorted].reverse().slice(0, 15).map((e) => {
              const dateText = formatLocalDate(e.date, 'yyyy年M月d日')
              return (
                <div key={weightEntryKey(e)} className="flex items-center justify-between gap-2 rounded-xl border p-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <span className="font-semibold tabular-nums">
                        {e.weight.toFixed(2)}
                        <span className="ml-0.5 text-xs font-normal text-muted-foreground">kg</span>
                      </span>
                      {e.bodyFat != null && (
                        <span className="text-xs text-muted-foreground tabular-nums">体脂 {e.bodyFat.toFixed(1)}%</span>
                      )}
                      <span className="text-xs text-muted-foreground tabular-nums">
                        BMI {bmi(e.weight, heightCm).toFixed(1)}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {dateText} {e.time ?? ''}
                    </p>
                  </div>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-11 w-11 shrink-0"
                    aria-label={`删除 ${dateText} 体重记录`}
                    onClick={() => remove(weightEntryKey(e))}
                  >
                    <Trash2 className="h-4 w-4 text-muted-foreground" />
                  </Button>
                </div>
              )
            })}
          </div>
          <div className="hidden sm:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>日期</TableHead>
                  <TableHead>时间</TableHead>
                  <TableHead className="text-right">体重 (kg)</TableHead>
                  <TableHead className="text-right">体脂 (%)</TableHead>
                  <TableHead className="text-right">BMI</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...sorted].reverse().slice(0, 15).map((e) => {
                  const dateText = formatLocalDate(e.date, 'yyyy年M月d日')
                  return (
                    <TableRow key={weightEntryKey(e)}>
                      <TableCell>{dateText}</TableCell>
                      <TableCell>{e.time ?? '—'}</TableCell>
                      <TableCell className="text-right">{e.weight.toFixed(2)}</TableCell>
                      <TableCell className="text-right">{e.bodyFat != null ? e.bodyFat.toFixed(1) : '—'}</TableCell>
                      <TableCell className="text-right">{bmi(e.weight, heightCm).toFixed(1)}</TableCell>
                      <TableCell>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-11 w-11"
                          aria-label={`删除 ${dateText} 体重记录`}
                          onClick={() => remove(weightEntryKey(e))}
                        >
                          <Trash2 className="h-4 w-4 text-muted-foreground" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
          {sorted.length > 15 && (
            <p className="mt-2 text-center text-xs text-muted-foreground">仅显示最近 15 条，共 {sorted.length} 条</p>
          )}
        </CardContent>
      </Card>
      </div>
    </div>
  )
}
