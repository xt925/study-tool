import { describe, expect, it } from 'vitest'

import type { ReviewState } from './review'
import {
  WEEKLY_GOALS,
  buildWeekRhythm,
  startOfWeek,
  todaySuggestion,
  type WeeklyData,
} from './weekly'

/** 2026-12-02 是周三，本周一为 2026-11-30 */
const WEDNESDAY = new Date(2026, 11, 2, 10, 0, 0).getTime()

function reviewState(stage: number, lastReviewedAt: string): ReviewState {
  return { wordId: '', stage, dueAt: lastReviewedAt, lastReviewedAt }
}

function dataOf(overrides: Partial<WeeklyData> = {}): WeeklyData {
  return {
    dailyWords: {},
    reviewStates: {},
    wrongClearedAt: {},
    listenResults: {},
    ...overrides,
  }
}

describe('周起点', () => {
  it('以周一为起点', () => {
    const start = startOfWeek(WEDNESDAY)
    expect(start.getDay()).toBe(1)
    expect(start.getDate()).toBe(30)
    expect(start.getMonth()).toBe(10)
  })

  it('周日仍属于上一周', () => {
    const sunday = new Date(2026, 11, 6, 20).getTime()
    expect(startOfWeek(sunday).getDate()).toBe(30)
  })
})

describe('本周节奏', () => {
  it('汇总本周新学词数，不含上周', () => {
    const rhythm = buildWeekRhythm(
      dataOf({ dailyWords: { '2026-11-30': 4, '2026-12-01': 3, '2026-11-29': 9 } }),
      WEDNESDAY,
    )
    const task = rhythm.tasks.find((item) => item.id === 'newWords')!
    expect(task.progress).toBe(7)
    expect(task.done).toBe(false)
  })

  it('只统计真正复习过（stage>=1）的词', () => {
    const rhythm = buildWeekRhythm(
      dataOf({
        reviewStates: {
          a: reviewState(1, '2026-12-01T02:00:00.000Z'),
          b: reviewState(0, '2026-12-01T02:00:00.000Z'),
          c: reviewState(2, '2026-11-20T02:00:00.000Z'),
        },
      }),
      WEDNESDAY,
    )
    expect(rhythm.tasks.find((item) => item.id === 'review')!.progress).toBe(1)
  })

  it('听力只统计本周且正确率达标的一轮', () => {
    const rhythm = buildWeekRhythm(
      dataOf({
        listenResults: {
          pass: { correct: 4, total: 5, at: '2026-12-01T02:00:00.000Z' },
          fail: { correct: 3, total: 5, at: '2026-12-01T02:00:00.000Z' },
          old: { correct: 5, total: 5, at: '2026-11-20T02:00:00.000Z' },
        },
      }),
      WEDNESDAY,
    )
    expect(rhythm.tasks.find((item) => item.id === 'listen')!.done).toBe(true)
  })

  it('达到门槛后标记完成并计入总数', () => {
    const rhythm = buildWeekRhythm(
      dataOf({
        dailyWords: { '2026-11-30': WEEKLY_GOALS.newWords },
        wrongClearedAt: {
          w1: '2026-12-01T02:00:00.000Z',
          w2: '2026-12-01T02:00:00.000Z',
          w3: '2026-12-01T02:00:00.000Z',
          w4: '2026-11-01T02:00:00.000Z',
        },
      }),
      WEDNESDAY,
    )
    expect(rhythm.tasks.find((item) => item.id === 'newWords')!.done).toBe(true)
    expect(rhythm.tasks.find((item) => item.id === 'wrong')!.progress).toBe(3)
    expect(rhythm.doneCount).toBe(2)
  })
})

describe('今日建议', () => {
  it('工作日按计划给出建议任务', () => {
    const monday = new Date(2026, 10, 30, 10).getTime()
    const wednesday = buildWeekRhythm(dataOf(), WEDNESDAY)
    const thursday = new Date(2026, 11, 3, 10).getTime()
    const friday = new Date(2026, 11, 4, 10).getTime()

    expect(buildWeekRhythm(dataOf(), monday).todayTask).toBe('newWords')
    expect(wednesday.todayTask).toBe('listen')
    expect(buildWeekRhythm(dataOf(), thursday).todayTask).toBe('wrong')
    expect(buildWeekRhythm(dataOf(), friday).todayTask).toBe('mastered')
  })

  it('周末不安排任务', () => {
    const saturday = new Date(2026, 11, 5, 10).getTime()
    const rhythm = buildWeekRhythm(dataOf(), saturday)
    expect(rhythm.todayTask).toBeNull()
    expect(todaySuggestion(rhythm)).toContain('自由安排')
  })

  it('今日任务已完成时提示可以补别的', () => {
    const rhythm = buildWeekRhythm(
      dataOf({
        listenResults: {
          u1: { correct: 5, total: 5, at: '2026-12-02T02:00:00.000Z' },
        },
      }),
      WEDNESDAY,
    )
    expect(todaySuggestion(rhythm)).toContain('已完成')
  })
})
