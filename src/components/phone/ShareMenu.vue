<script setup lang="ts">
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
import type { NoteType } from "../../lib/note";
import { usePhoneStore } from "../../stores/phone";
import NoteDialog from "./NoteDialog.vue";

const phone = usePhoneStore();
const { t } = useI18n();
const photoInput = ref<HTMLInputElement>();
const cameraInput = ref<HTMLInputElement>();
const fileInput = ref<HTMLInputElement>();
const note = ref<NoteType | null>(null);

const choices = [
  { type: "photos", icon: photosIcon, open: () => photoInput.value?.click() },
  { type: "camera", icon: cameraIcon, open: () => cameraInput.value?.click() },
  { type: "files", icon: filesIcon, open: () => fileInput.value?.click() },
  ...([
    ["text", textIcon], ["link", linkIcon], ["secret", secretIcon],
    ["login", loginIcon], ["wifi", wifiIcon], ["contact", contactIcon],
  ] as const).map(([type, icon]) => ({ type, icon, open: () => { note.value = type; } })),
];

function pick(event: Event) {
  const input = event.target as HTMLInputElement;
  if (input.files) phone.addFiles(Array.from(input.files));
  input.value = "";
}
</script>

<template>
  <ul class="grid grid-cols-3 gap-2.5">
    <li v-for="choice in choices" :key="choice.type">
      <button
        type="button"
        class="flex size-full cursor-pointer flex-col items-center gap-1.5 rounded-xl border bg-card px-1 pt-3 pb-2.5 text-center text-sm font-medium shadow-xs outline-none transition-[background-color,border-color,scale] hover:border-ring hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
        @click="choice.open"
      >
        <img :src="choice.icon" alt="" width="48" height="48" />
        {{ t(`share.types.${choice.type}`) }}
      </button>
    </li>
  </ul>
  <input ref="photoInput" type="file" accept="image/*,video/*" multiple hidden data-testid="photos" @change="pick" />
  <input ref="cameraInput" type="file" accept="image/*" capture="environment" hidden data-testid="camera" @change="pick" />
  <input ref="fileInput" type="file" multiple hidden data-testid="files" @change="pick" />
  <NoteDialog v-model="note" @send="(file: File) => phone.addFiles([file])" />
</template>
