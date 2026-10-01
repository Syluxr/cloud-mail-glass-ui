<script setup lang="ts">
import { onMounted, ref } from "vue";
import { X } from "@lucide/vue";
const props = defineProps<{ title: string; busy?: boolean; wide?: boolean }>();
const emit = defineEmits<{ close: [] }>();
const dialog = ref<HTMLDialogElement>();
onMounted(() => dialog.value?.showModal());
function close() {
  if (!props.busy) emit("close");
}
</script>
<template>
  <Teleport to="body"
    ><dialog
      ref="dialog"
      class="app-dialog"
      :class="{ 'app-dialog-wide': wide }"
      @cancel.prevent="close"
      @click="
        (e: MouseEvent) => {
          if (e.target === dialog) close();
        }
      "
    >
      <header>
        <h2>{{ title }}</h2>
        <button
          class="icon-button"
          aria-label="关闭窗口"
          :disabled="busy"
          @click="close"
        >
          <X :size="20" />
        </button>
      </header>
      <slot /></dialog
  ></Teleport>
</template>
