<script setup lang="ts">
import { Button } from "@anantui/vue";
import { Check, CircleAlert, Link } from "@lucide/vue";
import { onBeforeUnmount, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

/** Copies the QR code's link, for a phone that cannot scan. Like the code, it connects one phone. */
const props = defineProps<{ url: string }>();
const { t } = useI18n();

const state = ref<"idle" | "copied" | "failed">("idle");
let timer: ReturnType<typeof setTimeout> | undefined;

function reset() {
  clearTimeout(timer);
  state.value = "idle";
}

async function copy() {
  const url = props.url;
  let result: "copied" | "failed" = "copied";
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    result = "failed";
  }
  reset();
  // The code can change while the browser asks for permission; that link no longer works.
  if (url !== props.url) return;
  state.value = result;
  timer = setTimeout(reset, 4000);
}

watch(() => props.url, reset);
onBeforeUnmount(() => clearTimeout(timer));
</script>

<template>
  <div class="flex justify-center">
    <Button variant="secondary" @click="copy">
      <Check v-if="state === 'copied'" aria-hidden="true" />
      <CircleAlert v-else-if="state === 'failed'" aria-hidden="true" />
      <Link v-else aria-hidden="true" />
      {{ t(`copyLink.${state}`) }}
    </Button>
    <span class="sr-only" role="status">{{ state === "idle" ? "" : t(`copyLink.${state}`) }}</span>
  </div>
</template>
