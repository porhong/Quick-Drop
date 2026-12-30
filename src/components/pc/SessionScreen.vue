<script setup lang="ts">
import {
  Alert, AlertDescription, AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
  AlertTitle, Badge, Button, Card, Empty, EmptyDescription, EmptyHeader, EmptyMedia,
  Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle,
  Reveal, Status, Tooltip, TooltipContent, TooltipTrigger,
} from "@anantui/vue";
import { CircleAlert, Clock, Download, ShieldAlert } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import emptyIcon from "../../assets/icons/file.svg";
import shieldIcon from "../../assets/icons/shield.svg";
import { errorCode } from "../../lib/errors";
import { fileIcon } from "../../lib/file-icon";
import { formatClock, formatSize } from "../../lib/format";
import { useItemName } from "../../lib/item-name";
import { MAX_PHONES } from "../../lib/limits";
import { noteTypeOf } from "../../lib/note";
import { saveBlob } from "../../lib/save-file";
import { useNow } from "../../lib/use-now";
import { usePcStore, type ReceivedFile } from "../../stores/pc";
import AppLogo from "../AppLogo.vue";
import LanguageSwitch from "../LanguageSwitch.vue";
import OrbBackdrop from "../OrbBackdrop.vue";
import FilePreview from "../preview/FilePreview.vue";
import CopyLink from "./CopyLink.vue";
import ExtendSession from "./ExtendSession.vue";
import QrTile from "./QrTile.vue";

const pc = usePcStore();
const { t } = useI18n();
const now = useNow();
const itemName = useItemName();

const previewId = ref<string | null>(null);
const saving = ref(new Set<string>());
const saveError = ref<string | null>(null);
const qrLeft = computed(() => (pc.qr ? pc.qr.expiresAt - now.value : 0));

