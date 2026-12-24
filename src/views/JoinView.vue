<script setup lang="ts">
import {
  Alert, AlertDescription, Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle,
  Progress, Separator, Spinner, Status,
} from "@anantui/vue";
import {
  Check, CircleAlert, Clock, FileUp, Images, Lock, RotateCcw, ShieldAlert, ShieldCheck, X,
} from "@lucide/vue";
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

const isSecurityError = computed(
  () => phone.error === "security" || phone.error === "handshake_rejected",
);
const isExpiredError = computed(() => phone.error === "qr_expired");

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
  <div class="min-h-dvh bg-background">
    <div class="mx-auto flex min-h-dvh max-w-lg flex-col px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-6">
      <header class="flex items-center justify-between gap-3 py-4">
        <AppLogo class="text-navy" />
        <LanguageSwitch />
      </header>

      <main class="flex flex-1 flex-col" aria-live="polite">
        <!-- Connecting state -->
        <section v-if="phone.phase === 'joining'" class="my-auto pb-16">
          <Card class="text-center shadow-card">
            <CardHeader class="items-center pb-2">
              <div class="mb-2 flex size-14 items-center justify-center rounded-2xl bg-accent text-primary ring-1 ring-primary/15">
                <Spinner class="size-7 text-primary" />
              </div>
              <CardTitle class="text-2xl tracking-tight">{{ t("phone.joiningTitle") }}</CardTitle>
              <CardDescription class="text-base">{{ t("phone.joiningBody") }}</CardDescription>
            </CardHeader>
            <CardContent class="pt-2">
              <Badge variant="outline" class="gap-1.5 text-muted-foreground">
                <Lock class="size-3.5 text-success" aria-hidden="true" />
                {{ t("security.badge") }}
              </Badge>
            </CardContent>
          </Card>
        </section>

        <!-- Ready / Sending state -->
        <section v-else-if="phone.phase === 'ready'" class="space-y-4 pt-2">
          <Card class="shadow-card">
            <CardHeader class="gap-3 pb-4">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <Status variant="badge" tone="success" pulse>
                  {{ t("security.badge") }}
                </Status>
                <span class="inline-flex items-center gap-1.5 rounded-md border bg-muted/50 px-2 py-0.5 text-xs font-medium text-foreground tabular-nums">
                  <Clock class="size-3 text-muted-foreground" aria-hidden="true" />
                  {{ t("active.timeLeft", { time: formatClock(phone.expiresAt - now) }) }}
                </span>
              </div>
              <div>
                <h1 class="text-2xl font-semibold tracking-tight text-balance">
                  {{ t("phone.readyTitle") }}
                </h1>
                <p class="mt-1.5 text-sm text-muted-foreground">
                  {{ t("phone.readyBody", { files: MAX_FILES, size: maxMb }) }}
                </p>
              </div>
            </CardHeader>
            <CardContent class="space-y-3">
              <Button class="h-14 w-full text-base font-medium" @click="photoInput?.click()">
                <Images class="size-5" aria-hidden="true" />{{ t("phone.photos") }}
              </Button>
              <Button variant="secondary" class="h-14 w-full text-base font-medium" @click="fileInput?.click()">
                <FileUp class="size-5" aria-hidden="true" />{{ t("phone.files") }}
              </Button>
              <input ref="photoInput" type="file" accept="image/*,video/*" multiple hidden data-testid="photos" @change="pick" />
              <input ref="fileInput" type="file" multiple hidden data-testid="files" @change="pick" />
            </CardContent>
          </Card>

          <Alert v-if="phone.sending" variant="info">
            <Lock aria-hidden="true" />
            <AlertDescription>{{ t("phone.keepOpen") }}</AlertDescription>
          </Alert>

          <Card v-if="phone.outgoing.length" class="gap-0 overflow-hidden p-0 shadow-card">
            <ul class="divide-y divide-border">
              <li
                v-for="file in phone.outgoing"
                :key="file.id"
                class="px-4 py-3.5"
                :data-status="file.status"
              >
                <div class="flex items-center gap-2.5">
                  <div class="min-w-0 flex-1">
                    <p class="truncate text-sm font-medium text-foreground">{{ file.name }}</p>
                    <p
                      class="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-muted-foreground tabular-nums"
                      :class="{
                        'text-destructive': file.status === 'failed',
                        'text-success': file.status === 'done',
                      }"
                    >
                      <Check v-if="file.status === 'done'" class="size-3.5 shrink-0" aria-hidden="true" />
                      <CircleAlert v-else-if="file.status === 'failed'" class="size-3.5 shrink-0" aria-hidden="true" />
                      <Spinner
                        v-else-if="file.status === 'uploading' || file.status === 'encrypting'"
                        class="size-3.5 shrink-0"
                      />
                      <span class="truncate">{{ statusText(file) }}</span>
                      <span class="ml-auto shrink-0 font-normal text-muted-foreground">{{ formatSize(file.size) }}</span>
                    </p>
                  </div>

                  <Button
                    v-if="canRetry(file)"
                    variant="secondary"
                    size="icon"
                    class="size-10 shrink-0"
                    :aria-label="t('phone.retry', { name: file.name })"
                    @click="phone.retry(file.id)"
                  >
                    <RotateCcw class="size-4" aria-hidden="true" />
                  </Button>
                  <Button
                    v-if="file.status !== 'done'"
                    variant="ghost"
                    size="icon"
                    class="size-10 shrink-0"
                    :aria-label="t(file.status === 'failed' ? 'phone.clear' : 'phone.cancel', { name: file.name })"
                    @click="phone.remove(file.id)"
                  >
                    <X class="size-4" aria-hidden="true" />
                  </Button>
                </div>

                <Progress
                  v-if="file.status === 'uploading' || file.status === 'encrypting'"
                  class="mt-2.5"
                  :model-value="file.progress"
                  :aria-label="file.name"
                />
              </li>
            </ul>
          </Card>
        </section>

        <!-- Ended / Error state -->
        <section v-else class="my-auto pb-16">
          <Card class="shadow-card">
            <CardHeader class="gap-3">
              <div
                class="flex size-12 items-center justify-center rounded-xl ring-1"
                :class="
                  phone.phase === 'ended'
                    ? 'bg-muted text-foreground ring-border'
                    : isSecurityError
                      ? 'bg-destructive/10 text-destructive ring-destructive/20'
                      : 'bg-accent text-primary ring-primary/15'
                "
              >
                <ShieldCheck v-if="phone.phase === 'ended'" class="size-6" aria-hidden="true" />
                <ShieldAlert v-else-if="isSecurityError" class="size-6" aria-hidden="true" />
                <Clock v-else-if="isExpiredError" class="size-6" aria-hidden="true" />
                <CircleAlert v-else class="size-6" aria-hidden="true" />
              </div>

              <div>
                <h1 class="text-2xl font-semibold tracking-tight text-balance">
                  {{ phone.phase === "ended" ? t("phone.endedTitle") : failure.title }}
                </h1>
                <p v-if="phone.phase === 'ended' || failure.body" class="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {{ phone.phase === "ended" ? t("phone.endedBody") : failure.body }}
                </p>
              </div>
            </CardHeader>

            <CardContent v-if="phone.phase === 'error'" class="space-y-4 pt-0">
              <Separator />
              <div>
                <h2 class="text-base font-semibold">{{ t("phone.scanAgain") }}</h2>
                <p class="mt-1 text-sm text-muted-foreground">{{ t("phone.scanHint") }}</p>
              </div>
            </CardContent>
          </Card>
        </section>
      </main>
    </div>
  </div>
</template>
