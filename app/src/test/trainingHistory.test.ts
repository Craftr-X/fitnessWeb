import { describe, expect, it } from 'vitest'
import {
  dayTrainingDetail,
  defaultSelectedTrainingDate,
  formatWorkoutSet,
  isTimedExercise,
  strengthChanges,
} from '@/lib/trainingHistory'
import type { ActivityMap, ExerciseLogMap } from '@/types'

describe('isTimedExercise', () => {
  it('识别主池、备用池与伤病替代池中的时间类动作', () => {
    expect(isTimedExercise('平板支撑')).toBe(true)
    expect(isTimedExercise('靠墙静蹲')).toBe(true)
  })

  it('自重动作、负重动作与未知动作均返回 false（按次数处理）', () => {
    expect(isTimedExercise('俯卧撑（跪姿可退阶）')).toBe(false)
    expect(isTimedExercise('哑铃卧推（地板/凳子）')).toBe(false)
    expect(isTimedExercise('自定义未知动作')).toBe(false)
  })
})

describe('formatWorkoutSet', () => {
  it('按负重、纯重量、自重次数、时间秒数与空组分别格式化', () => {
    expect(formatWorkoutSet({ weightKg: 20, reps: 10 }, false)).toBe('20kg×10')
    expect(formatWorkoutSet({ weightKg: 22.5, reps: null }, false)).toBe('22.5kg')
    expect(formatWorkoutSet({ weightKg: null, reps: 10 }, false)).toBe('10 次')
    expect(formatWorkoutSet({ weightKg: 0, reps: 12 }, false)).toBe('12 次')
    expect(formatWorkoutSet({ weightKg: null, reps: 45 }, true)).toBe('45 秒')
    expect(formatWorkoutSet({ weightKg: null, reps: null }, false)).toBe('—')
    expect(formatWorkoutSet({ weightKg: null, reps: null }, true)).toBe('—')
  })
})

describe('dayTrainingDetail', () => {
  it('返回指定日期含有效组的动作，附带 timed 标记并按中文名称升序排序，不修改入参', () => {
    const setLogs: ExerciseLogMap = {
      平板支撑: [
        { date: '2026-12-20', week: 2, sets: [{ weightKg: null, reps: 45 }] },
      ],
      哑铃卧推: [
        {
          date: '2026-12-20',
          week: 2,
          sets: [
            { weightKg: 20, reps: 10 },
            { weightKg: 22.5, reps: 8 },
          ],
        },
      ],
      空组动作: [{ date: '2026-12-20', week: 2, sets: [] }],
      另一天动作: [{ date: '2026-12-19', week: 2, sets: [{ weightKg: 15, reps: 12 }] }],
    }
    const activity: ActivityMap = { '2026-12-20': 4 }
    const snapshot = JSON.stringify(setLogs)

    const detail = dayTrainingDetail(setLogs, activity, '2026-12-20')

    expect(detail.date).toBe('2026-12-20')
    expect(detail.activityCount).toBe(4)
    expect(detail.exercises.map((e) => e.name)).toEqual(
      ['平板支撑', '哑铃卧推'].sort((a, b) => a.localeCompare(b, 'zh-CN')),
    )
    expect(detail.exercises.find((e) => e.name === '平板支撑')).toEqual({
      name: '平板支撑',
      timed: true,
      sets: [{ weightKg: null, reps: 45 }],
    })
    expect(detail.exercises.find((e) => e.name === '哑铃卧推')).toEqual({
      name: '哑铃卧推',
      timed: false,
      sets: [
        { weightKg: 20, reps: 10 },
        { weightKg: 22.5, reps: 8 },
      ],
    })
    expect(JSON.stringify(setLogs)).toBe(snapshot)
  })

  it('仅打卡无组记录时返回空 exercises 与 activityCount', () => {
    const detail = dayTrainingDetail({}, { '2026-12-18': 3 }, '2026-12-18')
    expect(detail).toEqual({
      date: '2026-12-18',
      exercises: [],
      activityCount: 3,
    })
  })

  it('空白日与负数活跃度均收敛为 0', () => {
    expect(dayTrainingDetail({}, { '2026-12-17': -2 }, '2026-12-17')).toEqual({
      date: '2026-12-17',
      exercises: [],
      activityCount: 0,
    })
    expect(dayTrainingDetail({}, {}, '2026-12-16')).toEqual({
      date: '2026-12-16',
      exercises: [],
      activityCount: 0,
    })
  })
})

