<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

import PageHeader from '@/components/PageHeader.vue'
import type { Chapter, ChapterNode } from '@study/core'
import { grades, todaySuggestion } from '@study/core'
import { useProgressStore } from '@/stores/progress'

const router = useRouter()
const progress = useProgressStore()
const isDev = import.meta.env.DEV

// 默认落在「当前应该继续的章节」所在分册，并展开这一章
const activeGradeId = ref(
  progress.currentChapter?.grade.id ?? grades[0]?.id ?? '',
)
const expandedUnitId = ref(progress.currentChapter?.unit.id ?? '')

const grade = computed(
  () => grades.find((item) => item.id === activeGradeId.value) ?? grades[0],
)
const chapters = computed(() =>
  grade.value
    ? progress.chapters.filter((item) => item.grade.id === grade.value.id)
    : [],
)
const currentUnitId = computed(() => progress.currentChapter?.unit.id ?? '')
const week = computed(() => progress.weekRhythm)
const suggestion = computed(() => todaySuggestion(week.value))

/** 所选分册里的下一个未完成章节；跟随分册切换 */
const selectedNext = computed(
  () => chapters.value.find((chapter) => !chapter.completed) ?? null,
)
/** 全局下一站（可能在其他分册） */
const globalNext = computed(() => progress.currentChapter)
const globalNextElsewhere = computed(
  () =>
    !!globalNext.value &&
    globalNext.value.grade.id !== activeGradeId.value,
)

/** 跳到全局下一站所在分册并展开该章 */
function jumpToGlobalNext() {
  const next = globalNext.value
  if (!next) return
  activeGradeId.value = next.grade.id
  expandedUnitId.value = next.unit.id
  // 展开后把它滚进视野，否则用户还得自己往下找
  void nextTick(() => {
    chapterList.value
      ?.querySelector<HTMLElement>(`[data-unit="${next.unit.id}"]`)
      ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  })
}

function selectGrade(gradeId: string) {
  activeGradeId.value = gradeId
  expandedUnitId.value = ''
}

// 分册一排放不下 6 个，右侧用渐隐提示还能滑；切换时把当前分册滚到中间
const gradeRow = ref<HTMLElement | null>(null)
const chapterList = ref<HTMLElement | null>(null)
const canScrollRight = ref(false)

function updateScrollHint() {
  const el = gradeRow.value
  if (!el) return
  canScrollRight.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 1
}

/**
 * 只滚动标签行本身，不用 scrollIntoView：后者会连带把整个页面纵向滚走。
 */
function scrollActiveGradeIntoView() {
  const el = gradeRow.value
  const target = el?.querySelector<HTMLElement>('[data-active="true"]')
  if (!el || !target) return
  const offset =
    target.getBoundingClientRect().left -
    el.getBoundingClientRect().left -
    (el.clientWidth - target.clientWidth) / 2
  el.scrollTo({ left: el.scrollLeft + offset, behavior: 'smooth' })
}

onMounted(() => {
  scrollActiveGradeIntoView()
  updateScrollHint()
})
watch(activeGradeId, () =>
  nextTick(() => {
    scrollActiveGradeIntoView()
    updateScrollHint()
  }),
)

function toggle(unitId: string) {
  expandedUnitId.value = expandedUnitId.value === unitId ? '' : unitId
}

function openNode(chapter: Chapter, node: ChapterNode) {
  if (!node.unlocked) return
  const { grade: g, unit } = chapter
  if (node.id === 'learn') {
    router.push(`/learn/${g.id}/${unit.id}`)
    return
  }
  if (node.id === 'challenge') {
    router.push(`/quiz/${g.id}/${unit.id}`)
    return
  }
  // 复习和听力都按单元进入，只处理这一章的词
  router.push({
    path: node.id === 'review' ? '/review' : '/games/listen',
    query: { unit: unit.id },
  })
}
</script>

