<script setup lang="ts">
import { Button } from "@anantui/vue";
import { nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import shieldIcon from "../assets/icons/shield.svg";
import { AppError, errorCode } from "../lib/errors";
import { check, loadTurnstile, siteKey } from "../lib/turnstile";

/**
 * Runs one Turnstile check. Most people never see it: the dialog opens only when
 * Cloudflare needs a click. Until then it is in the page but invisible, because the
 * widget has to be laid out to work. A native dialog can switch without reloading it.
 */
const { t } = useI18n();
const dialog = ref<HTMLDialogElement>();
const holder = ref<HTMLElement>();
const asking = ref(false);
const current = check.value;
let remove: (() => void) | undefined;
let unmounted = false;

const fail = (code: "check_failed" | "network" = "check_failed") => current?.fail(new AppError(code));

async function ask() {
  if (asking.value) return;
  asking.value = true;
  // The dialog must stop being inert first, or it cannot take the focus.
  await nextTick();
  dialog.value?.close();
  dialog.value?.showModal();
  // Otherwise Cloudflare's frame gets the focus, and swallows Escape.
  dialog.value?.focus();
}

onMounted(async () => {
  dialog.value?.show();
  try {
    const turnstile = await loadTurnstile();
    if (unmounted || !holder.value || !current) return;
    const id = turnstile.render(holder.value, {
      sitekey: siteKey!,
      appearance: "interaction-only",
      theme: "light",
      size: "flexible",
      callback: current.pass,
      "before-interactive-callback": ask,
      "error-callback": () => fail(),
      "timeout-callback": () => fail(),
    });
    remove = () => turnstile.remove(id);
  } catch (cause) {
    fail(errorCode(cause) === "network" ? "network" : "check_failed");
  }
});
onBeforeUnmount(() => {
  unmounted = true;
  remove?.();
  dialog.value?.close();
});
</script>

<template>
  <dialog
    ref="dialog"
    tabindex="-1"
    class="fixed inset-0 z-50 m-auto w-[min(26rem,calc(100%-2rem))] rounded-2xl bg-popover px-3 py-6 text-popover-foreground shadow-lg outline-none backdrop:bg-navy/40 backdrop:backdrop-blur-sm sm:p-8"
    :class="asking ? 'animate-anant-rise' : 'pointer-events-none opacity-0'"
    :inert="!asking"
    :aria-hidden="!asking"
    aria-labelledby="human-check-title"
    aria-describedby="human-check-body"
    @cancel.prevent="fail()"
  >
    <div class="flex flex-col items-center text-center">
      <img :src="shieldIcon" alt="" width="72" height="72" />
      <h2 id="human-check-title" class="mt-3 text-2xl font-semibold tracking-tight text-balance [&:lang(km)]:tracking-normal">
        {{ t("check.title") }}
      </h2>
      <p id="human-check-body" class="mt-1.5 text-sm text-muted-foreground">{{ t("check.body") }}</p>
      <div ref="holder" class="mt-6 min-h-[65px] w-full" />
      <Button type="button" variant="ghost" class="mt-3" @click="fail()">{{ t("share.cancel") }}</Button>
    </div>
  </dialog>
</template>
