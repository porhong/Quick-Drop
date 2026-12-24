<script setup lang="ts">
import { TooltipProvider } from "@anantui/vue";
import { RouterView } from "vue-router";
</script>

<template>
  <TooltipProvider>
    <RouterView />
  </TooltipProvider>
</template>
