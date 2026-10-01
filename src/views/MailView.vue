<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import {
  ArrowDown, ArrowLeft, ArrowRight, Check, ChevronDown, Clock3,
  Mail as MailIcon, Paperclip, RefreshCw, Search, Send, Sparkles, Star, Trash2, X,
} from '@lucide/vue';
import WorkspaceLayout from '../components/WorkspaceLayout.vue';
import type { Account } from '../features/auth/types';
import type { MailMessage } from '../features/mail/demo-data';
import { demoAccounts, demoInbox, demoSent } from '../features/mail/demo-data';
import { safeMessageDocument } from '../features/mail/safe-html';
import { isUnread } from '../features/mail/mail-state';
import { buildEmailListParams, type MailFolder } from '../features/mail/query';
import { getData, requestData, sendJson } from '../services/api';
import { session } from '../services/session';

interface MailListPayload { list?: MailMessage[]; total?: number; latestEmail?: { emailId?: number }; }

const route = useRoute();
const ComposeDialog = defineAsyncComponent(() => import('../components/ComposeDialog.vue'));
const folder = computed<MailFolder>(() => route.params.folder === 'sent' ? 'sent' : 'inbox');
const accounts = ref<Account[]>([]);
const activeAccountId = ref<number | null>(null);
const messages = ref<MailMessage[]>([]);
const selected = ref<MailMessage | null>(null);
const selectedMobile = ref(false);
const loading = ref(false);
const refreshing = ref(false);
const composeOpen = ref(false);
const composeTo = ref('');
const composeSubject = ref('');
const composeContent = ref('');
const composeContext = ref('new');
const query = ref('');
const onlyUnread = ref(false);
const onlyStarred = ref(false);
const notice = ref('');
const cursorId = ref<number | undefined>();
const total = ref(0);
const hasMore = ref(false);
let refreshTimer: ReturnType<typeof setInterval> | undefined;
let noticeTimer: ReturnType<typeof setTimeout> | undefined;

const selectedType = computed(() => folder.value === 'sent' ? 1 : 0);
const activeAccount = computed(() => accounts.value.find((account) => account.accountId === activeAccountId.value));
const visibleMessages = computed(() => {
  const q = query.value.trim().toLocaleLowerCase();
  return messages.value.filter((mail) => {
    if (activeAccountId.value && Number(mail.accountId) !== activeAccountId.value && !activeAccount.value?.allReceive) return false;
    if (onlyUnread.value && !isUnread(mail.unread)) return false;
    if (onlyStarred.value && Number(mail.isStar) !== 1) return false;
    if (!q) return true;
    return [mail.name, mail.sendEmail, mail.toEmail, mail.subject, mail.listText, mail.text]
      .some((value) => String(value ?? '').toLocaleLowerCase().includes(q));
  });
});
const unreadCount = computed(() => messages.value.filter((message) => isUnread(message.unread)).length);
const safeBody = computed(() => safeMessageDocument(selected.value?.content, selected.value?.text));

function toast(message: string) {
  notice.value = message;
  if (noticeTimer) clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { notice.value = ''; }, 3200);
}

async function loadAccounts() {
  if (session.mode === 'demo') {
    accounts.value = demoAccounts.map((account) => ({ ...account }));
  } else {
    accounts.value = await getData<Account[]>('/account/list').catch(() => []);
  }
  if (!activeAccountId.value || !accounts.value.some((account) => account.accountId === activeAccountId.value)) {
    activeAccountId.value = accounts.value[0]?.accountId ?? null;
  }
}

