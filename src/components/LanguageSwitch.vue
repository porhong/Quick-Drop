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
  <div
    role="group"
    :aria-label="t('language')"
    class="inline-flex items-center gap-0.5 rounded-lg border p-0.5 text-sm"
    :class="onDark ? 'border-white/15 bg-white/8' : 'border-border bg-muted/70'"
  >
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      :lang="option.value"
      :aria-pressed="locale === option.value"
      class="min-h-8 cursor-pointer rounded-md px-3 font-medium transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60"
      :class="
        onDark
          ? 'text-white/70 hover:text-white aria-pressed:bg-white/18 aria-pressed:text-white aria-pressed:shadow-xs'
          : 'text-muted-foreground hover:text-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-xs'
      "
      @click="setLocale(option.value)"
    >
      {{ option.label }}
    </button>
  </div>
</template>
