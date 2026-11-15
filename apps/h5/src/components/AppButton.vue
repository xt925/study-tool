<script setup lang="ts">
withDefaults(
  defineProps<{
    color?: 'primary' | 'green' | 'orange' | 'ghost'
    disabled?: boolean
  }>(),
  { color: 'primary', disabled: false },
)
</script>

<template>
  <button
    :disabled="disabled"
    class="w-full rounded-2xl px-6 py-3.5 text-base font-bold shadow-sm transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
    :class="{
      'bg-sky-500 text-white hover:bg-sky-600': color === 'primary',
      'bg-emerald-500 text-white hover:bg-emerald-600': color === 'green',
      'bg-orange-500 text-white hover:bg-orange-600': color === 'orange',
      'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50':
        color === 'ghost',
    }"
  >
    <slot />
  </button>
</template>
