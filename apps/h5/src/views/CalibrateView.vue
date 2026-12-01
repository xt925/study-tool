<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'

import PageHeader from '@/components/PageHeader.vue'
import { CHAPTER_RULES, REVIEW_INTERVALS_DAYS } from '@study/core'
import { useProgressStore } from '@/stores/progress'

/**
 * 仅开发环境可用的「难度体检」页：给真实试玩当校准工具。
 * 不参与线上构建（路由用 import.meta.env.DEV 注册，且组件按需加载）。
 */

const router = useRouter()
const progress = useProgressStore()

const MASTERED_STAGE = 3

interface ChapterCheck {
  id: string
  title: string
  total: number
  learned: number
  reviewed: number
  needReview: number
  mastered: number
  needMaster: number
  due: number
  /** stage 0 / 1 / 2 / >=3 的单词数 */
  buckets: number[]
  /** 按复习间隔模型估算还需多少天点亮综合挑战 */
  etaDays: number
  /** 当前掌握覆盖率（%），低于它就能立刻点亮 */
  masteredShare: number
  reviewShare: number
}

function checkOf(
  unitId: string,
  title: string,
  words: { id: string }[],
): ChapterCheck {
  const total = words.length
  const learned = words.filter((w) => progress.learnedWords.includes(w.id)).length
  const buckets = [0, 0, 0, 0]
  let reviewed = 0
  let mastered = 0
  let due = 0
  const daysNeeded: number[] = []

  for (const word of words) {
    const state = progress.reviewStates[word.id]
    const stage = state?.stage ?? 0
    if (stage >= MASTERED_STAGE) {
      buckets[3] += 1
      mastered += 1
      reviewed += 1
      continue
    }
    buckets[stage] += 1
    if (stage >= 1) reviewed += 1
    if (state && new Date(state.dueAt).getTime() <= Date.now()) due += 1
    // 升到掌握还需要几次复习、跨多少天（假设每次都按时答对）
    let days = 0
    for (let s = stage; s < MASTERED_STAGE; s += 1) days += REVIEW_INTERVALS_DAYS[s]
    daysNeeded.push(days)
  }

  const needReview = Math.max(1, Math.ceil(total * CHAPTER_RULES.reviewShare))
  const needMaster = Math.max(1, Math.ceil(total * CHAPTER_RULES.masteryShare))
  const missing = Math.max(0, needMaster - mastered)
  daysNeeded.sort((a, b) => a - b)
  const etaDays =
    missing === 0 ? 0 : (daysNeeded[Math.min(missing, daysNeeded.length) - 1] ?? 0)

  return {
    id: unitId,
    title,
    total,
    learned,
    reviewed,
    needReview,
    mastered,
    needMaster,
    due,
    buckets,
    etaDays,
    masteredShare: total ? Math.floor((mastered / total) * 100) : 0,
    reviewShare: total ? Math.floor((reviewed / total) * 100) : 0,
  }
}

const checks = computed<ChapterCheck[]>(() =>
  progress.chapters
    .filter((chapter) => chapter.learned > 0 || chapter.completed)
    .map((chapter) =>
      checkOf(
        chapter.unit.id,
        `${chapter.unit.title}${chapter.unit.name ? ' · ' + chapter.unit.name : ''}`,
        chapter.unit.words,
      ),
    ),
)

const untouched = computed(() =>
  progress.chapters.filter((chapter) => chapter.learned === 0 && !chapter.completed),
)

function bucketPercent(check: ChapterCheck, index: number): number {
  return check.total ? (check.buckets[index] / check.total) * 100 : 0
}
</script>

