<script setup lang="ts">
import sparkle from "../assets/sparkle.svg";

/** `active` swells the orbs while the app is waiting for or sending something. */
defineProps<{ active?: boolean }>();
</script>

<!--
  Decoration behind a headline: glowing orbs that share one centre in the lower
  right corner, so the text on the left stays on the palest part.
-->
<template>
  <div class="orbs pointer-events-none absolute inset-0 overflow-hidden" :class="{ active }" aria-hidden="true">
    <span v-for="size in [150, 98, 48]" :key="size" class="orb" :style="{ '--size': `${size}cqmin` }" />
    <div class="absolute inset-0" :style="{ backgroundImage: `url(&quot;${sparkle}&quot;)` }" />
  </div>
</template>

<style scoped>
.orbs {
  container-type: size;
  background: linear-gradient(to bottom, var(--card), var(--accent));
}

.orb {
  position: absolute;
  bottom: calc(var(--size) / -2);
  right: calc(12cqw - var(--size) / 2);
  width: var(--size);
  height: var(--size);
  border-radius: 9999px;
  background: linear-gradient(100deg, #fff 8%, #c9e2ff 42%, #6aaeff 78%, #2f7dff);
  box-shadow:
    inset 0 2.5cqmin 6cqmin rgb(255 255 255 / 0.75),
    inset -1cqmin 0 4cqmin rgb(130 200 255 / 0.7);
  animation: orb-rise 0.9s var(--ease-out-quint) backwards;
  transition: scale 0.9s var(--ease-out-quint);
}

/* The largest one melts into the panel instead of ending in a hard edge. */
.orb:first-child {
  opacity: 0.6;
  filter: blur(0.6cqmin);
}

/* The inner orbs follow the outer one, like a ripple. */
.orb:nth-child(2) {
  animation-delay: 80ms;
  transition-delay: 60ms;
}
.orb:nth-child(3) {
  animation-delay: 160ms;
  transition-delay: 120ms;
}

.active .orb {
  scale: 1.12;
}

@keyframes orb-rise {
  from {
    opacity: 0;
    transform: scale(0.7);
  }
}
</style>
