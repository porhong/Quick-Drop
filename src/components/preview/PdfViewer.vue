<script setup lang="ts">
import { Alert, AlertDescription, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label, Separator, Spinner } from "@anantui/vue";
import { ChevronLeft, ChevronRight, Lock, Minus, Plus } from "@lucide/vue";
import {
  getDocument, GlobalWorkerOptions, PasswordResponses,
  type PDFDocumentLoadingTask, type PDFDocumentProxy, type RenderTask,
} from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

GlobalWorkerOptions.workerSrc = workerUrl;

const props = defineProps<{ blob: Blob }>();
const emit = defineEmits<{ failed: [] }>();
const { t } = useI18n();

const MAX_CANVAS_PIXELS = 16_000_000;
const ZOOMS = [1, 1.25, 1.5, 2, 3, 4];

const stage = ref<HTMLDivElement>();
const holder = ref<HTMLDivElement>();
const page = ref(1);
const pageCount = ref(0);
/** Multiplies the fit-to-page size, so 1 always shows the whole page. */
const zoom = ref(1);
const drawing = ref(true);
const passwordState = ref<"none" | "needed" | "wrong">("none");
const password = ref("");
let submitPassword: ((value: string) => void) | null = null;

let task: PDFDocumentLoadingTask | null = null;
let doc: PDFDocumentProxy | null = null;
let closed = false;

/** The current page and its neighbours only. */
interface Drawn {
  layout: string;
  canvas: HTMLCanvasElement;
  render?: RenderTask;
  done: Promise<void>;
}
const drawn = new Map<number, Drawn>();

async function open() {
  try {
    const base = `${import.meta.env.BASE_URL}pdfjs/`;
    const data = new Uint8Array(await props.blob.arrayBuffer());
    if (closed) return;
    // Scripts and form scripts need PDF.js's separate sandbox, which is not shipped.
    task = getDocument({
      data,
      cMapUrl: `${base}cmaps/`,
      standardFontDataUrl: `${base}standard_fonts/`,
      wasmUrl: `${base}wasm/`,
      iccUrl: `${base}iccs/`,
      enableXfa: false,
    });
    task.onPassword = (submit: (value: string) => void, reason: number) => {
      submitPassword = submit;
      passwordState.value = reason === PasswordResponses.INCORRECT_PASSWORD ? "wrong" : "needed";
      void nextTick(() => document.getElementById("pdf-password")?.focus());
    };
    doc = await task.promise;
    passwordState.value = "none";
    pageCount.value = doc.numPages;
    await show();
  } catch {
    if (!closed) emit("failed");
  }
}

function sendPassword() {
  const value = password.value;
  password.value = "";
  passwordState.value = "none";
  submitPassword?.(value);
}

function layoutKey(): string {
  return `${stage.value?.clientWidth}x${stage.value?.clientHeight}@${zoom.value}`;
}

function draw(number: number): Drawn {
  const layout = layoutKey();
  const existing = drawn.get(number);
  if (existing?.layout === layout) return existing;
  existing?.render?.cancel();

  const canvas = document.createElement("canvas");
  canvas.className = "block bg-white";
  const entry: Drawn = { layout, canvas, done: Promise.resolve() };
  entry.done = (async () => {
    const pdfPage = await doc!.getPage(number);
    const natural = pdfPage.getViewport({ scale: 1 });
    const fit = Math.min(
      stage.value!.clientWidth / natural.width,
      stage.value!.clientHeight / natural.height,
    );
    const size = pdfPage.getViewport({ scale: fit * zoom.value });
    const density = Math.min(
      window.devicePixelRatio || 1,
      Math.sqrt(MAX_CANVAS_PIXELS / (size.width * size.height)),
    );
    const viewport = pdfPage.getViewport({ scale: fit * zoom.value * density });
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    canvas.style.width = `${Math.floor(size.width)}px`;
    canvas.style.height = `${Math.floor(size.height)}px`;
    if (drawn.get(number) !== entry) return;
    entry.render = pdfPage.render({ canvas, viewport });
    await entry.render.promise;
  })();
  drawn.set(number, entry);
  return entry;
}

function drop(number: number) {
  const entry = drawn.get(number);
  if (!entry) return;
  drawn.delete(number);
  entry.done.catch(() => {});
  entry.render?.cancel();
  entry.canvas.width = 0;
}

async function show() {
  if (!doc || !holder.value || !stage.value) return;
  const wanted = page.value;
  for (const number of [...drawn.keys()]) if (Math.abs(number - wanted) > 1) drop(number);

  const entry = draw(wanted);
  drawing.value = true;
  try {
    await entry.done;
  } catch (cause) {
    if ((cause as Error)?.name !== "RenderingCancelledException" && !closed) emit("failed");
    return;
  }
  if (closed || wanted !== page.value || drawn.get(wanted) !== entry) return;
  holder.value?.replaceChildren(entry.canvas);
  stage.value?.scrollTo(0, 0);
  drawing.value = false;

  for (const number of [wanted + 1, wanted - 1]) {
    if (number >= 1 && number <= pageCount.value) draw(number).done.catch(() => {});
  }
}

const turn = (step: number) => {
  page.value = Math.min(pageCount.value, Math.max(1, page.value + step));
};
const zoomStep = (step: number) => {
  zoom.value = ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, ZOOMS.indexOf(zoom.value) + step))]!;
};
const zoomLabel = computed(() => `${Math.round(zoom.value * 100)}%`);

