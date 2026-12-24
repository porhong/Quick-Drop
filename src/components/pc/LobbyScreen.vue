<script setup lang="ts">
import {
  Alert, AlertDescription, AlertTitle, Badge, Button, Reveal, Separator, Spinner, Status,
} from "@anantui/vue";
import { Clock, Lock, ShieldAlert, ShieldCheck, Trash2, UserX } from "@lucide/vue";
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
  <div class="relative flex min-h-dvh flex-col overflow-hidden bg-navy text-navy-foreground">
    <!-- AnantUI token decorative background utilities -->
    <div class="bg-anant-glow pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
    <div class="bg-anant-dots pointer-events-none absolute inset-0 opacity-35" aria-hidden="true" />

    <header class="relative z-10 mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-6 py-5 lg:px-12">
      <div class="flex items-center gap-4">
        <AppLogo />
        <Separator orientation="vertical" class="hidden h-5 bg-white/15 sm:block" />
        <Badge
          variant="outline"
          class="hidden border-white/20 bg-white/10 text-white sm:inline-flex"
        >
          <ShieldCheck aria-hidden="true" />
          {{ t("security.badge") }}
        </Badge>
      </div>
      <LanguageSwitch on-dark />
    </header>

    <main
      class="relative z-10 mx-auto grid w-full max-w-7xl flex-1 items-center gap-12 px-6 pb-14 lg:grid-cols-[1fr_minmax(0,min(32rem,64dvh))] lg:gap-20 lg:px-12"
    >
      <div class="animate-anant-rise max-w-xl">
        <Status
          v-if="waiting"
          variant="badge"
          :tone="pc.connected ? 'success' : 'warning'"
          :pulse="pc.connected"
          class="mb-6"
        >
          {{ pc.connected ? t("security.badge") : t("active.reconnecting") }}
        </Status>

        <h1
          class="text-4xl leading-[1.08] font-semibold tracking-tight text-balance lg:text-5xl xl:text-6xl [&:lang(km)]:leading-[1.5] [&:lang(km)]:tracking-normal lg:[&:lang(km)]:text-5xl"
        >
          {{ title }}
        </h1>

        <template v-if="waiting">
          <ol class="mt-8 space-y-3 text-base text-white/90 lg:text-lg">
            <li
              v-for="step in 3"
              :key="step"
              class="animate-enter-up flex items-start gap-4 rounded-lg border border-white/12 bg-white/5 px-4 py-3"
              :style="{ animationDelay: `${(step - 1) * 60}ms` }"
            >
              <Badge variant="outline" class="size-7 shrink-0 rounded-full border-white/25 bg-white/10 p-0 text-white tabular-nums">
                {{ step }}
              </Badge>
              <span class="pt-0.5 leading-snug">{{ t(`waiting.step${step}`) }}</span>
            </li>
          </ol>

          <Alert class="mt-6 border-white/15 bg-white/5 text-white/85 [&>svg]:text-white">
            <Lock aria-hidden="true" />
            <AlertDescription class="text-white/85">{{ t("waiting.privacy") }}</AlertDescription>
          </Alert>

          <Alert v-if="pc.blockedPhone" variant="destructive" class="mt-4 bg-card">
            <ShieldAlert aria-hidden="true" />
            <AlertTitle>{{ t("active.blockedTitle") }}</AlertTitle>
            <AlertDescription>{{ t("active.blockedBody") }}</AlertDescription>
          </Alert>

          <div class="mt-7">
            <Button
              variant="ghost"
              class="text-white/80 hover:bg-white/10 hover:text-white hover:shadow-none"
              @click="pc.end()"
            >
              {{ t("active.end") }}
            </Button>
          </div>
        </template>

        <template v-else>
          <p class="mt-6 max-w-md text-lg leading-relaxed text-white/80">
            {{ pc.phase === "ended" ? t("ended.body") : t("ready.body") }}
          </p>

          <div class="mt-8">
            <Button
              variant="saffron"
              size="lg"
              class="h-12 px-7 text-base"
              :loading="pc.phase === 'starting'"
              @click="pc.start()"
            >
              {{ pc.phase === "ended" ? t("ended.start") : t("ready.start") }}
            </Button>
          </div>

          <Separator class="my-8 bg-white/15" />

          <ul class="grid gap-5 text-sm text-white/80 sm:grid-cols-3 sm:gap-6">
            <li class="flex items-start gap-3 sm:flex-col sm:gap-2.5">
              <span class="flex size-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/8 text-white/90">
                <ShieldCheck class="size-4" aria-hidden="true" />
              </span>
              <span class="leading-snug text-pretty">{{ t("security.badge") }}</span>
            </li>
            <li class="flex items-start gap-3 sm:flex-col sm:gap-2.5">
              <span class="flex size-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/8 text-white/90">
                <UserX class="size-4" aria-hidden="true" />
              </span>
              <span class="leading-snug text-pretty">{{ t("security.noAccount") }}</span>
            </li>
            <li class="flex items-start gap-3 sm:flex-col sm:gap-2.5">
              <span class="flex size-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/8 text-white/90">
                <Trash2 class="size-4" aria-hidden="true" />
              </span>
              <span class="leading-snug text-pretty">{{ t("security.autoDelete") }}</span>
            </li>
          </ul>
        </template>

        <Alert v-if="pc.error" variant="destructive" class="mt-6 bg-card">
          <ShieldAlert aria-hidden="true" />
          <AlertTitle>
            {{ pc.error === "not_signed_in" ? t("errors.not_signed_in") : t("errors.network") }}
          </AlertTitle>
          <AlertDescription>{{ errorBody }}</AlertDescription>
        </Alert>
      </div>

      <div class="animate-anant-rise mx-auto w-full max-w-md [animation-delay:80ms] lg:max-w-none">
        <div class="rounded-2xl border border-white/12 bg-white/5 p-4 shadow-dialog sm:p-5">
          <Reveal :reveal-key="pc.qr?.url ?? pc.phase">
            <QrTile :url="pc.qr?.url" :remaining="left / 300_000">
              <Spinner v-if="waiting || pc.phase === 'starting'" class="size-8 text-white" />
              <div v-else class="flex max-w-48 flex-col items-center gap-3 text-center">
                <span class="flex size-12 items-center justify-center rounded-full border border-white/15 bg-white/10">
                  <Lock class="size-5 text-white/75" aria-hidden="true" />
                </span>
                <p class="text-sm leading-relaxed text-white/70">{{ t("ready.placeholder") }}</p>
              </div>
            </QrTile>
          </Reveal>

          <div class="mt-4 flex min-h-7 justify-center px-2">
            <p
              v-if="waiting"
              class="inline-flex items-center gap-2 text-sm font-medium text-white/80 tabular-nums"
            >
              <Clock class="size-4 shrink-0 text-white/70" aria-hidden="true" />
              <span>
                {{ left > 0 ? t("waiting.newCode", { time: formatClock(left) }) : t("waiting.preparing") }}
              </span>
            </p>
            <p
              v-else
              class="inline-flex items-start gap-2 text-left text-xs leading-relaxed text-white/75"
            >
              <ShieldCheck class="mt-0.5 size-4 shrink-0 text-white/75" aria-hidden="true" />
              <span class="text-balance">{{ t("security.privateNote") }}</span>
            </p>
          </div>
        </div>
      </div>
    </main>
  </div>
</template>
