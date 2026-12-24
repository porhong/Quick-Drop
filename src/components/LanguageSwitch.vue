<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { setLocale, type Locale } from "../i18n";

defineProps<{ onDark?: boolean }>();
const { t, locale } = useI18n();
const options: Array<{ value: Locale; label: string }> = [
  { value: "en", label: "English" },
  { value: "km", label: "ខ្មែរ" },
];
</script>

<template>
  <div role="group" :aria-label="t('language')" class="flex items-center gap-1 text-sm">
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      :lang="option.value"
      :aria-pressed="locale === option.value"
      class="min-h-9 cursor-pointer rounded-md px-2.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60"
      :class="
        onDark
          ? 'text-white/70 hover:text-white aria-pressed:bg-white/12 aria-pressed:text-white'
          : 'text-muted-foreground hover:text-foreground aria-pressed:bg-muted aria-pressed:text-foreground'
      "
      @click="setLocale(option.value)"
    >
      {{ option.label }}
    </button>
  </div>
</template>
