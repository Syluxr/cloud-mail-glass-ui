<script setup lang="ts">
import { ref, watch, onBeforeUnmount } from "vue";
import { appearance, saveAppearance } from "../services/app-data";
import { defaultAppearance } from "../../shared/contracts";
import type { Appearance } from "../../shared/contracts";
import { readImage, compressImage } from "../features/settings/image-input";
import { session } from "../services/session";
const form = ref<Appearance>({ ...appearance.saved }),
  busy = ref(false),
  error = ref(""),
  message = ref(""),
  dirty = ref(false);
const canEdit = () =>
  session.user?.permKeys.some((k) => k === "*" || k === "setting:set");
watch(
  () => appearance.saved,
  (value) => {
    if (!dirty.value) form.value = { ...value };
  },
);
function preview() {
  dirty.value = true;
  appearance.preview = { ...form.value };
  message.value = "正在预览，保存后其他用户才会看到。";
}
function cancel() {
  appearance.preview = null;
  form.value = { ...appearance.saved };
  dirty.value = false;
  message.value = "";
  error.value = "";
}
function defaults() {
  form.value = { ...defaultAppearance, version: appearance.saved.version };
  preview();
}
async function upload(event: Event) {
  const input = event.target as HTMLInputElement;
  try {
    if (!input.files?.[0]) return;
    const image = await readImage(input.files[0]);
    form.value.image = compressImage(image, false);
    form.value.background = "image";
    preview();
    error.value = "";
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    input.value = "";
  }
}
async function save() {
  busy.value = true;
  error.value = "";
  try {
    const saved = await saveAppearance({
      ...form.value,
      version: form.value.version ?? 0,
    });
    dirty.value = false;
    form.value = { ...saved };
    message.value =
      "已发布。其他在线用户将在 60 秒内或重新打开页面时看到新外观。";
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
onBeforeUnmount(() => {
  appearance.preview = null;
});
</script>
<template>
  <section class="appearance-card panel-surface">
    <div class="content-card-heading">
      <div>
        <span class="eyebrow">让邮箱更像你的空间</span>
        <h2>站点外观</h2>
        <p>统一应用于登录页、邮箱和管理页。</p>
      </div>
      <span class="role-pill">{{ canEdit() ? "管理员设置" : "只读" }}</span>
    </div>
    <form class="app-form" @submit.prevent="save">
      <fieldset :disabled="!canEdit() || busy">
        <div class="appearance-options">
          <label
            >背景<select v-model="form.background" @change="preview">
              <option value="gradient">默认渐变</option>
              <option value="color">纯色</option>
              <option value="image">自定义图片</option>
            </select></label
          ><label v-if="form.background === 'color'"
            >背景颜色<input
              v-model="form.color"
              type="color"
              @input="preview" /></label
          ><label
            >卡片样式<select v-model="form.surface" @change="preview">
              <option value="solid">实色</option>
              <option value="transparent">透明</option>
              <option value="frosted">磨砂</option>
            </select></label
          >
        </div>
        <div v-if="form.background === 'image'" class="background-picker">
          <img v-if="form.image" :src="form.image" alt="背景预览" /><label
            class="button button-soft"
            >上传背景<input
              class="visually-hidden"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              @change="upload"
          /></label>
          <p class="form-help">
            自动缩小到最长边 2560 像素，压缩后不超过 1 MiB。
          </p>
        </div>
        <label v-if="form.surface !== 'solid'"
          >卡片不透明度 · {{ Math.round(form.opacity * 100) }}%<input
            v-model.number="form.opacity"
            type="range"
            min=".2"
            max="1"
            step=".01"
            @input="preview" /></label
        ><label v-if="form.surface === 'frosted'"
          >背景模糊 · {{ form.blur }} px<input
            v-model.number="form.blur"
            type="range"
            min="0"
            max="40"
            step="1"
            @input="preview"
        /></label>
      </fieldset>
      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
      <p v-if="message" class="inline-notice" role="status">{{ message }}</p>
      <footer v-if="canEdit()" class="form-actions">
        <button
          type="button"
          class="text-action"
          :disabled="busy"
          @click="defaults"
        >
          恢复默认预览</button
        ><button
          type="button"
          class="button button-soft"
          :disabled="busy"
          @click="cancel"
        >
          取消预览</button
        ><button class="button button-primary" :disabled="busy || !dirty">
          {{ busy ? "发布中…" : "保存并发布" }}
        </button>
      </footer>
    </form>
  </section>
</template>
