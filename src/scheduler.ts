import { getConfig } from "./config";
import { fetchSteamAppDetails } from "./fetchers/steamAppDetailsClient";
import { fetchSteamReviewSummary } from "./fetchers/steamReviewClient";
import { fetchFreePromotionsWithFallback } from "./fetchers/steamdbFetcher";
import { GiveawayRepository } from "./repositories/giveawayRepository";
import { runDailyCheck } from "./services/giveawayService";
import { DiscordNotifier } from "./services/notifier";
import type { Env, RunStats } from "./types";

export async function runScheduledCheck(env: Env, now = new Date()): Promise<RunStats> {
  const config = getConfig(env);
  const repository = new GiveawayRepository(env.GIVEAWAY_KV, config.retentionDays);
  const notifier = new DiscordNotifier(config.discordWebhookUrl);

  return runDailyCheck(
    {
      repository,
      notifier,
      fetchPromotions: fetchFreePromotionsWithFallback,
      fetchAppDetails: (appid) => (appid > 0 ? fetchSteamAppDetails(appid, config) : Promise.resolve(undefined)),
      fetchReviewSummary: (appid) => (appid > 0 ? fetchSteamReviewSummary(appid) : Promise.resolve(undefined))
    },
    now
  );
}
