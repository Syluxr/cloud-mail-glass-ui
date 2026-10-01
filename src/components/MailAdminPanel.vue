<script setup lang="ts">
import { ref, watch, onMounted } from "vue";
import { useRoute } from "vue-router";
import { Search, ChevronLeft, ChevronRight } from "@lucide/vue";
import { session } from "../services/session";
import { getData } from "../services/api";
import { demoUsers, demoMails } from "../services/app-data";
import type { AdminUser, AdminMail } from "../../shared/contracts";
import AppDialog from "./AppDialog.vue";
import { safeMessageDocument } from "../features/mail/safe-html";
const route = useRoute(),
  search = ref(""),
  userSearch = ref(""),
  choices = ref<AdminUser[]>([]),
  selected = ref<AdminUser | null>(null),
  emails = ref<AdminMail[]>([]),
  detail = ref<AdminMail | null>(null),
  error = ref(""),
  loading = ref(false),
  finding = ref(false),
  next = ref<number | null>(null),
  cursors = ref<Array<number | undefined>>([undefined]),
  page = ref(0),
  filter = ref("all");
const canSelect = () =>
  session.user?.permKeys.some((k) => k === "*" || k === "user:query");
let requestVersion = 0,
  choiceVersion = 0,
  detailVersion = 0;
