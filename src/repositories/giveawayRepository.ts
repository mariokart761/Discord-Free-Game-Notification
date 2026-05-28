import type { GiveawayRecord, GiveawaySourceItem } from "../types";

const KEY_PREFIX = "giveaway:";

export class GiveawayRepository {
  constructor(
    private readonly kv: KVNamespace,
    readonly retentionDays: number
  ) {}

  async get(promotionId: string): Promise<GiveawayRecord | undefined> {
    return (await this.kv.get<GiveawayRecord>(this.key(promotionId), "json")) ?? undefined;
  }

  async put(record: GiveawayRecord): Promise<void> {
    await this.kv.put(this.key(record.promotionId), JSON.stringify(record));
  }

  async updateLastSeen(existing: GiveawayRecord, item: GiveawaySourceItem, now: Date): Promise<void> {
    const updated: GiveawayRecord = {
      ...existing,
      title: item.title || existing.title,
      endAt: item.endAt,
      lastSeenAt: now.toISOString()
    };
    const sourceUrl = item.sourceUrl ?? existing.sourceUrl;
    if (sourceUrl) {
      updated.sourceUrl = sourceUrl;
    }
    await this.put(updated);
  }

  async listActive(): Promise<GiveawayRecord[]> {
    return this.listByStatus("active");
  }

  async listExpired(): Promise<GiveawayRecord[]> {
    return this.listByStatus("expired");
  }

  async markExpired(promotionId: string, now: Date): Promise<void> {
    const record = await this.get(promotionId);
    if (!record) return;
    await this.put({
      ...record,
      status: "expired",
      expiredAt: now.toISOString(),
      lastSeenAt: now.toISOString()
    });
  }

  async markDiscordMessageDeleted(promotionId: string, now: Date): Promise<void> {
    const record = await this.get(promotionId);
    if (!record) return;
    await this.put({
      ...record,
      discordMessageDeletedAt: now.toISOString()
    });
  }

  async delete(promotionId: string): Promise<void> {
    await this.kv.delete(this.key(promotionId));
  }

  async deleteAllGiveawayRecords(): Promise<number> {
    let deletedCount = 0;
    let cursor: string | undefined;

    do {
      const page = await this.kv.list({ prefix: KEY_PREFIX, cursor: cursor ?? null });
      cursor = page.list_complete ? undefined : page.cursor;

      await Promise.all(page.keys.map((key) => this.kv.delete(key.name)));
      deletedCount += page.keys.length;
    } while (cursor);

    return deletedCount;
  }

  private key(promotionId: string): string {
    return `${KEY_PREFIX}${promotionId}`;
  }

  private async listByStatus(status: GiveawayRecord["status"]): Promise<GiveawayRecord[]> {
    const records: GiveawayRecord[] = [];
    let cursor: string | undefined;

    do {
      const page = await this.kv.list({ prefix: KEY_PREFIX, cursor: cursor ?? null });
      cursor = page.list_complete ? undefined : page.cursor;

      for (const key of page.keys) {
        const record = await this.kv.get<GiveawayRecord>(key.name, "json");
        if (record?.status === status) records.push(record);
      }
    } while (cursor);

    return records;
  }
}
