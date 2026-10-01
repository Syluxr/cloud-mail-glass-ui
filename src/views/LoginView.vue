<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ArrowRight, Check, Feather, LockKeyhole, Mail, Shield, Sparkles } from '@lucide/vue';
import { resolvePostLoginPath } from '../features/auth/access-policy';
import { session, signIn, enterDemo } from '../services/session';

const router = useRouter();
const email = ref('');
const password = ref('');
const busy = ref(false);
const error = ref('');
const showPassword = ref(false);
const isDemo = computed(() => session.mode === 'demo');

async function submit() {
  error.value = '';
  if (!email.value.trim() || !password.value) {
    error.value = '请输入邮箱地址和密码。';
    return;
  }
  busy.value = true;
  try {
    const user = await signIn(email.value.trim(), password.value);
    await router.replace(resolvePostLoginPath(user));
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '暂时无法登录，请稍后重试。';
  } finally {
    busy.value = false;
  }
}

async function demo(kind: 'user' | 'admin') {
  enterDemo(kind);
  await router.push(kind === 'admin' ? '/admin' : '/mail/inbox');
}
</script>

<template>
  <main class="login-page">
    <div class="ambient ambient-one" aria-hidden="true"></div>
    <div class="ambient ambient-two" aria-hidden="true"></div>
    <header class="login-brand">
      <span class="brand-mark"><Feather :size="19" stroke-width="2.4" /></span>
      <span>cloud<span class="brand-light">mail</span></span>
      <span v-if="isDemo" class="demo-pill"><span></span>演示环境</span>
    </header>

    <section class="login-grid">
      <div class="login-story">
        <div class="eyebrow"><Sparkles :size="14" /> 留一点空间给重要的事</div>
        <h1>把收件箱，<br /><em>整理成自己的节奏。</em></h1>
        <p class="story-copy">清爽的工作空间，安心的邮件往来。让每一封邮件，都有恰好的位置。</p>
        <div class="story-points">
          <div><span class="point-icon"><Check :size="14" /></span>一眼看清所有重要往来</div>
          <div><span class="point-icon"><Check :size="14" /></span>切换账号，继续保持专注</div>
          <div><span class="point-icon"><Check :size="14" /></span>在 Cloudflare 上私有部署</div>
        </div>
        <div class="floating-note note-top"><span class="tiny-avatar avatar-lilac">M</span><span><strong>Maya Chen</strong><small>发来一封新邮件</small></span><span class="note-time">刚刚</span></div>
        <div class="floating-note note-bottom"><span class="note-icon"><Shield :size="17" /></span><span><strong>你的邮箱，由你掌控</strong><small>安全、私有、轻盈</small></span><span class="secure-dot"></span></div>
      </div>

      <section class="login-card" aria-labelledby="login-title">
        <div class="form-kicker">欢迎回来</div>
        <h2 id="login-title">登录你的邮箱</h2>
        <p class="form-intro">输入账号信息，回到你的收件箱。</p>

        <form class="login-form" @submit.prevent="submit">
          <label for="login-email">邮箱地址</label>
          <div class="field-wrap">
            <Mail :size="17" aria-hidden="true" />
            <input id="login-email" v-model="email" type="email" name="email" autocomplete="username" inputmode="email" placeholder="you@example.com" :disabled="isDemo || busy" required />
          </div>
          <div class="label-row"><label for="login-password">密码</label><button class="text-action" type="button" :disabled="isDemo || busy" @click="showPassword = !showPassword">{{ showPassword ? '隐藏' : '显示' }}</button></div>
          <div class="field-wrap">
            <LockKeyhole :size="17" aria-hidden="true" />
            <input id="login-password" v-model="password" :type="showPassword ? 'text' : 'password'" name="password" autocomplete="current-password" placeholder="输入你的密码" :disabled="isDemo || busy" required />
          </div>
          <p v-if="error || session.error" class="form-error" role="alert">{{ error || session.error }}</p>
          <button v-if="!isDemo" class="button button-primary login-submit" type="submit" :disabled="busy || session.mode === 'offline'">
            <span>{{ busy ? '正在登录…' : '登录邮箱' }}</span><ArrowRight :size="17" />
          </button>
          <div v-else class="demo-entry">
            <p><Sparkles :size="15" /> 正在预览独立新界面，以下数据仅用于体验。</p>
            <button class="button button-primary login-submit" type="button" @click="demo('user')"><span>进入邮箱演示</span><ArrowRight :size="17" /></button>
            <button class="button button-soft login-submit" type="button" @click="demo('admin')"><span>预览管理控制台</span><ArrowRight :size="17" /></button>
          </div>
        </form>

        <div class="login-foot"><span class="foot-lock"><LockKeyhole :size="12" /> 安全连接</span><span>Cloud Mail · 独立界面</span></div>
      </section>
    </section>
    <footer class="login-footer"><span>为重要的往来，留一处安静空间。</span><span>© Cloud Mail</span></footer>
  </main>
</template>