async function loadMessages(reset = true) {
  if (loading.value || (!activeAccountId.value && session.mode !== 'demo')) return;
  loading.value = true;
  if (reset) {
    cursorId.value = undefined;
    selected.value = null;
  }
  try {
    let list: MailMessage[] = [];
    let count = messages.value.length;
    if (session.mode === 'demo') {
      const source = folder.value === 'sent' ? demoSent : demoInbox;
      list = source.filter((message) => !activeAccountId.value || message.accountId === activeAccountId.value).map((message) => ({ ...message }));
      count = list.length;
    } else {
      if (!activeAccountId.value) {
        messages.value = [];
        return;
      }
      const account = activeAccount.value;
      const params = buildEmailListParams({
        folder: folder.value,
        accountId: activeAccountId.value,
        allReceive: account?.allReceive === 1,
        cursorId: reset ? undefined : cursorId.value,
        size: 30,
      });
      const response = await getData<MailListPayload>('/email/list', params);
      list = response.list ?? [];
      count = response.total ?? list.length;
    }
    messages.value = reset ? list : [...messages.value, ...list];
    cursorId.value = messages.value.at(-1)?.emailId;
    total.value = count;
    hasMore.value = session.mode === 'demo' ? false : messages.value.length < count && list.length > 0;
  } catch (error) {
    toast(error instanceof Error ? error.message : '邮件暂时无法读取。');
  } finally {
    loading.value = false;
  }
}

async function refreshInbox() {
  if (refreshing.value || document.visibilityState !== 'visible' || folder.value !== 'inbox' || !activeAccountId.value) return;
  refreshing.value = true;
  try {
    if (session.mode === 'demo') {
      await new Promise((resolve) => setTimeout(resolve, 220));
      toast('演示收件箱已是最新状态。');
      return;
    }
    const newest = Math.max(0, ...messages.value.map((message) => Number(message.emailId) || 0));
    const fresh = await getData<MailMessage[]>('/email/latest', {
      emailId: newest,
      accountId: activeAccountId.value,
      allReceive: activeAccount.value?.allReceive === 1 ? 1 : 0,
    });
    if (Array.isArray(fresh) && fresh.length) {
      const known = new Set(messages.value.map((message) => message.emailId));
      messages.value = [...fresh.filter((item) => !known.has(item.emailId)), ...messages.value];
      total.value += fresh.filter((item) => !known.has(item.emailId)).length;
      toast(`收到 ${fresh.length} 封新邮件。`);
    }
  } catch (error) {
    if (error instanceof Error && 'status' in error && Number(error.status) === 401) return;
    toast('暂时无法刷新收件箱。');
  } finally {
    refreshing.value = false;
  }
}

function startRefreshTimer() {
  if (refreshTimer) clearInterval(refreshTimer);
  if (session.mode === 'production' && folder.value === 'inbox') {
    refreshTimer = setInterval(() => void refreshInbox(), 20_000);
  }
}

async function selectMessage(message: MailMessage) {
  selected.value = message;
  selectedMobile.value = true;
  if (!isUnread(message.unread)) return;
  try {
    if (session.mode === 'production') await sendJson('/email/read', 'PUT', { emailIds: [message.emailId] });
    message.unread = 1;
  } catch {
    toast('已打开邮件，已读状态暂未同步。');
  }
}

async function toggleStar(message: MailMessage) {
  const wasStarred = Number(message.isStar) === 1;
  try {
    if (session.mode === 'production') {
      if (wasStarred) await requestData<null>(`/api/star/cancel?emailId=${message.emailId}`, { method: 'DELETE' });
      else await sendJson('/star/add', 'POST', { emailId: message.emailId });
    }
    message.isStar = wasStarred ? 0 : 1;
  } catch (error) {
    toast(error instanceof Error ? error.message : '星标状态暂未更新。');
  }
}

async function removeMessage(message: MailMessage) {
  if (session.mode === 'production' && !window.confirm('确定删除这封邮件吗？')) return;
  try {
    if (session.mode === 'production') await requestData<null>(`/api/email/delete?emailIds=${message.emailId}`, { method: 'DELETE' });
    messages.value = messages.value.filter((item) => item.emailId !== message.emailId);
    if (selected.value?.emailId === message.emailId) selected.value = null;
    toast('邮件已删除。');
  } catch (error) {
    toast(error instanceof Error ? error.message : '邮件暂时无法删除。');
  }
}

function formatTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return '';
  const sameDay = new Date().toDateString() === date.toDateString();
  return new Intl.DateTimeFormat('zh-CN', sameDay ? { hour: '2-digit', minute: '2-digit', hour12: false } : { month: 'numeric', day: 'numeric' }).format(date);
}

function formatFullTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date);
}

function senderLabel(message: MailMessage) {
  return folder.value === 'sent' ? (message.toEmail || message.sendEmail) : (message.name || message.sendEmail);
}

function avatarColor(name: string) {
  const palette = ['avatar-lilac', 'avatar-blue', 'avatar-mint', 'avatar-peach', 'avatar-slate'];
  return palette[(name.charCodeAt(0) || 0) % palette.length];
}

function handleSent(subject: string) {
  toast(`邮件“${subject}”已加入已发送。`);
  if (folder.value === 'sent') void loadMessages(true);
}

function escapeMailText(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] ?? character);
}

function openComposer(mode: 'new' | 'reply' | 'forward' = 'new') {
  const message = selected.value;
  composeTo.value = mode === 'reply' && message
    ? (folder.value === 'sent' ? message.toEmail ?? '' : message.sendEmail)
    : '';
  const prefix = mode === 'reply' ? 'Re: ' : mode === 'forward' ? 'Fwd: ' : '';
  const originalSubject = message?.subject?.replace(/^(?:(?:re|fwd):\s*)+/i, '') ?? '';
  composeSubject.value = mode === 'new' ? '' : `${prefix}${originalSubject}`;
  const quotedText = mode !== 'new' && message ? (message.text || message.listText || '').trim() : '';
  const quote = quotedText ? `<blockquote><p>${escapeMailText(quotedText).replace(/\r?\n/g, '<br>')}</p></blockquote>` : '';
  composeContent.value = mode === 'forward' && quote
    ? `<p>---------- 转发邮件 ----------</p>${quote}`
    : mode === 'reply' && quote ? `<p></p>${quote}` : '';
  composeContext.value = mode === 'new' ? 'new' : `${mode}:${message?.emailId ?? 'none'}`;
  composeOpen.value = true;
}

watch([folder, activeAccountId], async () => {
  selectedMobile.value = false;
  await loadMessages(true);
  startRefreshTimer();
});

onMounted(async () => {
  await loadAccounts();
  await loadMessages(true);
  startRefreshTimer();
});

onBeforeUnmount(() => {
  if (refreshTimer) clearInterval(refreshTimer);
  if (noticeTimer) clearTimeout(noticeTimer);
});
</script>

