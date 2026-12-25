import { describe, expect, it } from 'vitest'
import {
  addExercise,
  buildExerciseCandidates,
  changeSetCount,
  editableGroupFromFocus,
  moveTrainingDay,
  removeExercise,
  replaceExercise,
} from '@/lib/planEdit'
import { diffFeedbackAdjustment } from '@/lib/planDiff'
import { buildWeekPlanFromProfile } from '@/lib/planEngine'
import type { ActivityMap, CheckMap, Exercise, Profile, WeekFeedback, WeekPlan } from '@/types'

const PROFILE: Profile = {
  name: '测试',
  heightCm: 175,
  onboarded: true,
  gender: 'male',
  age: 26,
  weightKg: 70,
  weightGoal: 'gain',
  experience: 'beginner',
  trainDaysPerWeek: 3,
  equipment: 'dumbbell',
  sport: 'none',
  sportHours: 0,
  injuries: [],
}

function makePlan(week = 1): WeekPlan {
  return {
    week,
    startDate: '2026-12-21',
    adjustmentNote: '测试计划',
    days: [
      {
        day: '周一',
        focus: '胸 + 三头',
        type: 'strength',
        exercises: [
          { name: '热身：开合跳 + 目标肌群动态拉伸', sets: '5 分钟' },
          { name: '哑铃卧推', sets: '3 组 × 8-12 次', loadType: 'weighted' },
          { name: '哑铃飞鸟', sets: '3 组 × 12-15 次', loadType: 'weighted' },
          { name: '胸部 + 三头静态拉伸', sets: '3 分钟' },
        ],
      },
      {
        day: '周二',
        focus: '休息 / 主动恢复',
        type: 'rest',
        exercises: [
          { name: '散步或轻松骑车', sets: '20-30 分钟' },
          { name: '全身拉伸', sets: '10 分钟' },
        ],
      },
      {
        day: '周三',
        focus: '背 + 二头',
        type: 'strength',
        exercises: [
          { name: '热身：开合跳 + 目标肌群动态拉伸', sets: '5 分钟' },
          { name: '单臂哑铃划船', sets: '3 组 × 10-12 次', loadType: 'weighted' },
        ],
      },
      {
        day: '周四',
        focus: '休息 / 主动恢复',
        type: 'rest',
        exercises: [{ name: '散步', sets: '20 分钟' }],
      },
      {
        day: '周五',
        focus: '腿 + 臀',
        type: 'strength',
        exercises: [
          { name: '热身：开合跳', sets: '5 分钟' },
          { name: '哑铃高脚杯深蹲', sets: '3 组 × 10-12 次', loadType: 'weighted' },
        ],
      },
      {
        day: '周六',
        focus: '羽毛球日（2 小时）',
        type: 'sport',
        exercises: [
          { name: '动态热身', sets: '10 分钟' },
          { name: '羽毛球训练 / 对抗', sets: '2 小时' },
        ],
      },
      {
        day: '周日',
        focus: '完全休息 + 本周复盘',
        type: 'rest',
        exercises: [
          { name: '充足睡眠', sets: '7-9 小时' },
          { name: '填写本周反馈 & 生成下周计划', sets: '在「每周反馈」页完成' },
        ],
      },
    ],
  }
}

const NEW_EX: Exercise = { name: '上斜哑铃卧推', sets: '3 组 × 10-12 次', loadType: 'weighted' }

