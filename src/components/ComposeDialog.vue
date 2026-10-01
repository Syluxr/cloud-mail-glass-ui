<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { EditorContent, useEditor } from '@tiptap/vue-3';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import { Bold, Italic, Link2, List, Paperclip, Send, X } from '@lucide/vue';
import type { Account } from '../features/auth/types';
import { draftScope, loadDraft, removeDraft, saveDraft } from '../features/mail/draft-storage';
import type { DraftRecord } from '../features/mail/draft-storage';
import type { MailFolder } from '../features/mail/query';
import type { SessionUser } from '../features/auth/types';
import { session } from '../services/session';
import { sendJson } from '../services/api';

const props = defineProps<{ accounts: Account[]; folder: MailFolder; accountId?: number | null; initialTo?: string; initialSubject?: string; initialContent?: string; draftContext?: string }>();
const emit = defineEmits<{ close: []; sent: [subject: string] }>();
const to = ref(props.initialTo ?? '');
const subject = ref(props.initialSubject ?? '');
const selectedFiles = ref<File[]>([]);
const fileInput = ref<HTMLInputElement | null>(null);
const busy = ref(false);
const statusMessage = ref('');
const draftKey = computed(() => draftScope(session.mode, window.location.origin, (session.user as SessionUser | null)?.userId ?? 'anonymous', props.draftContext ?? 'new'));
const totalBytes = computed(() => selectedFiles.value.reduce((sum, file) => sum + file.size, 0));
const editor = useEditor({
  extensions: [StarterKit, Link.configure({ openOnClick: false, HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' } }), Placeholder.configure({ placeholder: '写下你想说的话…' })],
  content: '',
  editorProps: { attributes: { class: 'compose-editor' } },
});
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let draftReady = false;

function scheduleSave() {
  if (!draftReady) return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    const record: DraftRecord = {
      key: draftKey.value,
      to: to.value,
      subject: subject.value,
      content: editor.value?.getHTML() ?? '',
      updatedAt: Date.now(),
    };
    try { await saveDraft(record); } catch { /* Draft storage is optional when browser storage is disabled. */ }
  }, 400);
}

watch([to, subject], scheduleSave);
watch(() => editor.value?.getHTML(), scheduleSave);

onMounted(async () => {
  await nextTick();
  try {
    const draft = await loadDraft(draftKey.value);
    if (draft) {
      to.value = draft.to;
      subject.value = draft.subject;
      editor.value?.commands.setContent(draft.content || '');
    } else if (props.initialContent) {
      editor.value?.commands.setContent(props.initialContent);
    }
  } catch {
    statusMessage.value = '浏览器未开放本地草稿存储；编辑内容仍会保留在此窗口。';
  } finally {
    draftReady = true;
  }
});

onBeforeUnmount(() => { if (saveTimer) clearTimeout(saveTimer); editor.value?.destroy(); });

function chooseFiles() { fileInput.value?.click(); }

function addFiles(event: Event) {
  const input = event.target as HTMLInputElement;
  const incoming = Array.from(input.files ?? []);
  const combined = [...selectedFiles.value, ...incoming];
  if (combined.length > 10) {
    statusMessage.value = '每封邮件最多添加 10 个附件。';
  } else if (combined.reduce((sum, file) => sum + file.size, 0) > session.maxAttachmentBytes) {
    statusMessage.value = `附件总大小不能超过 ${session.maxAttachmentBytes / 1024 / 1024} MiB。`;
  } else {
    selectedFiles.value = combined;
    statusMessage.value = '';
  }
  input.value = '';
}

function removeFile(index: number) { selectedFiles.value = selectedFiles.value.filter((_, i) => i !== index); }

function promptForLink() {
  const href = window.prompt('输入链接地址')?.trim();
  if (href && /^https?:\/\//i.test(href)) editor.value?.chain().focus().extendMarkRange('link').setLink({ href }).run();
}

async function encodeFile(file: File) {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('附件读取失败。'));
    reader.readAsDataURL(file);
  });
  return { filename: file.name, mimeType: file.type || 'application/octet-stream', content: dataUrl.split(',')[1] ?? '' };
}

