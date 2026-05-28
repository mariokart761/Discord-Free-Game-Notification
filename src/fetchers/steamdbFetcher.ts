import type { GiveawaySourceItem, GiveawayType } from "../types";
import { fetchGamerPowerSteamGiveaways } from "./gamerPowerFetcher";
import { fetchWithRetry } from "../utils/retry";

const STEAMDB_FREE_PROMOTIONS_URL = "https://steamdb.info/upcoming/free/";
const STORE_APP_URL = "https://store.steampowered.com/app/";

export async function fetchSteamDbFreePromotions(): Promise<GiveawaySourceItem[]> {
  const response = await fetchWithRetry(
    STEAMDB_FREE_PROMOTIONS_URL,
    {
      headers: {
        "user-agent": "steam-free-discord-notifier/0.1 (+https://workers.cloudflare.com/)",
        accept: "text/html"
      }
    },
    {
      attempts: 3,
      baseDelayMs: 1_000,
      timeoutMs: 15_000,
      retryStatuses: [429, 500, 502, 503, 504]
    }
  );

  if (!response.ok) {
    throw new Error(`SteamDB fetch failed: ${response.status}`);
  }

  return parseSteamDbFreePromotions(await response.text());
}

export async function fetchFreePromotionsWithFallback(): Promise<GiveawaySourceItem[]> {
  try {
    return await fetchSteamDbFreePromotions();
  } catch (error) {
    console.warn(
      JSON.stringify({
        event: "steamdb_fetch_fallback",
        error: error instanceof Error ? error.message : String(error),
        fallback: "gamerpower",
        timestamp: new Date().toISOString()
      })
    );
    return fetchGamerPowerSteamGiveaways();
  }
}

export function parseSteamDbFreePromotions(html: string): GiveawaySourceItem[] {
  const rows = html.match(/<tr[\s\S]*?<\/tr>/gi) ?? extractAppPromotionBlocks(html);
  const seen = new Set<string>();
  const items: GiveawaySourceItem[] = [];

  for (const row of rows) {
    const appid = extractAppId(row);
    if (!appid) continue;

    const type = classifyPromotion(row);
    const endAt = extractEndAt(row);
    const title = extractTitle(row);
    if (!title || !endAt) continue;

    const key = `${appid}:${endAt}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const item: GiveawaySourceItem = {
      appid,
      title,
      type,
      storeUrl: `${STORE_APP_URL}${appid}`,
      sourceUrl: STEAMDB_FREE_PROMOTIONS_URL,
      endAt,
      source: "steamdb"
    };
    const startAt = extractStartAt(row);
    if (startAt) item.startAt = startAt;
    items.push(item);
  }

  return items;
}

function extractAppId(row: string): number | undefined {
  const match = row.match(/\/app\/(\d+)/i);
  if (!match?.[1]) return undefined;
  return Number.parseInt(match[1], 10);
}

function extractTitle(row: string): string | undefined {
  const appLinkMatch = row.match(/<a[^>]+href=["']\/app\/\d+\/?["'][^>]*>([\s\S]*?)<\/a>/i);
  const raw = appLinkMatch?.[1]?.replace(/<[^>]+>/g, " ") ?? "";
  const title = decodeHtml(raw).replace(/\s+/g, " ").trim();
  return title || undefined;
}

function extractStartAt(row: string): string | undefined {
  return extractTimeByHint(row, ["start", "starts", "started", "from"]) ?? extractLabeledDate(row, "Started");
}

function extractEndAt(row: string): string | undefined {
  return (
    extractTimeByHint(row, ["end", "ends", "until", "expires", "expire"]) ??
    extractLabeledDate(row, "Expires") ??
    extractLastTime(row)
  );
}

function extractAppPromotionBlocks(html: string): string[] {
  const titleLinks = [...html.matchAll(/<a[^>]+href=["']\/app\/\d+\/?["'][^>]*>[\s\S]*?<\/a>/gi)];
  const blocks: string[] = [];

  for (let index = 0; index < titleLinks.length; index += 1) {
    const current = titleLinks[index];
    if (!current) continue;
    if (current.index === undefined) continue;

    const next = titleLinks[index + 1];
    const end = next?.index ?? html.length;
    const block = html.slice(current.index, end);

    if (/Free to Keep|100\s*% Off|Limited-time Giveaway|Giveaway|Play For Free/i.test(block)) {
      blocks.push(block);
    }
  }

  return blocks;
}

function extractTimeByHint(row: string, hints: string[]): string | undefined {
  const timeTags = [...row.matchAll(/<time\b[^>]*>[\s\S]*?<\/time>/gi)];
  for (const tag of timeTags) {
    const chunk = tag[0];
    const lower = chunk.toLowerCase();
    if (hints.some((hint) => lower.includes(hint))) {
      const iso = extractIsoFromTimeTag(chunk);
      if (iso) return iso;
    }
  }
  return undefined;
}

function extractLastTime(row: string): string | undefined {
  const timeTags = [...row.matchAll(/<time\b[^>]*>[\s\S]*?<\/time>/gi)];
  for (const tag of timeTags.reverse()) {
    const iso = extractIsoFromTimeTag(tag[0]);
    if (iso) return iso;
  }
  return undefined;
}

function extractLabeledDate(row: string, label: "Started" | "Expires"): string | undefined {
  const text = decodeHtml(row.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ");
  const match = text.match(new RegExp(`${label}:\\s*([^\\n<]+?UTC)`, "i"));
  if (!match?.[1]) return undefined;

  const normalized = match[1].replace(/[–—]/g, " ").trim();
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

function extractIsoFromTimeTag(tag: string): string | undefined {
  const unix = tag.match(/data-sort=["'](\d{10,13})["']/i)?.[1];
  if (unix) {
    const numeric = Number.parseInt(unix, 10);
    const ms = unix.length === 13 ? numeric : numeric * 1000;
    return new Date(ms).toISOString();
  }

  const datetime = tag.match(/datetime=["']([^"']+)["']/i)?.[1];
  if (datetime) return new Date(datetime).toISOString();

  const title = tag.match(/title=["']([^"']+)["']/i)?.[1];
  if (title && !Number.isNaN(new Date(title).getTime())) return new Date(title).toISOString();

  return undefined;
}

function classifyPromotion(row: string): GiveawayType {
  const text = decodeHtml(row.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").toLowerCase();

  if (/(free weekend|play for free|weekend deal)/i.test(text)) return "free_weekend";
  if (/(free to play|free-to-play)/i.test(text)) return "free_to_play";
  if (/(demo|trial|playtest|prologue|open beta|closed beta)/i.test(text)) return "demo";
  if (/(free to keep|100% off|100 % off|limited-time giveaway|giveaway|keep it forever)/i.test(text)) {
    return "free_to_keep";
  }

  return "unknown";
}

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}
