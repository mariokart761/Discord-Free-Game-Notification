import type { GiveawayRecord, GiveawaySourceItem, RunStats, SteamAppDetails, SteamReviewSummary } from "../types";
import { logError, logInfo } from "../utils/logger";
import { cleanupExpiredRecords } from "./cleanupService";
import type { GiveawayRepository } from "../repositories/giveawayRepository";
import type { DiscordNotifier } from "./notifier";

export type GiveawayServiceDependencies = {
  repository: GiveawayRepository;
  notifier: DiscordNotifier;
  fetchPromotions: () => Promise<GiveawaySourceItem[]>;
  fetchAppDetails: (appid: number) => Promise<SteamAppDetails | undefined>;
  fetchReviewSummary: (appid: number) => Promise<SteamReviewSummary | undefined>;
};

export type CleanupRepository = Pick<
  GiveawayRepository,
  "retentionDays" | "listActive" | "listExpired" | "markExpired" | "markDiscordMessageDeleted" | "delete"
>;

export function buildPromotionId(item: Pick<GiveawaySourceItem, "appid" | "startAt" | "endAt">): string {
  return `${item.appid}:${item.startAt ?? "unknown"}:${item.endAt}`;
}

export function shouldNotify(item: GiveawaySourceItem, now: Date): boolean {
  if (item.type !== "free_to_keep") return false;
  if (!item.endAt) return false;
  return new Date(item.endAt) > now;
}

export function buildRecord(
  item: GiveawaySourceItem,
  details: SteamAppDetails | undefined,
  reviewSummary: SteamReviewSummary | undefined,
  now: Date
): GiveawayRecord {
  const promotionId = buildPromotionId(item);
  const notifiedAt = now.toISOString();
  const record: GiveawayRecord = {
    promotionId,
    appid: item.appid,
    title: details?.title || item.title,
    type: "free_to_keep",
    storeUrl: item.storeUrl,
    endAt: item.endAt,
    notifiedAt,
    lastSeenAt: notifiedAt,
    status: "active",
    source: item.source
  };
  if (item.sourceUrl) record.sourceUrl = item.sourceUrl;
  const imageUrl = details?.imageUrl ?? item.imageUrl;
  if (imageUrl) record.imageUrl = imageUrl;
  if (reviewSummary) record.reviewSummary = reviewSummary;
  if (item.startAt) record.startAt = item.startAt;
  return record;
}

export async function runDailyCheck(deps: GiveawayServiceDependencies, now = new Date()): Promise<RunStats> {
  const stats: RunStats = {
    sourceCount: 0,
    activeFreeToKeepCount: 0,
    notifiedCount: 0,
    updatedCount: 0,
    expiredCount: 0,
    expiredNotificationDeletedCount: 0,
    expiredNotificationDeleteFailedCount: 0,
    deletedCount: 0,
    errors: []
  };

  logInfo("daily_check_started");

  try {
    const sourceItems = await deps.fetchPromotions();
    stats.sourceCount = sourceItems.length;
    const activeGiveaways = sourceItems.filter((item) => shouldNotify(item, now));
    stats.activeFreeToKeepCount = activeGiveaways.length;

    for (const giveaway of activeGiveaways) {
      const promotionId = buildPromotionId(giveaway);
      const existing = await deps.repository.get(promotionId);

      if (existing?.notifiedAt) {
        await deps.repository.updateLastSeen(existing, giveaway, now);
        stats.updatedCount += 1;
        continue;
      }

      let details: SteamAppDetails | undefined;
      let reviewSummary: SteamReviewSummary | undefined;
      try {
        details = await deps.fetchAppDetails(giveaway.appid);
      } catch (error) {
        stats.errors.push(`appdetails failed for ${giveaway.appid}`);
        logError("steam_appdetails_failed", error, { appid: giveaway.appid });
      }
      try {
        reviewSummary = await deps.fetchReviewSummary(giveaway.appid);
      } catch (error) {
        stats.errors.push(`reviews failed for ${giveaway.appid}`);
        logError("steam_reviews_failed", error, { appid: giveaway.appid });
      }

      const record = buildRecord(giveaway, details, reviewSummary, now);
      const discordMessageId = await deps.notifier.send(record);
      if (discordMessageId) record.discordMessageId = discordMessageId;
      await deps.repository.put(record);
      stats.notifiedCount += 1;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    stats.errors.push(`fetch promotions failed: ${message}`);
    logError("steamdb_fetch_failed", error);
  }

  const cleanupStats = await cleanupExpiredRecords(deps.repository, now, deps.notifier);
  stats.expiredCount = cleanupStats.expiredCount;
  stats.expiredNotificationDeletedCount = cleanupStats.expiredNotificationDeletedCount;
  stats.expiredNotificationDeleteFailedCount = cleanupStats.expiredNotificationDeleteFailedCount;
  stats.deletedCount = cleanupStats.deletedCount;

  logInfo("daily_check_completed", stats);
  return stats;
}