describe('planEdit · addExercise', () => {
  it('有静态拉伸时插在末尾拉伸之前，避开开头的「热身：…动态拉伸」，并顺移 checks（中位置）', () => {
    const plan = makePlan(1)
    const checks: CheckMap = {
      '1:0:0': true, // 热身
      '1:0:1': true, // 卧推
      '1:0:3': true, // 静态拉伸（下标 3 -> 顺移到 4）
      '1:2:1': true, // 周三动作不受影响
      '2:0:3': true, // 其他周不受影响
    }
    const res = addExercise(plan, 0, NEW_EX, checks)
    expect(res.ok).toBe(true)
    if (!res.ok) return

    expect(res.plan.days[0].exercises.map((e) => e.name)).toEqual([
      '热身：开合跳 + 目标肌群动态拉伸',
      '哑铃卧推',
      '哑铃飞鸟',
      '上斜哑铃卧推',
      '胸部 + 三头静态拉伸',
    ])
    expect(res.checks).toEqual({
      '1:0:0': true,
      '1:0:1': true,
      '1:0:4': true,
      '1:2:1': true,
      '2:0:3': true,
    })
    // 原入参不被修改
    expect(plan.days[0].exercises).toHaveLength(4)
  })

  it('首位置插入（当天仅含静态拉伸时插在下标 0）并顺移全部已有 checks', () => {
    const plan = makePlan(1)
    plan.days[0].exercises = [{ name: '胸部静态拉伸', sets: '3 分钟' }]
    const checks: CheckMap = { '1:0:0': true }
    const res = addExercise(plan, 0, NEW_EX, checks)
    expect(res.ok).toBe(true)
    if (!res.ok) return

    expect(res.plan.days[0].exercises.map((e) => e.name)).toEqual(['上斜哑铃卧推', '胸部静态拉伸'])
    expect(res.checks).toEqual({ '1:0:1': true })
  })

  it('无静态拉伸时放到末尾，不误把热身动态拉伸当作静态拉伸（末位置）', () => {
    const plan = makePlan(1)
    // 周三只有热身（含"动态拉伸"字样）和划船，无静态拉伸
    const checks: CheckMap = { '1:2:0': true, '1:2:1': true }
    const res = addExercise(plan, 2, { name: '哑铃弯举', sets: '3 组 × 12-15 次' }, checks)
    expect(res.ok).toBe(true)
    if (!res.ok) return

    expect(res.plan.days[2].exercises.map((e) => e.name)).toEqual([
      '热身：开合跳 + 目标肌群动态拉伸',
      '单臂哑铃划船',
      '哑铃弯举',
    ])
    expect(res.checks).toEqual({ '1:2:0': true, '1:2:1': true })
  })

  it('同一天出现重名动作时拒绝添加并给出原因', () => {
    const plan = makePlan(1)
    const res = addExercise(plan, 0, { name: '哑铃卧推', sets: '3 组 × 8-12 次' }, {})
    expect(res.ok).toBe(false)
    if (res.ok) return
    expect(res.reason).toContain('哑铃卧推')
  })
})

describe('planEdit · removeExercise', () => {
  it('删除首/中/末位置可记组动作后，后续下标 checks 前移 -1，其余天与周不变', () => {
    // 1. 首位置（无热身，下标 0 为可记组动作）
    const firstPlan = makePlan(1)
    firstPlan.days[0].exercises = [
      { name: '哑铃卧推', sets: '3 组 × 8-12 次', loadType: 'weighted' },
      { name: '哑铃飞鸟', sets: '3 组 × 12-15 次', loadType: 'weighted' },
      { name: '胸部静态拉伸', sets: '3 分钟' },
    ]
    const rFirst = removeExercise(firstPlan, 0, 0, { '1:0:1': true, '1:0:2': true, '1:2:1': true })
    expect(rFirst.ok).toBe(true)
    if (rFirst.ok) {
      expect(rFirst.plan.days[0].exercises.map((e) => e.name)).toEqual(['哑铃飞鸟', '胸部静态拉伸'])
      expect(rFirst.checks).toEqual({ '1:0:0': true, '1:0:1': true, '1:2:1': true })
    }

    // 2. 中位置（下标 1）
    const midPlan = makePlan(1)
    const rMid = removeExercise(midPlan, 0, 1, { '1:0:0': true, '1:0:2': true, '1:0:3': true })
    expect(rMid.ok).toBe(true)
    if (rMid.ok) {
      expect(rMid.plan.days[0].exercises.map((e) => e.name)).toEqual([
        '热身：开合跳 + 目标肌群动态拉伸',
        '哑铃飞鸟',
        '胸部 + 三头静态拉伸',
      ])
      expect(rMid.checks).toEqual({ '1:0:0': true, '1:0:1': true, '1:0:2': true })
    }

    // 3. 末位置（无拉伸，最后一个元素）
    const endPlan = makePlan(1)
    endPlan.days[0].exercises = [
      { name: '哑铃卧推', sets: '3 组 × 8-12 次' },
      { name: '哑铃飞鸟', sets: '3 组 × 12-15 次' },
    ]
    const rEnd = removeExercise(endPlan, 0, 1, { '1:0:0': true })
    expect(rEnd.ok).toBe(true)
    if (rEnd.ok) {
      expect(rEnd.plan.days[0].exercises.map((e) => e.name)).toEqual(['哑铃卧推'])
      expect(rEnd.checks).toEqual({ '1:0:0': true })
    }
  })

  it('热身与拉伸不可删除，只剩 1 个可记组动作拒绝删除，已打卡动作拒绝删除', () => {
    const plan = makePlan(1)
    // 热身（下标 0）
    const rWarmup = removeExercise(plan, 0, 0, {})
    expect(rWarmup.ok).toBe(false)
    // 拉伸（下标 3）
    const rStretch = removeExercise(plan, 0, 3, {})
    expect(rStretch.ok).toBe(false)
    // 周三只有 1 个可记组动作（下标 1）
    const rLast = removeExercise(plan, 2, 1, {})
    expect(rLast.ok).toBe(false)
    if (!rLast.ok) expect(rLast.reason).toContain('至少保留')
    // 周一第 1 项已打卡
    const rChecked = removeExercise(plan, 0, 1, { '1:0:1': true })
    expect(rChecked.ok).toBe(false)
    if (!rChecked.ok) expect(rChecked.reason).toContain('已打卡')
  })
})

