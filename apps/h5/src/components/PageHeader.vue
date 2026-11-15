<script setup lang="ts">
import { inAppShell } from '@/utils/shell'

defineProps<{
  title: string
}>()

const emit = defineEmits<{ back: [] }>()
</script>

<template>
  <!-- uni-app 外壳里只留返回键：标题由外壳原生导航栏展示（自动跟随 document.title），避免两个标题栏叠在一起 -->
  <header
    class="sticky top-0 z-30 flex items-center gap-3 bg-slate-50/95 px-5 pb-2 pt-3 backdrop-blur"
  >
    <button
      class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-lg text-slate-600 shadow-sm transition active:scale-95"
      aria-label="返回"
      @click="emit('back')"
    >
      ←
    </button>
    <h1 v-if="!inAppShell" class="truncate text-lg font-extrabold text-slate-800">
      {{ title }}
    </h1>
  </header>
</template>
