import type { Env } from "./types";

export type AppConfig = {
  discordWebhookUrl: string;
  adminToken?: string;
  adminDiscordWebhookUrl?: string;
  steamRegion: string;
  steamLanguage: string;
  retentionDays: number;
  notifyDlc: boolean;
  notifyFreeWeekend: boolean;
};

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === "") return fallback;
  return value.toLowerCase() === "true";
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function getConfig(env: Env): AppConfig {
  if (!env.DISCORD_WEBHOOK_URL) {
    throw new Error("Missing required secret: DISCORD_WEBHOOK_URL");
  }

  const config: AppConfig = {
    discordWebhookUrl: env.DISCORD_WEBHOOK_URL,
    steamRegion: env.STEAM_REGION || "TW",
    steamLanguage: env.STEAM_LANGUAGE || "tchinese",
    retentionDays: parsePositiveInt(env.RETENTION_DAYS, 30),
    notifyDlc: parseBoolean(env.NOTIFY_DLC, false),
    notifyFreeWeekend: parseBoolean(env.NOTIFY_FREE_WEEKEND, false)
  };

  if (env.ADMIN_DISCORD_WEBHOOK_URL) {
    config.adminDiscordWebhookUrl = env.ADMIN_DISCORD_WEBHOOK_URL;
  }
  if (env.ADMIN_TOKEN) {
    config.adminToken = env.ADMIN_TOKEN;
  }

  return config;
}
