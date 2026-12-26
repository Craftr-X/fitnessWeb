import { useState } from 'react'
import { ArrowLeft, ArrowRight, Dumbbell, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Slider } from '@/components/ui/slider'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { buildWeekPlanFromProfile, describeProfile } from '@/lib/planEngine'
import {
  applySportToTrainWeekdays,
  defaultTrainWeekdaysForProfile,
  normalizeTrainWeekdays,
  validateTrainWeekdays,
} from '@/lib/trainWeekdays'
import TrainWeekdaysPicker from '@/components/TrainWeekdaysPicker'
import type {
  Equipment,
  Experience,
  Gender,
  Profile,
  Sport,
  WeekPlan,
  WeightGoal,
} from '@/types'

type Step = 'basics' | 'details'

const STEPS: { key: Step; title: string; desc: string }[] = [
  { key: 'basics', title: '基础信息', desc: '先了解一下你的身体情况' },
  { key: 'details', title: '训练目标与偏好', desc: '你的目标、器械、频率和运动习惯' },
]

/** 可选伤病/不适部位 */
const INJURY_OPTIONS = ['膝盖', '肩', '腰 / 下背', '手腕', '脚踝'] as const

/** 把数值限定在 [lo, hi] 区间（防御性 clamp，NaN/Infinity 回退到 lo） */
const clamp = (v: number, lo: number, hi: number) =>
  Number.isFinite(v) ? Math.min(Math.max(v, lo), hi) : lo

interface Draft {
  gender: Gender
  age: number
  heightCm: number
  weightKg: number
  weightGoal: WeightGoal
  experience: Experience
  trainWeekdays: number[]
  equipment: Equipment
  sport: Sport
  sportHours: number
  injuries: string[]
}

interface Props {
  /** 已存在的 profile（老用户重新定制时回填），新用户为 undefined */
  existing?: Profile
  /** 完成回调：返回组装好的 profile 和匹配的初始计划 */
  onComplete: (profile: Profile, weekPlan: WeekPlan) => void
  /** 取消（仅老用户重新定制时显示） */
  onCancel?: () => void
  /** 嵌入模式：去掉全屏背景和卡片边框阴影，用于嵌进 Dialog 等容器 */
  embedded?: boolean
}

/**
 * 新用户引导 / 老用户重新定制。
 * 2 步向导：基础信息 → 训练目标与偏好。
 * 完成后调规则引擎生成个性化第 1 周计划。
 */
