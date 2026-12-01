<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'

import { OUTFITS, petSpeech, todaySuggestion } from '@study/core'
import PetAvatar from '@/components/PetAvatar.vue'
import ProgressDots from '@/components/ProgressDots.vue'
import { levelFromStars, levelProgress, useProgressStore } from '@/stores/progress'
import { getParentNote, isLoggedIn, type ParentNote } from '@/utils/api'

const router = useRouter()
const progress = useProgressStore()

const percent = computed(() =>
  Math.min(100, Math.round(levelProgress(progress.stars) * 100)),
)

/** 升到下一级还需要多少星星 */
const starsToNextLevel = computed(() => {
  const level = progress.level
  let stars = progress.stars
  while (levelFromStars(stars) === level) stars += 1
  return stars - progress.stars
})

const pet = computed(() => progress.pet)
const chapter = computed(() => progress.currentChapter)
const weeklySuggestion = computed(() => todaySuggestion(progress.weekRhythm))
const petTitle = computed(() =>
  pet.value ? `${pet.value.name} · Lv.${pet.value.level}` : '领养一只学习伙伴',
)
const petSubtitle = computed(() => {
  // 今天学完之后优先展示伙伴对这次学习的回应，没学就回到宠物自身状态
  if (progress.todayCompanion) return progress.todayCompanion
  return pet.value ? petSpeech(pet.value) : '学习赚星星，喂养你的专属小宠物'
})
const outfitEmojis = computed(() =>
  Object.values(progress.equippedOutfits)
    .map((id) => OUTFITS.find((item) => item.id === id)?.emoji ?? '')
    .join(''),
)

// 家长设置的目标与寄语（未登录或未设置时为 null）
const parentNote = ref<ParentNote | null>(null)

onMounted(async () => {
  // 首页展示宠物状态前先结算离线衰减
  progress.tickPet()
  if (!isLoggedIn()) return
  try {
    const note = await getParentNote()
    parentNote.value = note.dailyGoal > 0 || note.message ? note : null
  } catch {
    // 未登录/断网时静默，不影响首页
  }
})

const goalPercent = computed(() => {
  const goal = parentNote.value?.dailyGoal ?? 0
  if (goal <= 0) return 0
  return Math.min(100, Math.round((progress.todayWordCount / goal) * 100))
})

const goalReached = computed(() => {
  const goal = parentNote.value?.dailyGoal ?? 0
  return goal > 0 && progress.todayWordCount >= goal
})

// 次级练习入口：统一成 2×2 宫格，避免和主任务抢视觉焦点
const shortcuts = computed(() => [
  {
    to: '/review',
    emoji: '🔁',
    label: '复习',
    hint:
      progress.dueReviewCount > 0
        ? `${progress.dueReviewCount} 个待复习`
        : '暂无待复习',
    iconClass: 'bg-emerald-100',
  },
  {
    to: '/practice',
    emoji: '📝',
    label: '练习',
    hint: '随机抽题测一测',
    iconClass: 'bg-sky-100',
  },
  {
    to: '/wrong',
    emoji: '📕',
    label: '错题本',
    hint:
      progress.wrongWordCount > 0
        ? `${progress.wrongWordCount} 个待消灭`
        : '还没有错题',
    iconClass: 'bg-rose-100',
  },
  {
    to: '/favorites',
    emoji: '⭐',
    label: '收藏',
    hint:
      progress.favoriteCount > 0
        ? `已收藏 ${progress.favoriteCount} 个`
        : '收藏想记的词',
    iconClass: 'bg-amber-100',
  },
])
</script>

