import { createRouter, createWebHistory } from 'vue-router';
import { canAccessAdminSection, resolvePostLoginPath } from './features/auth/access-policy';
import type { AdminSection } from './features/auth/access-policy';
import { bootstrapSession, session } from './services/session';

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: '/login' },
    { path: '/login', name: 'login', component: () => import('./views/LoginView.vue') },
    { path: '/mail/:folder(inbox|sent)', name: 'mail', component: () => import('./views/MailView.vue'), meta: { requiresAuth: true } },
    { path: '/admin/:section?', name: 'admin', component: () => import('./views/AdminView.vue'), meta: { requiresAuth: true, admin: true } },
    { path: '/:pathMatch(.*)*', redirect: '/login' },
  ],
});

router.beforeEach(async (to) => {
  await bootstrapSession();
  if (to.meta.requiresAuth && !session.user) return { name: 'login' };
  if (to.name === 'login' && session.user) return resolvePostLoginPath(session.user);
  if (to.meta.admin && session.user) {
    if (to.params.section && !canAccessAdminSection(session.user, to.params.section as AdminSection)) {
      return { name: 'admin', query: { denied: '1' } };
    }
    if (!canAccessAdminSection(session.user, (to.params.section as AdminSection | undefined) ?? 'overview')) {
      const firstAllowed = (['users', 'mail', 'settings'] as const)
        .find((section) => canAccessAdminSection(session.user!, section));
      if (!firstAllowed) return '/mail/inbox';
      return { name: 'admin', params: { section: firstAllowed }, query: to.query };
    }
  }
  return true;
});

export default router;
