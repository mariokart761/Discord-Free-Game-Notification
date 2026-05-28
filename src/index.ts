import { runScheduledCheck } from "./scheduler";
import { getConfig } from "./config";
import { GiveawayRepository } from "./repositories/giveawayRepository";
import type { Env } from "./types";

export default {
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runScheduledCheck(env));
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      return Response.json({ ok: true });
    }

    if (url.pathname === "/run" && request.method === "POST") {
      const result = await runScheduledCheck(env);
      return Response.json(result);
    }

    if (url.pathname === "/admin/kv/clear-giveaways" && request.method === "POST") {
      return clearGiveawayRecords(request, env);
    }

    return new Response("Steam free game Discord notifier is running.", {
      headers: { "content-type": "text/plain; charset=utf-8" }
    });
  }
};

async function clearGiveawayRecords(request: Request, env: Env): Promise<Response> {
  const config = getConfig(env);
  if (!config.adminToken) {
    return Response.json({ ok: false, error: "ADMIN_TOKEN is not configured" }, { status: 500 });
  }

  const token = request.headers.get("x-admin-token");
  if (token !== config.adminToken) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const repository = new GiveawayRepository(env.GIVEAWAY_KV, config.retentionDays);
  const deletedCount = await repository.deleteAllGiveawayRecords();
  return Response.json({ ok: true, deletedCount });
}
