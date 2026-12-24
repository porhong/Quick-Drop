<script setup lang="ts">
import {
  Alert, AlertDescription, AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
  AlertTitle, Button, Empty, EmptyDescription, EmptyHeader, EmptyTitle, Status,
} from "@anantui/vue";
import { Download } from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { errorCode } from "../../lib/errors";
import { fileIcon } from "../../lib/file-icon";
import { formatClock, formatSize } from "../../lib/format";
import { MAX_PHONES } from "../../lib/limits";
import { saveBlob } from "../../lib/save-file";
import { useNow } from "../../lib/use-now";
import { usePcStore, type ReceivedFile } from "../../stores/pc";
import AppLogo from "../AppLogo.vue";
import LanguageSwitch from "../LanguageSwitch.vue";
import FilePreview from "../preview/FilePreview.vue";
import QrTile from "./QrTile.vue";

const pc = usePcStore();
const { t } = useI18n();
const now = useNow();

const previewId = ref<string | null>(null);
const saving = ref(new Set<string>());
const saveError = ref<string | null>(null);
const qrLeft = computed(() => (pc.qr ? pc.qr.expiresAt - now.value : 0));

async function save(file: ReceivedFile) {
  saving.value.add(file.id);
  saveError.value = null;
  try {
    saveBlob(await pc.openFile(file.id), file.name);
  } catch (cause) {
    saveError.value =
      errorCode(cause) === "security" ? t("preview.failedSecurity") : t("preview.failedNetwork");
  } finally {
    saving.value.delete(file.id);
  }
}
</script>

<template>
  <div class="min-h-dvh bg-background">
    <header class="border-b bg-card">
      <div class="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-3 px-6 py-3 lg:px-12">
        <AppLogo class="mr-auto text-navy" />
        <Status :tone="pc.connected ? 'success' : 'warning'">
          {{ pc.connected ? t("active.phones", { count: pc.phones, max: MAX_PHONES }) : t("active.reconnecting") }}
        </Status>
        <span class="text-sm font-medium tabular-nums">
          {{ t("active.timeLeft", { time: formatClock(pc.expiresAt - now) }) }}
        </span>
        <LanguageSwitch />
        <AlertDialog>
          <AlertDialogTrigger as-child>
            <Button variant="secondary">{{ t("active.end") }}</Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{{ t("active.endTitle") }}</AlertDialogTitle>
              <AlertDialogDescription>{{ t("active.endBody") }}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{{ t("active.keep") }}</AlertDialogCancel>
              <AlertDialogAction variant="destructive" @click="pc.end()">
                {{ t("active.end") }}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </header>

    <div class="mx-auto grid max-w-7xl items-start gap-10 px-6 py-10 lg:grid-cols-[1fr_15rem] lg:gap-16 lg:px-12">
      <main>
        <h1 class="text-3xl font-semibold tracking-tight">{{ t("active.files") }}</h1>

        <div class="mt-5 space-y-3 empty:hidden">
          <Alert v-if="pc.blockedPhone" variant="destructive">
            <AlertTitle>{{ t("active.blockedTitle") }}</AlertTitle>
            <AlertDescription>{{ t("active.blockedBody") }}</AlertDescription>
          </Alert>
          <Alert v-if="pc.damagedFiles" variant="destructive">
            <AlertDescription>{{ t("active.damaged", pc.damagedFiles) }}</AlertDescription>
          </Alert>
          <Alert v-if="saveError" variant="destructive">
            <AlertDescription>{{ saveError }}</AlertDescription>
          </Alert>
          <Alert v-if="pc.error" variant="destructive">
            <AlertDescription>{{ t("errors.network") }}. {{ t("errors.networkBody") }}</AlertDescription>
          </Alert>
        </div>

        <ul v-if="pc.files.length" class="mt-5 divide-y border-y" aria-live="polite">
          <li v-for="file in pc.files" :key="file.id" class="flex items-center gap-3 py-2">
            <button
              type="button"
              class="flex min-w-0 flex-1 cursor-pointer items-center gap-4 rounded-md px-3 py-3 text-left outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/60"
              :aria-label="t('active.openFile', { name: file.name })"
              @click="previewId = file.id"
            >
              <component :is="fileIcon(file.name)" class="size-6 shrink-0 text-primary" aria-hidden="true" />
              <span class="min-w-0 flex-1 truncate text-base font-medium">{{ file.name }}</span>
              <span class="shrink-0 text-sm text-muted-foreground tabular-nums">{{ formatSize(file.size) }}</span>
            </button>
            <Button
              variant="secondary"
              size="icon-lg"
              :loading="saving.has(file.id)"
              :aria-label="t('active.downloadFile', { name: file.name })"
              @click="save(file)"
            >
              <Download aria-hidden="true" />
            </Button>
          </li>
        </ul>

        <Empty v-else class="mt-5 border py-24">
          <EmptyHeader>
            <EmptyTitle>{{ t("active.emptyTitle") }}</EmptyTitle>
            <EmptyDescription>{{ t("active.emptyBody") }}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </main>

      <aside class="max-w-60">
        <h2 class="text-base font-semibold">{{ t("active.addPhone") }}</h2>
        <template v-if="pc.qr">
          <QrTile class="mt-3" :url="pc.qr.url" :remaining="qrLeft / 300_000" />
          <p class="mt-2 text-sm text-muted-foreground tabular-nums">
            {{ qrLeft > 0 ? t("waiting.newCode", { time: formatClock(qrLeft) }) : t("waiting.preparing") }}
          </p>
        </template>
        <p v-else class="mt-2 text-sm text-muted-foreground">
          {{ pc.phones >= MAX_PHONES ? t("active.full", { max: MAX_PHONES }) : t("waiting.preparing") }}
        </p>
      </aside>
    </div>

    <FilePreview v-model="previewId" :files="pc.files" />
  </div>
</template>
