<script setup lang="ts">
import { TooltipProvider } from "@anantui/vue";
import { RouterView } from "vue-router";
import HumanCheck from "./components/HumanCheck.vue";
import { check } from "./lib/turnstile";
</script>

<template>
  <TooltipProvider>
    <RouterView />
  </TooltipProvider>
  <HumanCheck v-if="check" />
</template>