export default function Onboarding({ existing, onComplete, onCancel, embedded }: Props) {
  const [step, setStep] = useState<Step>('basics')
  const [preview, setPreview] = useState<{ profile: Profile; weekPlan: WeekPlan; quick: boolean } | null>(null)
  const [draft, setDraft] = useState<Draft>(() => ({
    gender: existing?.gender ?? 'male',
    age: existing?.age ?? 25,
    heightCm: existing?.heightCm ?? 170,
    weightKg: existing?.weightKg ?? 60,
    weightGoal: existing?.weightGoal ?? 'gain',
    experience: existing?.experience ?? 'beginner',
    trainWeekdays: defaultTrainWeekdaysForProfile(existing),
    equipment: existing?.equipment ?? 'none',
    sport: existing?.sport ?? 'none',
    sportHours: existing?.sportHours ?? 0,
    injuries: existing?.injuries ?? [],
  }))

  const stepIdx = STEPS.findIndex((s) => s.key === step)
  const progressPct = ((stepIdx + 1) / STEPS.length) * 100

  const isBasicsValid =
    draft.age >= 10 && draft.age <= 100 && draft.heightCm >= 100 && draft.heightCm <= 250 && draft.weightKg >= 25 && draft.weightKg <= 300

  const weekdayValidation = validateTrainWeekdays(draft.trainWeekdays, draft.sport, draft.sportHours)

  // details 步骤校验：星期选择合法且运动时长合理
  const isDetailsValid =
    weekdayValidation.valid &&
    (draft.sport === 'none' ? draft.sportHours === 0 : draft.sportHours >= 1 && draft.sportHours <= 6) &&
    Array.isArray(draft.injuries)

  const next = () => {
    if (step === 'basics') {
      if (!isBasicsValid) {
        toast.error('请检查基础信息填写是否合理')
        return
      }
      setStep('details')
    }
  }

  const back = () => {
    if (step === 'details') setStep('basics')
  }

  const makeProfile = (overrideWeekdays?: number[]): Profile => {
    // 防御性 clamp：即便 slider/radio 异常或外部注入，也保证写入的画像落在合法区间
    const heightCm = clamp(draft.heightCm, 100, 250)
    const weightKg = clamp(draft.weightKg, 25, 300)
    const age = clamp(draft.age, 10, 100)
    const sport: Sport = overrideWeekdays ? 'none' : draft.sport
    const sportHours = sport === 'none' ? 0 : clamp(draft.sportHours, 1, 6)
    const rawWeekdays = normalizeTrainWeekdays(overrideWeekdays ?? draft.trainWeekdays)
    const filteredWeekdays = sport === 'none' ? rawWeekdays : rawWeekdays.filter((d) => d !== 5)
    const trainWeekdays =
      filteredWeekdays.length >= 2 && filteredWeekdays.length <= (sport === 'none' ? 6 : 5)
        ? filteredWeekdays
        : [0, 2, 4]
    const trainDaysPerWeek = trainWeekdays.length
    return {
      ...(existing ?? { name: '我' }),
      gender: draft.gender,
      age,
      heightCm,
      weightKg,
      weightGoal: draft.weightGoal,
      experience: draft.experience,
      trainDaysPerWeek,
      trainWeekdays,
      equipment: draft.equipment,
      sport,
      sportHours,
      injuries: Array.isArray(draft.injuries) ? draft.injuries : [],
      onboarded: true,
    }
  }

  const finish = () => {
    const profile = makeProfile()
    const weekPlan = buildWeekPlanFromProfile(profile, 1)
    // 新用户先看到计划轮廓再正式开始，先让价值可见；老用户重定制仍直接提交。
    if (!existing) {
      setPreview({ profile, weekPlan, quick: false })
      return
    }
    onComplete(profile, weekPlan)
  }

  const previewQuick = () => {
    if (!isBasicsValid) {
      toast.error('请检查基础信息填写是否合理')
      return
    }
    const profile = makeProfile([0, 2, 4])
    setPreview({ profile, weekPlan: buildWeekPlanFromProfile(profile, 1), quick: true })
  }

  if (preview) {
    const previewCard = (
      <Card className={embedded ? 'w-full border-0 shadow-none' : 'w-full max-w-lg rounded-2xl shadow-lg'}>
        <CardHeader>
          <CardTitle>你的第 1 周计划已准备好</CardTitle>
          <CardDescription>
            {preview.quick
              ? '当前按默认画像（增肌 · 徒手 · 每周 3 天）生成，补充你的偏好后会更贴合。'
              : '先看看安排，再决定从哪一天开始。之后也可以随时重新定制。'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {(() => {
            const trainDays = preview.weekPlan.days.filter((d) => d.type !== 'rest')
            return (
              <>
                {trainDays.slice(0, 4).map((day) => (
                  <div key={day.day} className="rounded-xl border bg-muted/30 p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">{day.day} · {day.focus}</span>
                      <span className="text-xs text-muted-foreground">{day.exercises.length} 项</span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{day.exercises.slice(1, 3).map((e) => e.name).join('、')}</p>
                  </div>
                ))}
                {trainDays.length > 4 && (
                  <p className="text-xs text-muted-foreground">
                    另有 {trainDays.length - 4} 个训练日，开始后可在计划页查看全部 {trainDays.length} 天安排
                  </p>
                )}
              </>
            )
          })()}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <Button variant="ghost" onClick={() => setPreview(null)}>
              <ArrowLeft className="mr-1 h-4 w-4" /> 返回修改
            </Button>
            <div className="flex gap-2">
              {preview.quick ? (
                <>
                  <Button variant="outline" onClick={() => onComplete(preview.profile, preview.weekPlan)}>
                    按默认直接开练
                  </Button>
                  <Button onClick={() => { setPreview(null); setStep('details') }}>
                    继续完善偏好
                    <ArrowRight className="ml-1 h-4 w-4" />
                  </Button>
                </>
              ) : (
                <Button onClick={() => onComplete(preview.profile, preview.weekPlan)}>
                  开始第 1 周
                  <ArrowRight className="ml-1 h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    )
    if (embedded) return previewCard
    return <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-primary/5 via-background to-background p-4">{previewCard}</div>
  }

  const card = (
    <Card className={embedded ? 'w-full border-0 shadow-none' : 'w-full max-w-lg rounded-2xl shadow-lg'}>
        <CardHeader className="items-center text-center">
          <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-500 to-emerald-500 text-white shadow-md shadow-teal-500/30">
            <Dumbbell className="h-6 w-6" />
          </div>
          <CardTitle className="text-xl">{existing ? '重新定制计划' : '欢迎来到 FitUp'}</CardTitle>
          <CardDescription>{STEPS[stepIdx].desc}</CardDescription>
          <div className="mt-2 w-full">
            <Progress value={progressPct} className="h-1.5" />
            <p className="mt-1 text-xs text-muted-foreground">
              第 {stepIdx + 1} / {STEPS.length} 步
            </p>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {step === 'basics' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>性别</Label>
                <RadioGroup
                  value={draft.gender}
                  onValueChange={(v) => setDraft((d) => ({ ...d, gender: v as Gender }))}
                  className="grid grid-cols-2 gap-3"
                >
                  {(['male', 'female'] as const).map((g) => (
                    <label
                      key={g}
                      className="flex cursor-pointer items-center gap-2 rounded-xl border p-3 has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5"
                    >
                      <RadioGroupItem value={g} id={`gender-${g}`} />
                      <span className="text-sm">{g === 'male' ? '男' : '女'}</span>
                    </label>
                  ))}
                </RadioGroup>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="ob-age">年龄</Label>
                  <Input
                    id="ob-age"
                    type="number"
                    value={draft.age}
                    onChange={(e) => setDraft((d) => ({ ...d, age: Number(e.target.value) }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ob-height">身高 cm</Label>
                  <Input
                    id="ob-height"
                    type="number"
                    value={draft.heightCm}
                    onChange={(e) => setDraft((d) => ({ ...d, heightCm: Number(e.target.value) }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ob-weight">体重 kg</Label>
                  <Input
                    id="ob-weight"
                    type="number"
                    value={draft.weightKg}
                    onChange={(e) => setDraft((d) => ({ ...d, weightKg: Number(e.target.value) }))}
                  />
                </div>
              </div>
            </div>
          )}

          {step === 'details' && (
            <div className="space-y-5">
              <div className="space-y-2">
                <Label>你的主要目标</Label>
                <RadioGroup
                  value={draft.weightGoal}
                  onValueChange={(v) => setDraft((d) => ({ ...d, weightGoal: v as WeightGoal }))}
                  className="grid grid-cols-2 gap-3"
                >
                  {([
                    ['gain', '增肌', '增加肌肉量，让身体更结实'],
                    ['lose', '减脂', '减少脂肪，让线条更清晰'],
                    ['recomp', '塑形', '增肌减脂兼顾，改善体态'],
                    ['maintain', '保持', '维持现状，规律锻炼'],
                  ] as const).map(([val, title, desc]) => (
                    <label
                      key={val}
                      className="flex cursor-pointer flex-col gap-0.5 rounded-xl border p-3 has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5"
                    >
                      <span className="flex items-center gap-2">
                        <RadioGroupItem value={val} id={`goal-${val}`} />
                        <span className="text-sm font-medium">{title}</span>
                      </span>
                      <span className="pl-6 text-xs text-muted-foreground">{desc}</span>
                    </label>
                  ))}
                </RadioGroup>
              </div>

              <div className="space-y-2">
                <Label>训练经验</Label>
                <RadioGroup
                  value={draft.experience}
                  onValueChange={(v) => setDraft((d) => ({ ...d, experience: v as Experience }))}
                  className="grid grid-cols-2 gap-3"
                >
                  {([
                    ['beginner', '新手', '刚开始规律训练'],
                    ['intermediate', '进阶', '已有半年以上基础'],
                  ] as const).map(([val, title, desc]) => (
                    <label
                      key={val}
                      className="flex cursor-pointer flex-col gap-0.5 rounded-xl border p-3 has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5"
                    >
                      <span className="flex items-center gap-2">
                        <RadioGroupItem value={val} id={`exp-${val}`} />
                        <span className="text-sm font-medium">{title}</span>
                      </span>
                      <span className="pl-6 text-xs text-muted-foreground">{desc}</span>
                    </label>
                  ))}
                </RadioGroup>
              </div>

              <TrainWeekdaysPicker
                value={draft.trainWeekdays}
                onChange={(next) => setDraft((d) => ({ ...d, trainWeekdays: next }))}
                sport={draft.sport}
                sportHours={draft.sportHours}
              />

              <div className="space-y-2">
                <Label>可用器械</Label>
                <RadioGroup
                  value={draft.equipment}
                  onValueChange={(v) => setDraft((d) => ({ ...d, equipment: v as Equipment }))}
                  className="grid grid-cols-3 gap-3"
                >
                  {([
                    ['none', '无器械', '居家徒手'],
                    ['dumbbell', '哑铃', '含弹力带'],
                    ['gym', '健身房', '器械齐全'],
                  ] as const).map(([val, title, desc]) => (
                    <label
                      key={val}
                      className="flex cursor-pointer flex-col items-center gap-0.5 rounded-xl border p-3 text-center has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2"
                    >
                      <RadioGroupItem value={val} id={`eq-${val}`} className="sr-only" />
                      <span className="text-sm font-medium">{title}</span>
                      <span className="text-xs text-muted-foreground">{desc}</span>
                    </label>
                  ))}
                </RadioGroup>
              </div>

              <div className="space-y-2">
                <Label>专项运动（可选）</Label>
                <Select
                  value={draft.sport}
                  onValueChange={(v) => {
                    const nextSport = v as Sport
                    const nextHours = nextSport === 'none' ? 0 : draft.sportHours || 2
                    const { days, removedNote } = applySportToTrainWeekdays(
                      draft.trainWeekdays,
                      nextSport,
                      nextHours,
                    )
                    setDraft((d) => ({
                      ...d,
                      sport: nextSport,
                      sportHours: nextHours,
                      trainWeekdays: days,
                    }))
                    if (removedNote) toast.info(removedNote)
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="选择你常做的运动" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">不专门安排运动日</SelectItem>
                    <SelectItem value="badminton">羽毛球</SelectItem>
                    <SelectItem value="running">跑步</SelectItem>
                    <SelectItem value="cycling">骑行</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {draft.sport !== 'none' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label>每周运动时长</Label>
                    <span className="text-sm font-medium text-primary">{draft.sportHours} 小时</span>
                  </div>
                  <Slider
                    value={[draft.sportHours]}
                    min={1}
                    max={6}
                    step={1}
                    onValueChange={(v) => setDraft((d) => ({ ...d, sportHours: v[0] }))}
                  />
                </div>
              )}

              <div className="space-y-2">
                <Label>伤病 / 不适部位（可跳过）</Label>
                <ToggleGroup
                  type="multiple"
                  variant="outline"
                  value={draft.injuries}
                  onValueChange={(vals) => setDraft((d) => ({ ...d, injuries: vals }))}
                  className="flex flex-wrap gap-2"
                >
                  {INJURY_OPTIONS.map((opt) => (
                    <ToggleGroupItem key={opt} value={opt} className="rounded-full">
                      {opt}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
                <p className="text-xs text-muted-foreground">相关动作会自动替换或降阶</p>
              </div>

              {/* 预览 */}
              <div className="rounded-xl border bg-muted/30 p-3 text-sm">
                <p className="mb-1 flex items-center gap-1.5 font-medium">
                  <Sparkles className="h-4 w-4 text-primary" />
                  你的画像
                </p>
                <p className="text-muted-foreground">
                  {describeProfile({
                    ...draft,
                    trainDaysPerWeek: draft.trainWeekdays.length,
                    name: '我',
                  })}
                </p>
              </div>
            </div>
          )}

          {/* 导航按钮 */}
          <div className="flex items-center justify-between pt-2">
            <div>
              {step === 'basics' && onCancel ? (
                <Button variant="ghost" onClick={onCancel}>
                  <ArrowLeft className="mr-1 h-4 w-4" />
                  取消
                </Button>
              ) : stepIdx > 0 ? (
                <Button variant="ghost" onClick={back}>
                  <ArrowLeft className="mr-1 h-4 w-4" />
                  上一步
                </Button>
              ) : null}
            </div>
            {step === 'details' ? (
              <Button onClick={finish} disabled={!isDetailsValid}>
                <Sparkles className="mr-1 h-4 w-4" />
                {existing ? '重新生成计划' : '生成我的计划'}
              </Button>
            ) : (
              <div className="flex gap-2">
                {!existing && (
                  <Button variant="outline" onClick={previewQuick}>
                    先看计划
                  </Button>
                )}
                <Button onClick={next}>
                  下一步
                  <ArrowRight className="ml-1 h-4 w-4" />
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
  )

  if (embedded) return card

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-primary/5 via-background to-background p-4">
      {card}
    </div>
  )
}