async function sendMessage() {
  if (busy.value) return;
  const recipients = to.value.split(/[;,\n]/).map((entry) => entry.trim()).filter(Boolean);
  if (!recipients.length || !recipients.every((entry) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(entry))) {
    statusMessage.value = '请填写有效的收件人邮箱地址。';
    return;
  }
  if (!subject.value.trim()) {
    statusMessage.value = '请填写邮件主题。';
    return;
  }
  if (totalBytes.value > session.maxAttachmentBytes) {
    statusMessage.value = `附件总大小不能超过 ${session.maxAttachmentBytes / 1024 / 1024} MiB。`;
    return;
  }
  busy.value = true;
  statusMessage.value = '';
  const html = editor.value?.getHTML() ?? '';
  const text = editor.value?.getText({ blockSeparator: '\n' }) ?? '';
  const accountId = props.accounts.find((account) => account.accountId === props.accountId)?.accountId ?? props.accounts[0]?.accountId;
  if (!accountId) {
    statusMessage.value = '当前没有可用于发送邮件的账号。';
    busy.value = false;
    return;
  }
  try {
    if (session.mode === 'demo') {
      await new Promise((resolve) => setTimeout(resolve, 450));
    } else {
      const attachments = await Promise.all(selectedFiles.value.map(encodeFile));
      const payload = {
        accountId,
        name: session.user?.name || session.user?.email.split('@')[0],
        sendType: 'normal',
        receiveEmail: recipients,
        text,
        content: html,
        subject: subject.value.trim(),
        attachments,
      };
      if (new TextEncoder().encode(JSON.stringify(payload)).length > session.maxRequestBytes) throw new Error('编码后的邮件超过平台请求限制，请缩小正文或附件。');
      await sendJson('/email/send', 'POST', payload);
    }
    await removeDraft(draftKey.value).catch(() => undefined);
    emit('sent', subject.value.trim());
    emit('close');
  } catch (cause) {
    statusMessage.value = `${cause instanceof Error ? cause.message : '邮件未能发送。'} 草稿已保留；如果连接中断，请先查看已发送邮件再重试。`;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="dialog-backdrop" @click.self="emit('close')">
    <section class="compose-dialog" role="dialog" aria-modal="true" aria-labelledby="compose-title">
      <header class="compose-heading"><div><span class="eyebrow">新邮件</span><h2 id="compose-title">写一封邮件</h2></div><button class="icon-button" type="button" aria-label="关闭撰写窗口" @click="emit('close')"><X :size="19" /></button></header>
      <form @submit.prevent="sendMessage">
        <div class="compose-meta"><label for="compose-to">收件人</label><input id="compose-to" v-model="to" type="text" autocomplete="email" placeholder="name@example.com，多个地址用逗号分隔" /></div>
        <div class="compose-meta"><label for="compose-subject">主题</label><input id="compose-subject" v-model="subject" type="text" placeholder="添加一个清晰的主题" /></div>
        <p class="upload-limit">{{ session.platform === 'vercel' ? 'Vercel' : 'Cloudflare' }} · 每封附件合计上限 {{ session.maxAttachmentBytes / 1024 / 1024 }} MiB，最多 10 个</p><div class="editor-toolbar" role="toolbar" aria-label="邮件文字格式">
          <button type="button" :aria-pressed="editor?.isActive('bold')" aria-label="粗体" @click="editor?.chain().focus().toggleBold().run()"><Bold :size="16" /></button>
          <button type="button" :aria-pressed="editor?.isActive('italic')" aria-label="斜体" @click="editor?.chain().focus().toggleItalic().run()"><Italic :size="16" /></button>
          <button type="button" aria-label="项目列表" @click="editor?.chain().focus().toggleBulletList().run()"><List :size="16" /></button>
          <button type="button" aria-label="插入链接" @click="promptForLink"><Link2 :size="16" /></button>
          <span class="toolbar-separator"></span><span class="editor-hint">清晰、简短，刚刚好。</span>
        </div>
        <EditorContent :editor="editor" />
        <input ref="fileInput" class="visually-hidden" type="file" multiple aria-label="选择邮件附件" @change="addFiles" />
        <div v-if="selectedFiles.length" class="attachment-staging" aria-label="待发送附件">
          <div v-for="(file, index) in selectedFiles" :key="`${file.name}-${file.size}-${index}`" class="staged-file"><Paperclip :size="14" /><span>{{ file.name }}</span><small>{{ (file.size / 1024 / 1024).toFixed(1) }} MB</small><button type="button" :aria-label="`移除附件 ${file.name}`" @click="removeFile(index)"><X :size="14" /></button></div>
        </div>
        <p v-if="statusMessage" class="form-error compose-status" role="status">{{ statusMessage }}</p>
        <footer class="compose-actions">
          <div><button class="button button-soft attach-button" type="button" @click="chooseFiles"><Paperclip :size="16" />添加附件</button><span class="attachment-limit">{{ selectedFiles.length }} / 10 · 最多 20 MiB</span></div>
          <button class="button button-primary" type="submit" :disabled="busy"><Send :size="16" /><span>{{ busy ? '正在发送…' : '发送邮件' }}</span></button>
        </footer>
      </form>
    </section>
  </div>
</template>
