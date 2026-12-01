/**
 * 每周节奏：把一周拆成几个小目标，按「本周累计进度」判断完成，
 * 不要求每天打卡，也不做断签惩罚。
 *
 * 和章节地图一样，所有状态都从已有学习数据推导，不新增「周完成」存储，
 * 因此不会出现补签到、重复领奖之类的机制。
 */

import type { ListenResult } from './chapters'
import { CHAPTER_RULES } from './chapters'
import { MASTERED_STAGE } from './achievements'
import type { ReviewState } from './review'

const DAY_MS = 24 * 60 * 60 * 1000

/** 一周五天的小目标门槛：刻意定得低，两三天就能完成 */
export const WEEKLY_GOALS = {
  /** 本周新学单词数 */
  newWords: 20,
  /** 本周复习答对的单词数 */
  review: 20,
  /** 本周通过的听力挑战单元数 */
  listen: 1,
  /** 本周清掉的错题数 */
  wrong: 3,
  /** 本周新达成掌握的单词数 */
  mastered: 5,
} as const

/** 听力挑战通过的正确率门槛：与章节地图共用一套参数 */
const LISTEN_PASS_RATE = CHAPTER_RULES.listenPassRate

export type WeeklyTaskId = 'newWords' | 'review' | 'listen' | 'wrong' | 'mastered'

export interface WeeklyTask {
  id: WeeklyTaskId
  emoji: string
  title: string
  /** 一行进度说明 */
  detail: string
  progress: number
  goal: number
  done: boolean
}

export interface WeekRhythm {
  /** 本周周一（YYYY-MM-DD） */
  weekStart: string
  /** 周一到周日 7 天各自的日期 */
  days: string[]
  /** 今天相对周一的下标 0~6 */
  dayIndex: number
  tasks: WeeklyTask[]
  doneCount: number
  total: number
  /** 今天建议做的任务；周末为 null（自由安排） */
  todayTask: WeeklyTaskId | null
}

/** 周一到周五的建议任务，周末不安排 */
const DAY_PLAN: (WeeklyTaskId | null)[] = [
  'newWords',
  'newWords',
  'listen',
  'wrong',
  'mastered',
  null,
  null,
]

/** 取某天的本地零点 */
function startOfDay(at: number): Date {
  const d = new Date(at)
  d.setHours(0, 0, 0, 0)
  return d
}

/** 本周周一的本地零点 */
export function startOfWeek(at = Date.now()): Date {
  const d = startOfDay(at)
  const offset = (d.getDay() + 6) % 7 // 周一 = 0
  d.setDate(d.getDate() - offset)
  return d
}

function dateKey(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

/** 推导每周节奏需要的最小数据，与 ProgressState 兼容 */
export interface WeeklyData {
  dailyWords: Record<string, number>
  reviewStates: Record<string, ReviewState>
  wrongClearedAt?: Record<string, string>
  listenResults?: Record<string, ListenResult>
}

export function buildWeekRhythm(
  data: WeeklyData,
  now = Date.now(),
): WeekRhythm {
  const start = startOfWeek(now)
  const startMs = start.getTime()
  const endMs = startMs + 7 * DAY_MS
  const days = Array.from({ length: 7 }, (_, i) =>
    dateKey(new Date(startMs + i * DAY_MS)),
  )
  const dayIndex = Math.min(6, Math.max(0, Math.floor((now - startMs) / DAY_MS)))
  const inWeek = (iso: string | undefined) => {
    if (!iso) return false
    const time = new Date(iso).getTime()
    return time >= startMs && time < endMs
  }

  const newWords = days.reduce((sum, date) => sum + (data.dailyWords[date] ?? 0), 0)

  let review = 0
  let mastered = 0
  for (const record of Object.values(data.reviewStates)) {
    if (!inWeek(record.lastReviewedAt)) continue
    // 新学词的初始记录 stage 为 0，不算「复习过」
    if (record.stage >= 1) review += 1
    if (record.stage >= MASTERED_STAGE) mastered += 1
  }

  const listen = Object.values(data.listenResults ?? {}).filter(
    (item) => inWeek(item.at) && item.correct >= item.total * LISTEN_PASS_RATE,
  ).length

  const wrong = Object.values(data.wrongClearedAt ?? {}).filter(inWeek).length

  const tasks: WeeklyTask[] = [
    {
      id: 'newWords',
      emoji: '📖',
      title: '探索新词',
      detail: `${Math.min(newWords, WEEKLY_GOALS.newWords)}/${WEEKLY_GOALS.newWords} 个新词`,
      progress: newWords,
      goal: WEEKLY_GOALS.newWords,
      done: newWords >= WEEKLY_GOALS.newWords,
    },
    {
      id: 'review',
      emoji: '🔁',
      title: '复习旧词',
      detail: `${Math.min(review, WEEKLY_GOALS.review)}/${WEEKLY_GOALS.review} 个词复习答对`,
      progress: review,
      goal: WEEKLY_GOALS.review,
      done: review >= WEEKLY_GOALS.review,
    },
    {
      id: 'listen',
      emoji: '🎧',
      title: '听力挑战',
      detail: `${Math.min(listen, WEEKLY_GOALS.listen)}/${WEEKLY_GOALS.listen} 个单元通过`,
      progress: listen,
      goal: WEEKLY_GOALS.listen,
      done: listen >= WEEKLY_GOALS.listen,
    },
    {
      id: 'wrong',
      emoji: '📕',
      title: '清掉错题',
      detail: `${Math.min(wrong, WEEKLY_GOALS.wrong)}/${WEEKLY_GOALS.wrong} 个错题解决`,
      progress: wrong,
      goal: WEEKLY_GOALS.wrong,
      done: wrong >= WEEKLY_GOALS.wrong,
    },
    {
      id: 'mastered',
      emoji: '🧠',
      title: '综合挑战',
      detail: `${Math.min(mastered, WEEKLY_GOALS.mastered)}/${WEEKLY_GOALS.mastered} 个词真正掌握`,
      progress: mastered,
      goal: WEEKLY_GOALS.mastered,
      done: mastered >= WEEKLY_GOALS.mastered,
    },
  ]

  return {
    weekStart: dateKey(start),
    days,
    dayIndex,
    tasks,
    doneCount: tasks.filter((task) => task.done).length,
    total: tasks.length,
    todayTask: DAY_PLAN[dayIndex] ?? null,
  }
}

/** 今日建议任务的文案，首页入口用；周末返回自由安排 */
export function todaySuggestion(rhythm: WeekRhythm): string {
  if (!rhythm.todayTask) return '周末自由安排，想复习或休息都可以'
  const task = rhythm.tasks.find((item) => item.id === rhythm.todayTask)
  if (!task) return ''
  return task.done
    ? `${task.emoji} ${task.title}已完成，可以顺手补别的`
    : `${task.emoji} 今天试试${task.title}`
}
