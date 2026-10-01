<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch,
} from "vue";
import { useRoute } from "vue-router";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Download,
  FileClock,
  Mail,
  Settings2,
  Shield,
  UsersRound,
  X,
} from "@lucide/vue";
import WorkspaceLayout from "../components/WorkspaceLayout.vue";
import UsersPanel from "../components/UsersPanel.vue";
import MailAdminPanel from "../components/MailAdminPanel.vue";
import AppearancePanel from "../components/AppearancePanel.vue";
import { canAccessAdminSection } from "../features/auth/access-policy";
import type { AdminSection } from "../features/auth/access-policy";
import { createSafeSettingsPatch } from "../features/settings/safe-patch";
import type { SessionUser } from "../features/auth/types";
import { getData, sendJson } from "../services/api";
import { session } from "../services/session";
import type { EChartsType } from "echarts/core";

interface MetricBundle {
  numberCount?: Record<string, unknown>;
  userDayCount?: unknown[];
  emailDayCount?: { receiveDayCount?: unknown[]; sendDayCount?: unknown[] };
}

const route = useRoute();
const profile = computed(() => session.user as SessionUser | null);
const isDemo = computed(() => session.mode === "demo");
const requestedSection = computed(
  () => (route.params.section || "overview") as AdminSection,
);
const allowedSections = computed(() =>
  (["overview", "users", "mail", "settings"] as AdminSection[]).filter(
    (section) => profile.value && canAccessAdminSection(profile.value, section),
  ),
);
const activeSection = computed(() =>
  allowedSections.value.includes(requestedSection.value)
    ? requestedSection.value
    : allowedSections.value[0] || "overview",
);
const pageMeta = computed(() => {
  const meta: Record<
    AdminSection,
    {
      title: string;
      eyebrow: string;
      description: string;
      icon: typeof Activity;
    }
  > = {
    overview: {
      title: "系统概览",
      eyebrow: "今日，一切井然有序",
      description: "系统的邮件、用户与使用情况。",
      icon: Activity,
    },
    users: {
      title: "用户管理",
      eyebrow: "社区与成员",
      description: "查看用户账号、角色与使用情况。",
      icon: UsersRound,
    },
    mail: {
      title: "邮件管理",
      eyebrow: "邮件总览",
      description: "在权限范围内查看系统邮件。",
      icon: Mail,
    },
    settings: {
      title: "系统设置",
      eyebrow: "服务运行状态",
      description: "调整邮件服务可用性与刷新节奏。",
      icon: Settings2,
    },
  };
  return meta[activeSection.value];
});
const loading = ref(false);
const saving = ref(false);
const notice = ref("");
const chartRef = ref<HTMLDivElement | null>(null);
const analytics = ref<MetricBundle | null>(null);
const overviewLoaded = ref(false);
const settingsForm = reactive({
  register: 1,
  send: 1,
  receive: 1,
  manyEmail: 0,
  addEmail: 1,
  autoRefresh: 20,
});
const canEditSettings = computed(() =>
  Boolean(
    profile.value?.permKeys.includes("*") ||
    profile.value?.permKeys.includes("setting:set"),
  ),
);
const chartSeries = computed(() => {
  const receive = analytics.value?.emailDayCount?.receiveDayCount;
  const send = analytics.value?.emailDayCount?.sendDayCount;
  if (!Array.isArray(receive) || !Array.isArray(send)) return [];
  const byDate = new Map<
    string,
    { date: string; incoming: number; sent: number }
  >();
  const dateKey = (row: unknown) => {
    const entry = row as Record<string, unknown>;
    return String(entry.date ?? entry.day ?? entry.time ?? "");
  };
  for (const row of receive)
    byDate.set(dateKey(row), {
      date: dateKey(row),
      incoming: Number(
        (row as Record<string, unknown>).count ??
          (row as Record<string, unknown>).total ??
          0,
      ),
      sent: 0,
    });
  for (const row of send) {
    const key = dateKey(row);
    const entry = byDate.get(key) ?? { date: key, incoming: 0, sent: 0 };
    entry.sent = Number(
      (row as Record<string, unknown>).count ??
        (row as Record<string, unknown>).total ??
        0,
    );
    byDate.set(key, entry);
  }
  return [...byDate.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-10);
});
const demoChart = [
  { date: "周一", incoming: 148, sent: 62 },
  { date: "周二", incoming: 193, sent: 81 },
  { date: "周三", incoming: 165, sent: 77 },
  { date: "周四", incoming: 224, sent: 104 },
  { date: "周五", incoming: 208, sent: 98 },
  { date: "周六", incoming: 119, sent: 42 },
  { date: "周日", incoming: 176, sent: 69 },
];
const visibleChart = computed(() =>
  isDemo.value ? demoChart : chartSeries.value,
);
let chart: EChartsType | null = null;
let chartResize: (() => void) | undefined;
let noticeTimer: ReturnType<typeof setTimeout> | undefined;