<template>
  <div class="min-h-screen pb-10">
    <PageHeader title="🗺 冒险地图" @back="router.back()" />

    <div class="mt-4 px-5">
      <section
        class="rounded-3xl bg-gradient-to-br from-indigo-500 to-sky-500 p-5 text-white shadow-sm"
      >
        <div class="flex items-center justify-between">
          <div>
            <p class="text-xs text-white/75">知识印记</p>
            <p class="mt-0.5 text-3xl font-extrabold">
              🧠 {{ progress.knowledgeMarks }}
            </p>
          </div>
          <span class="text-4xl">🔮</span>
        </div>
        <p class="mt-2 text-xs leading-5 text-white/85">
          复习到「掌握」的单词会点亮一枚印记，每个单词只能产出一次。
          听力挑战与综合挑战需要印记足够才能通过。
        </p>
        <!-- 下一站跟随所选分册；全局进度在别的分册时给一条可点的提示 -->
        <div v-if="selectedNext" class="mt-3 rounded-2xl bg-white/15 p-3">
          <p class="text-[11px] text-white/75">下一站 · {{ grade.name }}</p>
          <p class="truncate text-sm font-bold">
            {{ selectedNext.unit.title
            }}{{ selectedNext.unit.name ? ' · ' + selectedNext.unit.name : '' }}
            <span class="font-normal text-white/75">
              · 已学 {{ selectedNext.learned }}/{{ selectedNext.total }}
            </span>
          </p>
        </div>
        <p v-else class="mt-3 rounded-2xl bg-white/15 p-3 text-sm font-bold">
          🎉 {{ grade.name }}已全部点亮，去看看别的分册吧
        </p>

        <button
          v-if="globalNextElsewhere && globalNext"
          class="mt-2 flex w-full items-center justify-between rounded-2xl bg-white/10 px-3 py-2 text-left transition active:scale-[0.99]"
          @click="jumpToGlobalNext"
        >
          <span class="min-w-0 truncate text-[11px] text-white/80">
            全局进度在 {{ globalNext.grade.name }} ·
            {{ globalNext.unit.title }}，已完成
            {{ globalNext.doneCount }}/4
          </span>
          <span class="shrink-0 text-[11px] font-bold text-white">去看看 ›</span>
        </button>
      </section>

      <!-- 本周节奏：五个小目标，按本周累计进度判断，不要求每天打卡 -->
      <section class="mt-3 rounded-3xl bg-white p-4 shadow-sm">
        <div class="flex items-center justify-between">
          <span class="text-sm font-extrabold text-slate-800">📅 本周节奏</span>
          <span class="text-xs font-semibold text-sky-600">
            完成 {{ week.doneCount }}/{{ week.total }}
          </span>
        </div>
        <p class="mt-1 text-xs text-slate-500">{{ suggestion }}</p>
        <div class="mt-3 flex flex-col gap-2">
          <div
            v-for="task in week.tasks"
            :key="task.id"
            class="flex items-center gap-2.5 rounded-2xl px-3 py-2"
            :class="
              task.done
                ? 'bg-emerald-50'
                : task.id === week.todayTask
                  ? 'bg-sky-50 ring-1 ring-sky-200'
                  : 'bg-slate-50'
            "
          >
            <span class="text-base">{{ task.done ? '✅' : task.emoji }}</span>
            <div class="min-w-0 flex-1">
              <p class="text-xs font-bold text-slate-700">
                {{ task.title }}
                <span
                  v-if="task.id === week.todayTask && !task.done"
                  class="ml-1 text-[10px] font-bold text-sky-500"
                  >今天</span
                >
              </p>
              <div class="mt-1 h-1.5 overflow-hidden rounded-full bg-white">
                <div
                  class="h-full rounded-full transition-all"
                  :class="task.done ? 'bg-emerald-400' : 'bg-sky-400'"
                  :style="{
                    width: `${Math.min(100, Math.round((task.progress / task.goal) * 100))}%`,
                  }"
                ></div>
              </div>
            </div>
            <span class="shrink-0 text-[11px] text-slate-400">{{ task.detail }}</span>
          </div>
        </div>
      </section>
    </div>

    <!-- 分册切换：右侧渐隐提示可以横向滑动 -->
    <div class="relative mt-4">
      <div
        ref="gradeRow"
        class="flex gap-2 overflow-x-auto px-5 pb-1"
        @scroll="updateScrollHint"
      >
        <button
          v-for="g in grades"
          :key="g.id"
          :data-active="g.id === activeGradeId"
          class="shrink-0 rounded-full px-3 py-1.5 text-sm font-bold transition active:scale-95"
          :class="
            g.id === activeGradeId
              ? 'bg-sky-500 text-white shadow-sm'
              : 'bg-white text-slate-500 shadow-sm'
          "
          @click="selectGrade(g.id)"
        >
          {{ g.emoji }} {{ g.name }}
        </button>
      </div>
      <div
        v-if="canScrollRight"
        class="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-slate-50 to-transparent"
      ></div>
    </div>

    <div ref="chapterList" class="mt-4 flex flex-col gap-3 px-5">
      <div
        v-for="chapter in chapters"
        :key="chapter.unit.id"
        :data-unit="chapter.unit.id"
        class="overflow-hidden rounded-3xl bg-white shadow-sm"
        :class="{ 'ring-2 ring-sky-300': chapter.unit.id === currentUnitId }"
      >
        <button
          class="flex w-full items-center gap-3 p-4 text-left"
          @click="toggle(chapter.unit.id)"
        >
          <span
            class="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-base font-extrabold"
            :class="
              chapter.completed
                ? 'bg-emerald-100 text-emerald-600'
                : 'bg-sky-50 text-sky-600'
            "
          >
            {{ chapter.completed ? '✓' : chapter.unit.title.replace(/[^\d]/g, '') }}
          </span>
          <div class="min-w-0 flex-1">
            <p class="truncate text-base font-bold text-slate-800">
              {{ chapter.unit.title
              }}<span v-if="chapter.unit.name" class="text-slate-500">
                · {{ chapter.unit.name }}</span
              >
            </p>
            <p class="mt-0.5 text-xs text-slate-400">
              已学 {{ chapter.learned }}/{{ chapter.total }} · 掌握
              {{ chapter.mastered }}
            </p>
          </div>
          <div class="shrink-0 text-right">
            <span
              v-if="chapter.completed"
              class="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-600"
              >已点亮</span
            >
            <span v-else class="text-[11px] font-bold text-slate-400">
              {{ chapter.doneCount }}/4
            </span>
            <p class="mt-1 text-[11px] text-slate-300">
              {{ expandedUnitId === chapter.unit.id ? '收起' : '展开' }}
            </p>
          </div>
        </button>

        <div class="h-1 bg-slate-100">
          <div
            class="h-full bg-gradient-to-r from-sky-300 to-emerald-400 transition-all"
            :style="{
              width: `${chapter.total ? Math.round((chapter.learned / chapter.total) * 100) : 0}%`,
            }"
          ></div>
        </div>

        <div v-if="expandedUnitId === chapter.unit.id" class="grid grid-cols-2 gap-2 p-3 pt-2">
          <button
            v-for="node in chapter.nodes"
            :key="node.id"
            class="rounded-2xl border-2 p-2.5 text-left transition active:scale-95"
            :class="
              node.done
                ? 'border-emerald-200 bg-emerald-50'
                : node.unlocked
                  ? 'border-slate-200 bg-white'
                  : 'border-slate-100 bg-slate-50 opacity-60'
            "
            :disabled="!node.unlocked"
            @click="openNode(chapter, node)"
          >
            <p class="flex items-center gap-1 text-sm font-bold text-slate-700">
              <span>{{ node.done ? '✅' : node.unlocked ? node.emoji : '🔒' }}</span>
              <span>{{ node.title }}</span>
            </p>
            <p class="mt-0.5 text-[11px] text-slate-400">{{ node.detail }}</p>
          </button>
        </div>

        <p
          v-if="chapter.completed && expandedUnitId === chapter.unit.id"
          class="px-3 pb-3 text-center text-xs font-bold text-emerald-500"
        >
          🎉 章节已点亮，这一章贡献了 {{ chapter.mastered }} 枚知识印记
        </p>
      </div>
    </div>

    <!-- 仅开发环境：试玩时看每章距离点亮还差多少，用来校准阈值 -->
    <div v-if="isDev" class="mt-6 text-center">
      <button
        class="text-xs text-slate-400 underline transition active:opacity-60"
        @click="router.push('/calibrate')"
      >
        🔧 难度体检（开发）
      </button>
    </div>
  </div>
</template>