/** Presentation clickers send Page Up and Page Down; some send arrow keys. */
function onKey(event: KeyboardEvent) {
  const target = event.target as HTMLElement;
  if (!pageCount.value || target.closest("input")) return;
  const actions: Record<string, () => void> = {
    PageDown: () => turn(1),
    ArrowRight: () => turn(1),
    PageUp: () => turn(-1),
    ArrowLeft: () => turn(-1),
    Home: () => (page.value = 1),
    End: () => (page.value = pageCount.value),
    "+": () => zoomStep(1),
    "=": () => zoomStep(1),
    "-": () => zoomStep(-1),
    "0": () => (zoom.value = 1),
  };
  if (zoom.value === 1) {
    actions.ArrowDown = actions.PageDown!;
    actions.ArrowUp = actions.PageUp!;
  }
  if (!target.closest("button")) actions[" "] = () => turn(event.shiftKey ? -1 : 1);
  const action = event.ctrlKey || event.metaKey || event.altKey ? undefined : actions[event.key];
  if (!action) return;
  event.preventDefault();
  action();
}

let resizeTimer: ReturnType<typeof setTimeout> | undefined;
const observer = new ResizeObserver(() => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => void show(), 150);
});

watch([page, zoom], () => void show());
onMounted(() => {
  window.addEventListener("keydown", onKey);
  observer.observe(stage.value!);
  void open();
});
onBeforeUnmount(() => {
  closed = true;
  window.removeEventListener("keydown", onKey);
  observer.disconnect();
  clearTimeout(resizeTimer);
  for (const number of [...drawn.keys()]) drop(number);
  void task?.destroy();
});

const bar = "text-white/85 hover:bg-white/10 hover:text-white hover:shadow-none";
</script>

<template>
  <div class="flex size-full flex-col">
    <div ref="stage" class="relative min-h-0 flex-1 overflow-auto">
      <div ref="holder" class="flex min-h-full w-max min-w-full items-center justify-center" />
      <div v-if="drawing && passwordState === 'none'" class="pointer-events-none fixed inset-0 flex items-center justify-center">
        <Spinner class="size-8 rounded-full bg-black/60 p-1 text-white" />
      </div>
      <div v-if="passwordState !== 'none'" class="absolute inset-0 flex items-center justify-center bg-black/50 p-6 backdrop-blur-xs">
        <Card class="w-full max-w-sm shadow-dialog">
          <CardHeader class="gap-2 pb-0">
            <div class="flex size-10 items-center justify-center rounded-lg bg-accent text-primary ring-1 ring-primary/15">
              <Lock class="size-5" aria-hidden="true" />
            </div>
            <CardTitle class="text-xl tracking-tight">{{ t("preview.passwordTitle") }}</CardTitle>
            <CardDescription>{{ t("preview.passwordBody") }}</CardDescription>
          </CardHeader>
          <CardContent>
            <!-- @submit.prevent handles this in the page; the policy blocks real form posts. -->
            <form @submit.prevent="sendPassword">
              <Label for="pdf-password">{{ t("preview.passwordLabel") }}</Label>
              <!-- AnantUI's Input has no v-model yet, so bind the native value. -->
              <Input
                id="pdf-password"
                :value="password"
                type="password"
                autocomplete="off"
                class="mt-2"
                :aria-invalid="passwordState === 'wrong'"
                @input="password = ($event.target as HTMLInputElement).value"
              />
              <Alert v-if="passwordState === 'wrong'" variant="destructive" class="mt-3 py-2.5">
                <AlertDescription>{{ t("preview.passwordWrong") }}</AlertDescription>
              </Alert>
              <Button type="submit" class="mt-5 w-full" :disabled="!password">{{ t("preview.passwordOpen") }}</Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>

    <footer v-if="pageCount" class="flex items-center justify-center gap-1 border-t border-white/10 bg-black/80 py-2 backdrop-blur-sm">
      <Button variant="ghost" size="icon-lg" :class="bar" :disabled="page <= 1" :aria-label="t('preview.previousPage')" @click="turn(-1)">
        <ChevronLeft aria-hidden="true" />
      </Button>
      <span role="status" class="px-2 text-sm tabular-nums">{{ t("preview.page", { current: page, total: pageCount }) }}</span>
      <Button variant="ghost" size="icon-lg" :class="bar" :disabled="page >= pageCount" :aria-label="t('preview.nextPage')" @click="turn(1)">
        <ChevronRight aria-hidden="true" />
      </Button>
      <Separator orientation="vertical" class="mx-2 h-5 bg-white/15" />
      <Button variant="ghost" size="icon-lg" :class="bar" :disabled="zoom === 1" :aria-label="t('preview.zoomOut')" @click="zoomStep(-1)">
        <Minus aria-hidden="true" />
      </Button>
      <span class="w-12 text-center text-sm tabular-nums">{{ zoomLabel }}</span>
      <Button variant="ghost" size="icon-lg" :class="bar" :disabled="zoom === 4" :aria-label="t('preview.zoomIn')" @click="zoomStep(1)">
        <Plus aria-hidden="true" />
      </Button>
      <Button variant="ghost" :class="bar" @click="zoom = 1">{{ t("preview.fit") }}</Button>
    </footer>
  </div>
</template>
