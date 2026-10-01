import { mount, flushPromises } from "@vue/test-utils";
import { createMemoryHistory, createRouter } from "vue-router";
import { expect, it, vi } from "vitest";
import UsersPanel from "../../src/components/UsersPanel.vue";
import { session } from "../../src/services/session";

const api = vi.hoisted(() => ({ getData: vi.fn(), requestData: vi.fn() }));
vi.mock("../../src/services/api", () => api);

it("keeps a self-reset password visible until the administrator closes the dialog", async () => {
  session.mode = "production";
  session.user = {
    userId: 2,
    email: "admin@example.com",
    name: "Admin",
    permKeys: ["*"],
  };
  api.getData.mockResolvedValue({
    list: [{ userId: 2, email: "admin@example.com", status: 0, type: 2 }],
    total: 1,
  });
  api.requestData.mockResolvedValue(null);
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/:pathMatch(.*)*", component: { template: "<div />" } }],
  });
  await router.push("/admin/users");
  const view = mount(UsersPanel, {
    global: {
      plugins: [router],
      stubs: {
        AppDialog: {
          template:
            '<div><button class="close-dialog" @click="$emit(\'close\')">Close</button><slot /></div>',
        },
      },
    },
  });
  try {
    await flushPromises();
    await view
      .findAll("button")
      .find((b) => b.text() === "随机重置")!
      .trigger("click");
    await view.find("form.app-form").trigger("submit");
    await flushPromises();
    expect(
      (
        view.find('input[aria-label="生成的新密码"]')
          .element as HTMLInputElement
      ).value,
    ).toHaveLength(20);
    expect(api.getData).toHaveBeenCalledTimes(1);
    await view.find(".close-dialog").trigger("click");
    await flushPromises();
    expect(session.user).toBeNull();
    expect(router.currentRoute.value.path).toBe("/login");
  } finally {
    view.unmount();
    session.user = null;
  }
});