<template>
  <WorkspaceLayout area="mail" :hide-sidebar="selectedMobile">
    <section class="mail-workspace" :class="{ 'reader-open-mobile': selectedMobile }">
      <header class="mail-topbar">
        <div class="page-heading"><span class="eyebrow">{{ folder === 'sent' ? '寄出的邮件' : '所有往来' }}</span><h1>{{ folder === 'sent' ? '已发送' : '收件箱' }}<span v-if="unreadCount && folder === 'inbox'" class="unread-count">{{ unreadCount }} 封未读</span></h1></div>
        <div class="topbar-actions">
          <div class="search-field"><Search :size="17" /><input v-model="query" type="search" aria-label="搜索邮件" placeholder="搜索发件人、主题…" /></div>
          <button class="button button-primary compose-button" type="button" aria-label="写邮件" @click="openComposer()"><MailIcon :size="16" /><span>写邮件</span></button>
        </div>
      </header>

      <div v-if="session.mode === 'demo'" class="demo-context"><span><span class="demo-status-dot"></span>演示数据 · 所有操作仅在本页模拟</span><span>连接真实邮箱后才会同步到 Cloud Mail</span></div>

      <div class="mail-layout">
        <section class="mail-list-panel panel-surface" aria-label="邮件列表">
          <div class="list-heading">
            <div class="account-picker-wrap">
              <label for="account-picker">当前邮箱</label>
              <div class="account-picker"><MailIcon :size="15" /><select id="account-picker" v-model.number="activeAccountId" :disabled="accounts.length <= 1" aria-label="选择邮箱账号">
                <option v-for="account in accounts" :key="account.accountId" :value="account.accountId">{{ account.email }}</option>
                <option v-if="!accounts.length" :value="null">暂无可用账号</option>
              </select><ChevronDown :size="15" /></div>
            </div>
            <button class="icon-button refresh-button" type="button" aria-label="刷新收件箱" :class="{ spinning: refreshing || loading }" @click="refreshInbox"><RefreshCw :size="16" /></button>
          </div>
          <div class="filter-row" role="group" aria-label="筛选邮件">
            <button class="filter-chip" :class="{ selected: !onlyUnread && !onlyStarred }" type="button" @click="onlyUnread = false; onlyStarred = false">全部</button>
            <button class="filter-chip" :class="{ selected: onlyUnread }" type="button" @click="onlyUnread = !onlyUnread; onlyStarred = false"><span class="filter-dot"></span>未读</button>
            <button class="filter-chip" :class="{ selected: onlyStarred }" type="button" @click="onlyStarred = !onlyStarred; onlyUnread = false"><Star :size="13" />星标</button>
            <span class="result-count">{{ total }} 封</span>
          </div>

          <div v-if="loading && !messages.length" class="list-skeleton" aria-label="正在加载邮件">
            <div v-for="row in 5" :key="row" class="skeleton-row"><span></span><div><i></i><i></i><i></i></div></div>
          </div>
          <div v-else-if="visibleMessages.length" class="message-list" role="list" aria-label="邮件">
            <article v-for="message in visibleMessages" :key="message.emailId" class="mail-row" :class="{ 'mail-row-unread': isUnread(message.unread), 'mail-row-selected': selected?.emailId === message.emailId }" role="listitem">
              <button class="mail-row-main" type="button" :aria-label="`${senderLabel(message)}：${message.subject || '无主题'}`" @click="selectMessage(message)">
                <span class="sender-avatar" :class="avatarColor(senderLabel(message))">{{ senderLabel(message).slice(0, 1).toUpperCase() }}</span>
                <span class="mail-row-content">
                  <span class="mail-row-line"><span class="mail-sender">{{ senderLabel(message) }}</span><span class="mail-time">{{ formatTime(message.createTime) }}</span></span>
                  <span class="mail-subject">{{ message.subject || '（无主题）' }}</span>
                  <span class="mail-preview">{{ message.listText || message.text || '打开查看邮件内容' }}</span>
                  <span v-if="message.attList?.length" class="mail-attachment-indicator"><Paperclip :size="12" />{{ message.attList.length }}</span>
                </span>
              </button>
              <button class="row-star" :class="{ starred: Number(message.isStar) === 1 }" type="button" :aria-label="Number(message.isStar) === 1 ? '取消星标' : '标记星标'" :aria-pressed="Number(message.isStar) === 1" @click="toggleStar(message)"><Star :size="16" :fill="Number(message.isStar) === 1 ? 'currentColor' : 'none'" /></button>
            </article>
            <button v-if="hasMore" class="load-more" type="button" :disabled="loading" @click="loadMessages(false)">{{ loading ? '正在加载…' : '加载更早的邮件' }}<ArrowDown :size="15" /></button>
          </div>
          <div v-else class="empty-list"><div class="empty-icon"><Search :size="22" /></div><strong>{{ query ? '没有匹配的邮件' : onlyUnread ? '没有未读邮件' : onlyStarred ? '还没有星标邮件' : '这里暂时很安静' }}</strong><p>{{ query ? '试试其他发件人或主题。' : '新邮件到来时，会出现在这里。' }}</p><button v-if="query || onlyUnread || onlyStarred" class="text-action" type="button" @click="query = ''; onlyUnread = false; onlyStarred = false">清除筛选</button></div>
        </section>

        <section class="reader-panel panel-surface" :class="{ 'reader-empty': !selected }" aria-label="邮件正文">
          <template v-if="selected">
            <header class="reader-toolbar">
              <button class="back-to-list" type="button" @click="selectedMobile = false"><ArrowLeft :size="17" /><span>返回邮件列表</span></button>
              <div class="reader-tools">
                <button class="icon-button danger-action" type="button" aria-label="删除邮件" @click="removeMessage(selected)"><Trash2 :size="17" /></button>
              </div>
            </header>
            <div class="reader-scroller">
              <div class="reader-title-row"><h2>{{ selected.subject || '（无主题）' }}</h2><span class="status-chip" :class="{ 'status-unread': isUnread(selected.unread) }">{{ isUnread(selected.unread) ? '未读' : '已读' }}</span></div>
              <div class="message-identity">
                <span class="sender-avatar sender-avatar-large" :class="avatarColor(senderLabel(selected))">{{ senderLabel(selected).slice(0, 1).toUpperCase() }}</span>
                <div class="identity-copy"><strong>{{ senderLabel(selected) }}</strong><span>{{ folder === 'sent' ? `发送至 ${selected.toEmail || '收件人'}` : `发送至 ${selected.toEmail || activeAccount?.email || '你的邮箱'}` }}</span></div>
                <time :datetime="selected.createTime"><Clock3 :size="13" />{{ formatFullTime(selected.createTime) }}</time>
                <button class="icon-button reader-star" :class="{ starred: Number(selected.isStar) === 1 }" type="button" aria-label="切换星标" @click="toggleStar(selected)"><Star :size="17" :fill="Number(selected.isStar) === 1 ? 'currentColor' : 'none'" /></button>
              </div>
              <div v-if="selected.attList?.length" class="reader-attachments"><h3><Paperclip :size="14" />附件 <span>{{ selected.attList.length }}</span></h3><div class="attachment-list">
                <div v-for="att in selected.attList" :key="att.attId" class="attachment-card"><div class="attachment-file-icon"><Paperclip :size="16" /></div><div class="attachment-copy"><strong>{{ att.filename || att.fileName || att.name }}</strong><span>{{ att.size ? `${(att.size / 1024 / 1024).toFixed(1)} MB` : '邮件附件' }}</span></div><a v-if="session.mode === 'production'" class="icon-button attachment-download" :href="`/__app/files/${selected.emailId}/${att.attId}`" :download="att.filename || att.fileName || att.name" :aria-label="`下载附件 ${att.filename || att.fileName || att.name}`"><ArrowDown :size="16" /></a><span v-else class="demo-attachment-label">演示</span></div>
              </div></div>
              <iframe class="email-body-frame" :srcdoc="safeBody" sandbox="" referrerpolicy="no-referrer" title="已净化的邮件正文" loading="lazy"></iframe>
              <footer class="reader-reply"><button class="button button-soft" type="button" @click="openComposer('reply')"><ArrowLeft :size="15" />回复邮件</button><button class="button button-soft" type="button" @click="openComposer('forward')"><ArrowRight :size="15" />转发</button></footer>
            </div>
          </template>
          <div v-else class="reader-placeholder">
            <div class="reader-art"><div class="art-orbit orbit-one"></div><div class="art-orbit orbit-two"></div><div class="art-envelope"><MailIcon :size="30" stroke-width="1.5" /></div><Sparkles class="art-star star-a" :size="17" aria-hidden="true" /><Sparkles class="art-star star-b" :size="13" aria-hidden="true" /></div>
            <h2>选择一封邮件</h2><p>你的收件箱很安静。选中一封邮件，<br class="desktop-break" />在这里舒适地阅读。</p><span class="reader-hint"><ArrowLeft :size="13" />从左侧列表开始</span>
          </div>
        </section>
      </div>
      <div v-if="notice" class="toast-message" role="status"><Check :size="16" />{{ notice }}<button type="button" aria-label="关闭提示" @click="notice = ''"><X :size="15" /></button></div>
    </section>
    <ComposeDialog v-if="composeOpen" :accounts="accounts" :folder="folder" :account-id="activeAccountId" :initial-to="composeTo" :initial-subject="composeSubject" :initial-content="composeContent" :draft-context="composeContext" @close="composeOpen = false" @sent="handleSent" />
  </WorkspaceLayout>
</template>
