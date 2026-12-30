<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { RouterLink } from "vue-router";

/** `newTab` is for pages with a session: leaving one loses its keys. */
defineProps<{ newTab?: boolean }>();
const { t } = useI18n();
const links = ["about", "privacy"] as const;
</script>

<template>
  <footer class="relative px-4 pb-6 text-sm text-muted-foreground">
    <nav :aria-label="t('info.links')" class="flex flex-wrap items-center justify-center gap-x-6">
      <RouterLink
        v-for="link in links"
        :key="link"
        :to="`/${link}`"
        :target="newTab ? '_blank' : undefined"
        :rel="newTab ? 'noopener' : undefined"
        class="rounded-full px-2 py-2 underline-offset-4 transition-colors outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:font-medium aria-[current=page]:text-foreground"
      >
        {{ t(`info.${link}`) }}
      </RouterLink>
    </nav>
  </footer>
</template>
