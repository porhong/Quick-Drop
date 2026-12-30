<script setup lang="ts">
import { useI18n } from "vue-i18n";
import InfoPage from "../components/info/InfoPage.vue";

/**
 * Every statement here describes what the code does. When storage, deletion times,
 * providers or limits change, change the text and its date in both languages.
 */
const { t } = useI18n();
const sections = ["content", "data", "device", "time", "providers", "choices", "gdpr", "changes"] as const;
const contactUrl = "https://github.com/porhong/Quick-Drop/issues";
</script>

<template>
  <InfoPage :title="t('privacy.title')" :intro="t('privacy.intro')">
    <p class="text-sm text-muted-foreground">{{ t("privacy.updated") }}</p>
    <section v-for="section in sections" :id="section" :key="section" class="mt-8">
      <h2 class="text-xl font-semibold">{{ t(`privacy.${section}.title`) }}</h2>
      <p class="mt-2 leading-relaxed text-foreground/85">{{ t(`privacy.${section}.body`) }}</p>
    </section>
    <section class="mt-8">
      <h2 class="text-xl font-semibold">{{ t("privacy.contact.title") }}</h2>
      <p class="mt-2 leading-relaxed text-foreground/85">{{ t("privacy.contact.body") }}</p>
      <a
        :href="contactUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="mt-2 inline-block rounded-full font-medium text-primary underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >{{ t("privacy.contact.link") }}</a>
    </section>
  </InfoPage>
</template>