<template>
  <div class="flex min-h-screen flex-col px-5 pb-10">
    <header class="flex items-center justify-between gap-3 pt-4">
      <div class="flex min-w-0 items-center gap-2.5">
        <span class="text-3xl">🐶</span>
        <div class="min-w-0">
          <h1 class="truncate text-xl font-extrabold text-slate-800">
            English Adventure
          </h1>
          <p class="text-xs text-slate-500">每天学一点，英语大冒险</p>
        </div>
      </div>
      <!-- 默认头像，点进个人信息页（家长中心 / 同步 / 退出登录 都在里面） -->
      <button
        class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-lg shadow-sm transition active:scale-95"
        aria-label="个人信息"
        @click="router.push('/profile')"
      >
        👤
      </button>
    </header>

    <!-- 冒险地图：把教材单元做成可推进的章节，下一步始终可见 -->
    <button
      class="mt-4 w-full rounded-3xl border border-sky-100 bg-white p-4 text-left shadow-sm transition active:scale-[0.99]"
      @click="router.push('/adventure')"
    >
      <div class="flex items-center justify-between">
        <span class="text-sm font-extrabold text-slate-800">🗺 冒险地图</span>
        <span class="text-xs font-semibold text-sky-600"
          >🧠 {{ progress.knowledgeMarks }} 枚印记 ›</span
        >
      </div>
      <p v-if="chapter" class="mt-1 truncate text-xs text-slate-500">
        当前：{{ chapter.unit.title
        }}{{ chapter.unit.name ? ' · ' + chapter.unit.name : '' }} · 已完成
        {{ chapter.doneCount }}/4
      </p>
      <p v-else class="mt-1 text-xs text-slate-500">
        🎉 全部章节已点亮，去复习里守住成果
      </p>
      <div v-if="chapter" class="mt-2 flex gap-1.5">
        <span
          v-for="node in chapter.nodes"
          :key="node.id"
          class="h-1.5 flex-1 rounded-full"
          :class="node.done ? 'bg-sky-400' : 'bg-slate-100'"
        ></span>
      </div>
      <p class="mt-1.5 truncate text-[11px] font-medium text-sky-600">
        {{ weeklySuggestion }}
      </p>
    </button>

    <!-- 今日主任务：当天状态 + 唯一起点 -->
    <section
      class="mt-4 overflow-hidden rounded-3xl bg-gradient-to-br from-sky-700 to-blue-700 p-5 text-white shadow-sm"
    >
      <div class="flex items-start justify-between gap-3">
        <div>
          <p class="text-xs font-medium text-sky-50">今日学习</p>
          <p class="mt-1 text-2xl font-extrabold">
            已学 {{ progress.todayWordCount }} 个单词
          </p>
        </div>
        <span
          class="shrink-0 rounded-full bg-white/15 px-3 py-1 text-xs font-bold"
        >
          🏅 Lv.{{ progress.level }}
        </span>
      </div>

      <div class="mt-3 flex items-center justify-between">
        <ProgressDots :total="5" :filled="Math.min(5, progress.todayWordCount)" />
        <span class="text-xs font-semibold text-sky-50">
          {{ Math.min(5, progress.todayWordCount) }} / 5
        </span>
      </div>

      <!-- 家长设置的每日目标 -->
      <div v-if="parentNote && parentNote.dailyGoal > 0" class="mt-3">
        <div class="flex items-center justify-between text-xs text-sky-50">
          <span>👪 家长目标</span>
          <span>{{ progress.todayWordCount }} / {{ parentNote.dailyGoal }} 个</span>
        </div>
        <div class="mt-1.5 h-2 overflow-hidden rounded-full bg-white/20">
          <div
            class="h-full rounded-full bg-emerald-300 transition-all"
            :style="{ width: `${goalPercent}%` }"
          ></div>
        </div>
        <p v-if="goalReached" class="mt-1 text-xs font-bold text-emerald-200">
          ✅ 今日目标已达成，真棒！
        </p>
      </div>

      <button
        class="mt-4 w-full rounded-2xl bg-white py-3.5 text-base font-extrabold text-sky-600 shadow-sm transition active:scale-[0.98]"
        @click="router.push('/grades')"
      >
        🚀 开始学习
      </button>

      <div class="mt-4">
        <div class="flex items-center justify-between text-xs text-sky-50">
          <span>升级进度</span>
          <span>{{ percent }}% · 还差 {{ starsToNextLevel }} ⭐</span>
        </div>
        <div class="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/20">
          <div
            class="h-full rounded-full bg-amber-300 transition-all"
            :style="{ width: `${percent}%` }"
          ></div>
        </div>
      </div>
    </section>

    <!-- 打卡 + 星星：合并成一条状态栏，避免重复展示 -->
    <section
      class="mt-3 flex items-stretch rounded-3xl bg-white px-2 py-3.5 shadow-sm"
    >
      <div class="flex-1 text-center">
        <p class="text-xs text-slate-500">🔥 连续打卡</p>
        <p class="mt-0.5 text-lg font-extrabold text-slate-800">
          {{ progress.currentStreak }} 天
        </p>
        <p
          class="text-xs"
          :class="progress.checkedInToday ? 'text-emerald-600' : 'text-slate-500'"
        >
          {{ progress.checkedInToday ? '今天已打卡' : '学一个词即可打卡' }}
        </p>
      </div>
      <div class="w-px bg-slate-100"></div>
      <div class="flex-1 text-center">
        <p class="text-xs text-slate-500">⭐ 可用星星</p>
        <p class="mt-0.5 text-lg font-extrabold text-amber-600">
          {{ progress.coins }}
        </p>
        <p class="text-xs text-slate-500">累计 {{ progress.stars }} 颗</p>
      </div>
    </section>

    <!-- 宠物：状态一眼可见，点进去陪伴 -->
    <button
      class="mt-3 flex w-full items-center gap-3 rounded-3xl bg-white p-3.5 text-left shadow-sm transition active:scale-[0.99]"
      @click="router.push('/pet')"
    >
      <PetAvatar
        v-if="pet"
        :type="pet.type"
        :level="pet.level"
        :mood="pet.mood"
        :size="64"
        class="shrink-0"
      />
      <div
        v-else
        class="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-3xl"
      >
        🥚
      </div>
      <div class="min-w-0 flex-1">
        <p class="truncate text-sm font-extrabold text-slate-800">
          {{ petTitle }}
          <span v-if="outfitEmojis" class="ml-0.5">{{ outfitEmojis }}</span>
        </p>
        <p class="mt-0.5 line-clamp-2 text-xs leading-4 text-slate-500">{{ petSubtitle }}</p>
        <div v-if="pet" class="mt-2 flex items-center gap-3">
          <div class="flex flex-1 items-center gap-1">
            <span class="text-xs">🍗</span>
            <div class="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
              <div
                class="h-full rounded-full bg-orange-400 transition-all"
                :style="{ width: `${pet.fullness}%` }"
              ></div>
            </div>
          </div>
          <div class="flex flex-1 items-center gap-1">
            <span class="text-xs">💗</span>
            <div class="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
              <div
                class="h-full rounded-full bg-rose-400 transition-all"
                :style="{ width: `${pet.mood}%` }"
              ></div>
            </div>
          </div>
        </div>
      </div>
      <span class="text-slate-300">›</span>
    </button>

    <!-- 家长寄语（每日目标已在上方主任务里展示） -->
    <section
      v-if="parentNote?.message"
      class="mt-3 rounded-2xl bg-white p-4 shadow-sm"
    >
      <p class="text-xs font-bold text-slate-500">👪 家长寄语</p>
      <p class="mt-1 text-sm leading-5 text-slate-600">
        “{{ parentNote.message }}”
      </p>
    </section>

    <section class="mt-5">
      <div class="mb-2 flex items-center justify-between px-1">
        <h2 class="text-sm font-bold text-slate-500">更多练习</h2>
        <div class="flex items-center gap-1.5">
          <!-- 工具入口：不占用主任务视觉，放在次级区标题右侧 -->
          <button
            class="rounded-full bg-white px-3 py-2 text-xs font-bold text-slate-600 shadow-sm transition active:scale-95"
            @click="router.push('/search')"
          >
            🔍 查单词
          </button>
          <button
            class="rounded-full bg-white px-3 py-2 text-xs font-bold text-slate-600 shadow-sm transition active:scale-95"
            @click="router.push('/achievements')"
          >
            🏆 成就
          </button>
        </div>
      </div>
      <div class="grid grid-cols-2 gap-3">
        <button
          v-for="item in shortcuts"
          :key="item.to"
          class="rounded-2xl bg-white p-4 text-left shadow-sm transition active:scale-95"
          @click="router.push(item.to)"
        >
          <span
            class="flex h-9 w-9 items-center justify-center rounded-xl text-lg"
            :class="item.iconClass"
            >{{ item.emoji }}</span
          >
          <p class="mt-2 text-sm font-extrabold text-slate-800">
            {{ item.label }}
          </p>
          <p class="mt-0.5 truncate text-xs text-slate-500">{{ item.hint }}</p>
        </button>
      </div>
    </section>

    <button
      class="mt-3 flex w-full items-center gap-3 rounded-3xl bg-gradient-to-r from-violet-600 to-fuchsia-700 p-4 text-left text-white shadow-sm transition active:scale-[0.99]"
      @click="router.push('/games')"
    >
      <span class="text-3xl">🎮</span>
      <div class="min-w-0 flex-1">
        <p class="text-base font-extrabold">游戏乐园</p>
        <p class="mt-0.5 truncate text-xs text-white">
          听音选词 · 单词配对 · 打怪 · 打字过河
        </p>
      </div>
      <span class="text-white/70">›</span>
    </button>
  </div>
</template>
