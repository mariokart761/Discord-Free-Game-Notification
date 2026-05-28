export type GiveawayType =
  | "free_to_keep"
  | "free_weekend"
  | "free_to_play"
  | "demo"
  | "unknown";

export type GiveawayStatus = "active" | "expired";
export type GiveawaySource = "steamdb" | "steam" | "gamerpower";

export type GiveawaySourceItem = {
  appid: number;
  title: string;
  type: GiveawayType;
  storeUrl: string;
  sourceUrl?: string;
  imageUrl?: string;
  startAt?: string;
  endAt: string;
  source: GiveawaySource;
};

export type SteamAppDetails = {
  appid: number;
  title?: string;
  imageUrl?: string;
  originalPrice?: string;
  finalPrice?: string;
  developers?: string[];
  publishers?: string[];
};

export type SteamReviewSummary = {
  totalReviews: number;
  totalPositive: number;
  positiveRate: number;
  scoreDescription?: string;
};

export type GiveawayRecord = {
  promotionId: string;
  appid: number;
  title: string;
  type: "free_to_keep";
  storeUrl: string;
  sourceUrl?: string;
  imageUrl?: string;
  reviewSummary?: SteamReviewSummary;
  startAt?: string;
  endAt: string;
  notifiedAt?: string;
  discordMessageId?: string;
  discordMessageDeletedAt?: string;
  lastSeenAt: string;
  expiredAt?: string;
  status: GiveawayStatus;
  source: GiveawaySource;
};

export type Env = {
  GIVEAWAY_KV: KVNamespace;
  DISCORD_WEBHOOK_URL: string;
  ADMIN_TOKEN?: string;
  ADMIN_DISCORD_WEBHOOK_URL?: string;
  STEAM_REGION?: string;
  STEAM_LANGUAGE?: string;
  RETENTION_DAYS?: string;
  NOTIFY_DLC?: string;
  NOTIFY_FREE_WEEKEND?: string;
};

export type RunStats = {
  sourceCount: number;
  activeFreeToKeepCount: number;
  notifiedCount: number;
  updatedCount: number;
  expiredCount: number;
  expiredNotificationDeletedCount: number;
  expiredNotificationDeleteFailedCount: number;
  deletedCount: number;
  errors: string[];
};
