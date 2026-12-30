<script setup lang="ts">
import { Button, Card, CardContent } from "@anantui/vue";
import { ArrowLeft } from "@lucide/vue";
import { onBeforeUnmount, watchEffect } from "vue";
import { useI18n } from "vue-i18n";
import { RouterLink } from "vue-router";
import AppFooter from "../AppFooter.vue";
import AppLogo from "../AppLogo.vue";
import LanguageSwitch from "../LanguageSwitch.vue";
import OrbBackdrop from "../OrbBackdrop.vue";

/** The layout of the pages that are only for reading. */
const props = defineProps<{ title: string; intro: string }>();
const { t } = useI18n();

watchEffect(() => {
  document.title = `${props.title} | Quick Drop`;
});
onBeforeUnmount(() => {
  document.title = "Quick Drop";
});
</script>

<template>
  <div class="relative isolate flex min-h-dvh flex-col bg-background">
    <div class="bg-anant-grid pointer-events-none absolute inset-0 -z-10 opacity-40" aria-hidden="true" />
    <header class="border-b bg-card px-4 sm:px-6">
      <div class="mx-auto flex max-w-3xl items-center justify-between gap-3 py-3">
        <RouterLink to="/" :aria-label="t('info.home')" class="flex rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <AppLogo class="text-navy" />
        </RouterLink>
        <LanguageSwitch />
      </div>
    </header>

    <main class="flex-1 px-4 py-6 sm:px-6 sm:py-10">
      <Card class="animate-anant-rise mx-auto w-full max-w-3xl gap-0 overflow-hidden py-0">
        <div class="relative isolate border-b px-6 pt-6 pb-10 sm:px-10 sm:pt-8 sm:pb-14">
          <OrbBackdrop class="-z-10" />
          <Button :as="RouterLink" to="/" variant="secondary" class="group mb-8 rounded-full">
            <ArrowLeft class="transition-transform group-hover:-translate-x-0.5" aria-hidden="true" />
            {{ t("info.back") }}
          </Button>
          <h1 class="text-4xl leading-none font-semibold tracking-tighter text-balance sm:text-5xl [&:lang(km)]:leading-normal [&:lang(km)]:tracking-normal">
            {{ title }}
          </h1>
          <p class="mt-4 max-w-md text-lg leading-relaxed text-foreground/85">{{ intro }}</p>
        </div>
        <CardContent class="px-6 py-8 sm:px-10"><slot /></CardContent>
      </Card>
    </main>

    <AppFooter />
  </div>
</template>
