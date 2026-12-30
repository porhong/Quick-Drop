<script setup lang="ts">
import { encode } from "uqr";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

/** The code, framed by a line that runs down as the code nears its expiry. */
const props = defineProps<{ url?: string; remaining?: number }>();
const { t } = useI18n();

const qr = computed(() => {
  if (!props.url) return null;
  const { data, size } = encode(props.url, { ecc: "M", border: 0 });
  let path = "";
  data.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) path += `M${x} ${y}h1v1h-1z`;
    }),
  );
  return { path, size };
});
</script>

<template>
  <div
    class="relative aspect-square w-full rounded-[7%] p-[8%] transition-colors"
    :class="qr ? 'bg-white shadow-card' : 'bg-card'"
  >
    <svg class="absolute inset-0 size-full -scale-x-100" viewBox="0 0 100 100" aria-hidden="true">
      <rect
        x="1" y="1" width="98" height="98" rx="6.2"
        fill="none"
        :stroke-width="qr ? 2 : 0.4"
        :class="qr ? 'stroke-border' : 'stroke-muted-foreground/60'"
        :stroke-dasharray="qr ? undefined : '1.6 1.6'"
      />
      <rect
        v-if="qr && remaining !== undefined"
        x="1" y="1" width="98" height="98" rx="6.2"
        fill="none"
        stroke-width="2"
        pathLength="100"
        stroke-dasharray="100"
        :stroke-dashoffset="100 - Math.max(0, Math.min(1, remaining)) * 100"
        class="stroke-primary transition-[stroke-dashoffset] duration-1000 ease-linear"
      />
    </svg>
    <svg
      v-if="qr"
      class="relative size-full text-navy"
      :viewBox="`0 0 ${qr.size} ${qr.size}`"
      shape-rendering="crispEdges"
      role="img"
      :aria-label="t('waiting.qrLabel')"
    >
      <path :d="qr.path" fill="currentColor" />
    </svg>
    <div v-else class="flex size-full items-center justify-center">
      <slot />
    </div>
  </div>
</template>
