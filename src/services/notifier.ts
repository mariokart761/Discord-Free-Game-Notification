import type { GiveawayRecord } from "../types";
import { fetchWithRetry } from "../utils/retry";
import { formatTaipeiTime, toDiscordTimestamp } from "../utils/time";

export class DiscordNotifier {
  constructor(private readonly webhookUrl: string) {}

  async send(record: GiveawayRecord): Promise<string | undefined> {
    const response = await fetchWithRetry(
      withWaitForDiscordMessage(this.webhookUrl),
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(buildDiscordPayload(record))
      },
      {
        attempts: 4,
        baseDelayMs: 750,
        timeoutMs: 10_000,
        retryStatuses: [429, 500, 502, 503, 504]
      }
    );

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Discord webhook failed: ${response.status} ${body.slice(0, 300)}`);
    }

    const message = (await response.json()) as { id?: string };
    return message.id;
  }

  async deleteMessage(messageId: string): Promise<void> {
    const response = await fetchWithRetry(
      buildDiscordMessageUrl(this.webhookUrl, messageId),
      {
        method: "DELETE"
      },
      {
        attempts: 4,
        baseDelayMs: 750,
        timeoutMs: 10_000,
        retryStatuses: [429, 500, 502, 503, 504]
      }
    );

    if (response.ok || response.status === 404) return;

    const body = await response.text();
    throw new Error(`Discord webhook delete failed: ${response.status} ${body.slice(0, 300)}`);
  }
}

export function buildDiscordPayload(record: GiveawayRecord): Record<string, unknown> {
  return {
    embeds: [
      {
        title: `**${record.title}**`,
        description: [
          `Steam 限時免費領取`
          // "",
          // "限時免費領取後可永久保留。",
          // "請以 Steam 商店頁實際顯示為準。"
        ].join("\n"),
        url: record.storeUrl,
        color: 0x66c0f4,
        fields: [
          {
            name: "活動資訊",
            value: [`類型：Free to Keep`, `剩餘：${toDiscordTimestamp(record.endAt, "R")}`].join("\n"),
            inline: false
          },
          {
            name: "截止時間",
            value: [
              // `${formatTaipeiTime(record.endAt)}`,
              `${toDiscordTimestamp(record.endAt, "F")}`
            ].join("\n"),
            inline: false
          },
          {
            name: "Steam 評價",
            value: formatReviewSummary(record),
            inline: false
          },
          {
            name: "領取連結",
            value: `[開啟 Steam 商店](${record.storeUrl})`,
            inline: false
          },
          {
            name: "資料來源",
            value: formatSourceLink(record),
            inline: false
          }
        ],
        image: record.imageUrl ? { url: record.imageUrl } : undefined,
        footer: {
          text: "請以 Steam 商店頁實際顯示為準"
        },
        timestamp: new Date().toISOString()
      }
    ],
    allowed_mentions: { parse: [] }
  };
}

function formatReviewSummary(record: GiveawayRecord): string {
  if (!record.reviewSummary) return "尚未取得評價資料";

  const formatter = new Intl.NumberFormat("zh-TW");
  const summary = record.reviewSummary;
  const label = summary.scoreDescription ? `${translateReviewScore(summary.scoreDescription)}` : "";

  return [
    `${label} (${summary.positiveRate}%)  ${formatter.format(summary.totalReviews)}篇使用者評論`
    // `評價數 ${formatter.format(summary.totalReviews)}，好評 ${formatter.format(summary.totalPositive)}`
  ].join("\n");
}

function formatSourceLink(record: GiveawayRecord): string {
  const sourceUrl = record.sourceUrl || record.storeUrl;
  const sourceName = record.source === "gamerpower" ? "GamerPower" : record.source === "steamdb" ? "SteamDB" : "Steam";
  return `[${sourceName}](${sourceUrl})`;
}

function translateReviewScore(scoreDescription: string): string {
  const labels: Record<string, string> = {
    "Overwhelmingly Positive": "壓倒性好評",
    "Very Positive": "極度好評",
    Positive: "好評",
    "Mostly Positive": "大多好評",
    Mixed: "褒貶不一",
    "Mostly Negative": "大多負評",
    Negative: "負評",
    "Very Negative": "極度負評",
    "Overwhelmingly Negative": "壓倒性負評"
  };

  return labels[scoreDescription] ?? scoreDescription;
}

function withWaitForDiscordMessage(webhookUrl: string): string {
  const url = new URL(webhookUrl);
  url.searchParams.set("wait", "true");
  return url.toString();
}

function buildDiscordMessageUrl(webhookUrl: string, messageId: string): string {
  const url = new URL(webhookUrl);
  url.pathname = `${url.pathname.replace(/\/$/, "")}/messages/${messageId}`;
  url.searchParams.delete("wait");
  return url.toString();
}
