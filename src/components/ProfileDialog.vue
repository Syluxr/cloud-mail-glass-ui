<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import AppDialog from "./AppDialog.vue";
import { loadProfile, saveProfile } from "../services/app-data";
import { readImage, compressImage } from "../features/settings/image-input";
import type { Profile } from "../../shared/contracts";
const emit = defineEmits<{ close: [] }>();
const form = ref<Profile>({ nickname: "", version: 0 }),
  ready = ref(false),
  busy = ref(false),
  error = ref("");
const source = ref<HTMLImageElement>(),
  zoom = ref(1),
  x = ref(50),
  y = ref(50);
async function load() {
  try {
    form.value = await loadProfile();
    ready.value = true;
  } catch (e) {
    error.value = (e as Error).message;
  }
}
onMounted(load);
watch([zoom, x, y], () => {
  if (source.value)
    try {
      form.value.avatar = compressImage(
        source.value,
        true,
        zoom.value,
        x.value,
        y.value,
      );
    } catch (e) {
      error.value = (e as Error).message;
    }
});
async function upload(e: Event) {
  try {
    error.value = "";
    const input = e.target as HTMLInputElement;
    if (!input.files?.[0]) return;
    source.value = await readImage(input.files[0]);
    zoom.value = 1;
    x.value = y.value = 50;
    form.value.avatar = compressImage(source.value, true);
    input.value = "";
  } catch (e) {
    error.value = (e as Error).message;
  }
}
async function save() {
  busy.value = true;
  error.value = "";
  try {
    await saveProfile(form.value);
    emit("close");
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <AppDialog title="个人资料" :busy="busy" @close="emit('close')"
    ><form class="app-form" @submit.prevent="save">
      <p class="form-help">
        设置你在此界面的头像和昵称，登录其他设备也会同步。
      </p>
      <div class="profile-editor">
        <div class="avatar-preview">
          <img v-if="form.avatar" :src="form.avatar" alt="头像预览" /><span
            v-else
            >{{ form.nickname.slice(0, 1) || "你" }}</span
          >
        </div>
        <div>
          <label class="button button-soft"
            >选择头像<input
              class="visually-hidden"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              :disabled="!ready || busy"
              @change="upload" /></label
          ><button
            class="text-action"
            type="button"
            @click="
              form.avatar = undefined;
              source = undefined;
            "
          >
            移除头像
          </button>
          <p class="form-help">自动裁剪为 256 × 256</p>
        </div>
      </div>
      <template v-if="source"
        ><label
          >缩放<input
            v-model.number="zoom"
            type="range"
            min="1"
            max="3"
            step=".05" /></label
        ><label
          >水平位置<input
            v-model.number="x"
            type="range"
            min="0"
            max="100" /></label
        ><label
          >垂直位置<input
            v-model.number="y"
            type="range"
            min="0"
            max="100" /></label
      ></template>
      <label
        >昵称<input
          v-model="form.nickname"
          required
          maxlength="30"
          placeholder="你的昵称"
          :disabled="!ready || busy"
      /></label>
      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
      <footer class="form-actions">
        <button
          type="button"
          class="button button-soft"
          :disabled="busy"
          @click="emit('close')"
        >
          取消</button
        ><button class="button button-primary" :disabled="busy || !ready">
          {{ busy ? "正在保存…" : "保存资料" }}
        </button>
      </footer>
    </form></AppDialog
  >
</template>