const tabs = computed(() =>
  [
    { key: "overview" as const, label: "概览", icon: Activity },
    { key: "users" as const, label: "用户", icon: UsersRound },
    { key: "mail" as const, label: "邮件", icon: Mail },
    { key: "settings" as const, label: "设置", icon: Settings2 },
  ].filter((tab) => allowedSections.value.includes(tab.key)),
);

function message(text: string) {
  notice.value = text;
  if (noticeTimer) clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => {
    notice.value = "";
  }, 3200);
}

async function loadOverview() {
  overviewLoaded.value = false;
  analytics.value = null;
  if (isDemo.value) {
    analytics.value = {
      numberCount: {
        userCount: 428,
        emailCount: 18_642,
        receiveCount: 12_834,
        sendCount: 5_808,
      },
      emailDayCount: {},
    };
    overviewLoaded.value = true;
    return;
  }
  analytics.value = await getData<MetricBundle>("/analysis/echarts", {
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  overviewLoaded.value = true;
}

async function loadSettings() {
  if (isDemo.value) {
    Object.assign(settingsForm, {
      register: 0,
      send: 0,
      receive: 0,
      manyEmail: 1,
      addEmail: 0,
      autoRefresh: 20,
    });
    return;
  }
  const settings = await getData<Record<string, unknown>>("/setting/query");
  const safe = createSafeSettingsPatch(settings);
  Object.assign(settingsForm, safe);
}

async function loadSection() {
  if (loading.value) return;
  loading.value = true;
  try {
    if (activeSection.value === "overview") await loadOverview();
    else if (activeSection.value === "settings") await loadSettings();
  } catch (error) {
    message(error instanceof Error ? error.message : "管理数据暂时无法读取。");
  } finally {
    loading.value = false;
    if (activeSection.value === "overview") await nextTick().then(drawChart);
  }
}

async function drawChart() {
  if (!chartRef.value || !visibleChart.value.length) return;
  const [
    { init, use },
    { LineChart },
    { GridComponent, TooltipComponent, LegendComponent },
    { CanvasRenderer },
  ] = await Promise.all([
    import("echarts/core"),
    import("echarts/charts"),
    import("echarts/components"),
    import("echarts/renderers"),
  ]);
  if (!chartRef.value) return;
  use([
    LineChart,
    GridComponent,
    TooltipComponent,
    LegendComponent,
    CanvasRenderer,
  ]);
  chart?.dispose();
  chart = init(chartRef.value, undefined, { renderer: "canvas" });
  chart.setOption({
    animationDuration: 380,
    color: ["#315eeb", "#59b79a"],
    grid: { left: 4, right: 8, top: 20, bottom: 12, containLabel: true },
    tooltip: {
      trigger: "axis",
      backgroundColor: "#1c2d42",
      borderWidth: 0,
      textStyle: { color: "#fff" },
    },
    legend: {
      top: 0,
      right: 4,
      icon: "circle",
      itemWidth: 7,
      itemHeight: 7,
      textStyle: { color: "#637286", fontSize: 12 },
    },
    xAxis: {
      type: "category",
      data: visibleChart.value.map((item) => item.date),
      boundaryGap: false,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: "#8a99a9", fontSize: 11, margin: 12 },
    },
    yAxis: {
      type: "value",
      splitLine: { lineStyle: { color: "#eef2f6", type: "dashed" } },
      axisLabel: { color: "#97a5b4", fontSize: 11 },
    },
    series: [
      {
        name: "收到",
        type: "line",
        smooth: 0.35,
        symbol: "none",
        lineStyle: { width: 2.5 },
        areaStyle: { opacity: 0.09 },
        data: visibleChart.value.map((item) => item.incoming),
      },
      {
        name: "发出",
        type: "line",
        smooth: 0.35,
        symbol: "none",
        lineStyle: { width: 2.5 },
        areaStyle: { opacity: 0.06 },
        data: visibleChart.value.map((item) => item.sent),
      },
    ],
  });
  if (!chartResize) {
    chartResize = () => chart?.resize();
    window.addEventListener("resize", chartResize);
  }
}

async function saveSettings() {
  const patch = createSafeSettingsPatch(settingsForm);
  if (!Object.keys(patch).length) return;
  saving.value = true;
  try {
    if (!isDemo.value) await sendJson("/setting/set", "PUT", patch);
    message(isDemo.value ? "演示设置已更新。" : "系统设置已保存。");
  } catch (error) {
    message(error instanceof Error ? error.message : "设置暂时无法保存。");
  } finally {
    saving.value = false;
  }
}

function metric(key: string) {
  const numberCount = analytics.value?.numberCount;
  if (!numberCount) return 0;
  if (key === "totalEmailCount")
    return (
      Number(numberCount.normalReceiveTotal ?? 0) +
      Number(numberCount.normalSendTotal ?? 0)
    );
  return Number(numberCount[key] ?? 0);
}

watch(activeSection, () => {
  chart?.dispose();
  chart = null;
  void loadSection();
});
watch(
  () => route.query.denied,
  (denied) => {
    if (denied) message("此账号没有打开该管理页面的权限。");
  },
  { immediate: true },
);
onMounted(() => {
  void loadSection();
});
onBeforeUnmount(() => {
  chart?.dispose();
  if (chartResize) window.removeEventListener("resize", chartResize);
  if (noticeTimer) clearTimeout(noticeTimer);
});
</script>

<template>
  <WorkspaceLayout area="admin">
    <section class="admin-workspace">
      <header class="admin-topbar">
        <div class="page-heading">
          <span class="eyebrow"
            >管理控制台 <span class="eyebrow-divider">/</span>
            {{ pageMeta.eyebrow }}</span
          >
          <h1>{{ pageMeta.title }}</h1>
          <p>{{ pageMeta.description }}</p>
        </div>
        <div class="admin-top-actions">
          <span v-if="isDemo" class="demo-pill"><span></span>演示数据</span>
          <div class="admin-user-chip">
            <span class="profile-avatar"
              ><img v-if="profile?.avatar" :src="profile.avatar" alt="" /><span
                v-else
                >{{ profile?.name?.slice(0, 1) || "A" }}</span
              ></span
            ><span
              ><strong>{{ profile?.name || "管理员" }}</strong
              ><small>Cloud Mail 控制台</small></span
            ><ChevronDown :size="14" />
          </div>
        </div>
      </header>

      <div v-if="isDemo" class="admin-demo-note">
        <Shield :size="15" /><span
          ><strong>演示环境</strong>
          此处展示的是虚构示例数据。所有操作都不会写入现有 mail-worker。</span
        >
      </div>

      <nav class="admin-tabs" aria-label="管理控制台页面">
        <RouterLink
          v-for="tab in tabs"
          :key="tab.key"
          :to="`/admin/${tab.key}`"
          class="admin-tab"
          :class="{ active: activeSection === tab.key }"
          ><component :is="tab.icon" :size="16" /><span>{{
            tab.label
          }}</span></RouterLink
        >
      </nav>

      <div v-if="loading" class="admin-loading">
        <span class="loading-spinner"></span>正在读取管理数据…
      </div>

      <template v-else-if="activeSection === 'overview'">
        <section class="metric-grid" aria-label="系统关键指标">
          <article class="metric-card panel-surface">
            <div class="metric-top">
              <span>注册用户</span
              ><span class="metric-icon metric-blue"
                ><UsersRound :size="17"
              /></span>
            </div>
            <strong>{{
              (isDemo ? 428 : metric("normalUserTotal")).toLocaleString()
            }}</strong
            ><small><Activity :size="14" /> 后端统计</small>
          </article>
          <article class="metric-card panel-surface">
            <div class="metric-top">
              <span>邮件总量</span
              ><span class="metric-icon metric-mint"><Mail :size="17" /></span>
            </div>
            <strong>{{
              (isDemo ? 18_642 : metric("totalEmailCount")).toLocaleString()
            }}</strong
            ><small><ArrowUpRight :size="14" /> 收件与发件合计</small>
          </article>
          <article class="metric-card panel-surface">
            <div class="metric-top">
              <span>累计收件</span
              ><span class="metric-icon metric-lilac"
                ><Download :size="17"
              /></span>
            </div>
            <strong>{{
              (isDemo ? 12_834 : metric("normalReceiveTotal")).toLocaleString()
            }}</strong
            ><small><ArrowDownRight :size="14" /> Cloud Mail 数据</small>
          </article>
          <article class="metric-card panel-surface">
            <div class="metric-top">
              <span>累计发件</span
              ><span class="metric-icon metric-peach"
                ><ArrowUpRight :size="17"
              /></span>
            </div>
            <strong>{{
              (isDemo ? 5_808 : metric("normalSendTotal")).toLocaleString()
            }}</strong
            ><small><Activity :size="14" /> Cloud Mail 数据</small>
          </article>
        </section>
        <section class="admin-content-grid">
          <article class="analytics-card panel-surface">
            <div class="content-card-heading">
              <div>
                <span class="eyebrow">{{
                  isDemo ? "最近 7 天" : "最近 10 天"
                }}</span>
                <h2>邮件往来趋势</h2>
                <p>收到与发出的邮件数量</p>
              </div>
              <span class="period-chip"
                >{{ isDemo ? "本周" : "近期" }} <ChevronDown :size="14"
              /></span>
            </div>
            <div
              ref="chartRef"
              class="analytics-chart"
              role="img"
              aria-label="最近七天收到和发出的邮件趋势图"
            ></div>
            <div class="chart-table-wrap">
              <table class="chart-data-table">
                <caption class="visually-hidden">
                  邮件趋势数据
                </caption>
                <thead>
                  <tr>
                    <th>日期</th>
                    <th>收到</th>
                    <th>发出</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in visibleChart" :key="row.date">
                    <th scope="row">{{ row.date }}</th>
                    <td>{{ row.incoming }}</td>
                    <td>{{ row.sent }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </article>
          <aside class="system-card panel-surface">
            <div class="content-card-heading">
              <div>
                <span class="eyebrow">连接状态</span>
                <h2>
                  {{
                    isDemo
                      ? "预览模式运行中"
                      : overviewLoaded
                        ? "统计 API 已连接"
                        : "等待统计数据"
                  }}
                </h2>
                <p>
                  Cloud Mail Worker · {{ isDemo ? "演示环境" : "统计 API" }}
                </p>
              </div>
              <span class="service-orb"><span></span></span>
            </div>
            <div class="service-health">
              <div>
                <span class="health-check"><Check :size="13" /></span
                ><span
                  ><strong>后端统计</strong
                  ><small>{{
                    isDemo
                      ? "仅展示示例数字"
                      : overviewLoaded
                        ? "刚刚成功读取"
                        : "尚未读取成功"
                  }}</small></span
                ><em>{{
                  isDemo ? "示例" : overviewLoaded ? "已连接" : "未知"
                }}</em>
              </div>
              <div>
                <span class="health-check"><Shield :size="13" /></span
                ><span
                  ><strong>权限认证</strong
                  ><small>每个 API 请求独立校验</small></span
                ><em>后端</em>
              </div>
              <div>
                <span class="health-check"><FileClock :size="13" /></span
                ><span
                  ><strong>邮件附件</strong
                  ><small>读取前校验邮件归属</small></span
                ><em>私有</em>
              </div>
            </div>
            <div class="system-footer">
              <FileClock :size="15" /><span>状态检查</span
              ><strong>{{ overviewLoaded ? "此刻" : "待检查" }}</strong>
            </div>
          </aside>
        </section>
        <section v-if="isDemo" class="recent-card panel-surface">
          <div class="content-card-heading">
            <div>
              <span class="eyebrow">最新动态</span>
              <h2>演示邮件</h2>
            </div>
            <RouterLink to="/admin/mail" class="link-action"
              >查看邮件样例 <ArrowUpRight :size="14"
            /></RouterLink>
          </div>
          <div class="recent-rows">
            <div class="recent-row">
              <span class="sender-avatar avatar-lilac">M</span
              ><span
                ><strong>Maya Chen</strong
                ><small
                  >spring collection · 发给 hello@northstar.studio</small
                ></span
              ><time>10:20</time>
            </div>
            <div class="recent-row">
              <span class="sender-avatar avatar-mint">S</span
              ><span
                ><strong>Sam Rivera</strong
                ><small
                  >Updated estimate attached · 发给
                  hello@northstar.studio</small
                ></span
              ><time>09:15</time>
            </div>
          </div>
        </section>
      </template>

      <template v-else-if="activeSection === 'users'"><UsersPanel /></template>

      <template v-else-if="activeSection === 'mail'"
        ><MailAdminPanel
      /></template>

      <template v-else-if="activeSection === 'settings'"
        ><AppearancePanel />
        <section class="settings-page-grid">
          <div class="settings-card panel-surface">
            <div class="content-card-heading">
              <div>
                <span class="eyebrow">服务行为</span>
                <h2>邮件服务开关</h2>
                <p>更改会同步到 Cloud Mail 后端。</p>
              </div>
              <span class="settings-badge"><Shield :size="14" />安全字段</span>
            </div>
            <div class="setting-row">
              <span
                ><strong>允许发送邮件</strong
                ><small>控制普通用户是否可以发送邮件。</small></span
              ><button
                class="switch-control"
                :class="{ on: settingsForm.send === 0 }"
                type="button"
                role="switch"
                :aria-checked="settingsForm.send === 0"
                :disabled="!canEditSettings"
                @click="settingsForm.send = settingsForm.send === 0 ? 1 : 0"
              >
                <span></span
                ><em>{{ settingsForm.send === 0 ? "已开启" : "已关闭" }}</em>
              </button>
            </div>
            <div class="setting-row">
              <span
                ><strong>允许接收邮件</strong
                ><small>控制平台是否继续接收新邮件。</small></span
              ><button
                class="switch-control"
                :class="{ on: settingsForm.receive === 0 }"
                type="button"
                role="switch"
                :aria-checked="settingsForm.receive === 0"
                :disabled="!canEditSettings"
                @click="
                  settingsForm.receive = settingsForm.receive === 0 ? 1 : 0
                "
              >
                <span></span
                ><em>{{ settingsForm.receive === 0 ? "已开启" : "已关闭" }}</em>
              </button>
            </div>
            <div class="setting-row">
              <span
                ><strong>允许注册新用户</strong
                ><small>控制新的邮箱用户能否注册。</small></span
              ><button
                class="switch-control"
                :class="{ on: settingsForm.register === 0 }"
                type="button"
                role="switch"
                :aria-checked="settingsForm.register === 0"
                :disabled="!canEditSettings"
                @click="
                  settingsForm.register = settingsForm.register === 0 ? 1 : 0
                "
              >
                <span></span
                ><em>{{
                  settingsForm.register === 0 ? "已开启" : "已关闭"
                }}</em>
              </button>
            </div>
            <div class="setting-row">
              <span
                ><strong>多邮箱账号</strong
                ><small>允许用户在同一账户下添加多个邮件账号。</small></span
              ><button
                class="switch-control"
                :class="{ on: settingsForm.manyEmail === 0 }"
                type="button"
                role="switch"
                :aria-checked="settingsForm.manyEmail === 0"
                :disabled="!canEditSettings"
                @click="
                  settingsForm.manyEmail = settingsForm.manyEmail === 0 ? 1 : 0
                "
              >
                <span></span
                ><em>{{
                  settingsForm.manyEmail === 0 ? "已开启" : "已关闭"
                }}</em>
              </button>
            </div>
            <div class="setting-row">
              <span
                ><strong>新账号邮件接收</strong
                ><small>添加的新账号默认开启邮件接收。</small></span
              ><button
                class="switch-control"
                :class="{ on: settingsForm.addEmail === 0 }"
                type="button"
                role="switch"
                :aria-checked="settingsForm.addEmail === 0"
                :disabled="!canEditSettings"
                @click="
                  settingsForm.addEmail = settingsForm.addEmail === 0 ? 1 : 0
                "
              >
                <span></span
                ><em>{{
                  settingsForm.addEmail === 0 ? "已开启" : "已关闭"
                }}</em>
              </button>
            </div>
            <div class="setting-row setting-row-last">
              <span
                ><strong>收件箱自动刷新</strong
                ><small>后台每隔一段时间检查新邮件。</small></span
              >
              <div class="select-control">
                <select
                  v-model.number="settingsForm.autoRefresh"
                  aria-label="选择收件箱自动刷新间隔"
                  :disabled="!canEditSettings"
                >
                  <option :value="0">关闭</option>
                  <option :value="3">每 3 秒</option>
                  <option :value="5">每 5 秒</option>
                  <option :value="10">每 10 秒</option>
                  <option :value="15">每 15 秒</option>
                  <option :value="20">每 20 秒</option></select
                ><ChevronDown :size="14" />
              </div>
            </div>
            <footer class="settings-save-row">
              <span
                ><Shield :size="14" />{{
                  canEditSettings
                    ? "仅提交可编辑字段，不会回传被屏蔽的密钥"
                    : "当前权限仅允许读取这些服务设置"
                }}</span
              ><button
                v-if="canEditSettings"
                class="button button-primary"
                type="button"
                :disabled="saving"
                @click="saveSettings"
              >
                <Check :size="15" />{{
                  saving ? "正在保存…" : "保存更改"
                }}</button
              ><span v-else class="role-pill">只读权限</span>
            </footer>
          </div>
          <aside class="security-note panel-surface">
            <div class="security-illustration"><Shield :size="25" /></div>
            <span class="eyebrow">权限与安全</span>
            <h2>访问受后端权限保护</h2>
            <p>
              每次管理操作都会由 mail-worker
              再次核验你的当前权限。浏览器中不会保存后端登录令牌。
            </p>
            <div class="security-line">
              <span></span><span>会话已加密</span><Check :size="15" />
            </div>
            <div class="security-line">
              <span></span><span>权限来自后端</span><Check :size="15" />
            </div>
            <div class="security-line">
              <span></span><span>表单不回传密钥</span><Check :size="15" />
            </div>
            <div class="security-footer">
              <Shield :size="14" />以隐私与安全为先
            </div>
          </aside>
        </section>
      </template>

      <div v-if="notice" class="toast-message" role="status">
        <Check :size="16" />{{ notice
        }}<button type="button" aria-label="关闭提示" @click="notice = ''">
          <X :size="15" />
        </button>
      </div>
      <footer class="admin-footer">
        <span>Cloud Mail · 独立管理界面</span
        ><span>数据与权限由 mail-worker 提供</span>
      </footer>
    </section>
  </WorkspaceLayout>
</template>
