<script setup lang="ts">
import {
  Alert, AlertDescription, AlertTitle, Badge, Button, Card, CardContent, CardFooter,
  Empty, EmptyDescription, EmptyHeader, EmptyMedia,
  Item, ItemContent, ItemMedia, ItemTitle, Reveal, Spinner, Status,
} from "@anantui/vue";
import { ArrowRight, CircleAlert, Clock, Lock, QrCode, ShieldAlert } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { RouterLink } from "vue-router";
import autoDeleteIcon from "../../assets/icons/auto-delete.svg";
import gdprIcon from "../../assets/icons/gdpr.svg";
import noAccountIcon from "../../assets/icons/no-account.svg";
import shieldIcon from "../../assets/icons/shield.svg";
import sslIcon from "../../assets/icons/ssl.svg";
import { formatClock } from "../../lib/format";
import { useNow } from "../../lib/use-now";
import { usePcStore } from "../../stores/pc";
import AppFooter from "../AppFooter.vue";
import AppLogo from "../AppLogo.vue";
import LanguageSwitch from "../LanguageSwitch.vue";
import OrbBackdrop from "../OrbBackdrop.vue";
import CopyLink from "./CopyLink.vue";
import ExtendSession from "./ExtendSession.vue";
import QrTile from "./QrTile.vue";

/** Ready, waiting and ended share one layout, so the code lands where the eye already is. */
const pc = usePcStore();
const { t } = useI18n();
const now = useNow();

/** While a session starts, the block with the pressed button stays. */
const view = computed<"ready" | "open" | "ended">((shown) =>
  pc.phase === "starting" ? (shown ?? "ready") : pc.phase,
);
const waiting = computed(() => view.value === "open");
const ended = computed(() => view.value === "ended");
const left = computed(() => (pc.qr ? pc.qr.expiresAt - now.value : 0));
const title = computed(() =>
  waiting.value ? t("waiting.title") : ended.value ? t("ended.title") : t("ready.title"),
);
/** Both mean that too many sessions were started, not that this PC is offline. */
const failure = computed(() => {
  if (pc.error === "check_failed") return { title: t("errors.check_failed"), body: t("errors.checkFailedBody") };
  if (pc.error === "not_signed_in" || pc.error === "too_many") {
    return { title: t("errors.not_signed_in"), body: t("errors.notSignedInBody") };
  }
  return { title: t("errors.network"), body: t("errors.networkBody") };
});

/** Leaving the page during a session loses its keys, so links then open a new tab. */
const inSession = computed(() => pc.phase === "open" || pc.phase === "starting");

const facts = [
  { icon: shieldIcon, title: "security.badge" },
  { icon: noAccountIcon, title: "security.noAccount" },
  { icon: autoDeleteIcon, title: "security.autoDelete" },
];

// The pressed button is replaced, so focus would be lost: move it to the new title.
function focusTitle(block: Element) {
  block.querySelector("h1")?.focus({ preventScroll: true });
}
</script>

