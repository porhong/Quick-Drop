<script setup lang="ts">
import {
  Button, Dialog, DialogContent, DialogDescription, DialogTitle, Spinner,
  Tooltip, TooltipContent, TooltipTrigger,
} from "@anantui/vue";
import { ChevronLeft, ChevronRight, Download, Maximize, X } from "@lucide/vue";
import { computed, defineAsyncComponent, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { errorCode } from "../../lib/errors";
import { detectBlobKind } from "../../lib/file-kind";
import { useItemName } from "../../lib/item-name";
import { noteTypeOf, readNote, type Note } from "../../lib/note";
import { saveBlob } from "../../lib/save-file";
import { usePcStore, type ReceivedFile } from "../../stores/pc";
import NoteCard from "./NoteCard.vue";

const PdfViewer = defineAsyncComponent(() => import("./PdfViewer.vue"));

const props = defineProps<{ files: ReceivedFile[] }>();
const openId = defineModel<string | null>({ required: true });
const pc = usePcStore();
const { t } = useI18n();
const itemName = useItemName();

type View =
  | { state: "loading" }
  | { state: "image" | "video"; url: string }
  | { state: "pdf"; blob: Blob }
  | { state: "note"; note: Note }
  | { state: "download-only" | "unsupported-video" }
  | { state: "failed"; reason: "network" | "security" | "read" };

const view = shallowRef<View>({ state: "loading" });
const saving = ref(false);
const index = computed(() => props.files.findIndex((file) => file.id === openId.value));
const file = computed(() => props.files[index.value]);

let url: string | null = null;
function releaseUrl() {
  if (url) URL.revokeObjectURL(url);
  url = null;
}

/** Drops the result of a file that is no longer the open one. */
let request = 0;

async function load(id: string) {
  const current = ++request;
  releaseUrl();
  view.value = { state: "loading" };
  let next: View;
  try {
    const blob = await pc.openFile(id);
    next = await buildView(blob).catch((): View => ({ state: "failed", reason: "read" }));
  } catch (cause) {
    next = { state: "failed", reason: errorCode(cause) === "security" ? "security" : "network" };
  }
  if (current !== request) {
    if ("url" in next) URL.revokeObjectURL(next.url);
    return;
  }
  if ("url" in next) url = next.url;
  view.value = next;
}

async function buildView(blob: Blob): Promise<View> {
  const { kind, mime } = await detectBlobKind(blob);
  switch (kind) {
    case "image":
    case "video":
      return { state: kind, url: URL.createObjectURL(new Blob([blob], { type: mime })) };
    case "heic": {
      const { heicTo } = await import("heic-to/csp");
      const jpeg = await heicTo({ blob: new Blob([blob], { type: mime }), type: "image/jpeg", quality: 0.92 });
      return { state: "image", url: URL.createObjectURL(jpeg) };
    }
    case "pdf":
      return { state: "pdf", blob };
    case "note":
      return { state: "note", note: await readNote(blob) };
    default:
      return { state: "download-only" };
  }
}

function go(step: number) {
  const next = props.files[index.value + step];
  if (next) openId.value = next.id;
}

async function save() {
  if (!file.value) return;
  saving.value = true;
  try {
    saveBlob(await pc.openFile(file.value.id), file.value.name);
  } catch (cause) {
    releaseUrl();
    view.value = { state: "failed", reason: errorCode(cause) === "security" ? "security" : "network" };
  } finally {
    saving.value = false;
  }
}

function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen().catch(() => {});
}

/** The PDF viewer uses these keys for pages. */
function onKey(event: KeyboardEvent) {
  if (!openId.value || view.value.state === "pdf" || view.value.state === "video") return;
  if (event.key === "ArrowRight" || event.key === "PageDown") go(1);
  else if (event.key === "ArrowLeft" || event.key === "PageUp") go(-1);
}
window.addEventListener("keydown", onKey);

watch(openId, (id) => {
  if (id) return void load(id);
  request++;
  releaseUrl();
  view.value = { state: "loading" };
  if (document.fullscreenElement) void document.exitFullscreen();
});
onBeforeUnmount(() => {
  request++;
  releaseUrl();
  window.removeEventListener("keydown", onKey);
});

