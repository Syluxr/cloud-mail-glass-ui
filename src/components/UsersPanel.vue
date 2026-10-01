<script setup lang="ts">
import { ref, onMounted } from "vue";
import { useRouter } from "vue-router";
import { Plus, Search, ChevronLeft, ChevronRight } from "@lucide/vue";
import AppDialog from "./AppDialog.vue";
import { session } from "../services/session";
import { getData, requestData } from "../services/api";
import { demoUsers, demoMails } from "../services/app-data";
import { buildCsv } from "../features/admin/csv-export";
import type { AdminUser } from "../../shared/contracts";
const router = useRouter(),
  users = ref<AdminUser[]>([]),
  search = ref(""),
  page = ref(1),
  total = ref(0),
  loading = ref(false),
  error = ref(""),
  busy = ref(false),
  notice = ref("");
const action = ref(""),
  target = ref<AdminUser>(),
  email = ref(""),
  pass = ref(""),
  confirmation = ref(""),
  role = ref<number>(),
  roles = ref<Array<{ roleId: number; name: string; isDefault: number }>>([]),
  revealed = ref("");
const can = (key: string) =>
  session.user?.permKeys.some((k) => k === "*" || k === key);
const protectedUser = (u: AdminUser) =>
  u.type === 0 || String(u.userId) === String(session.user?.userId);
