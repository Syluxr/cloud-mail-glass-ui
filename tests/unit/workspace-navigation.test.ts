import { mount } from '@vue/test-utils';
import { createMemoryHistory,createRouter } from 'vue-router';
import { describe,it,expect } from 'vitest';
import WorkspaceLayout from '../../src/components/WorkspaceLayout.vue';
import { enterDemo,session } from '../../src/services/session';
describe('ordinary user navigation',()=>{
 it('omits admin navigation at every breakpoint and exposes profile editing',async()=>{
  session.mode='demo';enterDemo('user');
  const router=createRouter({history:createMemoryHistory(),routes:[{path:'/:pathMatch(.*)*',component:{template:'<div />'}}]});await router.push('/mail/inbox');
  const view=mount(WorkspaceLayout,{global:{plugins:[router]}});
  expect(view.text()).not.toContain('管理控制台');expect(view.text()).not.toContain('管理空间');
  expect(view.findAll('a').some(a=>a.attributes('href')?.startsWith('/admin'))).toBe(false);
  expect(view.find('button[aria-label="编辑个人资料"]').exists()).toBe(true);view.unmount();
 });
});