<template>
  <div class="relative isolate flex min-h-dvh flex-col bg-background">
    <div class="bg-anant-grid pointer-events-none absolute inset-0 -z-10 opacity-40" aria-hidden="true" />
    <header class="border-b bg-card px-4 sm:px-6 lg:px-12">
      <div class="mx-auto flex max-w-6xl items-center justify-between gap-4 py-3">
        <AppLogo class="text-navy" />
        <div class="flex items-center gap-3"><ExtendSession /><LanguageSwitch /></div>
      </div>
    </header>

    <main class="flex flex-1 flex-col justify-center px-4 py-6 sm:px-6 lg:px-12">
      <Card class="animate-anant-rise relative mx-auto w-full max-w-6xl gap-0 overflow-hidden py-0">
        <div class="grid lg:grid-cols-[1fr_auto]">
          <CardContent class="relative isolate flex flex-col items-start justify-center py-8 sm:px-10 lg:px-14 lg:py-10">
            <OrbBackdrop :active="waiting || pc.phase === 'starting'" class="-z-10" />
            <Transition name="swap" mode="out-in" @enter="focusTitle">
              <div :key="view" class="flex w-full flex-col items-start">
                <Status
                  v-if="waiting"
                  role="status"
                  variant="badge"
                  :tone="pc.connected ? 'info' : 'warning'"
                  :pulse="pc.connected"
                  class="mb-5 rounded-full px-2.5 data-[tone=warning]:text-warning-foreground"
                >
                  {{ pc.connected ? t("waiting.status") : t("active.reconnecting") }}
                </Status>

                <h1
                  tabindex="-1"
                  class="text-4xl leading-none font-semibold tracking-tighter text-balance outline-none sm:text-5xl xl:text-6xl [&:lang(km)]:leading-normal [&:lang(km)]:tracking-normal xl:[&:lang(km)]:text-5xl"
                >
                  {{ title }}
                </h1>

                <template v-if="waiting">
                  <ol class="mt-5 w-full max-w-lg" data-reveal-group="all">
                    <Item v-for="step in 3" :key="step" as="li" size="sm" class="flex-nowrap px-0 py-2">
                      <ItemMedia>
                        <Badge variant="secondary" class="size-7 rounded-full p-0 text-sm text-foreground tabular-nums">
                          {{ step }}
                        </Badge>
                      </ItemMedia>
                      <ItemContent>
                        <ItemTitle class="text-base">{{ t(`waiting.step${step}`) }}</ItemTitle>
                      </ItemContent>
                    </Item>
                  </ol>
                  <p class="mt-4 flex max-w-lg items-start gap-2 text-sm leading-relaxed text-foreground/85">
                    <Lock class="mt-1 size-4 shrink-0 text-success" aria-hidden="true" />
                    {{ t("waiting.privacy") }}
                  </p>
                </template>
                <p v-else class="mt-5 max-w-md leading-relaxed text-foreground/85" :class="ended ? 'text-base' : 'text-xl'">
                  {{ ended ? t("ended.body") : t("ready.body") }}
                </p>

                <Alert v-if="waiting && pc.blockedPhone" variant="destructive" class="animate-anant-rise mt-5 max-w-lg bg-[color-mix(in_oklab,var(--destructive)_8%,var(--card))]">
                  <ShieldAlert aria-hidden="true" />
                  <AlertTitle>{{ t("active.blockedTitle") }}</AlertTitle>
                  <AlertDescription class="opacity-100">{{ t("active.blockedBody") }}</AlertDescription>
                </Alert>

                <Button v-if="waiting" variant="secondary" class="mt-6" @click="pc.end()">
                  {{ t("active.end") }}
                </Button>
                <Button
                  v-else
                  size="lg"
                  class="group mt-8 h-12 px-6 text-base"
                  :loading="pc.phase === 'starting'"
                  @click="pc.start()"
                >
                  {{ ended ? t("ended.start") : t("ready.start") }}
                  <ArrowRight class="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </Button>
              </div>
            </Transition>

            <Alert v-if="pc.error" variant="destructive" class="animate-anant-rise mt-5 max-w-lg bg-[color-mix(in_oklab,var(--destructive)_8%,var(--card))]">
              <CircleAlert aria-hidden="true" />
              <AlertTitle>{{ failure.title }}</AlertTitle>
              <AlertDescription class="opacity-100">
                {{ failure.body }}
              </AlertDescription>
            </Alert>
          </CardContent>

          <!-- In a narrow window the code comes first: scanning it is the whole task. -->
          <div
            class="flex flex-col items-center justify-center gap-4 border-t bg-muted/50 p-6 sm:p-8 lg:border-t-0 lg:border-l lg:p-10"
            :class="{ 'max-lg:order-first max-lg:border-t-0 max-lg:border-b': waiting }"
          >
            <Reveal :reveal-key="pc.qr?.url ?? pc.phase" class="w-full max-w-sm lg:w-[min(32rem,50dvh)] lg:max-w-none">
              <QrTile :url="pc.qr?.url" :remaining="left / 300_000">
                <Spinner v-if="waiting || pc.phase === 'starting'" class="size-8 text-primary" />
                <Empty v-else class="p-0 md:p-0">
                  <EmptyHeader>
                    <EmptyMedia variant="icon"><QrCode aria-hidden="true" /></EmptyMedia>
                    <EmptyDescription>{{ t("ready.placeholder") }}</EmptyDescription>
                  </EmptyHeader>
                </Empty>
              </QrTile>
            </Reveal>
            <p v-if="waiting" class="flex items-center gap-2 text-sm font-medium text-muted-foreground tabular-nums">
              <Clock class="size-4 shrink-0" aria-hidden="true" />
              {{ left > 0 ? t("waiting.newCode", { time: formatClock(left) }) : t("waiting.preparing") }}
            </p>
            <CopyLink v-if="waiting && pc.qr && left > 0" :url="pc.qr.url" />
          </div>
        </div>

        <CardFooter class="border-t px-0 [.border-t]:pt-0">
          <ul class="grid w-full md:grid-cols-3" data-reveal-group="all">
            <Item
              v-for="fact in facts"
              :key="fact.title"
              as="li"
              class="flex-nowrap rounded-none border-0 border-border px-6 py-4 not-first:max-md:border-t md:not-first:border-l"
            >
              <ItemMedia>
                <img :src="fact.icon" alt="" width="48" height="48" />
              </ItemMedia>
              <ItemContent>
                <ItemTitle class="text-base">{{ t(fact.title) }}</ItemTitle>
              </ItemContent>
            </Item>
          </ul>
        </CardFooter>
      </Card>
      <div class="mt-8 flex items-center justify-center gap-10">
        <RouterLink
          to="/privacy#gdpr"
          :target="inSession ? '_blank' : undefined"
          :rel="inSession ? 'noopener' : undefined"
          class="rounded-full transition-opacity outline-none hover:opacity-75 focus-visible:ring-2 focus-visible:ring-ring"
        >
          <img :src="gdprIcon" :alt="t('privacy.gdpr.title')" width="72" height="72" />
        </RouterLink>
        <img :src="sslIcon" :alt="t('security.ssl')" width="37" height="64" />
      </div>
    </main>
    <AppFooter :new-tab="inSession" />
  </div>
</template>
