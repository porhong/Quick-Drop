<script setup lang="ts">
import { Badge } from "@anantui/vue";
import { useI18n } from "vue-i18n";
import autoDeleteIcon from "../assets/icons/auto-delete.svg";
import noAccountIcon from "../assets/icons/no-account.svg";
import shieldIcon from "../assets/icons/shield.svg";
import InfoPage from "../components/info/InfoPage.vue";
import { MAX_FILE_BYTES, MAX_FILES } from "../lib/limits";

const { t } = useI18n();
const reasons = [
  { icon: shieldIcon, key: "encrypted" },
  { icon: noAccountIcon, key: "account" },
  { icon: autoDeleteIcon, key: "deleted" },
];
const size = MAX_FILE_BYTES / 1024 / 1024;
</script>

<template>
  <InfoPage :title="t('about.title')" :intro="t('about.intro')">
    <section>
      <h2 class="text-xl font-semibold">{{ t("about.howTitle") }}</h2>
      <ol class="mt-4 grid gap-4 sm:grid-cols-3">
        <li v-for="step in 3" :key="step" class="flex items-start gap-3">
          <Badge variant="secondary" class="size-7 shrink-0 rounded-full p-0 text-sm text-foreground tabular-nums">{{ step }}</Badge>
          <span class="pt-0.5 leading-relaxed">{{ t(`about.step${step}`) }}</span>
        </li>
      </ol>
    </section>

    <section class="mt-10">
      <h2 class="text-xl font-semibold">{{ t("about.whyTitle") }}</h2>
      <ul class="mt-4 grid gap-6 sm:grid-cols-3">
        <li v-for="reason in reasons" :key="reason.key">
          <img :src="reason.icon" alt="" width="48" height="48" />
          <h3 class="mt-2 font-medium">{{ t(`about.${reason.key}.title`) }}</h3>
          <p class="mt-1 text-sm leading-relaxed text-muted-foreground">{{ t(`about.${reason.key}.body`) }}</p>
        </li>
      </ul>
    </section>

    <section class="mt-10">
      <h2 class="text-xl font-semibold">{{ t("about.limitsTitle") }}</h2>
      <p class="mt-2 leading-relaxed text-foreground/85">{{ t("about.limits", { files: MAX_FILES, size }) }}</p>
    </section>

    <p class="mt-10 border-t pt-6 text-sm text-muted-foreground">{{ t("about.madeBy") }}</p>
  </InfoPage>
</template>