describe('strengthChanges', () => {
  it('过滤不足 2 次有效重量的动作与旧记录空重量场次，支持非顺序日期与浮点差值', () => {
    const setLogs: ExerciseLogMap = {
      单次卧推: [
        { date: '2026-12-10', week: 1, sets: [{ weightKg: 20, reps: 10 }] },
        { date: '2026-12-12', week: 1, sets: [{ weightKg: null, reps: 10 }] },
      ],
      俯卧撑: [
        { date: '2026-12-10', week: 1, sets: [{ weightKg: null, reps: 12 }] },
        { date: '2026-12-14', week: 1, sets: [{ weightKg: 0, reps: 15 }] },
      ],
      哑铃划船: [
        // 故意倒序输入 + 夹杂空重量记录
        { date: '2026-12-18', week: 2, sets: [{ weightKg: 22.5, reps: 10 }] },
        { date: '2026-12-14', week: 1, sets: [{ weightKg: null, reps: 10 }] },
        { date: '2026-12-10', week: 1, sets: [{ weightKg: 20, reps: 12 }] },
      ],
      哑铃推举: [
        { date: '2026-12-08', week: 1, sets: [{ weightKg: 14, reps: 10 }] },
        { date: '2026-12-16', week: 2, sets: [{ weightKg: 12, reps: 10 }] },
      ],
      高位下拉: [
        { date: '2026-12-09', week: 1, sets: [{ weightKg: 40, reps: 10 }] },
        { date: '2026-12-15', week: 2, sets: [{ weightKg: 40, reps: 12 }] },
      ],
    }
    const snapshot = JSON.stringify(setLogs)
    const result = strengthChanges(setLogs)

    expect(result).toEqual([
      { name: '哑铃划船', startWeight: 20, latestWeight: 22.5, delta: 2.5, latestDate: '2026-12-18' },
      { name: '哑铃推举', startWeight: 14, latestWeight: 12, delta: -2, latestDate: '2026-12-16' },
      { name: '高位下拉', startWeight: 40, latestWeight: 40, delta: 0, latestDate: '2026-12-15' },
    ])
    expect(JSON.stringify(setLogs)).toBe(snapshot)
  })

  it('按最近日期倒序排列，同日按中文名称升序，最多返回 5 项', () => {
    const setLogs: ExerciseLogMap = {
      乙动作: [
        { date: '2026-12-01', week: 1, sets: [{ weightKg: 10, reps: 10 }] },
        { date: '2026-12-20', week: 2, sets: [{ weightKg: 12, reps: 10 }] },
      ],
      甲动作: [
        { date: '2026-12-01', week: 1, sets: [{ weightKg: 10, reps: 10 }] },
        { date: '2026-12-20', week: 2, sets: [{ weightKg: 15, reps: 10 }] },
      ],
      动作三: [
        { date: '2026-12-01', week: 1, sets: [{ weightKg: 20, reps: 10 }] },
        { date: '2026-12-19', week: 2, sets: [{ weightKg: 22, reps: 10 }] },
      ],
      动作四: [
        { date: '2026-12-01', week: 1, sets: [{ weightKg: 20, reps: 10 }] },
        { date: '2026-12-18', week: 2, sets: [{ weightKg: 22, reps: 10 }] },
      ],
      动作五: [
        { date: '2026-12-01', week: 1, sets: [{ weightKg: 20, reps: 10 }] },
        { date: '2026-12-17', week: 2, sets: [{ weightKg: 22, reps: 10 }] },
      ],
      动作六: [
        { date: '2026-12-01', week: 1, sets: [{ weightKg: 20, reps: 10 }] },
        { date: '2026-12-16', week: 2, sets: [{ weightKg: 22, reps: 10 }] },
      ],
    }

    const result = strengthChanges(setLogs)
    expect(result).toHaveLength(5)
    expect(result.slice(0, 2).map((r) => r.name)).toEqual(
      ['乙动作', '甲动作'].sort((a, b) => a.localeCompare(b, 'zh-CN')),
    )
    expect(result.map((r) => r.latestDate)).toEqual([
      '2026-12-20',
      '2026-12-20',
      '2026-12-19',
      '2026-12-18',
      '2026-12-17',
    ])
    expect(strengthChanges(setLogs, 2)).toHaveLength(2)
  })
})

describe('defaultSelectedTrainingDate', () => {
  it('优先选不晚于 today 的最近训练日（合并 activity 与 setLogs）', () => {
    const setLogs: ExerciseLogMap = {
      深蹲: [
        { date: '2026-12-19', week: 2, sets: [{ weightKg: 40, reps: 8 }] },
        { date: '2026-12-25', week: 3, sets: [{ weightKg: 42.5, reps: 8 }] },
      ],
    }
    const activity: ActivityMap = {
      '2026-12-18': 3,
      '2026-12-22': 0,
      '2026-12-24': 2,
    }
    expect(defaultSelectedTrainingDate(setLogs, activity, '2026-12-20')).toBe('2026-12-19')
    expect(defaultSelectedTrainingDate(setLogs, { '2026-12-20': 1 }, '2026-12-20')).toBe('2026-12-20')
  })

  it('仅有未来日期或全空时回退 today', () => {
    const setLogs: ExerciseLogMap = {
      卧推: [{ date: '2026-12-25', week: 2, sets: [{ weightKg: 20, reps: 8 }] }],
      空记录: [{ date: '2026-12-10', week: 1, sets: [] }],
    }
    expect(defaultSelectedTrainingDate(setLogs, { '2026-12-22': 2 }, '2026-12-20')).toBe('2026-12-20')
    expect(defaultSelectedTrainingDate({}, {}, '2026-12-20')).toBe('2026-12-20')
  })
})
