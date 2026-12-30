<script setup lang="ts">
import { Button, Spinner } from "@anantui/vue";
import { CameraOff } from "@lucide/vue";
import { onBeforeUnmount, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { parseJoinUrl, type JoinLink } from "../../lib/join-link";

/**
 * Reads a join code with the camera for as long as it is on the page. Pictures are
 * checked here and never stored or sent. The code holds the pairing secret, so what
 * was read goes only to the parent, not to the address bar, state or logs.
 */
const emit = defineEmits<{ found: [link: JoinLink] }>();
const { t } = useI18n();
const video = ref<HTMLVideoElement>();
const state = ref<"starting" | "scanning" | "blocked" | "unavailable">("starting");
const wrongCode = ref(false);

/** Enough for the dense join code, and quick to check on a phone. */
const SIZE = 640;
const INTERVAL_MS = 150;
let stream: MediaStream | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let run = 0;

function stop() {
  run++;
  clearTimeout(timer);
  for (const track of stream?.getTracks() ?? []) track.stop();
  stream = undefined;
}

async function start() {
  stop();
  const current = run;
  state.value = "starting";
  wrongCode.value = false;
  try {
    const [camera, { default: jsQR }] = await Promise.all([
      navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      }),
      import("jsqr"),
    ]);
    // Closed while the browser was asking for permission.
    if (current !== run || !video.value) return camera.getTracks().forEach((track) => track.stop());
    stream = camera;
    camera.getVideoTracks()[0]?.addEventListener("ended", () => {
      if (current === run) state.value = "unavailable";
    });
    video.value.srcObject = camera;
    await video.value.play();
    if (current !== run) return;
    state.value = "scanning";

    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = SIZE;
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    const look = () => {
      const source = video.value;
      if (current !== run || !source) return;
      const side = Math.min(source.videoWidth, source.videoHeight);
      if (side) {
        // The same middle square that is on the screen.
        context.drawImage(source, (source.videoWidth - side) / 2, (source.videoHeight - side) / 2, side, side, 0, 0, SIZE, SIZE);
        const code = jsQR(context.getImageData(0, 0, SIZE, SIZE).data, SIZE, SIZE, { inversionAttempts: "dontInvert" });
        if (code?.data) {
          const link = parseJoinUrl(code.data, location.origin);
          if (link) {
            stop();
            return emit("found", link);
          }
          wrongCode.value = true;
        }
      }
      timer = setTimeout(look, INTERVAL_MS);
    };
    look();
  } catch (cause) {
    if (current !== run) return;
    stop();
    state.value = cause instanceof DOMException && cause.name === "NotAllowedError" ? "blocked" : "unavailable";
  }
}

onMounted(start);
onBeforeUnmount(stop);
</script>

<template>
  <div
    v-if="state === 'blocked' || state === 'unavailable'"
    class="flex flex-col items-center gap-3 rounded-2xl bg-muted px-5 py-8 text-center"
    role="alert"
  >
    <CameraOff class="size-8 text-muted-foreground" aria-hidden="true" />
    <p class="font-medium">{{ t(`scan.${state}`) }}</p>
    <p class="text-sm text-muted-foreground">{{ t("phone.scanHint") }}</p>
    <Button variant="secondary" @click="start">{{ t("preview.retry") }}</Button>
  </div>
  <div v-else class="relative mx-auto aspect-square w-full max-w-[min(22rem,50dvh)] overflow-hidden rounded-2xl bg-black">
    <video ref="video" class="size-full object-cover" :aria-label="t('scan.view')" playsinline muted />
    <div class="pointer-events-none absolute inset-[12%] rounded-2xl border-[3px] border-white/90" aria-hidden="true" />
    <Spinner v-if="state === 'starting'" class="absolute inset-0 m-auto size-8 text-white" />
    <p v-if="wrongCode" role="status" class="absolute inset-x-3 bottom-3 rounded-full bg-black/80 px-4 py-2 text-center text-sm font-medium text-white">
      {{ t("scan.wrong") }}
    </p>
  </div>
</template>
