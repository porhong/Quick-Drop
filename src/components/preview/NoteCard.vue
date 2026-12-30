<script setup lang="ts">
import { Button, Card, CardContent, CardHeader, CardTitle } from "@anantui/vue";
import { Check, CircleAlert, Copy, ExternalLink, Eye, EyeOff } from "@lucide/vue";
import { computed, onBeforeUnmount, ref } from "vue";
import { useI18n } from "vue-i18n";
import { fileIcon } from "../../lib/file-icon";
import { webAddress, type Note } from "../../lib/note";

/** Received text is only ever shown as text. Secrets stay covered until someone shows them. */
const props = defineProps<{ note: Note }>();
const { t } = useI18n();

const shown = ref(new Set<string>());
const result = ref<{ key: string; ok: boolean } | null>(null);
let timer: ReturnType<typeof setTimeout> | undefined;

const link = computed(() =>
  props.note.type === "link" ? webAddress(props.note.values[0]?.value ?? "") : null,
);

function toggle(key: string) {
  if (!shown.value.delete(key)) shown.value.add(key);
}

async function copy(key: string, value: string) {
  let ok = true;
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    ok = false;
  }
  clearTimeout(timer);
  result.value = { key, ok };
  timer = setTimeout(() => (result.value = null), 3000);
}
onBeforeUnmount(() => clearTimeout(timer));
</script>

<template>
  <div class="size-full overflow-auto">
    <div class="flex min-h-full items-center justify-center p-6">
      <Card class="w-full max-w-lg animate-anant-rise">
        <CardHeader>
          <CardTitle class="flex items-center gap-2.5 text-xl">
            <component :is="fileIcon(`${note.type}.qdnote`)" class="size-5 text-primary" aria-hidden="true" />
            {{ t(`share.types.${note.type}`) }}
          </CardTitle>
        </CardHeader>
        <CardContent class="space-y-4">
          <dl class="space-y-4">
            <div v-for="field in note.values" :key="field.key">
              <dt class="text-sm font-medium text-muted-foreground">{{ t(`share.fields.${field.key}`) }}</dt>
              <dd class="mt-1 flex items-start gap-2">
                <span class="max-h-[50dvh] min-w-0 flex-1 overflow-auto py-1.5 text-lg leading-normal wrap-anywhere whitespace-pre-wrap" :data-field="field.key">{{ field.hidden && !shown.has(field.key) ? "••••••••••" : field.value }}</span>
                <Button
                  v-if="field.hidden"
                  variant="secondary"
                  size="icon"
                  :aria-label="t(shown.has(field.key) ? 'share.hide' : 'share.show')"
                  @click="toggle(field.key)"
                >
                  <EyeOff v-if="shown.has(field.key)" aria-hidden="true" />
                  <Eye v-else aria-hidden="true" />
                </Button>
                <Button
                  variant="secondary"
                  size="icon"
                  :aria-label="t('share.copy', { name: t(`share.fields.${field.key}`) })"
                  @click="copy(field.key, field.value)"
                >
                  <Copy v-if="result?.key !== field.key" aria-hidden="true" />
                  <Check v-else-if="result.ok" class="text-success" aria-hidden="true" />
                  <CircleAlert v-else class="text-destructive" aria-hidden="true" />
                </Button>
              </dd>
            </div>
          </dl>
          <p class="min-h-5 text-sm text-muted-foreground" role="status">
            {{ result ? t(result.ok ? "share.copied" : "share.copyFailed") : "" }}
          </p>
          <Button v-if="link" as="a" :href="link" target="_blank" rel="noopener noreferrer" class="w-full">
            <ExternalLink aria-hidden="true" />{{ t("share.openLink") }}
          </Button>
        </CardContent>
      </Card>
    </div>
  </div>
</template>
