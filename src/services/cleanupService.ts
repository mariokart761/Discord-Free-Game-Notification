import type { CleanupRepository } from "./giveawayService";
import { isOlderThanDays } from "../utils/time";
import { logError } from "../utils/logger";
import type { GiveawayRecord } from "../types";

export type CleanupStats = {
  expiredCount: number;
  expiredNotificationDeletedCount: number;
  expiredNotificationDeleteFailedCount: number;
  deletedCount: number;
};

export type CleanupNotifier = {
  deleteMessage(messageId: string): Promise<void>;
};

export async function cleanupExpiredRecords(
  repository: CleanupRepository,
  now: Date,
  notifier?: CleanupNotifier,
  retentionDays = repository.retentionDays
): Promise<CleanupStats> {
  let expiredCount = 0;
  let expiredNotificationDeletedCount = 0;
  let expiredNotificationDeleteFailedCount = 0;
  let deletedCount = 0;
  const attemptedDiscordDeletePromotionIds = new Set<string>();

  const activeRecords = await repository.listActive();
  for (const record of activeRecords) {
    if (new Date(record.endAt) < now) {
      await repository.markExpired(record.promotionId, now);
      const deleted = await deleteDiscordMessageIfNeeded(repository, notifier, record, now);
      attemptedDiscordDeletePromotionIds.add(record.promotionId);
      if (deleted === true) expiredNotificationDeletedCount += 1;
      if (deleted === false) expiredNotificationDeleteFailedCount += 1;
      expiredCount += 1;
    }
  }

  const expiredRecords = await repository.listExpired();
  for (const record of expiredRecords) {
    if (!attemptedDiscordDeletePromotionIds.has(record.promotionId)) {
      const deleted = await deleteDiscordMessageIfNeeded(repository, notifier, record, now);
      if (deleted === true) expiredNotificationDeletedCount += 1;
      if (deleted === false) expiredNotificationDeleteFailedCount += 1;
    }

    if (isOlderThanDays(record.expiredAt, retentionDays, now)) {
      await repository.delete(record.promotionId);
      deletedCount += 1;
    }
  }

  return { expiredCount, expiredNotificationDeletedCount, expiredNotificationDeleteFailedCount, deletedCount };
}

async function deleteDiscordMessageIfNeeded(
  repository: CleanupRepository,
  notifier: CleanupNotifier | undefined,
  record: GiveawayRecord,
  now: Date
): Promise<boolean | undefined> {
  if (!notifier || !record.discordMessageId || record.discordMessageDeletedAt) return undefined;

  try {
    await notifier.deleteMessage(record.discordMessageId);
    await repository.markDiscordMessageDeleted(record.promotionId, now);
    return true;
  } catch (error) {
    logError("discord_expired_notification_delete_failed", error, {
      promotionId: record.promotionId,
      discordMessageId: record.discordMessageId
    });
    return false;
  }
}