describe('planEdit · changeSetCount', () => {
  it('将组数钳制在 1–6，次数区间与秒数保持原样不变', () => {
    const plan = makePlan(1)
    plan.days[0].exercises.push({ name: '平板支撑', sets: '3 组 × 45-60 秒', loadType: 'timed' })

    const r5 = changeSetCount(plan, 0, 1, 5)
    expect(r5.ok).toBe(true)
    if (r5.ok) expect(r5.plan.days[0].exercises[1].sets).toBe('5 组 × 8-12 次')

    const rMin = changeSetCount(plan, 0, 1, 0)
    expect(rMin.ok).toBe(true)
    if (rMin.ok) expect(rMin.plan.days[0].exercises[1].sets).toBe('1 组 × 8-12 次')

    const rMax = changeSetCount(plan, 0, 1, 9)
    expect(rMax.ok).toBe(true)
    if (rMax.ok) expect(rMax.plan.days[0].exercises[1].sets).toBe('6 组 × 8-12 次')

    const rTimed = changeSetCount(plan, 0, 4, 2)
    expect(rTimed.ok).toBe(true)
    if (rTimed.ok) expect(rTimed.plan.days[0].exercises[4].sets).toBe('2 组 × 45-60 秒')
  })

  it('热身/拉伸等不可记组动作拒绝修改组数', () => {
    const plan = makePlan(1)
    const res = changeSetCount(plan, 0, 0, 4)
    expect(res.ok).toBe(false)
  })
})