const message = computed(() => {
  switch (view.value.state) {
    case "download-only":
      return { title: t("preview.downloadOnlyTitle"), body: t("preview.downloadOnlyBody") };
    case "unsupported-video":
      return { title: t("preview.videoTitle"), body: t("preview.videoBody") };
    case "failed": {
      const reasons = { network: "failedNetwork", security: "failedSecurity", read: "failedRead" };
      return { title: t("preview.failedTitle"), body: t(`preview.${reasons[view.value.reason]}`) };
    }
    default:
      return null;
  }
});
/** Focusing the first button would open its tooltip, which then takes the first Escape. */
function focusPreview(event: Event) {
  event.preventDefault();
  (event.currentTarget as HTMLElement | null)?.focus();
}
const bar = "text-white/85 hover:bg-white/10 hover:text-white hover:shadow-none";
</script>

<template>
  <Dialog :open="openId !== null" @update:open="(open: boolean) => { if (!open) openId = null; }">
    <DialogContent
      v-if="file"
      :show-close-button="false"
      @open-auto-focus="focusPreview"
      class="inset-0 top-0 left-0 flex h-dvh max-h-none w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none bg-black p-0 text-white ring-0 sm:max-w-none"
    >
      <header class="flex items-center gap-1 border-b border-white/10 bg-black/80 px-4 py-2 backdrop-blur-sm">
        <DialogTitle class="min-w-0 flex-1 truncate text-base font-medium text-white">{{ itemName(file) }}</DialogTitle>
        <DialogDescription class="mr-3 shrink-0 text-sm text-white/70 tabular-nums">
          {{ t("preview.position", { current: index + 1, total: files.length }) }}
        </DialogDescription>
        <Tooltip>
          <TooltipTrigger as-child>
            <Button variant="ghost" size="icon-lg" :class="bar" :disabled="index <= 0" :aria-label="t('preview.previousFile')" @click="go(-1)">
              <ChevronLeft aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{{ t("preview.previousFile") }}</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger as-child>
            <Button variant="ghost" size="icon-lg" :class="bar" :disabled="index >= files.length - 1" :aria-label="t('preview.nextFile')" @click="go(1)">
              <ChevronRight aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{{ t("preview.nextFile") }}</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger as-child>
            <Button variant="ghost" size="icon-lg" :class="bar" :aria-label="t('preview.fullscreen')" @click="toggleFullscreen">
              <Maximize aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{{ t("preview.fullscreen") }}</TooltipContent>
        </Tooltip>
        <Tooltip v-if="!noteTypeOf(file.name) && view.state !== 'note'">
          <TooltipTrigger as-child>
            <Button variant="ghost" size="icon-lg" :class="bar" :loading="saving" :aria-label="t('active.downloadFile', { name: file.name })" @click="save">
              <Download aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{{ t("active.download") }}</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger as-child>
            <Button variant="ghost" size="icon-lg" :class="bar" :aria-label="t('preview.close')" @click="openId = null">
              <X aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{{ t("preview.close") }}</TooltipContent>
        </Tooltip>
      </header>

      <div class="relative flex min-h-0 flex-1 items-center justify-center">
        <p v-if="view.state === 'loading'" role="status" class="flex items-center gap-3 text-white/80">
          <Spinner class="size-5" />{{ t("preview.loading", { name: itemName(file) }) }}
        </p>
        <img
          v-else-if="view.state === 'image'"
          :src="view.url"
          :alt="file.name"
          class="max-h-full max-w-full animate-fade-in object-contain"
          @error="view = { state: 'failed', reason: 'read' }"
        />
        <video
          v-else-if="view.state === 'video'"
          :src="view.url"
          controls
          autoplay
          class="max-h-full max-w-full animate-fade-in"
          @error="view = { state: 'unsupported-video' }"
        />
        <PdfViewer v-else-if="view.state === 'pdf'" :key="file.id" :blob="view.blob" @failed="view = { state: 'failed', reason: 'read' }" />
        <NoteCard v-else-if="view.state === 'note'" :key="file.id" :note="view.note" />
        <div v-else-if="message" class="max-w-md animate-anant-rise px-6 text-center">
          <h2 class="text-2xl font-semibold tracking-tight text-balance">{{ message.title }}</h2>
          <p class="mt-2 text-white/75">{{ message.body }}</p>
          <div class="mt-6 flex justify-center">
            <Button v-if="view.state === 'failed' && view.reason === 'network'" @click="load(file.id)">
              {{ t("preview.retry") }}
            </Button>
            <Button v-else-if="view.state !== 'failed' || view.reason === 'read'" :loading="saving" @click="save">
              <Download aria-hidden="true" />{{ t("active.download") }}
            </Button>
          </div>
        </div>
      </div>
    </DialogContent>
  </Dialog>
</template>
