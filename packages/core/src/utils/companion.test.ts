import { describe, expect, it } from 'vitest'

import { grades } from '../data/words'
import {
  buildCompanionLine,
  diffSnapshot,
  hasSomethingToSay,
  normalizeCompanion,
  takeSnapshot,
  type StudySnapshot,
} from './companion'

const grade = grades[0]
const unit = grade.units[0]

const empty: StudySnapshot = {
  learnedCount: 0,
  masteredCount: 0,
  clearedWrongCount: 0,
  litChapters: 0,
}

const zeroDelta = {
  newWords: 0,
  reviewedCorrect: 0,
  reviewedWrong: 0,
  clearedWrong: 0,
  masteredGained: 0,
  chaptersLit: 0,
}

/** 首条模板固定，便于断言 */
const first = () => 0

describe('学习快照', () => {
  it('统计已学、掌握、清错题与点亮章节', () => {
    const snapshot = takeSnapshot({
      learnedWords: unit.words.map((word) => word.id),
      reviewStates: Object.fromEntries(
        unit.words.map((word) => [
          word.id,
          { wordId: word.id, stage: 3, dueAt: '2999-01-01', lastReviewedAt: '2026-01-01' },
        ]),
      ),
      wrongClearedAt: { w1: '2026-01-01T00:00:00.000Z' },
    })
    expect(snapshot.learnedCount).toBe(unit.words.length)
    expect(snapshot.masteredCount).toBe(unit.words.length)
    expect(snapshot.clearedWrongCount).toBe(1)
    // 只学完词、没做听力和掌握，章节不应点亮
    expect(snapshot.litChapters).toBe(0)
  })

  it('差量不会出现负数', () => {
    const after: StudySnapshot = {
      learnedCount: 0,
      masteredCount: 0,
      clearedWrongCount: 0,
      litChapters: 0,
    }
    const delta = diffSnapshot({ ...empty, learnedCount: 10 }, after)
    expect(delta.newWords).toBe(0)
  })

  it('复习对错数来自页面统计', () => {
    const delta = diffSnapshot(empty, empty, {
      reviewedCorrect: 6,
      reviewedWrong: 1,
    })
    expect(delta.reviewedCorrect).toBe(6)
    expect(delta.reviewedWrong).toBe(1)
  })
})

describe('伙伴反馈', () => {
  it('没有任何进展时不生成', () => {
    expect(hasSomethingToSay(zeroDelta)).toBe(false)
    expect(buildCompanionLine(zeroDelta)).toBeNull()
  })

  it('掌握数优先于新学词', () => {
    const line = buildCompanionLine(
      { ...zeroDelta, newWords: 8, masteredGained: 2 },
      { random: first },
    )
    expect(line).toContain('2 个单词真正记住')
    expect(line).not.toContain('认识了 8')
  })

  it('章节点亮优先于复习答对', () => {
    const line = buildCompanionLine(
      { ...zeroDelta, chaptersLit: 1, reviewedCorrect: 5 },
      { random: first },
    )
    expect(line).toContain('点亮')
  })

  it('复习答错更多时给出低压力的提示', () => {
    const line = buildCompanionLine(
      { ...zeroDelta, reviewedCorrect: 1, reviewedWrong: 4 },
      { random: first },
    )
    expect(line).toContain('忘了')
  })

  it('有薄弱词时在复习答对的句子后面补一句', () => {
    const line = buildCompanionLine(
      { ...zeroDelta, reviewedCorrect: 5, weakWord: 'important' },
      { random: first },
    )
    expect(line).toContain('important')
  })

  it('只有新学词时给正反馈', () => {
    const line = buildCompanionLine({ ...zeroDelta, newWords: 3 }, { random: first })
    expect(line).toContain('3 个新单词')
  })
})

describe('寄语存取', () => {
  it('过滤掉不合法的数据', () => {
    expect(normalizeCompanion(null)).toBeNull()
    expect(normalizeCompanion({ text: '', date: '2026-12-01' })).toBeNull()
    expect(normalizeCompanion({ text: '   ', date: '2026-12-01' })).toBeNull()
    expect(normalizeCompanion({ text: '你好' })).toBeNull()
    expect(normalizeCompanion({ text: '你好', date: '2026-12-01' })).toEqual({
      text: '你好',
      date: '2026-12-01',
    })
  })
})