async function findUsers() {
  if (!canSelect()) return;
  const version = ++choiceVersion;
  finding.value = true;
  try {
    const result =
      session.mode === "demo"
        ? {
            list: demoUsers.filter((u) => u.email.startsWith(userSearch.value)),
          }
        : await getData<{ list: AdminUser[] }>("/user/list", {
            num: 1,
            size: 50,
            status: -1,
            email: userSearch.value,
          });
    if (version === choiceVersion) choices.value = result.list;
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    if (version === choiceVersion) finding.value = false;
  }
}
function selectUser(event: Event) {
  const id = Number((event.target as HTMLSelectElement).value);
  selected.value = choices.value.find((u) => u.userId === id) ?? null;
  void load(true);
}
function params() {
  return { userId: selected.value?.userId, email: selected.value?.email };
}
async function load(reset = false) {
  if (reset) {
    page.value = 0;
    cursors.value = [undefined];
  }
  const version = ++requestVersion;
  ++detailVersion;
  loading.value = true;
  error.value = "";
  detail.value = null;
  try {
    const result =
      session.mode === "demo"
        ? {
            list: demoMails.filter(
              (m) =>
                (!selected.value || m.userId === selected.value.userId) &&
                (!search.value || m.subject?.startsWith(search.value)) &&
                (filter.value === "all" ||
                  m.type === (filter.value === "send" ? 1 : 0)),
            ),
            nextCursor: null,
          }
        : await getData<{ list: AdminMail[]; nextCursor: number | null }>(
            "/__app/admin/mail",
            {
              ...params(),
              cursor: cursors.value[page.value],
              subject: search.value,
              type: filter.value,
            },
          );
    if (version === requestVersion) {
      emails.value = result.list;
      next.value = result.nextCursor;
    }
  } catch (e) {
    if (version === requestVersion) error.value = (e as Error).message;
  } finally {
    if (version === requestVersion) loading.value = false;
  }
}
async function read(mail: AdminMail) {
  const version = ++detailVersion;
  error.value = "";
  try {
    const result =
      session.mode === "demo"
        ? mail
        : await getData<AdminMail>(
            `/__app/admin/mail/${mail.emailId}`,
            params(),
          );
    if (version === detailVersion) detail.value = result;
  } catch (e) {
    if (version === detailVersion) error.value = (e as Error).message;
  }
}
function attachmentUrl(attId: number) {
  return `/__app/admin/mail/${detail.value!.emailId}/files/${attId}?${new URLSearchParams(
    Object.fromEntries(
      Object.entries(params())
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => [k, String(v)]),
    ),
  )}`;
}
async function fromRoute() {
  if (route.query.userId && route.query.email && canSelect()) {
    selected.value = {
      userId: Number(route.query.userId),
      email: String(route.query.email),
      status: 0,
      type: 2,
    };
    userSearch.value = selected.value.email;
    await findUsers();
  } else await findUsers();
  await load(true);
}
onMounted(fromRoute);
watch(
  () => route.query.userId,
  () => void fromRoute(),
);
</script>
<template>
  <section class="table-card panel-surface">
    <div class="panel-toolbar">
      <div>
        <span class="eyebrow">邮件目录</span>
        <h2>{{ selected ? selected.email : "所有用户邮件" }}</h2>
      </div>
    </div>
    <div class="mail-admin-filters">
      <form v-if="canSelect()" class="inline-form" @submit.prevent="findUsers">
        <input
          v-model="userSearch"
          aria-label="搜索要查看的用户"
          placeholder="搜索用户邮箱前缀"
        /><button class="button button-soft" :disabled="finding">
          <Search :size="16" />查找用户
        </button>
      </form>
      <label v-if="canSelect()"
        >选择用户<select :value="selected?.userId || ''" @change="selectUser">
          <option value="">所有用户</option>
          <option v-for="u in choices" :key="u.userId" :value="u.userId">
            {{ u.name || u.email.split("@")[0] }} · {{ u.email }}
          </option>
        </select></label
      ><label
        >类型<select v-model="filter" @change="load(true)">
          <option value="all">全部</option>
          <option value="receive">已接收</option>
          <option value="send">已发送</option>
        </select></label
      >
      <form class="inline-form" @submit.prevent="load(true)">
        <input
          v-model="search"
          aria-label="搜索邮件主题前缀"
          placeholder="搜索邮件主题前缀"
        /><button class="button button-primary" :disabled="loading">
          查询邮件
        </button>
      </form>
    </div>
    <p v-if="error" class="form-error" role="alert">{{ error }}</p>
    <div class="table-scroll">
      <table class="data-table">
        <thead>
          <tr>
            <th>主题</th>
            <th>所属用户</th>
            <th>发件人 → 收件人</th>
            <th>类型</th>
            <th>时间</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="mail in emails" :key="mail.emailId">
            <td>
              <button class="mail-title-link" @click="read(mail)">
                {{ mail.subject || "（无主题）" }}
              </button>
            </td>
            <td>{{ mail.userEmail }}</td>
            <td>
              {{ mail.sendEmail
              }}<small class="email-owner">{{ mail.toEmail }}</small>
            </td>
            <td>{{ mail.type === 1 ? "已发送" : "已接收" }}</td>
            <td>{{ mail.createTime }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="!emails.length" class="empty-table">
      {{
        loading
          ? "正在加载…"
          : next
            ? "本批次无精确匹配，可以继续下一页。"
            : "没有匹配的邮件"
      }}
    </p>
    <footer class="panel-pagination">
      <span>第 {{ page + 1 }} 页 · 本页 {{ emails.length }} 封</span
      ><button
        class="icon-button"
        aria-label="上一页邮件"
        :disabled="loading || page === 0"
        @click="
          page--;
          load();
        "
      >
        <ChevronLeft :size="18" /></button
      ><button
        class="icon-button"
        aria-label="下一页邮件"
        :disabled="loading || !next"
        @click="
          cursors[page + 1] = next!;
          page++;
          load();
        "
      >
        <ChevronRight :size="18" />
      </button>
    </footer>
    <AppDialog
      v-if="detail"
      :title="detail.subject || '邮件详情'"
      wide
      @close="detail = null"
      ><div class="admin-mail-detail">
        <p>
          <strong>{{ detail.sendEmail }}</strong> → {{ detail.toEmail }}
        </p>
        <p class="form-help">
          所属用户：{{ detail.userEmail }} · 管理员阅读不会更改未读状态。
        </p>
        <iframe
          title="邮件正文"
          sandbox=""
          :srcdoc="safeMessageDocument(detail.content, detail.text)"
        ></iframe>
        <div class="attachment-list">
          <a
            v-for="a in detail.attList"
            :key="a.attId"
            :href="attachmentUrl(a.attId)"
            target="_blank"
            rel="noopener"
            class="button button-soft"
            >下载 {{ a.filename }}</a
          >
        </div>
      </div></AppDialog
    >
  </section>
</template>
