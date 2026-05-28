import { describe, expect, it } from "vitest";
import { cleanupExpiredRecords } from "../src/services/cleanupService";
import type { GiveawayRecord } from "../src/types";

class MemoryRepository {
  readonly retentionDays = 30;
  records = new Map<string, GiveawayRecord>();

  async get(promotionId: string): Promise<GiveawayRecord | undefined> {
    return this.records.get(promotionId);
  }

  async put(record: GiveawayRecord): Promise<void> {
    this.records.set(record.promotionId, record);
  }

  async listActive(): Promise<GiveawayRecord[]> {
    return [...this.records.values()].filter((record) => record.status === "active");
  }

  async listExpired(): Promise<GiveawayRecord[]> {
    return [...this.records.values()].filter((record) => record.status === "expired");
  }

  async markExpired(promotionId: string, now: Date): Promise<void> {
    const record = this.records.get(promotionId);
    if (!record) return;
    this.records.set(promotionId, { ...record, status: "expired", expiredAt: now.toISOString() });
  }

  async markDiscordMessageDeleted(promotionId: string, now: Date): Promise<void> {
    const record = this.records.get(promotionId);
    if (!record) return;
    this.records.set(promotionId, { ...record, discordMessageDeletedAt: now.toISOString() });
  }

  async delete(promotionId: string): Promise<void> {
    this.records.delete(promotionId);
  }
}

const record: GiveawayRecord = {
  promotionId: "1:unknown:2026-05-20T00:00:00.000Z",
  appid: 1,
  title: "Example",
  type: "free_to_keep",
  storeUrl: "https://store.steampowered.com/app/1",
  endAt: "2026-05-20T00:00:00.000Z",
  notifiedAt: "2026-05-10T00:00:00.000Z",
  lastSeenAt: "2026-05-10T00:00:00.000Z",
  status: "active",
  source: "steamdb"
};

describe("cleanupExpiredRecords", () => {
  it("marks active records as expired after endAt", async () => {
    const repository = new MemoryRepository();
    repository.records.set(record.promotionId, record);

    const stats = await cleanupExpiredRecords(repository, new Date("2026-05-27T00:00:00.000Z"));

    expect(stats.expiredCount).toBe(1);
    expect(repository.records.get(record.promotionId)?.status).toBe("expired");
    expect(repository.records.get(record.promotionId)?.expiredAt).toBe("2026-05-27T00:00:00.000Z");
  });

  it("deletes expired records after retention days", async () => {
    const repository = new MemoryRepository();
    repository.records.set(record.promotionId, {
      ...record,
      status: "expired",
      expiredAt: "2026-04-01T00:00:00.000Z"
    });

    const stats = await cleanupExpiredRecords(repository, new Date("2026-05-27T00:00:00.000Z"));

    expect(stats.deletedCount).toBe(1);
    expect(repository.records.has(record.promotionId)).toBe(false);
  });

  it("deletes the Discord message when an active record expires", async () => {
    const repository = new MemoryRepository();
    repository.records.set(record.promotionId, {
      ...record,
      discordMessageId: "1234567890"
    });
    const deletedMessages: string[] = [];

    const stats = await cleanupExpiredRecords(repository, new Date("2026-05-27T00:00:00.000Z"), {
      async deleteMessage(messageId: string): Promise<void> {
        deletedMessages.push(messageId);
      }
    });

    expect(stats.expiredNotificationDeletedCount).toBe(1);
    expect(deletedMessages).toEqual(["1234567890"]);
    expect(repository.records.get(record.promotionId)?.discordMessageDeletedAt).toBe("2026-05-27T00:00:00.000Z");
  });

  it("keeps expired records retryable when Discord deletion fails", async () => {
    const repository = new MemoryRepository();
    repository.records.set(record.promotionId, {
      ...record,
      discordMessageId: "1234567890"
    });

    const stats = await cleanupExpiredRecords(repository, new Date("2026-05-27T00:00:00.000Z"), {
      async deleteMessage(): Promise<void> {
        throw new Error("discord unavailable");
      }
    });

    expect(stats.expiredNotificationDeleteFailedCount).toBe(1);
    expect(repository.records.get(record.promotionId)?.discordMessageDeletedAt).toBeUndefined();
  });
});
