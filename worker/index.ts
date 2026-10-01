import { handleRequest } from "../server/gateway.js";
import type { GatewayEnv } from "../server/gateway.js";
export { handleRequest };
export default {
  fetch(request: Request, env: GatewayEnv) {
    return handleRequest(request, { ...env, PLATFORM: "cloudflare" });
  },
};
