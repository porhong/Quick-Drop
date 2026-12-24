<script setup lang="ts">
import { Alert, AlertDescription, AlertTitle, Badge, Button, Separator, Spinner, Status } from "@anantui/vue";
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
  <div class="relative flex min-h-dvh flex-col overflow-hidden bg-navy text-white">
    <!-- Subtle architectural ambient glow & hairline dot field -->
    <div
      class="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_55%_at_75%_20%,rgba(69,117,205,0.28),transparent_70%),radial-gradient(45%_45%_at_15%_85%,rgba(236,101,43,0.10),transparent_70%)]"
      aria-hidden="true"
    />
    <div
      class="pointer-events-none absolute inset-0 opacity-[0.06] [background-image:radial-gradient(circle_at_1px_1px,#fff_1px,transparent_0)] [background-size:24px_24px]"
      aria-hidden="true"
    />

    <header class="relative z-10 mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-6 py-5 lg:px-12">
      <div class="flex items-center gap-4">
        <AppLogo />
        <Separator orientation="vertical" class="hidden h-5 bg-white/15 sm:block" />
        <Badge
          variant="outline"
          class="hidden border-white/15 bg-white/8 text-white/90 sm:inline-flex"
        >
          <ShieldCheck class="size-3.5 text-emerald-300" aria-hidden="true" />
          {{ t("security.badge") }}
        </Badge>
      </div>
      <LanguageSwitch on-dark />
    </header>

    <main
      class="relative z-10 mx-auto grid w-full max-w-7xl flex-1 items-center gap-12 px-6 pb-14 lg:grid-cols-[1fr_minmax(0,min(32rem,64dvh))] lg:gap-20 lg:px-12"
    >
      <div class="max-w-xl">
        <div
          v-if="waiting"
          class="mb-6 inline-flex items-center rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3 py-1"
        >
          <Status
            :tone="pc.connected ? 'success' : 'warning'"
            :pulse="pc.connected"
            class="text-xs font-medium text-white"
          >
            {{ pc.connected ? t("security.badge") : t("active.reconnecting") }}
          </Status>
        </div>

        <h1
          class="text-4xl leading-[1.08] font-semibold tracking-tight text-balance lg:text-5xl xl:text-6xl [&:lang(km)]:leading-[1.5] [&:lang(km)]:tracking-normal lg:[&:lang(km)]:text-5xl"
        >
          {{ title }}
        </h1>

        <template v-if="waiting">
          <ol class="mt-8 space-y-3.5 text-base text-white/90 lg:text-lg">
            <li
              v-for="step in 3"
              :key="step"
              class="flex items-start gap-4 rounded-xl border border-white/10 bg-white/[0.05] px-4 py-3 backdrop-blur-xs"
            >
              <span
                class="flex size-7 shrink-0 items-center justify-center rounded-full bg-white/12 text-sm font-semibold text-white tabular-nums ring-1 ring-white/20"
              >
                {{ step }}
              </span>
              <span class="pt-0.5">{{ t(`waiting.step${step}`) }}</span>
            </li>
          </ol>

          <div class="mt-6 flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-4 text-sm text-white/80">
            <Lock class="mt-0.5 size-4 shrink-0 text-emerald-300" aria-hidden="true" />
            <p class="leading-relaxed">{{ t("waiting.privacy") }}</p>
          </div>

          <Alert
            v-if="pc.blockedPhone"
            variant="destructive"
            class="mt-4 border-rose-400/30 bg-rose-500/15 text-white [&>svg]:text-rose-300"
          >
            <ShieldAlert aria-hidden="true" />
            <AlertTitle class="text-white">{{ t("active.blockedTitle") }}</AlertTitle>
            <AlertDescription class="text-white/85">{{ t("active.blockedBody") }}</AlertDescription>
          </Alert>

          <div class="mt-7 flex items-center gap-3">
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

          <div class="mt-8 flex flex-wrap items-center gap-4">
            <Button
              variant="saffron"
              size="lg"
              class="h-14 bg-saffron-active px-8 text-base font-semibold text-white hover:bg-saffron-active/90"
              :loading="pc.phase === 'starting'"
              @click="pc.start()"
            >
              {{ pc.phase === "ended" ? t("ended.start") : t("ready.start") }}
            </Button>
          </div>

          <ul class="mt-10 grid gap-3 border-t border-white/12 pt-6 text-sm text-white/75 sm:grid-cols-3">
            <li class="flex items-center gap-2.5">
              <ShieldCheck class="size-4 shrink-0 text-emerald-300" aria-hidden="true" />
              <span>{{ t("security.badge") }}</span>
            </li>
            <li class="flex items-center gap-2.5">
              <UserX class="size-4 shrink-0 text-sky-300" aria-hidden="true" />
              <span>{{ t("security.noAccount") }}</span>
            </li>
            <li class="flex items-center gap-2.5">
              <Trash2 class="size-4 shrink-0 text-amber-300" aria-hidden="true" />
              <span>{{ t("security.autoDelete") }}</span>
            </li>
          </ul>
        </template>

        <Alert
          v-if="pc.error"
          variant="destructive"
          class="mt-6 border-rose-400/30 bg-rose-500/15 text-white [&>svg]:text-rose-300"
        >
          <ShieldAlert aria-hidden="true" />
          <AlertTitle class="text-white">
            {{ pc.error === "not_signed_in" ? t("errors.not_signed_in") : t("errors.network") }}
          </AlertTitle>
          <AlertDescription class="text-white/85">{{ errorBody }}</AlertDescription>
        </Alert>
      </div>

      <div class="mx-auto w-full max-w-md lg:max-w-none">
        <div
          class="rounded-[calc(7%+1.25rem)] border border-white/12 bg-white/[0.06] p-4 shadow-[0_24px_64px_rgba(0,0,0,0.35)] backdrop-blur-sm sm:p-5"
        >
          <QrTile :url="pc.qr?.url" :remaining="left / 300_000">
            <Spinner v-if="waiting || pc.phase === 'starting'" class="size-8 text-white" />
            <div v-else class="flex max-w-48 flex-col items-center gap-3 text-center">
              <span class="flex size-12 items-center justify-center rounded-full bg-white/8 ring-1 ring-white/15">
                <Lock class="size-5 text-white/70" aria-hidden="true" />
              </span>
              <p class="text-sm leading-relaxed text-white/65">{{ t("ready.placeholder") }}</p>
            </div>
          </QrTile>

          <div class="mt-4 flex min-h-7 items-center justify-center gap-2 text-center text-sm font-medium text-white/80 tabular-nums">
            <template v-if="waiting">
              <Clock class="size-4 text-white/65" aria-hidden="true" />
              <span>
                {{ left > 0 ? t("waiting.newCode", { time: formatClock(left) }) : t("waiting.preparing") }}
              </span>
            </template>
            <template v-else>
              <ShieldCheck class="size-4 text-emerald-300" aria-hidden="true" />
              <span class="text-white/65">{{ t("security.privateNote") }}</span>
            </template>
          </div>
        </div>
      </div>
    </main>
  </div>
</template>
