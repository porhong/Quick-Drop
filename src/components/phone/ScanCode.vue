<script setup lang="ts">
import { Button } from "@anantui/vue";
import { ScanQrCode } from "@lucide/vue";
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import type { JoinLink } from "../../lib/join-link";
import { usePhoneStore } from "../../stores/phone";
import BottomSheet from "./BottomSheet.vue";
import QrScanner from "./QrScanner.vue";

/** Joins another session without leaving the page. */
const phone = usePhoneStore();
const { t } = useI18n();
const open = ref(false);

function join(link: JoinLink) {
  open.value = false;
  void phone.join(link);
}
</script>

<template>
  <Button size="lg" class="h-12 w-full text-base" @click="open = true">
    <ScanQrCode aria-hidden="true" />{{ t("scan.button") }}
  </Button>
  <BottomSheet v-model:open="open" :title="t('scan.button')" :description="t('scan.hint')">
    <QrScanner @found="join" />
  </BottomSheet>
</template>
