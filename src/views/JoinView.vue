<script setup lang="ts">
import { Button, Progress, Spinner } from "@anantui/vue";
import { Check, CircleAlert, FileUp, Images, RotateCcw, X } from "@lucide/vue";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import AppLogo from "../components/AppLogo.vue";
import LanguageSwitch from "../components/LanguageSwitch.vue";
import { formatClock, formatSize } from "../lib/format";
import { captureJoinLink, takeJoinLink } from "../lib/join-link";
import { MAX_FILE_BYTES, MAX_FILES } from "../lib/limits";
import { useNow } from "../lib/use-now";
import { usePhoneStore, type OutgoingFile } from "../stores/phone";

const phone = usePhoneStore();
const { t } = useI18n();
const now = useNow();
const photoInput = ref<HTMLInputElement>();
const fileInput = ref<HTMLInputElement>();
const maxMb = MAX_FILE_BYTES / 1024 / 1024;

const failure = computed(() => {
  switch (phone.error) {
    case "qr_expired":
      return { title: t("errors.qr_expired"), body: "" };
    case "session_full":
      return { title: t("errors.session_full"), body: t("errors.fullBody") };
    case "security":
    case "handshake_rejected":
      return { title: t("errors.security"), body: t("errors.securityBody") };
    case "not_signed_in":
      return { title: t("errors.network"), body: t("errors.notSignedInBody") };
    default:
      return { title: t("errors.network"), body: t("errors.networkBody") };
  }
});

function statusText(file: OutgoingFile): string {
  if (file.status === "failed") {
    const known = ["too_large", "unreadable", "session_limit", "network"];
    const key = file.error && known.includes(file.error) ? file.error : "other";
    return t(`errors.file.${key}`, { size: maxMb });
  }
  return t(`phone.status.${file.status}`, { progress: file.progress });
}

const canRetry = (file: OutgoingFile) => file.status === "failed" && file.error !== "too_large";

function pick(event: Event) {
  const input = event.target as HTMLInputElement;
  if (input.files) phone.addFiles(Array.from(input.files));
  input.value = "";
}

// Scanning again can reopen this same tab, which only changes the fragment.
function rescan() {
  if (captureJoinLink()) void phone.join(takeJoinLink());
}
function warn(event: BeforeUnloadEvent) {
  if (phone.sending) event.preventDefault();
}
onMounted(() => {
  window.addEventListener("hashchange", rescan);
  window.addEventListener("beforeunload", warn);
  void phone.join(takeJoinLink());
});
onBeforeUnmount(() => {
  window.removeEventListener("hashchange", rescan);
  window.removeEventListener("beforeunload", warn);
});
</script>

<template>
  <div class="mx-auto flex min-h-dvh max-w-lg flex-col px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
    <header class="flex items-center justify-between py-4">
      <AppLogo class="text-navy" />
      <LanguageSwitch />
    </header>

    <main class="flex flex-1 flex-col" aria-live="polite">
      <section v-if="phone.phase === 'joining'" class="my-auto pb-24">
        <Spinner class="size-8 text-primary" />
        <h1 class="mt-5 text-3xl font-semibold tracking-tight">{{ t("phone.joiningTitle") }}</h1>
        <p class="mt-2 text-lg text-muted-foreground">{{ t("phone.joiningBody") }}</p>
      </section>

      <section v-else-if="phone.phase === 'ready'" class="pt-6">
        <h1 class="text-3xl font-semibold tracking-tight text-balance">{{ t("phone.readyTitle") }}</h1>
        <p class="mt-2 text-muted-foreground">
          {{ t("phone.readyBody", { files: MAX_FILES, size: maxMb }) }}
          <span class="whitespace-nowrap tabular-nums">{{ t("active.timeLeft", { time: formatClock(phone.expiresAt - now) }) }}</span>
        </p>

        <div class="mt-6 grid gap-3">
          <Button class="h-14 text-base" @click="photoInput?.click()">
            <Images class="size-5" aria-hidden="true" />{{ t("phone.photos") }}
          </Button>
          <Button variant="secondary" class="h-14 text-base" @click="fileInput?.click()">
            <FileUp class="size-5" aria-hidden="true" />{{ t("phone.files") }}
          </Button>
          <input ref="photoInput" type="file" accept="image/*,video/*" multiple hidden data-testid="photos" @change="pick" />
          <input ref="fileInput" type="file" multiple hidden data-testid="files" @change="pick" />
        </div>

        <p v-if="phone.sending" class="mt-6 text-sm font-medium">{{ t("phone.keepOpen") }}</p>
        <ul v-if="phone.outgoing.length" class="mt-4 divide-y border-y">
          <li v-for="file in phone.outgoing" :key="file.id" class="py-3" :data-status="file.status">
            <div class="flex items-center gap-2">
              <div class="min-w-0 flex-1">
                <p class="truncate font-medium">{{ file.name }}</p>
                <p
                  class="flex items-center gap-1.5 text-sm text-muted-foreground tabular-nums"
                  :class="{ 'text-destructive': file.status === 'failed', 'text-success': file.status === 'done' }"
                >
                  <Check v-if="file.status === 'done'" class="size-4" aria-hidden="true" />
                  <CircleAlert v-if="file.status === 'failed'" class="size-4" aria-hidden="true" />
                  {{ statusText(file) }}
                  <span class="ml-auto text-muted-foreground">{{ formatSize(file.size) }}</span>
                </p>
              </div>
              <Button
                v-if="canRetry(file)"
                variant="secondary"
                class="size-11"
                :aria-label="t('phone.retry', { name: file.name })"
                @click="phone.retry(file.id)"
              >
                <RotateCcw aria-hidden="true" />
              </Button>
              <Button
                v-if="file.status !== 'done'"
                variant="ghost"
                class="size-11"
                :aria-label="t(file.status === 'failed' ? 'phone.clear' : 'phone.cancel', { name: file.name })"
                @click="phone.remove(file.id)"
              >
                <X aria-hidden="true" />
              </Button>
            </div>
            <Progress
              v-if="file.status === 'uploading' || file.status === 'encrypting'"
              class="mt-2"
              :model-value="file.progress"
              :aria-label="file.name"
            />
          </li>
        </ul>
      </section>

      <section v-else class="my-auto pb-24">
        <h1 class="text-3xl font-semibold tracking-tight text-balance">
          {{ phone.phase === "ended" ? t("phone.endedTitle") : failure.title }}
        </h1>
        <p v-if="phone.phase === 'ended' || failure.body" class="mt-3 text-lg text-muted-foreground">
          {{ phone.phase === "ended" ? t("phone.endedBody") : failure.body }}
        </p>
        <div v-if="phone.phase === 'error'" class="mt-8 border-t pt-5">
          <h2 class="text-lg font-semibold">{{ t("phone.scanAgain") }}</h2>
          <p class="mt-1 text-muted-foreground">{{ t("phone.scanHint") }}</p>
        </div>
      </section>
    </main>
  </div>
</template>
