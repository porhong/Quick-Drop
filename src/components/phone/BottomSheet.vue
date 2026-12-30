<script setup lang="ts">
import { Button, Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@anantui/vue";
import { useI18n } from "vue-i18n";

/** A bottom sheet on a phone, and a popup in the middle of a wider screen. */
defineProps<{ title: string; description: string }>();
const open = defineModel<boolean>("open", { required: true });
const emit = defineEmits<{ closeAutoFocus: [event: Event] }>();
const { t } = useI18n();
</script>

<template>
  <Sheet v-model:open="open">
    <SheetContent
      side="bottom"
      :show-close-button="false"
      class="max-h-[90dvh] overflow-y-auto rounded-t-3xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:inset-0 sm:m-auto sm:h-fit sm:w-full sm:max-w-md sm:rounded-2xl sm:border sm:p-6"
      @close-auto-focus="(event: Event) => emit('closeAutoFocus', event)"
    >
      <span class="mx-auto -mt-1 h-1.5 w-10 shrink-0 rounded-full bg-border sm:hidden" aria-hidden="true" />
      <SheetHeader class="p-0">
        <SheetTitle class="text-xl">{{ title }}</SheetTitle>
        <SheetDescription>{{ description }}</SheetDescription>
      </SheetHeader>
      <slot />
      <Button variant="secondary" size="lg" @click="open = false">{{ t("share.cancel") }}</Button>
    </SheetContent>
  </Sheet>
</template>
