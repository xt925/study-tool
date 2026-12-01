/**
 * 伙伴反馈：学习结束后，用「本次数据差量 + 模板池」拼一句话。
 *
 * 刻意不接大模型：反馈只需要说清「这次发生了什么」，用差量即可，
 * 模板池控制在几十条以内，避免为每个单词单独写文案。
 */

import { MASTERED_STAGE } from './achievements'
import { buildChapters, type ChapterData } from './chapters'

/** 一次学习（学词 / 复习）结束后的数据差量 */
export interface StudyDelta {
  /** 本次新学的单词数 */
  newWords: number
  /** 本次复习答对的单词数 */
  reviewedCorrect: number
  /** 本次复习答错的单词数 */
  reviewedWrong: number
  /** 本次清掉的错题数 */
  clearedWrong: number
  /** 本次新增「掌握」的单词数 */
  masteredGained: number
  /** 本次点亮的章节数 */
  chaptersLit: number
  /** 这次还不太熟的词（单词原文），有就顺带提一句 */
  weakWord?: string
}

/** 当日伙伴寄语：首页宠物气泡展示，只保留最近一次学习后的那一句 */
export interface CompanionMessage {
  text: string
  /** "YYYY-MM-DD"，只有当天才展示 */
  date: string
}

/** 从本地/服务器读到的数据里挑出合法的伙伴寄语 */
export function normalizeCompanion(raw: unknown): CompanionMessage | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const value = raw as Partial<CompanionMessage>
  if (typeof value.text !== 'string' || !value.text.trim()) return null
  if (typeof value.date !== 'string' || !value.date) return null
  return { text: value.text, date: value.date }
}

/** 学习开始前的基线，和结束后的快照相减得到差量 */
export interface StudySnapshot {
  learnedCount: number
  masteredCount: number
  clearedWrongCount: number
  litChapters: number
}

/** 取快照需要的最小数据，与 ProgressState 兼容 */
export interface SnapshotSource extends ChapterData {
  /** 错题清除墓碑：key 为 wordId，用于统计清掉了多少错题 */
  wrongClearedAt?: Record<string, string>
}

/** 掌握口径与 chapters.ts 一致 */

export function takeSnapshot(src: SnapshotSource): StudySnapshot {
  let mastered = 0
  for (const record of Object.values(src.reviewStates)) {
    if (record.stage >= MASTERED_STAGE) mastered += 1
  }
  return {
    learnedCount: src.learnedWords.length,
    masteredCount: mastered,
    clearedWrongCount: Object.keys(src.wrongClearedAt ?? {}).length,
    litChapters: buildChapters(src).filter((chapter) => chapter.completed).length,
  }
}

/** 用前后快照 + 页面自己统计的复习对错数，组装差量 */
export function diffSnapshot(
  before: StudySnapshot,
  after: StudySnapshot,
  extra: { reviewedCorrect?: number; reviewedWrong?: number; weakWord?: string } = {},
): StudyDelta {
  const nonNegative = (n: number) => (n > 0 ? n : 0)
  return {
    newWords: nonNegative(after.learnedCount - before.learnedCount),
    reviewedCorrect: nonNegative(extra.reviewedCorrect ?? 0),
    reviewedWrong: nonNegative(extra.reviewedWrong ?? 0),
    clearedWrong: nonNegative(after.clearedWrongCount - before.clearedWrongCount),
    masteredGained: nonNegative(after.masteredCount - before.masteredCount),
    chaptersLit: nonNegative(after.litChapters - before.litChapters),
    weakWord: extra.weakWord,
  }
}

/** 差量里是否有一点值得说的内容 */
export function hasSomethingToSay(delta: StudyDelta): boolean {
  return (
    delta.newWords > 0 ||
    delta.reviewedCorrect > 0 ||
    delta.reviewedWrong > 0 ||
    delta.clearedWrong > 0 ||
    delta.masteredGained > 0 ||
    delta.chaptersLit > 0
  )
}

function pick(items: string[], random: () => number): string {
  const index = Math.min(items.length - 1, Math.floor(random() * items.length))
  return items[index]
}

/**
 * 生成一句伙伴反馈。差量里没有内容时返回 null（页面就不展示）。
 * `random` 可注入，便于测试稳定断言。
 */
export function buildCompanionLine(
  delta: StudyDelta,
  options: { random?: () => number } = {},
): string | null {
  if (!hasSomethingToSay(delta)) return null
  const random = options.random ?? Math.random

  // 按「含金量」排优先级：真正掌握 > 点亮章节 > 清掉错题 > 复习答对 > 新学
  if (delta.masteredGained >= 3) {
    return pick(
      [
        `又有 ${delta.masteredGained} 个单词被你真正记住了，它们已经不会轻易忘掉啦！`,
        `${delta.masteredGained} 个单词今天通过了延迟复习，这才是真的学会了 🎉`,
        `刚刚有 ${delta.masteredGained} 个单词升级成「掌握」，我给它们都盖了章！`,
      ],
      random,
    )
  }
  if (delta.masteredGained > 0) {
    return pick(
      [
        `今天有 ${delta.masteredGained} 个单词真正记住了，虽然不多，但很扎实。`,
        `有 ${delta.masteredGained} 个词这次隔了几天还能想起来，超棒的！`,
      ],
      random,
    )
  }
  if (delta.chaptersLit > 0) {
    return pick(
      [
        `这一章被我们点亮了！地图上又亮起 ${delta.chaptersLit} 块地方 ✨`,
        `章节完成，地图前进了 ${delta.chaptersLit} 格，继续往前走！`,
      ],
      random,
    )
  }
  if (delta.clearedWrong > 0) {
    return pick(
      [
        `今天把 ${delta.clearedWrong} 个错题彻底解决了，它们从错题本上消失了。`,
        `错题本轻了 ${delta.clearedWrong} 个，之前总错的词现在也不怕了。`,
      ],
      random,
    )
  }
  if (delta.reviewedWrong > delta.reviewedCorrect) {
    return pick(
      [
        `这次想起来 ${delta.reviewedCorrect} 个，忘了 ${delta.reviewedWrong} 个——忘掉很正常，它们会再来找你的。`,
        `有 ${delta.reviewedWrong} 个词有点模糊了，别担心，过一会儿我们再复习一次。`,
      ],
      random,
    )
  }
  if (delta.reviewedCorrect > 0) {
    const base = pick(
      [
        `今天我们又找回了 ${delta.reviewedCorrect} 个快要遗忘的单词！`,
        `${delta.reviewedCorrect} 个旧单词这次都答对了，记得很牢。`,
        `复习时答对了 ${delta.reviewedCorrect} 个，之前的努力没有白费。`,
      ],
      random,
    )
    return delta.weakWord ? `${base}「${delta.weakWord}」下次再顺手看一眼就好。` : base
  }
  return pick(
    [
      `今天认识了 ${delta.newWords} 个新单词，又多了一点底气。`,
      `新学了 ${delta.newWords} 个词，明天记得回来和它们打个招呼。`,
      `${delta.newWords} 个新单词已经收进背包，明天复习时会再见面。`,
    ],
    random,
  )
}
