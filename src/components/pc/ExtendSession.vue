<script setup lang="ts">
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, Button, Input, Label,
} from "@anantui/vue";
import { TimerReset } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { errorCode } from "../../lib/errors";
import { formatClock } from "../../lib/format";
import { ENDING_SOON_MS, MAX_EXTEND_MINUTES, MIN_EXTEND_MINUTES } from "../../lib/limits";
import { useNow } from "../../lib/use-now";
import { usePcStore } from "../../stores/pc";

/** Asks once when the session is about to end. The button stays, for a host who said "Not now". */
const pc = usePcStore();
const { t } = useI18n();
const now = useNow();

const PRESETS = [15, 30, 60];
const open = ref(false);
const choice = ref<number | "custom">(30);
const custom = ref("");
const working = ref(false);
const failure = ref("");

const left = computed(() => pc.expiresAt - now.value);
const soon = computed(() => pc.phase === "open" && left.value > 0 && left.value <= ENDING_SOON_MS);
const minutes = computed(() => (choice.value === "custom" ? Number(custom.value) : choice.value));
const valid = computed(
  () => Number.isInteger(minutes.value) && minutes.value >= MIN_EXTEND_MINUTES && minutes.value <= MAX_EXTEND_MINUTES,
);

watch(soon, (value) => {
  open.value = value;
  if (!value) return;
  choice.value = 30;
  custom.value = "";
  failure.value = "";
}, { immediate: true });

async function extend() {
  if (!valid.value || working.value) return;
  working.value = true;
  failure.value = "";
  try {
    await pc.extend(minutes.value);
    open.value = false;
  } catch (cause) {
    failure.value = t(errorCode(cause) === "extend_limit" ? "extend.limit" : "extend.failed");
  } finally {
    working.value = false;
  }
}
</script>

<template>
  <Button v-if="soon" class="animate-fade-in" @click="open = true">
    <TimerReset aria-hidden="true" />{{ t("extend.button") }}
  </Button>
  <AlertDialog v-model:open="open">
    <AlertDialogContent>
      <form class="grid gap-5" novalidate @submit.prevent="extend">
        <AlertDialogHeader>
          <AlertDialogTitle class="tabular-nums">{{ t("extend.title", { time: formatClock(left) }) }}</AlertDialogTitle>
          <AlertDialogDescription>{{ t("extend.body") }}</AlertDialogDescription>
        </AlertDialogHeader>
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" :aria-label="t('extend.choose')">
          <Button
            v-for="option in [...PRESETS, 'custom' as const]"
            :key="option"
            type="button"
            class="px-2"
            :variant="choice === option ? 'default' : 'secondary'"
            :aria-pressed="choice === option"
            @click="choice = option"
          >
            {{ option === "custom" ? t("extend.custom") : t("extend.minutes", { count: option }) }}
          </Button>
        </div>
        <div v-if="choice === 'custom'" class="animate-anant-rise space-y-2">
          <Label for="extend-minutes">
            {{ t("extend.customLabel", { min: MIN_EXTEND_MINUTES, max: MAX_EXTEND_MINUTES }) }}
          </Label>
          <Input
            id="extend-minutes"
            type="number"
            inputmode="numeric"
            class="text-foreground"
            :min="MIN_EXTEND_MINUTES"
            :max="MAX_EXTEND_MINUTES"
            :value="custom"
            :aria-invalid="custom !== '' && !valid"
            @input="custom = ($event.target as HTMLInputElement).value"
          />
        </div>
        <p v-if="failure" role="alert" class="text-sm font-medium text-destructive">{{ failure }}</p>
        <AlertDialogFooter>
          <AlertDialogCancel type="button">{{ t("extend.later") }}</AlertDialogCancel>
          <Button type="submit" :loading="working" :disabled="!valid">
            {{ valid ? t("extend.confirm", { count: minutes }) : t("extend.button") }}
          </Button>
        </AlertDialogFooter>
      </form>
    </AlertDialogContent>
  </AlertDialog>
</template>