describe('planEdit · moveTrainingDay', () => {
  it('挪到休息日：交换位置、修正周几、清除目标休息日打卡且不写 skippedDays', () => {
    const plan = makePlan(1)
    const checks: CheckMap = { '1:1:0': true, '1:1:1': true, '1:2:1': true }
    const res = moveTrainingDay(plan, 0, 1, checks)
    expect(res.ok).toBe(true)
    if (!res.ok) return

    expect(res.plan.days[0].type).toBe('rest')
    expect(res.plan.days[0].day).toBe('周一')
    expect(res.plan.days[1].type).toBe('strength')
    expect(res.plan.days[1].day).toBe('周二')
    expect(res.plan.days[1].focus).toBe('胸 + 三头')
    expect(res.plan.skippedDays).toBeUndefined()
    // 周二的休息打卡被清除，周三打卡保留
    expect(res.checks).toEqual({ '1:2:1': true })
  })

  it('挪到未打卡训练日：互换两天并修正 day 名称', () => {
    const plan = makePlan(1)
    const res = moveTrainingDay(plan, 0, 2, {})
    expect(res.ok).toBe(true)
    if (!res.ok) return

    expect(res.plan.days[0].day).toBe('周一')
    expect(res.plan.days[0].focus).toBe('背 + 二头')
    expect(res.plan.days[2].day).toBe('周三')
    expect(res.plan.days[2].focus).toBe('胸 + 三头')
    expect(res.plan.skippedDays).toBeUndefined()
  })

  it('挪到周日复盘日：原位变为普通休息日（休息 / 主动恢复），不写 skippedDays', () => {
    const plan = makePlan(1)
    const res = moveTrainingDay(plan, 0, 6, { '1:6:0': true })
    expect(res.ok).toBe(true)
    if (!res.ok) return

    expect(res.plan.days[0].type).toBe('rest')
    expect(res.plan.days[0].day).toBe('周一')
    expect(res.plan.days[0].focus).toBe('休息 / 主动恢复')
    expect(res.plan.days[0].exercises.some((e) => e.name.includes('本周反馈'))).toBe(false)
    expect(res.plan.days[6].type).toBe('strength')
    expect(res.plan.days[6].day).toBe('周日')
    expect(res.plan.days[6].focus).toBe('胸 + 三头')
    expect(res.plan.skippedDays).toBeUndefined()
    expect(res.checks['1:6:0']).toBeUndefined()
  })

  it('来源日有打卡或目标训练日有打卡时拒绝挪动并给出原因', () => {
    const plan = makePlan(1)
    const rFromChecked = moveTrainingDay(plan, 0, 1, { '1:0:1': true })
    expect(rFromChecked.ok).toBe(false)
    if (!rFromChecked.ok) expect(rFromChecked.reason).toContain('打卡')

    const rToChecked = moveTrainingDay(plan, 0, 2, { '1:2:1': true })
    expect(rToChecked.ok).toBe(false)
    if (!rToChecked.ok) expect(rToChecked.reason).toContain('打卡')
  })

  it('专项运动日也可以挪动到空闲日', () => {
    const plan = makePlan(1)
    const res = moveTrainingDay(plan, 5, 3, {})
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.plan.days[3].type).toBe('sport')
    expect(res.plan.days[3].day).toBe('周四')
    expect(res.plan.days[5].type).toBe('rest')
    expect(res.plan.days[5].day).toBe('周六')
  })

  it('挪到带「已顺延」标记的位置：清除目标位置标记，无关键保留', () => {
    const plan = makePlan(1)
    // 模拟此前把周一的训练「顺延今日训练」过，store 写入了 skippedDays['0']
    plan.skippedDays = { '0': true, '3': true }
    const res = moveTrainingDay(plan, 2, 0, {})
    expect(res.ok).toBe(true)
    if (!res.ok) return

    // 交换后周一已是训练日（背 + 二头），残留的「已顺延」标记必须清除
    expect(res.plan.days[0].type).toBe('strength')
    expect(res.plan.days[0].focus).toBe('背 + 二头')
    expect(res.plan.skippedDays?.['0']).toBeUndefined()
    // 无关的键原样保留
    expect(res.plan.skippedDays?.['3']).toBe(true)
  })

  it('来源位置带「已顺延」标记时，挪出后来源位置不再带标记', () => {
    const plan = makePlan(1)
    plan.skippedDays = { '2': true }
    const res = moveTrainingDay(plan, 2, 0, {})
    expect(res.ok).toBe(true)
    if (!res.ok) return

    expect(res.plan.days[2].type).toBe('strength')
    expect(res.plan.skippedDays?.['2']).toBeUndefined()
  })
})

