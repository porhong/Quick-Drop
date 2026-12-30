<script setup lang="ts">
import { useI18n } from "vue-i18n";

defineProps<{ choices: { type: string; icon: string; open: () => void }[] }>();
const emit = defineEmits<{ choose: [] }>();
const { t } = useI18n();
</script>

<template>
  <ul class="grid grid-cols-3 gap-2.5">
    <li v-for="choice in choices" :key="choice.type">
      <button
        type="button"
        class="flex size-full cursor-pointer flex-col items-center gap-1.5 rounded-xl border bg-card px-1 pt-3 pb-2.5 text-center text-sm font-medium shadow-xs outline-none transition-[background-color,border-color,scale] hover:border-ring hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
        @click="choice.open(); emit('choose')"
      >
        <img :src="choice.icon" alt="" width="48" height="48" />
        {{ t(`share.types.${choice.type}`) }}
      </button>
    </li>
  </ul>
</template>