<template>
  <div class="min-h-screen pb-10">
    <PageHeader title="🔧 难度体检（开发）" @back="router.back()" />

    <section class="mx-5 mt-4 rounded-3xl bg-white p-4 shadow-sm">
      <p class="text-sm font-extrabold text-slate-800">当前阈值</p>
      <div class="mt-2 grid grid-cols-3 gap-2 text-center">
        <div class="rounded-xl bg-slate-50 py-2">
          <p class="text-base font-bold text-slate-700">
            {{ Math.round(CHAPTER_RULES.reviewShare * 100) }}%
          </p>
          <p class="text-[10px] text-slate-400">复习覆盖率</p>
        </div>
        <div class="rounded-xl bg-slate-50 py-2">
          <p class="text-base font-bold text-slate-700">
            {{ Math.round(CHAPTER_RULES.masteryShare * 100) }}%
          </p>
          <p class="text-[10px] text-slate-400">掌握覆盖率</p>
        </div>
        <div class="rounded-xl bg-slate-50 py-2">
          <p class="text-base font-bold text-slate-700">
            {{ Math.round(CHAPTER_RULES.listenPassRate * 100) }}%
          </p>
          <p class="text-[10px] text-slate-400">听力正确率</p>
        </div>
      </div>
      <p class="mt-2 text-[11px] leading-4 text-slate-400">
        修改位置：packages/core/src/utils/chapters.ts 的 CHAPTER_RULES。
        「还需 N 天」按复习间隔
        {{ REVIEW_INTERVALS_DAYS.join('/') }} 天、每次都答对估算。
      </p>
    </section>

    <div v-if="checks.length" class="mt-4 flex flex-col gap-3 px-5">
      <div
        v-for="check in checks"
        :key="check.id"
        class="rounded-3xl bg-white p-4 shadow-sm"
      >
        <div class="flex items-center justify-between">
          <p class="text-sm font-extrabold text-slate-800">{{ check.title }}</p>
          <span
            class="rounded-full px-2 py-0.5 text-[11px] font-bold"
            :class="
              check.mastered >= check.needMaster
                ? 'bg-emerald-100 text-emerald-600'
                : 'bg-amber-100 text-amber-600'
            "
          >
            {{ check.mastered >= check.needMaster ? '可点亮' : `约 ${check.etaDays} 天` }}
          </span>
        </div>

        <div class="mt-2 grid grid-cols-4 gap-2 text-center text-[11px]">
          <div>
            <p class="text-sm font-bold text-slate-700">{{ check.learned }}/{{ check.total }}</p>
            <p class="text-slate-400">已学</p>
          </div>
          <div>
            <p class="text-sm font-bold text-sky-600">
              {{ check.reviewed }}/{{ check.needReview }}
            </p>
            <p class="text-slate-400">复习 {{ check.reviewShare }}%</p>
          </div>
          <div>
            <p class="text-sm font-bold text-amber-600">
              {{ check.mastered }}/{{ check.needMaster }}
            </p>
            <p class="text-slate-400">掌握 {{ check.masteredShare }}%</p>
          </div>
          <div>
            <p class="text-sm font-bold text-rose-500">{{ check.due }}</p>
            <p class="text-slate-400">到期待复习</p>
          </div>
        </div>

        <!-- 阶段分布：stage 0 / 1 / 2 / >=3 -->
        <div class="mt-2 flex h-2 overflow-hidden rounded-full bg-slate-100">
          <div
            class="h-full bg-slate-300"
            :style="{ width: `${bucketPercent(check, 0)}%` }"
          ></div>
          <div
            class="h-full bg-sky-200"
            :style="{ width: `${bucketPercent(check, 1)}%` }"
          ></div>
          <div
            class="h-full bg-sky-400"
            :style="{ width: `${bucketPercent(check, 2)}%` }"
          ></div>
          <div
            class="h-full bg-emerald-400"
            :style="{ width: `${bucketPercent(check, 3)}%` }"
          ></div>
        </div>
        <div class="mt-1 flex justify-between text-[10px] text-slate-400">
          <span>stage0 {{ check.buckets[0] }}</span>
          <span>stage1 {{ check.buckets[1] }}</span>
          <span>stage2 {{ check.buckets[2] }}</span>
          <span>stage3+ {{ check.buckets[3] }}</span>
        </div>

        <p class="mt-2 text-[11px] text-slate-500">
          复习差
          <b>{{ Math.max(0, check.needReview - check.reviewed) }}</b>
          个；掌握差
          <b>{{ Math.max(0, check.needMaster - check.mastered) }}</b>
          个。现在就把掌握覆盖率调到
          <b class="text-amber-600">≤ {{ check.masteredShare }}%</b>
          可立即点亮本章。
        </p>
      </div>
    </div>

    <p v-else class="mt-10 px-6 text-center text-sm text-slate-400">
      还没有开始任何章节。先学一个单元，这里就会出现该章的距离与预计天数。
      <br />
      词库共 {{ untouched.length }} 个单元未开始。
    </p>
  </div>
</template>