describe('planEdit · replaceExercise & 肌群候选辅助', () => {
  it('替换已打卡动作时清除打卡并扣减当日 activity；未打卡时不扣减', () => {
    const plan = makePlan(1)
    const replacement: Exercise = { name: '哑铃上斜卧推', sets: '3 组 × 10-12 次', loadType: 'weighted' }
    const checks: CheckMap = { '1:0:0': true, '1:0:1': true }
    const activity: ActivityMap = { '2026-12-21': 2 }

    const r1 = replaceExercise({
      plan,
      dayIdx: 0,
      exIdx: 1,
      replacement,
      checks,
      activity,
      date: '2026-12-21',
    })
    expect(r1.ok).toBe(true)
    if (!r1.ok) return
    expect(r1.plan.days[0].exercises[1].name).toBe('哑铃上斜卧推')
    expect(r1.checks).toEqual({ '1:0:0': true })
    expect(r1.activity['2026-12-21']).toBe(1)

    const r2 = replaceExercise({
      plan,
      dayIdx: 0,
      exIdx: 2,
      replacement,
      checks: r1.checks,
      activity: r1.activity,
      date: '2026-12-21',
    })
    expect(r2.ok).toBe(true)
    if (!r2.ok) return
    expect(r2.activity['2026-12-21']).toBe(1)
  })

  it('editableGroupFromFocus 将 push/pull/fullbody 映射到 6 个基础肌群', () => {
    expect(editableGroupFromFocus('推（胸 / 肩 / 三头）')).toBe('chest')
    expect(editableGroupFromFocus('拉（背 / 二头）')).toBe('back')
    expect(editableGroupFromFocus('全身')).toBe('chest')
    expect(editableGroupFromFocus('腿 + 臀')).toBe('legs')
    expect(editableGroupFromFocus('手臂（二头 + 三头）')).toBe('arms')
  })

  it('buildExerciseCandidates 排除当天已有动作并按 profile/week 生成', () => {
    const list = buildExerciseCandidates({
      group: 'chest',
      profile: PROFILE,
      week: 1,
      excludeNames: ['哑铃卧推（地板/凳子）'],
    })
    expect(list.length).toBeGreaterThan(0)
    expect(list.some((e) => e.name === '哑铃卧推（地板/凳子）')).toBe(false)
  })
})

describe('planDiff · diffFeedbackAdjustment', () => {
  const FB_LOW: WeekFeedback = {
    week: 1,
    date: '2026-12-20',
    completion: 40,
    difficulty: 5,
    soreness: ['胸'],
    sleep: '良好',
    diet: '达标',
    note: '',
  }

  const FB_NORMAL: WeekFeedback = {
    week: 1,
    date: '2026-12-20',
    completion: 100,
    difficulty: 3,
    soreness: [],
    sleep: '良好',
    diet: '达标',
    note: '',
  }

  it('第 1 周或无对应周次/周期反馈时返回 null', () => {
    const w1 = buildWeekPlanFromProfile(PROFILE, 1)
    expect(diffFeedbackAdjustment(PROFILE, w1, [FB_LOW])).toBeNull()

    const w2 = buildWeekPlanFromProfile(PROFILE, 2, FB_LOW)
    expect(diffFeedbackAdjustment(PROFILE, w2, [])).toBeNull()
    expect(
      diffFeedbackAdjustment(PROFILE, { ...w2, cycleId: 'cycle-2' }, [FB_LOW]),
    ).toBeNull()
  })

  it('真实反馈调整正常保留', () => {
    const w2 = buildWeekPlanFromProfile(PROFILE, 2, FB_LOW)
    const diff = diffFeedbackAdjustment(PROFILE, w2, [FB_LOW])
    expect(diff).not.toBeNull()
    expect(diff!.changes.length).toBeGreaterThan(0)
    expect(diff!.direction).toBe('down')
  })

  it('基准本无反馈变化时，手动改组数不会被误报为「上周反馈调整」', () => {
    const w2 = buildWeekPlanFromProfile(PROFILE, 2, FB_NORMAL)
    // 手动把周一第 1 个可记组动作改为 5 组
    const edited = changeSetCount(w2, 0, 1, 5)
    expect(edited.ok).toBe(true)
    if (!edited.ok) return

    const diff = diffFeedbackAdjustment(PROFILE, edited.plan, [FB_NORMAL])
    expect(diff).not.toBeNull()
    expect(diff!.changes).toEqual([])
    expect(diff!.direction).toBe('none')
  })

  it('反馈原本减到 2 组，用户手动改回 4 组或 5 组时，该条不被误报为反馈调整', () => {
    const w2 = buildWeekPlanFromProfile(PROFILE, 2, FB_LOW)
    const rawDiff = diffFeedbackAdjustment(PROFILE, w2, [FB_LOW])!
    const firstChange = rawDiff.changes[0]
    const dayIdx = firstChange.dayIndex
    const exIdx = w2.days[dayIdx].exercises.findIndex((e) => e.name === firstChange.name)

    const edited = changeSetCount(w2, dayIdx, exIdx, 5)
    expect(edited.ok).toBe(true)
    if (!edited.ok) return

    const filtered = diffFeedbackAdjustment(PROFILE, edited.plan, [FB_LOW])!
    expect(
      filtered.changes.some((c) => c.dayIndex === dayIdx && c.name === firstChange.name),
    ).toBe(false)
    expect(filtered.changes.length).toBe(rawDiff.changes.length - 1)
  })
})

