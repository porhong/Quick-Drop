<script setup lang="ts">
import {
  Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
  Input, Label, Textarea,
} from "@anantui/vue";
import { Eye, EyeOff, Send } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { createNote, noteFields, webAddress, type NoteType } from "../../lib/note";

const type = defineModel<NoteType | null>({ required: true });
const emit = defineEmits<{ send: [file: File]; closeAutoFocus: [event: Event] }>();
const { t } = useI18n();

/** What is typed stays in this component, and is cleared as soon as the dialog closes. */
const values = ref<Record<string, string>>({});
const shown = ref(false);
const badLink = ref(false);
/** Keeps the form in place while the dialog fades out. */
const last = ref<NoteType>("text");

watch(type, (value) => {
  values.value = {};
  shown.value = false;
  badLink.value = false;
  if (value) last.value = value;
}, { flush: "sync" });

const fields = computed(() => noteFields(last.value));
const hasSecret = computed(() => fields.value.some((field) => field.hidden));
const complete = computed(() =>
  fields.value.every((field) => field.optional || values.value[field.key]?.trim()),
);

function set(key: string, event: Event) {
  values.value[key] = (event.target as HTMLInputElement | HTMLTextAreaElement).value;
  badLink.value = false;
}

function send() {
  if (!type.value || !complete.value) return;
  const filled = { ...values.value };
  if (type.value === "link") {
    const address = webAddress(filled.url ?? "");
    badLink.value = !address;
    if (!address) return;
    filled.url = address;
  }
  emit("send", createNote(type.value, filled));
  type.value = null;
}
</script>

<template>
  <Dialog :open="type !== null" @update:open="(open: boolean) => { if (!open) type = null; }">
    <!-- Near the top on a phone, so the keyboard does not cover it. -->
    <DialogContent
      :show-close-button="false"
      class="rounded-xl max-sm:top-4 max-sm:translate-y-0 sm:max-w-md"
      @close-auto-focus="(event: Event) => emit('closeAutoFocus', event)"
    >
      <DialogHeader class="pr-0">
        <DialogTitle>{{ t(`share.types.${last}`) }}</DialogTitle>
        <DialogDescription>{{ t(hasSecret ? "share.hiddenBody" : "share.body") }}</DialogDescription>
      </DialogHeader>
      <!-- @submit.prevent handles this in the page; the policy blocks real form posts. -->
      <form class="space-y-4" autocomplete="off" novalidate @submit.prevent="send">
        <div v-for="field in fields" :key="field.key" class="space-y-2">
          <Label :for="`note-${field.key}`">
            {{ t(`share.fields.${field.key}`) }}
            <span v-if="field.optional" class="font-normal text-muted-foreground">{{ t("share.optional") }}</span>
          </Label>
          <Textarea
            v-if="field.multiline"
            :id="`note-${field.key}`"
            class="max-h-[40dvh] min-h-32 rounded-2xl text-base text-foreground"
            :value="values[field.key] ?? ''"
            :maxlength="field.maxLength"
            @input="set(field.key, $event)"
          />
          <div v-else class="flex items-center gap-2">
            <Input
              :id="`note-${field.key}`"
              class="h-11 text-base text-foreground"
              :type="field.hidden && !shown ? 'password' : (field.input ?? 'text')"
              :value="values[field.key] ?? ''"
              :maxlength="field.maxLength ?? 500"
              autocomplete="off"
              autocapitalize="off"
              spellcheck="false"
              :aria-invalid="field.key === 'url' && badLink"
              :aria-describedby="field.key === 'url' && badLink ? 'note-error' : undefined"
              @input="set(field.key, $event)"
            />
            <Button
              v-if="field.hidden"
              type="button"
              variant="secondary"
              size="icon-lg"
              :aria-label="t(shown ? 'share.hide' : 'share.show')"
              @click="shown = !shown"
            >
              <EyeOff v-if="shown" aria-hidden="true" />
              <Eye v-else aria-hidden="true" />
            </Button>
          </div>
        </div>
        <p v-if="badLink" id="note-error" role="alert" class="text-sm font-medium text-destructive">{{ t("share.badLink") }}</p>
        <DialogFooter>
          <Button type="button" variant="secondary" size="lg" @click="type = null">{{ t("share.cancel") }}</Button>
          <Button type="submit" size="lg" :disabled="!complete">
            <Send aria-hidden="true" />{{ t("share.send") }}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
