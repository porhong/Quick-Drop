<script setup lang="ts">
import { Button, Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@anantui/vue";
import { Plus } from "@lucide/vue";
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import cameraIcon from "../../assets/icons/share-camera.svg";
import contactIcon from "../../assets/icons/share-contact.svg";
import filesIcon from "../../assets/icons/share-files.svg";
import linkIcon from "../../assets/icons/share-link.svg";
import loginIcon from "../../assets/icons/share-login.svg";
import photosIcon from "../../assets/icons/share-photos.svg";
import secretIcon from "../../assets/icons/share-secret.svg";
import textIcon from "../../assets/icons/share-text.svg";
import wifiIcon from "../../assets/icons/share-wifi.svg";
import { MAX_FILE_BYTES, MAX_FILES } from "../../lib/limits";
import type { NoteType } from "../../lib/note";
import { usePhoneStore } from "../../stores/phone";
import NoteDialog from "./NoteDialog.vue";
import ShareGrid from "./ShareGrid.vue";

/** Once something is shared, the choices move behind one button, to make room for the list. */
defineProps<{ compact: boolean }>();

const phone = usePhoneStore();
const { t } = useI18n();
const photoInput = ref<HTMLInputElement>();
const cameraInput = ref<HTMLInputElement>();
const fileInput = ref<HTMLInputElement>();
const note = ref<NoteType | null>(null);
const open = ref(false);
const more = ref<HTMLElement>();

const choices = [
  { type: "photos", icon: photosIcon, open: () => photoInput.value?.click() },
  { type: "camera", icon: cameraIcon, open: () => cameraInput.value?.click() },
  { type: "files", icon: filesIcon, open: () => fileInput.value?.click() },
  ...([
    ["text", textIcon], ["link", linkIcon], ["secret", secretIcon],
    ["login", loginIcon], ["wifi", wifiIcon], ["contact", contactIcon],
  ] as const).map(([type, icon]) => ({ type, icon, open: () => { note.value = type; } })),
];

// The button that had the focus is replaced, so pass it on instead of losing it.
function keepFocus(block: Element) {
  if (document.activeElement === document.body) block.querySelector("button")?.focus({ preventScroll: true });
}

// The choice that opened the form went away with the sheet, so focus the button behind it.
function returnFocus(event: Event) {
  const button = more.value?.querySelector("button");
  if (!button) return;
  event.preventDefault();
  button.focus({ preventScroll: true });
}

function pick(event: Event) {
  const input = event.target as HTMLInputElement;
  if (input.files) phone.addFiles(Array.from(input.files));
  input.value = "";
}
</script>

<template>
  <Transition name="swap" mode="out-in" @enter="keepFocus">
    <ShareGrid v-if="!compact" :choices="choices" />
    <div v-else ref="more">
      <Button size="lg" class="h-12 w-full text-base" @click="open = true">
        <Plus aria-hidden="true" />{{ t("share.more") }}
      </Button>
    </div>
  </Transition>

  <!-- A bottom sheet on a phone, and a popup in the middle of a wider screen. -->
  <Sheet v-model:open="open">
    <SheetContent
      side="bottom"
      :show-close-button="false"
      class="max-h-[90dvh] overflow-y-auto rounded-t-3xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:inset-0 sm:m-auto sm:h-fit sm:w-full sm:max-w-md sm:rounded-2xl sm:border sm:p-6"
      @close-auto-focus="(event: Event) => { if (note) event.preventDefault(); }"
    >
      <span class="mx-auto -mt-1 h-1.5 w-10 shrink-0 rounded-full bg-border sm:hidden" aria-hidden="true" />
      <SheetHeader class="p-0">
        <SheetTitle class="text-xl">{{ t("share.more") }}</SheetTitle>
        <SheetDescription>{{ t("phone.readyBody", { files: MAX_FILES, size: MAX_FILE_BYTES / 1024 / 1024 }) }}</SheetDescription>
      </SheetHeader>
      <ShareGrid :choices="choices" @choose="open = false" />
      <Button variant="secondary" size="lg" @click="open = false">{{ t("share.cancel") }}</Button>
    </SheetContent>
  </Sheet>

  <!-- Outside the sheet, because they are still needed after it closes. -->
  <input ref="photoInput" type="file" accept="image/*,video/*" multiple hidden data-testid="photos" @change="pick" />
  <input ref="cameraInput" type="file" accept="image/*" capture="environment" hidden data-testid="camera" @change="pick" />
  <input ref="fileInput" type="file" multiple hidden data-testid="files" @change="pick" />
  <NoteDialog v-model="note" @send="(file: File) => phone.addFiles([file])" @close-auto-focus="returnFocus" />
</template>
