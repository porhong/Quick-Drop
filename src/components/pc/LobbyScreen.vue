<script setup lang="ts">
import { Button, Spinner } from "@anantui/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { formatClock } from "../../lib/format";
import { useNow } from "../../lib/use-now";
import { usePcStore } from "../../stores/pc";
import AppLogo from "../AppLogo.vue";
import LanguageSwitch from "../LanguageSwitch.vue";
import QrTile from "./QrTile.vue";

/** Ready, waiting and ended share one layout, so the code lands where the eye already is. */
const pc = usePcStore();
const { t } = useI18n();
const now = useNow();

const waiting = computed(() => pc.phase === "open");
const left = computed(() => (pc.qr ? pc.qr.expiresAt - now.value : 0));
const title = computed(() =>
  waiting.value ? t("waiting.title") : pc.phase === "ended" ? t("ended.title") : t("ready.title"),
);
const errorBody = computed(() =>
  pc.error === "not_signed_in" ? t("errors.notSignedInBody") : t("errors.networkBody"),
);
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-navy text-white">
    <header class="mx-auto flex w-full max-w-7xl items-center justify-between px-6 py-5 lg:px-12">
      <AppLogo />
      <LanguageSwitch on-dark />
    </header>

    <main
      class="mx-auto grid w-full max-w-7xl flex-1 items-center gap-10 px-6 pb-12 lg:grid-cols-[1fr_minmax(0,min(34rem,68dvh))] lg:gap-20 lg:px-12"
    >
      <div class="max-w-xl">
        <h1
          class="text-4xl leading-[1.1] font-semibold tracking-tight text-balance lg:text-6xl [&:lang(km)]:leading-[1.5] [&:lang(km)]:tracking-normal lg:[&:lang(km)]:text-5xl"
        >
          {{ title }}
        </h1>

        <template v-if="waiting">
          <ol class="mt-8 space-y-3 text-lg text-white/85 lg:text-xl">
            <li v-for="step in 3" :key="step" class="flex gap-4">
              <span class="w-5 shrink-0 font-semibold text-white tabular-nums">{{ step }}</span>
              {{ t(`waiting.step${step}`) }}
            </li>
          </ol>
          <p class="mt-8 max-w-md text-white/70">{{ t("waiting.privacy") }}</p>
          <p v-if="!pc.connected" role="status" class="mt-4 font-medium">
            {{ t("active.reconnecting") }}
          </p>
          <p v-if="pc.blockedPhone" role="alert" class="mt-4 max-w-md font-medium">
            {{ t("active.blockedTitle") }}. {{ t("active.blockedBody") }}
          </p>
          <Button
            variant="ghost"
            class="mt-6 -ml-4 text-white/80 hover:bg-white/10 hover:text-white hover:shadow-none"
            @click="pc.end()"
          >
            {{ t("active.end") }}
          </Button>
        </template>

        <template v-else>
          <p class="mt-6 max-w-md text-lg text-white/80">
            {{ pc.phase === "ended" ? t("ended.body") : t("ready.body") }}
          </p>
          <Button
            variant="saffron"
            size="lg"
            class="mt-8 h-14 bg-saffron-active px-8 text-lg hover:bg-saffron-active/90"
            :loading="pc.phase === 'starting'"
            @click="pc.start()"
          >
            {{ pc.phase === "ended" ? t("ended.start") : t("ready.start") }}
          </Button>
        </template>

        <p v-if="pc.error" role="alert" class="mt-5 max-w-md font-medium">
          {{ pc.error === "not_signed_in" ? t("errors.not_signed_in") : t("errors.network") }}.
          {{ errorBody }}
        </p>
      </div>

      <div class="mx-auto w-full max-w-md lg:max-w-none">
        <QrTile :url="pc.qr?.url" :remaining="left / 300_000">
          <Spinner v-if="waiting || pc.phase === 'starting'" class="size-8 text-white" />
          <p v-else class="max-w-48 text-center text-white/60">{{ t("ready.placeholder") }}</p>
        </QrTile>
        <p class="mt-4 h-7 text-center text-lg text-white/80 tabular-nums">
          <template v-if="waiting">
            {{ left > 0 ? t("waiting.newCode", { time: formatClock(left) }) : t("waiting.preparing") }}
          </template>
        </p>
      </div>
    </main>
  </div>
</template>