describe('planEdit · 独立补测边界', () => {
  it('addExercise：同名动作允许加到其他天（重名限制仅限同一天）', () => {
    const plan = makePlan(1)
    const res = addExercise(plan, 2, { name: '哑铃卧推', sets: '3 组 × 8-12 次' }, {})
    expect(res.ok).toBe(true)
    if (!res.ok) return

    expect(res.plan.days[2].exercises.some((e) => e.name === '哑铃卧推')).toBe(true)
    // 周一原有同名动作不受影响，入参未被修改
    expect(plan.days[0].exercises.some((e) => e.name === '哑铃卧推')).toBe(true)
    expect(plan.days[2].exercises.some((e) => e.name === '哑铃卧推')).toBe(false)
  })

  it('changeSetCount：非整数组数四舍五入（2.4 → 2、2.5 → 3），非有限值拒绝', () => {
    const plan = makePlan(1)

    const rDown = changeSetCount(plan, 0, 1, 2.4)
    expect(rDown.ok).toBe(true)
    if (rDown.ok) expect(rDown.plan.days[0].exercises[1].sets).toBe('2 组 × 8-12 次')

    const rUp = changeSetCount(plan, 0, 1, 2.5)
    expect(rUp.ok).toBe(true)
    if (rUp.ok) expect(rUp.plan.days[0].exercises[1].sets).toBe('3 组 × 8-12 次')

    const rNaN = changeSetCount(plan, 0, 1, NaN)
    expect(rNaN.ok).toBe(false)
    if (!rNaN.ok) expect(rNaN.reason).toContain('组数无效')

    const rInf = changeSetCount(plan, 0, 1, Infinity)
    expect(rInf.ok).toBe(false)
  })

  it('removeExercise：目标槽位键值为 false（未打卡）时允许删除，且该槽位键随删除移除不残留', () => {
    const plan = makePlan(1)
    plan.days[0].exercises = [
      { name: '哑铃卧推', sets: '3 组 × 8-12 次' },
      { name: '哑铃飞鸟', sets: '3 组 × 12-15 次' },
    ]
    const res = removeExercise(plan, 0, 0, { '1:0:0': false, '1:0:1': true, '1:2:0': true })
    expect(res.ok).toBe(true)
    if (!res.ok) return

    expect(res.plan.days[0].exercises.map((e) => e.name)).toEqual(['哑铃飞鸟'])
    // false 键随槽位删除，true 键前移一位，其余天不受影响
    expect(res.checks).toEqual({ '1:0:0': true, '1:2:0': true })
  })

  it('moveTrainingDay：同日、负数、越界、来源休息日、来源空动作日、目标运动日有打卡均拒绝', () => {
    const plan = makePlan(1)
    expect(moveTrainingDay(plan, 0, 0, {}).ok).toBe(false)
    expect(moveTrainingDay(plan, -1, 1, {}).ok).toBe(false)
    expect(moveTrainingDay(plan, 0, 7, {}).ok).toBe(false)
    expect(moveTrainingDay(plan, 7, 0, {}).ok).toBe(false)

    // 来源是休息日（周二）
    const rFromRest = moveTrainingDay(plan, 1, 0, {})
    expect(rFromRest.ok).toBe(false)
    if (!rFromRest.ok) expect(rFromRest.reason).toContain('仅训练日')

    // 来源是空动作的力量日（周四改为空 strength）
    const emptyPlan = makePlan(1)
    emptyPlan.days[3] = { day: '周四', focus: '空力量日', type: 'strength', exercises: [] }
    expect(moveTrainingDay(emptyPlan, 3, 0, {}).ok).toBe(false)

    // 目标是运动日（周六）且已有打卡 → 拒绝
    const rToSport = moveTrainingDay(plan, 0, 5, { '1:5:1': true })
    expect(rToSport.ok).toBe(false)
    if (!rToSport.ok) expect(rToSport.reason).toContain('打卡')
  })
})
