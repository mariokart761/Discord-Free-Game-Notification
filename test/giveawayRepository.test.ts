import { describe, expect, it } from "vitest";
import { GiveawayRepository } from "../src/repositories/giveawayRepository";
import type { GiveawayRecord } from "../src/types";

class MemoryKv {
  records = new Map<string, string>();

  async get<T>(key: string, type: "json"): Promise<T | null> {
    if (type !== "json") return null;
    const value = this.records.get(key);
    return value ? (JSON.parse(value) as T) : null;
  }

  async put(key: string, value: string): Promise<void> {
    this.records.set(key, value);
  }

  async delete(key: string): Promise<void> {
    this.records.delete(key);
  }

  async list(options: { prefix: string; cursor?: string | null }): Promise<{
    keys: Array<{ name: string }>;
    list_complete: boolean;
    cursor?: string;
  }> {
    return {
      keys: [...this.records.keys()]
        .filter((key) => key.startsWith(options.prefix))
        .map((name) => ({ name })),
      list_complete: true
    };
  }
}

const record: GiveawayRecord = {
  promotionId: "123:unknown:2026-05-30T17:00:00.000Z",
  appid: 123,
  title: "Example",
  type: "free_to_keep",
  storeUrl: "https://store.steampowered.com/app/123",
  endAt: "2026-05-30T17:00:00.000Z",
  notifiedAt: "2026-05-27T00:00:00.000Z",
  lastSeenAt: "2026-05-27T00:00:00.000Z",
  status: "active",
  source: "steam"
};

describe("GiveawayRepository", () => {
  it("deletes all giveaway records by prefix", async () => {
    const kv = new MemoryKv();
    const repository = new GiveawayRepository(kv as unknown as KVNamespace, 30);
    await repository.put(record);
    kv.records.set("other:key", "{}");

    const deletedCount = await repository.deleteAllGiveawayRecords();

    expect(deletedCount).toBe(1);
    expect(await repository.get(record.promotionId)).toBeUndefined();
    expect(kv.records.has("other:key")).toBe(true);
  });
});
