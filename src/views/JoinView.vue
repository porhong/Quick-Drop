<script setup lang="ts">
import {
  Alert, AlertDescription, Badge, Button, Card, CardContent, CardDescription, CardHeader,
  Empty, EmptyContent, EmptyHeader, EmptyMedia,
  Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemSeparator, ItemTitle,
  Progress, RevealSwap, Separator, Spinner, Status,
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
        <RevealSwap :swap-key="phone.phase" class="flex flex-1 flex-col">
        <!-- Connecting state -->
        <section v-if="phone.phase === 'joining'" class="my-auto pb-16">
          <Card>
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Spinner class="size-6 text-primary" />
                </EmptyMedia>
                <h1 class="text-xl font-semibold tracking-tight">{{ t("phone.joiningTitle") }}</h1>
                <CardDescription class="text-sm">{{ t("phone.joiningBody") }}</CardDescription>
              </EmptyHeader>
              <EmptyContent>
                <Badge variant="outline">
                  <Lock class="text-success" aria-hidden="true" />
                  {{ t("security.badge") }}
                </Badge>
              </EmptyContent>
            </Empty>
          </Card>
        </section>

        <!-- Ready / Sending state -->
        <section v-else-if="phone.phase === 'ready'" class="space-y-4 pt-2">
          <Card>
            <CardHeader>
              <div class="flex flex-wrap items-center justify-between gap-2">
                <Status variant="badge" tone="success" pulse>
                  {{ t("security.badge") }}
                </Status>
                <Badge variant="outline" class="text-foreground tabular-nums">
                  <Clock aria-hidden="true" />
                  {{ t("active.timeLeft", { time: formatClock(phone.expiresAt - now) }) }}
                </Badge>
              </div>
              <h1 class="pt-1 text-2xl font-semibold tracking-tight text-balance">
                {{ t("phone.readyTitle") }}
              </h1>
              <CardDescription>
                {{ t("phone.readyBody", { files: MAX_FILES, size: maxMb }) }}
              </CardDescription>
            </CardHeader>
            <CardContent class="space-y-3">
              <Button size="lg" class="h-12 w-full text-base" @click="photoInput?.click()">
                <Images aria-hidden="true" />{{ t("phone.photos") }}
              </Button>
              <Button variant="secondary" size="lg" class="h-12 w-full text-base" @click="fileInput?.click()">
                <FileUp aria-hidden="true" />{{ t("phone.files") }}
              </Button>
              <input ref="photoInput" type="file" accept="image/*,video/*" multiple hidden data-testid="photos" @change="pick" />
              <input ref="fileInput" type="file" multiple hidden data-testid="files" @change="pick" />
            </CardContent>
          </Card>

          <Alert v-if="phone.sending" variant="info">
            <Lock aria-hidden="true" />
            <AlertDescription>{{ t("phone.keepOpen") }}</AlertDescription>
          </Alert>

          <Card v-if="phone.outgoing.length" size="sm" class="overflow-hidden">
            <ItemGroup>
              <template v-for="(file, idx) in phone.outgoing" :key="file.id">
                <ItemSeparator v-if="idx > 0" />
                <Item size="sm" class="animate-enter-up flex-col items-stretch rounded-none border-0" :data-status="file.status">
                  <div class="flex items-center gap-2.5">
                    <ItemContent>
                      <ItemTitle class="w-full truncate">{{ file.name }}</ItemTitle>
                      <ItemDescription
                        class="flex items-center gap-1.5 text-xs font-medium tabular-nums"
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
                      </ItemDescription>
                    </ItemContent>

                    <ItemActions>
                      <Button
                        v-if="canRetry(file)"
                        variant="secondary"
                        size="icon"
                        :aria-label="t('phone.retry', { name: file.name })"
                        @click="phone.retry(file.id)"
                      >
                        <RotateCcw aria-hidden="true" />
                      </Button>
                      <Button
                        v-if="file.status !== 'done'"
                        variant="ghost"
                        size="icon"
                        :aria-label="t(file.status === 'failed' ? 'phone.clear' : 'phone.cancel', { name: file.name })"
                        @click="phone.remove(file.id)"
                      >
                        <X aria-hidden="true" />
                      </Button>
                    </ItemActions>
                  </div>

                  <Progress
                    v-if="file.status === 'uploading' || file.status === 'encrypting'"
                    class="mt-2"
                    :model-value="file.progress"
                    :aria-label="file.name"
                  />
                </Item>
              </template>
            </ItemGroup>
          </Card>
        </section>

        <!-- Ended / Error state -->
        <section v-else class="my-auto pb-16">
          <Card>
            <CardHeader>
              <div
                class="flex size-10 items-center justify-center rounded-lg border"
                :class="
                  phone.phase === 'ended'
                    ? 'bg-muted text-foreground'
                    : isSecurityError
                      ? 'border-destructive/25 bg-destructive/10 text-destructive'
                      : 'bg-accent text-primary'
                "
              >
                <ShieldCheck v-if="phone.phase === 'ended'" class="size-5" aria-hidden="true" />
                <ShieldAlert v-else-if="isSecurityError" class="size-5" aria-hidden="true" />
                <Clock v-else-if="isExpiredError" class="size-5" aria-hidden="true" />
                <CircleAlert v-else class="size-5" aria-hidden="true" />
              </div>
              <h1 class="pt-1 text-2xl font-semibold tracking-tight text-balance">
                {{ phone.phase === "ended" ? t("phone.endedTitle") : failure.title }}
              </h1>
              <CardDescription v-if="phone.phase === 'ended' || failure.body" class="text-sm leading-relaxed">
                {{ phone.phase === "ended" ? t("phone.endedBody") : failure.body }}
              </CardDescription>
            </CardHeader>

            <CardContent v-if="phone.phase === 'error'" class="space-y-4">
              <Separator />
              <div>
                <h2 class="text-base font-semibold">{{ t("phone.scanAgain") }}</h2>
                <p class="mt-1 text-sm text-muted-foreground">{{ t("phone.scanHint") }}</p>
              </div>
            </CardContent>
          </Card>
        </section>
        </RevealSwap>
      </main>
    </div>
  </div>
</template>