let loadVersion = 0;
async function load(reset = false) {
  if (reset) page.value = 1;
  const version = ++loadVersion;
  loading.value = true;
  error.value = "";
  try {
    const result =
      session.mode === "demo"
        ? {
            list: demoUsers.filter((u) =>
              u.email.toLowerCase().startsWith(search.value.toLowerCase()),
            ),
            total: demoUsers.filter((u) =>
              u.email.toLowerCase().startsWith(search.value.toLowerCase()),
            ).length,
          }
        : await getData<{ list: AdminUser[]; total: number }>("/user/list", {
            num: page.value,
            size: 30,
            status: -1,
            email: search.value,
          });
    if (version === loadVersion) {
      users.value = result.list;
      total.value = result.total;
    }
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    if (version === loadVersion) loading.value = false;
  }
}
onMounted(() => void load());
async function open(kind: string, u?: AdminUser) {
  action.value = kind;
  target.value = u;
  email.value = "";
  pass.value = "";
  confirmation.value = "";
  error.value = "";
  revealed.value = "";
  if (kind === "create")
    try {
      roles.value =
        session.mode === "demo"
          ? [
              { roleId: 2, name: "普通用户", isDefault: 1 },
              { roleId: 3, name: "成员", isDefault: 0 },
            ]
          : await getData("/__app/admin/roles");
      role.value = roles.value.find((r) => r.isDefault === 1)?.roleId;
    } catch (e) {
      error.value = (e as Error).message;
    }
}
function randomPassword() {
  const alphabet =
    "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  let result = "";
  while (result.length < 20) {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    for (const b of bytes)
      if (b < 256 - (256 % alphabet.length) && result.length < 20)
        result += alphabet[b % alphabet.length];
  }
  return result;
}
async function submit() {
  busy.value = true;
  error.value = "";
  let generated = "";
  try {
    if (action.value === "create") {
      if (pass.value.length < 12) throw new Error("密码至少 12 位。");
      if (session.mode === "demo") {
        if (demoUsers.some((u) => u.email === email.value))
          throw new Error("邮箱已存在。");
        demoUsers.unshift({
          userId: Date.now(),
          email: email.value,
          status: 0,
          type: role.value ?? 2,
          name: email.value.split("@")[0],
        });
      } else
        await requestData("/__app/admin/users", {
          method: "POST",
          body: JSON.stringify({
            email: email.value,
            password: pass.value,
            type: role.value,
          }),
        });
    } else {
      const u = target.value!;
      let endpoint = `/__app/admin/users/${u.userId}`,
        method = "PUT",
        body: Record<string, unknown> = { email: u.email };
      if (action.value === "delete") {
        if (confirmation.value !== u.email)
          throw new Error("请输入完整邮箱确认。");
        method = "DELETE";
        body.confirmEmail = confirmation.value;
      } else if (action.value === "password" || action.value === "reset") {
        generated = action.value === "reset" ? randomPassword() : pass.value;
        if (generated.length < 12) throw new Error("密码至少 12 位。");
        endpoint += "/password";
        body.password = generated;
      } else {
        endpoint += "/status";
        body.status = action.value === "disable" ? 1 : 0;
      }
      if (session.mode === "demo") {
        const index = demoUsers.findIndex((v) => v.userId === u.userId);
        if (action.value === "delete") {
          demoUsers.splice(index, 1);
          for (let i = demoMails.length - 1; i >= 0; i--)
            if (demoMails[i]!.userId === u.userId) demoMails.splice(i, 1);
        } else if (action.value === "disable" || action.value === "restore")
          u.status = Number(body.status);
      } else
        await requestData(endpoint, { method, body: JSON.stringify(body) });
    }
    pass.value = "";
    if (action.value === "reset") {
      revealed.value = generated;
    } else action.value = "";
    notice.value =
      session.mode === "demo"
        ? "演示操作已完成，仅在当前页面会话生效。"
        : "操作已完成。";
    // A self-reset has already revoked this session; preserve the only copy of the new password first.
    if (!(
      revealed.value &&
      String(target.value?.userId) === String(session.user?.userId)
    ))
      await load();
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
function viewMail(u: AdminUser) {
  void router.push({
    path: "/admin/mail",
    query: { userId: u.userId, email: u.email },
  });
}
function closeAction() {
  const selfReset =
    Boolean(revealed.value) &&
    String(target.value?.userId) === String(session.user?.userId);
  action.value = "";
  pass.value = "";
  revealed.value = "";
  if (selfReset) {
    session.user = null;
    void router.replace("/login");
  }
}
async function copy() {
  error.value = "";
  try {
    await navigator.clipboard.writeText(revealed.value);
    notice.value = "已复制密码。";
  } catch {
    error.value = "复制失败，请手动选择密码复制。";
  }
}
function exportPage() {
  const csv = buildCsv([
    ["邮箱", "状态", "角色"],
    ...users.value.map((u) => [
      u.email,
      u.status === 0 ? "启用" : "停用",
      String(u.type),
    ]),
  ]);
  const url = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "cloud-mail-users.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const titles: Record<string, string> = {
  create: "创建用户",
  password: "设置密码",
  reset: "重置随机密码",
  delete: "永久删除用户",
  disable: "停用用户",
  restore: "恢复使用",
};
</script>
<template>
  <section class="table-card panel-surface">
    <div class="panel-toolbar">
      <div>
        <span class="eyebrow">用户目录</span>
        <h2>
          所有用户 <small>{{ total }}</small>
        </h2>
      </div>
      <form class="inline-form" @submit.prevent="load(true)">
        <input
          v-model="search"
          aria-label="搜索用户邮箱"
          placeholder="搜索邮箱前缀"
        /><button class="button button-soft" :disabled="loading">
          <Search :size="16" />查询
        </button>
      </form>
      <button class="button button-soft" @click="exportPage">导出本页</button
      ><button
        v-if="can('user:add')"
        class="button button-primary"
        @click="open('create')"
      >
        <Plus :size="17" />创建用户
      </button>
    </div>
    <p v-if="notice" class="inline-notice" role="status">{{ notice }}</p>
    <p v-if="error && !action" class="form-error" role="alert">{{ error }}</p>
    <div class="table-scroll">
      <table class="data-table user-management-table">
        <thead>
          <tr>
            <th>用户</th>
            <th>角色</th>
            <th>状态</th>
            <th>收件 / 发件</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="u in users" :key="u.userId">
            <td>
              <strong>{{ u.name || u.email.split("@")[0] }}</strong
              ><small class="email-owner">{{ u.email }}</small>
            </td>
            <td>{{ u.type === 0 ? "根管理员" : `角色 ${u.type}` }}</td>
            <td>
              <span
                class="state-pill"
                :class="u.status === 0 ? 'state-active' : 'state-paused'"
                >{{
                  u.isDel ? "已注销" : u.status === 0 ? "已启用" : "已停用"
                }}</span
              >
            </td>
            <td>
              {{ u.receiveEmailCount || 0 }} / {{ u.sendEmailCount || 0 }}
            </td>
            <td>
              <div class="row-actions">
                <button v-if="can('all-email:query')" @click="viewMail(u)">
                  查看邮件</button
                ><button
                  v-if="can('user:set-pwd')"
                  @click="open('password', u)"
                >
                  设置密码</button
                ><button v-if="can('user:set-pwd')" @click="open('reset', u)">
                  随机重置</button
                ><button
                  v-if="can('user:set-status') && !protectedUser(u) && !u.isDel"
                  @click="open(u.status === 0 ? 'disable' : 'restore', u)"
                >
                  {{ u.status === 0 ? "停用" : "恢复" }}</button
                ><button
                  v-if="
                    can('user:delete') &&
                    can('user:set-status') &&
                    !protectedUser(u)
                  "
                  class="danger-text"
                  @click="open('delete', u)"
                >
                  永久删除
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="!users.length" class="empty-table">
      {{ loading ? "正在加载…" : "没有匹配用户" }}
    </p>
    <footer class="panel-pagination">
      <span>第 {{ page }} 页 · 共 {{ total }} 位</span
      ><button
        class="icon-button"
        :disabled="loading || page === 1"
        aria-label="上一页"
        @click="
          page--;
          load();
        "
      >
        <ChevronLeft :size="18" /></button
      ><button
        class="icon-button"
        :disabled="loading || page * 30 >= total || session.mode === 'demo'"
        aria-label="下一页"
        @click="
          page++;
          load();
        "
      >
        <ChevronRight :size="18" />
      </button>
    </footer>
    <AppDialog
      v-if="action"
      :title="titles[action] || '用户操作'"
      :busy="busy"
      @close="closeAction"
    >
      <form class="app-form" @submit.prevent="submit">
        <template v-if="revealed"
          ><p>新密码仅在此窗口展示，请妥善交给用户。关闭后无法再次查看。</p>
          <p
            v-if="String(target?.userId) === String(session.user?.userId)"
            class="form-help"
          >
            这是当前账号的新密码，请先复制。关闭窗口后需要重新登录。
          </p>
          <input :value="revealed" readonly aria-label="生成的新密码" />
          <p v-if="error" class="form-error" role="alert">{{ error }}</p>
          <button type="button" class="button button-primary" @click="copy">
            复制密码
          </button></template
        ><template v-else>
          <p v-if="target" class="target-user">{{ target.email }}</p>
          <template v-if="action === 'create'"
            ><label
              >邮箱<input
                v-model.trim="email"
                type="email"
                required
                placeholder="name@你的域名" /></label
            ><label
              >角色<select v-model="role" required>
                <option v-for="r in roles" :key="r.roleId" :value="r.roleId">
                  {{ r.name }}{{ r.isDefault === 1 ? "（默认）" : "" }}
                </option>
              </select></label
            ></template
          >
          <label v-if="action === 'create' || action === 'password'"
            >{{ action === "create" ? "初始密码" : "新密码"
            }}<input
              v-model="pass"
              type="password"
              required
              minlength="12"
              maxlength="128"
              autocomplete="new-password"
              placeholder="至少 12 位"
          /></label>
          <p v-if="action === 'disable'">
            停用后，用户不能登录或继续使用。邮箱与邮件会保留，之后可以恢复。
          </p>
          <p v-if="action === 'restore'">
            恢复账号使用权限，用户需要重新登录。
          </p>
          <p v-if="action === 'reset'">
            生成一个 20 位随机密码，并使已有登录会话失效。不会自动发送邮件通知。
          </p>
          <template v-if="action === 'delete'"
            ><p class="form-error">
              将永久删除账号、邮箱、邮件及关联数据，此操作不可恢复。删除前会先停用账号。
            </p>
            <label
              >输入完整邮箱确认<input
                v-model="confirmation"
                required
                autocomplete="off" /></label
          ></template>
          <p v-if="error" class="form-error" role="alert">{{ error }}</p>
          <footer class="form-actions">
            <button
              type="button"
              class="button button-soft"
              :disabled="busy"
              @click="
                action = '';
                pass = '';
              "
            >
              取消</button
            ><button
              class="button"
              :class="action === 'delete' ? 'button-danger' : 'button-primary'"
              :disabled="busy || (action === 'create' && !roles.length)"
            >
              {{ busy ? "正在处理…" : "确认操作" }}
            </button>
          </footer></template
        >
      </form>
    </AppDialog>
  </section>
</template>
