import { afterEach, describe, expect, it, vi } from "vitest";
import { buildDiscordPayload, DiscordNotifier } from "../src/services/notifier";
import type { GiveawayRecord } from "../src/types";

const record: GiveawayRecord = {
  promotionId: "123:unknown:2026-05-30T17:00:00.000Z",
  appid: 123,
  title: "Example Game",
  type: "free_to_keep",
  storeUrl: "https://store.steampowered.com/app/123/Example_Game/",
  sourceUrl: "https://www.gamerpower.com/example-game",
  imageUrl: "https://cdn.example.com/image.jpg",
  endAt: "2026-05-30T17:00:00.000Z",
  notifiedAt: "2026-05-27T00:00:00.000Z",
  lastSeenAt: "2026-05-27T00:00:00.000Z",
  status: "active",
  source: "gamerpower",
  reviewSummary: {
    totalReviews: 12345,
    totalPositive: 11111,
    positiveRate: 90,
    scoreDescription: "Very Positive"
  }
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("buildDiscordPayload", () => {
  it("formats review summary and compact links", () => {
    const payload = buildDiscordPayload(record);
    const embed = (payload.embeds as Array<{ fields: Array<{ name: string; value: string }> }>)[0];

    expect(embed?.fields.find((field) => field.name === "Steam 評價")?.value).toContain("極度好評 (90%)");
    expect(embed?.fields.find((field) => field.name === "Steam 評價")?.value).toContain("12,345篇使用者評論");
    expect(embed?.fields.find((field) => field.name === "領取連結")?.value).toBe(
      "[開啟 Steam 商店](https://store.steampowered.com/app/123/Example_Game/)"
    );
    expect(embed?.fields.find((field) => field.name === "資料來源")?.value).toBe(
      "[GamerPower](https://www.gamerpower.com/example-game)"
    );
  });
});

describe("DiscordNotifier", () => {
  it("requests the created webhook message id", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ id: "message-123" }), { status: 200 }));
    const notifier = new DiscordNotifier("https://discord.com/api/webhooks/webhook-id/webhook-token");

    const messageId = await notifier.send(record);

    expect(messageId).toBe("message-123");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://discord.com/api/webhooks/webhook-id/webhook-token?wait=true",
      expect.objectContaining({ method: "POST" })
    );
  });

  it("deletes a webhook message through the webhook token", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 204 }));
    const notifier = new DiscordNotifier("https://discord.com/api/webhooks/webhook-id/webhook-token?thread_id=thread-1");

    await notifier.deleteMessage("message-123");

    expect(fetchMock).toHaveBeenCalledWith(
      "https://discord.com/api/webhooks/webhook-id/webhook-token/messages/message-123?thread_id=thread-1",
      expect.objectContaining({ method: "DELETE" })
    );
  });
});
