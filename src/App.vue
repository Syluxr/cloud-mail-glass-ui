<script setup lang="ts">
import { onMounted, onBeforeUnmount, watch } from "vue";
import { RouterView, useRouter, useRoute } from "vue-router";
import { bootstrapSession, session } from "./services/session";
import {
  appearance,
  applyAppearance,
  refreshAppearance,
} from "./services/app-data";
const router = useRouter(),
  route = useRoute();
let timer: ReturnType<typeof setInterval>;
const refresh = () => {
  if (!document.hidden) void refreshAppearance();
};
const expired = () => {
  session.user = null;
  void router.replace("/login");
};
watch(() => appearance.preview || appearance.saved, applyAppearance, {
  deep: true,
  immediate: true,
});
watch(() => route.fullPath, refresh);
onMounted(async () => {
  await bootstrapSession();
  refresh();
  timer = setInterval(refresh, 60_000);
  window.addEventListener("focus", refresh);
  window.addEventListener("storage", refresh);
  window.addEventListener("session-expired", expired);
});
onBeforeUnmount(() => {
  clearInterval(timer);
  window.removeEventListener("focus", refresh);
  window.removeEventListener("storage", refresh);
  window.removeEventListener("session-expired", expired);
});
</script>
<template><RouterView /></template>
