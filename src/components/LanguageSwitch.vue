<script setup lang="ts">
import { Button, ButtonGroup } from "@anantui/vue";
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
  <ButtonGroup :aria-label="t('language')">
    <Button
      v-for="option in options"
      :key="option.value"
      type="button"
      size="sm"
      :variant="onDark ? 'ghost' : locale === option.value ? 'secondary' : 'outline'"
      :lang="option.value"
      :aria-pressed="locale === option.value"
      :class="
        onDark
          ? 'border border-white/15 bg-white/5 text-white/75 hover:bg-white/10 hover:text-white hover:shadow-none aria-pressed:bg-white/18 aria-pressed:text-white'
          : undefined
      "
      @click="setLocale(option.value)"
    >
      {{ option.label }}
    </Button>
  </ButtonGroup>
</template>
