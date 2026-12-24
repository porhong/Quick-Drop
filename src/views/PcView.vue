<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from "vue";
import LobbyScreen from "../components/pc/LobbyScreen.vue";
import SessionScreen from "../components/pc/SessionScreen.vue";
import { usePcStore } from "../stores/pc";

const pc = usePcStore();
const active = computed(() => pc.phase === "open" && (pc.hasPhones || pc.files.length > 0));

// Leaving the page loses the keys, and with them every file.
function warn(event: BeforeUnloadEvent) {
  if (pc.phase === "open") event.preventDefault();
}
onMounted(() => window.addEventListener("beforeunload", warn));
onBeforeUnmount(() => window.removeEventListener("beforeunload", warn));
</script>

<template>
  <SessionScreen v-if="active" />
  <LobbyScreen v-else />
</template>
