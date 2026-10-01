<script setup lang="ts">
import { computed, ref, onMounted } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import {
  BarChart3, Feather, Inbox, LogOut, Mail, Send, Settings2, ShieldCheck,
} from '@lucide/vue';
import { canAccessAdminSection, canOpenAdmin } from '../features/auth/access-policy';
import type { SessionUser } from '../features/auth/types';
import { session, signOut } from '../services/session';
import ProfileDialog from './ProfileDialog.vue';
import { loadProfile } from '../services/app-data';
const profileOpen=ref(false);
onMounted(()=>void loadProfile().catch(()=>undefined));

const props = withDefaults(defineProps<{ area?: 'mail' | 'admin'; hideSidebar?: boolean }>(), { area: 'mail', hideSidebar: false });
const route = useRoute();
const router = useRouter();
const user = computed(() => session.user as SessionUser | null);
const currentFolder = computed(() => String(route.params.folder ?? 'inbox'));
const adminAccessible = computed(() => user.value ? canOpenAdmin(user.value) : false);
const displayName = computed(() => user.value?.name || user.value?.email?.split('@')[0] || '邮箱用户');
const avatarInitial = computed(() => displayName.value.slice(0, 1).toLocaleUpperCase());

async function logout() {
  await signOut();
  await router.replace('/login');
}
</script>

<template>
  <div class="workspace-root" :class="[`workspace-${props.area}`, { 'sidebar-hidden': props.hideSidebar }]">
    <aside class="sidebar glass-panel" aria-label="主导航">
      <RouterLink class="brand-lockup" to="/mail/inbox" aria-label="Cloud Mail 收件箱">
        <span class="brand-mark"><Feather :size="18" stroke-width="2.4" /></span>
        <span class="brand-name">cloud<span>mail</span></span>
      </RouterLink>

      <div v-if="session.mode === 'demo'" class="demo-banner"><span></span>演示数据</div>
      <div class="side-section-label">工作空间</div>
      <nav class="side-nav" aria-label="邮箱文件夹">
        <RouterLink to="/mail/inbox" class="side-link" :class="{ active: props.area === 'mail' && currentFolder === 'inbox' }">
          <Inbox :size="18" /><span>收件箱</span><span v-if="props.area === 'mail' && currentFolder === 'inbox'" class="nav-active-mark"></span>
        </RouterLink>
        <RouterLink to="/mail/sent" class="side-link" :class="{ active: props.area === 'mail' && currentFolder === 'sent' }">
          <Send :size="18" /><span>已发送</span>
        </RouterLink>
      </nav>

      <div v-if="adminAccessible" class="side-section-label side-section-secondary">管理空间</div>
      <nav v-if="adminAccessible" class="side-nav" aria-label="管理导航">
        <RouterLink v-if="adminAccessible" to="/admin" class="side-link" :class="{ active: props.area === 'admin' }">
          <BarChart3 :size="18" /><span>管理控制台</span>
        </RouterLink>
      </nav>

      <div class="sidebar-bottom">
        <div class="sidebar-help"><div class="help-orb"><Mail :size="15" /></div><div><strong>邮箱工作区</strong><span>邮件往来与管理权限集中在这里。</span></div></div>
        <div class="profile-row">
          <button class="profile-avatar" type="button" aria-label="编辑个人资料" title="编辑个人资料" @click="profileOpen=true"><img v-if="user?.avatar" :src="user.avatar" alt="" /><span v-else>{{ avatarInitial }}</span></button>
          <div class="profile-meta"><strong>{{ displayName }}</strong><span>{{ user?.email }}</span></div>
          <button class="icon-button profile-menu" type="button" aria-label="退出登录" title="退出登录" @click="logout"><LogOut :size="17" /></button>
        </div>
      </div>
    </aside>

    <header class="mobile-header">
      <RouterLink class="brand-lockup" to="/mail/inbox"><span class="brand-mark"><Feather :size="17" /></span><span class="brand-name">cloud<span>mail</span></span></RouterLink>
      <div class="mobile-user"><button class="profile-avatar" type="button" aria-label="编辑个人资料" title="编辑个人资料" @click="profileOpen=true"><img v-if="user?.avatar" :src="user.avatar" alt="" /><span v-else>{{ avatarInitial }}</span></button><span>{{ displayName }}</span><button class="icon-button" type="button" aria-label="退出登录" @click="logout"><LogOut :size="16" /></button></div>
    </header>

    <ProfileDialog v-if="profileOpen" @close="profileOpen=false" />
    <main class="workspace-content">
      <slot />
    </main>

    <nav class="mobile-bottom-nav" aria-label="移动导航">
      <RouterLink to="/mail/inbox" :class="{ active: props.area === 'mail' && currentFolder === 'inbox' }"><Inbox :size="19" /><span>收件箱</span></RouterLink>
      <RouterLink to="/mail/sent" :class="{ active: props.area === 'mail' && currentFolder === 'sent' }"><Send :size="19" /><span>已发送</span></RouterLink>
      <RouterLink v-if="adminAccessible" to="/admin" :class="{ active: props.area === 'admin' }"><BarChart3 :size="19" /><span>管理</span></RouterLink>
      <button v-if="user && canAccessAdminSection(user, 'settings')" type="button" @click="router.push('/admin/settings')"><Settings2 :size="19" /><span>设置</span></button>
      <button type="button" @click="logout"><LogOut :size="19" /><span>退出</span></button>
    </nav>
  </div>
</template>