/** Tells the host why the item they were looking at has gone. */
const deleted = ref<string | null>(null);
watch(() => pc.files, (files, before) => {
  const id = previewId.value;
  if (!id || files.some((file) => file.id === id)) return;
  const gone = before.find((file) => file.id === id);
  previewId.value = null;
  if (gone) deleted.value = itemName(gone);
});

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
    <header class="sticky top-0 z-10 border-b bg-card/95 px-4 backdrop-blur-sm sm:px-6 lg:px-12">
      <div class="mx-auto flex max-w-6xl flex-wrap items-center gap-3 py-3">
        <AppLogo class="mr-auto text-navy" />

        <Status
          variant="badge"
          :tone="pc.connected ? 'success' : 'warning'"
          :pulse="pc.connected"
          class="h-9 animate-fade-in rounded-full px-3.5 text-sm transition-colors"
          :class="{ 'text-warning-foreground': !pc.connected }"
        >
          {{ pc.connected ? t("active.phones", { count: pc.phones, max: MAX_PHONES }) : t("active.reconnecting") }}
        </Status>

        <Badge variant="outline" class="h-9 animate-fade-in gap-1.5 rounded-full px-3.5 text-sm text-foreground tabular-nums">
          <Clock aria-hidden="true" />
          {{ t("active.timeLeft", { time: formatClock(pc.expiresAt - now) }) }}
        </Badge>

        <ExtendSession />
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

    <div class="relative flex flex-1 items-start px-4 py-6 sm:px-6 lg:px-12 lg:py-10">
      <div class="bg-anant-grid pointer-events-none absolute inset-0 opacity-40" aria-hidden="true" />

      <Card class="animate-fade-in relative mx-auto w-full max-w-6xl gap-0 py-0">
        <div class="grid grid-cols-[minmax(0,1fr)] lg:min-h-128 lg:grid-cols-[1fr_auto]">
          <main class="flex min-w-0 flex-col">
            <div
              class="relative isolate overflow-hidden rounded-t-xl px-6 py-8 sm:px-10 lg:rounded-tr-none"
              :class="pc.files.length ? 'border-b' : 'flex flex-1 flex-col justify-center lg:rounded-bl-xl'"
            >
              <OrbBackdrop class="-z-10" />
              <div class="flex items-center gap-4" :class="pc.files.length ? 'animate-anant-rise' : 'sr-only'">
                <h1 class="text-4xl leading-none font-semibold tracking-tighter sm:text-5xl [&:lang(km)]:leading-normal [&:lang(km)]:tracking-normal">
                  {{ t("active.files") }}
                </h1>
                <Badge v-if="pc.files.length" :key="pc.files.length" variant="outline" class="animate-in rounded-full bg-card duration-300 ease-spring-bouncy zoom-in-75 px-2.5 py-1 text-sm text-foreground tabular-nums">
                  {{ pc.files.length }}
                </Badge>
              </div>
              <Empty v-if="!pc.files.length" class="animate-anant-rise">
                <EmptyHeader>
                  <EmptyMedia><img :src="emptyIcon" alt="" width="112" height="112" /></EmptyMedia>
                  <h2 class="text-3xl leading-tight font-semibold tracking-tighter text-balance sm:text-4xl [&:lang(km)]:leading-normal [&:lang(km)]:tracking-normal">
                    {{ t("active.emptyTitle") }}
                  </h2>
                  <EmptyDescription class="text-base text-foreground/85">{{ t("active.emptyBody") }}</EmptyDescription>
                </EmptyHeader>
              </Empty>
            </div>

            <div class="space-y-3 px-6 py-5 empty:hidden sm:px-10">
              <Alert v-if="pc.blockedPhone" variant="destructive" class="animate-anant-rise bg-[color-mix(in_oklab,var(--destructive)_8%,var(--card))]">
                <ShieldAlert aria-hidden="true" />
                <AlertTitle>{{ t("active.blockedTitle") }}</AlertTitle>
                <AlertDescription class="opacity-100">{{ t("active.blockedBody") }}</AlertDescription>
              </Alert>
              <Alert v-if="pc.damagedFiles" variant="destructive" class="animate-anant-rise bg-[color-mix(in_oklab,var(--destructive)_8%,var(--card))]">
                <ShieldAlert aria-hidden="true" />
                <AlertDescription class="opacity-100">{{ t("active.damaged", pc.damagedFiles) }}</AlertDescription>
              </Alert>
              <Alert v-if="saveError" variant="destructive" class="animate-anant-rise bg-[color-mix(in_oklab,var(--destructive)_8%,var(--card))]">
                <CircleAlert aria-hidden="true" />
                <AlertDescription class="opacity-100">{{ saveError }}</AlertDescription>
              </Alert>
              <Alert v-if="pc.error" variant="destructive" class="animate-anant-rise bg-[color-mix(in_oklab,var(--destructive)_8%,var(--card))]">
                <CircleAlert aria-hidden="true" />
                <AlertDescription class="opacity-100">{{ t("errors.network") }}. {{ t("errors.networkBody") }}</AlertDescription>
              </Alert>
            </div>

            <ItemGroup v-if="pc.files.length" class="py-2 sm:px-6" aria-live="polite">
              <TransitionGroup name="list" appear>
                <Item
                  v-for="file in pc.files"
                  :key="file.id"
                  size="sm"
                  class="rounded-none border-0 border-border transition-colors not-first:border-t hover:bg-accent/60"
                >
                  <button
                    type="button"
                    class="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-md text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    :aria-label="t('active.openFile', { name: itemName(file) })"
                    @click="previewId = file.id"
                  >
                    <ItemMedia variant="icon">
                      <component :is="fileIcon(file.name)" class="text-primary" aria-hidden="true" />
                    </ItemMedia>
                    <ItemContent class="min-w-0">
                      <ItemTitle class="block w-full truncate">{{ itemName(file) }}</ItemTitle>
                      <ItemDescription class="tabular-nums">
                        {{ noteTypeOf(file.name) ? t("share.view") : formatSize(file.size) }}
                      </ItemDescription>
                    </ItemContent>
                  </button>

                  <!-- A note is read and copied here, so a password is not left in the downloads folder. -->
                  <ItemActions v-if="!noteTypeOf(file.name)">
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
              </TransitionGroup>
            </ItemGroup>
          </main>

          <aside class="rounded-b-xl border-t bg-muted/50 p-6 sm:p-8 lg:w-88 lg:rounded-l-none lg:rounded-r-xl lg:border-t-0 lg:border-l">
            <div class="mx-auto max-w-xs space-y-4 lg:sticky lg:top-24">
              <h2 class="text-center text-base font-semibold">{{ t("active.addPhone") }}</h2>
              <template v-if="pc.qr">
                <Reveal :reveal-key="pc.qr.url">
                  <QrTile :url="pc.qr.url" :remaining="qrLeft / 300_000" />
                </Reveal>
                <p class="flex items-center justify-center gap-2 text-sm font-medium text-muted-foreground tabular-nums">
                  <Clock class="size-4 shrink-0" aria-hidden="true" />
                  {{ qrLeft > 0 ? t("waiting.newCode", { time: formatClock(qrLeft) }) : t("waiting.preparing") }}
                </p>
                <CopyLink v-if="qrLeft > 0" :url="pc.qr.url" />
              </template>
              <p v-else class="text-center text-sm text-muted-foreground">
                {{ pc.phones >= MAX_PHONES ? t("active.full", { max: MAX_PHONES }) : t("waiting.preparing") }}
              </p>
              <p class="flex items-center justify-center gap-2 border-t pt-4 text-sm font-medium">
                <img :src="shieldIcon" alt="" width="32" height="32" />
                {{ t("security.badge") }}
              </p>
            </div>
          </aside>
        </div>
      </Card>
    </div>

    <FilePreview v-model="previewId" :files="pc.files" />

    <AlertDialog :open="deleted !== null" @update:open="(open: boolean) => { if (!open) deleted = null; }">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle class="wrap-anywhere">{{ t("remove.goneTitle", { name: deleted ?? "" }) }}</AlertDialogTitle>
          <AlertDialogDescription>{{ t("remove.goneBody") }}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction>{{ t("remove.close") }}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
</template>
