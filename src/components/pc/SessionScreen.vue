<script setup lang="ts">
import {
  Alert, AlertDescription, AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
  AlertTitle, Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle,
  Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle,
  Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemSeparator, ItemTitle,
  Reveal, Separator, Status, Tooltip, TooltipContent, TooltipTrigger,
} from "@anantui/vue";
import { CircleAlert, Clock, Download, Lock, ShieldAlert, ShieldCheck, Upload } from "@lucide/vue";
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
  <div class="flex min-h-dvh flex-col bg-background">
    <header class="animate-drop-in sticky top-0 z-10 border-b bg-card/95 backdrop-blur-sm">
      <div class="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-3 px-6 py-3 lg:px-12">
        <div class="mr-auto flex items-center gap-3">
          <AppLogo class="text-navy" />
          <Separator orientation="vertical" class="hidden h-5 md:block" />
          <Badge variant="success" class="hidden md:inline-flex">
            <ShieldCheck aria-hidden="true" />
            {{ t("security.badge") }}
          </Badge>
        </div>

        <Status
          variant="badge"
          :tone="pc.connected ? 'success' : 'warning'"
          :pulse="pc.connected"
        >
          {{ pc.connected ? t("active.phones", { count: pc.phones, max: MAX_PHONES }) : t("active.reconnecting") }}
        </Status>

        <Badge variant="outline" class="gap-1.5 py-1 text-foreground tabular-nums">
          <Clock aria-hidden="true" />
          {{ t("active.timeLeft", { time: formatClock(pc.expiresAt - now) }) }}
        </Badge>

        <Separator orientation="vertical" class="hidden h-5 sm:block" />

        <LanguageSwitch />

        <AlertDialog>
          <AlertDialogTrigger as-child>
            <Button variant="secondary" size="sm">{{ t("active.end") }}</Button>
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

    <div class="mx-auto grid w-full max-w-7xl flex-1 items-start gap-8 px-6 py-8 lg:grid-cols-[1fr_17.5rem] lg:gap-12 lg:px-12">
      <main>
        <div class="flex items-center gap-3">
          <h1 class="text-2xl font-semibold tracking-tight sm:text-3xl">{{ t("active.files") }}</h1>
          <Badge v-if="pc.files.length" variant="secondary" class="tabular-nums">
            {{ pc.files.length }}
          </Badge>
        </div>

        <div class="mt-4 space-y-3 empty:hidden">
          <Alert v-if="pc.blockedPhone" variant="destructive">
            <ShieldAlert aria-hidden="true" />
            <AlertTitle>{{ t("active.blockedTitle") }}</AlertTitle>
            <AlertDescription>{{ t("active.blockedBody") }}</AlertDescription>
          </Alert>
          <Alert v-if="pc.damagedFiles" variant="destructive">
            <ShieldAlert aria-hidden="true" />
            <AlertDescription>{{ t("active.damaged", pc.damagedFiles) }}</AlertDescription>
          </Alert>
          <Alert v-if="saveError" variant="destructive">
            <CircleAlert aria-hidden="true" />
            <AlertDescription>{{ saveError }}</AlertDescription>
          </Alert>
          <Alert v-if="pc.error" variant="destructive">
            <CircleAlert aria-hidden="true" />
            <AlertDescription>{{ t("errors.network") }}. {{ t("errors.networkBody") }}</AlertDescription>
          </Alert>
        </div>

        <Reveal as-child :reveal-key="pc.files.length > 0 ? 'list' : 'empty'">
          <Card v-if="pc.files.length" size="sm" class="mt-5 overflow-hidden">
            <ItemGroup aria-live="polite">
              <template v-for="(file, idx) in pc.files" :key="file.id">
                <ItemSeparator v-if="idx > 0" />
                <Item size="sm" class="animate-enter-up rounded-none border-0">
                  <button
                    type="button"
                    class="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-md text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    :aria-label="t('active.openFile', { name: file.name })"
                    @click="previewId = file.id"
                  >
                    <ItemMedia variant="icon">
                      <component :is="fileIcon(file.name)" class="text-primary" aria-hidden="true" />
                    </ItemMedia>
                    <ItemContent>
                      <ItemTitle class="w-full truncate">{{ file.name }}</ItemTitle>
                      <ItemDescription class="tabular-nums">{{ formatSize(file.size) }}</ItemDescription>
                    </ItemContent>
                  </button>

                  <ItemActions>
                    <Tooltip>
                      <TooltipTrigger as-child>
                        <Button
                          variant="secondary"
                          size="icon"
                          :loading="saving.has(file.id)"
                          :aria-label="t('active.downloadFile', { name: file.name })"
                          @click="save(file)"
                        >
                          <Download aria-hidden="true" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>{{ t("active.download") }}</TooltipContent>
                    </Tooltip>
                  </ItemActions>
                </Item>
              </template>
            </ItemGroup>
          </Card>

          <Card v-else class="mt-5">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Upload aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>{{ t("active.emptyTitle") }}</EmptyTitle>
                <EmptyDescription>{{ t("active.emptyBody") }}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          </Card>
        </Reveal>
      </main>

      <aside class="animate-fade-in lg:sticky lg:top-24">
        <Card>
          <CardHeader>
            <CardTitle>{{ t("active.addPhone") }}</CardTitle>
            <CardDescription v-if="!pc.qr && pc.phones >= MAX_PHONES">
              {{ t("active.full", { max: MAX_PHONES }) }}
            </CardDescription>
          </CardHeader>
          <CardContent v-if="pc.qr" class="space-y-4">
            <Reveal :reveal-key="pc.qr.url">
              <QrTile :url="pc.qr.url" :remaining="qrLeft / 300_000" />
            </Reveal>
            <div class="flex items-center justify-center gap-1.5 text-center text-xs font-medium text-muted-foreground tabular-nums">
              <Clock class="size-3.5" aria-hidden="true" />
              <span>
                {{ qrLeft > 0 ? t("waiting.newCode", { time: formatClock(qrLeft) }) : t("waiting.preparing") }}
              </span>
            </div>
            <Separator />
            <p class="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
              <Lock class="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden="true" />
              <span>{{ t("security.privateNote") }}</span>
            </p>
          </CardContent>
          <CardContent v-else-if="pc.phones < MAX_PHONES">
            <p class="text-sm text-muted-foreground">{{ t("waiting.preparing") }}</p>
          </CardContent>
        </Card>
      </aside>
    </div>

    <FilePreview v-model="previewId" :files="pc.files" />
  </div>
</template>
