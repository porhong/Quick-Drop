<script setup lang="ts">
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@anantui/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import enFlag from "../assets/flags/en.svg";
import kmFlag from "../assets/flags/km.svg";
import { setLocale, type Locale } from "../i18n";

const { t, locale } = useI18n();
// Images, because Windows does not draw flag emoji.
const options: Array<{ value: Locale; label: string; flag: string }> = [
  { value: "en", label: "English", flag: enFlag },
  { value: "km", label: "ខ្មែរ", flag: kmFlag },
];
const current = computed(() => options.find((option) => option.value === locale.value)!);
</script>

<template>
  <Select :model-value="locale" :items="options" @update:model-value="setLocale($event as Locale)">
    <SelectTrigger :aria-label="t('language')" class="h-9 w-36 px-3">
      <SelectValue>
        <img :src="current.flag" alt="" width="21" height="14" class="rounded-[2px] ring-1 ring-black/10" />
        <span :lang="current.value">{{ current.label }}</span>
      </SelectValue>
    </SelectTrigger>
    <SelectContent align="end">
      <SelectItem v-for="option in options" :key="option.value" :value="option.value" :lang="option.value">
        <img :src="option.flag" alt="" width="21" height="14" class="rounded-[2px] ring-1 ring-black/10" />
        {{ option.label }}
      </SelectItem>
    </SelectContent>
  </Select>
</template>
